import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { bearer, register, testConfig, useTestApp } from './helpers.js';

const t = useTestApp();

describe('register', () => {
  it('creates an account and returns a session', async () => {
    const res = await t.app.inject({ method: 'POST', url: '/auth/register', payload: { username: 'Wren_01', password: 'long enough pw' } });
    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.player).toMatchObject({ id: 1, username: 'Wren_01' });
    expect(body.accessToken.split('.')).toHaveLength(3); // a JWT: header.payload.signature
    expect(body.refreshToken.length).toBeGreaterThan(30);
    expect(body.expiresIn).toBe(900);
  });

  it('stores a hash, not the password', async () => {
    await register(t.app, 'wren', 'long enough pw');
    const { rows } = await t.pool.query('SELECT password_hash FROM players');
    expect(rows[0].password_hash).toMatch(/^scrypt\$/);
    expect(rows[0].password_hash).not.toContain('long enough pw');
  });

  it('treats names that differ only in case as taken', async () => {
    await register(t.app, 'Wren');
    const res = await t.app.inject({ method: 'POST', url: '/auth/register', payload: { username: 'wREN', password: 'another password' } });
    expect(res.statusCode).toBe(409);
    expect(res.json().message).toBe('That username is taken');
  });

  it.each([
    [{ username: 'ab', password: 'long enough pw' }, 'too short a name'],
    [{ username: 'has space', password: 'long enough pw' }, 'a space in the name'],
    [{ username: 'wren', password: 'short' }, 'too short a password'],
    [{ username: 'wren', password: 'long enough pw', admin: true }, 'an unknown field'],
  ])('rejects %j (%s)', async (payload, _why) => {
    const res = await t.app.inject({ method: 'POST', url: '/auth/register', payload });
    expect(res.statusCode).toBe(400);
  });
});

describe('login', () => {
  it('signs in with the right password, whatever the name\'s case', async () => {
    await register(t.app, 'Wren', 'long enough pw');
    const res = await t.app.inject({ method: 'POST', url: '/auth/login', payload: { username: 'wren', password: 'long enough pw' } });
    expect(res.statusCode).toBe(200);
    expect(res.json().player.username).toBe('Wren');
  });

  it('gives the same answer for a wrong password and an unknown name', async () => {
    await register(t.app, 'wren', 'long enough pw');
    const wrongPw = await t.app.inject({ method: 'POST', url: '/auth/login', payload: { username: 'wren', password: 'wrong password' } });
    const noUser = await t.app.inject({ method: 'POST', url: '/auth/login', payload: { username: 'nobody', password: 'long enough pw' } });
    expect(wrongPw.statusCode).toBe(401);
    expect(noUser.statusCode).toBe(401);
    expect(wrongPw.json().message).toBe(noUser.json().message);
  });
});

describe('access tokens', () => {
  it('lets the player read their own account', async () => {
    const s = await register(t.app, 'wren');
    const res = await t.app.inject({ method: 'GET', url: '/auth/me', headers: bearer(s) });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ id: s.player.id, username: 'wren' });
  });

  it.each([
    [{}, 'no token'],
    [{ authorization: 'Bearer not.a.jwt' }, 'a broken token'],
  ])('rejects %j (%s)', async (headers, _why) => {
    const res = await t.app.inject({ method: 'GET', url: '/auth/me', headers });
    expect(res.statusCode).toBe(401);
  });

  it('rejects a token signed with another secret', async () => {
    const forged = t.app.jwt.sign({ sub: '1', name: 'x' }, { key: 'some-other-secret-that-is-also-very-long-indeed' });
    await register(t.app, 'wren');
    const res = await t.app.inject({ method: 'GET', url: '/auth/me', headers: { authorization: `Bearer ${forged}` } });
    expect(res.statusCode).toBe(401);
  });
});

