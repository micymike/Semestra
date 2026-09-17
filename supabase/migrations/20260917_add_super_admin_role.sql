-- Add super_admin to the users role check constraint
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check
  CHECK (role IN ('student', 'class_rep', 'admin', 'super_admin', 'lecturer'));

-- Make mosesmichael878@gmail.com a super_admin
UPDATE users SET role = 'super_admin' WHERE email = 'mosesmichael878@gmail.com';