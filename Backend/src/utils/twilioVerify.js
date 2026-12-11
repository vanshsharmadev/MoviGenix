const twilio = require("twilio");

function verifyService() {
  const accountSid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const authToken = process.env.TWILIO_AUTH_TOKEN?.trim();
  const serviceSid = process.env.TWILIO_VERIFY_SERVICE_SID?.trim();
  if (!/^AC[0-9a-f]{32}$/i.test(accountSid || "") || !authToken || !/^VA[0-9a-f]{32}$/i.test(serviceSid || "")) {
    const error = new Error("Phone verification is not configured. Please contact support.");
    error.status = 503;
    throw error;
  }
  return twilio(accountSid, authToken, { timeout: 10000, autoRetry: false }).verify.v2.services(serviceSid);
}

function verificationError(error) {
  if (error.retryAt) return { status: 429, message: error.message, retryAt: error.retryAt };
  if ([20404, 60202, 60431].includes(error.code)) {
    return { status: 400, message: "This code expired or has reached its attempt limit. Request a new code." };
  }
  if (error.status === 429 || [60203, 60212, 60213].includes(error.code)) {
    return { status: 429, message: "Too many verification attempts. Please wait before trying again.", retryAt: Date.now() + 60000 };
  }
  if ([21211, 60200].includes(error.code)) return { status: 400, message: "Check your phone number and country code." };
  if ([21608, 21219].includes(error.code)) return { status: 503, message: "This number must be approved in the SMS provider trial account. Please contact support." };
  if ([21408, 60205, 60410].includes(error.code)) return { status: 503, message: "SMS verification is unavailable for this destination. Please contact support." };
  return { status: 503, message: "Phone verification is temporarily unavailable. Please try again later." };
}

module.exports = { verifyService, verificationError };
