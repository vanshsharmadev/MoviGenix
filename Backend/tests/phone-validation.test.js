const test = require("node:test");
const assert = require("node:assert/strict");
const { requestCode, verifyCode } = require("../src/controllers/phone.controller");
const { verificationError } = require("../src/utils/twilioVerify");

function response() {
  return { statusCode: 200, status(code) { this.statusCode = code; return this; },
    set() { return this; }, json(body) { this.body = body; return this; } };
}

test("send rejects malformed and noncanonical numbers before provider access", async () => {
  for (const phone of [null, {}, "9654043422", "+91 9654043422", "+10000000000"]) {
    const res = response();
    await requestCode({ body: { phone } }, res);
    assert.equal(res.statusCode, 400);
  }
});

test("invalid requests cannot establish an authenticated session", async () => {
  let sessions = 0;
  const verify = verifyCode(() => { sessions++; });
  for (const body of [{}, {phone:"+12025550116",code:""}, {phone:"+12025550116",ticket:"invalid"}]) {
    const res = response();
    await verify({body},res);
    assert.equal(res.statusCode,400);
  }
  assert.equal(sessions,0);
});

test("provider failures expose useful messages without raw details", () => {
  for (const code of [20404, 60202, 60431]) assert.equal(verificationError({code}).status,400);
  assert.equal(verificationError({status:429}).status,429);
  assert.equal(verificationError({code:21608}).status,503);
  assert.equal(verificationError({message:"sensitive detail"}).message.includes("sensitive"),false);
});

test("missing configuration fails closed without contacting the database or provider", async () => {
  const saved = process.env.TWILIO_ACCOUNT_SID;
  delete process.env.TWILIO_ACCOUNT_SID;
  try {
    const res = response();
    await requestCode({ body: { phone: "+12025550116" }, ip: "127.0.0.1" }, res);
    assert.equal(res.statusCode, 503);
    assert.equal(res.body.challengeId, undefined);
  } finally {
    if (saved !== undefined) process.env.TWILIO_ACCOUNT_SID = saved;
  }
});
