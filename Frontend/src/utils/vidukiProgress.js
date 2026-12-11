// Viduki sends a snapshot of its watch history, including other titles and episodes.
export function getVidukiProgress(history, id, type, season, episode) {
  const entry = history?.[id];
  if (!entry || String(entry.id) !== String(id) || entry.type !== type) return null;

  let progress = entry.progress;
  if (type === "tv") {
    const item = entry.show_progress?.[`s${season}e${episode}`];
    if (!item || String(item.season) !== String(season) || String(item.episode) !== String(episode)) return null;
    if (entry.last_season_watched != null && String(entry.last_season_watched) !== String(season)) return null;
    if (entry.last_episode_watched != null && String(entry.last_episode_watched) !== String(episode)) return null;
    progress = item.progress;
  }

  const { watched, duration } = progress ?? {};
  if (!Number.isFinite(watched) || watched < 0 || !Number.isFinite(duration) || duration <= 0) return null;
  return { event: "timeupdate", currentTime: Math.min(watched, duration), duration };
}
