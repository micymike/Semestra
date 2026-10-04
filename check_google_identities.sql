-- Check identities table for Google provider
SELECT provider, count(*) AS user_count 
FROM auth.identities 
GROUP BY provider 
ORDER BY user_count DESC;

-- Show a few Google identities
SELECT user_id, provider, email, created_at 
FROM auth.identities 
WHERE provider = 'google'
LIMIT 5;