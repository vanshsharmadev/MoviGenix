# Phone authentication with Twilio Verify

## Integration

React calls the existing POST /api/auth/phone/request and POST /api/auth/phone/verify endpoints. Express validates international numbers and delegates code generation and verification to the official Twilio SDK. MongoDB stores challenge IDs, provider verification SIDs, attempt counters and cooldowns. JWT session creation still uses the existing auth controller. This project uses MongoDB and JWT authentication.

Google sign-in, admin password login and Brevo email delivery retain their existing implementations. Password-account linking requires both the signed migration ticket and an approved phone verification. Existing passwords are retained when linking a phone.

## Configuration

1. Create a Verify Service in the Twilio Console and enable SMS.
2. Configure six-digit codes. The local challenge lasts at most ten minutes. Twilio enforces its own expiration, including when a resend reuses a pending verification.
3. Set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_VERIFY_SERVICE_SID in Backend/.env and in the production backend host environment. Use the same Twilio account for all three values.
4. Keep MONGO_URI and a strong, stable JWT_SECRET. The User phone unique index and PhoneChallenge TTL index must exist. The normal database startup creates User indexes.
5. Install backend dependencies with npm ci and restart/redeploy the backend. Rebuild/redeploy the frontend.
6. Enable the destination countries in Verify geographic permissions. Configure Fraud Guard and spending alerts in Twilio.
7. Trial accounts require recipient numbers to be verified with Twilio. Upgrade when ready to send to other users.

Use real Verify account credentials. Twilio test credentials do not provide an end-to-end SMS delivery test.

## India

India (+91) is the default country selector. Twilio and carriers determine delivery and sender identity. Confirm the route and current requirements for your account with Twilio. International and domestic Indian SMS routes have different requirements. Domestic branded traffic can require DLT registration and approved templates. Verify uses its managed templates. A Brevo sender registration does not configure Twilio.

See [Verify setup](https://www.twilio.com/docs/verify), [trial recipients](https://www.twilio.com/docs/usage/trials/try-out-verify), [Verify expiration](https://www.twilio.com/docs/verify/api/rate-limits-and-timeouts), and [India delivery guidance](https://www.twilio.com/en-us/guidelines/in/sms).

## Security and recovery

- Send limits are 5 requests per phone and 20 per IP per hour. Verification checks allow 20 per phone and 60 per IP per hour.
- All counters are atomic MongoDB updates shared across server instances. Keys use an HMAC of phone/IP. Cooldowns enforce at least 60 seconds between sends.
- Each challenge permits five verification attempts, with a database lock during the provider check. Only the approved result for that exact phone and verification SID can create a session.
- Consumed challenges remain until TTL expiry to retain cooldowns. Brevo challenges cannot authenticate after migration.
- A provider timeout can mean the SMS was sent. The cooldown remains in effect. A process crash during an in-flight request fails closed until challenge expiry.
- Keep Express proxy trust restricted to your actual hosting topology. The current app uses req.ip and does not trust arbitrary client forwarding headers. A shared proxy IP can cause conservative shared limits.
- Verify errors are mapped to safe user messages. Credentials, codes and raw provider errors must not be logged.
- If verification succeeds but account persistence or session response fails, request a fresh verification. Replaying a consumed challenge cannot create another session.

## Verification checklist

Run node --test tests/phone-validation.test.js from Backend and npm run build from Frontend.

For live acceptance, use a consenting trial-approved recipient and the real code received on their device. Check send, paste/autofill of six digits, backspace, immediate resend rejection, resend after 60 seconds, incorrect code, expired code, five failed attempts, duplicate submission, new-user registration and existing-user login. Confirm the user count for the phone stays one and replaying the consumed challenge fails. Verify Google login, admin login and password-account linking separately.

Test failure conditions using an invalid number and missing provider configuration. Check Twilio Verify Logs for delivery failures without copying codes or credentials into reports.

Live delivery requires configured credentials and a recipient. Automated validation checks do not prove SMS delivery.
