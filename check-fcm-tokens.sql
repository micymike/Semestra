-- Check FCM token registration for users in class 636b031a-7762-4ed9-989a-2450b40cb8ca
SELECT 
    ce.user_id,
    u.email,
    u.full_name,
    u.fcm_token,
    CASE 
        WHEN u.fcm_token IS NULL THEN 'No Token'
        ELSE 'Has Token'
    END as token_status,
    ce.role,
    ce.is_active
FROM class_enrollments ce
LEFT JOIN users u ON ce.user_id = u.id
WHERE ce.class_id = '636b031a-7762-4ed9-989a-2450b40cb8ca'
    AND ce.is_active = true
ORDER BY token_status DESC, u.full_name;
