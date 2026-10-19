import { ScrollViewStyleReset } from 'expo-router/html';
import type React from 'react';

/**
 * Web-only root HTML shell (Expo Router convention: `app/+html.tsx`).
 * Adds the KaTeX stylesheet via CDN so math fonts load without Metro
 * having to bundle the `url(fonts/...)` assets referenced by
 * `katex/dist/katex.min.css` (which it warns about and skips).
 */
export default function Root({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1, shrink-to-fit=no"
        />
        <ScrollViewStyleReset />
        <link
          rel="stylesheet"
          href="https://cdn.jsdelivr.net/npm/katex@0.19.0/dist/katex.min.css"
          crossOrigin="anonymous"
        />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Roboto:ital,wght@0,400;0,500;0,700;1,400&display=swap"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
