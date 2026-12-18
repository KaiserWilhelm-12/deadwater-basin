import { describe, expect, it } from 'vitest';
import { bearer, gameSave, register, useTestApp } from './helpers.js';

const t = useTestApp({ MAX_SAVE_BYTES: '200000' });

const put = (s: { accessToken: string }, slot: number | string, baseRevision: number, data: object = gameSave()) =>
  t.app.inject({ method: 'PUT', url: `/saves/${slot}`, headers: bearer(s), payload: { baseRevision, data } });

describe('cloud saves', () => {
  it('needs a signed-in player', async () => {
    expect((await t.app.inject({ method: 'GET', url: '/saves' })).statusCode).toBe(401);
    expect((await t.app.inject({ method: 'PUT', url: '/saves/1', payload: { baseRevision: 0, data: gameSave() } })).statusCode).toBe(401);
  });

  it('starts with no saves', async () => {
    const s = await register(t.app);
    const res = await t.app.inject({ method: 'GET', url: '/saves', headers: bearer(s) });
    expect(res.json()).toEqual([]);
    expect((await t.app.inject({ method: 'GET', url: '/saves/1', headers: bearer(s) })).statusCode).toBe(404);
  });

  it('writes a slot and reads back exactly what the game sent', async () => {
    const s = await register(t.app);
    const data = gameSave();
    const res = await put(s, 1, 0, data);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ slot: 1, revision: 1, saveVersion: 4, mapId: 'town', summary: { characterName: 'Wren Calloway', day: 3, kills: 17 } });

    const loaded = (await t.app.inject({ method: 'GET', url: '/saves/1', headers: bearer(s) })).json();
    expect(loaded.data).toEqual(data);
    expect(loaded.revision).toBe(1);

    const list = (await t.app.inject({ method: 'GET', url: '/saves', headers: bearer(s) })).json();
    expect(list).toHaveLength(1);
    expect(list[0]).not.toHaveProperty('data'); // the list stays small
  });

  it('bumps the revision on every write', async () => {
    const s = await register(t.app);
    await put(s, 2, 0);
    const second = await put(s, 2, 1, gameSave({ kills: 30 }));
    expect(second.statusCode).toBe(200);
    expect(second.json()).toMatchObject({ revision: 2, summary: { kills: 30 } });
  });

  it('refuses to overwrite a save that changed since it was loaded', async () => {
    const s = await register(t.app);
    await put(s, 1, 0);
    await put(s, 1, 1, gameSave({ kills: 20 })); // another device saves first: revision 2

    const stale = await put(s, 1, 1, gameSave({ kills: 5 }));
    expect(stale.statusCode).toBe(409);
    expect(stale.json()).toMatchObject({ currentRevision: 2 });

    const overNew = await put(s, 1, 0); // "empty slot" when it isn't
    expect(overNew.statusCode).toBe(409);

    const missing = await put(s, 3, 4); // a revision for a slot that is empty
    expect(missing.json()).toMatchObject({ currentRevision: 0 });

    const kept = (await t.app.inject({ method: 'GET', url: '/saves/1', headers: bearer(s) })).json();
    expect(kept.data.kills).toBe(20);
  });

  it('keeps each player\'s saves to themselves', async () => {
    const a = await register(t.app, 'alpha');
    const b = await register(t.app, 'bravo');
    await put(a, 1, 0);
    expect((await t.app.inject({ method: 'GET', url: '/saves/1', headers: bearer(b) })).statusCode).toBe(404);
    expect((await put(b, 1, 0, gameSave({ kills: 1 }))).statusCode).toBe(200); // b's own slot 1
    expect((await t.app.inject({ method: 'GET', url: '/saves/1', headers: bearer(a) })).json().data.kills).toBe(17);
  });

  it('empties a slot', async () => {
    const s = await register(t.app);
    await put(s, 1, 0);
    expect((await t.app.inject({ method: 'DELETE', url: '/saves/1', headers: bearer(s) })).statusCode).toBe(204);
    expect((await t.app.inject({ method: 'GET', url: '/saves/1', headers: bearer(s) })).statusCode).toBe(404);
  });

  it.each([
    [0, 'slot 0'], [4, 'slot 4'], ['abc', 'a slot that is not a number'],
  ])('rejects %s (%s)', async (slot, _why) => {
    const s = await register(t.app);
    expect((await put(s, slot, 0)).statusCode).toBe(400);
  });

  it('rejects data that is not a game save', async () => {
    const s = await register(t.app);
    expect((await put(s, 1, 0, { hello: 'world' })).statusCode).toBe(400);
    expect((await put(s, 1, 0, gameSave({ kills: -1 }))).statusCode).toBe(400);
  });

  it('does not store a dead character', async () => {
    const s = await register(t.app);
    const res = await put(s, 1, 0, gameSave({ dead: true }));
    expect(res.statusCode).toBe(422);
  });

  it('turns away saves over the size limit', async () => {
    const s = await register(t.app);
    const huge = gameSave({ zombies: Array.from({ length: 5000 }, (_, i) => ({ id: i, x: i, y: i, hp: 30, mode: 'idle', path: [] })) });
    expect((await put(s, 1, 0, huge)).statusCode).toBe(413);
  });
});
