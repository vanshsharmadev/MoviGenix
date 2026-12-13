import { useEffect, useRef, useState } from "react";
const base =
  (import.meta.env.VITE_BACKEND_URL || "http://localhost:3000") +
  "/api/watch-party";
function options(signal) {
  const token = localStorage.getItem("authToken");
  return {
    credentials: "include",
    signal,
    headers: {
      "X-Party-Request": "1",
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
  };
}
export async function api(path, data) {
  const init = options();
  if (data !== undefined)
    Object.assign(init, {
      method: "POST",
      headers: { ...init.headers, "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
  const start = Date.now();
  const response = await fetch(base + path, init);
  if (response.status === 204) return;
  const result = await response.json();
  if (!response.ok)
    throw Object.assign(new Error(result.error || "Request failed."), {
      status: response.status,
    });
  if (result?.serverTime)
    result.offset = result.serverTime - (start + Date.now()) / 2;
  return result;
}
export function useEvents(room, enabled, listener, listing = false) {
  const ref = useRef(listener);
  const [connected, setConnected] = useState(false);
  useEffect(() => {
    ref.current = listener;
  }, [listener]);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    let retry;
    async function connect() {
      try {
        const response = await fetch(
          base +
            "/events" +
            (room
              ? "?room=" + encodeURIComponent(room)
              : listing
                ? "?listing=1"
                : ""),
          options(controller.signal),
        );
        if (!response.ok) throw new Error();
        const reader = response.body
          .pipeThrough(new TextDecoderStream())
          .getReader();
        let pending = "";
        while (!controller.signal.aborted) {
          const { done, value } = await reader.read();
          if (done) break;
          pending += value;
          let end;
          while ((end = pending.indexOf("\n\n")) >= 0) {
            const block = pending.slice(0, end);
            pending = pending.slice(end + 2);
            if (block.startsWith("data: ")) {
              setConnected(true);
              ref.current(JSON.parse(block.slice(6)));
            }
          }
        }
      } catch {
        /* Reconnect and refresh authoritative state. */
      }
      if (!controller.signal.aborted) {
        setConnected(false);
        retry = setTimeout(connect, 2000);
      }
    }
    connect();
    return () => {
      controller.abort();
      clearTimeout(retry);
    };
  }, [room, enabled, listing]);
  return connected;
}
