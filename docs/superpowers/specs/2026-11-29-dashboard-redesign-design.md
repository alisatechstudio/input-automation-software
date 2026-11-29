# Dashboard Complete Redesign — Design Doc

Date: 2026-11-29
Status: Pending approval
Files in scope: `assets/dashboard.html`, `public/index.html`, `public/css/dashboard.css` (new)
Out of scope: `src/` (API/server code), dashboard JS *behavior* (only its visual hooks may change)

## Intent & Why

The dashboard is the operator console for the whole pipeline (RSS ingest → reel render →
Drive staging). It works but looks like a generic dark admin panel and squishes on
mobile. Goal: a modern, polished UI — current CSS tech, genuine motion, a layout that
is first-class on both laptop and phone.

## Goals

- Complete visual + layout redesign of the dashboard shell.
- "Latest CSS": nesting, `:has()`, `oklch()` color tokens, `@property`-animated accents,
  scroll-driven animation (progress bar), View Transitions for tab switches, container
  queries for the KPI grid — all progressive-enhancement (no feature hard-gates).
- Responsive: desktop = left icon-rail sidebar; mobile = fixed bottom tab bar + KPIs in
  a wrapping 2-column grid. Tables collapse to card lists under ~768px.
- Dark-only theme, but tokens defined so a light mode could be added later without a
  second pass. (User has not asked for light mode; not building it now.)

## Non-Goals

- No light/dark toggle in this pass.
- No changes to any `src/` TypeScript, API routes, or pipeline logic.
- No new npm dependencies (this is a static HTML/CSS/JS file).
- No rewrites of the JS functions' behavior.

## Constraints (the hard ones)

- **All element IDs referenced by the inline JS must survive verbatim**:
  `statArticlesCount`, `statRenderedCount`, `statDriveUploaded`, `statActiveSources`,
  `statTotalSources`, `dbStatusBadge`, `tabBtn-{sources,articles,studio,gdrive,diagnostics}`,
  `tabBadgeSources`, `tabBadgeArticles`, `tabContent-{...}` (same five), the five modal
  ids (`runModal`, `sourceModal`, `testFeedModal`, `dbModal`, `cronModal`), `toastContainer`,
  `btnRefresh`, `btnTriggerPipeline`, and every id the JS `getElementById`s (reconcile
  against the ~900-line inline script during the rewrite).
- **Inline `onclick` handlers and global functions stay** (`switchTab`, `showToast`,
  `openCronModal`, `executeInputRun`, etc.) — the JS block is preserved *functionally*.
- **Visual reach into the JS (settled, user-approved):** the literal `className` strings
  the JS assigns wholesale AND the palette classes inside its `innerHTML` templates may be
  rewritten to the new `oklch` token system, so dynamic content (source cards, article rows,
  gdrive folder rows, toasts, status pills/banners) adopts the same look as the shell.
  Functions named: `switchTab`, `loadSources`, `loadArticles`, `loadFolders`, `testDriveConnection`,
  `runStudioRender`, `loadStatus`, `showToast`. **No control flow, no behavior changes** —
  only the class strings on the visual elements those functions touch.
- **Two missing ids added (settled, user-approved):** `statCronSchedule` and
  `badgeCronStatus` are read by `loadStatus()` but were never in the markup, so the gdrive +
  diagnostics status sections silently never populated. Add both (a schedule span/dot inside
  the cron KPI card). This is a small *behavioral* fix: those sections will start updating.
  Noted explicitly in the commit message.
- Tailwind foundation is kept (compiled `public/css/tailwind.min.css` + CDN script).
  New custom CSS lives in a **new shared file `public/css/dashboard.css`**, linked by
  both copies, so `assets/dashboard.html` and `public/index.html` (served at `/`) stay
  visually identical with one source of truth for custom styles.
- **Standalone resolution (settled, my call):** both copies keep the identical absolute
  `<link href="/css/dashboard.css">`, matching the existing `/css/tailwind.min.css`.
  `public/` is the Express static root, so the served page resolves it; `assets/dashboard.html`
  is meant to be opened against the running server too (its data and API come from the server
  regardless). Offline `file://` rendering was never fully possible for either copy and stays
  out of scope. The two files are kept **byte-identical in markup and classes**.

## Approaches Considered

