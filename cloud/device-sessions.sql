CREATE TABLE IF NOT EXISTS ec_device_sessions (
  digest TEXT PRIMARY KEY CHECK(length(digest)=64),
  parent TEXT NOT NULL UNIQUE REFERENCES sessions(digest) ON DELETE CASCADE,
  expires INTEGER NOT NULL
);
