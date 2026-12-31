-- A reservation grants no privileges. The owner must prove control of this address.
CREATE TABLE owner_enrollment (
 singleton INTEGER PRIMARY KEY CHECK(singleton=1),
 email TEXT NOT NULL UNIQUE COLLATE NOCASE,
 verified_account TEXT UNIQUE REFERENCES accounts(id),
 verified_at INTEGER,
 CHECK((verified_account IS NULL)=(verified_at IS NULL))
);
CREATE TABLE company_imports (
 lookup TEXT PRIMARY KEY,
 binding TEXT NOT NULL UNIQUE,
 source_at TEXT NOT NULL,
 manifest_digest TEXT NOT NULL CHECK(length(manifest_digest)=64),
 status TEXT NOT NULL DEFAULT 'staged' CHECK(status IN ('staged','verified','live','retired')),
 linked_company TEXT UNIQUE REFERENCES companies(id),
 CHECK(status!='live' OR linked_company IS NOT NULL)
);
CREATE TRIGGER reserve_existing_company BEFORE INSERT ON companies
WHEN EXISTS(SELECT 1 FROM company_imports WHERE lookup=NEW.lookup AND status IN ('staged','verified'))
BEGIN
 SELECT RAISE(ABORT,'Existing company awaiting verified import');
END;