describe('refresh tokens', () => {
  const refresh = (token: string) => t.app.inject({ method: 'POST', url: '/auth/refresh', payload: { refreshToken: token } });

  it('swaps a refresh token for a new pair', async () => {
    const s = await register(t.app, 'wren');
    const res = await refresh(s.refreshToken);
    expect(res.statusCode).toBe(200);
    const next = res.json();
    expect(next.refreshToken).not.toBe(s.refreshToken);
    expect(next.player.username).toBe('wren');
    expect((await t.app.inject({ method: 'GET', url: '/auth/me', headers: bearer(next) })).statusCode).toBe(200);
  });

  it('signs out the whole sign-in when an old refresh token is used again', async () => {
    const s = await register(t.app, 'wren');
    const next = (await refresh(s.refreshToken)).json();
    const replay = await refresh(s.refreshToken); // someone copied the first token
    expect(replay.statusCode).toBe(401);
    expect(replay.json().message).toMatch(/already used/);
    expect((await refresh(next.refreshToken)).statusCode).toBe(401); // the newer token is revoked too
  });

  it('leaves other devices signed in', async () => {
    const phone = await register(t.app, 'wren', 'long enough pw');
    const laptop = (await t.app.inject({ method: 'POST', url: '/auth/login', payload: { username: 'wren', password: 'long enough pw' } })).json();
    await refresh(phone.refreshToken);
    await refresh(phone.refreshToken); // replay on the phone's sign-in
    expect((await refresh(laptop.refreshToken)).statusCode).toBe(200);
  });

  it('rejects unknown and expired tokens', async () => {
    expect((await refresh('x'.repeat(43))).statusCode).toBe(401);
    const s = await register(t.app, 'wren');
    await t.pool.query("UPDATE refresh_tokens SET expires_at = now() - interval '1 second'");
    const res = await refresh(s.refreshToken);
    expect(res.statusCode).toBe(401);
    expect(res.json().message).toMatch(/expired/);
  });

  it('stops working after sign-out', async () => {
    const s = await register(t.app, 'wren');
    const out = await t.app.inject({ method: 'POST', url: '/auth/logout', payload: { refreshToken: s.refreshToken } });
    expect(out.statusCode).toBe(204);
    expect((await refresh(s.refreshToken)).statusCode).toBe(401);
  });

  it('stores only a hash of each refresh token', async () => {
    const s = await register(t.app, 'wren');
    const { rows } = await t.pool.query('SELECT token_hash FROM refresh_tokens');
    expect(rows[0].token_hash.toString('base64url')).not.toBe(s.refreshToken);
  });
});

describe('delete account', () => {
  it('needs the password, then removes the player with everything they own', async () => {
    const s = await register(t.app, 'wren', 'long enough pw');
    await t.app.inject({ method: 'POST', url: '/runs', headers: bearer(s), payload: { mapId: 'town', daysSurvived: 2, kills: 3, playedSeconds: 600 } });
    const wrong = await t.app.inject({ method: 'DELETE', url: '/auth/me', headers: bearer(s), payload: { password: 'not my password' } });
    expect(wrong.statusCode).toBe(401);
    const ok = await t.app.inject({ method: 'DELETE', url: '/auth/me', headers: bearer(s), payload: { password: 'long enough pw' } });
    expect(ok.statusCode).toBe(204);
    const counts = await t.pool.query('SELECT (SELECT count(*) FROM players)::int AS p, (SELECT count(*) FROM runs)::int AS r, (SELECT count(*) FROM refresh_tokens)::int AS t');
    expect(counts.rows[0]).toEqual({ p: 0, r: 0, t: 0 });
    expect((await t.app.inject({ method: 'GET', url: '/auth/me', headers: bearer(s) })).statusCode).toBe(404);
  });
});

describe('rate limiting', () => {
  it('slows down password guessing', async () => {
    const config = testConfig({ AUTH_RATE_LIMIT: '3' });
    const app = await buildApp(config, t.pool);
    try {
      const codes: number[] = [];
      for (let i = 0; i < 4; i++) {
        codes.push((await app.inject({ method: 'POST', url: '/auth/login', payload: { username: 'wren', password: `guess number ${i}` } })).statusCode);
      }
      expect(codes).toEqual([401, 401, 401, 429]);
    } finally {
      await app.close();
    }
  });
});
