/**
 * Append a picked file to a FormData body.
 *
 * Native: React Native's FormData understands the `{ uri, name, type }` shape.
 * Web: handled by `form-data-file.web.ts`, which turns the blob URL into a real
 * File — browsers ignore the RN object shape and would upload "[object Object]".
 */
export async function appendFileToFormData(
  formData: FormData,
  field: string,
  uri: string,
  fileName: string,
  mimeType: string,
): Promise<void> {
  formData.append(field, { uri, name: fileName, type: mimeType } as any);
}
