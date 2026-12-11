const crypto = require("node:crypto");
const jwt = require("jsonwebtoken");
const axios = require("axios");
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

async function requestCode(req, res) {
  let identityData;
  try { identityData = identity(req); }
  catch (error) { return res.status(400).json({ error: error.message }); }
  const { phone, owner } = identityData;
  const now = Date.now();
  const challengeId = crypto.randomUUID();
  const code = String(crypto.randomInt(100000, 1000000));
  if (!process.env.BREVO_API_KEY) return res.status(503).json({ error: "SMS delivery is not configured." });
  try {
    // Atomic hourly send budget per client and per destination, shared across instances.
    for (const [key, limit] of [[req.ip, 20], [phone, 5]]) {
      const _id = 'limit:' + mac(String(key)) + ':' + Math.floor(now / (60 * minute));
      const count = await Challenge.findOneAndUpdate({ _id }, {
        $inc: { remaining: 1 }, $setOnInsert: { expiresAt: new Date(now + 60 * minute) },
      }, { upsert: true, returnDocument: "after" });
      if (count.remaining > limit) {
        const retryAt = (Math.floor(now / (60 * minute)) + 1) * 60 * minute;
        return res.status(429).json({ error: "Hourly SMS request limit reached.", retryAt });
      }
    }
    await Challenge.findOneAndUpdate({ _id: phone, resendAfter: { $lte: new Date(now) } }, {
      $set: { challengeId, owner, digest: mac(challengeId + code), remaining: 5,
        expiresAt: new Date(now + 5 * minute), resendAfter: new Date(now + minute) },
    }, { upsert: true });
    const templateId = process.env.BREVO_SMS_TEMPLATE_ID;
    await axios.post("https://api.brevo.com/v3/transactionalSMS/send", {
      sender: process.env.BREVO_SMS_SENDER || "MoviGenix", recipient: phone.slice(1),
      type: "transactional",
      unicodeEnabled: false,
      ...(templateId ? { templateId: Number(templateId), params: { code } }
        : { content: `Your MoviGenix verification code is ${code}. This code is valid for 5 minutes. Do not share it with anyone.` }),
    }, { headers: { "api-key": process.env.BREVO_API_KEY }, timeout: 10000 });
    return res.json({ challengeId });
  } catch (err) {
    if (err.code === 11000) return res.status(429).json({ error: "Wait one minute before requesting another code." });
    await Challenge.deleteOne({ _id: phone, challengeId }).catch(() => {});
    return res.status(503).json({ error: "Unable to send the SMS code. Try again later." });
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
    const query = { _id: phone, owner, challengeId, remaining: { $gt: 0 }, expiresAt: { $gt: new Date() } };
    const digest = mac(challengeId + code);
    // Only one matching request can consume this code.
    if (!await Challenge.findOneAndDelete({ ...query, digest })) {
      await Challenge.updateOne({ ...query, digest: { $ne: digest } }, { $inc: { remaining: -1 } });
      return invalid();
    }
    let user;
    if (claims) {
      const legacy = await User.findById(owner);
      if (!legacy?.password || mac(legacy.password) !== claims.credential) return invalid();
      user = await User.findOneAndUpdate({ _id: owner, phone: null, password: legacy.password, suspended: { $ne: true } },
        { $set: { phone }, $unset: { password: 1, resetTokenHash: 1, resetExpiresAt: 1 } }, { returnDocument: "after" });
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
    return res.status(503).json({ error: "Phone sign-in is temporarily unavailable." });
  }
};

module.exports = { migrationTicket, requestCode, verifyCode };
