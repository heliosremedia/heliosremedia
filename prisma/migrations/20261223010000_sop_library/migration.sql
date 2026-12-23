-- Separate from portal launch permissions. A fresh grant never reactivates old OAuth tokens.
CREATE TABLE IF NOT EXISTS sop_editor (
 workspace text NOT NULL, account text NOT NULL REFERENCES "AdminUser"(id) ON DELETE CASCADE,
 generation uuid NOT NULL DEFAULT gen_random_uuid(), granted_by text NOT NULL,
 created timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(workspace,account)
);
CREATE TABLE IF NOT EXISTS sop_token (
 digest text PRIMARY KEY, workspace text NOT NULL, account text NOT NULL,
 session_version integer NOT NULL, generation text NOT NULL, kind text NOT NULL CHECK(kind IN ('code','access','refresh')),
 challenge text, expires timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS sop_token_expiry ON sop_token(expires);
CREATE TABLE IF NOT EXISTS sop_image (
 id uuid PRIMARY KEY, workspace text NOT NULL, author text NOT NULL, jpeg bytea NOT NULL
);
-- All changes append a snapshot, including status transitions. Publishing is one insert.
CREATE TABLE IF NOT EXISTS sop_event (
 workspace text NOT NULL, draft uuid NOT NULL, revision integer NOT NULL CHECK(revision>0),
 code text NOT NULL, base integer NOT NULL, edition integer,
 author text NOT NULL, actor text NOT NULL, actor_name text NOT NULL,
 status text NOT NULL CHECK(status IN ('draft','submitted','returned','published')),
 content jsonb NOT NULL, summary text NOT NULL, feedback text NOT NULL,
 created timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(workspace,draft,revision),
 CHECK ((status='published' AND edition IS NOT NULL AND edition=base+1) OR (status<>'published' AND edition IS NULL)),
 UNIQUE(workspace,code,edition)
);
CREATE INDEX IF NOT EXISTS sop_event_author ON sop_event(workspace,author,draft,revision DESC);
