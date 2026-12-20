-- Reverse Alerts personalization and adaptive learning loop.
-- Stores each signed-in user's watchlist (tracks + tickers), reading depth preference,
-- per-track ranking weights learned from feedback, and completed assignment IDs.
CREATE TABLE IF NOT EXISTS reverse_alert_profiles (
  user_id TEXT PRIMARY KEY,
  tracks_json TEXT NOT NULL DEFAULT '[]',
  tickers_json TEXT NOT NULL DEFAULT '[]',
  depth TEXT NOT NULL DEFAULT 'concise',
  track_weights_json TEXT NOT NULL DEFAULT '{}',
  done_ids_json TEXT NOT NULL DEFAULT '[]',
  interactions INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

-- Lightweight event log for adaptive feedback actions (more, deeper, concise, done, undo_done).
CREATE TABLE IF NOT EXISTS reverse_alert_events (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  alert_id TEXT NOT NULL,
  track TEXT NOT NULL,
  action TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_reverse_alert_events_user
  ON reverse_alert_events (user_id, created_at DESC);
