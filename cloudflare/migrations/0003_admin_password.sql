CREATE TABLE IF NOT EXISTS admin_credentials (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  salt TEXT NOT NULL,
  password_hash TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS admin_auth_failures (
  key TEXT PRIMARY KEY NOT NULL,
  attempts INTEGER NOT NULL,
  window_start INTEGER NOT NULL
);
