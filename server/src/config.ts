/** Every setting the server reads, in one place. Values come from environment variables so the same build runs locally, in CI and on Render. */
export interface Config {
  port: number;
  host: string;
  databaseUrl: string;
  /** disable: plain connection (local). require: encrypted, certificate not checked. verify-full: encrypted and checked against `databaseCaCert`. */
  databaseSsl: 'disable' | 'require' | 'verify-full';
  databaseCaCert?: string;
  jwtSecret: string;
  /** Seconds an access token stays valid. Short, because it cannot be revoked. */
  accessTokenTtl: number;
  /** Days a refresh token stays valid. */
  refreshTokenDays: number;
  corsOrigins: string[];
  /** Behind Render's proxy, the client IP comes from X-Forwarded-For. */
  trustProxy: boolean;
  /** Largest save body accepted, in bytes. */
  maxSaveBytes: number;
  /** Requests a minute per IP on routes that check a password. */
  authRateLimit: number;
  /** scrypt cost (N). Tests lower it so they run fast; production keeps the default. */
  scryptCost: number;
  logLevel: string;
}

const DEV_SECRET = 'dev-only-secret-do-not-use-in-production-0123456789';

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const prod = env.NODE_ENV === 'production';
  const jwtSecret = env.JWT_SECRET ?? (prod ? '' : DEV_SECRET);
  if (jwtSecret.length < 32) throw new Error('JWT_SECRET must be set to at least 32 characters');
  const ssl = (env.DATABASE_SSL ?? 'disable') as Config['databaseSsl'];
  if (!['disable', 'require', 'verify-full'].includes(ssl)) throw new Error('DATABASE_SSL must be disable, require or verify-full');
  if (ssl === 'verify-full' && !env.DATABASE_CA_CERT) throw new Error('DATABASE_SSL=verify-full needs DATABASE_CA_CERT');
  return {
    port: Number(env.PORT ?? 3000),
    host: env.HOST ?? '0.0.0.0',
    databaseUrl: env.DATABASE_URL ?? 'postgres://postgres:postgres@localhost:5432/deadwater',
    databaseSsl: ssl,
    databaseCaCert: env.DATABASE_CA_CERT,
    jwtSecret,
    accessTokenTtl: Number(env.ACCESS_TOKEN_TTL ?? 15 * 60),
    refreshTokenDays: Number(env.REFRESH_TOKEN_DAYS ?? 30),
    corsOrigins: (env.CORS_ORIGINS ?? 'http://localhost:5180').split(',').map((s) => s.trim()).filter(Boolean),
    trustProxy: (env.TRUST_PROXY ?? (prod ? 'true' : 'false')) === 'true',
    maxSaveBytes: Number(env.MAX_SAVE_BYTES ?? 4 * 1024 * 1024),
    authRateLimit: Number(env.AUTH_RATE_LIMIT ?? 10),
    scryptCost: Number(env.SCRYPT_COST ?? 2 ** 15),
    logLevel: env.LOG_LEVEL ?? (env.NODE_ENV === 'test' ? 'silent' : 'info'),
  };
}
