import { useEffect, useRef, useState } from "react";

const origin = "https://nxsha.space";

export default function NxshaPlayerAdapter({ room, host, connected, act }) {
  const { type, id, season, episode, title } = room.media;
  const path = type === "movie" ? `movie/${id}` : `tv/${id}/${season}/${episode}`;
  const historyId = "movigenix:" + path.replaceAll("/", ":");
  const frame = useRef(null);
  const session = useRef(null);
  const [seconds, setSeconds] = useState(null);
  const [canSeek, setCanSeek] = useState(false);
  const [unsupported, setUnsupported] = useState(false);

  useEffect(() => {
    const player = frame.current;
    const url = new URL("/embed/" + path, origin);
    url.search = new URLSearchParams({
      history: "1", parent_origin: window.location.origin, history_id: historyId,
    });
    const reset = () => {
      session.current = null;
      setSeconds(null);
      setCanSeek(false);
      setUnsupported(false);
    };
    const subscribe = () => {
      reset();
      player.contentWindow.postMessage({ type: "nxsha:subscribe", version: 1, historyId }, origin);
    };
    const receive = (message) => {
      if (message.origin !== origin || message.source !== player.contentWindow) return;
      const data = message.data;
      if (data?.type !== "nxsha:history" || data.version !== 1 || data.historyId !== historyId ||
          typeof data.sessionId !== "string" || !data.sessionId || !Number.isSafeInteger(data.sequence)) return;
      if (data.media?.type !== type || String(data.media.id) !== String(id) ||
          (type === "tv" && (data.media.season !== season || data.media.episode !== episode))) {
        reset();
        return;
      }
      if (data.event === "ready" && session.current?.id !== data.sessionId) {
        reset();
        session.current = { id: data.sessionId, sequence: -1 };
      }
      if (data.event === "unsupported") {
        reset();
        setUnsupported(true);
        return;
      }
      const current = session.current;
      if (!current || current.id !== data.sessionId || data.sequence <= current.sequence) return;
      current.sequence = data.sequence;
      setCanSeek(data.capabilities?.seek === true);
      const position = data.playback?.currentTime;
      if (Number.isFinite(position) && position >= 0 && position <= data.playback.duration)
        setSeconds(Math.floor(position));
    };
    window.addEventListener("message", receive);
    player.addEventListener("load", subscribe);
    player.src = url.href;
    return () => {
      window.removeEventListener("message", receive);
      player.removeEventListener("load", subscribe);
      session.current = null;
    };
  }, [path, historyId, id, type, season, episode]);

  function seek() {
    if (!session.current || !canSeek) return;
    frame.current.contentWindow.postMessage({
      type: "nxsha:seek", version: 1, historyId,
      sessionId: session.current.id, currentTime: room.timestamp,
    }, origin);
  }

  return (
    <>
      <iframe ref={frame} title={title + " — Nxsha player"}
        allow="autoplay; fullscreen; picture-in-picture" allowFullScreen />
      <p>Manual playback · Press play or pause on your own device.</p>
      {unsupported && <small>This source cannot report its position or receive a timestamp.</small>}
      {host && seconds !== null && connected && (
        <button onClick={() => act("timestamp", { seconds }).catch(() => {})}>
          Share position ({seconds}s)
        </button>
      )}
      {!host && room.timestamp != null && (
        <p>Host shared {room.timestamp}s. {canSeek && <button onClick={seek}>Jump to position</button>}</p>
      )}
    </>
  );
}
