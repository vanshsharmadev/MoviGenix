const { sourceFor, position } = require("./player");
const { randomUUID } = require("node:crypto");
function check(ok, text, status = 400) {
  if (!ok) throw Object.assign(new Error(text), { status });
}
function string(value, max, required = true) {
  check(
    typeof value === "string" &&
      value.trim().length <= max &&
      (!required || value.trim()),
    "Invalid text or length.",
  );
  return value.trim();
}
function integer(value, min, max) {
  check(
    Number.isSafeInteger(value) && value >= min && value <= max,
    "Number outside the allowed range.",
  );
  return value;
}
function settings(body, room) {
  for (const [key, options] of Object.entries({
    visibility: ["public", "private"],
    queuing: ["host", "everyone", "approval"],
  })) {
    if (body[key] !== undefined) {
      check(options.includes(body[key]), "Invalid room permission.");
      room[key] = body[key];
    }
  }
  if (body.name !== undefined) room.name = string(body.name, 80);
  if (body.description !== undefined)
    room.description = string(body.description, 300, false);
  if (body.capacity !== undefined)
    room.capacity = integer(
      body.capacity,
      Math.max(2, room.members.length),
      100,
    );
  for (const key of ["chat", "voting", "locked", "autoplay"])
    if (body[key] !== undefined) {
      check(typeof body[key] === "boolean", "Invalid room setting.");
      room[key] = body[key];
    }
}
function media(input) {
  check(
    input && ["movie", "tv"].includes(input.type),
    "Choose a movie or TV episode.",
  );
  const item = {
    id: integer(input.id, 1, 2147483647),
    type: input.type,
    title: string(input.title, 300),
    overview: string(input.overview || "", 1000, false),
    minutes: input.minutes ? integer(input.minutes, 1, 1440) : null,
    poster: /^\/[\w.-]{1,120}$/.test(input.poster) ? input.poster : "",
  };
  if (input.type === "tv") {
    item.season = integer(input.season, 0, 10000);
    item.episode = integer(input.episode, 1, 10000);
  }
  return item;
}
function change(room, item, actor) {
  if (room.media) {
    room.history.unshift({
      ...room.media,
      endedAt: Date.now(),
      lastSharedPosition: room.clock ? position(room.clock) : room.timestamp,
      completion: room.clock?.completed ? "completed" : "unknown",
    });
    room.history.splice(100);
  }
  room.media = { ...item, selectedBy: actor.id, startedAt: Date.now() };
  room.mediaVersion++;
  room.clock = sourceFor(item)
    ? {
        playing: false,
        rate: 1,
        position: 0,
        updatedAt: Date.now(),
        revision: 0,
      }
    : null;
  room.timestamp = null;
  return actor.name + " selected " + item.title + ".";
}
function apply(room, actor, action, data) {
  const member = room.members.find((m) => m.id === actor.id);
  check(member, "Room membership required.", 403);
  const host = actor.id === room.host;
  const requireHost = () => check(host, "Only the host can do that.", 403);
  const allowed = (key) =>
    check(
      host || room[key] === "everyone",
      "The host controls this action.",
      403,
    );
  const find = (list) => {
    const index = list.findIndex((item) => item.key === data.key);
    check(index >= 0, "Item is no longer available.", 409);
    return index;
  };
  switch (action) {
    case "playerStatus":
      check(
        room.clock &&
          room.mediaVersion === data.mediaVersion &&
          ["buffering", "watching", "paused"].includes(data.status),
        "Invalid playback status.",
      );
      member.playerStatus = data.status;
      member.mediaVersion = room.mediaVersion;
      room.markModified("members");
      return "";
    case "typing":
      check(room.chat && !member.muted, "Chat is unavailable.", 403);
      member.typingUntil = Date.now() + 4000;
      room.markModified("members");
      return "";
    case "regenerate":
      requireHost();
      return "The host updated the invitation code.";
    case "chat":
      check(room.chat && !member.muted, "Chat is unavailable.", 403);
      return string(data.text, 1000);
    case "control": {
      requireHost();
      const c = room.clock;
      check(
        c &&
          sourceFor(room.media) &&
          room.mediaVersion === data.mediaVersion &&
          c.revision === data.revision,
        "Playback state changed.",
        409,
      );
      const now = Date.now();
      const next = {
        ...c,
        position: position(c, now),
        updatedAt: now,
        revision: c.revision + 1,
        completed: false,
      };
      switch (data.operation) {
        case "play":
          if (c.completed) next.position = 0;
          next.playing = true;
          break;
        case "pause":
          next.playing = false;
          break;
        case "restart":
          next.position = 0;
          next.playing = true;
          break;
        case "seek":
          next.position = integer(data.seconds, 0, 86400);
          break;
        case "rate":
          check(
            [0.5, 1, 1.25, 1.5, 2].includes(data.rate),
            "Invalid playback speed.",
          );
          next.rate = data.rate;
          break;
        case "ended":
          requireHost();
          check(
            c.playing &&
              Number.isFinite(data.duration) &&
              data.duration > 0 &&
              Math.abs(next.position - data.duration) < 8,
            "Playback completion could not be confirmed.",
            409,
          );
          next.completed = true;
          next.playing = false;
          next.position = data.duration;
          break;
        default:
          check(false, "Unknown playback operation.");
      }
      room.clock = next;
      if (next.completed && room.autoplay && room.queue.length) {
        const message = change(room, room.queue.shift().media, actor);
        if (room.clock) room.clock = { ...room.clock, playing: true };
        return message;
      }
      return data.operation === "pause" ? actor.name + " paused playback." : "";
    }
    case "timestamp":
      requireHost();
      check(
        room.media && room.mediaVersion === data.mediaVersion,
        "The title has changed.",
        409,
      );
      room.timestamp = integer(data.seconds, 0, 86400);
      return actor.name + " shared a playback timestamp.";
    case "media":
      requireHost();
      return change(room, media(data.media), actor);
    case "queue":
    case "suggest": {
      const suggestion =
        action === "suggest" || (!host && room.queuing === "approval");
      if (action === "queue" && !suggestion) allowed("queuing");
      if (action === "suggest")
        check(room.voting, "Suggestions are disabled.", 403);
      const list = suggestion ? room.suggestions : room.queue;
      check(list.length < 100, "This list is full.");
      const item = media(data.media);
      list.push({ key: randomUUID(), media: item, by: actor.name, votes: [] });
      return (
        actor.name +
        (suggestion ? " suggested " : " queued ") +
        item.title +
        "."
      );
    }
    case "vote": {
      check(
        room.voting && typeof data.voted === "boolean",
        "Voting unavailable.",
      );
      const entry = room.suggestions[find(room.suggestions)];
      entry.votes = entry.votes.filter((id) => id !== actor.id);
      if (data.voted) entry.votes.push(actor.id);
      room.markModified("suggestions");
      return "";
    }
    case "approve":
    case "reject":
    case "playSuggestion": {
      requireHost();
      const [entry] = room.suggestions.splice(find(room.suggestions), 1);
      if (action === "playSuggestion") return change(room, entry.media, actor);
      if (action === "approve") {
        check(room.queue.length < 100, "Queue is full.");
        room.queue.push(entry);
      }
      return (
        actor.name +
        (action === "approve" ? " approved " : " declined ") +
        entry.media.title +
        "."
      );
    }
    case "next":
    case "playQueued":
      requireHost();
      check(room.queue.length, "The queue is empty.");
      return change(
        room,
        room.queue.splice(action === "next" ? 0 : find(room.queue), 1)[0].media,
        actor,
      );
    case "removeItem":
    case "move": {
      allowed("queuing");
      const [entry] = room.queue.splice(find(room.queue), 1);
      if (action === "move")
        room.queue.splice(integer(data.index, 0, room.queue.length), 0, entry);
      return "";
    }
    case "clear":
      requireHost();
      room.queue = [];
      return "The host cleared the queue.";
    case "settings":
      requireHost();
      settings(data, room);
      return "The host updated room settings.";
    case "end":
      requireHost();
      room.ended = true;
      return "The watch party has ended.";
    case "mute":
    case "remove":
    case "transfer": {
      requireHost();
      const target = room.members.find(
        (m) => m.id === data.target && m.id !== actor.id,
      );
      check(target, "Choose another participant.");
      if (action === "transfer") {
        room.host = target.id;
        return target.name + " is now the host.";
      }
      if (action === "remove") {
        room.banned.addToSet(target.id);
        room.members = room.members.filter((m) => m.id !== target.id);
        return target.name + " was removed.";
      }
      check(typeof data.muted === "boolean", "Invalid mute setting.");
      target.muted = data.muted;
      room.markModified("members");
      return "";
    }
    case "leave":
      room.members = room.members.filter((m) => m.id !== actor.id);
      if (host && room.members.length) room.host = room.members[0].id;
      if (!room.members.length) room.ended = true;
      return actor.name + " left the room.";
    default:
      check(false, "Unknown room action.");
  }
}
module.exports = { check, settings, media, change, apply };
