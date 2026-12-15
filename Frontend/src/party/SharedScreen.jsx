import { useEffect, useRef, useState } from "react";
import { Room, RoomEvent, Track } from "livekit-client";
import { api } from "./client";
import { enterPlayerFullscreen } from "./fullscreen";
import { getSecurePlayerUrl } from "../services/api";

export default function SharedScreen({ room, host, setChatSurface }) {
  const surface = useRef(null), picture = useRef(null), video = useRef(null), audio = useRef(null);
  const session = useRef(null), capture = useRef(null), starting = useRef(false);
  const [source, setSource] = useState(null), [ready, setReady] = useState(false);
  const [live, setLive] = useState(false), [full, setFull] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [showFullscreenHint, setShowFullscreenHint] = useState(false);
  const [attempt, setAttempt] = useState(0), [needsAudio, setNeedsAudio] = useState(false);
  const { code, mediaVersion, shareEpoch = 0 } = room;
  const { id, type, title, season, episode } = room.media;

  useEffect(() => {
    const rtc = new Room();
    let active = true;
    session.current = rtc;
    const stopTracks = () => {
      capture.current?.getTracks().forEach(track => track.stop());
      capture.current = null;
    };
    rtc.on(RoomEvent.TrackSubscribed, (track) => {
      if (!active) return;
      if (track.source === Track.Source.ScreenShare) {
        track.attach(video.current);
        setLive(true);
      } else if (track.source === Track.Source.ScreenShareAudio) {
        track.attach(audio.current);
        audio.current.play().catch(() => active && setNeedsAudio(true));
      }
    });
    rtc.on(RoomEvent.TrackUnsubscribed, track => {
      track.detach();
      if (active && track.source === Track.Source.ScreenShare) setLive(false);
    });
    rtc.on(RoomEvent.Disconnected, () => {
      if (!active) return;
      stopTracks();
      setReady(false);
      setLive(false);
      setError("Sharing disconnected. Reconnect to continue.");
    });
    async function connect() {
      const credentials = await api("/rooms/" + code + "/stream-token", { mediaVersion, shareEpoch });
      if (host && active) {
        const media = await getSecurePlayerUrl(type, id, { season, episode, party: 1 });
        if (active) setSource(media);
      }
      if (!active) return;
      await rtc.connect(credentials.url, credentials.token);
      if (active) setReady(true);
      else await rtc.disconnect();
    }
    connect().catch(err => active && setError(err.message));
    return () => {
      active = false;
      stopTracks();
      session.current = null;
      rtc.disconnect();
    };
  }, [code, mediaVersion, shareEpoch, host, type, id, season, episode, attempt]);

  useEffect(() => {
    let timer;
    let wasFull = false;
    const changed = () => {
      const entered = document.fullscreenElement === surface.current;
      if (entered === wasFull) return;
      wasFull = entered;
      setFull(entered);
      clearTimeout(timer);
      setShowFullscreenHint(host);
      if (host) timer = setTimeout(() => setShowFullscreenHint(false), 4000);
    };
    document.addEventListener("fullscreenchange", changed);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("fullscreenchange", changed);
    };
  }, [host]);

  useEffect(() => {
    if (!full && !(host && live)) return;
    setChatSurface(surface.current);
    return () => setChatSurface(null);
  }, [full, host, live, setChatSurface]);

  async function share() {
    const rtc = session.current;
    if (!rtc || starting.current || capture.current) return;
    starting.current = true;
    setBusy(true);
    setError("");
    let stream;
    async function stop() {
      stream?.getTracks().forEach(track => track.stop());
      if (session.current !== rtc) return;
      for (const track of stream?.getTracks() || [])
        await rtc.localParticipant.unpublishTrack(track).catch(() => {});
      if (capture.current === stream) capture.current = null;
      setLive(false);
    }
    try {
      if (!window.CropTarget || !navigator.mediaDevices?.getDisplayMedia)
        throw Error("Player sharing requires desktop Chrome, Edge, or another browser with tab region capture.");
      stream = await navigator.mediaDevices.getDisplayMedia({
        video: { displaySurface: "browser" }, audio: true, preferCurrentTab: true,
        selfBrowserSurface: "include", surfaceSwitching: "exclude", systemAudio: "exclude",
      });
      const track = stream.getVideoTracks()[0];
      if (!track?.cropTo || track.getSettings().displaySurface !== "browser")
        throw Error("Choose this watch-party tab to share the complete player.");
      if (session.current !== rtc) throw Error("Room changed.");
      await track.cropTo(await window.CropTarget.fromElement(picture.current));
      if (session.current !== rtc) throw Error("Room changed.");
      capture.current = stream;
      track.addEventListener("ended", stop, { once: true });
      for (const media of stream.getTracks()) {
        await rtc.localParticipant.publishTrack(media, {
          source: media.kind === "video" ? Track.Source.ScreenShare : Track.Source.ScreenShareAudio,
        });
      }
      if (track.readyState === "ended") throw Error("Sharing stopped.");
      if (session.current === rtc) {
        setLive(true);
        if (!stream.getAudioTracks().length) setError("Sharing video only. Enable tab audio in the browser picker to share sound.");
      }
    } catch (err) {
      await stop();
      if (session.current === rtc) setError(err.message || "Sharing could not start.");
    } finally {
      starting.current = false;
      if (session.current === rtc) setBusy(false);
    }
  }

  return (
    <div className={'shared-screen' + (host && (full || live) ? ' shared-host-stage' : '') + (host && live && !full ? ' shared-screen-expanded' : '')} ref={surface}>
      <div className="shared-picture" ref={picture}>
        {host ? source?.nativeUrl ? <video src={source.nativeUrl} controls playsInline /> :
          source?.embedUrl && <iframe title={title} src={source.embedUrl} allow="autoplay; encrypted-media" /> :
          <video ref={video} autoPlay muted playsInline />}
        {!host && !live && <p>Waiting for the host to share the movie…</p>}
      </div>
      <audio ref={audio} autoPlay />
      {host && showFullscreenHint && (
        <div className="shared-fullscreen-hint" role="status">
          {full ? <>Press <kbd>F11</kbd> for browser fullscreen</> : <>If your browser is still fullscreen, press <kbd>F11</kbd> to exit</>}
        </div>
      )}
      <div className="shared-toolbar">
        {!full && (!host || live) && <button onClick={() => enterPlayerFullscreen(surface.current, video.current).catch(() => setError("Fullscreen is unavailable in this browser."))}>Fullscreen</button>}
        {host && !live && <button disabled={!ready || busy} onClick={async () => {
          if (!full) {
            try { await enterPlayerFullscreen(surface.current); }
            catch { setError("Fullscreen unavailable. Use a desktop browser."); }
            return;
          }
          await share();
        }}>{busy ? "Starting…" : full ? "Share this tab with audio" : "Share in fullscreen"}</button>}
        {host && live && !full && <button onClick={() => {
          setReady(false); setLive(false); setError(""); setAttempt(n => n + 1);
        }}>Stop sharing</button>}
        {needsAudio && <button onClick={async () => {
          try { await session.current.startAudio(); await audio.current.play(); setNeedsAudio(false); }
          catch { setError("Audio playback is blocked."); }
        }}>Enable sound</button>}
        {error && <span role="status">{error}</span>}
        {error && !ready && <button onClick={() => { setError(""); setAttempt(n => n + 1); }}>Reconnect</button>}
      </div>
    </div>
  );
}
