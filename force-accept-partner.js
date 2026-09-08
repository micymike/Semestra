const { createClient } = require('@supabase/supabase-js');
require('dotenv').config();

const supabase = createClient(
  process.env.EXPO_PUBLIC_SUPABASE_URL,
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY
);

async function main() {
  // Find pending requests
  const { data: requests, error } = await supabase
    .from('study_partner_requests')
    .select('*')
    .eq('status', 'pending')
    .order('created_at', { ascending: false })
    .limit(5);

  if (error) { console.error('Error:', error); return; }
  
  if (!requests || requests.length === 0) {
    console.log('No pending requests found');
    return;
  }

  console.log('Pending requests found:', requests.length);
  
  for (const req of requests) {
    console.log('Request:', req.id, 'from:', req.from_user_id, 'to:', req.to_user_id, 'status:', req.status);
    
    // Accept the request
    const { error: updateErr } = await supabase
      .from('study_partner_requests')
      .update({ status: 'accepted', responded_at: new Date().toISOString() })
      .eq('id', req.id);

    if (updateErr) { console.error('Update error:', updateErr); continue; }
    
    // Create partnership
    const partnershipId = 'partnership-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
    const { error: partErr } = await supabase
      .from('study_partnerships')
      .insert({
        id: partnershipId,
        user1_id: req.from_user_id,
        user2_id: req.to_user_id,
        user1_name: req.from_user_name,
        user2_name: req.to_user_name,
        is_active: true,
        created_at: new Date().toISOString()
      });

    if (partErr) { console.error('Partnership error:', partErr); continue; }
    
    console.log('Accepted request + created partnership:', partnershipId);
  }
}

main().catch(console.error);