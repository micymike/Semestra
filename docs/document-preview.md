# Document previews

The AI chat and standalone note preview use `components/documents/document-preview.tsx`.
Google Docs Viewer is no longer used for these screens. Preview failures do not
disable the AI chat.

- **Web:** the signed URL goes directly into the existing iframe/WebView wrapper.
  PDF rendering is provided by the browser. The Retry and Open in browser controls
  are always available; browsers cannot reliably report cross-origin iframe
  errors, including a response that triggers a download instead of rendering.
- **Android/iOS:** `react-native-pdf` downloads to app cache storage through
  `react-native-blob-util` and renders with native PDF APIs. No base64 copy of the
  whole document is passed through JavaScript. Normal TLS verification is enabled.
- **Other formats:** images and plain text can be displayed directly. Office
  documents are not sent to a PDF renderer; saved extracted note text is shown
  when available, with an external link to the original.
- **Links:** the preview requests a fresh authorized download URL on opening and
  retrying. A caller-provided link remains a fallback for legacy/local notes.
  R2 signs PDF responses with `Content-Type: application/pdf` and
  `Content-Disposition: inline`, overriding older attachment metadata.

## Build and deployment

Install dependencies with `pnpm install`. These changes introduce native
libraries: **rebuild the Android/iOS app or development client**, using the usual
Expo/EAS native build workflow. They cannot be delivered solely as an OTA JS
update or run as native PDF previews in Expo Go. Older binaries show an update
message with the external-link option rather than importing missing modules at
startup. Ensure the native runtime/app version is advanced before publishing
updates that depend on the rebuilt binary.

Deploy the backend changes too so newly generated R2 URLs contain the signed
inline PDF response headers. No changes to live storage permissions are needed
for iframe navigation or native file downloads.

## Regression tests

```sh
pnpm test --runInBand __tests__/document-preview.test.tsx __tests__/pdf-preview-native.test.tsx __tests__/vault-tab.test.tsx
pnpm --dir backend run test --runInBand src/storage/r2.service.spec.ts
```

The tests cover direct URLs, fresh/expired links, retry, interrupted link
resolution, unsupported formats, saved note text, missing native modules, and
signed inline PDF response headers. They mock PDF rendering; the smoke checks
below are still needed on a rebuilt device app and a browser.

## Device smoke checks

1. Open a small PDF and a large, multi-page PDF from both personal notes and the
   class Vault, using Chat with AI and the standalone preview.
2. On web, confirm the native browser PDF viewer occupies the document panel.
   On Android, scroll and pinch-zoom while asking the AI questions.
3. Start with an expired saved URL: opening or Retry should fetch a new link.
4. Simulate a broken URL and confirm the retry/browser controls remain usable
   without dismissing the chat.
5. Open a text-only note and a DOCX note with saved extracted text. Confirm that
   text is shown and Office files are not treated as PDFs.
6. Close and switch documents during a download; a late response must not replace
   the new document's URL.
