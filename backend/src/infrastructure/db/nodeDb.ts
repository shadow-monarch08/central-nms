import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import { createD1FromBetterSqlite } from './sqliteD1Adapter';
import { DatabaseClient } from './client';

let defaultNodeDb: Database.Database | null = null;
let defaultNodeD1: DatabaseClient | null = null;

export function getOrCreateNodeDatabase(dbPath?: string): { sqlite: Database.Database; d1: DatabaseClient } {
  if (defaultNodeDb && !dbPath) {
    return { sqlite: defaultNodeDb, d1: defaultNodeD1! };
  }

  const targetPath = dbPath || process.env.CENTRAL_DB_PATH || ':memory:';
  const sqlite = new Database(targetPath);
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('foreign_keys = ON');

  // Load and execute schema.sql
  const candidatePaths = [
    path.resolve(__dirname, '../../../schema.sql'),
    path.resolve(__dirname, '../../schema.sql'),
    path.resolve(__dirname, '../schema.sql'),
    path.resolve(process.cwd(), 'schema.sql'),
    path.resolve(process.cwd(), 'central-nms/backend/schema.sql'),
  ];

  for (const p of candidatePaths) {
    if (fs.existsSync(p)) {
      const schemaSql = fs.readFileSync(p, 'utf8');
      sqlite.exec(schemaSql);
      break;
    }
  }

  const d1 = createD1FromBetterSqlite(sqlite);
  if (!dbPath) {
    defaultNodeDb = sqlite;
    defaultNodeD1 = d1;
  }

  return { sqlite, d1 };
}
