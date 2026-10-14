import { Injectable, Logger, HttpException, HttpStatus } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'crypto';
import axios from 'axios';
import * as https from 'https';
import { RedisService } from '../common/redis/redis.service';
import { REDIS_KEYS, REDIS_TTL } from '../common/redis/redis.constants';

export interface EssayResearchSource {
  id: string;
  title: string;
  url: string;
  domain: string;
  snippet: string;
  quality: 'academic' | 'official' | 'reputable' | 'general';
}

const ACADEMIC_DOMAINS = [
  'doi.org', 'pubmed.ncbi.nlm.nih.gov', 'nature.com', 'science.org',
  'springer.com', 'wiley.com', 'tandfonline.com', 'sagepub.com',
  'jstor.org', 'sciencedirect.com', 'arxiv.org',
];

const OFFICIAL_DOMAINS = [
  'who.int', 'un.org', 'oecd.org', 'worldbank.org', 'europa.eu', 'gov.uk',
  'cdc.gov', 'unesco.org', 'imf.org',
];

function cleanText(value: string, maxLength: number): string {
  return value.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim().slice(0, maxLength);
}

function sourceQuality(domain: string): EssayResearchSource['quality'] {
  const lower = domain.toLowerCase();
  if (ACADEMIC_DOMAINS.some((c) => lower === c || lower.endsWith(`.${c}`)) || /(^|\.)edu$|\.ac\.[a-z]{2,}$/i.test(lower)) {
    return 'academic';
  }
  if (OFFICIAL_DOMAINS.some((c) => lower === c || lower.endsWith(`.${c}`)) || /\.gov($|\.)/i.test(lower)) {
    return 'official';
  }
  if (lower === 'wikipedia.org' || lower.endsWith('.wikipedia.org')) {
    return 'reputable';
  }
  return lower.endsWith('.org') ? 'reputable' : 'general';
}

function qualityScore(quality: EssayResearchSource['quality']): number {
  return { academic: 4, official: 3, reputable: 2, general: 1 }[quality];
}

interface DdgInstantAnswer {
  AbstractText?: string;
  AbstractURL?: string;
  AbstractSource?: string;
  Heading?: string;
  RelatedTopics?: Array<{
    Text?: string;
    FirstURL?: string;
    Topics?: Array<{ Text?: string; FirstURL?: string }>;
  }>;
}

function fetchJson(url: string): Promise<DdgInstantAnswer> {
  return new Promise((resolve, reject) => {
    https.get(url, (res) => {
      let data = '';
      res.on('data', (chunk) => (data += chunk));
      res.on('end', () => {
        try { resolve(JSON.parse(data)); } catch { reject(new Error('Failed to parse DDG response')); }
      });
    }).on('error', reject);
  });
}

@Injectable()
export class EssayResearchService {
  private readonly logger = new Logger(EssayResearchService.name);

  constructor(
    private readonly redis: RedisService,
    private readonly config: ConfigService,
  ) {}

