-- Check users with Google OAuth provider
SELECT 
  count(*) AS total_users,
  count(*) FILTER (WHERE identities::text LIKE '%google%') AS google_users,
  count(*) FILTER (WHERE identities::text LIKE '%email%' AND identities::text NOT LIKE '%google%') AS email_only_users
FROM auth.users;

-- Show a few Google auth users
SELECT id, email, created_at, raw_user_meta_data->>'provider' AS provider,
       jsonb_array_length(identities) AS identity_count
FROM auth.users 
WHERE identities::text LIKE '%google%'
LIMIT 5;