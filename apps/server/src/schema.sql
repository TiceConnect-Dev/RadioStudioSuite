CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text UNIQUE NOT NULL,
  password_hash text NOT NULL,
  admin boolean NOT NULL DEFAULT false
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL DEFAULT now() + interval '12 hours'
);
CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires_at);
CREATE TABLE IF NOT EXISTS stations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  revision bigint NOT NULL DEFAULT 0,
  reserved_studio uuid
);
CREATE TABLE IF NOT EXISTS studios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  station_id uuid NOT NULL REFERENCES stations(id),
  name text NOT NULL,
  UNIQUE(station_id, id),
  UNIQUE(station_id, name)
);
DO $$ BEGIN
  ALTER TABLE stations ADD CONSTRAINT station_reserved_studio_fk
    FOREIGN KEY (id, reserved_studio) REFERENCES studios(station_id, id);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE TABLE IF NOT EXISTS station_members (
  station_id uuid NOT NULL REFERENCES stations(id),
  user_id uuid NOT NULL REFERENCES users(id),
  role text NOT NULL CHECK (role IN ('viewer', 'operator')),
  PRIMARY KEY (station_id, user_id)
);
CREATE TABLE IF NOT EXISTS workstations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  studio_id uuid NOT NULL REFERENCES studios(id),
  name text NOT NULL,
  UNIQUE(studio_id, name)
);
CREATE TABLE IF NOT EXISTS air_commands (
  station_id uuid NOT NULL REFERENCES stations(id),
  command_id uuid NOT NULL,
  studio_id uuid NOT NULL REFERENCES studios(id),
  user_id uuid NOT NULL REFERENCES users(id),
  action text NOT NULL CHECK (action IN ('reserve', 'release')),
  result jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (station_id, command_id)
);
CREATE TABLE IF NOT EXISTS admin_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id),
  action text NOT NULL,
  resource jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
