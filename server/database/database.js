import Database from 'better-sqlite3'
import fs from 'node:fs'
import path from 'node:path'

const databaseDirectory = process.env.AVALON_DATA_DIR || path.join(process.cwd(), 'data')
const databasePath = process.env.DATABASE_PATH || path.join(databaseDirectory, 'avalon.db')

fs.mkdirSync(path.dirname(databasePath), { recursive: true })

export const db = new Database(databasePath)
db.pragma('foreign_keys = ON')
db.exec(`
  CREATE TABLE IF NOT EXISTS foundation_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    value TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
`)

export function getFoundationStatus() {
  const record = db.prepare('SELECT id, name, value, created_at FROM foundation_records WHERE name = ?').get('phase1')
  return record
}

export function ensureFoundationRecord() {
  db.prepare(`
    INSERT INTO foundation_records (name, value)
    VALUES (?, ?)
    ON CONFLICT(name) DO UPDATE SET value = excluded.value
  `).run('phase1', 'Development Foundation ready')
  return getFoundationStatus()
}
