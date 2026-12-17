CREATE TABLE users (
    id serial PRIMARY KEY,
    email text NOT NULL UNIQUE,
    password_hash text NOT NULL,
    name varchar(50) NOT NULL,
    search_name text NOT NULL,
    bio varchar(300) NOT NULL DEFAULT ''
);
CREATE TABLE sessions (
    digest text PRIMARY KEY,
    user_id integer NOT NULL REFERENCES users,
    expires_at timestamptz NOT NULL DEFAULT now() + interval '30 days'
);
CREATE INDEX session_expiry ON sessions(expires_at);

CREATE TABLE friends (
    sender integer NOT NULL REFERENCES users,
    recipient integer NOT NULL REFERENCES users,
    accepted boolean NOT NULL DEFAULT false,
    CHECK (sender <> recipient)
);
CREATE UNIQUE INDEX one_pair ON friends(least(sender,recipient), greatest(sender,recipient));

CREATE TABLE posts (
    id serial PRIMARY KEY,
    author_id integer NOT NULL REFERENCES users,
    request_id uuid NOT NULL,
    body varchar(2000) NOT NULL,
    photo bytea,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(author_id,request_id)
);
CREATE TABLE likes (
    post_id integer NOT NULL REFERENCES posts,
    user_id integer NOT NULL REFERENCES users,
    PRIMARY KEY (post_id,user_id)
);
CREATE TABLE comments (
    id serial PRIMARY KEY,
    post_id integer NOT NULL REFERENCES posts,
    author_id integer NOT NULL REFERENCES users,
    request_id uuid NOT NULL,
    body varchar(500) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (post_id,author_id,request_id)
);
CREATE INDEX post_comments ON comments(post_id,id);
