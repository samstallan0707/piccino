-- Optional content and extra photos for the existing private memories table.
-- No existing rows, photo keys, votes, profiles or partner links are changed.
CREATE TABLE IF NOT EXISTS memory_content (
  memory_id TEXT PRIMARY KEY NOT NULL REFERENCES memories(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'memory' CHECK (kind IN ('memory','journal','letter')),
  story TEXT NOT NULL DEFAULT '' CHECK (length(story) <= 8000),
  extra_photos TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(extra_photos) AND json_type(extra_photos) = 'array' AND json_array_length(extra_photos) <= 5),
  extra_bytes INTEGER NOT NULL DEFAULT 0 CHECK (extra_bytes BETWEEN 0 AND 26214400),
  write_token TEXT NOT NULL
);
