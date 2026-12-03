-- Glidepath accounts on Cloudflare D1. Safe to run again: it only creates what's missing.
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  display_name TEXT,
  pw_hash TEXT NOT NULL,
  pw_salt TEXT NOT NULL,
  monthly_email INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  last_used INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
CREATE TABLE IF NOT EXISTS flights (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  status TEXT NOT NULL,
  off_block_at INTEGER,
  summary TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, id)
);
CREATE INDEX IF NOT EXISTS flights_time ON flights(user_id, off_block_at);
CREATE TABLE IF NOT EXISTS bridges (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  bridge_id TEXT NOT NULL,
  name TEXT,
  addresses TEXT NOT NULL DEFAULT '[]',
  port INTEGER NOT NULL DEFAULT 4810,
  token TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, bridge_id)
);
CREATE TABLE IF NOT EXISTS login_fails (
  email TEXT PRIMARY KEY COLLATE NOCASE,
  count INTEGER NOT NULL,
  first_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS email_log (
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  period TEXT NOT NULL,
  sent_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, kind, period)
);
CREATE TABLE IF NOT EXISTS email_prefs (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  debrief INTEGER NOT NULL DEFAULT 1,
  inflight INTEGER NOT NULL DEFAULT 1,
  signin INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS password_resets (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS live_shares (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  ended_at INTEGER,
  data TEXT,
  trail TEXT
);
CREATE INDEX IF NOT EXISTS live_shares_user ON live_shares(user_id);
CREATE TABLE IF NOT EXISTS challenge (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  joined_at INTEGER NOT NULL
);

-- Connect anywhere: a PC signed in to an account gets a key (only its SHA-256 is kept).
CREATE TABLE IF NOT EXISTS relay_keys (
  key_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  bridge_id TEXT NOT NULL,
  name TEXT,
  created_at INTEGER NOT NULL,
  last_used INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS relay_keys_user ON relay_keys(user_id);

-- Glidepath AI: questions asked per day (per pilot, and '*' for everyone), for the free-allowance caps.
CREATE TABLE IF NOT EXISTS ai_usage (
  day TEXT NOT NULL,
  user_id TEXT NOT NULL,
  n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, user_id)
);

-- Settings and choices that follow the pilot across devices (map style, units, procedure picks…).
CREATE TABLE IF NOT EXISTS user_sync (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  data TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

-- Web Push subscriptions: one per device that turned on notifications.
CREATE TABLE IF NOT EXISTS push_subs (
  endpoint TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  label TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS push_subs_user ON push_subs(user_id);

-- Which lock screen notifications a pilot has turned off (comma list: tod, checklist, landed, review).
CREATE TABLE IF NOT EXISTS push_prefs (
  user_id TEXT PRIMARY KEY,
  off TEXT NOT NULL DEFAULT '',
  updated_at INTEGER NOT NULL
);

-- Messages sent from the Support Centre (website and app).
CREATE TABLE IF NOT EXISTS support_tickets (
  ref TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL,
  email TEXT NOT NULL,
  topic TEXT NOT NULL,
  message TEXT NOT NULL,
  meta TEXT,
  user_id TEXT,
  ip_hash TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS support_ip ON support_tickets(ip_hash, created_at);

-- Pairing by code without an account: each Bridge keeps a link open and posts a fingerprint (sha256) of its
-- current 6-digit code, so a device that types the code can reach it through the relay. The code itself is
-- checked by the Bridge (with its own lockout); the service never sees it.
CREATE TABLE IF NOT EXISTS pc_links (
  bridge_id TEXT PRIMARY KEY,
  key_hash TEXT NOT NULL,
  code_hash TEXT,
  updated INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS pc_links_code ON pc_links (code_hash);
CREATE TABLE IF NOT EXISTS pc_find_log (ip_hash TEXT NOT NULL, at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS pc_find_log_ip ON pc_find_log (ip_hash, at);

-- Crews: small groups of friends who fly together. A crew has a join code; members see each other
-- live on the map while they fly, a weekly crew event (one route for everyone) and a shared logbook.
CREATE TABLE IF NOT EXISTS crews (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  code TEXT NOT NULL UNIQUE,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event_dep TEXT,
  event_arr TEXT,
  event_week TEXT,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS crew_members (
  crew_id TEXT NOT NULL REFERENCES crews(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  joined_at INTEGER NOT NULL,
  PRIMARY KEY (crew_id, user_id)
);
CREATE INDEX IF NOT EXISTS crew_members_user ON crew_members(user_id);
-- The latest position of a pilot who is in at least one crew, sent only while they fly.
CREATE TABLE IF NOT EXISTS crew_live (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  data TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

-- Crew chat: short messages inside a crew, kept 30 days.
CREATE TABLE IF NOT EXISTS crew_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  crew_id TEXT NOT NULL REFERENCES crews(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  body TEXT NOT NULL,
  at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS crew_messages_crew ON crew_messages(crew_id, id);
-- Virtual airline mode: a crew run as an airline, with a three-letter code, a hub and a route network.
CREATE TABLE IF NOT EXISTS crew_airline (
  crew_id TEXT PRIMARY KEY REFERENCES crews(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  hub TEXT,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS crew_routes (
  crew_id TEXT NOT NULL REFERENCES crews(id) ON DELETE CASCADE,
  dep TEXT NOT NULL,
  arr TEXT NOT NULL,
  PRIMARY KEY (crew_id, dep, arr)
);
-- The copilot conversation, the same on every device and in the cockpit panel (last 200 per account).
CREATE TABLE IF NOT EXISTS copilot_chat (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  at INTEGER NOT NULL,
  who TEXT NOT NULL,
  text TEXT NOT NULL,
  src TEXT
);
CREATE INDEX IF NOT EXISTS copilot_chat_user ON copilot_chat (user_id, id);
