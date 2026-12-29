-- Add RBAC role column to users table ('admin' | 'user')
-- First existing user is promoted to 'admin' so existing workspace setup retains admin control.

ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('admin', 'user'));

UPDATE users
SET role = 'admin',
    updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE id = (
  SELECT id FROM users ORDER BY created_at ASC LIMIT 1
)
AND NOT EXISTS (SELECT 1 FROM users WHERE role = 'admin');
