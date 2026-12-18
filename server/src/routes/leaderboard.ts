import type { FastifyPluginAsyncTypebox } from '@fastify/type-provider-typebox';
import { Type } from 'typebox';
import { ErrorResponse, LeaderboardEntry, LeaderboardQuery, RunBody } from '../schemas.js';

interface EntryRow { username: string; character_name: string | null; days_survived: string; kills: number; created_at: Date; rank: string }

/**
 * How each board is scored. Equal scores share a rank; in the list, whoever got there first comes first.
 * Fixed strings, never user input, so they are safe to put in the SQL.
 */
const SCORE = {
  days: 'days_survived DESC, kills DESC',
  kills: 'kills DESC, days_survived DESC',
} as const;

export const leaderboardRoutes: FastifyPluginAsyncTypebox = async (app) => {
  app.post('/runs', {
    onRequest: [app.authenticate],
    config: { rateLimit: { max: 20, timeWindow: '1 minute' } },
    schema: {
      tags: ['leaderboard'], summary: 'Record a finished run',
      description: 'The game posts this when the character dies. The numbers come from the player\'s own device, so they are checked for sane ranges but can still be faked; a server that runs the game itself would be needed to stop that.',
      security: [{ bearer: [] }], body: RunBody,
      response: { 201: Type.Object({ id: Type.Integer() }), 401: ErrorResponse },
    },
  }, async (req, reply) => {
    const r = req.body;
    const { rows } = await app.db.query<{ id: number }>(
      `INSERT INTO runs (player_id, map_id, character_name, days_survived, kills, played_seconds) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [Number(req.user.sub), r.mapId, r.characterName?.trim() || null, r.daysSurvived.toFixed(2), r.kills, r.playedSeconds],
    );
    return reply.code(201).send({ id: rows[0]!.id });
  });

  app.get('/leaderboard', {
    schema: {
      tags: ['leaderboard'], summary: 'Best run per player on one map',
      querystring: LeaderboardQuery,
      response: { 200: Type.Array(LeaderboardEntry) },
    },
  }, async (req) => {
    const { map, by, limit } = req.query;
    const score = SCORE[by];
    const order = `${score}, created_at ASC`;
    // DISTINCT ON keeps one row per player (their best by this board's order), then the outer query ranks those.
    const { rows } = await app.db.query<EntryRow>(
      `SELECT username, character_name, days_survived, kills, created_at, rank() OVER (ORDER BY ${score}) AS rank
         FROM (
           SELECT DISTINCT ON (r.player_id) p.username, r.character_name, r.days_survived, r.kills, r.created_at
             FROM runs r JOIN players p ON p.id = r.player_id
            WHERE r.map_id = $1
            ORDER BY r.player_id, ${order}
         ) best
        ORDER BY ${order}
        LIMIT $2`,
      [map, limit],
    );
    return rows.map((r) => ({
      rank: Number(r.rank), username: r.username, characterName: r.character_name,
      daysSurvived: Number(r.days_survived), kills: r.kills, achievedAt: r.created_at.toISOString(),
    }));
  });
};
