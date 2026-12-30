// Process-local synthetic mailbox. Never expose it via HTTP or logs.
const { isHosted } = require("../config/pilot");
const mailbox = new Map();
let deliveryTransport;

// A real deployment must explicitly inject an approved transport implementation.
// No provider account, credentials, or outbound network are acquired by this module.
function configureDelivery(transport) {
  if (!transport || typeof transport.send !== "function") throw new Error("Invalid mail delivery transport");
  deliveryTransport = transport;
}
function available() {
  return isHosted() ? Boolean(deliveryTransport) : (process.env.NODE_ENV === "test" || process.env.VELOCITY_TEST_MAIL === "memory");
}

function sendMail(email, type, token, expiresAt) {
  if (!available()) throw new Error("Mail provider unavailable");
  if (isHosted()) return deliveryTransport.send({ email, type, token, expiresAt });
  if (mailbox.size >= 2000) mailbox.delete(mailbox.keys().next().value);
  const key = type + ":" + email;
  const pending = (mailbox.get(key) || []).filter(item => item.expiresAt > Date.now());
  mailbox.set(key, [...pending.slice(-49), { type, email, token, expiresAt }]);
}

function takeMail(email, type) {
  const key = type + ":" + email.trim().toLowerCase();
  const pending = mailbox.get(key);
  const message = pending?.pop();
  if (!pending?.length) mailbox.delete(key);
  return message;
}

module.exports = { available, sendMail, takeMail, configureDelivery };