  async findSources(userId: string, topic: string, maxSources = 6): Promise<EssayResearchSource[]> {
    const safeTopic = cleanText(topic, 500);
    if (!safeTopic) return [];

    const cacheHash = createHash('sha256').update(safeTopic.toLowerCase()).digest('hex').slice(0, 24);
    const cacheKey = `${REDIS_KEYS.SEARCH_RESULT}:essay:${cacheHash}`;
    const cached = await this.redis.get<EssayResearchSource[]>(cacheKey);
    if (cached) return cached.slice(0, maxSources);

    const count = await this.redis.incrementRateLimit(`essay-research:${userId}`);
    if (count > 10) throw new HttpException('Please wait a minute before researching more sources.', HttpStatus.TOO_MANY_REQUESTS);

    const seenUrls = new Set<string>();
    const sources: EssayResearchSource[] = [];

    // PRIMARY: Serper.dev Google search (fast, real results). Fail-soft to
    // DDG Instant Answer + HTML below when key is missing or Serper errors.
    try {
      const serper = await this.serperSearch(safeTopic, maxSources * 2);
      for (const s of serper) {
        if (sources.length >= maxSources * 2) break;
        if (!s.url || seenUrls.has(s.url)) continue;
        seenUrls.add(s.url);
        sources.push(s);
      }
    } catch (e) {
      this.logger.warn(`Serper search failed, falling back to DDG: ${e instanceof Error ? e.message.slice(0, 120) : 'unknown'}`);
    }

    const stopWords = new Set(['the', 'of', 'on', 'in', 'and', 'a', 'an', 'to', 'for', 'effects', 'impact', 'role', 'importance', 'overview', 'introduction']);
    const words = safeTopic.toLowerCase().split(/\s+/).filter((w) => w.length > 2 && !stopWords.has(w));
    const queries = [
      safeTopic,
      words.slice(0, 3).join(' '),
      words.slice(0, 2).join(' '),
    ].filter((q, i, arr) => q && arr.indexOf(q) === i);

    for (const query of queries) {
      if (sources.length >= maxSources) break;
      try {
        const url = `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1`;
        const answer = await fetchJson(url);

        if (answer.AbstractText && answer.AbstractURL) {
          try {
            const parsed = new URL(answer.AbstractURL);
            const domain = parsed.hostname.toLowerCase().replace(/^www\./, '');
            const title = cleanText(answer.Heading || answer.AbstractSource || query, 220);
            const snippet = cleanText(answer.AbstractText, 500);
            if (title && snippet && !seenUrls.has(answer.AbstractURL)) {
              seenUrls.add(answer.AbstractURL);
              sources.push({ id: '', title, url: answer.AbstractURL, domain, snippet, quality: sourceQuality(domain) });
            }
          } catch { /* skip invalid URL */ }
        }

        if (answer.RelatedTopics) {
          for (const topic of answer.RelatedTopics) {
            const candidates = topic.Topics && topic.Topics.length > 0 ? topic.Topics : [topic];
            for (const candidate of candidates) {
              if (!candidate.Text || !candidate.FirstURL) continue;
              try {
                const parsed = new URL(candidate.FirstURL);
                const domain = parsed.hostname.toLowerCase().replace(/^www\./, '');
                if (seenUrls.has(candidate.FirstURL)) continue;
                const snippet = cleanText(candidate.Text, 500);
                const title = cleanText(snippet.split('.')[0] || snippet.slice(0, 120), 220);
                if (!title || !snippet) continue;
                seenUrls.add(candidate.FirstURL);
                sources.push({ id: '', title, url: candidate.FirstURL, domain, snippet, quality: sourceQuality(domain) });
              } catch { /* skip invalid URL */ }
            }
            if (sources.length >= maxSources * 2) break;
          }
        }
      } catch (error) {
        this.logger.warn(`DDG Instant Answer API failed for "${query}": ${error instanceof Error ? error.message : 'unknown'}`);
      }
    }

    // MVP Deep Research: if Instant Answer gave us < maxSources, enrich with
    // DDG HTML search (no new deps — axios + regex) + fetch top pages for
    // real evidence excerpts. Fail-soft: page fetch never throws.
    if (sources.length < maxSources) {
      try {
        const htmlSources = await this.htmlSearch(safeTopic, maxSources * 2);
        for (const h of htmlSources) {
          if (sources.length >= maxSources * 2) break;
          if (!h.url || seenUrls.has(h.url)) continue;
          seenUrls.add(h.url);
          sources.push(h);
        }
      } catch (e) {
        this.logger.warn(`DDG HTML fallback failed: ${e instanceof Error ? e.message : 'unknown'}`);
      }
    }

    // Fetch real page text for the top candidates that only have stub
    // snippets (< 120 chars). Cap at 3 fetches, 8s each, so the endpoint
    // stays fast. Failures keep the stub snippet.
    const needBody = sources.filter((s) => s.snippet.length < 120).slice(0, 3);
    await Promise.allSettled(
      needBody.map(async (s) => {
        const body = await this.fetchPageSnippet(s.url);
        if (body && body.length > 120) s.snippet = body;
      }),
    );

    const ranked = sources
      .sort((a, b) => qualityScore(b.quality) - qualityScore(a.quality))
      .slice(0, Math.min(maxSources, 8))
      .map((source, index) => ({ ...source, id: `S${index + 1}` }));

    if (ranked.length > 0) {
      await this.redis.set(cacheKey, ranked, REDIS_TTL.SEARCH_RESULT);
    }
    return ranked;
  }

