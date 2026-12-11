const nodemailer = require("nodemailer");
const axios = require("axios");

function isEmailConfigured() {
  const { SMTP_USER, SMTP_PASS, BREVO_API_KEY, SENDER_EMAIL, PASSWORD_RESET_FROM } = process.env;
  const credentials = SMTP_USER || SMTP_PASS ? SMTP_USER && SMTP_PASS : BREVO_API_KEY;
  return Boolean((SENDER_EMAIL || PASSWORD_RESET_FROM) && credentials);
}

async function sendEmail({ to, subject, text }) {
  const env = process.env;
  const email = env.SENDER_EMAIL || env.PASSWORD_RESET_FROM;
  if (!isEmailConfigured()) throw new Error("Email delivery is not configured.");
  if (env.SMTP_USER && env.SMTP_PASS) {
    const port = Number(env.SMTP_PORT || 587);
    const transporter = nodemailer.createTransport({
      host: env.SMTP_HOST || "smtp-relay.brevo.com",
      port,
      secure: port === 465,
      requireTLS: true,
      auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
      connectionTimeout: 10000,
      socketTimeout: 15000,
    });
    return transporter.sendMail({ from: { name: "MoviGenix", address: email }, to, subject, text });
  }

  return axios.post("https://api.brevo.com/v3/smtp/email", {
    sender: { name: "MoviGenix", email },
    to: [{ email: to }],
    subject,
    textContent: text,
  }, { headers: { "api-key": env.BREVO_API_KEY }, timeout: 10000 });
}

module.exports = { sendEmail, isEmailConfigured };
