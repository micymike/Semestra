/**
 * Web counterpart of `form-data-file.ts`.
 *
 * Pickers hand back a `blob:` (or `data:`) URL, which `fetch` can read back
 * into a Blob. Browsers need a real File/Blob in FormData — the React Native
 * `{ uri, name, type }` object is serialised as "[object Object]".
 */
export async function appendFileToFormData(
  formData: FormData,
  field: string,
  uri: string,
  fileName: string,
  mimeType: string,
): Promise<void> {
  const response = await fetch(uri);
  const blob = await response.blob();
  formData.append(field, new File([blob], fileName, { type: mimeType || blob.type }));
}
