const mongoose = require("mongoose");

const schema = new mongoose.Schema({
  _id: String,
  challengeId: String,
  digest: String,
  owner: String,
  remaining: Number,
  resendAfter: Date,
  expiresAt: { type: Date, required: true, expires: 0 },
});

module.exports = mongoose.model("PhoneChallenge", schema);
