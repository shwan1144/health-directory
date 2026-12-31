import { DatabaseSync } from 'node:sqlite';
import { Pool } from 'pg';
import { config } from '../config.js';
function convertQMarksToDollar(sql) {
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
            }
            else {
                inSingle = !inSingle;
            }
        }
        else if (ch === '?' && !inSingle) {
            out += `$${idx++}`;
        }
        else {
            out += ch;
        }
    }
    return out;
}
function toSqliteParams(params) {
    return params.map((p) => {
        if (p === undefined || p === null)
            return null;
        if (typeof p === 'boolean')
            return p ? 1 : 0;
        if (typeof p === 'number' || typeof p === 'string' || p instanceof Uint8Array) {
            return p;
        }
        return String(p);
    });
}
class SqliteRunner {
    db;
    dialect = 'sqlite';
    constructor(db) {
        this.db = db;
    }
    async all(sql, params = []) {
        const stmt = this.db.prepare(sql);
        return stmt.all(...toSqliteParams(params));
    }
    async get(sql, params = []) {
        const stmt = this.db.prepare(sql);
        return stmt.get(...toSqliteParams(params));
    }
    async run(sql, params = []) {
        const stmt = this.db.prepare(sql);
        const res = stmt.run(...toSqliteParams(params));
        return {
            changes: Number(res.changes ?? 0),
            lastInsertRowid: res.lastInsertRowid !== undefined ? Number(res.lastInsertRowid) : undefined,
        };
    }
    async exec(sql) {
        this.db.exec(sql);
    }
}
class PgRunner {
    client;
    dialect = 'postgres';
    constructor(client) {
        this.client = client;
    }
    async all(sql, params = []) {
        const res = await this.client.query(convertQMarksToDollar(sql), params);
        return res.rows;
    }
    async get(sql, params = []) {
        const res = await this.client.query(convertQMarksToDollar(sql), params);
        return res.rows[0];
    }
    async run(sql, params = []) {
        const res = await this.client.query(convertQMarksToDollar(sql), params);
        const first = res.rows[0];
        return {
            changes: res.rowCount ?? 0,
            lastInsertRowid: first?.id !== undefined ? Number(first.id) : undefined,
        };
    }
    async exec(sql) {
        await this.client.query(sql);
    }
}
export class DbAdapter {
    dialect;
    sqliteDb = null;
    pgPool = null;
    runner;
    sqliteTxQueue = Promise.resolve();
    constructor(customSqlitePath) {
        if (!customSqlitePath && config.databaseUrl) {
            this.dialect = 'postgres';
            this.pgPool = new Pool({ connectionString: config.databaseUrl });
            this.runner = new PgRunner(this.pgPool);
        }
        else {
            this.dialect = 'sqlite';
            this.sqliteDb = new DatabaseSync(customSqlitePath || config.sqlitePath);
            this.sqliteDb.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;');
            this.runner = new SqliteRunner(this.sqliteDb);
        }
    }
    all(sql, params) {
        return this.runner.all(sql, params);
    }
    get(sql, params) {
        return this.runner.get(sql, params);
    }
    run(sql, params) {
        return this.runner.run(sql, params);
    }
    exec(sql) {
        return this.runner.exec(sql);
    }
    async transaction(fn) {
        if (this.dialect === 'postgres' && this.pgPool) {
            const client = await this.pgPool.connect();
            try {
                await client.query('BEGIN');
                const result = await fn(new PgRunner(client));
                await client.query('COMMIT');
                return result;
            }
            catch (err) {
                await client.query('ROLLBACK');
                throw err;
            }
            finally {
                client.release();
            }
        }
        // Serialize SQLite transactions cleanly
        const runTx = async () => {
            if (!this.sqliteDb)
                throw new Error('SQLite not initialized');
            this.sqliteDb.exec('BEGIN IMMEDIATE');
            try {
                const res = await fn(new SqliteRunner(this.sqliteDb));
                this.sqliteDb.exec('COMMIT');
                return res;
            }
            catch (err) {
                try {
                    this.sqliteDb.exec('ROLLBACK');
                }
                catch {
                    // ignore
                }
                throw err;
            }
        };
        const next = this.sqliteTxQueue.then(runTx, runTx);
        this.sqliteTxQueue = next.catch(() => undefined);
        return next;
    }
    async close() {
        if (this.pgPool)
            await this.pgPool.end();
        if (this.sqliteDb)
            this.sqliteDb.close();
    }
}
let singleton = null;
export function getDb() {
    if (!singleton) {
        singleton = new DbAdapter();
    }
    return singleton;
}
//# sourceMappingURL=adapter.js.map