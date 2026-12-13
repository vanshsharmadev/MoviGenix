import React, { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { api, useEvents } from "./client";
import "./party.css";
export default function PartyBell() {
  const [rows, setRows] = useState([]),
    [open, setOpen] = useState(false),
    [toast, setToast] = useState("");
  const latest = useRef(null),
    seq = useRef(0),
    navigate = useNavigate();
  async function load(announce) {
    const serial = ++seq.current;
    try {
      const data = await api("/notifications");
      if (serial !== seq.current) return;
      if (announce && data[0] && latest.current !== data[0]._id)
        setToast(data[0].text);
      latest.current = data[0]?._id;
      setRows(data);
    } catch {
      if (open) setToast("Could not load party notifications.");
    }
  }
  useEvents(null, true, (e) => {
    if (e.ready || e.personal) load(e.personal);
  });
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 5000);
    return () => clearTimeout(timer);
  }, [toast]);
  return (
    <div className="party-bell">
      <button
        aria-label="Watch party notifications"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <i className="ri-notification-3-line" />{" "}
        {rows.filter((r) => !r.read).length || ""}
      </button>
      {open && (
        <section>
          <h2>Watch party notifications</h2>
          {rows.length ? (
            <button
              onClick={async () => {
                try {
                  await api("/notifications/read", {});
                  await load(false);
                } catch {
                  setToast("Could not mark notifications as read.");
                }
              }}
            >
              Mark all read
            </button>
          ) : (
            <p>No notifications yet.</p>
          )}
          {rows.map((n) => (
            <button
              key={n._id}
              onClick={async () => {
                try {
                  const r = await api("/link/" + n.room);
                  setOpen(false);
                  navigate("/watch-party/" + r.code);
                } catch (err) {
                  setToast(err.message);
                }
              }}
            >
              {n.text}
            </button>
          ))}
        </section>
      )}
      {toast && <p role="status">{toast}</p>}
    </div>
  );
}
