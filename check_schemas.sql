SELECT schema_name FROM information_schema.schemata 
WHERE schema_name IN ('realtime','storage','auth','public','_realtime','extensions','graphql','pgsodium','pgjwt','pg_cron','vault') 
ORDER BY schema_name;