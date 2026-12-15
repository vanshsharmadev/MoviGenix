const mongoose = require("mongoose");
const { Schema } = mongoose;
const roomSchema = new Schema(
  {
    code: { type: String, required: true, unique: true },
    host: String,
    shareEpoch: { type: Number, default: 0 },
    name: String,
    description: String,
    visibility: String,
    capacity: Number,
    passwordHash: { type: String, select: false },
    ended: Boolean,
    locked: Boolean,
    playback: String,
    switching: String,
    queuing: String,
    chat: Boolean,
    voting: Boolean,
    members: [Schema.Types.Mixed],
    banned: [String],
    media: Schema.Types.Mixed,
    queue: [Schema.Types.Mixed],
    suggestions: [Schema.Types.Mixed],
    history: [Schema.Types.Mixed],
    autoplay: Boolean,
    clock: Schema.Types.Mixed,
    timestamp: Number,
    mediaVersion: Number,
    expires: { type: Date, expires: 0 },
  },
  { timestamps: true, optimisticConcurrency: true },
);
roomSchema.index({ visibility: 1, ended: 1, createdAt: -1 });
roomSchema.index({ "members.id": 1, ended: 1 });
const eventSchema = new Schema({
  room: String,
  kind: String,
  text: String,
  sender: String,
  name: String,
  avatar: String,
  reply: String,
  mentions: [{ _id: false, memberId: String, start: Number, end: Number }],
  recipients: [String],
  read: [String],
  publicChanged: Boolean,
  createdAt: { type: Date, default: Date.now, expires: 604800 },
});
eventSchema.index({ room: 1, _id: -1 });
eventSchema.index({ recipients: 1, _id: -1 });
const limitSchema = new Schema({
  _id: String,
  count: Number,
  expires: { type: Date, expires: 0 },
});
module.exports = {
  Room: mongoose.model("PartyRoom", roomSchema),
  Event: mongoose.model("PartyEvent", eventSchema),
  Limit: mongoose.model("PartyLimit", limitSchema),
};
