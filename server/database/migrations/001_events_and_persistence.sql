CREATE TABLE IF NOT EXISTS foundation_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  value TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE matches (
  id TEXT PRIMARY KEY,
  configuration_json TEXT NOT NULL,
  status TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  final_state_json TEXT
);

CREATE TABLE match_players (
  match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  player_id TEXT NOT NULL,
  role TEXT NOT NULL,
  alignment TEXT NOT NULL CHECK (alignment IN ('good', 'evil')),
  PRIMARY KEY (match_id, player_id)
);

CREATE TABLE match_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  sequence INTEGER NOT NULL,
  type TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (match_id, sequence)
);

CREATE TABLE match_snapshots (
  match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  sequence INTEGER NOT NULL,
  event_sequence INTEGER NOT NULL,
  state_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (match_id, sequence)
);

CREATE TABLE public_transcript (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  source_event_sequence INTEGER,
  entry_type TEXT NOT NULL CHECK (entry_type IN ('event', 'message')),
  author TEXT,
  content TEXT NOT NULL,
  searchable_text TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (match_id, source_event_sequence)
);

CREATE INDEX idx_matches_updated_at ON matches(updated_at DESC);
CREATE INDEX idx_match_events_match_sequence ON match_events(match_id, sequence);
CREATE INDEX idx_match_snapshots_match_sequence ON match_snapshots(match_id, sequence);
CREATE INDEX idx_public_transcript_match_id ON public_transcript(match_id, id);

CREATE VIRTUAL TABLE public_transcript_fts USING fts5(
  content,
  searchable_text,
  content='public_transcript',
  content_rowid='id',
  tokenize='unicode61'
);

CREATE TRIGGER public_transcript_ai AFTER INSERT ON public_transcript BEGIN
  INSERT INTO public_transcript_fts(rowid, content, searchable_text)
  VALUES (new.id, new.content, new.searchable_text);
END;

CREATE TRIGGER public_transcript_ad AFTER DELETE ON public_transcript BEGIN
  INSERT INTO public_transcript_fts(public_transcript_fts, rowid, content, searchable_text)
  VALUES ('delete', old.id, old.content, old.searchable_text);
END;

CREATE TRIGGER public_transcript_au AFTER UPDATE ON public_transcript BEGIN
  INSERT INTO public_transcript_fts(public_transcript_fts, rowid, content, searchable_text)
  VALUES ('delete', old.id, old.content, old.searchable_text);
  INSERT INTO public_transcript_fts(rowid, content, searchable_text)
  VALUES (new.id, new.content, new.searchable_text);
END;
