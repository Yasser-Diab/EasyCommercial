-- Platform only. EC financial data belongs in separately bound company stores.
CREATE TABLE accounts (
  id TEXT PRIMARY KEY, email TEXT UNIQUE COLLATE NOCASE NOT NULL,
  credential TEXT NOT NULL, verified_at INTEGER, created_at INTEGER NOT NULL
);
CREATE TABLE plans (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, seats INTEGER NOT NULL CHECK(seats>0),
  currency TEXT NOT NULL, monthly_minor INTEGER NOT NULL CHECK(monthly_minor>=0),
  annual_minor INTEGER NOT NULL CHECK(annual_minor>=0), enabled INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE companies (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, lookup TEXT UNIQUE NOT NULL,
  applicant TEXT NOT NULL REFERENCES accounts(id), contact TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','active','suspended','declined')),
  plan TEXT REFERENCES plans(id), cycle TEXT CHECK(cycle IN ('month','year')),
  expires INTEGER, grace_until INTEGER, seat_limit INTEGER, revision INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX companies_queue ON companies(state,created_at);
CREATE TABLE memberships (
  account TEXT REFERENCES accounts(id), company TEXT REFERENCES companies(id),
  username TEXT NOT NULL, role TEXT NOT NULL, permissions TEXT NOT NULL DEFAULT '{}',
  enabled INTEGER NOT NULL DEFAULT 1, PRIMARY KEY(company,account), UNIQUE(company,username)
);
CREATE INDEX account_companies ON memberships(account,enabled);
CREATE TABLE sessions (
  digest TEXT PRIMARY KEY, account TEXT NOT NULL REFERENCES accounts(id),
  expires INTEGER NOT NULL
);
CREATE INDEX session_expiry ON sessions(expires);
CREATE TABLE subscription_events (
  id TEXT PRIMARY KEY, company TEXT NOT NULL REFERENCES companies(id), revision INTEGER NOT NULL,
  actor TEXT NOT NULL REFERENCES accounts(id), action TEXT NOT NULL, at INTEGER NOT NULL,
  terms TEXT NOT NULL, amount_minor INTEGER, receipt TEXT UNIQUE, UNIQUE(company,revision)
);
CREATE INDEX payment_history ON subscription_events(company,at);
CREATE INDEX companies_by_date ON companies(created_at DESC,id DESC);
CREATE INDEX events_by_date ON subscription_events(at DESC,id DESC);
