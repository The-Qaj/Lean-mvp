ALTER TABLE users ADD COLUMN verified boolean NOT NULL DEFAULT false;
DELETE FROM sessions;
CREATE TABLE challenges (
    email text PRIMARY KEY, purpose text NOT NULL, digest text NOT NULL,
    expires_at timestamptz NOT NULL
);
CREATE TABLE rate_limits (
    bucket text PRIMARY KEY, hits integer NOT NULL, until_at timestamptz NOT NULL
);
CREATE INDEX rate_expiry ON rate_limits(until_at);
CREATE INDEX sessions_user ON sessions(user_id);
CREATE INDEX comments_author ON comments(author_id);
