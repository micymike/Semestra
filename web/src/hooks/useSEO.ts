import { useEffect } from 'react';

interface SEOOptions {
  title: string;
  description: string;
  path?: string;
}

const SITE_NAME = 'Semestra';
const BASE_URL = 'https://semestra.co.ke';

/**
 * Per-route SEO: updates <title>, <meta name="description">, canonical,
 * and Open Graph / Twitter tags when the route changes. The marketing site
 * is a client-rendered SPA, so these are updated at runtime after the
 * static defaults in index.html have served their purpose for crawlers that
 * don't execute JS.
 */
export function useSEO({ title, description, path = '' }: SEOOptions) {
  useEffect(() => {
    const fullTitle = title.includes(SITE_NAME) ? title : `${title} | ${SITE_NAME}`;
    const url = `${BASE_URL}${path}`;

    document.title = fullTitle;

    const updates: Array<[string, string, string]> = [
      ['meta', 'name', 'description'],
      ['meta', 'property', 'og:title'],
      ['meta', 'property', 'og:description'],
      ['meta', 'property', 'og:url'],
      ['meta', 'name', 'twitter:title'],
      ['meta', 'name', 'twitter:description'],
      ['meta', 'name', 'twitter:url'],
    ];

    const values: Record<string, string> = {
      description,
      'og:title': fullTitle,
      'og:description': description,
      'og:url': url,
      'twitter:title': fullTitle,
      'twitter:description': description,
      'twitter:url': url,
    };

    updates.forEach(([tag, attr, key]) => {
      let el = document.head.querySelector(`${tag}[${attr}="${key}"]`) as HTMLElement | null;
      if (!el) {
        el = document.createElement(tag);
        el.setAttribute(attr, key);
        document.head.appendChild(el);
      }
      el.setAttribute('content', values[key]);
    });

    let canonical = document.head.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.rel = 'canonical';
      document.head.appendChild(canonical);
    }
    canonical.href = url;
  }, [title, description, path]);
}