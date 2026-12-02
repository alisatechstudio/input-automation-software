import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import os from 'os';
import { spawn, spawnSync } from 'child_process';
import { fileURLToPath } from 'url';
import { createCanvas, GlobalFonts, loadImage } from '@napi-rs/canvas';
import { config } from '../../config/env.js';
import { resolveCategoryTheme, isEnglishText } from '../../config/constants.js';
import { createRequire } from 'node:module';
import { ScriptRewriterService, StoryMetric, StorySubject } from '../llm/script-rewriter.js';
import { PixabayVideoService } from '../media/pixabay.js';
import { NewsApiService } from '../media/newsapi-video.js';
import { GNewsService } from '../media/gnews.js';
import { UnifiedTtsService } from '../tts/index.js';
import { cleanHeadlineForDisplay, formatScriptForTts } from '../tts/cleaner.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const nodeRequire = createRequire(import.meta.url);

let ffmpegPath: string = '';
try {
  const ffmpegInstaller = nodeRequire('@ffmpeg-installer/ffmpeg');
  ffmpegPath = ffmpegInstaller?.path || 'ffmpeg';
} catch (e) {
  ffmpegPath = 'ffmpeg';
}

let ffprobePath: string = '';
try {
  const ffprobeInstaller = nodeRequire('@ffprobe-installer/ffprobe');
  ffprobePath = ffprobeInstaller?.path || 'ffprobe';
} catch (e) {
  ffprobePath = 'ffprobe';
}

export type ReelTheme =
  | 'auto-category'
  | 'canva-studio-rotate'
  | 'canva-studio-a'
  | 'canva-studio-b'
  | 'canva-studio-c'
  | 'cat-bangladesh'
  | 'cat-politics'
  | 'cat-economy'
  | 'cat-international'
  | 'cat-sports'
  | 'cat-technology'
  | 'cat-entertainment'
  | 'cat-opinion'
  | 'cat-religion'
  | 'cat-education'
  | 'cat-job'
  | 'cat-lifestyle'
  | 'cat-todays-match'
  | 'rolling'
  | 'studio-red'
  | 'breaking-bold'
  | 'dark-cinema'
  | 'viral-gradient'
  | 'vertical-916'
  | 'remotion-studio';

export interface CategoryReelStyle {
  id: string;
  banglaName: string;
  gradientStops: [string, string, string, string];
  ambientOrbColor: string;
  ambientOrb2Color: string;
  badgeBg: string;
  badgeText: string;
  badgeDot: string;
  cardBorder: string;
  cardGlow: string;
  headlineColor: string;
  shimmerColor: string;
  audioFilter: string;
}

export const CATEGORY_STYLES: Record<string, CategoryReelStyle> = {
  'cat-bangladesh': {
    id: 'cat-bangladesh',
    banglaName: 'বাংলাদেশ',
    gradientStops: ['#064e3b', '#065f46', '#831843', '#1e293b'],
    ambientOrbColor: 'rgba(16, 185, 129, 0.22)',
    ambientOrb2Color: 'rgba(225, 29, 72, 0.18)',
    badgeBg: '#059669',
    badgeText: '#ffffff',
    badgeDot: '#dc2626',
    cardBorder: 'rgba(16, 185, 129, 0.45)',
    cardGlow: 'rgba(16, 185, 129, 0.25)',
    headlineColor: '#064e3b',
    shimmerColor: '#a7f3d0',
    audioFilter: 'bass=g=5:f=120,treble=g=3:f=3500',
  },
  'cat-politics': {
    id: 'cat-politics',
    banglaName: 'রাজনীতি',
    gradientStops: ['#450a0a', '#7f1d1d', '#991b1b', '#1c1917'],
    ambientOrbColor: 'rgba(239, 68, 68, 0.25)',
    ambientOrb2Color: 'rgba(245, 158, 11, 0.18)',
    badgeBg: '#b91c1c',
    badgeText: '#ffffff',
    badgeDot: '#f59e0b',
    cardBorder: 'rgba(220, 38, 38, 0.5)',
    cardGlow: 'rgba(220, 38, 38, 0.3)',
    headlineColor: '#450a0a',
    shimmerColor: '#fecaca',
    audioFilter: 'bass=g=7:f=100,treble=g=-1,equalizer=f=250:g=4:w=1',
  },
  'cat-economy': {
    id: 'cat-economy',
    banglaName: 'অর্থনীতি',
    gradientStops: ['#0f172a', '#1e3a8a', '#065f46', '#042f2e'],
    ambientOrbColor: 'rgba(14, 165, 233, 0.22)',
    ambientOrb2Color: 'rgba(16, 185, 129, 0.20)',
    badgeBg: '#0284c7',
    badgeText: '#ffffff',
    badgeDot: '#10b981',
    cardBorder: 'rgba(2, 132, 199, 0.45)',
    cardGlow: 'rgba(2, 132, 199, 0.25)',
    headlineColor: '#0c4a6e',
    shimmerColor: '#bae6fd',
    audioFilter: 'atempo=1.03,equalizer=f=1200:width_type=h:width=250:g=5,treble=g=5:f=4000,bass=g=2',
  },
  'cat-international': {
    id: 'cat-international',
    banglaName: 'আন্তর্জাতিক',
    gradientStops: ['#312e81', '#831843', '#9f1239', '#431407'],
    ambientOrbColor: 'rgba(251, 146, 60, 0.22)',
    ambientOrb2Color: 'rgba(168, 85, 247, 0.20)',
    badgeBg: '#facc15',
    badgeText: '#1e1b4b',
    badgeDot: '#dc2626',
    cardBorder: 'rgba(236, 72, 153, 0.45)',
    cardGlow: 'rgba(236, 72, 153, 0.25)',
    headlineColor: '#4c0519',
    shimmerColor: '#fde047',
    audioFilter: 'aecho=0.8:0.88:350:0.28,bass=g=4:f=120,treble=g=3:f=3000',
  },
  'cat-sports': {
    id: 'cat-sports',
    banglaName: 'খেলাধুলা',
    gradientStops: ['#030712', '#1d4ed8', '#c2410c', '#7c2d12'],
    ambientOrbColor: 'rgba(249, 115, 22, 0.28)',
    ambientOrb2Color: 'rgba(59, 130, 246, 0.22)',
    badgeBg: '#ea580c',
    badgeText: '#ffffff',
    badgeDot: '#facc15',
    cardBorder: 'rgba(234, 88, 12, 0.5)',
    cardGlow: 'rgba(234, 88, 12, 0.3)',
    headlineColor: '#1e3a8a',
    shimmerColor: '#fed7aa',
    audioFilter: 'asetrate=44100*1.12,aresample=48000,bass=g=6:f=90,treble=g=4:f=4500',
  },
  'cat-technology': {
    id: 'cat-technology',
    banglaName: 'তথ্যপ্রযুক্তি',
    gradientStops: ['#030712', '#0e7490', '#1e1b4b', '#020617'],
    ambientOrbColor: 'rgba(6, 182, 212, 0.25)',
    ambientOrb2Color: 'rgba(99, 102, 241, 0.20)',
    badgeBg: '#06b6d4',
    badgeText: '#082f49',
    badgeDot: '#38bdf8',
    cardBorder: 'rgba(6, 182, 212, 0.5)',
    cardGlow: 'rgba(6, 182, 212, 0.3)',
    headlineColor: '#083344',
    shimmerColor: '#a5f3fc',
    audioFilter: 'asetrate=44100*1.05,aresample=48000,flanger=delay=3.5:speed=0.8:depth=2,treble=g=6:f=5000',
  },
  'cat-entertainment': {
    id: 'cat-entertainment',
    banglaName: 'বিনোদন',
    gradientStops: ['#4a044e', '#86198f', '#be185d', '#180424'],
    ambientOrbColor: 'rgba(236, 72, 153, 0.28)',
    ambientOrb2Color: 'rgba(217, 70, 239, 0.22)',
    badgeBg: '#db2777',
    badgeText: '#ffffff',
    badgeDot: '#fde047',
    cardBorder: 'rgba(219, 39, 119, 0.5)',
    cardGlow: 'rgba(219, 39, 119, 0.3)',
    headlineColor: '#500724',
    shimmerColor: '#fbcfe8',
    audioFilter: 'asetrate=44100*1.08,aresample=48000,flanger=delay=2.5:speed=0.6,treble=g=5:f=4500,bass=g=3',
  },
  'cat-opinion': {
    id: 'cat-opinion',
    banglaName: 'মতামত',
    gradientStops: ['#1e293b', '#334155', '#475569', '#0f172a'],
    ambientOrbColor: 'rgba(217, 119, 6, 0.20)',
    ambientOrb2Color: 'rgba(148, 163, 184, 0.18)',
    badgeBg: '#d97706',
    badgeText: '#ffffff',
    badgeDot: '#f59e0b',
    cardBorder: 'rgba(217, 119, 6, 0.45)',
    cardGlow: 'rgba(217, 119, 6, 0.25)',
    headlineColor: '#0f172a',
    shimmerColor: '#fde68a',
    audioFilter: 'atempo=0.92,lowpass=f=3800,bass=g=4:f=140',
  },
  'cat-religion': {
    id: 'cat-religion',
    banglaName: 'ধর্ম',
    gradientStops: ['#064e3b', '#047857', '#14532d', '#022c22'],
    ambientOrbColor: 'rgba(234, 179, 8, 0.22)',
    ambientOrb2Color: 'rgba(16, 185, 129, 0.20)',
    badgeBg: '#ca8a04',
    badgeText: '#14532d',
    badgeDot: '#15803d',
    cardBorder: 'rgba(202, 138, 4, 0.5)',
    cardGlow: 'rgba(202, 138, 4, 0.3)',
    headlineColor: '#064e3b',
    shimmerColor: '#fef08a',
    audioFilter: 'lowpass=f=3200,aecho=0.7:0.7:550:0.25,volume=1.1',
  },
  'cat-education': {
    id: 'cat-education',
    banglaName: 'শিক্ষা',
    gradientStops: ['#1e3a8a', '#2563eb', '#1d4ed8', '#0f172a'],
    ambientOrbColor: 'rgba(56, 189, 248, 0.25)',
    ambientOrb2Color: 'rgba(96, 165, 250, 0.20)',
    badgeBg: '#2563eb',
    badgeText: '#ffffff',
    badgeDot: '#38bdf8',
    cardBorder: 'rgba(37, 99, 235, 0.5)',
    cardGlow: 'rgba(37, 99, 235, 0.3)',
    headlineColor: '#1e3a8a',
    shimmerColor: '#bfdbfe',
    audioFilter: 'equalizer=f=2200:g=4:w=1,treble=g=4:f=3800,atempo=1.02',
  },
  'cat-job': {
    id: 'cat-job',
    banglaName: 'চাকরি',
    gradientStops: ['#134e4a', '#0f766e', '#042f2e', '#0f172a'],
    ambientOrbColor: 'rgba(52, 211, 153, 0.22)',
    ambientOrb2Color: 'rgba(45, 212, 191, 0.20)',
    badgeBg: '#059669',
    badgeText: '#ffffff',
    badgeDot: '#34d399',
    cardBorder: 'rgba(5, 150, 105, 0.5)',
    cardGlow: 'rgba(5, 150, 105, 0.3)',
    headlineColor: '#134e4a',
    shimmerColor: '#a7f3d0',
    audioFilter: 'atempo=1.04,bass=g=4:f=130,treble=g=3:f=3200',
  },
  'cat-lifestyle': {
    id: 'cat-lifestyle',
    banglaName: 'জীবনযাপন',
    gradientStops: ['#881337', '#9f1239', '#fb7185', '#4c0519'],
    ambientOrbColor: 'rgba(251, 113, 133, 0.25)',
    ambientOrb2Color: 'rgba(251, 146, 60, 0.20)',
    badgeBg: '#f97316',
    badgeText: '#ffffff',
    badgeDot: '#fb7185',
    cardBorder: 'rgba(249, 115, 22, 0.5)',
    cardGlow: 'rgba(249, 115, 22, 0.3)',
    headlineColor: '#4c0519',
    shimmerColor: '#fed7aa',
    audioFilter: 'treble=g=4:f=3500,equalizer=f=800:g=3:w=1,bass=g=2:f=150',
  },
  'cat-todays-match': {
    id: 'cat-todays-match',
    banglaName: 'আজকের খেলা',
    gradientStops: ['#7f1d1d', '#b91c1c', '#d97706', '#450a0a'],
    ambientOrbColor: 'rgba(239, 68, 68, 0.32)',
    ambientOrb2Color: 'rgba(245, 158, 11, 0.28)',
    badgeBg: '#dc2626',
    badgeText: '#ffffff',
    badgeDot: '#facc15',
    cardBorder: 'rgba(220, 38, 38, 0.65)',
    cardGlow: 'rgba(220, 38, 38, 0.45)',
    headlineColor: '#450a0a',
    shimmerColor: '#fef08a',
    audioFilter: 'asetrate=44100*1.18,aresample=48000,bass=g=7:f=85,treble=g=5:f=4500',
  },
};

export interface ReelRenderInput {
  headline: string;
  category?: string;
  imageUrl?: string;
  website?: string;
  durationSeconds?: number;
  fps?: number;
  width?: number;
  height?: number;
  aspectRatio?: '1:1' | '9:16';
  theme?: ReelTheme | string;
  isEnglish?: boolean;
  pageName?: string;
  pageId?: string;
  description?: string;
  voiceoverBuffer?: Buffer;
}

/**
 * Analytical Remotion-standard spring() calculation.
 * Implements deterministic second-order differential damped harmonic oscillator.
 */
export function remotionSpring(options: {
  frame: number;
  fps: number;
  config?: { damping?: number; stiffness?: number; mass?: number; overshootClamping?: boolean };
}): number {
  const { frame, fps, config = {} } = options;
  if (frame <= 0) return 0;

  const damping = config.damping ?? 12;
  const stiffness = config.stiffness ?? 100;
  const mass = config.mass ?? 1;
  const overshootClamping = config.overshootClamping ?? false;

  const t = frame / fps;
  const dampingRatio = damping / (2 * Math.sqrt(stiffness * mass));
  const angularFrequency = Math.sqrt(stiffness / mass);

  let val = 1;
  if (dampingRatio < 1) {
    // Underdamped harmonic oscillator (spring bounce)
    const dampedFrequency = angularFrequency * Math.sqrt(1 - dampingRatio * dampingRatio);
    const envelope = Math.exp(-dampingRatio * angularFrequency * t);
    val = 1 - envelope * (Math.cos(dampedFrequency * t) + ((dampingRatio * angularFrequency) / dampedFrequency) * Math.sin(dampedFrequency * t));
  } else {
    // Critically / overdamped
    const envelope = Math.exp(-angularFrequency * t);
    val = 1 - envelope * (1 + angularFrequency * t);
  }

  if (overshootClamping && val > 1) return 1;
  return Math.max(0, val);
}

type GraphicCardMode = 'metrics_chart' | 'subject_spotlight' | 'editorial_quote';

interface CutSlotPlan {
  kind: 'broll' | 'photo' | 'graphic';
  brollIdx: number;
  graphicMode?: GraphicCardMode;
}

interface ReelPacingContext {
  durationSeconds: number;
  cutSeconds: number;
  numCuts: number;
  keyPoints: string[];
  metrics: StoryMetric[];
  subjects: StorySubject[];
  brollCount: number;
  cutPlan: CutSlotPlan[];
}

export class ReelVideoRenderer {
  private fontsRegistered: boolean = false;
  private ttsService: UnifiedTtsService;
  private pixabayService: PixabayVideoService;
  private newsApiService: NewsApiService;
  private gnewsService: GNewsService;
  private scriptRewriter: ScriptRewriterService;
  private static cachedAnchorImages: any[] | null = null;
  private static rotationCounter: number = 0;

  public static resolveRotationTheme(theme: ReelTheme | string): ReelTheme | string {
    if (theme === 'canva-studio-rotate' || theme === 'rolling') {
      const rotationPool: Array<'canva-studio-a' | 'canva-studio-b' | 'canva-studio-c'> = [
        'canva-studio-a',
        'canva-studio-b',
        'canva-studio-c',
      ];
      const selected = rotationPool[ReelVideoRenderer.rotationCounter % rotationPool.length];
      ReelVideoRenderer.rotationCounter++;
      console.log(`[ReelVideoRenderer] 🔄 Rotation selected: ${selected} (run #${ReelVideoRenderer.rotationCounter})`);
      return selected;
    }
    return theme;
  }

  public static async getAnchorImages(): Promise<any[]> {
    return [];
  }

  constructor() {
    this.registerFonts();
    this.ttsService = new UnifiedTtsService();
    this.pixabayService = new PixabayVideoService();
    this.newsApiService = new NewsApiService();
    this.gnewsService = new GNewsService();
    this.scriptRewriter = new ScriptRewriterService();
  }

  private getDefaultDimensions(isVertical: boolean): { defaultWidth: number; defaultHeight: number } {
    const requestedResolution = (
      process.env.REEL_RESOLUTION ||
      (process.env.LOW_RES === 'true' ? '540p' : config.REEL_RESOLUTION) ||
      (process.env.VERCEL ? '540p' : '1080p')
    )
      .trim()
      .toLowerCase();

    if (process.env.LOW_RES === 'true' || requestedResolution === '540p') {
      return {
        defaultWidth: isVertical ? 540 : 1080,
        defaultHeight: isVertical ? 960 : 1080,
      };
    }
    if (requestedResolution === '720p') {
      return {
        defaultWidth: isVertical ? 720 : 1080,
        defaultHeight: isVertical ? 1280 : 1080,
      };
    }
    return {
      defaultWidth: 1080,
      defaultHeight: isVertical ? 1920 : 1080,
    };
  }

