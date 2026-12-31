-- One short-lived invitation for one existing, unlinked employee.
CREATE TABLE IF NOT EXISTS ec_invitations (
 company TEXT NOT NULL, employee INTEGER NOT NULL CHECK(employee>0),
 issuer TEXT NOT NULL, email TEXT NOT NULL COLLATE NOCASE, username TEXT NOT NULL,
 digest TEXT NOT NULL UNIQUE, expires INTEGER NOT NULL,
 PRIMARY KEY(company,employee), FOREIGN KEY(company,issuer) REFERENCES memberships(company,account)
);
CREATE INDEX IF NOT EXISTS ec_invites_by_company ON ec_invitations(company,expires);
CREATE INDEX IF NOT EXISTS ec_sessions_by_account ON sessions(account);
