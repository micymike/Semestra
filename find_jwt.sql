-- Try multiple ways to find JWT secret
SELECT '1_app_settings' AS source, current_setting('app.settings.jwt_secret', true) AS value;
SELECT '2_jwt_secret' AS source, current_setting('jwt_secret', true) AS value;
SELECT '3_pgsodium_key' AS source, COALESCE(
  (SELECT key_id FROM pgsodium.key LIMIT 1),
  'not found'
) AS value;
SELECT '4_vault' AS source, COALESCE(
  (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name ILIKE '%jwt%' LIMIT 1),
  'not found'
) AS value;
SELECT '5_supabase_settings' AS source, COALESCE(
  (SELECT setting FROM pg_settings WHERE name LIKE '%jwt%' LIMIT 1),
  'not found'
) AS value;