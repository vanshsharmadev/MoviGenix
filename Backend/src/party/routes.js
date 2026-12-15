const { findMentions } = require("./mentions");
const router = require("express").Router();
const bcrypt = require("bcrypt");
const { randomBytes } = require("crypto");
const mongoose = require("mongoose");
const { protect } = require("../middlewares/auth.middleware");
const { Room, Event, Limit } = require("./models");
const { check, settings, media, change, apply } = require("./service");
const subscribe = require("./live");
const { AccessToken, TrackSource } = require("livekit-server-sdk");
const { getOrFetchContentRating, isAccessDenied } = require("../controllers/movie.controller");
const sharingConfigured = () => Boolean(process.env.LIVEKIT_URL && process.env.LIVEKIT_API_KEY && process.env.LIVEKIT_API_SECRET);
const lifetime = 86400000;
const grace = Math.max(
  90000,
  Number(process.env.PARTY_GRACE_SECONDS || 300) * 1000,
);
const active = () => ({ ended: false, expires: { $gt: new Date() } });
const actor = (req) => ({
  id: String(req.user._id),
  name: req.user.name || "Member",
  avatar: req.user.avatar || "",
});
const origins = (process.env.CORS_ORIGIN || "https://movigenix.vercel.app")
  .split(",")
  .map((s) => s.trim().replace(/\/+$/, ""));
