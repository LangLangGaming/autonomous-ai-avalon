CREATE TABLE IF NOT EXISTS match_provider_assignments (
  match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  agent_id TEXT NOT NULL,
  player_id TEXT NOT NULL,
  provider_name TEXT NOT NULL,
  model_id TEXT NOT NULL,
  options_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (match_id, agent_id)
);

CREATE TABLE IF NOT EXISTS match_provider_usage (
  match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  agent_id TEXT NOT NULL,
  provider_name TEXT NOT NULL,
  model_id TEXT NOT NULL,
  call_count INTEGER NOT NULL DEFAULT 0,
  prompt_tokens INTEGER NOT NULL DEFAULT 0,
  completion_tokens INTEGER NOT NULL DEFAULT 0,
  total_tokens INTEGER NOT NULL DEFAULT 0,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  failure_count INTEGER NOT NULL DEFAULT 0,
  substitution_count INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (match_id, agent_id)
);

CREATE TABLE IF NOT EXISTS match_provider_failures (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  agent_id TEXT NOT NULL,
  provider_name TEXT NOT NULL,
  model_id TEXT NOT NULL,
  code TEXT NOT NULL,
  message TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_match_provider_usage_match
  ON match_provider_usage(match_id);
CREATE INDEX IF NOT EXISTS idx_match_provider_failures_match
  ON match_provider_failures(match_id, created_at);
