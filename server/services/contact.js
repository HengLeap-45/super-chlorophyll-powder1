// Stores a contact message. Telegram delivery is handled by the notifier after commit.
function saveContactMessage({ db, clock = () => new Date(), input }) {
  const result = db
    .prepare('INSERT INTO contact_messages (name, email, message, created_at) VALUES (?, ?, ?, ?)')
    .run(input.name, input.email || '', input.message, clock().toISOString());
  return Number(result.lastInsertRowid);
}

module.exports = { saveContactMessage };
