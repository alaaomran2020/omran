/**
 * api-gateway — BFF entry point.
 *
 * Skeleton: auth middleware (OIDC/JWKS), rate limiting, route fan-out.
 * Full wiring (approvals/analytics/config routes) lands in phase 1
 * (see docs/architecture.md §5, §6.3).
 */
import { createServer } from 'node:http';
import express from 'express';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import Redis from 'ioredis';
import pino from 'pino';

const log = pino({ level: process.env.LOG_LEVEL ?? 'info' });

const app = express();
app.use(express.json({ limit: '1mb' }));

const redis = new Redis(process.env.REDIS_URL ?? 'redis://redis:6379/0');

const jwks = createRemoteJWKSet(
  new URL(
    process.env.KEYCLOAK_JWKS_URL ??
      'http://keycloak:8080/realms/omran/protocol/openid-connect/certs',
  ),
);

/** OIDC bearer-token guard: verifies JWT against Keycloak JWKS. */
async function requireAuth(req: express.Request, res: express.Response, next: express.NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    res.status(401).json({ error: 'missing token' });
    return;
  }
  try {
    const { payload } = await jwtVerify(header.slice(7), jwks, {
      issuer: `${process.env.KEYCLOAK_URL ?? 'http://keycloak:8080'}/realms/${
        process.env.KEYCLOAK_REALM ?? 'omran'
      }`,
    });
    (req as any).user = payload; // { sub, realm_access: { roles } }
    next();
  } catch {
    res.status(401).json({ error: 'invalid token' });
  }
}

function requireRole(role: string) {
  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const roles: string[] = ((req as any).user?.realm_access?.roles ?? []) as string[];
    if (!roles.includes(role) && !roles.includes('admin')) {
      res.status(403).json({ error: `requires role ${role}` });
      return;
    }
    next();
  };
}

/** Redis sliding-window rate limiter (per client + route). */
async function rateLimit(req: express.Request, res: express.Response, next: express.NextFunction) {
  const key = `rl:${req.ip}:${req.path}`;
  const current = await redis.incr(key);
  if (current === 1) await redis.expire(key, 60);
  if (current > 120) {
    res.status(429).json({ error: 'rate limit exceeded' });
    return;
  }
  next();
}

app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));

app.use('/api', requireAuth, rateLimit);

// ── Route fan-out (phase 1) ──────────────────────────────────────────────
app.get('/api/approvals', requireRole('approver'), (_req, res) => {
  // proxy -> workflow-orchestrator GET /approvals
  res.status(501).json({ error: 'not implemented (phase 1)', hint: 'docs/architecture.md §5' });
});

app.post('/api/approvals/:id/approve', requireRole('approver'), (_req, res) => {
  // proxy -> workflow-orchestrator POST /approvals/:id/approve (Temporal signal)
  res.status(501).json({ error: 'not implemented (phase 1)' });
});

app.get('/api/analytics/overview', requireRole('viewer'), (_req, res) => {
  res.status(501).json({ error: 'not implemented (phase 1)' });
});

const server = createServer(app);
const port = Number(process.env.PORT ?? 8080);
server.listen(port, '0.0.0.0', () => log.info({ port }, 'api-gateway listening'));
