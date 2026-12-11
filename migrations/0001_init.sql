CREATE TABLE IF NOT EXISTS user_state (
  user_id TEXT PRIMARY KEY,
  display_name TEXT,
  payload TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
