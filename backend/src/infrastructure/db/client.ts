/**
 * Structural database client interface compatible with both
 * Cloudflare Workers D1Database and the Node.js better-sqlite3 D1 adapter.
 */
export interface D1MetaLike {
  duration?: number;
  changes?: number;
  last_row_id?: number;
  [key: string]: any;
}

export interface D1ResultLike<T = unknown> {
  results?: T[];
  success: boolean;
  meta?: D1MetaLike;
  error?: string;
}

export interface D1ExecResultLike {
  count: number;
  duration: number;
}

export interface D1PreparedStatementLike {
  bind(...values: any[]): D1PreparedStatementLike;
  first<T = unknown>(colName?: string): Promise<T | null>;
  run<T = Record<string, unknown>>(): Promise<D1ResultLike<T>>;
  all<T = Record<string, unknown>>(): Promise<D1ResultLike<T>>;
  raw<T = unknown[]>(): Promise<T[]>;
}

export interface DatabaseClient {
  prepare(query: string): D1PreparedStatementLike;
  batch<T = unknown>(statements: D1PreparedStatementLike[]): Promise<D1ResultLike<T>[]>;
  exec(query: string): Promise<D1ExecResultLike>;
  dump?(): Promise<ArrayBuffer>;
}
