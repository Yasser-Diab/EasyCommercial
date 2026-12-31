-- Additive only. Eligibility requires a verified identity, a linked membership
-- and a live tenant whose verified copy is pinned to its exact source digest.
CREATE TABLE IF NOT EXISTS ec_tenants (
 company TEXT PRIMARY KEY REFERENCES companies(id),
 object_key TEXT UNIQUE NOT NULL,
 verified_digest TEXT NOT NULL CHECK(length(verified_digest)=64),
 state TEXT NOT NULL DEFAULT 'staged' CHECK(state IN ('staged','live','paused'))
);
CREATE TABLE IF NOT EXISTS ec_employees (
 company TEXT NOT NULL, account TEXT NOT NULL, employee INTEGER NOT NULL CHECK(employee>0),
 PRIMARY KEY(company,account), UNIQUE(company,employee),
 FOREIGN KEY(company,account) REFERENCES memberships(company,account)
);
CREATE TABLE IF NOT EXISTS ec_workspaces (
 digest TEXT PRIMARY KEY,
 parent TEXT NOT NULL REFERENCES sessions(digest) ON DELETE CASCADE,
 company TEXT NOT NULL REFERENCES ec_tenants(company),
 issued INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS ec_workspace_session ON ec_workspaces(parent);
