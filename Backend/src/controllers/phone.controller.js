const crypto = require("node:crypto");
const jwt = require("jsonwebtoken");
const { parsePhoneNumberFromString } = require("libphonenumber-js/max");
const { verifyService, verificationError } = require("../utils/twilioVerify");
const User = require("../models/User.model");
const Challenge = require("../models/PhoneChallenge.model");
const { clearUserCache } = require("../middlewares/auth.middleware");

const minute = 60000;
const mac = (value) => crypto.createHmac("sha256", process.env.JWT_SECRET).update(value).digest("hex");
const migrationSecret = () => mac("phone-migration");
const migrationTicket = (user) => jwt.sign({ sub: String(user._id), credential: mac(user.password) },
  migrationSecret(), { expiresIn: "10m" });

function identity(req) {
  const { phone, ticket } = req.body || {};
  if (typeof phone !== "string" || !/^\+[1-9]\d{7,14}$/.test(phone)) {
    throw new Error("Enter a phone number with its country code.");
  }
  const parsed = parsePhoneNumberFromString(phone);
  if (!parsed?.isValid() || parsed.number !== phone) {
    throw new Error("Enter a valid phone number in international format.");
  }
  let claims;
  if (ticket !== undefined) {
    try {
      claims = jwt.verify(ticket, migrationSecret(), { algorithms: ["HS256"] });
    } catch {
      throw new Error("Sign in with your existing password again to link your account.");
    }
  }
  return { phone, claims, owner: claims?.sub || "" };
}

async function rateLimit(req, phone, action, limits) {
  const now = Date.now();
  const window = Math.floor(now / (60 * minute));
  for (const [scope, key, limit] of [["ip", req.ip, limits[0]], ["phone", phone, limits[1]]]) {
    const _id = `limit:${action}:${scope}:${mac(String(key))}:${window}`;
    let count;
    try {
      count = await Challenge.findOneAndUpdate({ _id }, {
        $inc: { remaining: 1 },
        $setOnInsert: { expiresAt: new Date((window + 2) * 60 * minute) },
      }, { upsert: true, returnDocument: "after" });
    } catch (error) {
      if (error.code !== 11000) throw error;
      count = await Challenge.findOneAndUpdate({ _id }, { $inc: { remaining: 1 } }, { returnDocument: "after" });
    }
    if (!count || count.remaining > limit) {
      const error = new Error("Too many attempts. Please try again later.");
      error.status = 429;
      error.retryAt = (window + 1) * 60 * minute;
      throw error;
    }
  }
}

function replyError(res, error) {
  const result = verificationError(error);
  if (result.retryAt) res.set("Retry-After", String(Math.max(1, Math.ceil((result.retryAt - Date.now()) / 1000))));
  return res.status(result.status).json({ error: result.message, retryAt: result.retryAt });
}

async function requestCode(req, res) {
  let identityData;
  try { identityData = identity(req); }
  catch (error) { return res.status(400).json({ error: error.message }); }
  const { phone, owner } = identityData;
  const now = Date.now();
  const challengeId = crypto.randomUUID();
  let claimed = false;
  try {
    const service = verifyService();
    await rateLimit(req, phone, "send", [20, 5]);
    // Keep the phone's cooldown document after consumption, including during TTL cleanup.
    await Challenge.findOneAndUpdate({
      _id: phone, resendAfter: { $lte: new Date(now) }, checking: { $ne: true }, state: { $ne: "sending" },
    }, {
      $set: { challengeId, owner, provider: "twilio", state: "sending", checking: false,
        remaining: 5, resendAfter: new Date(now + minute), expiresAt: new Date(now + 10 * minute) },
      $unset: { digest: 1, verificationSid: 1 },
    }, { upsert: true });
    claimed = true;
    const verification = await service.verifications.create({ to: phone, channel: "sms" });
    if (verification.status !== "pending") throw new Error("Verification was not started.");
    await Challenge.updateOne({ _id: phone, challengeId, state: "sending" }, {
      $set: { verificationSid: verification.sid, state: "pending" },
    });
    return res.json({ challengeId, retryAt: now + minute });
  } catch (error) {
    // Retain cooldown after timeouts because the provider may already have sent the SMS.
    if (claimed) await Challenge.updateOne({ _id: phone, challengeId, state: "sending" }, { $set: { state: "failed" } }).catch(() => {});
    if (error.code === 11000) {
      return res.status(429).json({ error: "Wait before requesting another code.", retryAt: Date.now() + minute });
    }
    return replyError(res, error);
  }
}

const verifyCode = (finishLogin) => async (req, res) => {
  let identityData;
  try { identityData = identity(req); }
  catch (error) { return res.status(400).json({ error: error.message }); }
  const { phone, owner, claims } = identityData;
  const { challengeId, code } = req.body;
  const invalid = () => res.status(400).json({ error: "Invalid or expired code. Check your SMS or request a new code." });
  if (typeof challengeId !== "string" || challengeId.length !== 36 || typeof code !== "string" || !/^\d{6}$/.test(code)) return invalid();
  try {
    const service = verifyService();
    await rateLimit(req, phone, "check", [60, 20]);
    const query = { _id: phone, owner, challengeId, provider: "twilio", state: "pending",
      checking: { $ne: true }, remaining: { $gt: 0 }, expiresAt: { $gt: new Date() } };
    const challenge = await Challenge.findOneAndUpdate(query, {
      $set: { checking: true }, $inc: { remaining: -1 },
    }, { returnDocument: "after" });
    if (!challenge?.verificationSid) return invalid();
    let checked;
    try {
      checked = await service.verificationChecks.create({ verificationSid: challenge.verificationSid, code });
    } catch (error) {
      await Challenge.updateOne({ _id: phone, challengeId }, { $set: { checking: false } });
      throw error;
    }
    if (checked.status !== "approved" || checked.to !== phone || checked.sid !== challenge.verificationSid) {
      await Challenge.updateOne({ _id: phone, challengeId }, { $set: { checking: false } });
      return invalid();
    }
    // Only the request holding this challenge can consume its approved result.
    const consumed = await Challenge.updateOne({ _id: phone, challengeId, checking: true, state: "pending" },
      { $set: { state: "consumed", checking: false, remaining: 0 } });
    if (consumed.modifiedCount !== 1) return invalid();
    let user;
    if (claims) {
      const legacy = await User.findById(owner);
      if (!legacy?.password || mac(legacy.password) !== claims.credential) return invalid();
      user = await User.findOneAndUpdate({ _id: owner, phone: null, password: legacy.password, suspended: { $ne: true } },
        { $set: { phone } }, { returnDocument: "after" });
      if (!user) return res.status(409).json({ error: "This account cannot be linked. Try signing in again." });
      clearUserCache(owner);
    } else {
      user = await User.findOneAndUpdate({ phone }, { $setOnInsert: { phone, name: "MoviGenix user" } },
        { upsert: true, returnDocument: "after", setDefaultsOnInsert: true });
    }
    if (user.suspended) return res.status(403).json({ error: "This account is suspended." });
    return await finishLogin(user, res);
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ error: "This number is already linked to an account." });
    return replyError(res, err);
  }
};

module.exports = { migrationTicket, requestCode, verifyCode };
