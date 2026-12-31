import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { Pool } from 'pg';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const backendDir = path.resolve(__dirname, '..');

const sqlitePath =
  process.argv[2] || path.join(backendDir, 'data', 'contracts_web.db');
const serverDir =
  process.argv[3] || 'C:\\Program Files\\ContractManagerServer';
const serverConfPath = path.join(serverDir, 'server.conf');
const targetAppDataDir = path.join(serverDir, 'data', 'app');

if (!fs.existsSync(sqlitePath)) {
  console.error(`SQLite database not found: ${sqlitePath}`);
  process.exit(1);
}

function loadPgConfig() {
  if (process.env.DATABASE_URL) {
    return { connectionString: process.env.DATABASE_URL };
  }
  if (!fs.existsSync(serverConfPath)) {
    throw new Error(
      `server.conf not found at ${serverConfPath}. Install and start ContractManagerServer first (or set DATABASE_URL).`
    );
  }
  const lines = fs.readFileSync(serverConfPath, 'utf8').split(/\r?\n/);
  const cfg = {};
  for (const line of lines) {
    const idx = line.indexOf('=');
    if (idx > 0) {
      cfg[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
    }
  }
  return {
    host: cfg.PG_HOST || '127.0.0.1',
    port: Number(cfg.PG_PORT || 5433),
    database: cfg.PG_DB || 'contracts_db',
    user: cfg.PG_USER || 'postgres',
    password: cfg.PG_PASSWORD || '',
  };
}

function copyDirRecursive(src, dest) {
  if (!fs.existsSync(src)) return 0;
  fs.mkdirSync(dest, { recursive: true });
  let count = 0;
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      count += copyDirRecursive(s, d);
    } else if (entry.isFile()) {
      fs.copyFileSync(s, d);
      count++;
    }
  }
  return count;
}

function remapDataPath(oldPath) {
  if (!oldPath || typeof oldPath !== 'string') return oldPath;
  const normalized = oldPath.replace(/\//g, '\\');
  const markers = ['\\data\\templates\\', '\\data\\archive\\', '\\data\\assets\\', '\\data\\fonts\\'];
  for (const marker of markers) {
    const idx = normalized.toLowerCase().indexOf(marker);
    if (idx !== -1) {
      const rel = normalized.slice(idx + '\\data\\'.length);
      return path.join(targetAppDataDir, rel);
    }
  }
  return oldPath;
}

// Strict FK-safe copy order
const TABLE_ORDER = [
  'departments',
  'permission_definitions',
  'users',
  'user_departments',
  'variable_definitions',
  'employees',
  'employee_values',
  'templates',
  'template_assets',
  'private_labs',
  'lab_license_renewals',
  'module_entities',
  'module_entity_values',
  'module_renewals',
  'contracts',
  'contract_values',
  'custom_fonts',
  'audit_logs',
  'app_settings',
];

const SERIAL_TABLES = [
  'departments',
  'permission_definitions',
  'users',
  'variable_definitions',
  'employees',
  'templates',
  'template_assets',
  'private_labs',
  'lab_license_renewals',
  'module_entities',
  'module_renewals',
  'contracts',
  'custom_fonts',
  'audit_logs',
];

async function main() {
  const pgCfg = loadPgConfig();
  const pool = new Pool(pgCfg);
  const sqlite = new DatabaseSync(sqlitePath, { readOnly: true });

  try {
    // 1. Copy uploaded files (templates, assets, archive, fonts) if target data dir exists
    if (fs.existsSync(targetAppDataDir)) {
      const srcDataDir = path.dirname(sqlitePath);
      let copiedFiles = 0;
      for (const sub of ['templates', 'assets', 'archive', 'fonts']) {
        copiedFiles += copyDirRecursive(
          path.join(srcDataDir, sub),
          path.join(targetAppDataDir, sub)
        );
      }
      console.log(`Copied ${copiedFiles} media/template/archive file(s) to ${targetAppDataDir}`);
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      // Inspect existing PostgreSQL tables and columns
      const pgTablesRes = await client.query(
        "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'"
      );
      const pgTables = new Set(pgTablesRes.rows.map((r) => r.table_name));

      const sqliteTables = new Set(
        sqlite
          .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")
          .all()
          .map((r) => r.name)
      );

      const activeTables = TABLE_ORDER.filter((t) => pgTables.has(t) && sqliteTables.has(t));

      // Clear target tables cleanly (reverse order / TRUNCATE CASCADE)
      const truncateList = activeTables.map((t) => `"${t}"`).join(', ');
      await client.query(`TRUNCATE TABLE ${truncateList} RESTART IDENTITY CASCADE`);

      const summary = {};
      for (const table of activeTables) {
        const pgColRes = await client.query(
          `SELECT column_name FROM information_schema.columns
           WHERE table_schema = 'public' AND table_name = $1
           ORDER BY ordinal_position`,
          [table]
        );
        const pgCols = new Set(pgColRes.rows.map((r) => r.column_name));
        const sqliteCols = sqlite
          .prepare(`PRAGMA table_info("${table}")`)
          .all()
          .map((c) => c.name);
        const commonCols = sqliteCols.filter((c) => pgCols.has(c));

        const rows = sqlite.prepare(`SELECT * FROM "${table}"`).all();
        if (rows.length === 0) {
          summary[table] = 0;
          continue;
        }

        const colList = commonCols.map((c) => `"${c}"`).join(', ');
        const placeholders = commonCols.map((_, i) => `$${i + 1}`).join(', ');
        const insertSql = `INSERT INTO "${table}" (${colList}) VALUES (${placeholders})`;

        for (const row of rows) {
          const vals = commonCols.map((col) => {
            let v = row[col];
            if ((col === 'file_path' || col === 'docx_path') && typeof v === 'string' && v) {
              v = remapDataPath(v);
            }
            return v === undefined ? null : v;
          });
          await client.query(insertSql, vals);
        }
        summary[table] = rows.length;
      }

      // Reset all PostgreSQL SERIAL sequences to MAX(id)
      for (const table of SERIAL_TABLES) {
        if (!pgTables.has(table)) continue;
        await client.query(
          `SELECT setval(
             pg_get_serial_sequence($1, 'id'),
             COALESCE((SELECT MAX(id) FROM "${table}"), 1),
             EXISTS (SELECT 1 FROM "${table}")
           )`,
          [table]
        );
      }

      await client.query('COMMIT');
      console.log('Migration completed successfully!');
      console.log(JSON.stringify(summary, null, 2));
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  } finally {
    sqlite.close();
    await pool.end();
  }
}

main().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
