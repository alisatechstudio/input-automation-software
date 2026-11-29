# Dashboard Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Complete visual + layout redesign of the dashboard (shell, motion, responsive) per the approved spec, with the two HTML copies kept byte-identical and all JS behavior preserved.

**Architecture:** One new shared stylesheet `public/css/dashboard.css` (oklch tokens, motion system) layered on top of the existing compiled Tailwind. `assets/dashboard.html` is rebuilt first (shell + JS visual strings + the two missing cron ids); `public/index.html` is then made a byte copy so both copies stay in sync forever. No TypeScript, no new dependencies.

**Tech Stack:** Vanilla HTML/CSS/JS in two single-file pages; CSS nesting, `oklch()`, `@property`, container queries, View Transitions API, scroll-driven animations, `:has()` — all progressive-enhancement.

**Spec:** `docs/superpowers/specs/2026-11-29-dashboard-redesign-design.md`

## Global Constraints

- Every element ID referenced by the inline JS must survive verbatim; additionally ADD `statCronSchedule` and `badgeCronStatus` (the `loadStatus` fix).
- JS changes are visual-only: literal `className` strings and palette classes inside `innerHTML` templates. No control flow, no behavior changes.
- Tailwind foundation stays (compiled `public/css/tailwind.min.css` + CDN script). New CSS goes ONLY in `public/css/dashboard.css`.
- Dark-only theme; color defined as `oklch()` tokens on `:root` so a light mode can be added later.
- All new effects are guarded: `@supports` for scroll-driven, `try/catch` for View Transitions, `:has()` states are optional enhancements.
- Zero new npm dependencies. No `src/` changes.
- Both HTML copies byte-identical in markup + classes, both linking `/css/tailwind.min.css` and `/css/dashboard.css` (absolute paths, matching existing style).
- Never stage/commit `.env`, `dist/`, `data/`, `assets/video/`.
- Final commit message ends with `Co-Authored-By: Claude Code <noreply@anthropic.com>`; push `origin main`.

## Review Focus

- **Skeleton never cleared:** if a fetch fails or resolves late, the `.skeleton` shimmer on table bodies must still be removed — check both success and error paths remove it.
- **Old-browser fallback:** on a browser without `animation-timeline: scroll()` or View Transitions, the page must behave exactly as the static hairline / plain class toggle (no JS throw, no stuck transition).
- **Mobile overlap:** at 390px the fixed bottom tab bar must not cover the last row of content — body/`main` needs the padding-bottom clearing it incl. `env(safe-area-inset-bottom)`; verify on the Articles tab (longest scroll).
- **Modal open state:** opening a modal dims/locks the background (`body:has(.modal-open)`) and Esc closes it; with `:has()` unsupported the modal still works (the `:has()` effect just no-ops).
- **Copy drift:** after any task, `diff assets/dashboard.html public/index.html` must be empty — any edit to one copy without the other fails the task.

---

### Task 1: `public/css/dashboard.css` — token + motion system

**Files:**
- Create: `public/css/dashboard.css`
- Reference (do not modify): `public/css/tailwind.min.css`

**Interfaces:**
- Produces: the class vocabulary later tasks use — `.rail`, `.rail-btn`, `.bottom-bar`, `.bottom-tab`, `.kpi-grid`, `.kpi-card`, `.modal-panel`, `.modal-backdrop`, `.skeleton`, `.toast`, `.table-scroll`, `.card-row`, `.progress-bar`, `.tab-button`, `.badge-glow`, plus `:root` oklch tokens (`--bg`, `--surface`, `--card`, `--border`, `--text-*`, `--accent`, `--accent-2`).
- Consumes: compiled Tailwind utilities already in the markup.

- [ ] **Step 1: Write the token layer**

