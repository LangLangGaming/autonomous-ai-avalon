import Database from 'better-sqlite3'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const databaseDirectory = process.env.AVALON_DATA_DIR || path.join(process.cwd(), 'data')
const databasePath = process.env.DATABASE_PATH || path.join(databaseDirectory, 'avalon.db')
const migrationsDirectory = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  'migrations',
)

fs.mkdirSync(path.dirname(databasePath), { recursive: true })

export const db = new Database(databasePath)
db.pragma('foreign_keys = ON')

export function runMigrations(database, directory = migrationsDirectory) {
  database.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      name TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `)

  const migrationFiles = fs
    .readdirSync(directory)
    .filter((name) => /^\d+_[\w-]+\.sql$/.test(name))
    .sort()

  for (const name of migrationFiles) {
    const alreadyApplied = database
      .prepare('SELECT 1 FROM schema_migrations WHERE name = ?')
      .get(name)
    if (alreadyApplied) continue

    const sql = fs.readFileSync(path.join(directory, name), 'utf8')
    database.transaction(() => {
      database.exec(sql)
      database.prepare('INSERT INTO schema_migrations (name) VALUES (?)').run(name)
    }).immediate()
  }
}

runMigrations(db)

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
