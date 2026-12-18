import type { FastifyPluginAsyncTypebox } from '@fastify/type-provider-typebox';
import { Type } from 'typebox';
import type { FastifyInstance } from 'fastify';
import { hashPassword, verifyPassword } from '../auth/password.js';
import { issueRefreshToken, revokeByToken, rotateRefreshToken } from '../auth/tokens.js';
import { withTransaction } from '../db.js';
import { Credentials, DeleteAccountBody, ErrorResponse, Player, RefreshBody, Session } from '../schemas.js';

interface PlayerRow { id: number; username: string; password_hash: string; created_at: Date }

const toPlayer = (r: Pick<PlayerRow, 'id' | 'username' | 'created_at'>) => ({ id: r.id, username: r.username, createdAt: r.created_at.toISOString() });

/** A real hash of a random password. Login checks against it when the name doesn't exist, so a wrong name takes as long as a wrong password and doesn't reveal who has an account. */
let dummyHash: Promise<string> | undefined;

async function startSession(app: FastifyInstance, player: Pick<PlayerRow, 'id' | 'username' | 'created_at'>, refreshToken?: string) {
  const accessToken = app.jwt.sign({ sub: String(player.id), name: player.username });
  const token = refreshToken ?? (await issueRefreshToken(app.db, player.id, app.config.refreshTokenDays));
  return { accessToken, refreshToken: token, expiresIn: app.config.accessTokenTtl, player: toPlayer(player) };
}

const unauthorized = (message: string) => ({ statusCode: 401, error: 'Unauthorized', message });

export const authRoutes: FastifyPluginAsyncTypebox = async (app) => {
  // A few tries a minute per IP (10 by default) on anything that checks a password, to slow down guessing.
  const strict = { rateLimit: { max: app.config.authRateLimit, timeWindow: '1 minute' } };

  app.post('/register', {
    config: strict,
    schema: {
      tags: ['auth'], summary: 'Create an account and sign in',
      body: Credentials,
      response: { 201: Session, 409: ErrorResponse },
    },
  }, async (req, reply) => {
    const { username, password } = req.body;
    const hash = await hashPassword(password, app.config.scryptCost);
    try {
      const { rows } = await app.db.query<PlayerRow>(
        'INSERT INTO players (username, password_hash) VALUES ($1, $2) RETURNING id, username, created_at',
        [username, hash],
      );
      return reply.code(201).send(await startSession(app, rows[0]!));
    } catch (err) {
      // 23505 is Postgres's "unique value already exists" error: the name is taken.
      if ((err as { code?: string }).code === '23505') return reply.code(409).send({ statusCode: 409, error: 'Conflict', message: 'That username is taken' });
      throw err;
    }
  });

  app.post('/login', {
    config: strict,
    schema: {
      tags: ['auth'], summary: 'Sign in with a username and password',
      body: Credentials,
      response: { 200: Session, 401: ErrorResponse },
    },
  }, async (req, reply) => {
    const { username, password } = req.body;
    const { rows } = await app.db.query<PlayerRow>('SELECT id, username, password_hash, created_at FROM players WHERE lower(username) = lower($1)', [username]);
    const player = rows[0];
    dummyHash ??= hashPassword(crypto.randomUUID(), app.config.scryptCost);
    const ok = await verifyPassword(password, player?.password_hash ?? (await dummyHash));
    if (!player || !ok) return reply.code(401).send(unauthorized('Wrong username or password'));
    return startSession(app, player);
  });

  app.post('/refresh', {
    config: strict,
    schema: {
      tags: ['auth'], summary: 'Swap a refresh token for a new access token and refresh token',
      description: 'Each refresh token works once. Using an old one again signs out every device that shares its sign-in, because it means the token was copied.',
      body: RefreshBody,
      response: { 200: Session, 401: ErrorResponse },
    },
  }, async (req, reply) => {
    // The transaction commits even when the token is rejected, so a revoked family stays revoked.
    const result = await withTransaction(app.db, (client) => rotateRefreshToken(client, req.body.refreshToken, app.config.refreshTokenDays));
    if (!result.ok) {
      const why = { unknown: 'Unknown refresh token', expired: 'Refresh token expired, sign in again', reused: 'Refresh token was already used, sign in again' }[result.reason];
      return reply.code(401).send(unauthorized(why));
    }
    const { rows } = await app.db.query<PlayerRow>('SELECT id, username, created_at FROM players WHERE id = $1', [result.playerId]);
    return startSession(app, rows[0]!, result.token);
  });

  app.post('/logout', {
    schema: { tags: ['auth'], summary: 'Sign out this device', body: RefreshBody, response: { 204: Type.Null() } },
  }, async (req, reply) => {
    await revokeByToken(app.db, req.body.refreshToken);
    return reply.code(204).send(null);
  });

  app.get('/me', {
    onRequest: [app.authenticate],
    schema: { tags: ['auth'], summary: 'The signed-in player', security: [{ bearer: [] }], response: { 200: Player, 401: ErrorResponse, 404: ErrorResponse } },
  }, async (req, reply) => {
    const { rows } = await app.db.query<PlayerRow>('SELECT id, username, created_at FROM players WHERE id = $1', [Number(req.user.sub)]);
    if (!rows[0]) return reply.code(404).send({ statusCode: 404, error: 'Not Found', message: 'This account no longer exists' });
    return toPlayer(rows[0]);
  });

  app.delete('/me', {
    onRequest: [app.authenticate],
    config: strict,
    schema: {
      tags: ['auth'], summary: 'Delete the account with its saves and runs', description: 'Asks for the password again so a stolen access token alone cannot delete an account.',
      security: [{ bearer: [] }], body: DeleteAccountBody, response: { 204: Type.Null(), 401: ErrorResponse },
    },
  }, async (req, reply) => {
    const { rows } = await app.db.query<PlayerRow>('SELECT password_hash FROM players WHERE id = $1', [Number(req.user.sub)]);
    if (!rows[0] || !(await verifyPassword(req.body.password, rows[0].password_hash))) return reply.code(401).send(unauthorized('Wrong password'));
    await app.db.query('DELETE FROM players WHERE id = $1', [Number(req.user.sub)]);
    return reply.code(204).send(null);
  });
};