1. **Modern-Tailwind hybrid (chosen — user picked this).** Keep Tailwind utility
   foundation + JS/IDs; restructure layout (sidebar rail / bottom tab bar / bento KPIs /
   card-collapsed tables) and layer modern CSS + motion system. Best look-per-risk:
   the compiled Tailwind CSS keeps every utility class working, so the ~900 lines of JS
   that toggle `hidden`/`active` classes keep working.
2. Pure hand-rolled CSS (no Tailwind): the most cutting-edge stack, but every utility
   class in the file would need replacing — high risk of visual regressions and much
   larger diff. Rejected for this pass.
3. Surgical polish: same layout, new colors/animations only. Rejected — user asked for
   a complete redesign.

## The Design

### Layout shell

- **Desktop (≥1024px):** fixed left icon rail (64–72px wide, ~640px-tall safe area),
  glass panel, icons + tooltip labels (CSS `::after`, no JS). Top header stays sticky
  with brand, status badges, and actions (Refresh, Trigger Pipeline).
  KPI row becomes a bento: two wide cards + three compact, `grid-template-areas`.
- **Mobile (<1024px):** rail hidden; a fixed **bottom tab bar** (5 tabs, icon+label,
  safe-area-inset padding) replaces it. Header condenses: brand + two icon-only action
  buttons; KPIs in a 2-column wrapping grid; `padding-bottom` on body so content clears
  the bar.
- Tables (articles, sources): `@container` or media query at ~768px swaps the
  `<table>` row content into card-stack presentation via CSS-only reflow where
  possible; where table semantics matter, the table stays but scrolls horizontally in
  an `overflow-x` container (per-table wrapper) — cards are preferred, scroll is the
  guaranteed fallback.

### Motion & "latest CSS" system

- `@property --glow-hue` / accent variables for animated gradient accents on active tab
  and KPI hover.
- Scroll-driven progress bar under the header (`animation-timeline: scroll()`, guarded
  in `@supports` — degrades to static hairline).
- View Transitions API for tab panel swaps (`document.startViewTransition` wrapped in
  `try/catch`; plain class toggle remains the fallback).
- Staggered entrance: KPI cards and section headers fade/slide via
  `animation-timeline: view()` or simple keyframe + `animation-delay` cascade.
- `:has()` used for state styling: `body:has(.modal-open)` dims/locks the background;
  `.tab-button:has(#tabBadgeSources:not(:empty))` glows when a badge is non-zero.
- `oklch()` token set: `--bg`, `--surface`, `--card`, `--border`, `--text-*`,
  `--accent` (emerald), `--accent-2` (cyan); everything else consumes tokens.
- Micro-interactions: button press scale (`transform: scale(.97)` on `:active`),
  KPI lift + accent line (existing `.kpi-card` evolves into the token-based version),
  modal spring-in (cubic-bezier overshoot), toast slide, skeleton shimmer on table
  bodies while loading (JS adds `.skeleton` until data resolves — small JS tweak
  allowed for class toggles only).

### Modals

- All five keep their ids; panels get a shared `.modal-panel` treatment: backdrop blur,
  spring entrance, focus trap already absent — add `aria-modal`, `role="dialog"`, and
  Esc-to-close (small JS addition allowed since it's behavior-neutral polish).
- Max-widths preserved per modal; `max-h-[90vh]` scroll preserved on the cron modal.

### What's left to the builder (me, next)

- Exact icon set (inline SVG, no new dependency) for rail/bottom bar: sources,
  articles (list), studio (film), gdrive (drive), diagnostics (pulse).
- Final `grid-template-areas` for the KPI bento.
- Reconciling the complete ID inventory against the inline JS before committing to
  markup (read the full script block first; the known list above is not exhaustive).

## Verification

- `pnpm typecheck` + `pnpm build` (must stay green; no TS changes expected but the
  commit also carries any touched files).
- Manual: open served dashboard at laptop width (1440) and phone width (390) in DevTools;
  click through all 5 tabs, open all 5 modals, trigger a run, confirm toast + skeleton +
  tab badge behavior unchanged.
- Confirm `public/index.html` and `assets/dashboard.html` are byte-identical in markup+classes.
- Confirm the gDrive/diagnostics status sections now populate (the `statCronSchedule` /
  `badgeCronStatus` fix) — the one intentional behavior change in this pass.

## Push

Per AGENTS.md: after verification, stage only the touched HTML/CSS files (never
`assets/video/`, `.env`, `dist/`, `data/`), commit with a clear message ending in
`Co-Authored-By: Claude Code <noreply@anthropic.com>`, push `origin main`.