  /** Serper.dev Google search — primary source. Returns [] when key missing. */
  private async serperSearch(topic: string, limit: number): Promise<EssayResearchSource[]> {
    const apiKey = this.config.get<string>('SERPER_API_KEY') || process.env.SERPER_API_KEY;
    if (!apiKey) return [];
    const res = await axios.post(
      'https://google.serper.dev/search',
      { q: topic, num: Math.min(Math.max(limit, 5), 10) },
      {
        headers: { 'X-API-KEY': apiKey, 'Content-Type': 'application/json' },
        // Serper can take ~20s from slow networks (verified on dev); the
        // essay modal shows a loading state, and DDG fills in on timeout.
        timeout: 25000,
      },
    );
    const organic: Array<{ title?: string; link?: string; snippet?: string }> =
      res.data?.organic || [];
    const out: EssayResearchSource[] = [];
    for (const r of organic) {
      if (!r.link || !r.title) continue;
      try {
        const domain = new URL(r.link).hostname.toLowerCase().replace(/^www\./, '');
        const snippet = cleanText(r.snippet || r.title, 500);
        const title = cleanText(r.title, 220);
        if (!title || !snippet) continue;
        out.push({ id: '', title, url: r.link, domain, snippet, quality: sourceQuality(domain) });
      } catch { /* skip bad url */ }
      if (out.length >= limit) break;
    }
    return out;
  }

  /** DDG HTML search — returns title/url/snippet without new deps. */
  private async htmlSearch(topic: string, limit: number): Promise<EssayResearchSource[]> {
    const out: EssayResearchSource[] = [];
    const res = await axios.get('https://html.duckduckgo.com/html/', {
      params: { q: topic },
      headers: { 'User-Agent': 'Mozilla/5.0 (Semestra essay research)' },
      timeout: 12000,
    });
    const html: string = res.data || '';
    // result__a links + result__snippet divs (DDG html endpoint, stable-ish)
    const linkRe = /<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
    const snipRe = /<a[^>]+class="result__snippet"[^>]*>([\s\S]*?)<\/a>/gi;
    const links: { url: string; title: string }[] = [];
    let m: RegExpExecArray | null;
    while ((m = linkRe.exec(html)) && links.length < limit) {
      let rawUrl = m[1];
      // DDG wraps in //duckduckgo.com/l/?uddg=<encoded>
      const uddg = rawUrl.match(/[?&]uddg=([^&]+)/);
      try {
        if (uddg) rawUrl = decodeURIComponent(uddg[1]);
      } catch { /* keep raw */ }
      if (rawUrl.startsWith('//')) rawUrl = 'https:' + rawUrl;
      if (!/^https?:\/\//i.test(rawUrl)) continue;
      if (/duckduckgo\.com/.test(rawUrl)) continue;
      links.push({ url: rawUrl, title: cleanText(m[2], 220) });
    }
    const snippets: string[] = [];
    while ((m = snipRe.exec(html)) && snippets.length < limit) {
      snippets.push(cleanText(m[1], 500));
    }
    links.forEach((l, i) => {
      try {
        const domain = new URL(l.url).hostname.toLowerCase().replace(/^www\./, '');
        out.push({
          id: '',
          title: l.title || domain,
          url: l.url,
          domain,
          snippet: snippets[i] || `Relevant source for: ${topic.slice(0, 120)}`,
          quality: sourceQuality(domain),
        });
      } catch { /* skip bad url */ }
    });
    return out.slice(0, limit);
  }

  /** Fetch a page and return first ~500 chars of visible text. Never throws. */
  private async fetchPageSnippet(url: string): Promise<string> {
    try {
      const res = await axios.get(url, {
        headers: { 'User-Agent': 'Mozilla/5.0 (Semestra essay research)' },
        timeout: 10000,
        maxContentLength: 2_000_000,
        maxBodyLength: 2_000_000,
      });
      const html: string = typeof res.data === 'string' ? res.data : '';
      if (!html) return '';
      // strip scripts/styles, tags, entities → plain text
      const text = html
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<[^>]*>/g, ' ')
        .replace(/&nbsp;/g, ' ')
        .replace(/&amp;/g, '&')
        .replace(/\s+/g, ' ')
        .trim();
      return cleanText(text, 500);
    } catch {
      return '';
    }
  }
}
