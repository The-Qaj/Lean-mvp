ALTER TABLE users
    ADD COLUMN avatar bytea,
    ADD COLUMN avatar_version uuid,
    ADD CONSTRAINT avatar_has_version CHECK ((avatar IS NULL) = (avatar_version IS NULL));
