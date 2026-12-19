-- Private per-parent read receipts. Does not change any existing data or votes.
CREATE TABLE IF NOT EXISTS match_read_receipts (
  family_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  name_key TEXT NOT NULL CHECK (length(name_key) BETWEEN 1 AND 180),
  seen_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (family_id, user_id, name_key),
  FOREIGN KEY (family_id, user_id)
    REFERENCES family_members(family_id, user_id) ON DELETE CASCADE
);
