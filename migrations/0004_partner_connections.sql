-- Private, email-bound invitations; a token is stored only as its SHA-256 digest.
CREATE TABLE IF NOT EXISTS partner_invites (
  inviter_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  invited_email TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS partner_connections (
  family_id TEXT PRIMARY KEY REFERENCES families(id) ON DELETE CASCADE,
  baby_id TEXT NOT NULL UNIQUE,
  owner_id TEXT NOT NULL REFERENCES users(id),
  partner_id TEXT NOT NULL REFERENCES users(id),
  baby_revision INTEGER NOT NULL DEFAULT 1,
  closed_at TEXT,
  CHECK(owner_id <> partner_id),
  FOREIGN KEY(family_id,baby_id) REFERENCES baby_profiles(family_id,id)
);
CREATE UNIQUE INDEX IF NOT EXISTS partner_active_owner ON partner_connections(owner_id) WHERE closed_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS partner_active_partner ON partner_connections(partner_id) WHERE closed_at IS NULL;
-- All provisioning and membership changes are atomic with the connection insertion.
CREATE TRIGGER IF NOT EXISTS partner_create BEFORE INSERT ON partner_connections
BEGIN
  SELECT CASE WHEN EXISTS(SELECT 1 FROM family_members WHERE user_id IN (NEW.owner_id,NEW.partner_id)) OR EXISTS(SELECT 1 FROM partner_connections WHERE closed_at IS NULL AND (owner_id IN (NEW.owner_id,NEW.partner_id) OR partner_id IN (NEW.owner_id,NEW.partner_id))) THEN RAISE(ABORT,'Already linked') END;
  INSERT INTO families(id) VALUES(NEW.family_id);
  INSERT INTO family_members(family_id,user_id,access_role) VALUES(NEW.family_id,NEW.owner_id,'owner'),(NEW.family_id,NEW.partner_id,'parent');
  INSERT INTO baby_profiles(id,family_id,nickname,surname,sex,due_date,first_baby)
    SELECT NEW.baby_id,NEW.family_id,
      COALESCE(json_extract(w.state_json,'$.profile.nickname'),''),
      COALESCE(json_extract(w.state_json,'$.profile.surname'),''),
      COALESCE(json_extract(w.state_json,'$.profile.babySex'),'Unknown'),
      NULLIF(json_extract(w.state_json,'$.pregnancyDue'),''),
      COALESCE(json_extract(w.state_json,'$.profile.firstBaby'),'')
    FROM (SELECT 1) LEFT JOIN account_workspaces w ON w.user_id=NEW.owner_id;
END;
CREATE TRIGGER IF NOT EXISTS partner_consume_invites AFTER INSERT ON partner_connections
BEGIN
  DELETE FROM partner_invites WHERE inviter_id IN (NEW.owner_id,NEW.partner_id);
END;
CREATE TRIGGER IF NOT EXISTS partner_baby_revision AFTER UPDATE OF nickname,surname,sex,due_date,first_baby ON baby_profiles
BEGIN
  UPDATE partner_connections SET baby_revision=baby_revision+1 WHERE family_id=NEW.family_id AND baby_id=NEW.id AND closed_at IS NULL;
END;
CREATE TRIGGER IF NOT EXISTS partner_close AFTER UPDATE OF closed_at ON partner_connections
WHEN OLD.closed_at IS NULL AND NEW.closed_at IS NOT NULL
BEGIN
  DELETE FROM family_members WHERE family_id=NEW.family_id AND user_id IN (NEW.owner_id,NEW.partner_id);
END;
