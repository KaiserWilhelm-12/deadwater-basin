import { afterAll, beforeAll, beforeEach } from 'vitest';
import type pg from 'pg';
import { buildApp, type App } from '../src/app.js';
import { loadConfig, type Config } from '../src/config.js';
import { createPool } from '../src/db.js';
import { migrate } from '../src/migrate.js';

export const TEST_DATABASE_URL = process.env.DATABASE_URL ?? 'postgres://postgres:postgres@localhost:5432/deadwater_test';

export function testConfig(overrides: Record<string, string> = {}): Config {
  return loadConfig({
    NODE_ENV: 'test',
    DATABASE_URL: TEST_DATABASE_URL,
    JWT_SECRET: 'test-secret-that-is-long-enough-for-hs256-signing',
    SCRYPT_COST: '1024', // cheap hashing so the tests run fast
    AUTH_RATE_LIMIT: '1000',
    ...overrides,
  });
}

/** Wipe the test database and rebuild it from the migrations. Refuses to touch a database whose name doesn't end in _test. */
export async function resetDatabase(pool: pg.Pool): Promise<void> {
  const { rows } = await pool.query<{ db: string }>('SELECT current_database() AS db');
  if (!rows[0]?.db.endsWith('_test')) throw new Error(`Refusing to wipe database "${rows[0]?.db}": its name must end in _test`);
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrate(pool);
}

/** One app and pool per test file, with empty tables before every test. */
export function useTestApp(overrides: Record<string, string> = {}) {
  const ctx = {} as { app: App; pool: pg.Pool; config: Config };
  beforeAll(async () => {
    ctx.config = testConfig(overrides);
    ctx.pool = createPool(ctx.config);
    await resetDatabase(ctx.pool);
    ctx.app = await buildApp(ctx.config, ctx.pool);
    await ctx.app.ready();
  });
  beforeEach(async () => {
    await ctx.pool.query('TRUNCATE players, refresh_tokens, saves, runs RESTART IDENTITY CASCADE');
  });
  afterAll(async () => {
    await ctx.app?.close();
    await ctx.pool?.end();
  });
  return ctx;
}

export interface TestSession { accessToken: string; refreshToken: string; player: { id: number; username: string } }

export async function register(app: App, username = 'survivor', password = 'correct horse battery'): Promise<TestSession> {
  const res = await app.inject({ method: 'POST', url: '/auth/register', payload: { username, password } });
  if (res.statusCode !== 201) throw new Error(`register failed: ${res.statusCode} ${res.body}`);
  return res.json();
}

export const bearer = (s: { accessToken: string }) => ({ authorization: `Bearer ${s.accessToken}` });

/** A small save shaped like the game's (GameState from src/sim/state.ts), with only what the server reads plus some filler. */
export function gameSave(overrides: Record<string, unknown> = {}) {
  return {
    version: 4, rng: 12345, time: 2880 * 2 + 100, kills: 17, dead: false, nextId: 40, spawnT: 0, map: 'town',
    player: { x: 8.5, y: 9.5, hp: 90, hunger: 70, thirst: 60, name: 'Wren Calloway', profession: 'mechanic', traits: ['fit'] },
    inv: { bandage: 2, can: 1 }, weapon: 'pipe', zombies: [], containers: [], noises: [],
    ...overrides,
  };
}
