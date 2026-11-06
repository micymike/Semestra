import { supabase } from './supabase-client';
import { compressImageToDataUrl } from './tutor-image';

/**
 * Back up a tutor chat image to Supabase Storage so the message keeps its
 * image across reloads (local cache URIs do not survive). Returns the
 * public URL. Throws on failure — callers fall back to the local URI, so
 * this-session display still works and only reload durability is lost.
 */
export async function uploadTutorImage(
  userId: string,
  conversationId: string,
  uri: string,
): Promise<string> {
  const dataUrl = await compressImageToDataUrl(uri);
  const blob = await (await fetch(dataUrl)).blob();
  const path = `chat-images/${userId}/${conversationId}/${Date.now()}.jpg`;
  const { error } = await supabase.storage.from('files').upload(path, blob, {
    contentType: 'image/jpeg',
    upsert: false,
  });
  if (error) throw error;
  return supabase.storage.from('files').getPublicUrl(path).data.publicUrl;
}
