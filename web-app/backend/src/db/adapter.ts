import { DatabaseSync } from 'node:sqlite';
import { Pool, type PoolClient } from 'pg';
import { config } from '../config.js';

export type DbDialect = 'sqlite' | 'postgres';

export interface QueryRunner {
  readonly dialect: DbDialect;
  all<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  get<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T | undefined>;
  run(sql: string, params?: unknown[]): Promise<{ changes: number; lastInsertRowid?: number }>;
  exec(sql: string): Promise<void>;
}

function convertQMarksToDollar(sql: string): string {
  let out = '';
  let idx = 1;
  let inSingle = false;
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'") {
      out += ch;
      if (inSingle && sql[i + 1] === "'") {
        out += sql[i + 1];
        i++;
      } else {
        inSingle = !inSingle;
      }
    } else if (ch === '?' && !inSingle) {
      out += `$${idx++}`;
    } else {
      out += ch;
    }
  }
  return out;
}

function toSqliteParams(params: unknown[]): (string | number | Uint8Array | null)[] {
  return params.map((p) => {
    if (p === undefined || p === null) return null;
    if (typeof p === 'boolean') return p ? 1 : 0;
    if (typeof p === 'number' || typeof p === 'string' || p instanceof Uint8Array) {
      return p;
    }
    return String(p);
  });
}

class SqliteRunner implements QueryRunner {
  readonly dialect: DbDialect = 'sqlite';
  constructor(private db: DatabaseSync) {}

  async all<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
    const stmt = this.db.prepare(sql);
    return stmt.all(...toSqliteParams(params)) as T[];
  }

  async get<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T | undefined> {
    const stmt = this.db.prepare(sql);
    return stmt.get(...toSqliteParams(params)) as T | undefined;
  }

  async run(sql: string, params: unknown[] = []): Promise<{ changes: number; lastInsertRowid?: number }> {
    const stmt = this.db.prepare(sql);
    const res = stmt.run(...toSqliteParams(params));
    return {
      changes: Number(res.changes ?? 0),
      lastInsertRowid: res.lastInsertRowid !== undefined ? Number(res.lastInsertRowid) : undefined,
    };
  }

  async exec(sql: string): Promise<void> {
    this.db.exec(sql);
  }
}

class PgRunner implements QueryRunner {
  readonly dialect: DbDialect = 'postgres';
  constructor(private client: Pool | PoolClient) {}

  async all<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
    const res = await this.client.query(convertQMarksToDollar(sql), params);
    return res.rows as T[];
  }

  async get<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T | undefined> {
    const res = await this.client.query(convertQMarksToDollar(sql), params);
    return res.rows[0] as T | undefined;
  }

  async run(sql: string, params: unknown[] = []): Promise<{ changes: number; lastInsertRowid?: number }> {
    const res = await this.client.query(convertQMarksToDollar(sql), params);
    const first = res.rows[0] as { id?: unknown } | undefined;
    return {
      changes: res.rowCount ?? 0,
      lastInsertRowid: first?.id !== undefined ? Number(first.id) : undefined,
    };
  }

  async exec(sql: string): Promise<void> {
    await this.client.query(sql);
  }
}

export class DbAdapter implements QueryRunner {
  readonly dialect: DbDialect;
  private sqliteDb: DatabaseSync | null = null;
  private pgPool: Pool | null = null;
  private runner: QueryRunner;
  private sqliteTxQueue: Promise<unknown> = Promise.resolve();

  constructor(customSqlitePath?: string) {
    if (!customSqlitePath && config.databaseUrl) {
      this.dialect = 'postgres';
      this.pgPool = new Pool({ connectionString: config.databaseUrl });
      this.runner = new PgRunner(this.pgPool);
    } else {
      this.dialect = 'sqlite';
      this.sqliteDb = new DatabaseSync(customSqlitePath || config.sqlitePath);
      this.sqliteDb.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;');
      this.runner = new SqliteRunner(this.sqliteDb);
    }
  }

  all<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]> {
    return this.runner.all<T>(sql, params);
  }

  get<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T | undefined> {
    return this.runner.get<T>(sql, params);
  }

  run(sql: string, params?: unknown[]): Promise<{ changes: number; lastInsertRowid?: number }> {
    return this.runner.run(sql, params);
  }

  exec(sql: string): Promise<void> {
    return this.runner.exec(sql);
  }

  async transaction<T>(fn: (tx: QueryRunner) => Promise<T>): Promise<T> {
    if (this.dialect === 'postgres' && this.pgPool) {
      const client = await this.pgPool.connect();
      try {
        await client.query('BEGIN');
        const result = await fn(new PgRunner(client));
        await client.query('COMMIT');
        return result;
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    }

    // Serialize SQLite transactions cleanly
    const runTx = async (): Promise<T> => {
      if (!this.sqliteDb) throw new Error('SQLite not initialized');
      this.sqliteDb.exec('BEGIN IMMEDIATE');
      try {
        const res = await fn(new SqliteRunner(this.sqliteDb));
        this.sqliteDb.exec('COMMIT');
        return res;
      } catch (err) {
        try {
          this.sqliteDb.exec('ROLLBACK');
        } catch {
          // ignore
        }
        throw err;
      }
    };

    const next = this.sqliteTxQueue.then(runTx, runTx);
    this.sqliteTxQueue = next.catch(() => undefined);
    return next;
  }

  async close(): Promise<void> {
    if (this.pgPool) await this.pgPool.end();
    if (this.sqliteDb) this.sqliteDb.close();
  }
}

let singleton: DbAdapter | null = null;
export function getDb(): DbAdapter {
  if (!singleton) {
    singleton = new DbAdapter();
  }
  return singleton;
}
