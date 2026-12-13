// This map is operator-controlled and contains only sources licensed for all
// eligible signed-in viewers. Never accept a playable URL from a room client.
const sources = new Map();
for (const [key, value] of Object.entries(
  JSON.parse(process.env.PARTY_MEDIA_SOURCES || "{}"),
)) {
  if (
    !/^(movie\/\d+|tv\/\d+\/\d+\/\d+)$/.test(key) ||
    new URL(value).protocol !== "https:"
  ) {
    throw new Error("Invalid PARTY_MEDIA_SOURCES configuration");
  }
  sources.set(key, value);
}
console.info("[Watch Party] Authorized media mappings:", sources.size);
function sourceFor(m) {
  if (!m) return null;
  return sources.get(
    m.type === "movie"
      ? "movie/" + m.id
      : ["tv", m.id, m.season, m.episode].join("/"),
  );
}
function position(state, now = Date.now()) {
  return Math.min(
    86400,
    state.position +
      (state.playing
        ? (Math.max(0, now - state.updatedAt) / 1000) * state.rate
        : 0),
  );
}
module.exports = { sourceFor, position };
