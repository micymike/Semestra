# Document preview: is a Studocu-style approach worthwhile?

Assessment: 6 December 2026. This is a source-code/research assessment, not a diagnosis of the original file in the screenshot or a shipped viewer change.

## Recommendation

**Improve the preview, but do not start with full PDF-to-HTML conversion.** Diagram-rich notes, code, equations, and page layouts should remain visible. The screenshot's extracted-text fallback is useful for recovery and AI input, not an equivalent document-reading experience.

The message shown in the screenshot is the unsupported-format branch in components/documents/document-preview.tsx. It does not prove the native PDF engine failed. Check the original file's format, file_type, filename, signed URL, and Content-Type first. A DOCX/PPTX legitimately needs a different preview path; a PDF with bad metadata needs classification fixed. The screenshot alone cannot distinguish these.

## What Semestra already has

- Native: components/documents/pdf-preview.tsx lazily loads react-native-pdf only when native modules exist; missing-module binaries display an update/browser fallback. It sets trustAllCerts=false.
- Web: components/documents/pdf-preview.web.tsx uses the browser PDF viewer via the iframe-backed components/web-view.web.tsx. Browser framing and error reporting vary by origin/browser.
- Both react-native-pdf and react-native-blob-util are already in package.json and pnpm-lock.yaml. Reinstalling them is not the first action.
- lib/document-preview.ts prioritizes MIME metadata, then URL/title extensions; known unsupported types fall back to text. The signed URL refresh returns fileType through lib/r2-file-upload.ts.

## Best next steps

1. Verify one affected document's real format and stored metadata. Fix incorrect upload metadata rather than guessing that every file is a PDF.
2. Keep native PDF rendering for development/release builds. Verify the generated iOS/Android integration on a fresh build; an OTA cannot install native modules. Expo Go cannot provide this native renderer.
3. Add a lazy-loaded, self-hosted PDF.js web viewer if consistent zoom, search, text selection, page navigation, and in-document AI highlighting justify it. Render visible pages, use a matched-version worker, support authenticated/signed file access, and configure CORS/range requests correctly. Do not load every page into canvas at once on low-memory devices.
4. If non-PDF files are common, generate cached DOCX/PPTX-to-PDF preview derivatives server-side in a sandboxed worker. Preserve originals, enforce authorization on derivatives, track source versions, set resource/time limits, and show a clear conversion state. Validate fonts, diagrams, and layout fidelity on real course notes.
5. Add thumbnails/preview derivatives only when measured cold-load bandwidth or mobile performance warrants the storage and worker cost.

## What not to copy blindly

- The supplied downloader articles are not primary evidence of Studocu's exact current rendering stack. We cannot verify its use of pdf2htmlEX from those sources.
- HTML/image layers, hidden download buttons, watermarks, and CSS blur are not strong access control. Anything delivered to a browser can be inspected or captured. Enforce access server-side; restricted content should not be sent and merely blurred.
- PDF-to-HTML can complicate text order, accessibility, fonts, caching, storage, and maintenance. It is worthwhile for specific structured-page overlays or publishing workflows, not automatically a faster/better reader.
- Google Docs Viewer is not a reliable private-document workaround: it asks a third party to fetch the URL and may fail for authenticated, expiring, or large files. Do not send private student documents there by default.
- The Expo configuration example needs correction: maintained plugins use @config-plugins/react-native-pdf and @config-plugins/react-native-blob-util, not simply the native library names. Match versions to Expo SDK 54 rather than installing latest plugins indiscriminately. Native autolinking/build requirements still need actual generated-project validation.

## Decision gate

Use real PDFs and office documents covering diagrams, scanned pages, selectable text, equations, and long notes. Compare time to first readable page, memory during scrolling, layout fidelity, accessibility, selection/search, offline behavior, and authorization expiry. Prefer the simplest architecture that meets those results.

Sources: [Mozilla PDF.js getting started](https://mozilla.github.io/pdf.js/getting_started/), [PDF.js FAQ and cross-origin requirements](https://github.com/mozilla/pdf.js/wiki/Frequently-Asked-Questions), [Expo maintained PDF configuration plugin](https://github.com/expo/config-plugins/blob/main/packages/react-native-pdf/README.md), [Expo PDF development-build example](https://github.com/expo/examples/tree/master/with-pdf).
