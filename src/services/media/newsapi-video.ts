import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { config } from '../../config/env.js';

interface NewsApiVideoItem {
  url?: string;
  duration?: number;
  title?: string;
}

interface NewsApiResponse {
  status?: string;
  results?: Array<{
    title?: string;
    video_url?: string;
    media_url?: string;
    multimedia?: Array<{ url?: string; type?: string }>;
  }>;
}

const MAX_VIDEO_BYTES = 15 * 1024 * 1024;
const PREFERRED_VIDEO_BYTES = 5 * 1024 * 1024;
const MEMORY_CACHE_DURATION_MS = 24 * 60 * 60 * 1000; // 24 hours caching per query to preserve 10 req/day free limit

interface CacheEntry {
  timestamp: number;
  files: string[];
}

const videoCache = new Map<string, CacheEntry>();

/**
 * Fetches real news video clips from NewsAPI (newsdata.io) with 24-hour in-memory caching
 * to stay safely within free tier limits, falling back gracefully to Pixabay if none found.
 */
export class NewsApiService {
  private apiKey: string;

  constructor() {
    // Uses NEWSDATA_API_KEY from env or falls back to public test key provided
    this.apiKey = (process.env.NEWSDATA_API_KEY || 'pub_6436da32c7bf4c4897a918de56200d8e').trim().replace(/^["']|["']$/g, '');
  }

  public isConfigured(): boolean {
    return Boolean(this.apiKey);
  }

  /**
   * Searches NewsAPI for news video clips matching keywords, with 24h caching.
   */
  public async fetchNewsVideos(options: {
    queries?: string[];
    query?: string;
    headline?: string;
    outputDir: string;
    maxClips?: number;
  }): Promise<string[]> {
    if (!this.isConfigured()) return [];

    const maxClips = Math.max(1, Math.min(4, options.maxClips ?? 2));
    const rawQuery = options.query || options.queries?.[0] || options.headline || 'news';
    const cleanQuery = rawQuery.replace(/[^\w\s-]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 50);

    if (cleanQuery.length < 3) return [];

    const cacheKey = cleanQuery.toLowerCase();
    const cached = videoCache.get(cacheKey);
    if (cached && (Date.now() - cached.timestamp < MEMORY_CACHE_DURATION_MS)) {
      // Verify cached files still exist on disk
      const existingFiles = cached.files.filter((f) => fs.existsSync(f));
      if (existingFiles.length > 0) {
        console.log(`[NewsAPI] ⚡ Using cached news videos for query: "${cleanQuery}" (${existingFiles.length} clips)`);
        return existingFiles.slice(0, maxClips);
      }
    }

    try {
      const params = new URLSearchParams({
        apikey: this.apiKey,
        q: cleanQuery,
        language: 'en,bn',
      });

      console.log(`[NewsAPI] 🔍 Fetching editorial video clips for: "${cleanQuery}"`);
      const response = await fetch(`https://newsdata.io/api/2/news?${params.toString()}`, {
        signal: AbortSignal.timeout(6000),
      });

      if (!response.ok) {
        console.warn(`[NewsAPI] ⚠️ HTTP ${response.status} for query "${cleanQuery}"`);
        return [];
      }

      const data = (await response.json()) as NewsApiResponse;
      const results = Array.isArray(data?.results) ? data.results : [];

      const candidateVideoUrls: string[] = [];
      for (const item of results) {
        const vUrl = item.video_url || item.media_url;
        if (vUrl && typeof vUrl === 'string' && vUrl.startsWith('http')) {
          candidateVideoUrls.push(vUrl);
        }
        if (Array.isArray(item.multimedia)) {
          for (const m of item.multimedia) {
            if (m?.url && (m.type === 'video' || m.url.endsWith('.mp4'))) {
              candidateVideoUrls.push(m.url);
            }
          }
        }
      }

      const uniqueUrls = Array.from(new Set(candidateVideoUrls)).slice(0, maxClips);
      if (uniqueUrls.length === 0) {
        return [];
      }

      const downloadedFiles: string[] = [];
      for (const url of uniqueUrls) {
        const filePath = await this.downloadVideo(url, options.outputDir);
        if (filePath) {
          downloadedFiles.push(filePath);
        }
      }

      if (downloadedFiles.length > 0) {
        videoCache.set(cacheKey, {
          timestamp: Date.now(),
          files: downloadedFiles,
        });
      }

      return downloadedFiles;
    } catch (err: any) {
      console.warn(`[NewsAPI] ⚠️ Video fetch error (${cleanQuery}): ${err?.message || err}`);
      return [];
    }
  }

  private async downloadVideo(videoUrl: string, outputDir: string): Promise<string | null> {
    try {
      const response = await fetch(videoUrl, {
        signal: AbortSignal.timeout(7000),
      });
      if (!response.ok) return null;

      const contentLength = Number(response.headers.get('content-length') || 0);
      if (contentLength > MAX_VIDEO_BYTES) {
        return null;
      }

      const buffer = Buffer.from(await response.arrayBuffer());
      if (buffer.length < 1024 || buffer.length > MAX_VIDEO_BYTES) {
        return null;
      }

      if (!fs.existsSync(outputDir)) {
        fs.mkdirSync(outputDir, { recursive: true });
      }

      const filePath = path.join(
        outputDir,
        `newsapi_${crypto.randomBytes(6).toString('hex')}.mp4`
      );
      fs.writeFileSync(filePath, buffer);
      console.log(`[NewsAPI] 🎞️ Downloaded real news video clip (${buffer.length} bytes)`);
      return filePath;
    } catch (err: any) {
      return null;
    }
  }
}
