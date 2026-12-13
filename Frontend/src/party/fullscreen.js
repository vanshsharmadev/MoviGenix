export async function enterPlayerFullscreen(surface, video) {
  if (surface.requestFullscreen) {
    await surface.requestFullscreen({ navigationUI: "hide" });
  } else if (surface.webkitRequestFullscreen) {
    surface.webkitRequestFullscreen();
  } else if (video?.webkitEnterFullscreen) {
    video.webkitEnterFullscreen();
  } else {
    throw new Error("Fullscreen unavailable.");
  }
}
