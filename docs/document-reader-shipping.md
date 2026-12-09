# Document reader rollout

Implemented 6 December 2026. These changes are not a production deployment.

## Supported previews

- Web PDFs: self-hosted PDF.js 6.5.438 with matched worker, visible-page rendering, selectable text, page navigation, search, zoom, rotation, fullscreen and password entry. Scanned PDFs render normally but have no searchable text unless the file already contains OCR.
- Web DOCX: docx-preview with images, tables, headers/footers and Word page sections. Pagination and fonts can differ from Word; this is not a guaranteed pixel-identical conversion.
- Native PDFs: react-native-pdf with page controls, fit width, pinch/double-tap and button zoom. Search is currently web-only. Expo Go/old binaries retain the update/browser notice.
- Native Word files retain saved-text/original-file recovery. Legacy DOC, PPT/PPTX and spreadsheets are not converted. A sandboxed conversion worker remains future work.

## Access and compatibility

GET /storage/preview/:fileId verifies the current user and reads the file with the caller's JWT under the files SELECT row-level security rules on every request. It streams R2 bytes without whole-file Node buffering, accepts one byte range, and sends private/no-store responses. Signed-link refresh uses the same caller-scoped visibility. This supports Community Notes linked directly to a course as well as unit-linked files without granting global access or reusing the legacy upload-enrollment check. Backend CORS exposes PDF range headers. The metadata response now includes normalized contentType and sourceFileName; generic DOCUMENT metadata is never treated as proof of DOCX.

The web bridge sends a bearer token in a same-origin iframe message, not its URL. It checks message source/origin/request ID and blanks its frame on sign-out/account change. The viewer does not send PDFs to Google Viewer or another third-party document service.

The default API is production, but a web page on localhost/127.0.0.1/IPv6 loopback uses its local backend on port 3001 for preview streaming. EXPO_PUBLIC_DOCUMENT_READER_BACKEND_URL explicitly overrides this. Other API calls, including signed-link refresh, retain their existing backend routing.

An older production backend may return 404 because it lacks the preview route. In that specific case the reader attempts the fresh signed original URL **without a bearer token**. This requires bucket CORS and is compatibility recovery, not a replacement for deployment. It does not retry signed URLs after 401/403. The production route was checked during development and returned 404; the local endpoint returned the expected unauthenticated 401.

If previewing fails, the screen explicitly labels extracted text as lacking original layout/images and retains Retry/Open original. DOCX preview bounds compressed input at 30 MB, archive entry count at 5,000, and declared expanded size at 100 MB. PDFs have a 5,000-page limit and bounded canvas resolution; these bounds do not guarantee support for every malformed/encrypted file.

## Build and release

Community Notes uses this shared reader in both app/all-notes.tsx (Open Notes/AI Chat) and components/study-hub/community-notes-sheet.tsx. The Study Hub sheet opens the in-app viewer instead of a raw browser link. Both entry points pass file ID, title, original URL and saved-text recovery; the reader owns signed-link refresh, so an absent stored URL does not block opening. Closing the reader returns to the community note actions. Hiding the parent sheet also closes the reader.

app.config.ts copies pinned package assets into ignored public/document-reader/vendor/ on Expo start/export. The committed HTML/JS/CSS plus generated vendor files must all be served under /document-reader/, with JavaScript MIME types for .mjs and Wasm MIME types for .wasm. Deploy the **complete** Expo export, not only the JS bundle. Workers/assets should not be replaced independently of their matching viewer.

1. Deploy the backend preview route and metadata/CORS changes before the web frontend.
2. Export and deploy the frontend, including document-reader/ static files. No database migration is required for this reader.
3. Rebuild native apps with the SDK-54-compatible PDF/blob-util config plugins. An OTA cannot add these libraries.
4. Verify the actual OpenGL DOCX from the report, not only a generated fixture: pictures, tables, headings, code, paging, zoom, network errors and permissions.

Checks used: frontend/backend TypeScript; targeted frontend tests for preview, native controls and private iframe bridge; backend metadata/range/authorization tests; ESLint; production web export. Chromium smoke checks covered generated PDF/DOCX rendering, a multi-megabyte PDF with byte ranges, search/navigation/zoom/rotation, narrow-screen Word fit, missing-endpoint fallback without token forwarding, and denial without fallback after 401. Actual student-file rendering and device builds still require manual verification.