  private async loadImageWithTimeout(imageUrl: string, timeoutMs: number = 5000): Promise<any> {
    const res = await fetch(imageUrl, {
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const buf = Buffer.from(await res.arrayBuffer());
    return loadImage(buf);
  }

  private punchVideoStageWindow(
    ctx: any,
    x: number,
    y: number,
    w: number,
    h: number,
    radius: number = 0
  ): void {
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = '#000000';
    ctx.beginPath();
    if (radius > 0) {
      ctx.roundRect(x, y, w, h, radius);
    } else {
      ctx.rect(x, y, w, h);
    }
    ctx.fill();
    ctx.restore();
  }

  private getActiveCutState(
    progress: number,
    f: number,
    articleImg: any,
    hasVideoBg: boolean,
    pacing?: ReelPacingContext
  ): {
    cutIdx: number;
    numCuts: number;
    localProgress: number;
    showArticlePhoto: boolean;
    showGraphicCard: boolean;
    graphicVariant: number;
    graphicMode: GraphicCardMode;
  } {
    const duration = pacing?.durationSeconds || 16;
    const cutSeconds = pacing?.cutSeconds || 4;
    const numCuts = pacing?.numCuts || Math.max(1, Math.round(duration / cutSeconds));
    const elapsedSec = Math.min(duration - 0.001, Math.max(0, f / 24));
    const cutIdx = Math.min(numCuts - 1, Math.floor(elapsedSec / cutSeconds));
    const localProgress = Math.min(1, Math.max(0, (elapsedSec - cutIdx * cutSeconds) / Math.max(0.5, cutSeconds)));

    const slot = pacing?.cutPlan?.[cutIdx];
    const showArticlePhoto = slot
      ? slot.kind === 'photo'
      : Boolean(articleImg) && (!hasVideoBg ? cutIdx % 2 === 0 : numCuts >= 2 && cutIdx === 1);
    const showGraphicCard = slot
      ? slot.kind === 'graphic'
      : !showArticlePhoto && !hasVideoBg;
    const graphicMode: GraphicCardMode =
      slot?.graphicMode ||
      ((pacing?.metrics?.length || 0) > 0
        ? 'metrics_chart'
        : (pacing?.subjects?.length || 0) > 0
        ? 'subject_spotlight'
        : 'editorial_quote');

    return {
      cutIdx,
      numCuts,
      localProgress,
      showArticlePhoto,
      showGraphicCard,
      graphicVariant: cutIdx,
      graphicMode,
    };
  }

  private renderStageVisualCut(
    ctx: any,
    x: number,
    y: number,
    w: number,
    h: number,
    radius: number,
    progress: number,
    f: number,
    articleImg: any,
    hasVideoBg: boolean,
    isEnglish: boolean,
    brandText: string,
    displayCategory: string,
    strapBg: string,
    strapAccent: string,
    pacing?: ReelPacingContext
  ): void {
    const cut = this.getActiveCutState(progress, f, articleImg, hasVideoBg, pacing);

    if (hasVideoBg && !cut.showArticlePhoto && !cut.showGraphicCard) {
      if (radius > 0) {
        this.punchVideoStageWindow(ctx, x, y, w, h, radius);
      } else {
        this.punchVideoStageWindow(ctx, x, y, w, h, 0);
      }
    }

    ctx.save();
    if (radius > 0) {
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, radius);
      ctx.clip();
    }

    if (cut.showArticlePhoto && articleImg) {
      // Transform the press photo inside a branded studio editorial frame rather than bare raw crop
      const backdropGrad = ctx.createLinearGradient(x, y, x + w, y + h);
      backdropGrad.addColorStop(0, '#090d16');
      backdropGrad.addColorStop(1, '#1e1b4b');
      ctx.fillStyle = backdropGrad;
      ctx.fillRect(x, y, w, h);

      const framePadX = Math.round(w * 0.065);
      const framePadTop = Math.max(150, Math.round(h * 0.14));
      const framePadBot = Math.max(140, Math.round(h * 0.14));
      const fw = Math.max(120, w - framePadX * 2);
      const fh = Math.max(120, h - framePadTop - framePadBot);
      const fx = x + framePadX;
      const fy = y + framePadTop;

      const easedCut = 1 - Math.pow(1 - cut.localProgress, 2.0);
      const zoom = 1.03 + easedCut * 0.11;
      const panX = (cut.localProgress - 0.5) * 26;
      const panY = Math.sin(cut.localProgress * Math.PI) * 18;

      ctx.save();
      ctx.beginPath();
      ctx.roundRect(fx, fy, fw, fh, 22);
      ctx.clip();
      this.drawZoomedImage(ctx, articleImg, fx, fy, fw, fh, zoom, panY, panX);
      ctx.restore();

      ctx.strokeStyle = strapAccent || '#f59e0b';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(fx, fy, fw, fh, 22);
      ctx.stroke();

      // Context caption strip beneath framed photo
      const caption = (pacing?.keyPoints && pacing.keyPoints[0]) || `${brandText} • ${displayCategory}`;
      const cleanCap = caption.length > 58 ? `${caption.slice(0, 55)}...` : caption;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
      ctx.beginPath();
      ctx.roundRect(fx, fy + fh + 16, fw, 52, 14);
      ctx.fill();
      ctx.fillStyle = '#f8fafc';
      ctx.font = isEnglish ? 'bold 21px sans-serif' : 'bold 23px "Hind Siliguri", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(cleanCap, fx + fw / 2, fy + fh + 42);
    } else if (cut.showGraphicCard) {
      this.drawEditorialGraphicCard(
        ctx,
        x,
        y,
        w,
        h,
        cut.localProgress,
        cut.graphicMode,
        cut.graphicVariant,
        isEnglish,
        brandText,
        displayCategory,
        strapBg,
        strapAccent,
        pacing?.keyPoints || [],
        pacing?.metrics || [],
        pacing?.subjects || []
      );
    }
    ctx.restore();
  }

  private drawEditorialGraphicCard(
    ctx: any,
    x: number,
    y: number,
    w: number,
    h: number,
    localProgress: number,
    graphicMode: GraphicCardMode,
    variant: number,
    isEnglish: boolean,
    brandText: string,
    displayCategory: string,
    strapBg: string,
    strapAccent: string,
    keyPoints: string[],
    metrics: StoryMetric[],
    subjects: StorySubject[]
  ): void {
    const palettes = [
      ['#090d16', '#131d35', '#0b1120'],
      ['#0f172a', '#1e1b4b', '#090d16'],
      ['#042f2e', '#0f172a', '#020617'],
    ];
    const [c0, c1, c2] = palettes[variant % palettes.length];
    const grad = ctx.createLinearGradient(x, y, x + w, y + h);
    grad.addColorStop(0, c0);
    grad.addColorStop(0.55, c1);
    grad.addColorStop(1, c2);
    ctx.fillStyle = grad;
    ctx.fillRect(x, y, w, h);

    // Subtle geometric accent lines
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 4; i++) {
      const lx = x + w * (0.2 + i * 0.2);
      ctx.beginPath();
      ctx.moveTo(lx, y);
      ctx.lineTo(lx - 120, y + h);
      ctx.stroke();
    }

    const ease = 1 - Math.pow(1 - Math.min(1, localProgress * 2.5), 3);
    const slideUp = (1 - ease) * 22;

    if (graphicMode === 'metrics_chart' && metrics.length > 0) {
      this.drawMetricsComparisonGraphic(ctx, x, y, w, h, ease, slideUp, isEnglish, displayCategory, strapBg, strapAccent, metrics);
      return;
    }

    if (graphicMode === 'subject_spotlight' && subjects.length > 0) {
      this.drawSubjectSpotlightGraphic(ctx, x, y, w, h, ease, slideUp, isEnglish, displayCategory, strapBg, strapAccent, subjects);
      return;
    }

    this.drawEditorialPullQuoteGraphic(
      ctx,
      x,
      y,
      w,
      h,
      slideUp,
      isEnglish,
      brandText,
      displayCategory,
      strapBg,
      strapAccent,
      keyPoints
    );
  }

  private drawMetricsComparisonGraphic(
    ctx: any,
    x: number,
    y: number,
    w: number,
    h: number,
    ease: number,
    slideUp: number,
    isEnglish: boolean,
    displayCategory: string,
    strapBg: string,
    strapAccent: string,
    metrics: StoryMetric[]
  ): void {
    const headerTag = isEnglish ? `${displayCategory} • BY THE NUMBERS` : `${displayCategory} • গুরুত্বপূর্ণ পরিসংখ্যান`;
    ctx.font = isEnglish ? 'bold 24px sans-serif' : 'bold 26px "Hind Siliguri", sans-serif';
    const tagW = Math.min(w - 100, ctx.measureText(headerTag).width + 44);
    const tagY = y + h * 0.22 + slideUp;
    ctx.fillStyle = strapBg || '#dc2626';
    ctx.beginPath();
    ctx.roundRect(x + (w - tagW) / 2, tagY, tagW, 46, 23);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(headerTag, x + w / 2, tagY + 23);

    const shown = metrics.slice(0, 2);
    if (shown.length === 2) {
      const m1 = shown[0];
      const m2 = shown[1];
      const n1 = Math.max(0.01, m1.numericValue || 1);
      const n2 = Math.max(0.01, m2.numericValue || 1);
      const maxN = Math.max(n1, n2);
      const ratio1 = Math.max(0.14, n1 / maxN);
      const ratio2 = Math.max(0.14, n2 / maxN);

      const cardW = Math.floor((w - 140) / 2);
      const cardH = Math.min(340, Math.round(h * 0.36));
      const cardY = y + h * 0.36 + slideUp;
      const gap = 36;
      const leftX = x + (w - (cardW * 2 + gap)) / 2;
      const rightX = leftX + cardW + gap;

      [
        { m: m1, cx: leftX, ratio: ratio1, color: '#38bdf8' },
        { m: m2, cx: rightX, ratio: ratio2, color: strapAccent || '#f59e0b' },
      ].forEach(({ m, cx, ratio, color }) => {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
        ctx.beginPath();
        ctx.roundRect(cx, cardY, cardW, cardH, 22);
        ctx.fill();
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.5;
        ctx.stroke();

        ctx.fillStyle = '#cbd5e1';
        ctx.font = isEnglish ? 'bold 22px sans-serif' : 'bold 24px "Hind Siliguri", sans-serif';
        ctx.fillText(m.label.toUpperCase(), cx + cardW / 2, cardY + 56);

        ctx.fillStyle = color;
        const valFont = m.value.length > 12 ? 36 : 46;
        ctx.font = isEnglish ? `bold ${valFont}px sans-serif` : `bold ${valFont}px "Hind Siliguri", sans-serif`;
        ctx.fillText(m.value, cx + cardW / 2, cardY + cardH * 0.5);

        // Animated comparison bar
        const barW = cardW - 56;
        const barX = cx + 28;
        const barY = cardY + cardH - 54;
        ctx.fillStyle = 'rgba(255,255,255,0.12)';
        ctx.beginPath();
        ctx.roundRect(barX, barY, barW, 14, 7);
        ctx.fill();
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.roundRect(barX, barY, Math.max(18, barW * ratio * ease), 14, 7);
        ctx.fill();
      });

      // Comparison badge if significant difference
      const mult = Math.round(Math.max(n1, n2) / Math.min(n1, n2));
      if (mult >= 2 && mult <= 10000) {
        const badgeText = isEnglish ? `${mult}x DIFFERENCE` : `${mult} গুণ পার্থক্য`;
        const bw = ctx.measureText(badgeText).width + 52;
        const by = cardY + cardH + 28;
        ctx.fillStyle = 'rgba(16, 185, 129, 0.22)';
        ctx.beginPath();
        ctx.roundRect(x + (w - bw) / 2, by, bw, 44, 22);
        ctx.fill();
        ctx.strokeStyle = '#10b981';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = '#a7f3d0';
        ctx.font = isEnglish ? 'bold 21px sans-serif' : 'bold 23px "Hind Siliguri", sans-serif';
        ctx.fillText(badgeText, x + w / 2, by + 22);
      }
      return;
    }

    // Single hero stat spotlight
    const hero = shown[0];
    const boxW = w - 160;
    const boxH = 260;
    const boxX = x + 80;
    const boxY = y + h * 0.38 + slideUp;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.beginPath();
    ctx.roundRect(boxX, boxY, boxW, boxH, 26);
    ctx.fill();
    ctx.strokeStyle = strapAccent || '#f59e0b';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = strapAccent || '#f59e0b';
    ctx.font = isEnglish ? 'bold 64px sans-serif' : 'bold 64px "Hind Siliguri", sans-serif';
    ctx.fillText(hero.value, x + w / 2, boxY + boxH * 0.42);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = isEnglish ? 'bold 26px sans-serif' : 'bold 28px "Hind Siliguri", sans-serif';
    ctx.fillText(hero.label, x + w / 2, boxY + boxH * 0.74);
  }

  private drawSubjectSpotlightGraphic(
    ctx: any,
    x: number,
    y: number,
    w: number,
    h: number,
    _ease: number,
    slideUp: number,
    isEnglish: boolean,
    displayCategory: string,
    strapBg: string,
    strapAccent: string,
    subjects: StorySubject[]
  ): void {
    const headerTag = isEnglish ? `${displayCategory} • KEY PEOPLE & ROLES` : `${displayCategory} • মূল ব্যক্তিত্ব ও ভূমিকা`;
    ctx.font = isEnglish ? 'bold 24px sans-serif' : 'bold 26px "Hind Siliguri", sans-serif';
    const tagW = Math.min(w - 100, ctx.measureText(headerTag).width + 44);
    const tagY = y + h * 0.22 + slideUp;
    ctx.fillStyle = strapBg || '#2563eb';
    ctx.beginPath();
    ctx.roundRect(x + (w - tagW) / 2, tagY, tagW, 46, 23);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(headerTag, x + w / 2, tagY + 23);

    const shown = subjects.slice(0, 3);
    const cardW = w - 150;
    const rowH = 98;
    const startY = y + h * 0.37 + slideUp;
    shown.forEach((subj, idx) => {
      const cy = startY + idx * (rowH + 22);
      const cx = x + 75;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.09)';
      ctx.beginPath();
      ctx.roundRect(cx, cy, cardW, rowH, 18);
      ctx.fill();
      ctx.strokeStyle = idx === 0 ? strapAccent || '#f59e0b' : 'rgba(255, 255, 255, 0.2)';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Monogram circle
      const orbX = cx + 52;
      const orbY = cy + rowH / 2;
      ctx.fillStyle = strapBg || '#2563eb';
      ctx.beginPath();
      ctx.arc(orbX, orbY, 30, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = isEnglish ? 'bold 26px sans-serif' : 'bold 28px "Hind Siliguri", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(subj.name.slice(0, 1).toUpperCase(), orbX, orbY);

      ctx.textAlign = 'left';
      ctx.fillStyle = '#ffffff';
      ctx.font = isEnglish ? 'bold 28px sans-serif' : 'bold 30px "Hind Siliguri", sans-serif';
      ctx.fillText(subj.name.slice(0, 34), cx + 102, cy + 34);

      ctx.fillStyle = strapAccent || '#fbbf24';
      ctx.font = isEnglish ? '600 22px sans-serif' : 'bold 23px "Hind Siliguri", sans-serif';
      ctx.fillText(subj.role.slice(0, 36), cx + 102, cy + 68);
      ctx.textAlign = 'center';
    });
  }

