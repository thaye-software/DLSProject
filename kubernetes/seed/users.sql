-- The test admin from kubernetes/setupguide.md (testadmin@example.com in the dev Supabase project).
-- Users stores the profile under the Supabase user id, so creating the row here means the first login
-- finds a profile that is already an admin. Safe to run again.
BEGIN;

INSERT INTO users (id, username, email, role)
VALUES ('376b6af2-d8b8-4430-9ee3-24a98a920352', 'testadmin', 'testadmin@example.com', 'admin')
ON CONFLICT DO NOTHING;

UPDATE users SET role = 'admin', version = version + 1
WHERE email = 'testadmin@example.com' AND role <> 'admin' AND deleted_at IS NULL;

COMMIT;

SELECT id, username, email, role FROM users WHERE email = 'testadmin@example.com';
