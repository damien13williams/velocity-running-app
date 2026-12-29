// Process-local synthetic mailbox. Never expose it via HTTP or logs.
const mailbox = new Map();
function available() {
  return process.env.NODE_ENV === "test" ||
    (process.env.NODE_ENV !== "production" && process.env.VELOCITY_TEST_MAIL === "memory");
}

function sendMail(email, type, token, expiresAt) {
  if (!available()) throw new Error("Mail provider unavailable");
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

module.exports = { available, sendMail, takeMail };
