import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, useEvents } from "./client";
import "./party.css";

export default function PartyToasts() {
  const [queue, setQueue] = useState([]);
  const [paused, setPaused] = useState(false);
  const [error, setError] = useState("");
  const latest = useRef("");
  const navigate = useNavigate();
  const [current, setCurrent] = useState(null);
  const pending = useRef(null);
  const next = queue[0];
  useEffect(() => {
    if (current || !next) return;
    let active = true;
    let retry;
    const claim = async () => {
      try {
        if (pending.current?.id !== next._id) {
          pending.current = { id: next._id, promise: api("/notifications/claim", { id: next._id }) };
        }
        const { claimed } = await pending.current.promise;
        if (!active) return;
        if (claimed) setCurrent(next);
        setQueue(rows => rows.filter(row => row._id !== next._id));
      } catch {
        if (!active) return;
        pending.current = null;
        retry = setTimeout(claim, 3000);
      }
    };
    claim();
    return () => { active = false; clearTimeout(retry); };
  }, [current, next]);
  useEffect(() => {
    const muted = event => {
      const matches = row => row?.kind === "chat" && row.room === event.detail;
      setQueue(rows => rows.filter(row => !matches(row)));
      if (matches(current)) dismiss();
    };
    window.addEventListener("party-message-notifications-muted", muted);
    return () => window.removeEventListener("party-message-notifications-muted", muted);
  }, [current]);

  async function refresh() {
    try {
      const rows = await api("/notifications");
      const fresh = rows.filter(row => !row.read && row._id > latest.current);
      if (rows[0] && rows[0]._id > latest.current) latest.current = rows[0]._id;
      if (fresh.length) setQueue(previous => [...previous, ...fresh.reverse()]);
    } catch { /* Retry on the next refresh. */ }
  }
  const connected = useEvents(null, true, event => {
    if (event.ready || event.personal) refresh();
  });
  useEffect(() => {
    if (connected) return;
    refresh();
    const timer = setInterval(refresh, 30000);
    return () => clearInterval(timer);
  }, [connected]);

  function dismiss() {
    setCurrent(null);
    setError("");
    setPaused(false);
  }
  useEffect(() => {
    if (!current || paused || error) return;
    const timer = setTimeout(() => dismiss(), 8000);
    return () => clearTimeout(timer);
  }, [current, paused, error]);

  if (!current) return null;
  return <aside className="party-toast" aria-label="Watch Together notification"
    onMouseEnter={() => setPaused(true)} onMouseLeave={e => setPaused(e.currentTarget.contains(document.activeElement))}
    onFocus={() => setPaused(true)} onBlur={e => setPaused(e.currentTarget.contains(e.relatedTarget))}>
    <strong>{current.kind === "chat" ? current.name + " · Room message" : "Watch Together"}</strong>
    <p role="status">{error || current.text}</p>
    {!error && <button type="button" onClick={async () => {
      try {
        const room = await api("/link/" + current.room);
        dismiss();
        navigate("/watch-party/" + room.code);
      } catch (err) { setError(err.message); }
    }}>Open room →</button>}
    <button className="party-toast-close" type="button" aria-label="Dismiss notification" onClick={() => dismiss()}>×</button>
  </aside>;
}
