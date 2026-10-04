SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = 'postgres';
DROP DATABASE IF EXISTS postgres;
CREATE DATABASE postgres;