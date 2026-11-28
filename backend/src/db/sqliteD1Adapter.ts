import Database from 'better-sqlite3';
import {
  DatabaseClient,
  D1PreparedStatementLike,
  D1ResultLike,
  D1ExecResultLike,
} from './client';

/**
 * Adapter converting a better-sqlite3 database instance into a Cloudflare D1Database compatible interface.
 * Allows unified repository code to run unchanged in Node.js and Cloudflare Workers.
 */
export function createD1FromBetterSqlite(sqlite: Database.Database): DatabaseClient {
  class SqlitePreparedStatement implements D1PreparedStatementLike {
    private sql: string;
    private bindings: any[];

    constructor(sql: string, bindings: any[] = []) {
      this.sql = sql;
      this.bindings = bindings;
    }

    bind(...values: any[]): D1PreparedStatementLike {
      return new SqlitePreparedStatement(this.sql, values);
    }

    async first<T = unknown>(colName?: string): Promise<T | null> {
      try {
        const stmt = sqlite.prepare(this.sql);
        const row = stmt.get(...this.bindings) as any;
        if (!row) return null;
        if (colName) {
          return (row[colName] ?? null) as T;
        }
        return row as T;
      } catch (err) {
        console.error('Error executing first() in sqlite adapter:', err, 'SQL:', this.sql);
        throw err;
      }
    }

    async run<T = Record<string, unknown>>(): Promise<D1ResultLike<T>> {
      try {
        const stmt = sqlite.prepare(this.sql);
        const info = stmt.run(...this.bindings);
        return {
          results: [] as T[],
          success: true,
          meta: {
            changes: info.changes,
            last_row_id: Number(info.lastInsertRowid),
            duration: 0,
            rows_read: 0,
            rows_written: info.changes,
            served_by: 'better-sqlite3',
          },
        };
      } catch (err) {
        console.error('Error executing run() in sqlite adapter:', err, 'SQL:', this.sql);
        throw err;
      }
    }

    async all<T = Record<string, unknown>>(): Promise<D1ResultLike<T>> {
      try {
        const stmt = sqlite.prepare(this.sql);
        const results = stmt.all(...this.bindings) as T[];
        return {
          results,
          success: true,
          meta: {
            changes: 0,
            last_row_id: 0,
            duration: 0,
            rows_read: results.length,
            rows_written: 0,
            served_by: 'better-sqlite3',
          },
        };
      } catch (err) {
        console.error('Error executing all() in sqlite adapter:', err, 'SQL:', this.sql);
        throw err;
      }
    }

    async raw<T = unknown[]>(options?: any): Promise<any> {
      const stmt = sqlite.prepare(this.sql);
      const rows = stmt.raw(true).all(...this.bindings);
      if (options?.columnNames) {
        const colNames = stmt.columns().map((c) => c.name);
        return [colNames, ...rows];
      }
      return rows;
    }
  }

  const d1: DatabaseClient = {
    prepare(query: string): D1PreparedStatementLike {
      return new SqlitePreparedStatement(query);
    },
    async dump(): Promise<ArrayBuffer> {
      throw new Error('dump() not supported on better-sqlite3 adapter');
    },
    async batch<T = unknown>(statements: D1PreparedStatementLike[]): Promise<D1ResultLike<T>[]> {
      const results: D1ResultLike<T>[] = [];
      for (const s of statements) {
        results.push((await s.all<Record<string, unknown>>()) as D1ResultLike<T>);
      }
      return results;
    },
    async exec(query: string): Promise<D1ExecResultLike> {
      sqlite.exec(query);
      return {
        count: 1,
        duration: 0,
      };
    },
  };

  return d1;
}
