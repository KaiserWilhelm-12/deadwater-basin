import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DAY_LENGTH_SECONDS } from '../src/game.js';
import { loadConfig } from '../src/config.js';
import { useTestApp } from './helpers.js';

const t = useTestApp();

describe('health', () => {
  it('reports the API and database as up', async () => {
    const res = await t.app.inject({ method: 'GET', url: '/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: 'ok', database: 'ok' });
  });
});

describe('API docs', () => {
  it('describes every route', async () => {
    const res = await t.app.inject({ method: 'GET', url: '/docs/json' });
    expect(res.statusCode).toBe(200);
    const paths = Object.keys(res.json().paths);
    expect(paths).toEqual(expect.arrayContaining([
      '/health', '/auth/register', '/auth/login', '/auth/refresh', '/auth/logout', '/auth/me',
      '/saves/', '/saves/{slot}', '/runs', '/leaderboard',
    ]));
  });
});

describe('security headers', () => {
  it('sends helmet\'s headers and only allows the game\'s origin', async () => {
    const res = await t.app.inject({ method: 'GET', url: '/health', headers: { origin: 'https://evil.example' } });
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
    const ok = await t.app.inject({ method: 'GET', url: '/health', headers: { origin: 'http://localhost:5180' } });
    expect(ok.headers['access-control-allow-origin']).toBe('http://localhost:5180');
  });
});

describe('config', () => {
  it('refuses to start in production without a real JWT secret', () => {
    expect(() => loadConfig({ NODE_ENV: 'production' })).toThrow(/JWT_SECRET/);
    expect(() => loadConfig({ NODE_ENV: 'production', JWT_SECRET: 'short' })).toThrow(/JWT_SECRET/);
  });
});

describe('game constants', () => {
  it('uses the same day length as the game', () => {
    const items = readFileSync(new URL('../../src/sim/items.ts', import.meta.url), 'utf8');
    const match = items.match(/dayLength:\s*(\d+)/);
    expect(Number(match?.[1])).toBe(DAY_LENGTH_SECONDS);
  });
});
