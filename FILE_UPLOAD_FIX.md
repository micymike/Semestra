# Temporary Direct Supabase File Upload Plan

- [ ] Update `lib/supabase-client.ts` to ensure Supabase client is ready for storage operations on the frontend.
- [ ] Add a direct upload method to `lib/baas-service.ts` for uploading to the `files` bucket.
- [ ] Update `components/tabs/vault-tab.tsx` to use the new direct upload method.
- [ ] Test upload and verify file appears in Supabase Storage.
- [ ] (Optional) Clean up or comment out old backend upload logic.