-- Additive preparation checklists; no existing records are changed.
CREATE TABLE IF NOT EXISTS preparation_lists (
  id TEXT PRIMARY KEY NOT NULL,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  family_id TEXT REFERENCES families(id) ON DELETE SET NULL,
  kind TEXT NOT NULL CHECK (kind IN ('hospital','shopping','nursery','tasks','custom')),
  title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 80),
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
  share_epoch INTEGER NOT NULL DEFAULT 1 CHECK (share_epoch >= 1)
);
CREATE UNIQUE INDEX IF NOT EXISTS preparation_private_template
ON preparation_lists(owner_id,kind)
WHERE family_id IS NULL AND kind <> 'custom';
CREATE UNIQUE INDEX IF NOT EXISTS preparation_shared_template
ON preparation_lists(family_id,kind)
WHERE family_id IS NOT NULL AND kind <> 'custom';
CREATE INDEX IF NOT EXISTS preparation_lists_family ON preparation_lists(family_id);
CREATE TABLE IF NOT EXISTS preparation_items (
  id TEXT PRIMARY KEY NOT NULL,
  list_id TEXT NOT NULL REFERENCES preparation_lists(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 100),
  section TEXT NOT NULL DEFAULT '' CHECK (length(section) <= 40),
  done INTEGER NOT NULL DEFAULT 0 CHECK (done IN (0,1)),
  quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity BETWEEN 1 AND 99),
  estimate_pence INTEGER CHECK (estimate_pence BETWEEN 0 AND 10000000),
  actual_pence INTEGER CHECK (actual_pence BETWEEN 0 AND 10000000),
  product_url TEXT NOT NULL DEFAULT '' CHECK (length(product_url) <= 500),
  notes TEXT NOT NULL DEFAULT '' CHECK (length(notes) <= 1000),
  due_date TEXT NOT NULL DEFAULT '' CHECK (length(due_date) IN (0,10)),
  assignee TEXT NOT NULL DEFAULT 'none' CHECK (assignee IN ('none','owner','partner','both')),
  assignment_epoch INTEGER NOT NULL DEFAULT 1 CHECK (assignment_epoch >= 1),
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1)
);
CREATE INDEX IF NOT EXISTS preparation_items_list ON preparation_items(list_id);
