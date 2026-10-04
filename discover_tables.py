import urllib.request, json, sys, os

REF = 'xhwpzcqgjfhimxhozzxj'
KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inhod3B6Y3FnamZoaW14aG96enhqIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc3MTE0NDA3MCwiZXhwIjoyMDg2NzIwMDcwfQ.XLo3IC9AH3x31H7LCPU9QPORITfpZh6IO_sMawFhfEg'
BASE = 'https://' + REF + '.supabase.co/rest/v1'

def query(table, limit=1):
    url = BASE + '/' + table + '?select=*&limit=' + str(limit)
    req = urllib.request.Request(url, headers={'apikey': KEY, 'Authorization': 'Bearer ' + KEY})
    try:
        resp = urllib.request.urlopen(req, timeout=15)
        return json.loads(resp.read()), None
    except urllib.error.HTTPError as e:
        body = e.read().decode()
        return None, 'HTTP ' + str(e.code) + ': ' + body[:300]
    except Exception as e:
        return None, str(e)

def get_count(table):
    url = BASE + '/' + table + '?select=count'
    req = urllib.request.Request(url, headers={'apikey': KEY, 'Authorization': 'Bearer ' + KEY, 'Prefer': 'count=exact'})
    try:
        resp = urllib.request.urlopen(req, timeout=15)
        count = resp.headers.get('content-range', '').split('/')[-1]
        return count
    except:
        return '?'

candidates = [
    'users', 'files', 'units', 'announcements', 'embedding_jobs',
    'courses', 'course', 'classes', 'class', 'periods', 'period',
    'enrollments', 'enrollment', 'subscriptions', 'subscription',
    'notifications', 'notification', 'messages', 'message',
    'settings', 'setting', 'config', 'configuration',
    'profiles', 'profile', 'content', 'pages', 'page',
    'tags', 'tag', 'categories', 'category',
    'embeddings', 'embedding', 'documents', 'document',
    'notes', 'note', 'exams', 'exam', 'questions', 'question',
    'answers', 'answer', 'results', 'result', 'scores', 'score',
    'sessions', 'session', 'tokens', 'token',
    'uploads', 'upload', 'storage', 'buckets', 'bucket',
    'referrals', 'referral', 'rewards', 'reward',
    'payments', 'payment', 'transactions', 'transaction',
    'feedback', 'reviews', 'review', 'ratings', 'rating',
    'bookmarks', 'bookmark', 'favorites', 'favorite',
    'history', 'activity', 'logs', 'log',
    'invites', 'invite', 'members', 'member',
    'roles', 'role', 'permissions', 'permission',
    'departments', 'department', 'semesters', 'semester',
    'assignments', 'assignment', 'submissions', 'submission',
    'lessons', 'lesson', 'topics', 'topic', 'modules', 'module',
    'chats', 'chat', 'conversations', 'conversation',
    'flashcards', 'flashcard', 'decks', 'deck',
    'summaries', 'summary', 'outlines', 'outline',
    'jobs', 'job', 'tasks', 'task', 'queues', 'queue',
    'webhooks', 'webhook', 'events', 'event',
    'metadata', 'audit', 'audit_log', 'audit_logs',
    'user_profiles', 'user_settings', 'user_preferences',
    'file_embeddings', 'file_metadata', 'file_chunks',
    'course_units', 'unit_files', 'class_enrollments',
    'push_tokens', 'device_tokens', 'fcm_tokens',
    'study_groups', 'study_group', 'study_sessions',
    'past_papers', 'past_paper', 'mock_exams', 'mock_exam',
    'timetable', 'timetables', 'schedules', 'schedule',
    'attendance', 'attendances',
    'comments', 'comment', 'replies', 'reply',
    'shares', 'share', 'links', 'link',
    'otp', 'otps', 'verification', 'verifications',
    'password_reset', 'password_resets',
    'stripe_customers', 'stripe_customer',
    'ai_conversations', 'ai_messages', 'ai_tutor_sessions',
    'quiz', 'quizzes', 'quiz_questions', 'quiz_answers',
    'tutor_sessions', 'tutor_session',
    'reading_lists', 'reading_list',
    'progress', 'progresses', 'user_progress',
    'streaks', 'streak', 'badges', 'badge', 'achievements', 'achievement',
    'leaderboard', 'leaderboards',
    'coupons', 'coupon', 'discounts', 'discount',
    'plans', 'plan', 'pricing', 'prices', 'price',
    'waitlist', 'waitlists', 'signup', 'signups',
    'reports', 'report', 'flags', 'flag',
    'contacts', 'contact', 'support_tickets', 'support_ticket',
    'classes_v2', 'courses_v2', 'units_v2',
    'file_tags', 'file_categories', 'unit_resources',
    'course_materials', 'study_materials', 'materials',
    'user_courses', 'user_classes', 'user_units',
    'class_courses', 'class_units', 'course_periods',
    'embedding_chunks', 'vector_embeddings',
    'api_keys', 'api_key', 'access_tokens',
    'subscriptions_history', 'billing_history',
    'feature_flags', 'feature_flag',
    'app_settings', 'app_config',
    'user_activity', 'user_stats', 'user_streaks',
    'content_embeddings', 'text_chunks',
    'refresh_tokens', 'identities', 'mfa_factors',
    'storage_objects', 'storage_buckets',
    'realtime_messages', 'realtime_channels',
]

found = {}
hints = set()
for t in candidates:
    data, err = query(t)
    if data is not None:
        count = get_count(t)
        cols = list(data[0].keys()) if data else []
        found[t] = {'count': count, 'columns': cols}
        print('FOUND: ' + t + ' (' + str(count) + ' rows) - columns: ' + str(cols))
    elif err and 'PGRST205' in err:
        try:
            err_json = json.loads(err.split(': ', 1)[1])
            hint = err_json.get('hint', '')
            if 'Perhaps you meant' in hint:
                parts = hint.split("'")
                for i in range(1, len(parts), 2):
                    suggested = parts[i]
                    if suggested.startswith('public.'):
                        suggested = suggested[7:]
                    if suggested and suggested not in candidates and suggested not in found:
                        hints.add(suggested)
        except:
            pass

# Try hinted tables
for t in hints:
    if t not in found:
        data, err = query(t)
        if data is not None:
            count = get_count(t)
            cols = list(data[0].keys()) if data else []
            found[t] = {'count': count, 'columns': cols}
            print('FOUND (from hint): ' + t + ' (' + str(count) + ' rows) - columns: ' + str(cols))

print('\nTotal tables found: ' + str(len(found)))
print('\nTable list: ' + str(sorted(found.keys())))

with open('/tmp/discovered_tables.json', 'w') as f:
    json.dump(found, f, indent=2)
print('\nSaved to /tmp/discovered_tables.json')