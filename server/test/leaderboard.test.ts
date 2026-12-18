import { describe, expect, it } from 'vitest';
import { bearer, register, useTestApp } from './helpers.js';

const t = useTestApp();

const run = (s: { accessToken: string }, body: Record<string, unknown>) =>
  t.app.inject({ method: 'POST', url: '/runs', headers: bearer(s), payload: { mapId: 'town', playedSeconds: 3600, ...body } });
const board = (query = '') => t.app.inject({ method: 'GET', url: `/leaderboard${query}` });

describe('runs', () => {
  it('needs a signed-in player', async () => {
    const res = await t.app.inject({ method: 'POST', url: '/runs', payload: { mapId: 'town', daysSurvived: 1, kills: 1, playedSeconds: 10 } });
    expect(res.statusCode).toBe(401);
  });

  it('records a finished run', async () => {
    const s = await register(t.app);
    const res = await run(s, { daysSurvived: 3.456, kills: 12, characterName: 'Wren' });
    expect(res.statusCode).toBe(201);
    const { rows } = await t.pool.query('SELECT days_survived, kills, character_name FROM runs');
    expect(rows[0]).toEqual({ days_survived: '3.46', kills: 12, character_name: 'Wren' });
  });

  it.each([
    [{ daysSurvived: -1, kills: 0 }, 'negative days'],
    [{ daysSurvived: 1, kills: 2.5 }, 'fractional kills'],
    [{ daysSurvived: 1, kills: 99_999_999 }, 'an impossible kill count'],
    [{ daysSurvived: 1, kills: 1, mapId: '' }, 'an empty map id'],
  ])('rejects %j (%s)', async (body, _why) => {
    const s = await register(t.app);
    expect((await run(s, body)).statusCode).toBe(400);
  });
});

describe('leaderboard', () => {
  it('is public and starts empty', async () => {
    const res = await board();
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual([]);
  });

  it('shows each player\'s best run, longest survival first', async () => {
    const a = await register(t.app, 'alpha');
    const b = await register(t.app, 'bravo');
    const c = await register(t.app, 'charlie');
    await run(a, { daysSurvived: 2, kills: 50 });
    await run(a, { daysSurvived: 9, kills: 10, characterName: 'Best Alpha' });
    await run(b, { daysSurvived: 5, kills: 80 });
    await run(c, { daysSurvived: 1, kills: 3 });

    const rows = (await board()).json();
    expect(rows.map((r: { username: string }) => r.username)).toEqual(['alpha', 'bravo', 'charlie']);
    expect(rows[0]).toMatchObject({ rank: 1, characterName: 'Best Alpha', daysSurvived: 9, kills: 10 });
  });

  it('ranks by kills on the kills board', async () => {
    const a = await register(t.app, 'alpha');
    const b = await register(t.app, 'bravo');
    await run(a, { daysSurvived: 2, kills: 50 });
    await run(a, { daysSurvived: 9, kills: 10 });
    await run(b, { daysSurvived: 5, kills: 80 });

    const rows = (await board('?by=kills')).json();
    expect(rows.map((r: { username: string; kills: number }) => [r.username, r.kills])).toEqual([['bravo', 80], ['alpha', 50]]);
  });

  it('gives equal results the same rank', async () => {
    const a = await register(t.app, 'alpha');
    const b = await register(t.app, 'bravo');
    await run(a, { daysSurvived: 4, kills: 7 });
    await run(b, { daysSurvived: 4, kills: 7 });
    expect((await board()).json().map((r: { rank: number }) => r.rank)).toEqual([1, 1]);
  });

  it('keeps maps apart and respects the limit', async () => {
    const players = await Promise.all(['player1', 'player2', 'player3'].map((n) => register(t.app, n)));
    for (const [i, p] of players.entries()) await run(p, { daysSurvived: i + 1, kills: i });
    await run(players[0]!, { mapId: 'basin', daysSurvived: 99, kills: 0 });

    expect((await board('?limit=2')).json()).toHaveLength(2);
    const basin = (await board('?map=basin')).json();
    expect(basin).toHaveLength(1);
    expect(basin[0]).toMatchObject({ username: 'player1', daysSurvived: 99 });
  });

  it('rejects bad queries', async () => {
    expect((await board('?by=score')).statusCode).toBe(400);
    expect((await board('?limit=1000')).statusCode).toBe(400);
  });
});
