// Migrations are numbered by their position (1, 2, ...). Never edit one that has shipped; add another.
// They are strings so that the bundled server carries them.

const m001 = `
CREATE TABLE clients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  stage text NOT NULL DEFAULT 'lead',
  summary text NOT NULL DEFAULT '',
  attrs jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE TABLE sources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  kind text NOT NULL,
  title text NOT NULL,
  uri text,
  origin text,
  parent_id uuid,
  author text,
  authored_at timestamptz,
  captured_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  captured_by text,
  content_text text NOT NULL DEFAULT '',
  content_kind text NOT NULL DEFAULT 'verbatim' CHECK (content_kind IN ('verbatim','notes')),
  mime text,
  blob bytea,
  blob_name text,
  sha256 text NOT NULL,
  sensitivity text NOT NULL DEFAULT 'internal' CHECK (sensitivity IN ('public','internal','confidential')),
  attrs jsonb NOT NULL DEFAULT '{}',
  UNIQUE (client_id, sha256),
  UNIQUE (client_id, id),
  FOREIGN KEY (client_id, parent_id) REFERENCES sources (client_id, id)
);

CREATE TABLE items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  type text NOT NULL,
  title text NOT NULL,
  body text NOT NULL DEFAULT '',
  status text NOT NULL,
  attrs jsonb NOT NULL DEFAULT '{}',
  created_by text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (client_id, id)
);

-- Both ends of a link belong to the link's client.
CREATE TABLE links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  from_item uuid NOT NULL,
  to_item uuid,
  to_source uuid,
  rel text NOT NULL,
  quote text,
  locator text,
  note text,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK ((to_item IS NULL) <> (to_source IS NULL)),
  FOREIGN KEY (client_id, from_item) REFERENCES items (client_id, id) ON DELETE CASCADE,
  FOREIGN KEY (client_id, to_item) REFERENCES items (client_id, id) ON DELETE CASCADE,
  FOREIGN KEY (client_id, to_source) REFERENCES sources (client_id, id) ON DELETE CASCADE
);

CREATE TABLE events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seq serial,
  at timestamptz NOT NULL DEFAULT clock_timestamp(),
  actor text NOT NULL,
  action text NOT NULL,
  entity text NOT NULL,
  entity_id uuid NOT NULL,
  client_id uuid REFERENCES clients(id) ON DELETE CASCADE,
  summary text NOT NULL DEFAULT ''
);

CREATE TABLE api_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  token_hash text NOT NULL UNIQUE,
  scopes text[] NOT NULL DEFAULT '{read,write}',
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);

CREATE TABLE sessions (
  token_hash text PRIMARY KEY,
  credential text NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX items_client_type ON items (client_id, type);
CREATE INDEX links_from ON links (from_item);
CREATE INDEX links_to_item ON links (to_item);
CREATE INDEX links_to_source ON links (to_source);
CREATE INDEX events_client ON events (client_id, seq DESC);
`;

export const migrations: readonly string[] = [m001];
