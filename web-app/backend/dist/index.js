import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import { config, ensureDataDirs } from './config.js';
import { getDb } from './db/adapter.js';
import { initSchema } from './db/schema.js';
import { AppRepository } from './db/repository.js';
import { createAuthMiddleware } from './middleware/auth.js';
import { createAuthRouter } from './routes/auth.js';
import { createDepartmentsRouter } from './routes/departments.js';
import { createSettingsRouter } from './routes/settings.js';
import { createVariablesRouter } from './routes/variables.js';
import { createEmployeesRouter } from './routes/employees.js';
import { createTemplatesRouter } from './routes/templates.js';
import { createContractsRouter } from './routes/contracts.js';
import { createUsersRouter } from './routes/users.js';
import { createLicensesRouter } from './routes/licenses.js';
import { createModulesRouter } from './routes/modules.js';
import { createCorrespondenceRouter } from './routes/correspondence.js';
function getLanIpv4Addresses() {
    const interfaces = os.networkInterfaces();
    const addresses = [];
    for (const entries of Object.values(interfaces)) {
        if (!entries)
            continue;
        for (const info of entries) {
            if (info.family === 'IPv4' && !info.internal && !info.address.startsWith('169.254.')) {
                addresses.push(info.address);
            }
        }
    }
    return addresses;
}
async function bootstrap() {
    ensureDataDirs();
    const db = getDb();
    await initSchema(db);
    const repo = new AppRepository(db);
    const { requireAuth, requireSuperAdmin, resolveDepartment, requireDeptAdmin, requireEmployeeManage, } = createAuthMiddleware(repo);
    const app = express();
    app.set('trust proxy', 1);
    const allowedOrigins = config.corsOrigin
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    app.use((req, res, next) => {
        const requestHost = req.headers.host;
        cors({
            origin: (origin, callback) => {
                if (!origin) {
                    callback(null, true);
                    return;
                }
                if (allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
                    callback(null, true);
                    return;
                }
                if (requestHost) {
                    try {
                        const parsed = new URL(origin);
                        if (parsed.host === requestHost) {
                            callback(null, true);
                            return;
                        }
                    }
                    catch {
                        // ignore malformed origin
                    }
                }
                callback(null, false);
            },
            credentials: true,
        })(req, res, next);
    });
    app.use(cookieParser());
    app.use(express.json({ limit: '25mb' }));
    app.use(express.urlencoded({ extended: true, limit: '25mb' }));
    app.use('/uploads/assets', express.static(config.assetsDir));
    app.use('/uploads/fonts', express.static(config.fontsDir));
    app.get('/api/health', (_req, res) => {
        res.json({ ok: true, dialect: db.dialect, timestamp: new Date().toISOString() });
    });
    app.use('/api/auth', createAuthRouter(repo, requireAuth));
    app.use('/api/departments', createDepartmentsRouter(repo, requireAuth, requireSuperAdmin, resolveDepartment, requireDeptAdmin));
    app.use('/api/settings', createSettingsRouter(repo, requireAuth, requireSuperAdmin));
    app.use('/api/variables', createVariablesRouter(repo, requireAuth, resolveDepartment, requireDeptAdmin, requireSuperAdmin));
    app.use('/api/employees', createEmployeesRouter(repo, requireAuth, resolveDepartment, requireEmployeeManage));
    app.use('/api/templates', createTemplatesRouter(repo, requireAuth, resolveDepartment, requireDeptAdmin));
    app.use('/api/contracts', createContractsRouter(repo, requireAuth, resolveDepartment));
    app.use('/api/licenses', createLicensesRouter(repo, requireAuth, resolveDepartment, requireDeptAdmin));
    app.use('/api/modules', createModulesRouter(repo, requireAuth, resolveDepartment, requireDeptAdmin));
    app.use('/api/users', createUsersRouter(repo, requireAuth, requireSuperAdmin));
    app.use('/api/correspondence', createCorrespondenceRouter(repo, requireAuth, resolveDepartment));
    const frontendIndexPath = path.join(config.frontendDistDir, 'index.html');
    const serveBuiltFrontend = fs.existsSync(frontendIndexPath);
    if (serveBuiltFrontend) {
        app.use(express.static(config.frontendDistDir));
        app.use((req, res, next) => {
            if (req.method !== 'GET' ||
                req.path.startsWith('/api/') ||
                req.path === '/api' ||
                req.path.startsWith('/uploads/')) {
                next();
                return;
            }
            res.sendFile(frontendIndexPath);
        });
    }
    app.use((err, _req, res, _next) => {
        console.error('Unhandled API error:', err);
        const message = err instanceof Error ? err.message : String(err);
        res.status(500).json({ error: message || 'Internal server error' });
    });
    const server = app.listen(config.port, config.host);
    server.on('error', (err) => {
        console.error('[Server] Failed to start:', err);
        process.exit(1);
    });
    server.on('listening', () => {
        const portSuffix = config.port === 80 ? '' : `:${config.port}`;
        const lanIps = getLanIpv4Addresses();
        console.log(`[Garmian Health Directorate Server] Running (DB: ${db.dialect}, Frontend: ${serveBuiltFrontend ? 'enabled' : 'api-only'})`);
        console.log(`  Local:   http://localhost${portSuffix}`);
        for (const ip of lanIps) {
            console.log(`  Network: http://${ip}${portSuffix}`);
        }
        console.log(`  Host:    http://${os.hostname()}${portSuffix}`);
    });
    const shutdown = async (signal) => {
        console.log(`[Server] Received ${signal}, shutting down...`);
        server.close(async () => {
            await db.close();
            process.exit(0);
        });
    };
    process.on('SIGINT', () => void shutdown('SIGINT'));
    process.on('SIGTERM', () => void shutdown('SIGTERM'));
}
bootstrap().catch((err) => {
    console.error('Fatal startup error:', err);
    process.exit(1);
});
//# sourceMappingURL=index.js.map