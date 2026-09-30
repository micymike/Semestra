import { Injectable, Logger, HttpException, HttpStatus } from '@nestjs/common';
import { createHash } from 'crypto';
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

  constructor(private readonly redis: RedisService) {}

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

    const ranked = sources
      .sort((a, b) => qualityScore(b.quality) - qualityScore(a.quality))
      .slice(0, Math.min(maxSources, 8))
      .map((source, index) => ({ ...source, id: `S${index + 1}` }));

    if (ranked.length > 0) {
      await this.redis.set(cacheKey, ranked, REDIS_TTL.SEARCH_RESULT);
    }
    return ranked;
  }
}
