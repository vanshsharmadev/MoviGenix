import { createPortal } from "react-dom";
import { Message, MessageAvatar, MessageContent, MessageHeader, MessageFooter } from "@/components/ui/message";
import { Bubble, BubbleContent } from "@/components/ui/bubble";
import React, {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { api, useEvents } from "./client";
import { Browser, Modal, Settings } from "./Forms";
import Player from "./Player";
import SharedScreen from "./SharedScreen";
import "./party.css";

const label = (media) =>
  media
    ? media.title +
      (media.type === "tv" ? " · S" + media.season + " E" + media.episode : "")
    : "Waiting for a title";
function RoomMembers({ room }) {
  if (!room.count) return null;
  const members = room.memberPreview ?? [{ name: room.host, avatar: room.avatar }];
  const extra = Math.max(0, room.count - members.length);
  return (
    <div className="room-member-stack" role="img"
      aria-label={`${room.count} room members: ${members.map(m => m.name || "Member").join(", ")}${extra ? ` and ${extra} more` : ""}`}>
      {members.map(({ name, avatar }, index) => (
        <span className="room-member-face" key={index} title={name || "Member"}>
          {(name?.trim()[0] || "?").toUpperCase()}
          {avatar && <img key={avatar} src={avatar} alt="" loading="lazy"
            onError={event => { event.currentTarget.hidden = true; }} />}
        </span>
      ))}
      {extra > 0 && <span className="room-member-face room-member-extra">+{extra}</span>}
    </div>
  );
}

function Dashboard() {
  const navigate = useNavigate(),
    location = useLocation();
  const initial = new URLSearchParams(location.search);
  const [create, setCreate] = useState(initial.has("id")),
    [code, setCode] = useState(""),
    [rows, setRows] = useState(null),
    [mine, setMine] = useState(false),
    [page, setPage] = useState(0);
  const [search, setSearch] = useState(""),
    [filter, setFilter] = useState("all"),
    [error, setError] = useState("");
  const [debounced, setDebounced] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebounced(search);
      setPage(0);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);
  const seq = useRef(0);
  const refresh = useCallback(async () => {
    const serial = ++seq.current;
    try {
      const data = await api(
        "/rooms?mine=" +
          Number(mine) +
          "&page=" +
          page +
          "&filter=" +
          filter +
          "&search=" +
          encodeURIComponent(debounced),
      );
      if (seq.current === serial) {
        setRows(data);
        setError("");
      }
    } catch (err) {
      if (seq.current === serial) setError(err.message);
    }
  }, [mine, page, filter, debounced]);
  useEffect(() => {
    setRows(null);
    refresh();
  }, [refresh]);
  useEvents(
    null,
    true,
    (event) => {
      if (event.ready || event.listing || (mine && event.personal)) refresh();
    },
    true,
  );
  const visible = rows || [];
  return (
    <div className="party party-dashboard">
      <header className="party-hero">
        <div>
          <h1>Watch Together</h1>
          <p>Pick a movie, invite friends, and watch in the same room.</p>
          <button className="party-primary" onClick={() => setCreate(true)}>
            <i className="ri-add-line" aria-hidden="true" /> Create watch party
          </button>
        </div>
        <form
          className="party-code-form"
          onSubmit={(e) => {
            e.preventDefault();
            navigate("/watch-party/" + code.trim().toUpperCase());
          }}
        >
          <label>
            Have a room code?
            <input
              aria-label="Room code"
              autoCapitalize="characters"
              spellCheck={false}
              required
              pattern="[a-fA-F0-9]{10}"
              maxLength={10}
              value={code}
              onChange={(e) => setCode(e.target.value.trim().toUpperCase())}
              placeholder="10-character code"
            />
          </label>
          <button>Join room</button>
        </form>
      </header>
      <section className="party-directory" aria-label="Watch party rooms">
        <div className="party-switch" aria-label="Room list">
          {["Public rooms", "My rooms"].map((name, i) => (
            <button
              key={name}
              aria-pressed={mine === Boolean(i)}
              onClick={() => {
                setMine(Boolean(i));
                setPage(0);
              }}
            >
              {name}
            </button>
          ))}
        </div>
        <div className="party-filters">
          <input
            aria-label="Search rooms"
            placeholder="Search rooms, hosts or titles"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select
            aria-label="Room filter"
            value={filter}
            onChange={(e) => {
              setFilter(e.target.value);
              setPage(0);
            }}
          >
            {["all", "available", "watching", "waiting", "popular"].map((x) => (
              <option key={x} value={x}>
                {
                  {
                    all: "All rooms",
                    available: "Open seats",
                    watching: "Watching now",
                    waiting: "Waiting for a title",
                    popular: "Most participants",
                  }[x]
                }
              </option>
            ))}
          </select>
        </div>
        <div className="party-grid">
          {visible.map((r) => (
            <article className="directory-room" key={r.code}>
              <div className="directory-room__art">
                <i aria-hidden="true" className="ri-film-line" />
                {r.media?.poster && (
                  <img alt="" loading="lazy" src={"https://image.tmdb.org/t/p/w500" + r.media.poster}
                    onError={event => { event.currentTarget.hidden = true; }} />
                )}
                <span className="directory-room__status">
                  <i aria-hidden="true" className={r.ended ? "ri-stop-circle-line" : r.locked ? "ri-lock-line" : r.media ? "ri-play-circle-line" : "ri-time-line"} />
                  {r.ended ? "Ended" : r.locked ? "Locked" : r.media ? "Watching" : "Waiting"}
                </span>
              </div>
              <div className="directory-room__body">
                <div className="directory-room__identity">
                  <span>{r.name}</span>
                  <h3>{label(r.media)}</h3>
                </div>
                {r.description && <p>{r.description}</p>}
                <div className="directory-room__host">
                  <span>Hosted by {r.host}</span>
                  <time dateTime={r.createdAt}>{new Date(r.createdAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}</time>
                </div>
                <div className="directory-room__members">
                  <RoomMembers room={r} />
                  <span>{r.count} / {r.capacity} seats</span>
                </div>
                {!r.ended && (
                  <Link className="directory-room__join" to={"/watch-party/" + r.code}
                    aria-label={(mine ? "Return to " : "Join ") + r.name}>
                    {mine ? "Return to room" : "Join room"} <i className="ri-arrow-right-line" aria-hidden="true" />
                  </Link>
                )}
              </div>
            </article>
          ))}
        </div>
        {rows === null && !error && <p role="status">Loading rooms…</p>}
        {rows && !visible.length && !error && (
          <div className="party-empty">
            <i className="ri-group-line" aria-hidden="true" />
            <h3>
              {search || filter !== "all"
                ? "No matching rooms"
                : mine
                  ? "You haven’t joined a room yet"
                  : "No public rooms yet"}
            </h3>
            <p>
              {search || filter !== "all"
                ? "Try another search or filter."
                : "Create a watch party or enter a friend’s room code above."}
            </p>
          </div>
        )}
        {(page > 0 || visible.length === 24) && (
          <div className="party-pagination">
            <button disabled={!page} onClick={() => setPage(page - 1)}>
              Previous
            </button>
            <button
              disabled={visible.length < 24}
              onClick={() => setPage(page + 1)}
            >
              Next
            </button>
          </div>
        )}
      </section>
      {error && (
        <div role="alert">
          {error} <button onClick={refresh}>Retry</button>
        </div>
      )}
      {create && (
        <Settings
          close={() => setCreate(false)}
          save={async (values) => {
            if (initial.has("id"))
              values.media = {
                id: Number(initial.get("id")),
                type: initial.get("type"),
                title: initial.get("title"),
                season: Number(initial.get("season") || 1),
                episode: Number(initial.get("episode") || 1),
              };
            const room = await api("/rooms", values);
            navigate("/watch-party/" + room.code);
          }}
        />
      )}
    </div>
  );
}

function ChatText({ message, me }) {
  const parts = [];
  let offset = 0;
  for (const { start, end, memberId } of message.mentions || []) {
    parts.push(message.text.slice(offset, start),
      <mark className="room-mention" key={start} title={memberId === me ? "Mentioned you" : undefined}>
        {message.text.slice(start, end)}
      </mark>);
    offset = end;
  }
  return <p>{parts}{message.text.slice(offset)}</p>;
}

function Room({ code }) {
  const { user } = useAuth(),
    navigate = useNavigate();
  const [savingMute, setSavingMute] = useState(false);
  const composer = useRef(null);
  const [caret, setCaret] = useState(null);
  const [choice, setChoice] = useState(0);
  const [mentionIds, setMentionIds] = useState([]);
  const playbackSurface = useRef(null);
  const [chatSurface, setChatSurface] = useState(null);
  const [chatOpen, setChatOpen] = useState(false);
  useEffect(() => {
    const changed = () => {
      const target = document.fullscreenElement;
      if (target && target.tagName !== "IFRAME" && target.tagName !== "VIDEO" && playbackSurface.current?.contains(target)) setChatSurface(target);
      else if (playbackSurface.current) setChatSurface(null);
    };
    document.addEventListener("fullscreenchange", changed);
    return () => document.removeEventListener("fullscreenchange", changed);
  }, []);
  useEffect(() => { if (!chatSurface) setChatOpen(false); }, [chatSurface]);
  const [sending, setSending] = useState(false);
  const me = String(user?._id || user?.id);
  const base = "/rooms/" + encodeURIComponent(code);
  const [room, setRoom] = useState(null),
    [messages, setMessages] = useState([]),
    [password, setPassword] = useState(false),
    [error, setError] = useState(""),
    [modal, setModal] = useState(""),
    [reply, setReply] = useState(null);
  const [tab, setTab] = useState("Chat"),
    [text, setText] = useState(""),
    [unread, setUnread] = useState(0);
  const lastMessage = useRef(null),
    seq = useRef(0),
    log = useRef(null),
    stick = useRef(true);
  const alive = useRef(true),
    lastTyped = useRef(0);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 2000);
    return () => clearInterval(timer);
  }, []);
  const join = useCallback(
    async (pass) => {
      try {
        const r = await api(base + "/join", pass ? { password: pass } : {});
        if (alive.current) {
          setRoom(r);
          setPassword(false);
          setError("");
        }
      } catch (err) {
        if (alive.current) {
          if (err.status === 428) setPassword(true);
          setError(err.message);
        }
      }
    },
    [base],
  );
  useEffect(() => {
    alive.current = true;
    join();
    return () => {
      alive.current = false;
    };
  }, [join]);
  const refresh = async () => {
    const serial = ++seq.current;
    try {
      const r = await api(base);
      if (!alive.current) return;
      setRoom((prev) => (prev && r.__v >= prev.__v ? r : prev));
      if (serial !== seq.current) return;
      const h = await api(base + "/messages");
      if (!alive.current || serial !== seq.current) return;
      setMessages((prev) => {
        const all = new Map([...prev, ...h].map((m) => [m._id, m]));
        return [...all.values()].sort((a, b) => a._id.localeCompare(b._id));
      });
      if (lastMessage.current && tab !== "Chat") {
        const added = h.filter(
          (m) => m._id > lastMessage.current && m.kind === "chat",
        ).length;
        setUnread((v) => v + added);
      }
      lastMessage.current = h.at(-1)?._id;
    } catch (err) {
      if (alive.current && serial === seq.current) {
        setError(err.message);
        if (err.status === 404 && room?._id) {
          try {
            const current = await api("/link/" + room._id);
            if (current.code !== code) {
              navigate("/watch-party/" + current.code, { replace: true });
              return;
            }
          } catch {
            /* ended */
          }
        }
        if ([403, 404].includes(err.status)) setRoom(null);
      }
    }
  };
  const connected = useEvents(code, !!room, (event) => {
    if (event.ready || event.room) refresh();
  });
  const joined = !!room;
  const [polling, setPolling] = useState(false);
  useEffect(() => {
    setPolling(false);
    if (!joined || connected) return;
    let active = true;
    let timer;
    async function poll() {
      try {
        const snapshot = await api(base);
        if (!active) return;
        setRoom(current => current && snapshot.__v >= current.__v ? snapshot : current);
        setPolling(true);
      } catch (err) {
        if (!active) return;
        setPolling(false);
        if ([401, 403, 404].includes(err.status)) {
          setError(err.message);
          setRoom(null);
          return;
        }
      }
      if (active) timer = setTimeout(poll, 2500);
    }
    poll();
    return () => { active = false; clearTimeout(timer); };
  }, [base, joined, connected]);
  useEffect(() => {
    if (!joined) return;
    const beat = () =>
      api(base + "/presence", {})
        .then(() => api(base))
        .then((r) => {
          if (alive.current)
            setRoom((prev) => (prev && r.__v >= prev.__v ? r : prev));
        })
        .catch((err) => {
          if (alive.current) {
            setError(err.message);
            if ([403, 404].includes(err.status)) setRoom(null);
          }
        });
    beat();
    const timer = setInterval(beat, 30000);
    return () => clearInterval(timer);
  }, [joined, base]);
  useEffect(() => {
    if (tab === "Chat" && stick.current && log.current)
      log.current.scrollTop = log.current.scrollHeight;
  }, [messages, tab, chatOpen, chatSurface]);
  const act = async (action, extra = {}) => {
    try {
      const r = await api(base + "/action", {
        ...extra,
        action,
        version: room.__v,
        mediaVersion: room.mediaVersion,
      });
      if (action === "end" || action === "leave") navigate("/watch-party");
      else setRoom((prev) => (prev && r.__v >= prev.__v ? r : prev));
      setError("");
      return r;
    } catch (err) {
      setError(err.message);
      if (err.status === 409) await refresh();
      throw err;
    }
  };
  const run = (action, data) => act(action, data).catch(() => {});
  if (!room)
    return (
      <div className="party">
        <Link to="/watch-party">← Watch Together</Link>
        <h1>Join watch party</h1>
        <p role="status">{error || "Opening invitation…"}</p>
        <button onClick={() => join()}>Retry</button>
        {password && (
          <Modal title="Private room" close={() => setPassword(false)}>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                join(e.currentTarget.elements.password.value);
              }}
            >
              <label>
                Room password
                <input
                  type="password"
                  required
                  name="password"
                  autoComplete="off"
                />
              </label>
              <p role="alert">{error}</p>
              <button>Join room</button>
            </form>
          </Modal>
        )}
      </div>
    );
  const muted = room.members.some((member) => member.id === me && member.muted);
  const chatAvailable = room.chat && !muted;
  const host = room.host === me,
    canSwitch = host,
    canQueue = host || room.queuing === "everyone";
  const activity = messages.filter((message) => message.kind !== "chat");
  const conversation = messages.filter((message) => message.kind === "chat");
  const match = caret === null ? null : text.slice(0, caret).match(/(?:^|\s)@([^@\n]*)$/u);
  const matches = match && chatAvailable && !sending
    ? room.members.filter(m => m.id !== me && m.name?.toLowerCase().startsWith(match[1].toLowerCase())).slice(0, 8)
    : [];
  const activeChoice = Math.min(choice, matches.length - 1);
  function chooseMention(member) {
    const start = caret - match[1].length - 1;
    const prefix = text.slice(0, start) + "@" + member.name + " ";
    const next = prefix + text.slice(caret);
    if (next.length > 1000) return;
    setText(next);
    setMentionIds(ids => [member.id, ...ids.filter(id => id !== member.id)]);
    setCaret(null);
    requestAnimationFrame(() => {
      composer.current?.focus();
      composer.current?.setSelectionRange(prefix.length, prefix.length);
    });
  }
  const alertsMuted = Boolean(room.members.find(member => member.id === me)?.messageNotificationsMuted);
  async function toggleMessageAlerts() {
    if (savingMute) return;
    setSavingMute(true);
    try {
      const updated = await api(base + "/message-notifications", { muted: !alertsMuted });
      setRoom(prev => prev && updated.__v >= prev.__v ? updated : prev);
      if (!alertsMuted) window.dispatchEvent(new CustomEvent("party-message-notifications-muted", { detail: room._id }));
    } catch (err) { setError(err.message); }
    finally { setSavingMute(false); }
  }
  const sidebar = (
        <section
          className={
            "room-sidebar" + (tab === "Chat" ? " room-sidebar-chat" : "")
          }
        >
          {chatSurface ? <div className="party-chat-heading"><strong>Room chat</strong><button onClick={() => setChatOpen(false)} aria-label="Close room chat">✕</button></div> : <nav className="party-tabs" aria-label="Room activity">
            {["Chat", "People", "Queue", "Suggestions", "History"].map((t) => (
              <button
                aria-pressed={tab === t}
                key={t}
                onClick={() => {
                  setTab(t);
                  if (t === "Chat") setUnread(0);
                }}
              >
                {t}
                {t === "Chat" && unread ? " (" + unread + ")" : ""}
              </button>
            ))}
          </nav>}
          {tab === "Chat" && (
            <>
              <button type="button" className="chat-alert-toggle" aria-pressed={alertsMuted}
                disabled={savingMute} onClick={toggleMessageAlerts}>
                {alertsMuted ? "Unmute message alerts" : "Mute message alerts"}
              </button>
              <div
                className="party-log chat-thread"
                role="log"
                aria-label="Room conversation"
                aria-live="polite"
                data-lenis-prevent=""
                ref={log}
                onScroll={(e) => {
                  const el = e.currentTarget;
                  stick.current =
                    el.scrollHeight - el.scrollTop - el.clientHeight < 56;
                }}
              >
                {messages.length >= 50 && (
                  <button
                    onClick={async () => {
                      try {
                        const older = await api(
                          base + "/messages?before=" + messages[0]._id,
                        );
                        setMessages((prev) => [
                          ...older.filter(
                            (m) => !prev.some((p) => p._id === m._id),
                          ),
                          ...prev,
                        ]);
                      } catch (err) {
                        setError(err.message);
                      }
                    }}
                  >
                    Older messages
                  </button>
                )}
                {activity.length > 0 && (
                  <details className="room-events">
                    <summary>
                      Room updates <span>{activity.length}</span>
                    </summary>
                    <ul>
                      {activity.map((event) => (
                        <li key={event._id}>
                          <span>{event.text}</span>
                          <time dateTime={event.createdAt}>
                            {new Date(event.createdAt).toLocaleTimeString([], {
                              hour: "numeric",
                              minute: "2-digit",
                            })}
                          </time>
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
                {!conversation.length && (
                  <div className="chat-welcome">
                    <i className="ri-chat-3-line" aria-hidden="true" />
                    <strong>Room chat</strong>
                    <span>Messages are visible to everyone in this room.</span>
                  </div>
                )}
                {conversation.map((message) => {
                  const time = new Date(message.createdAt);
                  const stamp = (
                    <time
                      dateTime={time.toISOString()}
                      title={time.toLocaleString()}
                    >
                      {time.toLocaleTimeString([], {
                        hour: "numeric",
                        minute: "2-digit",
                      })}
                    </time>
                  );
                  const own = message.sender === me;
                  const original =
                    message.reply &&
                    messages.find((item) => item._id === message.reply);
                  return (
                    <Message
                      key={message._id}
                      align={own ? "end" : "start"}
                      className={"chat-entry" + (own ? " chat-own" : "")}
                    >
                      <MessageAvatar className="chat-avatar" aria-hidden="true">
                          {message.avatar ? (
                            <img src={message.avatar} alt="" />
                          ) : (
                            (message.name || "?").slice(0, 1)
                          )}
                      </MessageAvatar>
                      <MessageContent className="chat-content">
                        <MessageHeader className="chat-byline">
                          <strong>{own ? "You" : message.name}</strong>
                          {message.sender === room.host && (
                            <span className="chat-host">Host</span>
                          )}
                          {stamp}
                        </MessageHeader>
                        <Bubble align={own ? "end" : "start"}><BubbleContent className="chat-bubble">
                          {message.reply && (
                            <blockquote>
                              {original && <strong>{original.name}</strong>}
                              {original?.text || "Earlier message"}
                            </blockquote>
                          )}
                          <ChatText message={message} me={me} />
                        </BubbleContent></Bubble>
                        {chatAvailable && (
                          <MessageFooter><button
                            className="chat-reply"
                            aria-label={"Reply to " + message.name}
                            onClick={() => {
                              setReply(message);
                              composer.current?.focus();
                            }}
                          >
                            <i className="ri-reply-line" aria-hidden="true" />{" "}
                            Reply
                          </button></MessageFooter>
                        )}
                      </MessageContent>
                    </Message>
                  );
                })}
              </div>
              <form
                className="chat-composer"
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!chatAvailable || sending || !text.trim()) return;
                  setSending(true);
                  try {
                    await act("chat", { text, reply: reply?._id, mentionIds });
                    setText("");
                    setMentionIds([]);
                    setCaret(null);
                    setReply(null);
                    stick.current = true;
                    composer.current?.focus();
                  } catch {
                    /* The room displays the server error and preserves the draft. */
                  } finally {
                    setSending(false);
                  }
                }}
              >
                {reply && (
                  <div className="chat-preview">
                    <div>
                      <strong>Replying to {reply.name}</strong>
                      <span>{reply.text}</span>
                    </div>
                    <button
                      type="button"
                      aria-label="Cancel reply"
                      onClick={() => {
                        setReply(null);
                        composer.current?.focus();
                      }}
                    >
                      ×
                    </button>
                  </div>
                )}
                <small aria-live="polite">
                  {room.members
                    .filter((m) => m.id !== me && m.typingUntil > now)
                    .map((m) => m.name + " is typing…")
                    .join(" ")}
                </small>
                {matches.length > 0 && <div className="mention-picker" role="group" aria-label="Mention a room member">
                  {matches.map((member, i) => <button key={member.id} type="button"
                    className={i === activeChoice ? "selected" : ""}
                    onMouseDown={e => e.preventDefault()} onClick={() => chooseMention(member)}>
                    @{member.name}
                  </button>)}
                </div>}
                <div className="chat-input-row">
                  <textarea
                    rows={1}
                    ref={composer}
                    aria-label="Message"
                    placeholder={
                      !room.chat
                        ? "Chat is turned off"
                        : muted
                          ? "You are muted"
                          : "Message the room… use @ to mention"
                    }
                    value={text}
                    readOnly={sending}
                    disabled={!chatAvailable}
                    maxLength={1000}
                    required
                    onClick={e => { setCaret(e.currentTarget.selectionStart); setChoice(0); }}
                    onKeyDown={(e) => {
                      if (matches.length && !e.nativeEvent.isComposing) {
                        if (e.key === "Escape") { e.preventDefault(); setCaret(null); return; }
                        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                          e.preventDefault();
                          setChoice((activeChoice + (e.key === "ArrowDown" ? 1 : -1) + matches.length) % matches.length);
                          return;
                        }
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault(); chooseMention(matches[activeChoice]); return;
                        }
                      }
                      if (
                        e.key === "Enter" &&
                        !e.shiftKey &&
                        !e.nativeEvent.isComposing
                      ) {
                        e.preventDefault();
                        e.currentTarget.form.requestSubmit();
                      }
                    }}
                    onChange={(e) => {
                      setText(e.target.value);
                      setCaret(e.target.selectionStart);
                      setChoice(0);
                      if (Date.now() - lastTyped.current > 3500) {
                        lastTyped.current = Date.now();
                        run("typing");
                      }
                    }}
                  />
                  <button
                    className="chat-send"
                    aria-label={sending ? "Sending message" : "Send"}
                    disabled={!chatAvailable || sending || !text.trim()}
                  >
                    <i aria-hidden="true" className="ri-send-plane-2-line" />
                  </button>
                </div>
              </form>
            </>
          )}
          {tab === "People" &&
            room.members.map((m) => (
              <article key={m.id}>
                {m.avatar && (
                  <img className="party-avatar" src={m.avatar} alt="" />
                )}
                <strong>{m.name}</strong>
                <small>
                  {m.id === room.host ? "Host · " : ""}
                  {now - m.seen < 65000 ? "Online" : "Reconnecting"}
                  {room.clock &&
                    m.mediaVersion === room.mediaVersion &&
                    m.playerStatus &&
                    " · " + m.playerStatus}
                  {m.muted ? " · Muted" : ""}
                </small>
                {host && m.id !== me && (
                  <>
                    <button
                      onClick={() =>
                        run("mute", { target: m.id, muted: !m.muted })
                      }
                    >
                      {m.muted ? "Unmute" : "Mute"}
                    </button>
                    <button
                      onClick={() => {
                        if (confirm("Transfer host to " + m.name + "?"))
                          run("transfer", { target: m.id });
                      }}
                    >
                      Transfer host
                    </button>
                    <button
                      onClick={() => {
                        if (confirm("Remove " + m.name + " from this room?"))
                          run("remove", { target: m.id });
                      }}
                    >
                      Remove
                    </button>
                  </>
                )}
              </article>
            ))}
          {tab === "Queue" && (
            <>
              {!room.queue.length && <p>The queue is empty.</p>}
              {room.queue.map((item, i) => (
                <article
                  key={item.key}
                  draggable={canQueue}
                  onDragStart={(e) =>
                    e.dataTransfer.setData("text/plain", item.key)
                  }
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (canQueue)
                      run("move", {
                        key: e.dataTransfer.getData("text/plain"),
                        index: i,
                      });
                  }}
                >
                  <strong>{label(item.media)}</strong>
                  {item.media.poster && (
                    <img
                      className="party-poster"
                      src={
                        "https://image.tmdb.org/t/p/w154" + item.media.poster
                      }
                      alt=""
                    />
                  )}
                  <small>
                    {item.media.type} ·{" "}
                    {item.media.minutes ? item.media.minutes + " min · " : ""}
                    Added by {item.by}
                  </small>
                  {canSwitch && (
                    <button
                      onClick={() => run("playQueued", { key: item.key })}
                    >
                      Play now
                    </button>
                  )}
                  {canQueue && (
                    <>
                      <button
                        disabled={!i}
                        onClick={() =>
                          run("move", { key: item.key, index: i - 1 })
                        }
                      >
                        Move up
                      </button>
                      <button
                        onClick={() => run("removeItem", { key: item.key })}
                      >
                        Remove
                      </button>
                    </>
                  )}
                </article>
              ))}
              {host && !!room.queue.length && (
                <button
                  onClick={() => {
                    if (confirm("Clear the watch queue?")) run("clear");
                  }}
                >
                  Clear queue
                </button>
              )}
            </>
          )}
          {tab === "Suggestions" && (
            <>
              {!room.suggestions.length && <p>No suggestions yet.</p>}
              {[...room.suggestions]
                .sort((a, b) => b.votes.length - a.votes.length)
                .map((s) => (
                  <article key={s.key}>
                    <strong>{label(s.media)}</strong>
                    <small>Suggested by {s.by}</small>
                    <button
                      disabled={!room.voting}
                      aria-pressed={s.votes.includes(me)}
                      onClick={() =>
                        run("vote", {
                          key: s.key,
                          voted: !s.votes.includes(me),
                        })
                      }
                    >
                      Upvote · {s.votes.length}
                    </button>
                    {host &&
                      [
                        ["approve", "Add to queue"],
                        ["reject", "Decline"],
                        ["playSuggestion", "Play now"],
                      ].map(([a, v]) => (
                        <button key={a} onClick={() => run(a, { key: s.key })}>
                          {v}
                        </button>
                      ))}
                  </article>
                ))}
            </>
          )}
          {tab === "History" && (
            <>
              {!room.history.length && <p>No previous titles.</p>}
              {room.history.map((m, i) => (
                <article key={i}>
                  {label(m)}{" "}
                  {canSwitch && (
                    <button onClick={() => run("media", { media: m })}>
                      Replay
                    </button>
                  )}
                </article>
              ))}
            </>
          )}
        </section>
  );
  return (
    <div className="party party-room">
      <header>
        <Link to="/watch-party">← Watch Together</Link>
        <h1>{room.name}</h1>
        <p>{room.description}</p>
        <small>
          {connected ? "Connected" : polling ? "Connected · Periodic updates" : "Disconnected · Reconnecting…"} · {room.visibility} ·{" "}
          {room.code} · {room.members.length}/{room.capacity} participants
        </small>
        <div className="room-tools">
          <button className="party-primary" onClick={() => setModal("invite")}>
            Invite friends
          </button>
          {host && (
            <button onClick={() => setModal("settings")}>Room settings</button>
          )}
          <button onClick={() => setModal("leave")}>Leave</button>
        </div>
      </header>
      <div className="party-layout">
        <section className="party-stage">
          <div className={room.media ? "room-playing" : "room-ready"}>
            {!room.media && (
              <i
                className="ri-clapperboard-line room-film-icon"
                aria-hidden="true"
              />
            )}
            <h2>{room.media ? label(room.media) : "Choose the first title"}</h2>
            {!room.media && (
              <small>
                {canSwitch
                  ? "Browse movies and shows to start watching."
                  : "Browse the catalog to find your next title."}
              </small>
            )}
            {room.media && room.sharingAvailable && (
              <SharedScreen key={[room._id, room.mediaVersion, room.shareEpoch, host].join("-")} room={room} host={host} setChatSurface={setChatSurface} />
            )}
            {room.media && !room.sharingAvailable && (
              <div className="room-playback-surface" ref={playbackSurface}>
              <Player
                key={room.mediaVersion}
                room={room}
                host={host}
                connected={connected || polling}
                act={act}
              />
              {!chatSurface && <button onClick={() => playbackSurface.current?.requestFullscreen?.().catch(() => setError("Fullscreen unavailable."))}>Fullscreen with chat</button>}
              </div>
            )}
            <button
              className="party-primary"
              onClick={() => setModal("browse")}
            >
              <i className="ri-search-line" aria-hidden="true" /> Browse content
            </button>
            {canSwitch && room.queue.length > 0 && (
              <button onClick={() => run("next")}>Play next</button>
            )}
          </div>
          {room.queue.length > 0 && (
            <div className="room-upnext">
              <i className="ri-play-list-2-line" aria-hidden="true" />
              <div>
                <small>Next in queue</small>
                <strong>{label(room.queue[0].media)}</strong>
              </div>
              <button onClick={() => setTab("Queue")}>View queue</button>
            </div>
          )}
        </section>
        {chatSurface ? createPortal(
          <>
            <button className="fullscreen-chat-trigger" aria-expanded={chatOpen}
              onClick={() => { setTab("Chat"); setUnread(0); setChatOpen(value => !value); }}>
              <i className="ri-chat-3-line" aria-hidden="true" /> Chat
            </button>
            {chatOpen && <div className="fullscreen-chat-panel">{sidebar}</div>}
          </>, chatSurface
        ) : sidebar}
      </div>
      <p role="alert">{error}</p>
      {modal === "leave" && (
        <Modal title="Leave this watch party?" close={() => setModal("")}>
          {host && (
            <p>
              {room.members.length > 1
                ? "Leave and pass hosting to another participant, or end the party for everyone."
                : "You’re the only participant. Leaving will close this room."}
            </p>
          )}
          <button onClick={() => setModal("")}>Stay</button>
          <button
            onClick={() => {
              setModal("");
              run("leave");
            }}
          >
            Leave room
          </button>
          {host && room.members.length > 1 && (
            <button
              onClick={() => {
                setModal("");
                run("end");
              }}
            >
              End for everyone
            </button>
          )}
        </Modal>
      )}
      {modal === "invite" && (
        <Modal title="Invite friends" close={() => setModal("")}>
          <p>{room.code}</p>
          <p>{window.location.href}</p>
          {room.visibility === "private" && (
            <p>Share the room password separately.</p>
          )}
          {[
            ["Copy code", code],
            ["Copy link", window.location.href],
          ].map(([name, value]) => (
            <button
              key={name}
              onClick={() =>
                navigator.clipboard
                  .writeText(value)
                  .then(() => setError("Copied."))
                  .catch(() => setError("Copy the invitation above."))
              }
            >
              {name}
            </button>
          ))}
          {host && (
            <button
              onClick={async () => {
                if (confirm("Invalidate the old invitation code?")) {
                  try {
                    const r = await act("regenerate");
                    navigate("/watch-party/" + r.code, { replace: true });
                  } catch {
                    /* displayed in room */
                  }
                }
              }}
            >
              Regenerate code
            </button>
          )}
          {navigator.share && (
            <button
              onClick={() =>
                navigator
                  .share({ url: window.location.href, title: room.name })
                  .catch(() => {})
              }
            >
              Share
            </button>
          )}
        </Modal>
      )}
      {modal === "settings" && (
        <Settings
          room={room}
          close={() => setModal("")}
          save={(data) => act("settings", data)}
        />
      )}
      {modal === "browse" && (
        <Browser room={room} host={host} act={act} close={() => setModal("")} />
      )}
    </div>
  );
}
export default function WatchParty() {
  const { code } = useParams();
  return code ? <Room key={code} code={code.toUpperCase()} /> : <Dashboard />;
}
