import type { FastifyPluginAsyncTypebox } from '@fastify/type-provider-typebox';
import { Type, type Static } from 'typebox';
import { DAY_LENGTH_SECONDS, DEFAULT_MAP } from '../game.js';
import { ErrorResponse, GameSaveData, PutSaveBody, SaveFull, SaveMeta, Slot } from '../schemas.js';

interface SaveRow {
  slot: number; revision: number; save_version: number; map_id: string;
  summary: { characterName: string | null; day: number; kills: number }; updated_at: Date; data?: unknown;
}

const META_COLUMNS = 'slot, revision, save_version, map_id, summary, updated_at';

const toMeta = (r: SaveRow) => ({
  slot: r.slot, revision: r.revision, saveVersion: r.save_version, mapId: r.map_id, summary: r.summary, updatedAt: r.updated_at.toISOString(),
});

/** What the save list shows, worked out on the server from the save itself so the client can't make it say something else. */
export const summarize = (data: Static<typeof GameSaveData>) => ({
  characterName: data.player.name?.trim() || null,
  day: Math.floor(data.time / DAY_LENGTH_SECONDS) + 1,
  kills: data.kills,
});

const SaveConflict = Type.Intersect([ErrorResponse, Type.Object({ currentRevision: Type.Integer({ description: 'The revision on the server now (0 if the slot is empty)' }) })]);

export const saveRoutes: FastifyPluginAsyncTypebox = async (app) => {
  // Every save route needs a signed-in player.
  app.addHook('onRequest', app.authenticate);
  const security = [{ bearer: [] }];
  const playerId = (sub: string) => Number(sub);

  app.get('/', {
    schema: { tags: ['saves'], summary: 'List this player\'s save slots (without the game data)', security, response: { 200: Type.Array(SaveMeta), 401: ErrorResponse } },
  }, async (req) => {
    const { rows } = await app.db.query<SaveRow>(`SELECT ${META_COLUMNS} FROM saves WHERE player_id = $1 ORDER BY slot`, [playerId(req.user.sub)]);
    return rows.map(toMeta);
  });

  app.get('/:slot', {
    schema: { tags: ['saves'], summary: 'Load one save slot', security, params: Slot, response: { 200: SaveFull, 401: ErrorResponse, 404: ErrorResponse } },
  }, async (req, reply) => {
    const { rows } = await app.db.query<SaveRow>(`SELECT ${META_COLUMNS}, data FROM saves WHERE player_id = $1 AND slot = $2`, [playerId(req.user.sub), req.params.slot]);
    const row = rows[0];
    if (!row) return reply.code(404).send({ statusCode: 404, error: 'Not Found', message: `Slot ${req.params.slot} is empty` });
    return { ...toMeta(row), data: row.data };
  });

  app.put('/:slot', {
    bodyLimit: app.config.maxSaveBytes,
    schema: {
      tags: ['saves'], summary: 'Write a save slot',
      description: 'Send the revision you loaded as baseRevision (0 for an empty slot). If the slot changed since, for example from another device, nothing is written and the reply is 409 with the current revision, so no progress is lost by accident.',
      security, params: Slot, body: PutSaveBody,
      response: { 200: SaveMeta, 401: ErrorResponse, 409: SaveConflict, 413: ErrorResponse, 422: ErrorResponse },
    },
  }, async (req, reply) => {
    const { baseRevision, data } = req.body;
    if (data.dead) return reply.code(422).send({ statusCode: 422, error: 'Unprocessable Entity', message: 'This character has died: post the run to /runs and delete the slot instead' });
    const id = playerId(req.user.sub);
    const values = [id, req.params.slot, data.version, data.map ?? DEFAULT_MAP, JSON.stringify(summarize(data)), JSON.stringify(data)];
    // Optimistic concurrency: the write only happens if the slot is still at the revision the client loaded.
    const { rows } = baseRevision === 0
      ? await app.db.query<SaveRow>(
          `INSERT INTO saves (player_id, slot, save_version, map_id, summary, data) VALUES ($1, $2, $3, $4, $5, $6)
           ON CONFLICT (player_id, slot) DO NOTHING RETURNING ${META_COLUMNS}`, values)
      : await app.db.query<SaveRow>(
          `UPDATE saves SET save_version = $3, map_id = $4, summary = $5, data = $6, revision = revision + 1, updated_at = now()
            WHERE player_id = $1 AND slot = $2 AND revision = $7 RETURNING ${META_COLUMNS}`, [...values, baseRevision]);
    if (rows[0]) return toMeta(rows[0]);
    const current = await app.db.query<{ revision: number }>('SELECT revision FROM saves WHERE player_id = $1 AND slot = $2', [id, req.params.slot]);
    const currentRevision = current.rows[0]?.revision ?? 0;
    return reply.code(409).send({
      statusCode: 409, error: 'Conflict', currentRevision,
      message: `Slot ${req.params.slot} is at revision ${currentRevision}, not ${baseRevision}: load it again before saving`,
    });
  });

  app.delete('/:slot', {
    schema: { tags: ['saves'], summary: 'Empty a save slot', security, params: Slot, response: { 204: Type.Null(), 401: ErrorResponse } },
  }, async (req, reply) => {
    await app.db.query('DELETE FROM saves WHERE player_id = $1 AND slot = $2', [playerId(req.user.sub), req.params.slot]);
    return reply.code(204).send(null);
  });
};