`:root` oklch token set (dark palette: deep navy base ~`#080c14`, card ~`#131e33` equivalent in oklch; emerald accent + cyan secondary, kept close to the current brand so existing accents don't clash), plus base `body` background/scrollbar, `:root` safe-area padding tokens for the bottom bar.

- [ ] **Step 2: Write the shell + layout styles**

In one nested CSS file (CSS nesting enabled): `.rail` (fixed left, 64–72px, glass panel, `::after` tooltip labels on hover), `.bottom-bar` (fixed bottom, safe-area padding, hidden ≥1024px), `.rail` hidden <1024px, `.kpi-grid` bento via `grid-template-areas` (desktop) collapsing to 2-col grid (mobile), `.table-scroll` (overflow-x wrapper) + `.card-row` presentation under ~768px, `.modal-panel`/`.modal-backdrop` (backdrop blur, spring entrance), `.toast` slide, `.progress-bar` (static hairline default; `animation-timeline: scroll()` inside `@supports`).

- [ ] **Step 3: Write the motion + state layer**

`@property --glow-hue` accent animation for active tab / KPI hover; staggered entrance keyframes (`animation-delay` cascade) for KPI cards and section headers; `:has()` states: `body:has(.modal-open)` dim + overflow lock, `.tab-button:has(#tabBadgeSources:not(:empty))` / `#tabBadgeArticles` badge glow; button `:active` press scale; `.skeleton` shimmer keyframes; View Transitions CSS (`::view-transition-*` for tab panels). No hard gates on any of it.

- [ ] **Step 4: Verify the CSS stands alone**

Run: `pnpm build` — must stay green (the CSS is not part of the TS build; this only proves nothing else broke). The CSS cannot be visually checked in isolation — it needs the Task 2 markup to resolve against, so confirm parsing/layout in Task 2 Step 4 when the served page is opened. A dead selector (a class here that Task 2/3 markup never emits) is a bug; flag any.
Commit: `feat(dashboard): add token-based dashboard.css with motion system`

### Task 2: Rebuild `assets/dashboard.html` shell

**Files:**
- Modify: `assets/dashboard.html` (whole markup + script restructure)
- Link: `public/css/dashboard.css` after `public/css/tailwind.min.css`

**Interfaces:**
- Consumes: all Task 1 classes/tokens.
- Produces: every id from the Global Constraints list + `statCronSchedule`, `badgeCronStatus` (a schedule span + status dot inside the cron KPI card); `.modal-open` toggled on `<body>` (added when any modal opens, removed when it closes) — the same element the CSS `body:has(.modal-open)` rule and the Task 3 JS fallback both key off; `switchTab()` and global onclick handlers with unchanged signatures.

- [ ] **Step 1: Inventory the JS contract before touching markup**

Run: `grep -o "getElementById('[^']*')" assets/dashboard.html | sort -u` and skim the full inline script. Confirm every id is in the markup or on the add-list. Any id that would be dropped → stop and reconcile.
Expected: ~100 ids, all present; only `statCronSchedule`/`badgeCronStatus` missing.

- [ ] **Step 2: Restructure the shell markup**

Header (sticky, condenses to icon-only actions <1024px); left `.rail` with the five tab icons (inline SVG, no new dependency); fixed `.bottom-bar` for mobile (same five tabs, icon+label); KPI row → `.kpi-grid` bento (two wide + three compact via grid areas; cron card carries the two new ids); wrap the articles table and the source list in `.table-scroll`; add `.card-row` presentation hooks on table rows; modals: add `role="dialog"`, `aria-modal="true"`, `aria-labelledby` to all five, keep existing ids/max-widths.

- [ ] **Step 3: Wire CSS link + body classes**

`<link rel="stylesheet" href="/css/dashboard.css">` after the tailwind link. `<body>` gains `class="modal-closed"` (toggled `modal-open` by JS). Confirm skeleton hooks: `articlesTableBody` starts with a `.skeleton` row removed on data resolve.

- [ ] **Step 4: Manual check**

Start the server (`pnpm dev` in a background task or `npm start` after build) and open at 1440px and 390px: all five tabs switch, rail visible ≥1024px, bottom bar visible <1024px, KPI bento collapses to 2-col, no JS console errors, all ids present (`document.getElementById` spot-checks in DevTools for the two new ones).
Commit: `feat(dashboard): rebuild shell with icon rail, bottom tab bar, bento KPIs`

### Task 3: JS visual reach in `assets/dashboard.html`

**Files:**
- Modify: `assets/dashboard.html` (inline script — className strings + innerHTML palette classes only)

**Interfaces:**
- Consumes: Task 2 markup + Task 1 class vocabulary.
- Produces: `switchTab(name)` (now View-Transition-wrapped, plain class-toggle fallback), skeleton toggles on `loadArticles`/`loadSources`/`loadFolders`, all dynamic content rendered in the oklch token palette.

- [ ] **Step 1: `switchTab`**

Rewrite the five `tabBtn-*` active/inactive className strings to the new vocabulary. Wrap the panel swap in `document.startViewTransition` with `try/catch`; unsupported → plain `hidden`/class toggle. Behavior (which panel shows, active class) unchanged.

- [ ] **Step 2: Dynamic content templates**

In `loadSources`, `loadArticles`, `loadFolders`, `showToast`: replace legacy `emerald-*`/`slate-*`/`cyan-*` utility classes inside the `innerHTML` template strings with the new token-based classes from dashboard.css. Text content, event wiring, and logic untouched.

- [ ] **Step 3: Status/pill rewrites + skeleton**

`testDriveConnection` (banner/icon/title/msg classes), `runStudioRender` (`studioStatusPill`), `loadStatus` (db/drive badges + the two now-existing `statCronSchedule`/`badgeCronStatus` — these now write real values, the intentional behavior fix). Add `.skeleton` on table bodies before fetch, removed in both success and error paths (Global Constraint — Review Focus #1).

- [ ] **Step 4: Manual check**

Reload at 1440px: source cards, article rows, gdrive folder rows, toasts all in the new palette; tab badges glow; trigger a run and confirm progress + log render; open each modal, Esc closes, backdrop dims. 390px: bottom bar taps switch tabs.
Commit: `feat(dashboard): extend redesign into dynamic JS class strings, fix cron status ids`

### Task 4: Sync `public/index.html`

**Files:**
- Modify: `public/index.html` (full replace with `assets/dashboard.html`)

- [ ] **Step 1: Byte-copy**

`cp assets/dashboard.html public/index.html`
Run: `diff assets/dashboard.html public/index.html` → empty output.
Commit: `chore(dashboard): sync public/index.html with redesigned assets copy`

### Task 5: Final verification + push

**Files:** none new; stage the two HTML files + `public/css/dashboard.css` + the two `docs/superpowers/` files (spec + plan).

- [ ] **Step 1: Typecheck + build**

Run: `pnpm typecheck` and `pnpm build` — both green.
- [ ] **Step 2: Full manual pass (Review Focus sweep)**

At 1440px and 390px: 5 tabs, 5 modals (+Esc, +backdrop), run trigger, toast, skeleton clears on success AND on a failed fetch (kill the API mid-load once), scroll on Articles tab clears the bottom bar. Old-browser fallbacks: disable View Transitions + scroll timelines in DevTools (or test in a browser without them) — no throws, static hairline, plain tab toggle.
- [ ] **Step 3: Commit + push**

```bash
git add public/index.html assets/dashboard.html public/css/dashboard.css docs/superpowers/
git commit -m "feat(dashboard): complete redesign — modern CSS, motion, responsive shell

Co-Authored-By: Claude Code <noreply@anthropic.com>"
git push origin main
```

Never stage `assets/video/`, `.env`, `dist/`, `data/`. Push triggers the Vercel deploy.
