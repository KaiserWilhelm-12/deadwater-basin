-- Players, sign-in sessions, cloud saves and finished runs.

CREATE TABLE players (
  id            integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  username      text NOT NULL CHECK (char_length(username) BETWEEN 3 AND 20),
  password_hash text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);
-- "Ali" and "ali" are the same name.
CREATE UNIQUE INDEX players_username_lower ON players (lower(username));

-- Refresh tokens are stored only as a SHA-256 hash, so a leaked database cannot be used to sign in.
-- Each sign-in starts a family; every refresh replaces the token with a new one in the same family.
CREATE TABLE refresh_tokens (
  id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  player_id   integer NOT NULL REFERENCES players (id) ON DELETE CASCADE,
  family      uuid NOT NULL,
  token_hash  bytea NOT NULL UNIQUE,
  expires_at  timestamptz NOT NULL,
  revoked_at  timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX refresh_tokens_player ON refresh_tokens (player_id);
CREATE INDEX refresh_tokens_family ON refresh_tokens (family);

-- One row per save slot. `revision` goes up by one on every write, so a stale client cannot overwrite a newer save.
CREATE TABLE saves (
  player_id    integer NOT NULL REFERENCES players (id) ON DELETE CASCADE,
  slot         smallint NOT NULL CHECK (slot BETWEEN 1 AND 3),
  revision     integer NOT NULL DEFAULT 1,
  save_version integer NOT NULL,
  map_id       text NOT NULL,
  summary      jsonb NOT NULL DEFAULT '{}'::jsonb,
  data         jsonb NOT NULL,
  updated_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (player_id, slot)
);

-- A finished run (the character died). The leaderboard reads from here.
CREATE TABLE runs (
  id              integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  player_id       integer NOT NULL REFERENCES players (id) ON DELETE CASCADE,
  map_id          text NOT NULL,
  character_name  text,
  days_survived   numeric(8, 2) NOT NULL CHECK (days_survived >= 0),
  kills           integer NOT NULL CHECK (kills >= 0),
  played_seconds  integer NOT NULL CHECK (played_seconds >= 0),
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX runs_map_player ON runs (map_id, player_id);
