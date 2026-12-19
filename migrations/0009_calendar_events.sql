-- Additive: private pregnancy calendar, optionally shared with a current partner.
CREATE TABLE IF NOT EXISTS calendar_events (
  id TEXT PRIMARY KEY NOT NULL,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  family_id TEXT REFERENCES families(id) ON DELETE SET NULL,
  title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 100),
  category TEXT NOT NULL CHECK (category IN ('scan','midwife','consultant','test','class','milestone','other')),
  event_date TEXT NOT NULL CHECK (length(event_date) = 10),
  event_time TEXT NOT NULL DEFAULT '' CHECK (length(event_time) IN (0,5)),
  location TEXT NOT NULL DEFAULT '' CHECK (length(location) <= 160),
  notes TEXT NOT NULL DEFAULT '' CHECK (length(notes) <= 1500),
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS calendar_events_owner_date ON calendar_events(owner_id,event_date,event_time,id);
CREATE INDEX IF NOT EXISTS calendar_events_family_date ON calendar_events(family_id,event_date,event_time,id);
