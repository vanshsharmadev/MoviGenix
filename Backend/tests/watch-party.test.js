const { test } = require("node:test");
const assert = require("node:assert/strict");
process.env.PARTY_MEDIA_SOURCES = JSON.stringify({
  "movie/77": "https://example.invalid/clip.webm",
});
const { apply, change } = require("../src/party/service");
const actor = { id: "a", name: "A" };
const item = { id: 1, type: "movie", title: "First" };
test("switching titles preserves room membership and records unknown iframe completion", () => {
  const room = {
    code: "abc",
    mediaVersion: 0,
    history: [],
    members: [actor],
    host: "a",
    queue: [],
    timestamp: null,
  };
  change(room, item, actor);
  apply(room, actor, "media", {
    media: { id: 2, type: "tv", title: "Next", season: 2, episode: 3 },
  });
  assert.equal(room.code, "abc");
  assert.deepEqual(room.members, [actor]);
  assert.equal(room.media.episode, 3);
  assert.equal(room.history[0].completion, "unknown");
  assert.equal(room.mediaVersion, 2);
  assert.throws(
    () => apply(room, { id: "x" }, "chat", { text: "hi" }),
    /membership/,
  );
});
test("native controls reject stale revisions and autoplay advances once", () => {
  const room = {
    mediaVersion: 0,
    history: [],
    members: [actor],
    host: "a",
    autoplay: true,
    queue: [{ media: item }],
  };
  change(room, { id: 77, type: "movie", title: "Clip" }, actor);
  const command = (operation, extra = {}) =>
    apply(room, actor, "control", {
      mediaVersion: room.mediaVersion,
      revision: room.clock?.revision,
      operation,
      ...extra,
    });
  room.members.push({ id: "guest" });
  room.playback = "everyone";
  assert.throws(() => apply(room, {id:"guest"}, "control", {}), /host/);
  command("restart");
  assert.equal(room.clock.position, 0);
  command("play");
  assert.throws(() => command("pause", { revision: 0 }), /changed/);
  command("seek", { seconds: 60 });
  command("rate", { rate: 1.5 });
  command("ended", { duration: 60 });
  assert.equal(room.media.id, 1);
  assert.equal(room.history[0].completion, "completed");
  assert.equal(room.queue.length, 0);
  assert.throws(() => command("ended", { duration: 60 }), /changed/);
});
test(
  "authenticated room lifecycle on an isolated replica set",
  { skip: !process.env.PARTY_TEST_MONGO_URI },
  async (t) => {
    const mongoose = require("mongoose");
    const jwt = require("jsonwebtoken");
    const { randomUUID } = require("crypto");
    process.env.JWT_SECRET = randomUUID();
    const dbName = "party_test_" + randomUUID().replaceAll("-", "");
    await mongoose.connect(process.env.PARTY_TEST_MONGO_URI, { dbName });
    const app = require("../src/app");
    const { Room, Event, Limit } = require("../src/party/models");
    await Promise.all([Room.init(), Event.init(), Limit.init()]);
    const User = require("../src/models/User.model");
    const users = Array.from({ length: 4 }, (_, i) => ({
      _id: new mongoose.Types.ObjectId(),
      name: "Test " + i,
      email: i + "@example.invalid",
    }));
    await User.collection.insertMany(users);
    const tokens = users.map((u) =>
      jwt.sign({ id: String(u._id) }, process.env.JWT_SECRET),
    );
    const server = await new Promise((resolve) => {
      const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });
    t.after(async () => {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    });
    const root =
      "http://127.0.0.1:" + server.address().port + "/api/watch-party";
    const anonymousPlayer = await fetch(new URL("/api/movies/embed/movie/77?party=1", root));
    assert.equal(anonymousPlayer.status, 401);
    assert.match(anonymousPlayer.headers.get("cache-control"), /no-store/);
    async function request(i, path, data, status = 200) {
      const response = await fetch(root + path, {
        method: data ? "POST" : "GET",
        headers: {
          "Content-Type": "application/json",
          "X-Party-Request": "1",
          Authorization: "Bearer " + tokens[i],
        },
        body: data ? JSON.stringify(data) : undefined,
      });
      const json = await response.json();
      assert.equal(response.status, status, JSON.stringify(json));
      return json;
    }
    const priv = await request(
      0,
      "/rooms",
      {
        name: "Private",
        visibility: "private",
        capacity: 2,
        password: "integration-test",
      },
      201,
    );
    const path = "/rooms/" + priv.code;
    assert.equal(priv.passwordHash, undefined);
    assert.deepEqual(await request(1, "/rooms"), []);
    await request(1, path, undefined, 403);
    await request(1, path + "/messages", undefined, 403);
    await request(1, path + "/join", {}, 428);
    await request(1, path + "/join", { password: "incorrect" }, 403);
    const wins = await Promise.allSettled(
      [1, 2].map((i) =>
        request(i, path + "/join", { password: "integration-test" }),
      ),
    );
    assert.equal(wins.filter((x) => x.status === "fulfilled").length, 1);
    const guest = wins.findIndex((x) => x.status === "fulfilled") + 1;
    let r = await request(guest, path + "/join", {});
    assert.equal(r.members.length, 2);
    const action = async (i, name, fields = {}, status = 200) => {
      const state = await request(i, path);
      return request(
        i,
        path + "/action",
        { action: name, version: state.__v, ...fields },
        status,
      );
    };
    await action(guest, "media", { media: item }, 403);
    await action(guest, "chat", { text: "Hello 🌙" });
    await action(0, "media", { media: item });
    await action(guest, "queue", {
      media: { id: 7, type: "tv", season: 2, episode: 1, title: "Series" },
    });
    await action(0, "next");
    r = await request(guest, path);
    assert.equal(r._id, priv._id);
    assert.equal(r.media.season, 2);
    assert.equal(r.history[0].title, item.title);
    assert.ok(
      (await request(guest, path + "/messages")).some(
        (m) => m.text === "Hello 🌙",
      ),
    );
    await action(guest, "suggest", { media: item });
    r = await request(guest, path);
    const key = r.suggestions[0].key;
    await action(guest, "vote", { key, voted: true });
    r = await action(guest, "vote", { key, voted: true });
    assert.equal(r.suggestions[0].votes.length, 1);
    await action(0, "approve", { key });
    await action(0, "mute", { target: String(users[guest]._id), muted: true });
    await action(guest, "chat", { text: "muted" }, 403);
    await action(0, "settings", { locked: true, capacity: 4 });
    await request(3, path + "/join", { password: "integration-test" }, 409);
    assert.ok(
      (await request(0, "/notifications")).some((n) =>
        n.text.includes("joined"),
      ),
    );
    await action(0, "transfer", { target: String(users[guest]._id) });
    await action(0, "end", {}, 403);
    await action(guest, "remove", { target: String(users[0]._id) });
    await request(0, path + "/join", { password: "integration-test" }, 403);
    await action(guest, "end");
    await request(guest, path, undefined, 404);
    const pub = await request(3, "/rooms", { name: "Public room" }, 201);
    assert.ok(
      (await request(1, "/rooms?search=Public")).some(
        (room) => room.code === pub.code,
      ),
    );
    await request(1, "/rooms/" + pub.code + "/join", {});
  },
);
