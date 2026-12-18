/** Facts about the game that the server needs. Keep them in step with the game's own code; test/game.test.ts checks. */

/** Seconds of game time in one in-game day: TUNING.dayLength in src/sim/items.ts. */
export const DAY_LENGTH_SECONDS = 2880;

/** The map a save belongs to when it doesn't name one (the original town map). */
export const DEFAULT_MAP = 'town';
