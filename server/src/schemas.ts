import { Type, type Static } from 'typebox';

/** Request and response shapes. Fastify validates requests against these, and the API docs are generated from them. */

export const ErrorResponse = Type.Object(
  { statusCode: Type.Integer(), error: Type.String(), message: Type.String() },
  { description: 'Every error has this shape' },
);

export const Username = Type.String({ minLength: 3, maxLength: 20, pattern: '^[A-Za-z0-9_]+$', description: 'Letters, numbers and underscores' });
export const Password = Type.String({ minLength: 8, maxLength: 128 });

export const Credentials = Type.Object({ username: Username, password: Password }, { additionalProperties: false });
export type Credentials = Static<typeof Credentials>;

export const Player = Type.Object({ id: Type.Integer(), username: Type.String(), createdAt: Type.String({ format: 'date-time' }) });

export const Session = Type.Object({
  accessToken: Type.String({ description: 'Send as "Authorization: Bearer <token>". Valid for 15 minutes.' }),
  refreshToken: Type.String({ description: 'Keep it safe. Swap it at /auth/refresh for a new pair; each one works once.' }),
  expiresIn: Type.Integer({ description: 'Seconds until the access token expires' }),
  player: Player,
});

export const RefreshBody = Type.Object({ refreshToken: Type.String({ minLength: 10, maxLength: 200 }) }, { additionalProperties: false });
export const DeleteAccountBody = Type.Object({ password: Password }, { additionalProperties: false });

export const Slot = Type.Object({ slot: Type.Integer({ minimum: 1, maximum: 3 }) });

export const SaveSummary = Type.Object({
  characterName: Type.Union([Type.String(), Type.Null()]),
  day: Type.Integer({ description: 'In-game day the save is on, starting at 1' }),
  kills: Type.Integer(),
});

export const SaveMeta = Type.Object({
  slot: Type.Integer(),
  revision: Type.Integer({ description: 'Goes up by one on every write' }),
  saveVersion: Type.Integer({ description: 'The game\'s SAVE_VERSION when it was written' }),
  mapId: Type.String(),
  summary: SaveSummary,
  updatedAt: Type.String({ format: 'date-time' }),
});

export const SaveFull = Type.Intersect([SaveMeta, Type.Object({ data: Type.Unknown({ description: 'The game state, exactly as the game serialized it' }) })]);

/** The parts of the game's save the server reads. Everything else is stored as it is. */
export const GameSaveData = Type.Object(
  {
    version: Type.Integer({ minimum: 1 }),
    map: Type.Optional(Type.String({ maxLength: 64 })),
    time: Type.Number({ minimum: 0 }),
    kills: Type.Integer({ minimum: 0 }),
    dead: Type.Optional(Type.Boolean()),
    player: Type.Object({ name: Type.Optional(Type.String({ maxLength: 64 })) }, { additionalProperties: true }),
  },
  { additionalProperties: true },
);

export const PutSaveBody = Type.Object(
  {
    baseRevision: Type.Integer({ minimum: 0, description: 'The revision this save was loaded from, or 0 for an empty slot. A mismatch returns 409.' }),
    data: GameSaveData,
  },
  { additionalProperties: false },
);

export const RunBody = Type.Object(
  {
    mapId: Type.String({ minLength: 1, maxLength: 64 }),
    characterName: Type.Optional(Type.String({ maxLength: 40 })),
    daysSurvived: Type.Number({ minimum: 0, maximum: 100000 }),
    kills: Type.Integer({ minimum: 0, maximum: 1000000 }),
    playedSeconds: Type.Integer({ minimum: 0, maximum: 10 * 365 * 24 * 3600 }),
  },
  { additionalProperties: false },
);

export const LeaderboardQuery = Type.Object({
  map: Type.String({ minLength: 1, maxLength: 64, default: 'town' }),
  by: Type.Union([Type.Literal('days'), Type.Literal('kills')], { default: 'days' }),
  limit: Type.Integer({ minimum: 1, maximum: 100, default: 10 }),
});

export const LeaderboardEntry = Type.Object({
  rank: Type.Integer(),
  username: Type.String(),
  characterName: Type.Union([Type.String(), Type.Null()]),
  daysSurvived: Type.Number(),
  kills: Type.Integer(),
  achievedAt: Type.String({ format: 'date-time' }),
});
