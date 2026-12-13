import { useEffect, useRef, useState } from "react";
import { getSecurePlayerUrl } from "../services/api";
import NxshaPlayerAdapter from "./NxshaPlayerAdapter";
import { getVidukiProgress } from "../utils/vidukiProgress";
import { enterPlayerFullscreen } from "./fullscreen";
function formatTime(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  return Math.floor(total / 60) + ":" + String(total % 60).padStart(2, "0");
}

function NativePlayer({ url, room, host, act, connected }) {
  const surface = useRef(null),
    ref = useRef(null),
    [elapsed, setElapsed] = useState(0),
    [duration, setDuration] = useState(0),
    [muted, setMuted] = useState(false),
    [tracks, setTracks] = useState([]),
    [status, setStatus] = useState("Loading video…"),
    [blocked, setBlocked] = useState(false);
  const { clock, offset } = room;
  const lastStatus = useRef("");
  const statusTimer = useRef(null);
  useEffect(() => () => clearTimeout(statusTimer.current), []);
  const report = (status) => {
    clearTimeout(statusTimer.current);
    if (lastStatus.current === status) return;
    statusTimer.current = setTimeout(() => {
      lastStatus.current = status;
      act("playerStatus", { status }).catch(() => {});
    }, 750);
  };
  const control = (operation, data = {}) =>
    act("control", { operation, revision: clock.revision, ...data }).catch(
      () => {},
    );
  useEffect(() => {
    const video = ref.current;
    let alive = true;
    const sync = () => {
      if (!connected) { video.pause(); return; }
      if (video.readyState < 1) return;
      const elapsed = clock.playing
        ? Math.max(0, Date.now() + (offset || 0) - clock.updatedAt) / 1000
        : 0;
      const target = Math.min(
        video.duration || Infinity,
        clock.position + elapsed * clock.rate,
      );
      if (
        Math.abs(video.currentTime - target) > (clock.playing ? 0.5 : 0.08) &&
        !video.seeking
      )
        video.currentTime = target;
      video.playbackRate = clock.rate;
      if (!clock.playing) {
        video.pause();
        setStatus("Paused");
      } else if (video.paused && !video.ended && !blocked)
        video.play().catch((err) => {
          if (err.name === "AbortError") return;
          if (alive) {
            if (err.name === "NotAllowedError") {
              setBlocked(true);
              setStatus("Press Enable playback to join.");
            } else setStatus("Playback failed. Check the media format and availability.");
          }
        });
    };
    sync();
    video.addEventListener("loadedmetadata", sync);
    const timer = setInterval(sync, 2000);
    return () => {
      alive = false;
      clearInterval(timer);
      video.removeEventListener("loadedmetadata", sync);
    };
  }, [
    clock.playing,
    clock.position,
    clock.rate,
    clock.updatedAt,
    offset,
    connected,
    blocked,
  ]);

  return (
    <div className="party-player" ref={surface}>
      <video
        ref={ref}
        muted={muted}
        onTimeUpdate={e => setElapsed(Math.floor(e.currentTarget.currentTime))}
        onLoadedMetadata={e => {
          const video = e.currentTarget;
          setDuration(Number.isFinite(video.duration) ? video.duration : 0);
          setTracks(Array.from(video.textTracks).filter(track =>
            ["subtitles", "captions"].includes(track.kind)));
        }}
        src={url}
        playsInline
        onWaiting={() => {
          setStatus("Buffering…");
          report("buffering");
        }}
        onPlaying={() => {
          setStatus("Synchronized · Playing");
          report("watching");
        }}
        onPause={() => report("paused")}
        onError={e => setStatus("Movie could not load or decode on this device (media error " + (e.currentTarget.error?.code || "unknown") + ").")}
        onEnded={(e) => {
          if (host && clock.playing)
            control("ended", { duration: e.currentTarget.duration });
        }}
      />
      <div className="party-player-controls">
      <span>{formatTime(elapsed)} / {formatTime(duration)}</span>
      <small aria-live="polite">{connected ? status : "Disconnected · Reconnecting…"}</small>
      {blocked && connected && clock.playing && (
        <button
          onClick={() =>
            ref.current
              .play()
              .then(() => setBlocked(false))
              .catch(() => setStatus("Playback unavailable."))
          }
        >
          Enable playback
        </button>
      )}
      {host && connected && (
        <>
          <button onClick={() => control(clock.playing ? "pause" : "play")}>
            {clock.playing ? "Pause" : "Play"}
          </button>
          <button onClick={() => control("restart")}>Restart</button>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              control("seek", {
                seconds: Number(e.currentTarget.elements.seconds.value),
              });
            }}
          >
            <label>
              Seek to seconds
              <input
                name="seconds"
                type="number"
                required
                min="0"
                max={Math.floor(duration) || 86400}
              />
            </label>
            <button>Seek</button>
          </form>
          <label>
            Speed
            <select
              value={clock.rate}
              onChange={(e) =>
                control("rate", { rate: Number(e.target.value) })
              }
            >
              {[0.5, 1, 1.25, 1.5, 2].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
        </>
      )}
      <button aria-pressed={muted} onClick={() => setMuted(!muted)}>{muted ? "Unmute" : "Mute"}</button>
      <label>Volume<input type="range" min="0" max="1" step=".01" defaultValue="1" onChange={e => {ref.current.volume = Number(e.target.value);}} /></label>
      {tracks.length > 0 && <label>Subtitles<select defaultValue="-1" onChange={e => tracks.forEach((t,i) => {t.mode = i === Number(e.target.value) ? "showing" : "disabled";})}>
        <option value="-1">Off</option>{tracks.map((t,i) => <option key={i} value={i}>{t.label || t.language || "Track " + (i+1)}</option>)}
      </select></label>}
      <button onClick={async () => {
        try {
          if (document.fullscreenElement === surface.current) await document.exitFullscreen();
          else await enterPlayerFullscreen(surface.current, ref.current);
        } catch { setStatus("Fullscreen unavailable."); }
      }}>Fullscreen</button>
      </div>
    </div>
  );
}
function ManualEmbed({ source, room, host, connected, act }) {
  const frame = useRef(null);
  const [unavailable, setUnavailable] = useState(false);
  const [seconds, setSeconds] = useState(null);
  const { id, season, episode, type, title } = room.media;
  useEffect(() => {
    if (source.player !== "Viduki") return;
    const origin = new URL(source.embedUrl).origin;
    const receive = event => {
      if (event.origin !== origin || event.source !== frame.current?.contentWindow) return;
      if (event.data?.type === "viduki:all-servers-failed") setUnavailable(true);
      if (event.data?.type === "MEDIA_DATA") {
        const progress = getVidukiProgress(event.data.data, id, type, season, episode);
        if (progress) {
          setUnavailable(false);
          setSeconds(Math.floor(progress.currentTime));
        }
      }
    };
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [source, id, type, season, episode]);
  return <>
    <p role="status">{unavailable ? "This provider could not load the movie." :
      "Manual playback · " + source.player + " does not provide verified remote play and pause controls. Press Play on each device."}</p>
    <iframe ref={frame} title={title} src={source.embedUrl} allow="autoplay; fullscreen; encrypted-media" allowFullScreen />
    {host && connected && seconds !== null && <button onClick={() => act("timestamp", { seconds }).catch(() => {})}>Share position ({seconds}s)</button>}
    {!host && room.timestamp != null && <small>Host shared {room.timestamp}s. Seek there in your player.</small>}
  </>;
}

export default function Player({ room, host, act, connected }) {
  const { id, type, season, episode } = room.media;
  const [source, setSource] = useState(null),
    [error, setError] = useState(""),
    [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    setSource(null);
    setError("");
    getSecurePlayerUrl(type, id, { season, episode, party: 1 })
      .then((data) => {
        if (alive) setSource(data);
      })
      .catch((err) => {
        if (alive) setError(err.response?.data?.error ||
          "Could not load the movie from the API. Check your connection and sign-in.");
      });
    return () => {
      alive = false;
    };
  }, [id, type, season, episode, attempt]);
  if (room.clock && source?.nativeUrl)
    return (
      <NativePlayer url={source.nativeUrl} room={room} host={host} act={act} connected={connected} />
    );
  if (!source?.nativeUrl && source?.player === "Nxsha")
    return <NxshaPlayerAdapter room={room} host={host} connected={connected} act={act} />;
  if (!source?.nativeUrl && source?.embedUrl && ["Viduki", "VidSrc"].includes(source.player))
    return <ManualEmbed source={source} room={room} host={host} connected={connected} act={act} />;
  return (
    <>
      <p role="status">{error || (source?.nativeUrl && !room.clock ? "A video source is available. Ask the host to select this title again to initialize its playback clock." : source ? "Synchronized playback is unavailable for this title. Choose a movie or episode with an authorized video source." : "Loading player…")}</p>
      {error && <button onClick={() => setAttempt(attempt + 1)}>Retry</button>}
    </>
  );
}
