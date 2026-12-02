import { config } from '../../config/env.js';

/**
 * GNews articles contain no video_url fields, but their titles/descriptions
 * carry strong topical signals. We extract short keyword phrases from them and
 * merge them with the LLM's brollQueries to improve stock footage matching.
 */
interface GNewsArticle {
  title?: string;
  description?: string;
}

interface GNewsResponse {
  totalArticles?: number;
  articles?: GNewsArticle[];
}

const MEMORY_CACHE_DURATION_MS = 60 * 60 * 1000; // 1 hour cache per query
const MAX_QUERY_LEN = 60;

interface CacheEntry {
  timestamp: number;
  phrases: string[];
}

const phraseCache = new Map<string, CacheEntry>();

export class GNewsService {
  private apiKey: string;

  constructor() {
    this.apiKey = (process.env.GNEWS_API_KEY || '').trim().replace(/^["']|["']$/g, '');
  }

  public isConfigured(): boolean {
    return Boolean(this.apiKey);
  }

  /**
   * Searches GNews and extracts up to maxPhrases short keyword phrases from
   * article titles/descriptions. Phrases are cached for 1 hour to stay within
   * free-tier limits (50 requests/day).
   */
  public async enrichQueries(options: {
    query?: string;
    headlines?: string[];
    language?: string;
    country?: string;
    maxPhrases?: number;
  }): Promise<string[]> {
    if (!this.isConfigured()) return [];

    const maxPhrases = Math.max(1, Math.min(8, options.maxPhrases ?? 4));
    const rawSeed = options.query || options.headlines?.[0] || '';
    const cleanSeed = rawSeed.replace(/[^\w\s]/g, ' ').replace(/\s+/g, ' ').trim();
    if (cleanSeed.length < 3) return [];

    const cacheKey = `gnews_${cleanSeed.toLowerCase().slice(0, 80)}`;
    const cached = phraseCache.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < MEMORY_CACHE_DURATION_MS) {
      console.log(`[GNews] ⚡ Using cached enrichment for: "${cleanSeed}"`);
      return cached.phrases.slice(0, maxPhrases);
    }

    try {
      const lang = options.language || 'en';
      const country = options.country || 'us';
      const params = new URLSearchParams({
        token: this.apiKey,
        q: cleanSeed.slice(0, MAX_QUERY_LEN),
        lang,
        country,
        max: '3',
      });

      console.log(`[GNews] 🔍 Enriching query: "${cleanSeed}"`);
      const response = await fetch(`https://gnews.io/api/v4/search?${params.toString()}`, {
        signal: AbortSignal.timeout(5000),
      });

      if (!response.ok) {
        console.warn(`[GNews] ⚠️ HTTP ${response.status}`);
        return [];
      }

      const data = (await response.json()) as GNewsResponse;
      const articles = Array.isArray(data?.articles) ? data.articles : [];
      if (articles.length === 0) return [];

      const allText = articles
        .map((a) => [a.title, a.description].filter(Boolean).join(' '))
        .join(' ');

      const phrases = this.extractPhrases(allText, maxPhrases);

      if (phrases.length > 0) {
        phraseCache.set(cacheKey, { timestamp: Date.now(), phrases });
      }

      return phrases;
    } catch (err: any) {
      console.warn(`[GNews] ⚠️ Enrichment error (${cleanSeed}): ${err?.message || err}`);
      return [];
    }
  }

  private extractPhrases(text: string, limit: number): string[] {
    // Remove common stop words
    const stops = new Set([
      'the','and','for','with','from','this','that','was','are','been','has',
      'have','had','will','would','could','should','may','might','shall',
      'but','or','not','its','your','their','our','which','there','when',
      'where','who','what','how','all','each','every','both','few','more',
      'most','other','some','such','than','too','very','just','also','now',
    ]);
    const tokens = text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 3 && !stops.has(t));

    const unique = [...new Set(tokens)].slice(0, limit * 3);
    const phrases: string[] = [];
    for (const tok of unique) {
      // Try two-word combos first
      const combo = `${tok} news`;
      if (!phrases.includes(combo)) phrases.push(combo);
      if (phrases.length >= limit) break;
    }
    // Fallback: single meaningful words truncated/padded
    for (const tok of unique) {
      if (phrases.length >= limit) break;
      phrases.push(tok);
    }
    return phrases.slice(0, limit);
  }
}
