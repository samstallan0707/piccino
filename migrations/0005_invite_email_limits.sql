-- Delivery quota counters only; no personal profiles, votes or existing invites are changed.
CREATE TABLE IF NOT EXISTS partner_email_limits (
  scope TEXT PRIMARY KEY NOT NULL,
  day TEXT NOT NULL,
  attempts INTEGER NOT NULL CHECK (attempts >= 1),
  last_attempt_at TEXT NOT NULL
);
