const { Event } = require("./models");
const channels = new Map();
let stream;

function subscribe(req, res, room) {
  if (!stream) {
    stream = Event.watch([{ $match: { operationType: "insert" } }]);
    stream.on("change", ({ fullDocument: event }) => {
      const recipients = new Set(event.recipients);
      const keys = [...recipients].map((id) => "user/" + id);
      keys.push("room/" + event.room);
      if (event.publicChanged) keys.push("public");
      const targets = new Set(
        keys.flatMap((key) => [...(channels.get(key) || [])]),
      );
      for (const client of targets) {
        client.send({
          room: client.room === event.room,
          personal: recipients.has(client.user),
          listing: event.publicChanged,
        });
      }
    });
    stream.on("error", () => {
      const failed = stream;
      stream = null;
      for (const listeners of channels.values()) {
        for (const client of listeners) client.close();
      }
      failed?.close().catch(() => {});
    });
  }
  res.set({
    "Content-Type": "text/event-stream",
    "Cache-Control": "private, no-cache, no-transform",
    "X-Accel-Buffering": "no",
  });
  res.flushHeaders();
  const client = {
    user: String(req.user._id),
    room,
    close: () => {
      if (!res.writableEnded) res.end();
    },
    send: (value) => {
      if (res.writableEnded) return;
      if (res.writableLength > 65536) return client.close();
      res.write("data: " + JSON.stringify(value) + "\n\n");
      res.flush?.();
    },
  };
  const keys = ["user/" + client.user];
  if (room) keys.push("room/" + room);
  else if (req.query.listing === "1") keys.push("public");
  for (const key of keys) {
    if (!channels.has(key)) channels.set(key, new Set());
    channels.get(key).add(client);
  }
  client.send({ ready: true });
  const heartbeat = setInterval(() => {
    res.write(": heartbeat\n\n");
    res.flush?.();
  }, 15000);
  const expiry = setTimeout(client.close, 240000);
  res.on("close", () => {
    for (const key of keys) {
      const listeners = channels.get(key);
      listeners.delete(client);
      if (!listeners.size) channels.delete(key);
    }
    clearInterval(heartbeat);
    clearTimeout(expiry);
  });
}
module.exports = subscribe;
