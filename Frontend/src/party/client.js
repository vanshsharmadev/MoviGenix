import { backendOrigin } from "../services/backendOrigin";
import { useEffect, useRef, useState } from "react";
const base =
  backendOrigin +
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
let clockSample;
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
  if (!response.headers.get("content-type")?.includes("application/json"))
    throw Object.assign(new Error("Room API returned an unexpected response. Check the production API URL."), { status: response.status });
  const result = await response.json();
  if (!response.ok)
    throw Object.assign(new Error(result.error || "Request failed."), {
      status: response.status,
    });
  if (result?.serverTime) {
    const end = Date.now();
    const delay = end - start;
    if (!clockSample || delay <= clockSample.delay || end - clockSample.at > 60000)
      clockSample = { delay, at: end, offset: result.serverTime - (start + end) / 2 };
    result.offset = clockSample.offset;
  }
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
      const request = new AbortController();
      let watchdog;
      const abort = () => request.abort();
      const expectHeartbeat = () => {
        clearTimeout(watchdog);
        watchdog = setTimeout(abort, 40000);
      };
      controller.signal.addEventListener("abort", abort, { once: true });
      expectHeartbeat();
      try {
        const response = await fetch(
          base +
            "/events" +
            (room
              ? "?room=" + encodeURIComponent(room)
              : listing
                ? "?listing=1"
                : ""),
          options(request.signal),
        );
        if (!response.ok || !response.headers.get("content-type")?.includes("text/event-stream")) {
          if (import.meta.env.DEV) console.warn("Watch Party event stream unavailable", response.status);
          throw new Error();
        }
        const reader = response.body
          .pipeThrough(new TextDecoderStream())
          .getReader();
        let pending = "";
        while (!controller.signal.aborted) {
          const { done, value } = await reader.read();
          if (done) break;
          expectHeartbeat();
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
      } finally {
        clearTimeout(watchdog);
        request.abort();
        controller.signal.removeEventListener("abort", abort);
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
