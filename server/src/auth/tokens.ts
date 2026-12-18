import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type pg from 'pg';

/**
 * Refresh tokens: long random strings the game keeps so the player stays signed in.
 * Only their SHA-256 hash is stored. Each use swaps the token for a new one ("rotation").
 * If an old, already-used token shows up again, someone copied it, so the whole family is revoked
 * and both the thief and the player have to sign in again.
 */
export const hashToken = (token: string) => createHash('sha256').update(token).digest();

const newToken = () => randomBytes(32).toString('base64url');

type Db = pg.Pool | pg.PoolClient;

export async function issueRefreshToken(db: Db, playerId: number, days: number, family: string = randomUUID()): Promise<string> {
  const token = newToken();
  await db.query(
    `INSERT INTO refresh_tokens (player_id, family, token_hash, expires_at) VALUES ($1, $2, $3, now() + make_interval(days => $4))`,
    [playerId, family, hashToken(token), days],
  );
  return token;
}

export type RotateResult =
  | { ok: true; playerId: number; username: string; token: string }
  | { ok: false; reason: 'unknown' | 'expired' | 'reused' };

/** Swap a refresh token for a new one. Runs inside the caller's transaction; the row lock stops two parallel refreshes both succeeding. */
export async function rotateRefreshToken(client: pg.PoolClient, token: string, days: number): Promise<RotateResult> {
  const { rows } = await client.query<{ id: number; player_id: number; family: string; revoked: boolean; expired: boolean; username: string }>(
    `SELECT t.id, t.player_id, t.family, t.revoked_at IS NOT NULL AS revoked, t.expires_at <= now() AS expired, p.username
       FROM refresh_tokens t JOIN players p ON p.id = t.player_id
      WHERE t.token_hash = $1
      FOR UPDATE OF t`,
    [hashToken(token)],
  );
  const row = rows[0];
  if (!row) return { ok: false, reason: 'unknown' };
  if (row.revoked) {
    await revokeFamily(client, row.family);
    return { ok: false, reason: 'reused' };
  }
  if (row.expired) return { ok: false, reason: 'expired' };
  await client.query('UPDATE refresh_tokens SET revoked_at = now() WHERE id = $1', [row.id]);
  const next = await issueRefreshToken(client, row.player_id, days, row.family);
  return { ok: true, playerId: row.player_id, username: row.username, token: next };
}

export async function revokeFamily(db: Db, family: string): Promise<void> {
  await db.query('UPDATE refresh_tokens SET revoked_at = now() WHERE family = $1 AND revoked_at IS NULL', [family]);
}

/** Sign out: revoke every token in this token's family. Unknown tokens are ignored, so signing out twice is harmless. */
export async function revokeByToken(db: Db, token: string): Promise<void> {
  await db.query(
    `UPDATE refresh_tokens SET revoked_at = now()
      WHERE revoked_at IS NULL AND family = (SELECT family FROM refresh_tokens WHERE token_hash = $1)`,
    [hashToken(token)],
  );
}
