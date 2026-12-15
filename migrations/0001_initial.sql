-- Piccino initial schema. No personal data or credentials are inserted.
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY NOT NULL,
  auth_issuer TEXT NOT NULL,
  auth_subject TEXT NOT NULL,
  first_name TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT '' CHECK (role IN ('','Mum','Dad','Partner','Other')),
  theme TEXT NOT NULL DEFAULT 'auto' CHECK (theme IN ('auto','pink','blue','green')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(auth_issuer, auth_subject)
);
CREATE TABLE IF NOT EXISTS families (
  id TEXT PRIMARY KEY NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS family_members (
  family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  access_role TEXT NOT NULL CHECK (access_role IN ('owner','parent','contributor','viewer')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(family_id, user_id)
);
CREATE INDEX IF NOT EXISTS family_members_user_idx ON family_members(user_id);
CREATE TABLE IF NOT EXISTS baby_profiles (
  id TEXT PRIMARY KEY NOT NULL,
  family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  nickname TEXT NOT NULL DEFAULT '',
  surname TEXT NOT NULL DEFAULT '',
  sex TEXT NOT NULL DEFAULT 'Unknown' CHECK (sex IN ('Unknown','Surprise','Girl','Boy','Mixed')),
  due_date TEXT,
  birth_date TEXT,
  first_baby TEXT NOT NULL DEFAULT '' CHECK (first_baby IN ('','Yes','No')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(family_id, id)
);
CREATE TABLE IF NOT EXISTS name_votes (
  family_id TEXT NOT NULL,
  baby_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  name_key TEXT NOT NULL,
  display_name TEXT NOT NULL,
  gender TEXT NOT NULL CHECK (gender IN ('Girl','Boy','Unisex')),
  vote TEXT NOT NULL CHECK (vote IN ('dislike','maybe','like','love')),
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(baby_id, user_id, name_key),
  FOREIGN KEY(family_id,baby_id) REFERENCES baby_profiles(family_id,id) ON DELETE CASCADE,
  FOREIGN KEY(family_id,user_id) REFERENCES family_members(family_id,user_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS name_votes_match_idx ON name_votes(baby_id,name_key,vote);
CREATE INDEX IF NOT EXISTS name_votes_member_idx ON name_votes(family_id,user_id);
CREATE TABLE IF NOT EXISTS shared_shortlist (
  family_id TEXT NOT NULL,
  baby_id TEXT NOT NULL,
  name_key TEXT NOT NULL,
  display_name TEXT NOT NULL,
  gender TEXT NOT NULL CHECK (gender IN ('Girl','Boy','Unisex')),
  position INTEGER NOT NULL DEFAULT 0 CHECK (position >= 0),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(baby_id,name_key),
  FOREIGN KEY(family_id,baby_id) REFERENCES baby_profiles(family_id,id) ON DELETE CASCADE
);
