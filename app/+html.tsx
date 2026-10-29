import { ScrollViewStyleReset } from 'expo-router/html';
import type React from 'react';

/**
 * Web-only root HTML shell (Expo Router convention: `app/+html.tsx`).
 * Serves KaTeX styles and fonts locally so math remains correctly typeset
 * when the browser cannot reach a third-party CDN.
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
          href="/katex/katex.min.css"
        />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Roboto:ital,wght@0,400;0,500;0,700;1,400&display=swap"
        />
        {/* Google tag (gtag.js) — GA4 monitoring for the web app */}
        <script
          async
          src="https://www.googletagmanager.com/gtag/js?id=G-0MWGGC38M3"
        />
        <script
          dangerouslySetInnerHTML={{
            __html: `window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
gtag('js', new Date());
gtag('config', 'G-0MWGGC38M3');`,
          }}
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
