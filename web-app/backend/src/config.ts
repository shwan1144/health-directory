import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const backendRootDir = path.resolve(__dirname, '..');

function loadEnvFile(filePath: string): void {
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    if (!key || process.env[key] !== undefined) continue;
    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    process.env[key] = value;
  }
}

// Automatically load .env for native Windows/LAN deployments (without overriding explicit env vars)
const envCandidates = [
  process.env.ENV_FILE ? path.resolve(process.env.ENV_FILE) : '',
  path.join(backendRootDir, '.env'),
  path.resolve(backendRootDir, '..', '.env'),
].filter(Boolean);

for (const candidate of envCandidates) {
  loadEnvFile(candidate);
}

export interface AppConfig {
  host: string;
  port: number;
  dataDir: string;
  frontendDistDir: string;
  templatesDir: string;
  assetsDir: string;
  archiveDir: string;
  fontsDir: string;
  correspondenceDir: string;
  sqlitePath: string;
  databaseUrl: string;
  jwtSecret: string;
  cookieSecure: boolean;
  corsOrigin: string;
}

const dataDir = path.resolve(
  process.env.DATA_DIR || path.join(backendRootDir, 'data')
);

const frontendDistDir = path.resolve(
  process.env.FRONTEND_DIST_DIR || path.resolve(backendRootDir, '..', 'frontend', 'dist')
);

export const config: AppConfig = {
  host: process.env.HOST || '0.0.0.0',
  port: Number(process.env.PORT || 8000),
  dataDir,
  frontendDistDir,
  templatesDir: path.join(dataDir, 'templates'),
  assetsDir: path.join(dataDir, 'assets'),
  archiveDir: path.join(dataDir, 'archive'),
  fontsDir: path.join(dataDir, 'fonts'),
  correspondenceDir: path.join(dataDir, 'correspondence'),
  sqlitePath: path.join(dataDir, 'contracts_web.db'),
  databaseUrl: (process.env.DATABASE_URL || '').trim(),
  jwtSecret:
    process.env.JWT_SECRET ||
    'dev-change-this-secret-in-production-contract-manager-2026',
  cookieSecure: process.env.COOKIE_SECURE === 'true',
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
};

export function ensureDataDirs(): void {
  for (const dir of [
    config.dataDir,
    config.templatesDir,
    config.assetsDir,
    config.archiveDir,
    config.fontsDir,
    config.correspondenceDir,
  ]) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }
}

export function sanitizeFileName(input: string): string {
  const cleaned = input
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/\s+/g, '_')
    .trim();
  if (!cleaned) return 'contract';
  return cleaned.length > 80 ? cleaned.slice(0, 80) : cleaned;
}
