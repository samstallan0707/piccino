-- Additive private memory metadata; image bytes live only in private R2.
CREATE TABLE IF NOT EXISTS memories (
  id TEXT PRIMARY KEY NOT NULL,
  owner_id TEXT NOT NULL REFERENCES users(id),
  family_id TEXT REFERENCES families(id) ON DELETE SET NULL,
  title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 80),
  caption TEXT NOT NULL DEFAULT '' CHECK (length(caption) <= 600),
  category TEXT NOT NULL CHECK (category IN ('scan','bump','milestone','other')),
  memory_date TEXT NOT NULL,
  pregnancy_week INTEGER CHECK (pregnancy_week BETWEEN 0 AND 42),
  photo_bytes INTEGER NOT NULL DEFAULT 0 CHECK (photo_bytes BETWEEN 0 AND 5242880),
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  deleted_at TEXT
);
CREATE INDEX IF NOT EXISTS memories_owner_date ON memories(owner_id,memory_date DESC,id);
CREATE INDEX IF NOT EXISTS memories_family_date ON memories(family_id,memory_date DESC,id);