  private drawEditorialPullQuoteGraphic(
    ctx: any,
    x: number,
    y: number,
    w: number,
    h: number,
    slideUp: number,
    isEnglish: boolean,
    brandText: string,
    displayCategory: string,
    strapBg: string,
    strapAccent: string,
    keyPoints: string[]
  ): void {
    const headerTag = isEnglish ? `${displayCategory} • EDITORIAL TAKEAWAY` : `${displayCategory} • সম্পাদকীয় সারসংক্ষেপ`;
    ctx.font = isEnglish ? 'bold 24px sans-serif' : 'bold 26px "Hind Siliguri", sans-serif';
    const tagW = Math.min(w - 100, ctx.measureText(headerTag).width + 44);
    const tagY = y + h * 0.23 + slideUp;
    ctx.fillStyle = strapBg || '#2563eb';
    ctx.beginPath();
    ctx.roundRect(x + (w - tagW) / 2, tagY, tagW, 46, 23);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(headerTag, x + w / 2, tagY + 23);

    const quoteText = keyPoints[0] || `${brandText} • ${displayCategory}`;
    const qX = x + 95;
    const qY = y + h * 0.4 + slideUp;
    const qW = w - 190;

    // Vertical accent quote spine
    ctx.fillStyle = strapAccent || '#f59e0b';
    ctx.beginPath();
    ctx.roundRect(qX - 24, qY, 8, 220, 4);
    ctx.fill();

    ctx.fillStyle = '#f8fafc';
    const qFont = isEnglish ? 38 : 38;
    ctx.font = isEnglish ? `bold ${qFont}px sans-serif` : `bold ${qFont}px "Hind Siliguri", sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    const qLines = this.wrapText(ctx, `“${quoteText}”`, qW).slice(0, 4);
    qLines.forEach((ln, idx) => {
      ctx.fillText(ln, qX, qY + idx * 54);
    });
  }

  private drawEditorialCutOverlay(
    ctx: any,
    stageX: number,
    stageW: number,
    _beatTopY: number,
    calloutBottomY: number,
    strapBg: string,
    _strapAccent: string,
    progress: number,
    f: number,
    isEnglish: boolean,
    articleImg: any,
    hasVideoBg: boolean,
    pacing?: ReelPacingContext
  ): void {
    const cut = this.getActiveCutState(progress, f, articleImg, hasVideoBg, pacing);
    const keyPoints = pacing?.keyPoints || [];
    if (cut.showGraphicCard || keyPoints.length === 0 || cut.cutIdx < 1) {
      return;
    }

    const activePoint = keyPoints[(cut.cutIdx - 1) % keyPoints.length];
    const maxBoxW = Math.max(260, stageW - 260);
    ctx.save();
    ctx.font = isEnglish ? 'bold 21px sans-serif' : 'bold 23px "Hind Siliguri", sans-serif';
    const pointText = activePoint.length > 62 ? `${activePoint.slice(0, 59)}...` : activePoint;
    const boxW = Math.min(maxBoxW, ctx.measureText(pointText).width + 52);
    const boxX = stageX + 26;
    const boxY = calloutBottomY - 56;

    ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
    ctx.beginPath();
    ctx.roundRect(boxX, boxY, boxW, 50, 12);
    ctx.fill();

    ctx.fillStyle = strapBg || '#dc2626';
    ctx.beginPath();
    ctx.roundRect(boxX, boxY, 8, 50, [12, 0, 0, 12]);
    ctx.fill();

    ctx.fillStyle = '#f8fafc';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(pointText, boxX + 22, boxY + 25);
    ctx.restore();
  }

  private getVideoStageRect(
    theme: ReelTheme | string,
    width: number,
    height: number,
    refWidth: number,
    refHeight: number
  ): { x: number; y: number; w: number; h: number } {
    let refRect = { x: 50, y: 95, w: 980, h: 410 };
    if (theme === 'canva-studio-a') {
      refRect = { x: 0, y: 0, w: 1080, h: 1320 };
    } else if (theme === 'canva-studio-b') {
      refRect = { x: 40, y: 160, w: 1000, h: 1020 };
    } else if (theme === 'canva-studio-c') {
      refRect = { x: 40, y: 140, w: 1000, h: 1040 };
    } else if (refHeight >= 1280 || refHeight > refWidth || theme === 'vertical-916') {
      refRect = { x: 0, y: 0, w: 1080, h: 1100 };
    } else if (theme === 'studio-red') {
      refRect = { x: 45, y: 88, w: 990, h: 405 };
    } else if (theme === 'breaking-bold') {
      refRect = { x: 40, y: 115, w: 1000, h: 420 };
    } else if (theme === 'dark-cinema') {
      refRect = { x: 45, y: 95, w: 990, h: 440 };
    }

    const sx = width / refWidth;
    const sy = height / refHeight;
    const x = Math.max(0, Math.round(refRect.x * sx));
    const y = Math.max(0, Math.round(refRect.y * sy));
    const evenW = Math.max(2, Math.min(width - x, (Math.round(refRect.w * sx) + 1) & ~1));
    const evenH = Math.max(2, Math.min(height - y, (Math.round(refRect.h * sy) + 1) & ~1));
    return { x, y, w: evenW, h: evenH };
  }

  private registerFonts(): void {
    if (this.fontsRegistered) return;

    const candidatePaths = [
      path.join(config.ASSETS_DIR, 'fonts'),
      path.join(process.cwd(), 'assets', 'fonts'),
      path.join(process.cwd(), 'public', 'assets', 'fonts'),
    ];

    const fontsDir = candidatePaths.find((p) => fs.existsSync(p));

    if (fontsDir) {
      const boldPath = path.join(fontsDir, 'HindSiliguri-Bold.ttf');
      const regularPath = path.join(fontsDir, 'HindSiliguri-Regular.ttf');
      const notoPath = path.join(fontsDir, 'NotoSansBengali-Regular.ttf');

      if (fs.existsSync(boldPath)) {
        GlobalFonts.registerFromPath(boldPath, 'Hind Siliguri');
      }
      if (fs.existsSync(regularPath)) {
        GlobalFonts.registerFromPath(regularPath, 'Hind Siliguri Regular');
      }
      if (fs.existsSync(notoPath)) {
        GlobalFonts.registerFromPath(notoPath, 'Noto Sans Bengali');
      }
      this.fontsRegistered = true;
    }
  }

  /**
   * Helper to wrap Bengali text within a max width
   */
  private wrapText(ctx: any, text: string, maxWidth: number): string[] {
    const words = text.split(/\s+/);
    const lines: string[] = [];
    let currentLine = '';

    for (const word of words) {
      const testLine = currentLine ? currentLine + ' ' + word : word;
      if (ctx.measureText(testLine).width > maxWidth && currentLine) {
        lines.push(currentLine);
        currentLine = word;
      } else {
        currentLine = testLine;
      }
    }
    if (currentLine) lines.push(currentLine);
    return lines;
  }

  /**
   * Helper to draw an article image with cinematic Ken Burns dynamic motion
   */
  private drawZoomedImage(
    ctx: any,
    img: any,
    x: number,
    y: number,
    w: number,
    h: number,
    zoom: number = 1.0,
    panY: number = 0,
    panX: number = 0
  ) {
    if (!img) return;
    const imgRatio = img.width / img.height;
    const frameRatio = w / h;
    let drawW: number;
    let drawH: number;

    if (imgRatio > frameRatio) {
      drawH = h * zoom;
      drawW = drawH * imgRatio;
    } else {
      drawW = w * zoom;
      drawH = drawW / imgRatio;
    }

    const drawX = x - (drawW - w) / 2 + panX;
    const drawY = y - (drawH - h) / 2 + panY;

    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, drawX, drawY, drawW, drawH);
    ctx.restore();
  }

  /**
   * Generates a single static preview JPEG buffer for a specific theme
   */
  public async renderStaticPreview(input: ReelRenderInput): Promise<Buffer> {
    this.registerFonts();

    const rawTheme = input.theme || 'auto-category';
    const headline = (input.headline || '২০২৬-২৭ শিক্ষাবর্ষের মেডিক্যাল ভর্তি পরীক্ষা স্থগিত, চূড়ান্ত হয়নি নতুন সময়সূচি').trim();
    const isEnglish = Boolean(
      input.isEnglish ||
      (input.website && input.website.includes('trendingnews')) ||
      (input.pageName && input.pageName.includes('Trending')) ||
      (input.pageId === '1526917347161119') ||
      (typeof rawTheme === 'string' && rawTheme.includes('trendingnews')) ||
      isEnglishText(headline)
    );

    let category = (input.category || '').trim();
    if (isEnglish) {
      if (!category || category === 'সাধারণ' || !isEnglishText(category)) {
        category = 'BREAKING NEWS';
      } else {
        category = category.toUpperCase();
      }
    } else {
      if (!category) {
        category = 'আন্তর্জাতিক';
      }
    }

    const defaultSite = isEnglish ? 'trendingnews.world' : 'bdnews.site';
    const website = (input.website || defaultSite).replace(/^https?:\/\//, '').replace(/\/.*$/, '');

    let theme = rawTheme;
    if (!theme || theme === 'canva-studio-rotate' || theme === 'rolling' || theme === 'auto-category') {
      theme = ReelVideoRenderer.resolveRotationTheme('canva-studio-rotate');
    }

    // All Reels are 9:16 vertical format by default (required by Meta Reels, YouTube Shorts, and TikTok).
    const isExplicitlySquare = input.aspectRatio === '1:1' || Boolean(input.height && input.width && input.height === input.width && input.theme !== 'vertical-916');
    const isVertical = !isExplicitlySquare;

    // Full HD 1080x1920 by default (set REEL_RESOLUTION=540p for featherweight mode).
    const { defaultWidth, defaultHeight } = this.getDefaultDimensions(isVertical);

    let width = input.width || defaultWidth;
    let height = input.height || defaultHeight;

    const refWidth = 1080;
    const refHeight = isVertical ? 1920 : 1080;
    const scaleX = width / refWidth;
    const scaleY = height / refHeight;

    let articleImg: any = null;
    if (input.imageUrl) {
      try {
        articleImg = await this.loadImageWithTimeout(input.imageUrl, 5000);
      } catch (e) {}
    }

    const logoImg = await this.loadLogoImage(isEnglish);
    const canvas = createCanvas(width, height);
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'medium';

    ctx.save();
    if (scaleX !== 1 || scaleY !== 1) {
      ctx.scale(scaleX, scaleY);
    }
    this.renderFrameByTheme(theme, ctx, refWidth, refHeight, 0.4, 60, articleImg, logoImg, headline, category, website, isEnglish);
    ctx.restore();
    return canvas.toBuffer('image/jpeg', 96);
  }

  /**
   * Generates a television studio-grade MP4 news reel video buffer with dynamic motion and broadcast theme audio
   */
  public async renderReel(input: ReelRenderInput): Promise<Buffer> {
    this.registerFonts();

    const rawTheme = input.theme || 'auto-category';
    const headline = cleanHeadlineForDisplay(input.headline);
    const isEnglish = Boolean(
      input.isEnglish ||
      (input.website && input.website.includes('trendingnews')) ||
      (input.pageName && input.pageName.includes('Trending')) ||
      (input.pageId === '1526917347161119') ||
      (typeof rawTheme === 'string' && rawTheme.includes('trendingnews')) ||
      isEnglishText(headline)
    );

    let category = (input.category || '').trim();
    if (isEnglish) {
      if (!category || category === 'সাধারণ' || !isEnglishText(category)) {
        category = 'BREAKING NEWS';
      } else {
        category = category.toUpperCase();
      }
    } else {
      if (!category) {
        category = 'বিশেষ খবর';
      }
    }

    const defaultSite = isEnglish ? 'trendingnews.world' : 'bdnews.site';
    const website = (input.website || defaultSite).replace(/^https?:\/\//, '').replace(/\/.*$/, '');

    let theme = rawTheme;
    if (!theme || theme === 'canva-studio-rotate' || theme === 'rolling' || theme === 'auto-category') {
      theme = ReelVideoRenderer.resolveRotationTheme('canva-studio-rotate');
    }

    // All Reels are 9:16 vertical format by default (required by Meta Reels, YouTube Shorts, and TikTok).
    const isExplicitlySquare = input.aspectRatio === '1:1' || Boolean(input.height && input.width && input.height === input.width && input.theme !== 'vertical-916');
    const isVertical = !isExplicitlySquare;

    // Full HD 1080x1920 by default (set REEL_RESOLUTION=540p for featherweight mode).
    const { defaultWidth, defaultHeight } = this.getDefaultDimensions(isVertical);

    let width = input.width || defaultWidth;
    let height = input.height || defaultHeight;

    const refWidth = 1080;
    const refHeight = isVertical ? 1920 : 1080;
    const scaleX = width / refWidth;
    const scaleY = height / refHeight;
    const needsScale = scaleX !== 1 || scaleY !== 1;

    // Fallback reel duration (minimum 3s per Meta Reels API)
    let durationSeconds = input.durationSeconds ? Math.max(3, input.durationSeconds) : 5;
    // Meta Reels strictly requires frame rate between 24 and 60 fps (Sub-24 fps triggers Error 1363129)
    const fps = 24;
    let totalFrames = Math.max(1, Math.round(durationSeconds * fps));

    // Temporary output directory in /tmp or data directory
    const tempOutputDir = process.env.VERCEL ? '/tmp' : path.join(config.DATA_DIR, 'temp');
    if (!fs.existsSync(tempOutputDir)) {
      try {
        fs.mkdirSync(tempOutputDir, { recursive: true });
      } catch (e) {}
    }
    const tempFile = path.join(tempOutputDir, `reel_${Date.now()}_${crypto.randomBytes(4).toString('hex')}.mp4`);

    // 1. Rewrite script into editorial commentary + extract topic-matched B-roll searches and key points
    let voiceoverBuffer = input.voiceoverBuffer || null;
    const textToSpeak = (input.description && input.description.trim()) ? input.description : headline;
    const rewriteResult = await this.scriptRewriter.rewriteForReel({
      headline,
      description: input.description,
      category,
      isEnglish,
    });

    const rawSpeechScript = rewriteResult.spokenScript || this.ttsService.cleanDescription(textToSpeak, headline);
    const ttsScript = formatScriptForTts(rawSpeechScript, isEnglish);

    // 2. Enrich B-roll search queries with GNews keyword extraction (no video on GNews)
    const enrichedPhrases = await this.gnewsService.enrichQueries({
      query: rewriteResult.brollQuery,
      headlines: [headline],
      language: isEnglish ? 'en' : 'bn',
      country: 'us',
      maxPhrases: 4,
    });
    if (enrichedPhrases.length > 0) {
      console.log(`[ReelVideoRenderer] 🏷️ GNews enriched ${enrichedPhrases.length} phrases for B-roll search`);
    }
    const brollQueries = [...new Set([...(rewriteResult.brollQueries || []), ...enrichedPhrases])].slice(0, 6);
    const enrichedOptions = {
      queries: brollQueries,
      query: rewriteResult.brollQuery,
      headline,
      outputDir: tempOutputDir,
      maxClips: 4,
    };

    // 3. Fetch channel logo, multiple topic B-roll clips (3-5s pacing), story image, and TTS in parallel
    const newsVideos = this.newsApiService.fetchNewsVideos(enrichedOptions);
    const pixabayVideos = this.pixabayService.fetchBackgroundVideos({
      ...enrichedOptions,
      category,
      seedText: `${headline} ${website}`,
    });
    const [logoImg, fetchedArticleImg, synthesizedAudio] = await Promise.all([
      this.loadLogoImage(isEnglish),
      input.imageUrl
        ? this.loadImageWithTimeout(input.imageUrl, 5000).catch((e: any) => {
            console.warn('[ReelVideoRenderer] Could not load article image for reel:', e.message);
            return null;
          })
        : Promise.resolve(null),
      !voiceoverBuffer && ttsScript
        ? (async () => {
            try {
              console.log(`[ReelVideoRenderer] 🎙️ Synthesizing news voiceover: "${ttsScript.substring(0, 55)}..."`);
              const audio = await this.ttsService.synthesize(ttsScript, { isEnglish });
              if (audio) {
                console.log(`[ReelVideoRenderer] ✓ News voiceover generated successfully (${audio.length} bytes)`);
              }
              return audio;
            } catch (ttsErr: any) {
              console.warn('[ReelVideoRenderer] TTS voiceover note:', ttsErr.message);
              return null;
            }
          })()
        : Promise.resolve(null),
    ]);
    // Merge NewsAPI videos first, then fill remaining slots from Pixabay (max 4 total)
    const [newsFiles, pixabayFiles] = await Promise.all([newsVideos, pixabayVideos]);
    const allFiles = [...new Set([...newsFiles, ...pixabayFiles])];
    const tempBgVideoFiles = allFiles.slice(0, 4);
    if (newsFiles.length > 0) {
      console.log(`[ReelVideoRenderer] 📰 NewsAPI provided ${newsFiles.length} real news video clips`);
    }
    if (pixabayFiles.length > 0) {
      console.log(`[ReelVideoRenderer] 🎬 Pixabay provided ${pixabayFiles.length} stock video clips`);
    }

    if (!voiceoverBuffer && synthesizedAudio) {
      voiceoverBuffer = synthesizedAudio;
    }

    const articleImg: any = fetchedArticleImg;

    let tempVoiceFile: string | null = null;
    if (voiceoverBuffer && voiceoverBuffer.length > 500) {
      const isWav = voiceoverBuffer.toString('ascii', 0, 4) === 'RIFF';
      const voiceExt = isWav ? '.wav' : '.mp3';
      tempVoiceFile = path.join(tempOutputDir, `voice_${Date.now()}_${crypto.randomBytes(4).toString('hex')}${voiceExt}`);
      try {
        fs.writeFileSync(tempVoiceFile, voiceoverBuffer);
      } catch (e: any) {
        console.warn('[ReelVideoRenderer] Could not write temporary voice file:', e.message);
        tempVoiceFile = null;
      }

      // Calculate exact audio readout duration so reel strictly complies with the complete RSS description
      let voiceDurationSecs = 0;
      if (tempVoiceFile && ffprobePath) {
        try {
          const probe = spawnSync(
            ffprobePath,
            ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', tempVoiceFile],
            { timeout: 3000 }
          );
          const probed = parseFloat(probe.stdout?.toString().trim());
          if (!isNaN(probed) && probed > 0) {
            voiceDurationSecs = probed;
          }
        } catch (err: any) {
          console.warn('[ReelVideoRenderer] ffprobe duration check:', err.message);
        }
      }

      // Exact WAV header duration fallback before bitrate estimation
      if (voiceDurationSecs <= 0 && isWav) {
        voiceDurationSecs = this.getWavDurationSeconds(voiceoverBuffer);
      }

      // Bitrate estimation fallback if ffprobe and header parsing both fail
      if (voiceDurationSecs <= 0) {
        voiceDurationSecs = isWav ? voiceoverBuffer.length / 48000 : voiceoverBuffer.length / 16000;
      }

      if (voiceDurationSecs > 0) {
        // Add +0.65s tail padding after voiceover ends so AAC encoding never clips final words
        const matchedSeconds = Math.max(3, voiceDurationSecs + 0.65);
        totalFrames = Math.max(1, Math.ceil(matchedSeconds * fps));
        durationSeconds = totalFrames / fps;
        console.log(
          `[ReelVideoRenderer] ⏱️ Voiceover readout: ${voiceDurationSecs.toFixed(3)}s -> Reel duration matched (+0.65s tail): ${durationSeconds.toFixed(3)}s (${totalFrames} frames @ ${fps}fps)`
        );
      }
    }

    const numCuts = Math.max(1, Math.min(8, Math.ceil(durationSeconds / 4.5)));
    const cutSeconds = durationSeconds / numCuts;
    const cutPlan: CutSlotPlan[] = [];
    const availableGraphicModes: GraphicCardMode[] = [
      ...(rewriteResult.metrics.length > 0 ? (['metrics_chart'] as GraphicCardMode[]) : []),
      ...(rewriteResult.subjects.length > 0 ? (['subject_spotlight'] as GraphicCardMode[]) : []),
      'editorial_quote',
    ];
    let graphicModeIdx = 0;
    let nextBrollIdx = 0;
    let photoUsed = false;
    const hasPhotoAsset = Boolean(articleImg);

    const pickNextGraphicMode = (): GraphicCardMode => {
      const mode = availableGraphicModes[graphicModeIdx % availableGraphicModes.length];
      graphicModeIdx++;
      return mode;
    };

    // Build single non-repeating cut sequence across unique B-rolls, transformed story photo (max once), and distinct graphic modes
    for (let i = 0; i < numCuts; i++) {
      if (hasPhotoAsset && !photoUsed && (i === 1 || numCuts === 1)) {
        cutPlan.push({ kind: 'photo', brollIdx: -1 });
        photoUsed = true;
      } else if (i === 2 && numCuts >= 3) {
        cutPlan.push({ kind: 'graphic', brollIdx: -1, graphicMode: pickNextGraphicMode() });
      } else if (nextBrollIdx < tempBgVideoFiles.length) {
        cutPlan.push({ kind: 'broll', brollIdx: nextBrollIdx });
        nextBrollIdx++;
      } else if (hasPhotoAsset && !photoUsed) {
        cutPlan.push({ kind: 'photo', brollIdx: -1 });
        photoUsed = true;
      } else {
        cutPlan.push({ kind: 'graphic', brollIdx: -1, graphicMode: pickNextGraphicMode() });
      }
    }

    const brollInputsCount = cutPlan.filter((c) => c.kind === 'broll').length;
    const hasVideoBg = brollInputsCount > 0;
    const pacingContext: ReelPacingContext = {
      durationSeconds,
      cutSeconds,
      numCuts,
      keyPoints: rewriteResult.keyPoints,
      metrics: rewriteResult.metrics,
      subjects: rewriteResult.subjects,
      brollCount: tempBgVideoFiles.length,
      cutPlan,
    };

    // 4. Configure FFmpeg spawn arguments with non-repeating multi-shot cut sequencing
    const numThreads = Math.min(2, os.cpus()?.length || 1);
    const ffmpegPreset = 'ultrafast';
    const ffmpegCrf = '26';

    const ffmpegArgs: string[] = ['-y', '-threads', String(numThreads)];

    if (hasVideoBg) {
      const stage = this.getVideoStageRect(theme, width, height, refWidth, refHeight);
      const filterParts: string[] = [];
      const concatLabels: string[] = [];
      let ffInputIdx = 0;

      for (let i = 0; i < numCuts; i++) {
        const slot = cutPlan[i];
        const segDur = (cutSeconds + (i === numCuts - 1 ? 0.4 : 0)).toFixed(3);
        if (slot.kind === 'broll') {
          const clipPath = tempBgVideoFiles[slot.brollIdx];
          ffmpegArgs.push('-stream_loop', '-1', '-t', segDur, '-i', clipPath);
          filterParts.push(
            `[${ffInputIdx}:v]trim=duration=${segDur},setpts=PTS-STARTPTS,scale=${stage.w}:${stage.h}:force_original_aspect_ratio=increase,crop=${stage.w}:${stage.h},fps=${fps},setsar=1[s${i}]`
          );
          ffInputIdx++;
        } else {
          // Photo and custom graphic cuts are opaque on the Canvas overlay, so avoid decoding redundant video
          filterParts.push(
            `color=c=black:s=${stage.w}x${stage.h}:r=${fps}:d=${segDur},setsar=1[s${i}]`
          );
        }
        concatLabels.push(`[s${i}]`);
      }

      const overlayInputIdx = ffInputIdx;
      ffmpegArgs.push(
        '-f', 'rawvideo',
        '-pix_fmt', 'rgba',
        '-s', `${width}x${height}`,
        '-r', String(fps),
        '-i', '-' // Transparent RGBA canvas overlay stream
      );

      const audioInputIdx = ffInputIdx + 1;
      if (tempVoiceFile) {
        ffmpegArgs.push('-i', tempVoiceFile);
      } else {
        ffmpegArgs.push('-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=48000');
      }

      filterParts.push(
        `${concatLabels.join('')}concat=n=${numCuts}:v=1:a=0,pad=${width}:${height}:${stage.x}:${stage.y}:black[bg]`
      );
      filterParts.push(`[bg][${overlayInputIdx}:v]overlay=0:0:shortest=1,format=yuv420p[v]`);
      if (tempVoiceFile) {
        filterParts.push(`[${audioInputIdx}:a]apad[a]`);
      }

      ffmpegArgs.push(
        '-filter_complex', filterParts.join(';'),
        '-map', '[v]',
        '-map', tempVoiceFile ? '[a]' : `${audioInputIdx}:a`
      );
    } else {
      ffmpegArgs.push(
        '-f', 'rawvideo',
        '-pix_fmt', 'rgba',
        '-s', `${width}x${height}`,
        '-r', String(fps),
        '-i', '-' // Zero-copy raw RGBA stream from stdin (Input 0)
      );

      if (tempVoiceFile) {
        ffmpegArgs.push(
          '-i', tempVoiceFile, // Voiceover stream (Input 1)
          '-af', 'apad',       // Pad with silence so video plays out full duration without early audio cut-off
          '-map', '0:v',
          '-map', '1:a'
        );
      } else {
        // Silent stereo fallback if no voiceover text exists (Meta Reels strictly requires a stereo 48kHz audio track)
        ffmpegArgs.push(
          '-f', 'lavfi',
          '-i', 'anullsrc=channel_layout=stereo:sample_rate=48000',
          '-map', '0:v',
          '-map', '1:a'
        );
      }
    }

    ffmpegArgs.push(
      '-c:v', 'libx264',
      '-preset', ffmpegPreset,
      '-threads', String(numThreads),
      '-crf', ffmpegCrf,
      '-pix_fmt', 'yuv420p',
      '-g', String(fps * 2), // Closed GOP (2s keyframe interval as required by Meta)
      '-keyint_min', String(fps * 2),
      '-sc_threshold', '0'
    );
    ffmpegArgs.push('-tune', 'zerolatency');

    ffmpegArgs.push(
      '-c:a', 'aac',
      '-b:a', '128k', // 128kbps+ AAC as required by Meta
      '-ar', '48000', // 48kHz sample rate as required by Meta
      '-ac', '2',     // Stereo channels as required by Meta
      '-threads', String(numThreads),
      '-t', durationSeconds.toFixed(6),
      '-shortest'
    );

    ffmpegArgs.push('-movflags', '+faststart');
    ffmpegArgs.push(tempFile);

    const ffmpegProcess = spawn(ffmpegPath || 'ffmpeg', ffmpegArgs);

    let ffmpegErr = '';
    let spawnError: any = null;
    let isTerminated = false;

    ffmpegProcess.on('error', (err: any) => {
      spawnError = err;
      isTerminated = true;
    });

    if (ffmpegProcess.stderr) {
      ffmpegProcess.stderr.on('data', (d) => {
        ffmpegErr += d.toString();
      });
    }

    // CRITICAL: Prevent unhandled EPIPE exception if FFmpeg exits early
    if (ffmpegProcess.stdin) {
      ffmpegProcess.stdin.on('error', () => {
        isTerminated = true;
      });
    }

    const canvas = createCanvas(width, height);
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'medium';

    // 5. Render frames loop
    for (let f = 0; f < totalFrames; f++) {
      if (isTerminated || spawnError || !ffmpegProcess.stdin || !ffmpegProcess.stdin.writable) {
        break;
      }

      const progress = f / totalFrames; // 0.0 -> 1.0

      ctx.clearRect(0, 0, width, height);
      if (needsScale) {
        ctx.save();
        ctx.scale(scaleX, scaleY);
        this.renderFrameByTheme(theme, ctx, refWidth, refHeight, progress, f, articleImg, logoImg, headline, category, website, isEnglish, hasVideoBg, pacingContext);
        ctx.restore();
      } else {
        this.renderFrameByTheme(theme, ctx, width, height, progress, f, articleImg, logoImg, headline, category, website, isEnglish, hasVideoBg, pacingContext);
      }

      // Zero-copy raw RGBA buffer directly from canvas memory (0ms latency, zero compression overhead)
      const frameBuffer = canvas.data();
      try {
        if (!isTerminated && ffmpegProcess.stdin && ffmpegProcess.stdin.writable) {
          const ok = ffmpegProcess.stdin.write(frameBuffer);
          if (!ok && !isTerminated) {
            await new Promise<void>((res) => {
              const onDrain = () => {
                clearTimeout(drainTimer);
                res();
              };
              const drainTimer = setTimeout(() => {
                ffmpegProcess.stdin?.off('drain', onDrain);
                res();
              }, 50);
              ffmpegProcess.stdin.once('drain', onDrain);
            });
          }
        } else {
          break;
        }
      } catch {
        isTerminated = true;
        break;
      }
    }

    try {
      if (ffmpegProcess.stdin && ffmpegProcess.stdin.writable) {
        ffmpegProcess.stdin.end();
      }
    } catch {}

    // Adaptive watchdog timer so errors surface cleanly before serverless hard-timeout kills
    const watchdogCeilingMs = process.env.VERCEL ? 46000 : 55000;
    const watchdogMs = Math.min(watchdogCeilingMs, Math.max(20000, Math.ceil(durationSeconds * 2500)));
    const killWatchdog = setTimeout(() => {
      try {
        if (!ffmpegProcess.killed) {
          console.warn(`[ReelVideoRenderer] Watchdog: FFmpeg exceeded ${Math.round(watchdogMs / 1000)}s timeout, terminating process...`);
          ffmpegProcess.kill('SIGKILL');
        }
      } catch {}
    }, watchdogMs);

    try {
      // Wait for ffmpeg to complete
      await new Promise<void>((resolve, reject) => {
        if (spawnError) {
          return reject(spawnError);
        }
        ffmpegProcess.on('close', (code) => {
          clearTimeout(killWatchdog);
          if (code === 0) {
            resolve();
          } else {
            reject(new Error(`FFmpeg exited with code ${code}: ${ffmpegErr}`));
          }
        });
        ffmpegProcess.on('error', (err) => {
          clearTimeout(killWatchdog);
          reject(err);
        });
      });

      const videoBuffer = fs.readFileSync(tempFile);
      return videoBuffer;
    } finally {
      clearTimeout(killWatchdog);
      try {
        if (!ffmpegProcess.killed) {
          ffmpegProcess.kill('SIGKILL');
        }
      } catch {}
      try {
        if (fs.existsSync(tempFile)) {
          fs.unlinkSync(tempFile);
        }
      } catch {}
      try {
        if (tempVoiceFile && fs.existsSync(tempVoiceFile)) {
          fs.unlinkSync(tempVoiceFile);
        }
      } catch {}
      for (const bgFile of tempBgVideoFiles) {
        try {
          if (bgFile && fs.existsSync(bgFile)) {
            fs.unlinkSync(bgFile);
          }
        } catch {}
      }
    }
  }

  private getWavDurationSeconds(buffer: Buffer): number {
    try {
      if (buffer.length < 44 || buffer.toString('ascii', 0, 4) !== 'RIFF' || buffer.toString('ascii', 8, 12) !== 'WAVE') {
        return 0;
      }
      let offset = 12;
      let byteRate = 0;
      let dataSize = 0;
      while (offset + 8 <= buffer.length) {
        const chunkId = buffer.toString('ascii', offset, offset + 4);
        const chunkSize = buffer.readUInt32LE(offset + 4);
        const payloadOffset = offset + 8;
        if (chunkId === 'fmt ' && payloadOffset + 12 <= buffer.length) {
          byteRate = buffer.readUInt32LE(payloadOffset + 8);
        } else if (chunkId === 'data') {
          dataSize = chunkSize === 0xffffffff ? buffer.length - payloadOffset : Math.min(chunkSize, buffer.length - payloadOffset);
          break;
        }
        offset = payloadOffset + chunkSize + (chunkSize % 2);
      }
      return byteRate > 0 && dataSize > 0 ? dataSize / byteRate : 0;
    } catch {
      return 0;
    }
  }

  private async loadLogoImage(isEnglish: boolean = false): Promise<any> {
    const englishCandidates = [
      path.join(config.ASSETS_DIR, 'images', 'trendingnews-logo.png'),
      path.join(process.cwd(), 'assets', 'images', 'trendingnews-logo.png'),
      path.join(__dirname, '..', '..', '..', 'assets', 'images', 'trendingnews-logo.png'),
    ];
    const bdCandidates = [
      path.join(config.ASSETS_DIR, 'images', 'bdnews-logo.png'),
      path.join(config.ASSETS_DIR, 'images', 'favicon.png'),
      path.join(process.cwd(), 'assets', 'images', 'bdnews-logo.png'),
      path.join(process.cwd(), 'assets', 'images', 'favicon.png'),
      path.join(__dirname, '..', '..', '..', 'assets', 'images', 'bdnews-logo.png'),
    ];
    const logoCandidates = isEnglish ? englishCandidates : bdCandidates;
    const finalLogoPath = logoCandidates.find((p) => fs.existsSync(p));
    if (finalLogoPath) {
      try {
        return await loadImage(finalLogoPath);
      } catch (e) {}
    }
    return null;
  }

  /**
   * Router to render a single frame by theme
   */
  private renderFrameByTheme(
    theme: ReelTheme | string,
    ctx: any,
    width: number,
    height: number,
    progress: number,
    f: number,
    articleImg: any,
    logoImg: any,
    headline: string,
    category: string,
    website: string,
    isEnglish: boolean = false,
    hasVideoBg: boolean = false,
    pacing?: ReelPacingContext
  ): void {
    if (theme === 'canva-studio-a') {
      this.renderCanvaStudioAFrame(ctx, width, height, progress, f, articleImg, logoImg, headline, category, website, isEnglish, hasVideoBg, pacing);
      return;
    }
    if (theme === 'canva-studio-b') {
      this.renderCanvaStudioBFrame(ctx, width, height, progress, f, articleImg, logoImg, headline, category, website, isEnglish, hasVideoBg, pacing);
      return;
    }
    if (theme === 'canva-studio-c') {
      this.renderCanvaStudioCFrame(ctx, width, height, progress, f, articleImg, logoImg, headline, category, website, isEnglish, hasVideoBg, pacing);
      return;
    }

    if (height >= 1280 || height > width || theme === 'vertical-916') {
      this.renderVerticalFrameWithTheme(theme, ctx, width, height, progress, f, articleImg, logoImg, headline, category, website, isEnglish, hasVideoBg, pacing);
      return;
    }

    if (theme === 'auto-category' || (typeof theme === 'string' && theme.startsWith('cat-'))) {
      const resolvedKey = theme === 'auto-category' ? resolveCategoryTheme(category) : theme;
      const catStyle = CATEGORY_STYLES[resolvedKey] || CATEGORY_STYLES['cat-international'];
      this.renderCategoryReelFrame(catStyle, ctx, width, height, progress, f, articleImg, logoImg, headline, category, website, isEnglish, hasVideoBg);
      return;
    }

    switch (theme) {
      case 'breaking-bold':
        this.renderFrameBreakingBold(ctx, width, height, progress, f, articleImg, logoImg, headline, category, website, isEnglish, hasVideoBg);
        break;
      case 'dark-cinema':
        this.renderFrameDarkCinema(ctx, width, height, progress, f, articleImg, logoImg, headline, category, website, isEnglish, hasVideoBg);
        break;
      case 'studio-red':
        this.renderFrameStudioRed(ctx, width, height, progress, f, articleImg, logoImg, headline, category, website, isEnglish, hasVideoBg);
        break;
      case 'viral-gradient':
      default:
        this.renderCategoryReelFrame(CATEGORY_STYLES['cat-international'], ctx, width, height, progress, f, articleImg, logoImg, headline, category, website, isEnglish, hasVideoBg);
        break;
    }
  }

  /**
   * Renders broadcast-grade animated kinetic headline text with:
   * - Sequential word-by-word spring entrance (0-1.5s)
   * - Clean, uniform typography with high readability and zero color highlighting
   */
  private drawKineticHeadlineText(
    ctx: any,
    lines: string[],
    width: number,
    startY: number,
    lineHeight: number,
    fontSize: number,
    headlineColor: string,
    accentColor: string,
    f: number,
    align: 'center' | 'left' = 'center',
    leftOffset: number = 0,
    progress: number = 0
  ): void {
    ctx.save();
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';

    const lineWords = lines.map((l) => l.split(/\s+/).filter(Boolean));
    const totalWords = lineWords.reduce((sum, words) => sum + words.length, 0);
    const spaceWidth = ctx.measureText(' ').width;

    let globalWordIdx = 0;

    for (let lineIdx = 0; lineIdx < lineWords.length; lineIdx++) {
      const words = lineWords[lineIdx];
      const wordWidths = words.map((w) => ctx.measureText(w).width);
      const totalLineWidth = wordWidths.reduce((a, b) => a + b, 0) + Math.max(0, words.length - 1) * spaceWidth;
      let wordX = align === 'center' ? (width - totalLineWidth) / 2 : leftOffset;
      const lineY = startY + lineIdx * lineHeight;

      for (let wIdx = 0; wIdx < words.length; wIdx++) {
        const word = words[wIdx];
        const wordW = wordWidths[wIdx];
        const currentWordIdx = globalWordIdx;
        globalWordIdx++;

        // Calculate entrance timing for this word across first 36 frames (~1.5s at 24fps)
        const wordStartF = Math.round(currentWordIdx * (36 / Math.max(1, totalWords)));

        // If in entrance phase and word hasn't appeared yet, skip
        if (f < wordStartF) {
          wordX += wordW + spaceWidth;
          continue;
        }

        ctx.save();
        if (f >= wordStartF && f < wordStartF + 9) {
          // Kinetic Word Entrance: Remotion spring-driven slide & fade
          const springVal = remotionSpring({
            frame: f - wordStartF,
            fps: 24,
            config: { damping: 14, stiffness: 140, mass: 0.5 },
          });
          const offsetY = (1 - Math.min(1, springVal)) * 6;
          const alpha = Math.min(1, springVal * 1.3);

          ctx.globalAlpha = alpha;
          ctx.fillStyle = headlineColor || '#0f172a';
          ctx.fillText(word, wordX, lineY + offsetY);
        } else {
          // Clean, uniform headline typography with no color highlighting or karaoke highlight pills
          ctx.globalAlpha = 1.0;
          ctx.fillStyle = headlineColor || '#0f172a';
          ctx.fillText(word, wordX, lineY);
        }
        ctx.restore();

        wordX += wordW + spaceWidth;
      }
    }
    ctx.restore();
  }

  /**
   * Renders a television broadcast scrolling news marquee ticker with a fixed live badge and smooth edge gradients
   */
  private drawScrollingTicker(
    ctx: any,
    width: number,
    y: number,
    height: number,
    strapBg: string,
    strapAccent: string,
    categoryName: string,
    f: number,
    isEnglish: boolean
  ): void {
    ctx.save();

    // 1. Base Ticker Strap
    ctx.fillStyle = strapBg || '#b91c1c';
    ctx.fillRect(0, y, width, height);

    // 2. Top Accent Glow Bar
    ctx.fillStyle = strapAccent || '#facc15';
    ctx.fillRect(0, y, width, 4);

    // 3. Fixed Broadcast Badge on Left (Editorial)
    const badgeW = isEnglish ? 220 : 250;
    const badgeBg = '#090d16';
    ctx.fillStyle = badgeBg;
    ctx.fillRect(0, y, badgeW, height);

    // Static briefing dot inside badge (non-live, monetization-safe)
    const dotX = 35;
    const dotY = y + height / 2;

    // Solid inner amber dot
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.arc(dotX, dotY, 6, 0, Math.PI * 2);
    ctx.fill();

    // Badge Label
    ctx.fillStyle = '#ffffff';
    ctx.font = isEnglish ? 'bold 22px sans-serif' : 'bold 24px "Hind Siliguri", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(isEnglish ? 'BRIEFING' : 'প্রতিবেদন', 52, dotY);

    // Vertical Divider Line after Badge
    ctx.fillStyle = strapAccent || '#facc15';
    ctx.fillRect(badgeW, y, 3, height);

    // 4. Scrolling News Marquee (clipped to right of badge)
    ctx.save();
    ctx.beginPath();
    ctx.rect(badgeW + 10, y, width - badgeW - 10, height);
    ctx.clip();

    const cleanCat = (categoryName || '').replace('ব্রেকিং নিউজ', 'বিশেষ খবর').trim() || (isEnglish ? 'NEWS' : 'বিশেষ খবর');
    const tickerText = isEnglish
      ? `🔹 ${cleanCat.toUpperCase()} • DAILY EDITORIAL BRIEFING • CONTEXT & ANALYSIS • TRENDING NEWS WORLD • `
      : `🔹 ${cleanCat} ডেস্ক • সংবাদ বিশ্লেষণ ও মূল প্রতিবেদন • দেশ ও প্রবাসের তথ্য • BD NEWS 24/7 • `;

    ctx.font = isEnglish ? 'bold 24px sans-serif' : 'bold 26px "Hind Siliguri", sans-serif';
    const textWidth = ctx.measureText(tickerText).width;
    const speed = 4.2; // 4.2 pixels per frame
    const scrollX = (badgeW + 16) - ((f * speed) % textWidth);

    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';

    // Render repeating segments to fill entire width smoothly
    for (let xPos = scrollX; xPos < width + textWidth; xPos += textWidth) {
      ctx.fillText(tickerText, xPos, y + height / 2);
    }

    // Left and right edge soft fade gradients
    const leftFade = ctx.createLinearGradient(badgeW, y, badgeW + 35, y);
    leftFade.addColorStop(0, strapBg);
    leftFade.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = leftFade;
    ctx.fillRect(badgeW, y, 35, height);

    const rightFade = ctx.createLinearGradient(width - 40, y, width, y);
    rightFade.addColorStop(0, 'rgba(0,0,0,0)');
    rightFade.addColorStop(1, strapBg);
    ctx.fillStyle = rightFade;
    ctx.fillRect(width - 40, y, 40, height);

    ctx.restore();
    ctx.restore();
  }

  private drawCanvaStudioFooter(
    ctx: any,
    width: number,
    progress: number,
    strapBg: string,
    isEnglish: boolean
  ): void {
    ctx.save();
    const footerY = 1765;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
    ctx.beginPath();
    ctx.roundRect(40, footerY, width - 80, 8, 4);
    ctx.fill();

    ctx.fillStyle = strapBg;
    ctx.beginPath();
    ctx.roundRect(40, footerY, (width - 80) * progress, 8, 4);
    ctx.fill();

    ctx.fillStyle = isEnglish ? '#94a3b8' : '#f8fafc';
    ctx.font = isEnglish ? 'bold 20px sans-serif' : 'bold 25px "Hind Siliguri", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      isEnglish
        ? '📰 TRENDING NEWS WORLD • EDITORIAL BRIEFING'
        : '📰 BD NEWS 24/7 • সংবাদ বিশ্লেষণ ও প্রতিবেদন',
      width / 2,
      footerY + 45
    );
    ctx.restore();
  }

  /**
   * Full-Screen News Presenter (Style A):
   * Features full-bleed vertical news anchor video, sleek breaking news ticker strap,
   * floating studio headline card, and safe zone mobile footer.
   */
  private renderCanvaStudioAFrame(
    ctx: any,
    width: number,
    height: number,
    progress: number,
    f: number,
    articleImg: any,
    logoImg: any,
    headline: string,
    category: string,
    website: string,
    isEnglish: boolean = false,
    hasVideoBg: boolean = false,
    pacing?: ReelPacingContext
  ): void {
    const activeCategoryKey = resolveCategoryTheme(category);
    const catStyle = CATEGORY_STYLES[activeCategoryKey] || CATEGORY_STYLES['cat-sports'];

    const strapBg = catStyle.badgeBg || '#ea580c';
    const strapAccent = catStyle.badgeDot || '#facc15';
    const deskName = isEnglish ? `${catStyle.id.replace('cat-', '').toUpperCase()} DESK` : `${catStyle.banglaName} ডেস্ক`;
    const brandText = isEnglish ? 'TRENDING NEWS WORLD' : 'বিডি নিউজ ২৪/৭';
    const displayCategory = isEnglish ? (isEnglishText(category) ? category.toUpperCase() : 'BREAKING NEWS') : (category || 'বিশেষ খবর');

    // 1. Dark Studio Ambiance Background
    const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
    bgGrad.addColorStop(0, '#090d16');
    bgGrad.addColorStop(0.35, '#0f172a');
    bgGrad.addColorStop(0.7, '#1e1b4b');
    bgGrad.addColorStop(1, '#020617');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);

    // 2. Full-Bleed Vertical Story Visual Stage (Y: 0 to 1320) with 3-5s cut alternation
    const stageH = 1320;
    if (hasVideoBg || articleImg) {
      this.renderStageVisualCut(
        ctx,
        0,
        0,
        width,
        stageH,
        0,
        progress,
        f,
        articleImg,
        hasVideoBg,
        isEnglish,
        brandText,
        displayCategory,
        strapBg,
        strapAccent,
        pacing
      );

      ctx.save();
      // Top subtle broadcast vignette for header bug clarity
      const topVig = ctx.createLinearGradient(0, 0, 0, 240);
      topVig.addColorStop(0, 'rgba(0,0,0,0.88)');
      topVig.addColorStop(0.7, 'rgba(0,0,0,0.45)');
      topVig.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = topVig;
      ctx.fillRect(0, 0, width, 240);

      // Bottom dramatic studio gradient transitioning to headline card
      const botVig = ctx.createLinearGradient(0, 960, 0, stageH);
      botVig.addColorStop(0, 'rgba(0,0,0,0)');
      botVig.addColorStop(0.55, 'rgba(15, 23, 42, 0.7)');
      botVig.addColorStop(1, '#090d16');
      ctx.fillStyle = botVig;
      ctx.fillRect(0, 960, width, stageH - 960);

      // Animated Audio Equalizer above ticker (Y: 1210)
      const eqX = width - 210;
      const eqY = 1170;
      const numBars = 7;
      const barW = 8;
      const barGap = 6;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.65)';
      ctx.beginPath();
      ctx.roundRect(eqX - 18, eqY - 32, numBars * (barW + barGap) + 26, 44, 22);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
      ctx.lineWidth = 1;
      ctx.stroke();

      for (let i = 0; i < numBars; i++) {
        const hScale = Math.abs(Math.sin(f * 0.25 + i * 0.85) * 0.7 + Math.cos(f * 0.18 - i * 0.45) * 0.3);
        const bH = Math.max(8, Math.round(hScale * 26));
        const bX = eqX + i * (barW + barGap);
        const bY = eqY - bH + 2;
        const barGrad = ctx.createLinearGradient(bX, bY, bX, eqY);
        barGrad.addColorStop(0, strapAccent || '#38bdf8');
        barGrad.addColorStop(1, '#ffffff');
        ctx.fillStyle = barGrad;
        ctx.beginPath();
        ctx.roundRect(bX, bY, barW, bH, 4);
        ctx.fill();
      }
      ctx.restore();
    } else {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, width, stageH);
    }
    this.drawEditorialCutOverlay(ctx, 0, width, 152, 1192, strapBg, strapAccent, progress, f, isEnglish, articleImg, hasVideoBg, pacing);

    // 3. Top Header Bug (Y: 60 to 140)
    const logoCenterY = 100;
    const logoRadius = 38;
    if (logoImg) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(80, logoCenterY, logoRadius, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(logoImg, 80 - logoRadius, logoCenterY - logoRadius, logoRadius * 2, logoRadius * 2);
      ctx.restore();

      ctx.strokeStyle = `rgba(255, 255, 255, ${0.4 + Math.sin(f * 0.2) * 0.3})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(80, logoCenterY, logoRadius + 2, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.fillStyle = '#ffffff';
    ctx.font = isEnglish ? 'bold 30px sans-serif' : 'bold 36px "Hind Siliguri", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0,0,0,0.9)';
    ctx.shadowBlur = 10;
    ctx.fillText(brandText, 132, logoCenterY);
    ctx.shadowBlur = 0;

    // Category Pill (Top Right)
    const pillLabel = isEnglish ? `BRIEFING • ${displayCategory}` : `${displayCategory} • বিশ্লেষণ`;
    ctx.font = isEnglish ? 'bold 22px sans-serif' : 'bold 24px "Hind Siliguri", sans-serif';
    const pillW = ctx.measureText(pillLabel).width + 55;
    const pillX = width - 45 - pillW;
    const pillY = 75;
    const pillH = 50;

    ctx.fillStyle = strapBg;
    ctx.beginPath();
    ctx.roundRect(pillX, pillY, pillW, pillH, 25);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.4)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = strapAccent;
    ctx.beginPath();
    ctx.arc(pillX + 24, pillY + pillH / 2, 6 + Math.sin(f * 0.3) * 1.5, 0, Math.PI * 2);
    ctx.fill();

    const dotPulse = (Math.sin(f * 0.3) + 1) / 2;
    ctx.save();
    ctx.strokeStyle = strapAccent;
    ctx.lineWidth = 2;
    ctx.globalAlpha = 1 - dotPulse * 0.75;
    ctx.beginPath();
    ctx.arc(pillX + 24, pillY + pillH / 2, 6 + dotPulse * 7, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = '#ffffff';
    ctx.fillText(pillLabel, pillX + 38, pillY + pillH / 2);

    // 4. Smooth Television Broadcast Scrolling Ticker (Y: 1210 to 1278, H: 68)
    const strapY = 1210;
    const strapH = 68;
    this.drawScrollingTicker(ctx, width, strapY, strapH, strapBg, strapAccent, displayCategory, f, isEnglish);

    // 5. Floating Studio Headline Card (Y: 1295 to 1740, H: 445)
    const cardX = 40;
    const cardY = 1295;
    const cardW = width - 80;
    const cardH = 445;

    ctx.save();
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
    ctx.shadowBlur = 30;
    ctx.shadowOffsetY = 12;
    ctx.beginPath();
    ctx.roundRect(cardX, cardY, cardW, cardH, 24);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;

    // Card Border & Top Category Bar
    ctx.strokeStyle = catStyle.cardBorder || 'rgba(234, 88, 12, 0.6)';
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.fillStyle = strapBg;
    ctx.beginPath();
    ctx.roundRect(cardX, cardY, cardW, 8, [24, 24, 0, 0]);
    ctx.fill();

    // Bengali Headline Typography
    let fontSize = 52;
    if (headline.length > 55) fontSize = 46;
    if (headline.length > 85) fontSize = 40;
    if (headline.length > 115) fontSize = 35;

    ctx.fillStyle = catStyle.headlineColor || '#1e3a8a';
    ctx.font = isEnglish ? `bold ${fontSize}px sans-serif` : `bold ${fontSize}px "Hind Siliguri", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';

    const maxW = cardW - 80;
    const lines = this.wrapText(ctx, headline, maxW);
    const lineHeight = Math.round(fontSize * (isEnglish ? 1.25 : 1.34));
    const totalTextHeight = lines.length * lineHeight;
    const startY = cardY + 20 + (cardH - 70 - totalTextHeight) / 2;

    this.drawKineticHeadlineText(
      ctx,
      lines,
      width,
      startY,
      lineHeight,
      fontSize,
      catStyle.headlineColor || '#1e3a8a',
      strapAccent || '#f59e0b',
      f,
      'center',
      0,
      progress
    );

    // Mini Editorial Ticker row inside lower portion of card
    const cardBadgeY = cardY + cardH - 52;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.06)';
    ctx.beginPath();
    ctx.roundRect(cardX + 24, cardBadgeY, cardW - 48, 38, 10);
    ctx.fill();

    ctx.fillStyle = '#0f172a';
    ctx.font = isEnglish ? 'bold 18px sans-serif' : 'bold 20px "Hind Siliguri", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      isEnglish ? '🎙️ EDITORIAL COMMENTARY' : '🎙️ সম্পাদকীয় সংবাদ বিশ্লেষণ',
      cardX + 42,
      cardBadgeY + 19
    );

    // Audio frequency bars in card
    const eqX = cardX + cardW - 140;
    const eqY = cardBadgeY + 28;
    for (let i = 0; i < 5; i++) {
      const bH = 6 + Math.abs(Math.sin(f * 0.35 + i * 0.9)) * 18;
      ctx.fillStyle = strapBg;
      ctx.fillRect(eqX + i * 12, eqY - bH, 6, bH);
    }
    ctx.restore();

    // 6. Footer Safe Bar (Y: 1765 to 1860)
    this.drawCanvaStudioFooter(ctx, width, progress, strapBg, isEnglish);
  }

  /**
   * Broadcast Studio Split (Style B):
   * Features full-height hero news photo stage with Ken Burns motion,
   * live broadcast scrolling ticker marquee, high-contrast studio headline card
   * with word-by-word karaoke highlighting, and safe zone mobile footer.
   */
  private renderCanvaStudioBFrame(
    ctx: any,
    width: number,
    height: number,
    progress: number,
    f: number,
    articleImg: any,
    logoImg: any,
    headline: string,
    category: string,
    website: string,
    isEnglish: boolean = false,
    hasVideoBg: boolean = false,
    pacing?: ReelPacingContext
  ): void {
    const activeCategoryKey = resolveCategoryTheme(category);
    const catStyle = CATEGORY_STYLES[activeCategoryKey] || CATEGORY_STYLES['cat-sports'];

    const strapBg = catStyle.badgeBg || '#ea580c';
    const strapAccent = catStyle.badgeDot || '#facc15';
    const deskName = isEnglish ? `${catStyle.id.replace('cat-', '').toUpperCase()} DESK` : `${catStyle.banglaName} ডেস্ক`;
    const brandText = isEnglish ? 'TRENDING NEWS WORLD' : 'বিডি নিউজ ২৪/৭';
    const displayCategory = isEnglish ? (isEnglishText(category) ? category.toUpperCase() : 'BREAKING NEWS') : (category || 'বিশেষ খবর');

    // 1. Dark Broadcast Studio Background
    const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
    bgGrad.addColorStop(0, '#090d16');
    bgGrad.addColorStop(0.35, '#0f172a');
    bgGrad.addColorStop(0.7, '#1e1b4b');
    bgGrad.addColorStop(1, '#020617');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);

    // Atmospheric Moving Glow Orbs
    ctx.save();
    ctx.fillStyle = catStyle.ambientOrbColor || 'rgba(234, 88, 12, 0.18)';
    ctx.beginPath();
    ctx.arc(width * 0.8 + Math.sin(progress * Math.PI * 2) * 40, height * 0.4, 380, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = catStyle.ambientOrb2Color || 'rgba(59, 130, 246, 0.18)';
    ctx.beginPath();
    ctx.arc(width * 0.2 + Math.cos(progress * Math.PI * 2) * 40, height * 0.7, 340, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 2. Top Header Bug (Y: 60 to 140)
    const logoCenterY = 100;
    const logoRadius = 38;
    if (logoImg) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(80, logoCenterY, logoRadius, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(logoImg, 80 - logoRadius, logoCenterY - logoRadius, logoRadius * 2, logoRadius * 2);
      ctx.restore();

      ctx.strokeStyle = `rgba(255, 255, 255, ${0.4 + Math.sin(f * 0.2) * 0.3})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(80, logoCenterY, logoRadius + 2, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.fillStyle = '#ffffff';
    ctx.font = isEnglish ? 'bold 30px sans-serif' : 'bold 36px "Hind Siliguri", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(brandText, 132, logoCenterY);

    // Category Pill (Top Right)
    const pillLabel = isEnglish ? `BRIEFING • ${displayCategory}` : `${displayCategory} • বিশেষ সংবাদ`;
    ctx.font = isEnglish ? 'bold 22px sans-serif' : 'bold 24px "Hind Siliguri", sans-serif';
    const pillW = ctx.measureText(pillLabel).width + 55;
    const pillX = width - 45 - pillW;
    const pillY = 75;
    const pillH = 50;

    ctx.fillStyle = strapBg;
    ctx.beginPath();
    ctx.roundRect(pillX, pillY, pillW, pillH, 25);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.4)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Static category marker dot
    ctx.fillStyle = strapAccent;
    ctx.beginPath();
    ctx.arc(pillX + 24, pillY + pillH / 2, 6, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.fillText(pillLabel, pillX + 38, pillY + pillH / 2);

    // 3. Hero News Article Photo Stage (Y: 160 to 1180, H: 1020)
    const heroX = 40;
    const heroY = 160;
    const heroW = width - 80;
    const heroH = 1020;

    if (hasVideoBg || articleImg) {
      this.renderStageVisualCut(
        ctx,
        heroX,
        heroY,
        heroW,
        heroH,
        22,
        progress,
        f,
        articleImg,
        hasVideoBg,
        isEnglish,
        brandText,
        displayCategory,
        strapBg,
        strapAccent,
        pacing
      );
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(heroX, heroY, heroW, heroH, 22);
      ctx.clip();

      // Dark gradient vignette
      const artVig = ctx.createLinearGradient(0, heroY + heroH - 160, 0, heroY + heroH);
      artVig.addColorStop(0, 'rgba(0,0,0,0)');
      artVig.addColorStop(1, 'rgba(0,0,0,0.88)');
      ctx.fillStyle = artVig;
      ctx.fillRect(heroX, heroY + heroH - 160, heroW, 160);

      // Equalizer bars in corner
      const eqX = heroX + heroW - 170;
      const eqY = heroY + heroH - 35;
      for (let i = 0; i < 6; i++) {
        const bH = 10 + Math.abs(Math.sin(f * 0.3 + i * 0.8)) * 25;
        ctx.fillStyle = strapAccent || '#38bdf8';
        ctx.fillRect(eqX + i * 14, eqY - bH, 8, bH);
      }
      ctx.restore();
    } else {
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(heroX, heroY, heroW, heroH, 22);
      ctx.clip();
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(heroX, heroY, heroW, heroH);
      ctx.fillStyle = '#94a3b8';
      ctx.font = isEnglish ? 'bold 36px sans-serif' : 'bold 40px "Hind Siliguri", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(brandText + ' • ' + displayCategory, heroX + heroW / 2, heroY + heroH / 2);
      ctx.restore();
    }
    this.drawEditorialCutOverlay(ctx, heroX, heroW, heroY + 20, heroY + heroH - 18, strapBg, strapAccent, progress, f, isEnglish, articleImg, hasVideoBg, pacing);

    ctx.strokeStyle = catStyle.cardBorder || 'rgba(234, 88, 12, 0.6)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(heroX, heroY, heroW, heroH, 22);
    ctx.stroke();

    // 4. Smooth Television Broadcast Scrolling Ticker (Y: 1195 to 1263, H: 68)
    const strapY = 1195;
    const strapH = 68;
    this.drawScrollingTicker(ctx, width, strapY, strapH, strapBg, strapAccent, displayCategory, f, isEnglish);

    // 5. Studio Headline Card (Y: 1280 to 1740, H: 460)
    const cardX = 40;
    const cardY = 1280;
    const cardW = width - 80;
    const cardH = 460;

    ctx.save();
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
    ctx.shadowBlur = 25;
    ctx.shadowOffsetY = 10;
    ctx.beginPath();
    ctx.roundRect(cardX, cardY, cardW, cardH, 24);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;

    // Card Border & Top Category Bar
    ctx.strokeStyle = catStyle.cardBorder || 'rgba(234, 88, 12, 0.6)';
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.fillStyle = strapBg;
    ctx.beginPath();
    ctx.roundRect(cardX, cardY, cardW, 8, [24, 24, 0, 0]);
    ctx.fill();

    // Bengali Headline Typography
    let fontSize = 48;
    if (headline.length > 55) fontSize = 44;
    if (headline.length > 85) fontSize = 38;
    if (headline.length > 115) fontSize = 34;

    ctx.fillStyle = catStyle.headlineColor || '#1e3a8a';
    ctx.font = isEnglish ? `bold ${fontSize}px sans-serif` : `bold ${fontSize}px "Hind Siliguri", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';

    const maxW = cardW - 80;
    const lines = this.wrapText(ctx, headline, maxW);
    const lineHeight = Math.round(fontSize * (isEnglish ? 1.25 : 1.34));
    const totalTextHeight = lines.length * lineHeight;
    const startY = cardY + 16 + (cardH - 16 - totalTextHeight) / 2;

    this.drawKineticHeadlineText(
      ctx,
      lines,
      width,
      startY,
      lineHeight,
      fontSize,
      catStyle.headlineColor || '#1e3a8a',
      strapAccent || '#f59e0b',
      f,
      'center',
      0,
      progress
    );
    ctx.restore();

    // 6. Footer Safe Bar (Y: 1765 to 1860)
    this.drawCanvaStudioFooter(ctx, width, progress, strapBg, isEnglish);
  }

  /**
   * Broadcast Studio Full Story (Style C):
   * Features dynamic hero news article photo stage with Ken Burns motion,
   * live broadcast scrolling ticker marquee, floating studio headline card
   * with word-by-word karaoke highlighting, and safe zone mobile footer.
   */
  private renderCanvaStudioCFrame(
    ctx: any,
    width: number,
    height: number,
    progress: number,
    f: number,
    articleImg: any,
    logoImg: any,
    headline: string,
    category: string,
    website: string,
    isEnglish: boolean = false,
    hasVideoBg: boolean = false,
    pacing?: ReelPacingContext
  ): void {
    const activeCategoryKey = resolveCategoryTheme(category);
    const catStyle = CATEGORY_STYLES[activeCategoryKey] || CATEGORY_STYLES['cat-sports'];

    const strapBg = catStyle.badgeBg || '#ea580c';
    const strapAccent = catStyle.badgeDot || '#facc15';
    const deskName = isEnglish ? `${catStyle.id.replace('cat-', '').toUpperCase()} DESK` : `${catStyle.banglaName} ডেস্ক`;
    const brandText = isEnglish ? 'TRENDING NEWS WORLD' : 'বিডি নিউজ ২৪/৭';
    const displayCategory = isEnglish ? (isEnglishText(category) ? category.toUpperCase() : 'BREAKING NEWS') : (category || 'বিশেষ খবর');

    // 1. Dark Studio Background
    const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
    bgGrad.addColorStop(0, '#090d16');
    bgGrad.addColorStop(0.35, '#0f172a');
    bgGrad.addColorStop(0.7, '#1e1b4b');
    bgGrad.addColorStop(1, '#020617');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);

    // 2. Stage (Y: 140 to 1180, H: 1040)
    const stageY = 140;
    const stageH = 1040;
    const stageW = width - 80;
    const stageX = 40;

    if (hasVideoBg || articleImg) {
      this.renderStageVisualCut(
        ctx,
        stageX,
        stageY,
        stageW,
        stageH,
        22,
        progress,
        f,
        articleImg,
        hasVideoBg,
        isEnglish,
        brandText,
        displayCategory,
        strapBg,
        strapAccent,
        pacing
      );
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(stageX, stageY, stageW, stageH, 22);
      ctx.clip();

      // Vignette
      const artVig = ctx.createLinearGradient(0, stageY + stageH - 170, 0, stageY + stageH);
      artVig.addColorStop(0, 'rgba(0,0,0,0)');
      artVig.addColorStop(1, 'rgba(0,0,0,0.88)');
      ctx.fillStyle = artVig;
      ctx.fillRect(stageX, stageY + stageH - 170, stageW, 170);

      // Animated Audio Equalizer
      const eqX = stageX + stageW - 180;
      const eqY = stageY + stageH - 40;
      for (let i = 0; i < 6; i++) {
        const bH = 10 + Math.abs(Math.sin(f * 0.35 + i * 0.8)) * 26;
        ctx.fillStyle = strapAccent || '#38bdf8';
        ctx.fillRect(eqX + i * 14, eqY - bH, 8, bH);
      }
      ctx.restore();
    } else {
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(stageX, stageY, stageW, stageH, 22);
      ctx.clip();
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(stageX, stageY, stageW, stageH);
      ctx.fillStyle = '#94a3b8';
      ctx.font = isEnglish ? 'bold 36px sans-serif' : 'bold 40px "Hind Siliguri", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(brandText + ' • ' + displayCategory, stageX + stageW / 2, stageY + stageH / 2);
      ctx.restore();
    }
    this.drawEditorialCutOverlay(ctx, stageX, stageW, stageY + 20, stageY + stageH - 18, strapBg, strapAccent, progress, f, isEnglish, articleImg, hasVideoBg, pacing);

    // Stage border
    ctx.strokeStyle = catStyle.cardBorder || 'rgba(234, 88, 12, 0.6)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(stageX, stageY, stageW, stageH, 22);
    ctx.stroke();

    // 3. Top Header Bug (Y: 60 to 140)
    const logoCenterY = 100;
    const logoRadius = 38;
    if (logoImg) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(80, logoCenterY, logoRadius, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(logoImg, 80 - logoRadius, logoCenterY - logoRadius, logoRadius * 2, logoRadius * 2);
      ctx.restore();

      ctx.strokeStyle = `rgba(255, 255, 255, ${0.4 + Math.sin(f * 0.2) * 0.3})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(80, logoCenterY, logoRadius + 2, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.fillStyle = '#ffffff';
    ctx.font = isEnglish ? 'bold 30px sans-serif' : 'bold 36px "Hind Siliguri", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(brandText, 132, logoCenterY);

    // Category Pill (Top Right)
    const pillLabel = isEnglish ? `BRIEFING • ${displayCategory}` : `${displayCategory} • বিশেষ প্রতিবেদন`;
    ctx.font = isEnglish ? 'bold 22px sans-serif' : 'bold 24px "Hind Siliguri", sans-serif';
    const pillW = ctx.measureText(pillLabel).width + 55;
    const pillX = width - 45 - pillW;
    const pillY = 75;
    const pillH = 50;

    ctx.fillStyle = strapBg;
    ctx.beginPath();
    ctx.roundRect(pillX, pillY, pillW, pillH, 25);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.4)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = strapAccent;
    ctx.beginPath();
    ctx.arc(pillX + 24, pillY + pillH / 2, 6 + Math.sin(f * 0.3) * 1.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.fillText(pillLabel, pillX + 38, pillY + pillH / 2);

    // 4. Smooth Television Broadcast Scrolling Ticker (Y: 1195 to 1265, H: 70)
    const strapY = 1195;
    const strapH = 70;
    this.drawScrollingTicker(ctx, width, strapY, strapH, strapBg, strapAccent, displayCategory, f, isEnglish);

    // 5. Studio Headline Card (Y: 1285 to 1740, H: 455)
    const cardX = 40;
    const cardY = 1285;
    const cardW = width - 80;
    const cardH = 455;

    ctx.save();
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
    ctx.shadowBlur = 25;
    ctx.shadowOffsetY = 10;
    ctx.beginPath();
    ctx.roundRect(cardX, cardY, cardW, cardH, 24);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;

    // Card Border & Top Category Bar
    ctx.strokeStyle = catStyle.cardBorder || 'rgba(234, 88, 12, 0.6)';
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.fillStyle = strapBg;
    ctx.beginPath();
    ctx.roundRect(cardX, cardY, cardW, 8, [24, 24, 0, 0]);
    ctx.fill();

    // Headline Typography
    let fontSize = 50;
    if (headline.length > 55) fontSize = 44;
    if (headline.length > 85) fontSize = 38;
    if (headline.length > 115) fontSize = 34;

    ctx.fillStyle = catStyle.headlineColor || '#1e3a8a';
    ctx.font = isEnglish ? `bold ${fontSize}px sans-serif` : `bold ${fontSize}px "Hind Siliguri", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';

    const maxW = cardW - 80;
    const lines = this.wrapText(ctx, headline, maxW);
    const lineHeight = Math.round(fontSize * (isEnglish ? 1.25 : 1.34));
    const totalTextHeight = lines.length * lineHeight;
    const startY = cardY + 20 + (cardH - 60 - totalTextHeight) / 2;

    this.drawKineticHeadlineText(
      ctx,
      lines,
      width,
      startY,
      lineHeight,
      fontSize,
      catStyle.headlineColor || '#1e3a8a',
      strapAccent || '#f59e0b',
      f,
      'center',
      0,
      progress
    );
    ctx.restore();

    // 6. Footer Safe Bar (Y: 1765 to 1860)
    this.drawCanvaStudioFooter(ctx, width, progress, strapBg, isEnglish);
  }

  /**
   * Broadcast-grade unified 9:16 vertical fullscreen Reel (1080x1920) with theme-specific
   * color schemes, typography, and live television studio graphics (Somoy TV / Jamuna TV / BBC style).
   * Specifically tuned for mobile safe zones (Facebook / Instagram Reels / YouTube Shorts) & ultra-crisp display.
   */
  private renderVerticalFrameWithTheme(
    theme: ReelTheme | string,
    ctx: any,
    width: number,
    height: number,
    progress: number,
    f: number,
    articleImg: any,
    logoImg: any,
    headline: string,
    category: string,
    website: string,
    isEnglish: boolean = false,
    hasVideoBg: boolean = false,
    pacing?: ReelPacingContext
  ): void {
    if (theme === 'canva-studio-a') {
      this.renderCanvaStudioAFrame(ctx, width, height, progress, f, articleImg, logoImg, headline, category, website, isEnglish, hasVideoBg, pacing);
      return;
    }
    if (theme === 'canva-studio-b') {
      this.renderCanvaStudioBFrame(ctx, width, height, progress, f, articleImg, logoImg, headline, category, website, isEnglish, hasVideoBg, pacing);
      return;
    }
    if (theme === 'canva-studio-c') {
      this.renderCanvaStudioCFrame(ctx, width, height, progress, f, articleImg, logoImg, headline, category, website, isEnglish, hasVideoBg, pacing);
      return;
    }

    // 1. Theme Configuration
    let bgColors = ['#3d0202', '#1a0000', '#0f172a', '#020617'];
    let strapBg = '#b91c1c';
    let strapAccent = '#f59e0b';
    let strapText = isEnglish ? 'BREAKING NEWS • SPECIAL DISPATCH' : 'ব্রেকিং নিউজ | BREAKING NEWS';
    let deskColor = '#fecaca';
    let cardBg = '#ffffff';
    let cardBorderColor = 'rgba(185, 28, 28, 0.4)';
    let headlineColor = '#0f172a';
    let pillBg = '#ef4444';
    let pillText = '#ffffff';
    let pillPrefix = isEnglish ? 'BRIEFING • ' : 'প্রতিবেদন • ';
    let commentPillBg = '#b91c1c';
    let commentPillText = '#ffffff';
    let ambientOrb1 = 'rgba(239, 68, 68, 0.22)';
    let ambientOrb2 = 'rgba(245, 158, 11, 0.18)';

    const activeCategoryKey = theme === 'auto-category' ? resolveCategoryTheme(category) : (typeof theme === 'string' && theme.startsWith('cat-') ? theme : '');
    const catStyle = activeCategoryKey ? CATEGORY_STYLES[activeCategoryKey] : null;

    if (catStyle) {
      bgColors = catStyle.gradientStops;
      strapBg = catStyle.badgeBg;
      strapAccent = catStyle.badgeDot || '#f59e0b';
      strapText = isEnglish ? `${catStyle.id.replace('cat-', '').toUpperCase()} • SPECIAL DISPATCH` : `${catStyle.banglaName} | বিশেষ সংবাদ`;
      deskColor = catStyle.badgeBg;
      cardBorderColor = catStyle.cardBorder;
      headlineColor = catStyle.headlineColor || '#0f172a';
      pillBg = catStyle.badgeBg;
      pillText = catStyle.badgeText;
      commentPillBg = catStyle.badgeBg;
      commentPillText = catStyle.badgeText;
      ambientOrb1 = catStyle.ambientOrbColor;
      ambientOrb2 = catStyle.ambientOrb2Color;
    } else if (theme === 'breaking-bold') {
      bgColors = ['#1e1b4b', '#0f172a', '#090d16', '#020617'];
      strapBg = '#f59e0b';
      strapAccent = '#fbbf24';
      strapText = isEnglish ? 'URGENT NEWS • SPECIAL DISPATCH' : 'জরুরি সংবাদ | URGENT NEWS';
      deskColor = '#78350f';
      cardBg = '#ffffff';
      cardBorderColor = '#f59e0b';
      headlineColor = '#1c1917';
      pillBg = '#f59e0b';
      pillText = '#000000';
      pillPrefix = isEnglish ? 'URGENT • ' : 'জরুরি • ';
      commentPillBg = '#f59e0b';
      commentPillText = '#000000';
      ambientOrb1 = 'rgba(245, 158, 11, 0.25)';
      ambientOrb2 = 'rgba(251, 191, 36, 0.18)';
    } else if (theme === 'dark-cinema') {
      bgColors = ['#09090b', '#18181b', '#0f172a', '#020617'];
      strapBg = '#10b981';
      strapAccent = '#34d399';
      strapText = isEnglish ? 'EDITORIAL BULLETIN • WORLD EDITION' : 'সংবাদ বুলেটিন | EDITORIAL BULLETIN';
      deskColor = '#064e3b';
      cardBg = '#ffffff';
      cardBorderColor = 'rgba(16, 185, 129, 0.5)';
      headlineColor = '#064e3b';
      pillBg = '#10b981';
      pillText = '#ffffff';
      pillPrefix = isEnglish ? 'BULLETIN • ' : 'বুলেটিন • ';
      commentPillBg = '#10b981';
      commentPillText = '#ffffff';
      ambientOrb1 = 'rgba(16, 185, 129, 0.25)';
      ambientOrb2 = 'rgba(56, 189, 248, 0.18)';
    } else if (theme === 'viral-gradient') {
      bgColors = ['#581c87', '#3b0764', '#1e1b4b', '#020617'];
      strapBg = '#ec4899';
      strapAccent = '#f472b6';
      strapText = isEnglish ? 'TRENDING UPDATE • VIRAL NOW' : 'ভাইরাল আপডেট | VIRAL UPDATE';
      deskColor = '#831843';
      cardBg = '#ffffff';
      cardBorderColor = 'rgba(236, 72, 153, 0.4)';
      headlineColor = '#4c1d95';
      pillBg = '#ec4899';
      pillText = '#ffffff';
      pillPrefix = isEnglish ? 'VIRAL • ' : 'ভাইরাল • ';
      commentPillBg = '#ec4899';
      commentPillText = '#ffffff';
      ambientOrb1 = 'rgba(236, 72, 153, 0.25)';
      ambientOrb2 = 'rgba(168, 85, 247, 0.20)';
    } else if (theme === 'remotion-studio') {
      bgColors = ['#0f172a', '#1e1b4b', '#020617', '#000000'];
      strapBg = '#6366f1';
      strapAccent = '#818cf8';
      strapText = isEnglish ? 'REMOTION BROADCAST • 4K ULTRA' : 'রেমোশন ব্রডকাস্ট • আল্ট্রা এইচডি';
      deskColor = '#4338ca';
      cardBg = '#ffffff';
      cardBorderColor = 'rgba(99, 102, 241, 0.55)';
      headlineColor = '#0f172a';
      pillBg = '#6366f1';
      pillText = '#ffffff';
      pillPrefix = isEnglish ? 'STUDIO • ' : 'স্টুডিও • ';
      commentPillBg = '#4f46e5';
      commentPillText = '#ffffff';
      ambientOrb1 = 'rgba(99, 102, 241, 0.32)';
      ambientOrb2 = 'rgba(236, 72, 153, 0.24)';
    } else if (theme === 'studio-red') {
      bgColors = ['#500707', '#3d0202', '#1a0000', '#0a0000'];
      strapBg = '#dc2626';
      strapAccent = '#facc15';
      strapText = isEnglish ? 'STUDIO RED • SPECIAL BROADCAST' : 'স্টুডিও রেড • বিশেষ সম্প্রচার';
      deskColor = '#fecaca';
      cardBg = '#ffffff';
      cardBorderColor = 'rgba(220, 38, 38, 0.55)';
      headlineColor = '#450a0a';
      pillBg = '#dc2626';
      pillText = '#ffffff';
      pillPrefix = isEnglish ? 'STUDIO • ' : 'স্টুডিও • ';
      commentPillBg = '#b91c1c';
      commentPillText = '#ffffff';
      ambientOrb1 = 'rgba(220, 38, 38, 0.32)';
      ambientOrb2 = 'rgba(250, 204, 21, 0.22)';
    } else if (theme === 'vertical-916') {
      bgColors = ['#0f172a', '#020617', '#030712', '#000000'];
      strapBg = '#059669';
      strapAccent = '#10b981';
      strapText = isEnglish ? 'VERTICAL 9:16 • MOBILE FULLSCREEN' : 'মোবাইল ফুলস্ক্রিন • ৯:১৬ রিল';
      deskColor = '#a7f3d0';
      cardBg = '#ffffff';
      cardBorderColor = 'rgba(16, 185, 129, 0.55)';
      headlineColor = '#064e3b';
      pillBg = '#059669';
      pillText = '#ffffff';
      pillPrefix = isEnglish ? 'REPORT • ' : 'প্রতিবেদন • ';
      commentPillBg = '#047857';
      commentPillText = '#ffffff';
      ambientOrb1 = 'rgba(16, 185, 129, 0.28)';
      ambientOrb2 = 'rgba(56, 189, 248, 0.20)';
    }

    // 1. Overall Background (1080x1920)
    const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
    bgGrad.addColorStop(0, bgColors[0]);
    bgGrad.addColorStop(0.35, bgColors[1]);
    bgGrad.addColorStop(0.7, bgColors[2]);
    bgGrad.addColorStop(1, bgColors[3]);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);

    // Atmospheric Moving Glow Orbs (Studio Ambiance)
    const orb1X = width * 0.75 + Math.sin(progress * Math.PI * 2) * 55;
    const orb1Y = height * 0.68 + Math.cos(progress * Math.PI * 2) * 40;
    ctx.save();
    ctx.fillStyle = ambientOrb1;
    ctx.beginPath();
    ctx.arc(orb1X, orb1Y, 380, 0, Math.PI * 2);
    ctx.fill();

    const orb2X = width * 0.20 + Math.cos(progress * Math.PI * 2) * 45;
    const orb2Y = height * 0.88 + Math.sin(progress * Math.PI * 2) * 35;
    ctx.fillStyle = ambientOrb2;
    ctx.beginPath();
    ctx.arc(orb2X, orb2Y, 340, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 2. Full-Bleed News Visual Stage (0 to 1100px) with 3-5s cut pacing
    const photoH = 1100;
    const vStageBrand = isEnglish ? 'TRENDING NEWS WORLD' : 'বিডি নিউজ ২৪/৭';
    const vStageCat = isEnglish ? (isEnglishText(category) ? category.toUpperCase() : 'BREAKING NEWS') : (category || 'বিশেষ খবর');
    this.renderStageVisualCut(
      ctx,
      0,
      0,
      width,
      photoH,
      0,
      progress,
      f,
      articleImg,
      hasVideoBg,
      isEnglish,
      vStageBrand,
      vStageCat,
      strapBg,
      strapAccent,
      pacing
    );

    // Top subtle vignette for mobile header bug contrast (Y: 0 to 240)
    const topVig = ctx.createLinearGradient(0, 0, 0, 240);
    topVig.addColorStop(0, 'rgba(0, 0, 0, 0.88)');
    topVig.addColorStop(0.7, 'rgba(0, 0, 0, 0.45)');
    topVig.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = topVig;
    ctx.fillRect(0, 0, width, 240);

    // Bottom cinematic vignette transitioning into the lower third
    const botVig = ctx.createLinearGradient(0, photoH - 260, 0, photoH);
    botVig.addColorStop(0, 'rgba(0, 0, 0, 0)');
    botVig.addColorStop(1, 'rgba(0, 0, 0, 0.94)');
    ctx.fillStyle = botVig;
    ctx.fillRect(0, photoH - 260, width, 260);
    this.drawEditorialCutOverlay(ctx, 0, width, 180, photoH - 18, strapBg, strapAccent, progress, f, isEnglish, articleImg, hasVideoBg, pacing);

    // 3. Top Television Header Bug (Mobile Safe Zone: Y: 95 to 165 - safely below notch/dynamic island)
    ctx.save();
    const logoCenterY = 125;
    const logoRadius = 38;
    if (logoImg) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(80, logoCenterY, logoRadius, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(logoImg, 80 - logoRadius, logoCenterY - logoRadius, logoRadius * 2, logoRadius * 2);
      ctx.restore();

      // Pulsing outer halo ring
      ctx.strokeStyle = `rgba(255, 255, 255, ${0.45 + Math.sin(f * 0.25) * 0.35})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(80, logoCenterY, logoRadius + 2, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(80, logoCenterY, logoRadius, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    // Channel name watermark + Category tag
    const brandText = isEnglish ? 'TRENDING NEWS WORLD' : 'বিডি নিউজ ২৪/৭';
    ctx.fillStyle = '#ffffff';
    ctx.font = isEnglish ? 'bold 30px sans-serif' : 'bold 36px "Hind Siliguri", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0,0,0,0.95)';
    ctx.shadowBlur = 12;
    ctx.fillText(brandText, 132, logoCenterY);

    // Category Badge (Top Right) with Category Marker
    const displayCategory = isEnglish ? (isEnglishText(category) ? category.toUpperCase() : 'BREAKING NEWS') : (category || 'বিশেষ খবর');
    ctx.font = isEnglish ? 'bold 22px sans-serif' : 'bold 24px "Hind Siliguri", sans-serif';
    const catLabel = pillPrefix + displayCategory;
    const catTextW = ctx.measureText(catLabel).width;
    const pillW = Math.max(240, catTextW + 55);
    const pillX = width - 45 - pillW;
    const pillY = 98;
    const pillH = 54;

    ctx.fillStyle = pillBg;
    ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
    ctx.shadowBlur = 15;
    ctx.beginPath();
    ctx.roundRect(pillX, pillY, pillW, pillH, 27);
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    const beaconX = pillX + 26;
    const beaconY = pillY + pillH / 2;

    // Static Category Marker Dot (no live-broadcast pulsing)
    ctx.fillStyle = pillText === '#ffffff' ? (catStyle?.badgeDot || '#fbbf24') : pillText;
    ctx.beginPath();
    ctx.arc(beaconX, beaconY, 5.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = pillText;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(catLabel, beaconX + 16, beaconY);
    ctx.restore();

    // Animated Audio Equalizer (Sound Wave in Photo Lower Corner)
    // Dynamic animated frequency bars giving visual feedback that narration is live
    const eqX = width - 210;
    const eqY = photoH - 45;
    const numBars = 7;
    const barW = 8;
    const barGap = 6;

    ctx.save();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.65)';
    ctx.beginPath();
    ctx.roundRect(eqX - 18, eqY - 32, numBars * (barW + barGap) + 26, 44, 22);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.lineWidth = 1;
    ctx.stroke();

    for (let i = 0; i < numBars; i++) {
      const hScale = Math.abs(Math.sin(f * 0.25 + i * 0.85) * 0.7 + Math.cos(f * 0.18 - i * 0.45) * 0.3);
      const bH = Math.max(8, Math.round(hScale * 26));
      const bX = eqX + i * (barW + barGap);
      const bY = eqY - bH + 2;

      const barGrad = ctx.createLinearGradient(bX, bY, bX, eqY);
      barGrad.addColorStop(0, strapAccent || '#38bdf8');
      barGrad.addColorStop(1, '#ffffff');
      ctx.fillStyle = barGrad;
      ctx.beginPath();
      ctx.roundRect(bX, bY, barW, bH, 4);
      ctx.fill();
    }
    ctx.restore();

    // 4. Smooth Television Broadcast Scrolling Ticker (Y: 1100 to 1176, H: 76)
    const strapY = 1100;
    const strapH = 76;
    this.drawScrollingTicker(ctx, width, strapY, strapH, strapBg, strapAccent, displayCategory, f, isEnglish);

    // 5. Mobile-Optimized Studio Headline Card
    // Safe vertical zone: Y: 1195 to 1570 (Leaves bottom clear for Facebook Reels UI overlay!)
    const entranceFactor = Math.min(1, f / 12);
    const easeOut = 1 - Math.pow(1 - entranceFactor, 3);
    const entranceOffset = (1 - easeOut) * 25; // Smooth slide-up
    const breathingOffset = Math.sin(f * 0.08) * 2; // Subtle organic float

    const cardX = 40;
    const cardY = 1195 + entranceOffset + breathingOffset;
    const cardW = width - 80; // 1000px wide
    const cardH = 375;
    const cardRadius = 24;

    ctx.save();
    // Rich 3D Drop Shadow
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
    ctx.shadowBlur = 32;
    ctx.shadowOffsetY = 14;
    ctx.beginPath();
    ctx.roundRect(cardX, cardY, cardW, cardH, cardRadius);
    ctx.fill();

    // Category accent border
    ctx.shadowBlur = 0;
    ctx.strokeStyle = cardBorderColor || 'rgba(185, 28, 28, 0.4)';
    ctx.lineWidth = 3.5;
    ctx.stroke();

    // Top Category Color Bar on the card
    ctx.fillStyle = strapBg;
    ctx.beginPath();
    ctx.roundRect(cardX, cardY, cardW, 8, [cardRadius, cardRadius, 0, 0]);
    ctx.fill();
    ctx.restore();

    // Dynamic Headline Font Sizing & Safe Text Width (860px max width centered)
    // Constraining to 860px prevents right-side collision with mobile Like/Comment buttons!
    let fontSize = 56;
    if (headline.length > 55) fontSize = 50;
    if (headline.length > 85) fontSize = 44;
    if (headline.length > 115) fontSize = 38;

    ctx.save();
    ctx.font = isEnglish ? `bold ${fontSize}px sans-serif` : `bold ${fontSize}px "Hind Siliguri", sans-serif`;

    const maxTextWidth = 860;
    const lines = this.wrapText(ctx, headline, maxTextWidth);
    const lineHeight = Math.round(fontSize * (isEnglish ? 1.25 : 1.34));
    const totalTextHeight = lines.length * lineHeight;
    const startY = cardY + 14 + (cardH - 14 - totalTextHeight) / 2;

    this.drawKineticHeadlineText(
      ctx,
      lines,
      width,
      startY,
      lineHeight,
      fontSize,
      headlineColor || '#0f172a',
      strapAccent || '#f59e0b',
      f,
      'center',
      0,
      progress
    );
    ctx.restore();

    // 6. Action & Source Bar (Safe Zone: Y = 1590 to 1650)
    const actionY = 1590;
    const websitePillW = isEnglish ? 430 : 340;
    const editorialPillW = isEnglish ? 420 : 495;
    ctx.save();

    // Website Pill (Left)
    ctx.fillStyle = 'rgba(15, 23, 42, 0.90)';
    ctx.beginPath();
    ctx.roundRect(40, actionY, websitePillW, 58, 29);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(75, actionY + 29, 6, 0, Math.PI * 2);
    ctx.fill();

    const cleanWebsite = (website || (isEnglish ? 'trendingnews.world' : 'bdnews.site')).toUpperCase();
    ctx.fillStyle = '#f8fafc';
    ctx.font = isEnglish ? 'bold 22px sans-serif' : 'bold 24px "Hind Siliguri", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(cleanWebsite, 95, actionY + 29);

    // Self-Contained Editorial Badge (Right) - Ends at X: 915 to stay clear of Facebook Like button
    const edPillX = width - 40 - 125 - editorialPillW;
    ctx.fillStyle = commentPillBg;
    ctx.beginPath();
    ctx.roundRect(edPillX, actionY, editorialPillW, 58, 29);
    ctx.fill();

    // Editorial briefing vector icon
    ctx.fillStyle = commentPillText;
    const cIconX = edPillX + 34;
    const cIconY = actionY + 29;
    ctx.beginPath();
    ctx.roundRect(cIconX - 10, cIconY - 9, 18, 18, 4);
    ctx.fill();

    ctx.fillStyle = commentPillText;
    ctx.font = isEnglish ? 'bold 21px sans-serif' : 'bold 22px "Hind Siliguri", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(isEnglish ? 'Context & Analysis Report' : 'প্রেক্ষাপট ও বিস্তারিত বিশ্লেষণ', cIconX + 18, actionY + 29);
    ctx.restore();

    // 7. Animated Video Progress Bar (Y = 1665)
    const progY = 1665;
    const progW = width - 80;
    const fillW = Math.max(8, progW * Math.min(1, progress));

    ctx.save();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.beginPath();
    ctx.roundRect(40, progY, progW, 6, 3);
    ctx.fill();

    ctx.fillStyle = strapAccent || '#f59e0b';
    ctx.shadowColor = strapAccent || '#f59e0b';
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.roundRect(40, progY, fillW, 6, 3);
    ctx.fill();
    ctx.restore();

    // 8. Bottom Mobile Caption Safe Zone (Y: 1680 to 1920)
    // Deep cinematic gradient giving high contrast to Facebook's Page Name, Follow button, and Caption
    const bottomVig = ctx.createLinearGradient(0, 1680, 0, height);
    bottomVig.addColorStop(0, 'rgba(0, 0, 0, 0.35)');
    bottomVig.addColorStop(0.35, 'rgba(2, 6, 23, 0.85)');
    bottomVig.addColorStop(1, 'rgba(2, 6, 23, 0.98)');
    ctx.fillStyle = bottomVig;
    ctx.fillRect(0, 1680, width, height - 1680);

    // Brand signature line (non-CTA, monetization-safe)
    const followY = 1715;
    ctx.save();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
    ctx.font = isEnglish ? 'bold 20px sans-serif' : 'bold 22px "Hind Siliguri", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const followText = isEnglish ? '🌐 Trending News World • Daily Editorial Desk' : '🌐 BD News 24/7 • ডিজিটাল সংবাদ পরিবেশনা';
    ctx.fillText(followText, width / 2, followY);
    ctx.restore();
  }

  // ============================================================================
  // THEME 1: Studio Red (Canva Replica Studio - 1080x1080)
  // ============================================================================
  private renderFrameStudioRed(
    ctx: any,
    width: number,
    height: number,
    progress: number,
    f: number,
    articleImg: any,
    logoImg: any,
    headline: string,
    category: string,
    website: string,
    isEnglish: boolean = false,
    hasVideoBg: boolean = false
  ): void {
    // A. Studio Red Gradient Background
    const bgGrad = ctx.createRadialGradient(540, 360, 40, 540, 540, 780);
    bgGrad.addColorStop(0, '#8c0404');
    bgGrad.addColorStop(0.35, '#6a0101');
    bgGrad.addColorStop(0.7, '#3d0000');
    bgGrad.addColorStop(1, '#1a0000');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);

    // Moving ambient light streak
    ctx.save();
    ctx.beginPath();
    const beamOffset = Math.sin(progress * Math.PI) * 60;
    ctx.moveTo(-100, 200 + beamOffset);
    ctx.bezierCurveTo(300, 100 - beamOffset, 800, 450 + beamOffset, 1180, 250);
    ctx.lineWidth = 140;
    ctx.strokeStyle = 'rgba(255, 60, 60, 0.06)';
    ctx.stroke();
    ctx.restore();

    // B. Photo Frame with Ken Burns Zoom (1.0 -> 1.08)
    const photoX = 45;
    const photoY = 88;
    const photoW = 990;
    const photoH = 405;
    const photoRadius = 26;

    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.7)';
    ctx.shadowBlur = 30;
    ctx.shadowOffsetY = 14;
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.roundRect(photoX, photoY, photoW, photoH, photoRadius);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(photoX, photoY, photoW, photoH, photoRadius);
    ctx.clip();

    if (hasVideoBg) {
      this.punchVideoStageWindow(ctx, photoX, photoY, photoW, photoH, photoRadius);
    } else if (articleImg) {
      const zoom = 1.0 + progress * 0.08;
      this.drawZoomedImage(ctx, articleImg, photoX, photoY, photoW, photoH, zoom);
    } else {
      const fallbackGrad = ctx.createLinearGradient(photoX, photoY, photoX + photoW, photoY + photoH);
      fallbackGrad.addColorStop(0, '#1e293b');
      fallbackGrad.addColorStop(1, '#090d16');
      ctx.fillStyle = fallbackGrad;
      ctx.fillRect(photoX, photoY, photoW, photoH);

      ctx.fillStyle = '#94a3b8';
      ctx.font = isEnglish ? 'bold 28px sans-serif' : 'bold 32px "Hind Siliguri", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(isEnglish ? 'Trending News World • Special Report' : 'BD News 24/7 • শীর্ষ সংবাদ', photoX + photoW / 2, photoY + photoH / 2);
    }
    ctx.restore();

    // Crisp White Border around photo
    ctx.save();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.roundRect(photoX, photoY, photoW, photoH, photoRadius);
    ctx.stroke();
    ctx.restore();

    // C. Top Category Badge with Static Editorial Indicator
    ctx.save();
    ctx.font = isEnglish ? 'bold 26px sans-serif' : 'bold 28px "Hind Siliguri", sans-serif';
    const displayCategory = isEnglish ? (isEnglishText(category) ? category.toUpperCase() : 'SPECIAL REPORT') : (category || 'SPECIAL REPORT');

    ctx.beginPath();
    ctx.arc(60, 52, 5, 0, Math.PI * 2);
    ctx.fillStyle = '#f59e0b';
    ctx.shadowColor = '#f59e0b';
    ctx.shadowBlur = 10;
    ctx.fill();

    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(displayCategory, 78, 52);

    ctx.font = '500 20px sans-serif';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.textAlign = 'right';
    ctx.fillText(isEnglish ? 'TRENDING NEWS WORLD' : 'BD NEWS 24/7', width - 45, 52);
    ctx.restore();

    // D. Centered Brand Bar (Logo + Brand Name)
    const brandCenterY = 545;
    const logoSize = 72;
    ctx.save();
    ctx.font = isEnglish ? 'bold 36px sans-serif' : 'bold 44px "Hind Siliguri", sans-serif';
    const brandText = isEnglish ? 'TRENDING NEWS WORLD' : 'বিডি নিউজ ২৪/৭';
    const brandTextWidth = ctx.measureText(brandText).width;
    const brandGap = 18;
    const totalBrandWidth = logoSize + brandGap + brandTextWidth;
    const brandStartX = (width - totalBrandWidth) / 2;
    const logoX = brandStartX;
    const textX = brandStartX + logoSize + brandGap;

    if (logoImg) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(logoX + logoSize / 2, brandCenterY, logoSize / 2, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(logoImg, logoX, brandCenterY - logoSize / 2, logoSize, logoSize);
      ctx.restore();

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(logoX + logoSize / 2, brandCenterY, logoSize / 2, 0, Math.PI * 2);
      ctx.stroke();
    } else if (isEnglish) {
      ctx.save();
      ctx.fillStyle = '#e11d48';
      ctx.beginPath();
      ctx.arc(logoX + logoSize / 2, brandCenterY, logoSize / 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(logoX + logoSize / 2, brandCenterY, 14, logoSize / 2 - 6, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(logoX + 8, brandCenterY);
      ctx.lineTo(logoX + logoSize - 8, brandCenterY);
      ctx.stroke();
      ctx.restore();
    }

    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.9)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 3;
    ctx.fillText(brandText, textX, brandCenterY + 1);
    ctx.restore();

    // E. Ultra-Clear White Headline Card
    const cardX = 45;
    const targetCardY = 600;
    const animOffset = Math.max(0, (1 - Math.min(1, progress * 4)) * 30);
    const cardY = targetCardY + animOffset;
    const cardW = 990;
    const cardH = 305;
    const cardRadius = 32;

    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.75)';
    ctx.shadowBlur = 35;
    ctx.shadowOffsetY = 15;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.roundRect(cardX, cardY, cardW, cardH, cardRadius);
    ctx.fill();

    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.strokeStyle = 'rgba(180, 0, 0, 0.15)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();

    // Headline Text
    ctx.save();
    ctx.fillStyle = isEnglish ? '#0b1329' : '#800000';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';

    const maxTextWidth = cardW - 84;
    let fontSize = 52;
    if (headline.length > 60) fontSize = 48;
    if (headline.length > 85) fontSize = 44;
    if (headline.length > 115) fontSize = 40;
    if (headline.length > 145) fontSize = 35;
    if (headline.length > 180) fontSize = 31;

    ctx.font = isEnglish ? `bold ${fontSize}px sans-serif` : `bold ${fontSize}px "Hind Siliguri", sans-serif`;
    const lines = this.wrapText(ctx, headline, maxTextWidth);
    const lineHeight = Math.round(fontSize * (isEnglish ? 1.25 : 1.38));
    const totalTextHeight = lines.length * lineHeight;
    const startY = cardY + (cardH - totalTextHeight) / 2;

    this.drawKineticHeadlineText(
      ctx,
      lines,
      width,
      startY,
      lineHeight,
      fontSize,
      '#7f1d1d',
      '#ef4444',
      f,
      'center',
      0,
      progress
    );
    ctx.restore();

    // F. Bottom Footer Bar
    const footerY = 948;
    const footerH = 54;

    ctx.save();
    const followW = isEnglish ? 460 : 390;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
    ctx.beginPath();
    ctx.roundRect(45, footerY, followW, footerH, 27);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    const iconRadius = 13;
    const iconCenterX = 45 + 24;
    const iconCenterY = footerY + footerH / 2;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.15)';
    ctx.beginPath();
    ctx.arc(iconCenterX, iconCenterY, iconRadius, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(iconCenterX, iconCenterY, 5, 0, Math.PI * 2);
    ctx.fill();

    ctx.font = '500 18px "Noto Sans Bengali", sans-serif';
    ctx.fillStyle = '#cbd5e1';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('News Desk :', iconCenterX + iconRadius + 10, iconCenterY);

    const cleanWebsite = (website || (isEnglish ? 'trendingnews.world' : 'bdnews.site')).toLowerCase();
    ctx.font = 'bold 18px sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(cleanWebsite, iconCenterX + iconRadius + (isEnglish ? 120 : 130), iconCenterY);
    ctx.restore();

    ctx.save();
    const ribbonW = isEnglish ? 275 : 500;
    const ribbonX = width - 45 - ribbonW;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.roundRect(ribbonX, footerY, ribbonW, footerH, 16);
    ctx.fill();

    ctx.strokeStyle = 'rgba(203, 213, 225, 0.8)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Editorial badge icon
    ctx.fillStyle = '#0f172a';
    const cIconX = ribbonX + 28;
    const cIconY = footerY + footerH / 2;
    ctx.beginPath();
    ctx.roundRect(cIconX - 9, cIconY - 8, 16, 16, 3);
    ctx.fill();

    ctx.fillStyle = '#0f172a';
    ctx.font = isEnglish ? 'bold 18px sans-serif' : 'bold 21px "Hind Siliguri", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      isEnglish ? 'Editorial Analysis Report' : 'সংবাদ ও প্রেক্ষাপট বিশ্লেষণ',
      cIconX + (isEnglish ? 14 : 18),
      footerY + footerH / 2 + 1
    );
    ctx.restore();
  }

  // ============================================================================
  // THEME 2: Breaking News TV Flash (ব্রেকিং নিউজ - 1080x1080)
  // ============================================================================
  private renderFrameBreakingBold(
    ctx: any,
    width: number,
    height: number,
    progress: number,
    f: number,
    articleImg: any,
    logoImg: any,
    headline: string,
    category: string,
    website: string,
    isEnglish: boolean = false,
    hasVideoBg: boolean = false
  ): void {
    // A. Dark TV Newsroom Background
    const bgRad = ctx.createRadialGradient(540, 540, 60, 540, 540, 750);
    bgRad.addColorStop(0, '#2e0207');
    bgRad.addColorStop(0.5, '#170104');
    bgRad.addColorStop(1, '#050001');
    ctx.fillStyle = bgRad;
    ctx.fillRect(0, 0, width, height);

    // Subtle laser beam scan across bottom
    ctx.save();
    ctx.fillStyle = 'rgba(239, 68, 68, 0.08)';
    const scanY = 500 + Math.sin(progress * Math.PI * 2) * 200;
    ctx.fillRect(0, scanY, width, 18);
    ctx.restore();

    // B. Top Flashing Breaking Banner
    ctx.save();
    const flashColor = f % 10 < 5 ? '#dc2626' : '#b91c1c';
    ctx.fillStyle = flashColor;
    ctx.fillRect(0, 0, width, 85);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(0, 80, width, 6);

    ctx.fillStyle = '#ffffff';
    ctx.font = isEnglish ? 'bold 30px sans-serif' : 'bold 36px "Hind Siliguri", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.8)';
    ctx.shadowBlur = 10;
    ctx.fillText(isEnglish ? '⚡ BREAKING NEWS • SPECIAL DISPATCH ⚡' : '⚡ ব্রেকিং নিউজ • BREAKING NEWS ⚡', width / 2, 42);
    ctx.restore();

    // C. Photo Box with Gold & Crimson Dual Border
    const photoX = 40;
    const photoY = 115;
    const photoW = 1000;
    const photoH = 420;
    const photoRadius = 24;

    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.8)';
    ctx.shadowBlur = 30;
    ctx.fillStyle = '#1e1b4b';
    ctx.beginPath();
    ctx.roundRect(photoX, photoY, photoW, photoH, photoRadius);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(photoX, photoY, photoW, photoH, photoRadius);
    ctx.clip();

    if (hasVideoBg || articleImg) {
      if (hasVideoBg) {
        this.punchVideoStageWindow(ctx, photoX, photoY, photoW, photoH, photoRadius);
      } else if (articleImg) {
        const zoom = 1.0 + progress * 0.07;
        const panY = -progress * 15;
        this.drawZoomedImage(ctx, articleImg, photoX, photoY, photoW, photoH, zoom, panY);
      }

      // Vignette gradient over bottom of photo
      const vig = ctx.createLinearGradient(0, photoY + photoH - 120, 0, photoY + photoH);
      vig.addColorStop(0, 'rgba(0,0,0,0)');
      vig.addColorStop(1, 'rgba(0,0,0,0.75)');
      ctx.fillStyle = vig;
      ctx.fillRect(photoX, photoY + photoH - 120, photoW, 120);
    } else {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(photoX, photoY, photoW, photoH);
    }
    ctx.restore();

    // Dual Border
    ctx.save();
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.roundRect(photoX, photoY, photoW, photoH, photoRadius);
    ctx.stroke();

    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();

    // Channel Brand in photo
    if (logoImg) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(photoX + 48, photoY + 48, 30, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(logoImg, photoX + 18, photoY + 18, 60, 60);
      ctx.restore();
    }
    ctx.save();
    ctx.fillStyle = '#ffffff';
    ctx.font = isEnglish ? 'bold 24px sans-serif' : 'bold 26px "Hind Siliguri", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0,0,0,0.9)';
    ctx.shadowBlur = 8;
    ctx.fillText(isEnglish ? 'TRENDING NEWS WORLD' : 'BD NEWS 24/7', photoX + 90, photoY + 48);
    ctx.restore();

    // D. High-Visibility Headline Box
    const boxX = 40;
    const boxY = 560;
    const boxW = 1000;
    const boxH = 360;
    const boxRadius = 28;

    ctx.save();
    const boxGrad = ctx.createLinearGradient(boxX, boxY, boxX + boxW, boxY + boxH);
    boxGrad.addColorStop(0, '#991b1b');
    boxGrad.addColorStop(0.5, '#7f1d1d');
    boxGrad.addColorStop(1, '#450a0a');
    ctx.fillStyle = boxGrad;
    ctx.shadowColor = 'rgba(0,0,0,0.85)';
    ctx.shadowBlur = 35;
    ctx.shadowOffsetY = 15;
    ctx.beginPath();
    ctx.roundRect(boxX, boxY, boxW, boxH, boxRadius);
    ctx.fill();

    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.45)';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Yellow side bar
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.roundRect(boxX + 15, boxY + 20, 10, boxH - 40, 5);
    ctx.fill();
    ctx.restore();

    // Headline Text with Yellow Accent
    ctx.save();
    const maxTextWidth = boxW - 120;
    let fontSize = 52;
    if (headline.length > 60) fontSize = 48;
    if (headline.length > 85) fontSize = 44;
    if (headline.length > 115) fontSize = 39;
    if (headline.length > 145) fontSize = 34;

    ctx.font = isEnglish ? `bold ${fontSize}px sans-serif` : `bold ${fontSize}px "Hind Siliguri", sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';

    const lines = this.wrapText(ctx, headline, maxTextWidth);
    const lineHeight = Math.round(fontSize * (isEnglish ? 1.25 : 1.38));
    const totalTextHeight = lines.length * lineHeight;
    const startY = boxY + (boxH - totalTextHeight) / 2;

    lines.forEach((l, i) => {
      ctx.shadowColor = 'rgba(0, 0, 0, 0.9)';
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 3;
      ctx.fillStyle = '#ffffff';
      ctx.fillText(l, boxX + 45, startY + i * lineHeight);
    });
    ctx.restore();

    // E. Bottom Ticker Strap
    ctx.save();
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 955, width, 70);
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(0, 950, width, 5);

    const tickerOffset = (progress * 300) % 600;
    ctx.fillStyle = '#ffffff';
    ctx.font = isEnglish ? 'bold 20px sans-serif' : 'bold 24px "Hind Siliguri", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      isEnglish
        ? '🔹 TRENDING NEWS WORLD • DAILY EDITORIAL BRIEFING • CONTEXT & IN-DEPTH ANALYSIS 🔹'
        : '🔹 BD NEWS 24/7 • শীর্ষ সংবাদ ও প্রেক্ষাপট বিশ্লেষণ • প্রতিদিন প্রতিবেদন 🔹',
      width / 2 - tickerOffset + 150,
      990
    );
    ctx.restore();
  }

  // ============================================================================
  // THEME 3: Cinematic Dark Cyber (বিবিসি / রয়টার্স স্টাইল - 1080x1080)
  // ============================================================================
  private renderFrameDarkCinema(
    ctx: any,
    width: number,
    height: number,
    progress: number,
    f: number,
    articleImg: any,
    logoImg: any,
    headline: string,
    category: string,
    website: string,
    isEnglish: boolean = false,
    hasVideoBg: boolean = false
  ): void {
    // A. Obsidian Background with Ambient Cyan Glow
    const bgRad = ctx.createRadialGradient(540, 200, 60, 540, 540, 800);
    bgRad.addColorStop(0, '#0f172a');
    bgRad.addColorStop(0.5, '#090d16');
    bgRad.addColorStop(1, '#020408');
    ctx.fillStyle = bgRad;
    ctx.fillRect(0, 0, width, height);

    // B. Top Category Badge & Minimalist Brand
    ctx.save();
    ctx.fillStyle = 'rgba(6, 182, 212, 0.15)';
    ctx.beginPath();
    ctx.roundRect(45, 28, 240, 46, 23);
    ctx.fill();
    ctx.strokeStyle = 'rgba(6, 182, 212, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(68, 51, 5, 0, Math.PI * 2);
    ctx.fillStyle = '#22d3ee';
    ctx.fill();

    ctx.fillStyle = '#22d3ee';
    ctx.font = isEnglish ? 'bold 22px sans-serif' : 'bold 22px "Hind Siliguri", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const catText = isEnglish ? (isEnglishText(category) ? category.toUpperCase() : 'WORLD DESK') : (category || 'আন্তর্জাতিক');
    ctx.fillText(catText, 86, 51);

    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 18px monospace';
    ctx.textAlign = 'right';
    ctx.fillText(isEnglish ? 'TRENDING NEWS WORLD WIRE' : 'BD NEWS 24/7 DIGITAL', width - 45, 51);
    ctx.restore();

    // C. Letterboxed Photo Frame
    const photoX = 45;
    const photoY = 95;
    const photoW = 990;
    const photoH = 440;
    const photoRadius = 24;

    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.8)';
    ctx.shadowBlur = 28;
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.roundRect(photoX, photoY, photoW, photoH, photoRadius);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(photoX, photoY, photoW, photoH, photoRadius);
    ctx.clip();

    if (hasVideoBg) {
      this.punchVideoStageWindow(ctx, photoX, photoY, photoW, photoH, photoRadius);
    } else if (articleImg) {
      const zoom = 1.0 + progress * 0.08;
      this.drawZoomedImage(ctx, articleImg, photoX, photoY, photoW, photoH, zoom);
    } else {
      ctx.fillStyle = '#090d16';
      ctx.fillRect(photoX, photoY, photoW, photoH);
    }

    // Subtle scanline overlay
    ctx.fillStyle = 'rgba(6, 182, 212, 0.03)';
    for (let y = photoY; y < photoY + photoH; y += 8) {
      ctx.fillRect(photoX, y, photoW, 2);
    }
    ctx.restore();

    // Cyan Border
    ctx.save();
    ctx.strokeStyle = 'rgba(6, 182, 212, 0.4)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(photoX, photoY, photoW, photoH, photoRadius);
    ctx.stroke();
    ctx.restore();

    // D. Center Brand Shield
    const brandCenterY = 580;
    const logoSize = 64;
    ctx.save();
    if (logoImg) {
      ctx.beginPath();
      ctx.arc(width / 2 - 110, brandCenterY, logoSize / 2, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(logoImg, width / 2 - 110 - logoSize / 2, brandCenterY - logoSize / 2, logoSize, logoSize);
    }
    ctx.restore();

    ctx.save();
    ctx.fillStyle = '#f8fafc';
    ctx.font = isEnglish ? 'bold 36px sans-serif' : 'bold 38px "Hind Siliguri", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(isEnglish ? 'TRENDING NEWS WORLD' : 'বিডি নিউজ ২৪/৭', width / 2 - 60, brandCenterY + 2);
    ctx.restore();

    // E. Frosted Dark Glass Headline Card
    const cardX = 45;
    const cardY = 635;
    const cardW = 990;
    const cardH = 270;
    const cardRadius = 24;

    ctx.save();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.7)';
    ctx.shadowBlur = 30;
    ctx.beginPath();
    ctx.roundRect(cardX, cardY, cardW, cardH, cardRadius);
    ctx.fill();

    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(6, 182, 212, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Cyan Quote Accent
    ctx.fillStyle = '#06b6d4';
    ctx.font = 'bold 64px serif';
    ctx.fillText('“', cardX + 30, cardY + 65);
    ctx.restore();

    // Text
    ctx.save();
    const maxTextWidth = cardW - 140;
    let fontSize = 48;
    if (headline.length > 60) fontSize = 44;
    if (headline.length > 85) fontSize = 40;
    if (headline.length > 115) fontSize = 36;
    if (headline.length > 145) fontSize = 32;

    ctx.font = isEnglish ? `bold ${fontSize}px sans-serif` : `bold ${fontSize}px "Hind Siliguri", sans-serif`;
    ctx.fillStyle = '#f8fafc';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';

    const lines = this.wrapText(ctx, headline, maxTextWidth);
    const lineHeight = Math.round(fontSize * (isEnglish ? 1.25 : 1.38));
    const totalTextHeight = lines.length * lineHeight;
    const startY = cardY + (cardH - totalTextHeight) / 2;

    this.drawKineticHeadlineText(
      ctx,
      lines,
      width,
      startY,
      lineHeight,
      fontSize,
      '#f8fafc',
      '#38bdf8',
      f,
      'left',
      cardX + 75,
      progress
    );
    ctx.restore();

    // F. Footer
    ctx.save();
    const footerY = 935;
    const leftPillW = isEnglish ? 450 : 340;
    const rightPillW = isEnglish ? 280 : 540;
    ctx.fillStyle = 'rgba(6, 182, 212, 0.12)';
    ctx.beginPath();
    ctx.roundRect(45, footerY, leftPillW, 50, 25);
    ctx.fill();
    ctx.strokeStyle = 'rgba(6, 182, 212, 0.3)';
    ctx.lineWidth = 1;
    ctx.stroke();

    const cleanWebsite = (website || (isEnglish ? 'trendingnews.world' : 'bdnews.site')).toLowerCase();
    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 18px sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('🌐 ' + cleanWebsite, 75, footerY + 25);

    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.beginPath();
    ctx.roundRect(width - 45 - rightPillW, footerY, rightPillW, 50, 25);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = '#e2e8f0';
    ctx.font = isEnglish ? 'bold 18px sans-serif' : 'bold 20px "Hind Siliguri", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(
      isEnglish ? '📰 Editorial Briefing' : '📰 বিশেষ প্রতিবেদন ও বিশ্লেষণ',
      width - 45 - rightPillW / 2,
      footerY + 25
    );
    ctx.restore();
  }

  // ============================================================================
  // UNIVERSAL ANIMATED CATEGORY REEL FRAME (1080x1080 - 13 CATEGORIES)
  // ============================================================================
  private renderCategoryReelFrame(
    style: CategoryReelStyle,
    ctx: any,
    width: number,
    height: number,
    progress: number,
    f: number,
    articleImg: any,
    logoImg: any,
    headline: string,
    category: string,
    website: string,
    isEnglish: boolean = false,
    hasVideoBg: boolean = false
  ): void {
    // A. Multi-stop Category Background Gradient
    const bgGrad = ctx.createLinearGradient(0, 0, width, height);
    bgGrad.addColorStop(0, style.gradientStops[0]);
    bgGrad.addColorStop(0.35, style.gradientStops[1]);
    bgGrad.addColorStop(0.7, style.gradientStops[2]);
    bgGrad.addColorStop(1, style.gradientStops[3]);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);

    // B. Atmospheric Moving Glow Orbs (Subtle Studio Broadcast Ambiance)
    const orb1X = width * 0.75 + Math.sin(progress * Math.PI * 2) * 50;
    const orb1Y = height * 0.18 + Math.cos(progress * Math.PI * 2) * 30;
    ctx.save();
    ctx.fillStyle = style.ambientOrbColor;
    ctx.beginPath();
    ctx.arc(orb1X, orb1Y, 360, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const orb2X = width * 0.22 + Math.cos(progress * Math.PI * 2) * 45;
    const orb2Y = height * 0.82 + Math.sin(progress * Math.PI * 2) * 35;
    ctx.save();
    ctx.fillStyle = style.ambientOrb2Color;
    ctx.beginPath();
    ctx.arc(orb2X, orb2Y, 320, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // C. Top Category Badge with Animated Editorial Beacon
    const displayCategory = isEnglish
      ? (isEnglishText(category) && category !== 'সাধারণ' ? category.toUpperCase() : 'BREAKING NEWS')
      : (category || style.banglaName || 'সংবাদ').trim();
    ctx.save();
    ctx.font = isEnglish ? 'bold 24px sans-serif' : 'bold 24px "Hind Siliguri", sans-serif';
    const textWidth = ctx.measureText(displayCategory).width;
    const badgeW = Math.max(isEnglish ? 240 : 220, textWidth + 80);
    const badgeH = 48;
    const badgeX = 50;
    const badgeY = 28;

    // Badge Pill
    ctx.fillStyle = style.badgeBg;
    ctx.shadowColor = 'rgba(0, 0, 0, 0.4)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 4;
    ctx.beginPath();
    ctx.roundRect(badgeX, badgeY, badgeW, badgeH, 24);
    ctx.fill();
    ctx.shadowBlur = 0;

    // Pulsing Beacon Core Dot
    const pulseR = 5.5 + Math.sin(f * 0.35) * 1.8;
    const beaconX = badgeX + 26;
    const beaconY = badgeY + badgeH / 2;
    ctx.fillStyle = style.badgeDot;
    ctx.shadowColor = style.badgeDot;
    ctx.shadowBlur = 10 + Math.sin(f * 0.35) * 6;
    ctx.beginPath();
    ctx.arc(beaconX, beaconY, pulseR, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;

    // Expanding Beacon Ripple Ring (1s period)
    const ripplePhase = (f % 24) / 24;
    const rippleR = 5.5 + ripplePhase * 14;
    const rippleAlpha = Math.max(0, 0.65 * (1 - ripplePhase));
    ctx.strokeStyle = `rgba(255, 255, 255, ${rippleAlpha})`;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(beaconX, beaconY, rippleR, 0, Math.PI * 2);
    ctx.stroke();

    // Badge Category Text
    ctx.fillStyle = style.badgeText;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(displayCategory, beaconX + 16, beaconY);

    // Top Right Brand Tag
    ctx.fillStyle = '#ffffff';
    ctx.font = isEnglish ? 'bold 22px sans-serif' : 'bold 22px "Hind Siliguri", sans-serif';
    ctx.textAlign = 'right';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.6)';
    ctx.shadowBlur = 8;
    ctx.fillText(isEnglish ? 'DIGITAL EDITION' : 'ডিজিটাল সংস্করণ', width - 50, beaconY);
    ctx.restore();

    // D. Floating 3D Framed Visual Stage
    const floatY = hasVideoBg ? 0 : Math.sin(progress * Math.PI * 2) * 5;
    const photoX = 50;
    const photoY = 95 + floatY;
    const photoW = 980;
    const photoH = 410;
    const photoRadius = 28;

    // Photo Box Drop Shadow
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
    ctx.shadowBlur = 35;
    ctx.shadowOffsetY = 15;
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.roundRect(photoX, photoY, photoW, photoH, photoRadius);
    ctx.fill();
    ctx.restore();

    // Photo Image or Video Window
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(photoX, photoY, photoW, photoH, photoRadius);
    ctx.clip();

    if (hasVideoBg) {
      this.punchVideoStageWindow(ctx, photoX, photoY, photoW, photoH, photoRadius);
    } else if (articleImg) {
      const zoom = 1.0 + progress * 0.08;
      const panY = Math.sin(progress * Math.PI) * 10;
      this.drawZoomedImage(ctx, articleImg, photoX, photoY, photoW, photoH, zoom, panY);
    } else {
      ctx.fillStyle = '#1e1b4b';
      ctx.fillRect(photoX, photoY, photoW, photoH);
    }
    ctx.restore();

    // 8px White Photo Border with Animated Specular Shimmer Sweep
    ctx.save();
    const gleamPos = ((f * 20) % (photoW + 400)) - 200;
    const borderGrad = ctx.createLinearGradient(
      photoX + gleamPos - 120,
      photoY,
      photoX + gleamPos + 120,
      photoY + photoH
    );
    borderGrad.addColorStop(0, '#ffffff');
    borderGrad.addColorStop(0.5, style.shimmerColor);
    borderGrad.addColorStop(1, '#ffffff');
    ctx.strokeStyle = borderGrad;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.roundRect(photoX, photoY, photoW, photoH, photoRadius);
    ctx.stroke();
    ctx.restore();

    // E. Center Brand Section with Dynamic Logo + Channel Typography
    const brandCenterY = 538;
    const logoSize = 68;
    const brandText = isEnglish ? 'TRENDING NEWS WORLD' : 'বিডি নিউজ ২৪/৭';
    ctx.save();
    ctx.font = isEnglish ? 'bold 36px sans-serif' : 'bold 42px "Hind Siliguri", sans-serif';
    const brandTextWidth = ctx.measureText(brandText).width;
    const brandGap = 16;
    const totalBrandWidth = logoSize + brandGap + brandTextWidth;
    const brandStartX = (width - totalBrandWidth) / 2;
    const logoCenterX = brandStartX + logoSize / 2;
    const textStartX = brandStartX + logoSize + brandGap;

    if (logoImg) {
      // Circular Logo
      ctx.save();
      ctx.beginPath();
      ctx.arc(logoCenterX, brandCenterY, logoSize / 2, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(
        logoImg,
        logoCenterX - logoSize / 2,
        brandCenterY - logoSize / 2,
        logoSize,
        logoSize
      );
      ctx.restore();

      // Pulsing Logo Halo Ring
      ctx.strokeStyle = `rgba(255, 255, 255, ${0.45 + Math.sin(f * 0.25) * 0.3})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(logoCenterX, brandCenterY, logoSize / 2 + 3, 0, Math.PI * 2);
      ctx.stroke();
    } else if (isEnglish) {
      // Clean Globe Vector Emblem Fallback
      ctx.save();
      ctx.fillStyle = '#e11d48';
      ctx.beginPath();
      ctx.arc(logoCenterX, brandCenterY, logoSize / 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(logoCenterX, brandCenterY, 12, logoSize / 2 - 6, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(logoCenterX - logoSize / 2 + 6, brandCenterY);
      ctx.lineTo(logoCenterX + logoSize / 2 - 6, brandCenterY);
      ctx.stroke();
      ctx.restore();
    }

    // Brand Name Typography
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
    ctx.shadowBlur = 12;
    ctx.fillText(brandText, textStartX, brandCenterY + 2);
    ctx.restore();

    // F. Headline White Card with Smooth Slide Entrance and Organic Float
    // Smooth ease-out entrance during first 12 frames (0.5s at 24fps)
    const entranceFactor = Math.min(1, f / 12);
    const easeOut = 1 - Math.pow(1 - entranceFactor, 3);
    const entranceOffset = (1 - easeOut) * 35; // Slides up from +35px
    const breathingOffset = Math.sin(f * 0.08) * 3; // Gentle organic hover
    const cardX = 50;
    const cardY = 600 + entranceOffset + breathingOffset;
    const cardW = 980;
    const cardH = 300;
    const cardRadius = 32;

    ctx.save();
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
    ctx.shadowBlur = 35;
    ctx.shadowOffsetY = 15;
    ctx.beginPath();
    ctx.roundRect(cardX, cardY, cardW, cardH, cardRadius);
    ctx.fill();

    // Subtle category border accent
    ctx.shadowBlur = 0;
    ctx.strokeStyle = style.cardBorder;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();

    // Headline Typography
    ctx.save();
    const maxTextWidth = cardW - 80;
    let fontSize = 52;
    if (headline.length > 60) fontSize = 48;
    if (headline.length > 85) fontSize = 44;
    if (headline.length > 115) fontSize = 40;
    if (headline.length > 145) fontSize = 35;

    ctx.font = isEnglish ? `bold ${fontSize}px sans-serif` : `bold ${fontSize}px "Hind Siliguri", sans-serif`;

    const lines = this.wrapText(ctx, headline, maxTextWidth);
    const lineHeight = Math.round(fontSize * (isEnglish ? 1.25 : 1.38));
    const totalTextHeight = lines.length * lineHeight;
    const startY = cardY + (cardH - totalTextHeight) / 2;

    this.drawKineticHeadlineText(
      ctx,
      lines,
      width,
      startY,
      lineHeight,
      fontSize,
      style.headlineColor || '#0f172a',
      style.badgeDot || style.badgeBg || '#f59e0b',
      f,
      'center',
      0,
      progress
    );
    ctx.restore();

    // G. Footer Action Buttons with Interactive Feedback
    ctx.save();
    const footerY = 935;

    // Website Pill (Left)
    const cleanWebsite = (website || (isEnglish ? 'trendingnews.world' : 'bdnews.site')).toLowerCase();
    const leftPillW = isEnglish ? 460 : 340;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
    ctx.beginPath();
    ctx.roundRect(50, footerY, leftPillW, 52, 26);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Cyan Globe Dot
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(80, footerY + 26, 5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.font = isEnglish ? 'bold 20px sans-serif' : 'bold 22px "Hind Siliguri", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(cleanWebsite, 98, footerY + 26);

    // Call-To-Action Pill (Right) with Attention Bounce
    const btnFloat = Math.sin(f * 0.22) * 2;
    const rightPillW = isEnglish ? 300 : 540;
    const rightPillX = width - 50 - rightPillW;
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.4)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 3;
    ctx.beginPath();
    ctx.roundRect(rightPillX, footerY + btnFloat, rightPillW, 52, 26);
    ctx.fill();
    ctx.shadowBlur = 0;

    // Editorial Badge Icon
    ctx.fillStyle = style.gradientStops[1];
    const cIconX = rightPillX + (isEnglish ? 28 : 34);
    const cIconY = footerY + btnFloat + 26;
    ctx.beginPath();
    ctx.roundRect(cIconX - 9, cIconY - 8, 16, 16, 3);
    ctx.fill();

    ctx.fillStyle = style.gradientStops[0];
    ctx.font = isEnglish ? 'bold 20px sans-serif' : 'bold 21px "Hind Siliguri", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(isEnglish ? 'Special Editorial Report' : 'সংবাদ বিশ্লেষণ ও প্রেক্ষাপট', cIconX + 16, cIconY);
    ctx.restore();
  }

  // ============================================================================
  // THEME 4: Viral Social Mesh (ভাইরাল সোশ্যাল গ্র্যাডিয়েন্ট - 1080x1080)
  // ============================================================================
  private renderFrameViralGradient(
    ctx: any,
    width: number,
    height: number,
    progress: number,
    f: number,
    articleImg: any,
    logoImg: any,
    headline: string,
    category: string,
    website: string,
    isEnglish: boolean = false,
    hasVideoBg: boolean = false
  ): void {
    this.renderCategoryReelFrame(
      CATEGORY_STYLES['cat-international'],
      ctx,
      width,
      height,
      progress,
      f,
      articleImg,
      logoImg,
      headline,
      category,
      website,
      isEnglish,
      hasVideoBg
    );
  }

  // ============================================================================
  // THEME 5: Vertical Fullscreen Reel (9:16 মোবাইল ফুলস্ক্রিন - 1080x1920)
  // ============================================================================
  private renderFrameVertical916(
    ctx: any,
    width: number,
    height: number,
    progress: number,
    f: number,
    articleImg: any,
    logoImg: any,
    headline: string,
    category: string,
    website: string,
    isEnglish: boolean = false,
    hasVideoBg: boolean = false
  ): void {
    // A. 9:16 Vertical Gradient Background (1080x1920)
    const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
    bgGrad.addColorStop(0, '#500707');
    bgGrad.addColorStop(0.3, '#1f0404');
    bgGrad.addColorStop(0.65, '#0f172a');
    bgGrad.addColorStop(1, '#020617');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);

    // B. Top Header Section (y: 60 - 310)
    if (logoImg) {
      ctx.save();
      const logoRadius = 55;
      const logoCenterY = 125;
      ctx.beginPath();
      ctx.arc(width / 2, logoCenterY, logoRadius, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(logoImg, width / 2 - logoRadius, logoCenterY - logoRadius, logoRadius * 2, logoRadius * 2);
      ctx.restore();

      ctx.save();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(width / 2, logoCenterY, logoRadius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    ctx.fillStyle = '#ffffff';
    ctx.font = isEnglish ? 'bold 40px sans-serif' : 'bold 46px "Hind Siliguri", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0,0,0,0.9)';
    ctx.shadowBlur = 12;
    ctx.fillText(isEnglish ? 'TRENDING NEWS WORLD' : 'বিডি নিউজ ২৪/৭', width / 2, 225);

    // Editorial pill
    ctx.fillStyle = '#b45309';
    ctx.beginPath();
    ctx.roundRect(width / 2 - 140, 255, 280, 48, 24);
    ctx.fill();

    ctx.beginPath();
    ctx.arc(width / 2 - 100, 279, 5, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();

    const displayCategory = isEnglish ? (isEnglishText(category) ? category.toUpperCase() : 'BREAKING NEWS') : category;
    ctx.fillStyle = '#ffffff';
    ctx.font = isEnglish ? 'bold 22px sans-serif' : 'bold 24px "Hind Siliguri", sans-serif';
    ctx.fillText(isEnglish ? 'DAILY BRIEFING • ' + displayCategory : 'সংবাদ প্রতিবেদন • ' + category, width / 2 + 10, 279);
    ctx.restore();

    // C. Massive Central Photo Box (1000x880)
    const photoX = 40;
    const photoY = 330;
    const photoW = 1000;
    const photoH = 880;
    const photoRadius = 36;

    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.85)';
    ctx.shadowBlur = 40;
    ctx.shadowOffsetY = 20;
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.roundRect(photoX, photoY, photoW, photoH, photoRadius);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(photoX, photoY, photoW, photoH, photoRadius);
    ctx.clip();

    if (hasVideoBg || articleImg) {
      if (hasVideoBg) {
        this.punchVideoStageWindow(ctx, photoX, photoY, photoW, photoH, photoRadius);
      } else if (articleImg) {
        const zoom = 1.0 + progress * 0.08;
        this.drawZoomedImage(ctx, articleImg, photoX, photoY, photoW, photoH, zoom);
      }

      // Dark vignette gradient at bottom
      const vig = ctx.createLinearGradient(0, photoY + photoH - 180, 0, photoY + photoH);
      vig.addColorStop(0, 'rgba(0,0,0,0)');
      vig.addColorStop(1, 'rgba(0,0,0,0.8)');
      ctx.fillStyle = vig;
      ctx.fillRect(photoX, photoY + photoH - 180, photoW, 180);
    } else {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(photoX, photoY, photoW, photoH);
    }
    ctx.restore();

    // 8px White Border
    ctx.save();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.roundRect(photoX, photoY, photoW, photoH, photoRadius);
    ctx.stroke();
    ctx.restore();

    // D. Lower-Third White Headline Card (1000x440)
    const cardX = 40;
    const cardY = 1245;
    const cardW = 1000;
    const cardH = 440;
    const cardRadius = 36;

    ctx.save();
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = 'rgba(0,0,0,0.85)';
    ctx.shadowBlur = 40;
    ctx.shadowOffsetY = 20;
    ctx.beginPath();
    ctx.roundRect(cardX, cardY, cardW, cardH, cardRadius);
    ctx.fill();

    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(185, 28, 28, 0.2)';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();

    // Headline Text
    ctx.save();
    const maxTextWidth = cardW - 100;
    let fontSize = 54;
    if (headline.length > 60) fontSize = 50;
    if (headline.length > 85) fontSize = 46;
    if (headline.length > 115) fontSize = 42;
    if (headline.length > 145) fontSize = 38;

    ctx.font = isEnglish ? `bold ${fontSize}px sans-serif` : `bold ${fontSize}px "Hind Siliguri", sans-serif`;
    ctx.fillStyle = isEnglish ? '#0b1329' : '#7f1d1d';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';

    const lines = this.wrapText(ctx, headline, maxTextWidth);
    const lineHeight = Math.round(fontSize * (isEnglish ? 1.25 : 1.4));
    const totalTextHeight = lines.length * lineHeight;
    const startY = cardY + (cardH - totalTextHeight) / 2;

    lines.forEach((l, i) => {
      ctx.fillText(l, width / 2, startY + i * lineHeight);
    });
    ctx.restore();

    // E. Social Action Pills (y: 1720)
    ctx.save();
    const pillY = 1718;
    const leftPillW = isEnglish ? 460 : 330;
    const rightPillW = isEnglish ? 240 : 570;
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.beginPath();
    ctx.roundRect(40, pillY, leftPillW, 60, 30);
    ctx.fill();

    const cleanWebsite = (website || (isEnglish ? 'trendingnews.world' : 'bdnews.site')).toLowerCase();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 22px sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('🌐 ' + cleanWebsite, 75, pillY + 30);

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.roundRect(width - 40 - rightPillW, pillY, rightPillW, 60, 30);
    ctx.fill();

    ctx.fillStyle = '#0f172a';
    ctx.font = isEnglish ? 'bold 20px sans-serif' : 'bold 22px "Hind Siliguri", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(
      isEnglish ? '📰 Daily Editorial Desk' : '📰 তথ্যবহুল সংবাদ বিশ্লেষণ',
      width - 40 - rightPillW / 2,
      pillY + 30
    );

    // Follow Ribbon (y: 1800)
    const ribbonY = 1800;
    ctx.fillStyle = 'rgba(239, 68, 68, 0.2)';
    ctx.beginPath();
    ctx.roundRect(40, ribbonY, 1000, 60, 30);
    ctx.fill();
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#fca5a5';
    ctx.font = isEnglish ? 'bold 20px sans-serif' : 'bold 22px "Hind Siliguri", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(isEnglish ? '🌐 Trending News World • Editorial News Desk' : '🌐 BD News 24/7 • সম্পাদকীয় সংবাদ বিশ্লেষণ', width / 2, ribbonY + 30);
    ctx.restore();
  }
}
