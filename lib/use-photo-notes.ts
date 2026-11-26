/**
 * Shared photo-notes flow for the Study Hub pickers (quiz, mock exam, notes
 * summary) — the exact pipeline the flashcard Photos tab uses: pick/capture
 * up to 5 photos, compress, then POST them to
 * /file-extraction/extract-text-from-photos for Azure vision OCR. The
 * returned text feeds each tool's existing text-based generator, so no
 * per-tool backend endpoints are needed.
 */

import { useState } from 'react';
import { Alert, Platform } from 'react-native';
import { supabase } from '@/lib/supabase-client';
import { BACKEND_URL } from '@/lib/api-config';
import { apiErrorMessage } from '@/lib/api-error';
import { appendFileToFormData } from '@/lib/form-data-file';
import { takePhotoWithCamera } from '@/lib/take-photo';
import { markPickerLaunch } from '@/lib/boot-diagnostics';
import {
  pickLibraryPhotos,
  preparePhotoForUpload,
  type PhotoNoteAsset,
} from '@/lib/study-photo-picker';

export const MAX_PHOTO_NOTES = 5;

export function usePhotoNotes() {
  const [photoSelection, setPhotoSelection] = useState<PhotoNoteAsset[]>([]);
  const [showCameraModal, setShowCameraModal] = useState(false);

  const appendPhotos = (photos: PhotoNoteAsset[]) => {
    setPhotoSelection((prev) => [...prev, ...photos].slice(0, MAX_PHOTO_NOTES));
  };

  const handleTakePhoto = async () => {
    if (photoSelection.length >= MAX_PHOTO_NOTES) return;
    if (Platform.OS !== 'web') {
      setShowCameraModal(true);
      return;
    }
    void markPickerLaunch();
    try {
      const photo = await takePhotoWithCamera();
      if (photo?.uri) {
        appendPhotos([{ ...photo, source: 'camera' }]);
      }
    } catch (e) {
      console.error('[PhotoNotes] takePhoto failed:', e);
      Alert.alert('Error', "Couldn't open the camera. Please try again.", [{ text: 'OK' }]);
    }
  };

  const handlePickLibraryPhotos = async () => {
    const remaining = MAX_PHOTO_NOTES - photoSelection.length;
    if (remaining <= 0) return;
    try {
      const photos = await pickLibraryPhotos(remaining);
      if (photos) appendPhotos(photos);
    } catch (e) {
      console.error('[PhotoNotes] library pick failed:', e);
      Alert.alert('Error', "Couldn't open your photo library. Please try again.", [{ text: 'OK' }]);
    }
  };

  const handleRemovePhoto = (index: number) => {
    setPhotoSelection((prev) => prev.filter((_, i) => i !== index));
  };

  const resetPhotos = () => setPhotoSelection([]);

  /**
   * Upload the current selection for vision OCR and return the combined
   * text. Propagates IMAGE_TOO_LARGE and "couldn't read any notes" so
   * callers can show the same friendly messages as flashcards.
   */
  const extractTextFromPhotos = async (): Promise<{ text: string; skippedCount: number }> => {
    if (photoSelection.length === 0) throw new Error('Add at least one photo first.');

    const payloads = [];
    for (const photo of photoSelection) {
      payloads.push(await preparePhotoForUpload(photo));
    }

    const { data: { session } } = await supabase.auth.getSession();
    const token = session?.access_token;
    if (!token) throw new Error('Not authenticated');

    const formData = new FormData();
    for (const payload of payloads) {
      await appendFileToFormData(
        formData,
        'photos',
        String(payload.uriOrBlob),
        payload.fileName,
        payload.mimeType,
      );
    }

    const response = await fetch(`${BACKEND_URL}/file-extraction/extract-text-from-photos`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: formData,
    });
    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      throw new Error(apiErrorMessage(errText, response.status, 'Photo extraction failed'));
    }
    const data = await response.json();
    const text: string = data.data?.extractedText || '';
    if (!text.trim()) {
      throw new Error("We couldn't read any notes in these photos. Try clearer, well-lit images.");
    }
    return { text, skippedCount: (data.data?.skippedCount as number) || 0 };
  };

  return {
    photoSelection,
    showCameraModal,
    setShowCameraModal,
    appendPhotos,
    handleTakePhoto,
    handlePickLibraryPhotos,
    handleRemovePhoto,
    resetPhotos,
    extractTextFromPhotos,
  };
}