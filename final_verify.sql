-- Final verification queries
SELECT 'auth_users' AS table_name, count(*) AS row_count FROM auth.users
UNION ALL
SELECT 'public_users', count(*) FROM public.users
UNION ALL
SELECT 'courses', count(*) FROM public.courses
UNION ALL
SELECT 'enrollments', count(*) FROM public.enrollments
UNION ALL
SELECT 'announcements', count(*) FROM public.announcements
UNION ALL
SELECT 'classes', count(*) FROM public.classes
UNION ALL
SELECT 'ai_messages', count(*) FROM public.ai_messages
UNION ALL
SELECT 'files', count(*) FROM public.files
UNION ALL
SELECT 'chat_messages', count(*) FROM public.chat_messages
ORDER BY table_name;