const code = () => randomBytes(5).toString("hex").toUpperCase();
const snapshot = (room) => {
  const { passwordHash, banned, ...safe } = room.toObject();
  return {
    ...safe,
    sharingAvailable: sharingConfigured(),
    serverTime: Date.now(),
  };
};
async function rate(key, max, seconds) {
  const bucket = Math.floor(Date.now() / (seconds * 1000));
  let row;
  try {
    row = await Limit.findOneAndUpdate(
      { _id: key + ":" + bucket },
      {
        $inc: { count: 1 },
        $setOnInsert: { expires: new Date((bucket + 2) * seconds * 1000) },
      },
      { upsert: true, returnDocument: "after" },
    );
  } catch (error) {
    if (error.code !== 11000) throw error;
  }
  check(row && row.count <= max, "Too many requests. Try again later.", 429);
}
router.use((req, res, next) => {
  const origin = req.get("Origin");
  const local =
    process.env.NODE_ENV !== "production" &&
    /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin);
  if (origin && !origins.includes(origin) && !local)
    return res.status(403).json({ error: "Untrusted origin." });
  if (req.method !== "GET" && req.get("X-Party-Request") !== "1")
    return res.status(403).json({ error: "Invalid request." });
  res.set("Cache-Control", "private, no-store");
  next();
}, protect);
async function getRoom(key, session) {
  const room = await Room.findOne({ code: key, ...active() })
    .select("+passwordHash")
    .session(session || null);
  check(room, "Room has ended, expired, or does not exist.", 404);
  return room;
}
function member(room, id) {
  check(
    room.members.some((m) => m.id === id),
    "Join the room first.",
    403,
  );
}
async function record(
  room,
  user,
  kind,
  text,
  session,
  recipients = [],
  publicChanged = false,
  reply = null,
  mentions = [],
) {
  await Event.create(
    [
      {
        room: String(room._id),
        kind,
        text,
        sender: user.id,
        name: user.name,
        avatar: user.avatar,
        reply,
        mentions,
        recipients,
        publicChanged,
      },
    ],
    { session },
  );
}
async function hash(password) {
  check(
    typeof password === "string" &&
      password.length >= 8 &&
      Buffer.byteLength(password) <= 72,
    "Use a password of 8 to 72 bytes.",
  );
  return bcrypt.hash(password, 12);
}
router.get("/rooms", async (req, res) => {
  const mine = req.query.mine === "1";
  const filter = {
    ...(mine ? { expires: { $gt: new Date() } } : active()),
    ...(mine ? { "members.id": actor(req).id } : { visibility: "public" }),
  };
  const query = String(req.query.search || "")
    .trim()
    .slice(0, 80)
    .toLowerCase();
  const mode = req.query.filter;
  const pipeline = [
    { $match: filter },
    {
      $set: {
        count: { $size: "$members" },
        owner: {
          $arrayElemAt: [
            {
              $filter: {
                input: "$members",
                as: "m",
                cond: { $eq: ["$$m.id", "$host"] },
              },
            },
            0,
          ],
        },
      },
    },
  ];
  if (query)
    pipeline.push({
      $match: {
        $expr: {
          $gte: [
            {
              $indexOfCP: [
                {
                  $toLower: {
                    $concat: [
                      "$name",
                      " ",
                      "$owner.name",
                      " ",
                      { $ifNull: ["$media.title", ""] },
                    ],
                  },
                },
                { $literal: query },
              ],
            },
            0,
          ],
        },
      },
    });
  if (mode === "available")
    pipeline.push({
      $match: { locked: false, $expr: { $lt: ["$count", "$capacity"] } },
    });
  if (mode === "watching" || mode === "waiting")
    pipeline.push({
      $match: { media: mode === "waiting" ? null : { $ne: null } },
    });
  pipeline.push(
    { $sort: mode === "popular" ? { count: -1, _id: -1 } : { _id: -1 } },
    {
      $skip:
        Math.min(10000, Math.max(0, parseInt(req.query.page, 10) || 0)) * 24,
    },
    { $limit: 24 },
    {
      $project: {
        code: 1,
        name: 1,
        description: 1,
        media: 1,
        host: "$owner.name",
        avatar: "$owner.avatar",
        memberPreview: {
          $map: {
            input: { $slice: ["$members", 3] },
            as: "member",
            in: { name: "$$member.name", avatar: "$$member.avatar" },
          },
        },
        capacity: 1,
        count: 1,
        ended: 1,
        locked: 1,
        createdAt: 1,
      },
    },
  );
  res.json(await Room.aggregate(pipeline));
});
router.post("/rooms", async (req, res) => {
  const user = actor(req),
    data = req.body || {};
  await rate("create:" + user.id, 10, 3600);
  const room = new Room({
    code: code(),
    host: user.id,
    name: "Watch party",
    visibility: "public",
    capacity: 10,
    chat: true,
    voting: true,
    ended: false,
    locked: false,
    playback: "host",
    switching: "host",
    queuing: "everyone",
    mediaVersion: 0,
    members: [{ ...user, seen: Date.now() }],
    expires: new Date(Date.now() + lifetime),
  });
  settings(data, room);
  if (room.visibility === "private")
    room.passwordHash = await hash(data.password);
  if (data.media) change(room, media(data.media), user);
  await mongoose.connection.transaction(async (session) => {
    await room.save({ session });
    await record(
      room,
      user,
      "system",
      "Room created.",
      session,
      [],
      room.visibility === "public",
    );
  });
  res.status(201).json(snapshot(room));
});
router.get("/events", async (req, res) => {
  let id = null;
  if (req.query.room) {
    const room = await getRoom(String(req.query.room));
    member(room, actor(req).id);
    id = String(room._id);
  }
  subscribe(req, res, id);
});
router.get("/notifications", async (req, res) => {
  res.json(
    await Event.find({ recipients: actor(req).id })
      .sort({ _id: -1 })
      .limit(50)
      .select("kind name text room read createdAt")
      .lean()
      .then((rows) =>
        rows.map((r) => ({ ...r, read: r.read.includes(actor(req).id) })),
      ),
  );
});
router.post("/notifications/claim", async (req, res) => {
  const id = actor(req).id;
  const eventId = req.body?.id;
  check(typeof eventId === "string" && /^[a-f0-9]{24}$/i.test(eventId), "Invalid notification.");
  const result = await Event.updateOne(
    { _id: eventId, recipients: id, read: { $ne: id } },
    { $addToSet: { read: id } },
  );
  res.json({ claimed: result.modifiedCount === 1 });
});
router.post("/rooms/:code/message-notifications", async (req, res) => {
  const id = actor(req).id;
  const muted = req.body?.muted;
  check(typeof muted === "boolean", "Choose a valid notification setting.");
  const updated = await mongoose.connection.transaction(async session => {
    const room = await getRoom(req.params.code, session);
    member(room, id);
    room.members.find(m => m.id === id).messageNotificationsMuted = muted;
    room.markModified("members");
    await room.save({ session });
    if (muted) await Event.updateMany(
      { room: String(room._id), kind: "chat", recipients: id, read: { $ne: id } },
      { $addToSet: { read: id } }, { session },
    );
    return snapshot(room);
  });
  res.json(updated);
});
router.post("/notifications/read", async (req, res) => {
  const filter = { recipients: actor(req).id, read: { $ne: actor(req).id } };
  if (req.body?.id !== undefined) {
    check(typeof req.body.id === "string" && /^[a-f0-9]{24}$/i.test(req.body.id), "Invalid notification.");
    filter._id = req.body.id;
  }
  await Event.updateMany(
    filter,
    { $addToSet: { read: actor(req).id } },
  );
  res.sendStatus(204);
});
router.get("/link/:id", async (req, res) => {
  const room = await Room.findOne({
    _id: req.params.id,
    ...active(),
    "members.id": actor(req).id,
  }).select("code");
  check(room, "Room unavailable.", 404);
  res.json(room);
});
router.get("/rooms/:code", async (req, res) => {
  const room = await getRoom(req.params.code);
  member(room, actor(req).id);
  res.json(snapshot(room));
});
router.get("/rooms/:code/messages", async (req, res) => {
  const room = await getRoom(req.params.code);
  member(room, actor(req).id);
  const filter = { room: String(room._id), text: { $ne: "" } };
  if (req.query.before) filter._id = { $lt: String(req.query.before) };
  res.json(
    (
      await Event.find(filter)
        .select("kind text name avatar sender reply mentions createdAt")
        .sort({ _id: -1 })
        .limit(50)
        .lean()
    ).reverse(),
  );
});
router.post("/rooms/:code/join", async (req, res) => {
  const user = actor(req),
    key = req.params.code;
  await rate("join:" + user.id, 30, 60);
  const initial = await getRoom(key);
  const exists = initial.members.some((m) => m.id === user.id);
  if (!exists && initial.visibility === "private") {
    const pass = req.body?.password;
    check(
      typeof pass === "string" && pass.length,
      "Room password required.",
      428,
    );
    await rate("password:" + user.id, 8, 300);
    check(
      Buffer.byteLength(pass) <= 72 &&
        (await bcrypt.compare(pass, initial.passwordHash)),
      "Incorrect room password.",
      403,
    );
  }
  const result = await mongoose.connection.transaction(async (session) => {
    const room = await getRoom(key, session);
    if (room.members.some((m) => m.id === user.id)) return snapshot(room);
    check(
      !room.banned.includes(user.id),
      "You were removed from this room.",
      403,
    );
    check(
      !room.locked && room.members.length < room.capacity,
      "Room is locked or full.",
      409,
    );
    check(
      room.visibility === "public" ||
        (!exists &&
          initial.visibility === "private" &&
          initial.passwordHash === room.passwordHash),
      "Room password required.",
      428,
    );
    room.members.push({ ...user, seen: Date.now() });
    await room.save({ session });
    await record(
      room,
      user,
      "system",
      user.name + " joined the room.",
      session,
      room.members.filter(m => m.id !== user.id).map(m => m.id),
      room.visibility === "public",
    );
    if (room.members.length === room.capacity)
      await record(room, user, "system", "The room is now full.", session, [
        room.host,
      ]);
    return snapshot(room);
  });
  res.json(result);
});
router.post("/rooms/:code/presence", async (req, res) => {
  const result = await Room.updateOne(
    { code: req.params.code, ...active(), "members.id": actor(req).id },
    {
      $set: {
        "members.$.seen": Date.now(),
        expires: new Date(Date.now() + lifetime),
      },
    },
  );
  check(result.matchedCount, "Room membership has ended.", 403);
  res.sendStatus(204);
});
router.post("/rooms/:code/stream-token", async (req, res) => {
  const user = actor(req);
  await rate("stream:" + user.id, 30, 60);
  const room = await getRoom(req.params.code);
  member(room, user.id);
  check(sharingConfigured() && room.media, "Sharing unavailable.", 409);
  check(req.body?.mediaVersion === room.mediaVersion && req.body?.shareEpoch === (room.shareEpoch || 0),
    "Room changed. Reopen sharing.", 409);
  const rating = await getOrFetchContentRating(room.media.id, room.media.type);
  check(!isAccessDenied(rating, req.user), "Access denied for this title.", 403);
  const token = new AccessToken(process.env.LIVEKIT_API_KEY, process.env.LIVEKIT_API_SECRET,
    { identity: user.id, ttl: "60s" });
  token.addGrant({
    room: ["party", room.id, room.mediaVersion, room.shareEpoch || 0].join("-"),
    roomJoin: true, canPublish: room.host === user.id, canSubscribe: room.host !== user.id,
    canPublishData: false, canPublishSources: [TrackSource.SCREEN_SHARE, TrackSource.SCREEN_SHARE_AUDIO],
  });
  res.json({ url: process.env.LIVEKIT_URL, token: await token.toJwt() });
});
router.post("/rooms/:code/action", async (req, res) => {
  const user = actor(req),
    data = req.body || {},
    action = data.action;
  await rate("action:" + user.id, 100, 60);
  if (action === "typing") await rate("typing:" + user.id, 4, 10);
  if (action === "chat") await rate("chat:" + user.id, 12, 10);
  const result = await mongoose.connection.transaction(async (session) => {
    const room = await getRoom(req.params.code, session);
    member(room, user.id);
    const publicBefore = room.visibility === "public";
    const recipients = room.members
      .map((m) => m.id)
      .filter((id) => id !== user.id);
    if (
      !["chat", "leave", "vote", "typing", "control", "playerStatus"].includes(
        action,
      )
    )
      check(
        data.version === room.__v,
        "Room changed. Review the latest state and retry.",
        409,
      );
    const text = apply(room, user, action, data);
    if (["transfer", "end", "remove", "leave"].includes(action)) room.shareEpoch = (room.shareEpoch || 0) + 1;
    if (action === "regenerate") room.code = code();
    if (action === "settings") {
      if (
        room.visibility === "private" &&
        (data.password || !room.passwordHash)
      )
        room.passwordHash = await hash(data.password);
      if (room.visibility === "public") room.passwordHash = undefined;
    }
    if (action === "chat" && data.reply)
      check(
        await Event.exists({
          _id: String(data.reply),
          room: String(room._id),
          kind: "chat",
        }).session(session),
        "Original message unavailable.",
      );
    room.expires = new Date(Date.now() + lifetime);
    await room.save({ session });
    const notify = [
      "end",
      "transfer",
      "remove",
      "media",
      "next",
      "playQueued",
      "queue",
      "leave",
      "playSuggestion",
    ].includes(action);
    const mentions = action === "chat" ? findMentions(text, room.members, data.mentionIds) : [];
    const chatRecipients = action === "chat"
      ? room.members.filter(m => m.id !== user.id && !m.messageNotificationsMuted).map(m => m.id)
      : [];
    await record(
      room,
      user,
      action === "chat" ? "chat" : "system",
      text,
      session,
      notify ? recipients : chatRecipients,
      ((publicBefore || room.visibility === "public") &&
        (notify || (action === "control" && data.operation === "ended"))) ||
        (action === "settings" &&
          (publicBefore || room.visibility === "public")),
      action === "chat" ? data.reply : null,
      mentions,
    );
    return action === "leave" ? {} : snapshot(room);
  });
  res.json(result);
});
async function sweep() {
  const deadline = Date.now() - grace;
  const stale = await Room.find({
    ...active(),
    "members.seen": { $lt: deadline },
  })
    .select("_id")
    .limit(100)
    .lean();
  for (const { _id } of stale)
    await mongoose.connection.transaction(async (session) => {
      const room = await Room.findOne({
        _id,
        ...active(),
        "members.seen": { $lt: deadline },
      }).session(session);
      if (!room) return;
      const remaining = room.members.filter((m) => m.seen >= deadline);
      const departed = room.members.filter((m) => m.seen < deadline);
      room.shareEpoch = (room.shareEpoch || 0) + 1;
      room.members = remaining;
      if (!remaining.length) room.ended = true;
      else if (!remaining.some((m) => m.id === room.host))
        room.host = remaining[0].id;
      await room.save({ session });
      await record(
        room,
        { id: "system", name: "MoviGenix" },
        "system",
        departed.map((m) => m.name).join(", ") +
          " disconnected." +
          (room.ended
            ? " Room ended."
            : " Host: " + remaining.find((m) => m.id === room.host).name + "."),
        session,
        remaining.map((m) => m.id),
        room.visibility === "public",
      );
    });
}
if (!process.env.VERCEL)
  setInterval(() => {
    if (mongoose.connection.readyState === 1)
      sweep().catch(() =>
        console.error("Watch party presence cleanup failed."),
      );
  }, 30000).unref();
router.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  const status = err.status || (err.name === "CastError" ? 400 : 503);
  res.status(status).json({
    error: err.status ? err.message : "Watch party unavailable. Please retry.",
  });
});
module.exports = router;
