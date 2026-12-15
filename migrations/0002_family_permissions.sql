-- Grants are opt-in, scoped to a child, and distinct from family membership roles.
-- The authenticated API must enforce grants and owner/parent administrative checks.
CREATE TABLE IF NOT EXISTS family_relationships (
  family_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  relationship TEXT NOT NULL CHECK (length(relationship) BETWEEN 1 AND 80),
  PRIMARY KEY(family_id,user_id),
  FOREIGN KEY(family_id,user_id) REFERENCES family_members(family_id,user_id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS family_member_permissions (
  family_id TEXT NOT NULL,
  baby_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  permission TEXT NOT NULL CHECK (permission IN ('names_vote','names_match_own','names_matches','names_shortlist','names_suggest','journey_view','memories_view','memories_upload','memories_comment','memories_download')),
  PRIMARY KEY(family_id,baby_id,user_id,permission),
  FOREIGN KEY(family_id,baby_id) REFERENCES baby_profiles(family_id,id) ON DELETE CASCADE,
  FOREIGN KEY(family_id,user_id) REFERENCES family_members(family_id,user_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS family_member_permissions_user_idx ON family_member_permissions(user_id,family_id,baby_id);
CREATE TABLE IF NOT EXISTS family_invitations (
  id TEXT PRIMARY KEY NOT NULL,
  family_id TEXT NOT NULL,
  baby_id TEXT NOT NULL,
  invited_by TEXT NOT NULL,
  invited_email TEXT NOT NULL,
  relationship TEXT NOT NULL CHECK (length(relationship) BETWEEN 1 AND 80),
  token_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at TEXT NOT NULL,
  accepted_at TEXT,
  revoked_at TEXT,
  FOREIGN KEY(family_id,baby_id) REFERENCES baby_profiles(family_id,id) ON DELETE CASCADE,
  FOREIGN KEY(family_id,invited_by) REFERENCES family_members(family_id,user_id) ON DELETE CASCADE,
  CHECK (NOT (accepted_at IS NOT NULL AND revoked_at IS NOT NULL))
);
CREATE TABLE IF NOT EXISTS family_invitation_permissions (
  invitation_id TEXT NOT NULL REFERENCES family_invitations(id) ON DELETE CASCADE,
  permission TEXT NOT NULL CHECK (permission IN ('names_vote','names_match_own','names_matches','names_shortlist','names_suggest','journey_view','memories_view','memories_upload','memories_comment','memories_download')),
  PRIMARY KEY(invitation_id,permission)
);
