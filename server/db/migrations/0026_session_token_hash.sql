-- Sessions are now stored by the SHA-256 of their token (hex), not the token itself, so a copy of
-- the database can't be used to sign in. Hashes the tokens of sessions already open, so nobody is
-- signed out by the upgrade.
UPDATE "sessions" SET "token" = encode(sha256(convert_to("token", 'UTF8')), 'hex');
