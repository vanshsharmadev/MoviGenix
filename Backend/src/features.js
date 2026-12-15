const mongoose = require("mongoose");
const fs = require("node:fs");
const path = require("node:path");
const directory = path.join(__dirname, "feature-definitions");
const definitions = fs.readdirSync(directory).filter(file => file.endsWith(".json"))
  .map(file => JSON.parse(fs.readFileSync(path.join(directory, file), "utf8")));
const catalog = [
  [
    "phoneLogin",
    "Phone OTP login",
    "Authentication",
    "Send and verify phone codes, including account linking.",
  ],
  [
    "googleLogin",
    "Google sign-in",
    "Authentication",
    "Sign in and register with Google.",
  ],
  [
    "passwordReset",
    "Password recovery",
    "Authentication",
    "Request and redeem password reset emails.",
  ],
  ["search", "Search", "Discovery", "Search movies, series and people."],
  [
    "recommendations",
    "Recommendations",
    "Discovery",
    "Personalized and watch-history recommendations.",
  ],
  [
    "playback",
    "Video playback",
    "Watching",
    "Start movie and episode players. Already loaded external players may finish.",
  ],
  [
    "watchlist",
    "Watchlist updates",
    "Library",
    "Add or remove saved titles. Existing lists remain available.",
  ],
  [
    "favorites",
    "Favorite updates",
    "Library",
    "Add or remove favorites. Existing favorites remain available.",
  ],
  [
    "watchHistory",
    "Watch history updates",
    "Library",
    "Save or remove continue-watching progress.",
  ],
  [
    "notifications",
    "Release reminders",
    "Library",
    "Manage Notify Me subscriptions.",
  ],
  [
    "ads",
    "Player advertisements",
    "Watching",
    "Serve and track advertisements in the player.",
  ],
].map(([key, name, category, description]) => ({
  key,
  name,
  category,
  description,
})).concat(definitions.map(({ key, name, category, description }) => ({ key, name, category, description })));
const schema = new mongoose.Schema(
  {
    _id: String,
    enabled: { type: Boolean, required: true },
    updatedBy: mongoose.Schema.Types.ObjectId,
  },
  { timestamps: true },
);
const Feature = mongoose.model("Feature", schema);
async function snapshot() {
  const rows = await Feature.find({}).lean();
  const stored = new Map(rows.map((row) => [row._id, row]));
  return catalog.map((item) => ({
    ...item,
    enabled: stored.get(item.key)?.enabled ?? true,
    updatedAt: stored.get(item.key)?.updatedAt || null,
  }));
}
async function read(req, res, next) {
  try {
    res.set("Cache-Control", "no-store");
    res.json({ features: await snapshot() });
  } catch (error) {
    next(error);
  }
}
async function update(req, res, next) {
  if (
    !catalog.some((item) => item.key === req.params.key) ||
    typeof req.body?.enabled !== "boolean" ||
    Object.keys(req.body).some((key) => key !== "enabled")
  )
    return res
      .status(400)
      .json({ error: "Choose a valid feature and enabled value." });
  try {
    await Feature.findOneAndUpdate(
      { _id: req.params.key },
      { $set: { enabled: req.body.enabled, updatedBy: req.user._id } },
      { upsert: true, runValidators: true },
    );
    return read(req, res, next);
  } catch (error) {
    next(error);
  }
}
function featureForPath(path) {
  if (/^\/api\/auth\/phone\//.test(path)) return "phoneLogin";
  if (path === "/api/auth/google") return "googleLogin";
  if (/^\/api\/auth\/(forgot-password|reset-password)$/.test(path))
    return "passwordReset";
  if (path.startsWith("/api/movies/search/")) return "search";
  if (
    /^\/api\/movies\/(recommendations|because-you-watched|web-series\/recommendations)$/.test(
      path,
    )
  )
    return "recommendations";
  if (path.startsWith("/api/movies/embed/")) return "playback";
  if (path.startsWith("/api/auth/watchlist/")) return "watchlist";
  if (path.startsWith("/api/auth/favorites/")) return "favorites";
  if (path.startsWith("/api/auth/continue-watching")) return "watchHistory";
  if (path === "/api/auth/notify-me") return "notifications";
  if (path.startsWith("/api/ads/player/")) return "ads";
  return definitions.find(({ apiPrefix }) =>
    apiPrefix && (path === apiPrefix || path.startsWith(apiPrefix + "/"))
  )?.key ?? null;
}
async function enforce(req, res, next) {
  const key = featureForPath(req.path.replace(/\/+$/, ""));
  if (!key) return next();
  try {
    const keys = key === "playback" && req.query?.party === "1" ? [key, "watchTogether"] : [key];
    for (const candidate of keys) {
      const feature = await Feature.findById(candidate).lean();
      if (feature?.enabled === false)
      return res
        .status(403)
        .json({
          code: "FEATURE_DISABLED",
          feature: candidate,
          error: `${catalog.find((item) => item.key === candidate).name} is temporarily unavailable.`,
        });
    }
    next();
  } catch (error) {
    next(error);
  }
}
module.exports = { read, update, enforce, featureForPath };
