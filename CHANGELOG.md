# Changelog

All notable releases of Nimbus are documented in this file.

## v1.4.0 — 2026-12-06
- **Career status model & derived unlogged days:** Added pure `dayStatus(date, now, goal, goalDays, config)` (`green`, `red`, `rest`, `unlogged`, `open`, `upcoming`, `outside`) in `src/domain/day-status.ts`. Unlogged is always derived (never stored), red is strictly a logged day below 75, goal start days created after cutoff are `outside`, past unlogged days break logged streaks and count as lost days in projections, and advice adjacency helpers never cite streaks or consecutive reds across unlogged gaps.
- **Daily Career cutoff & DST-safe clock:** Added optional `settings.careerCutoffTime` (`"18:00"`–`"23:00"`, default `"21:00"` via `app-config.ts`, backward-compatible in JSON backups) with a selector under **Settings → Career tracker**. Upgraded `TodayProvider` (`useClock`) to arm one DST-safe local boundary timeout (cutoff, then local midnight) plus `visibilitychange`/`focus` reconciliation with zero polling, a once-per-date calm cutoff toast with **Log day (L)**, updated Dashboard banner + **Streak at risk** indicator, and automatic late-entry flagging when logging today after cutoff.
- **Unified unlogged/open UI:** Updated JourneyBar day-by-day row (week-grouped for long goals, compact legend, `"X green, Y red, Z rest, W unlogged"` summary, zero horizontal overflow), Dashboard 7-day Career strip, Career page empty state, and History Career heatmap & day detail with consistent non-color glyphs and accessible `aria-label`s.
- **Green & Red Verdict Moments:** Extended `ScoreRevealGsap` with pure `verdictTier(score)` (`outstanding`, `emerald`, `close`, `reset`), GSAP green sparkle/ring/XP-flight/outstanding-sweep sequences (without touching `canvas-confetti`), calm red `"N points to go"` gap bracket + 200 ms hold + 12% vignette + 6 px drop-and-settle + **Comeback plan** row, replay guard (`shouldPlayVerdictAnimation`), full `full`/`subtle`/`off`/reduced-motion support, and quiet optional Web Audio verdict cues.
- **Tests:** Added comprehensive unit tests (including `TZ=Africa/Accra` and `TZ=America/New_York` DST boundary runs) and Playwright fake-clock (`page.clock`) cutoff + verdict E2E tests.

## v1.3.0 — 2026-12-06
- **Harbor & Sky visual restyle (with Ember streak card & Manrope typography):** Pure design-token and component-styling release with zero business-logic changes.
- **Typography & tokens:** Switched UI font to locally bundled `@fontsource/manrope` (`400–700`, removed `@fontsource/inter`), kept `@fontsource/jetbrains-mono` tabular numerals, updated favicon (`#1D63E0`) and `theme-color` metas (`#F3F7FB` / `#0A1220`), added CSS radius tokens (`12px` cards, `14px` heroes/dialogs/drawers, `10px` controls, `8px` pastel tiles, pill chips), and wired exact Harbor & Sky light/dark tokens with CSS-to-TS parity tests, expanded WCAG 2.2 AA contrast tests, and Machado deuteranopia/protanopia CIE Lab ΔE regression tests.
- **Dashboard heroes & pastel category tiles:** Restyled Money Today as the Harbor gradient hero (white text, `#E0ECFD` dimmed cents, white chips, compact Money streak chip, 7-bar white/35%-white mini chart), Career Streak as the Ember gradient hero (white flame, large streak counter, next milestone label), and added the Dashboard **Spending by category** card showing the current ISO week's top 6 categories as pastel tiles using existing weekly aggregation.
- **Components & visualizations:** Switched primary buttons to inverted ink style (`#16151F` light / `#F4F4FA` dark), restyled sidebar active indicator (cobalt) and XP bar (spark aqua), converted Journey Bar to thin vertical emerald ticks (`3px`/`2px` gap with `<3px` continuous fallback), added dimmed-cents support via NumberFlow `::part(fraction)` for large (`≥ 24px`) money figures, unified status pills via `StatusChip`, updated Score Gauge (rose `<75`, emerald `≥75`, visible `75` marker), heatmaps (no-spend sky, rest periwinkle), charts (75-point line in brand-as-text), Goal Complete backdrop (Harbor hero), ambient aurora, and confetti palette.

## v1.2.0 — 2026-12-06
- **Sticky sidebar:** Desktop navigation sidebar now stays pinned (`position: sticky`, full viewport height) while scrolling any page.
- **Closed-day edit lock (Money & Career):** Entries and drafts can be edited freely until a day is closed; once closed, Money and Career days are permanently read-only across the database, keyboard shortcuts, modals, Dashboard, Money, Career, and History.
- **Redesigned Money dashboard:** Rebuilt `MoneyPage` and `MoneyInsights` into a calm 12-column editorial layout featuring a single Hero Cashflow focal figure, inline Need/Want split bar, unified filterable Activity ledger, right-rail Guardrails & Wallet card, and right-rail Coach Note.
- **Per-period budgets (Day, Week, Month) with zero carryover:** Added Dexie v3 `budgets` table and backup/restore support. Daily budgets are set fresh each day and lock immediately once set; weekly and monthly budgets are editable for 2 days after setting and lock permanently from day 3 onward.
- **Lossless History ledger:** Added `HistoryDayLedger` and period budget cards across Day, Week, Month, and Year views so every entered Money and Career day (with expandable entries, budgets, search, and Year monthly breakdown) is always visible.

## v1.1.2 — 2026-12-05
- Pinned Node.js version (`26.13.1`) via `.nvmrc` and `package.json` `engines`, and documented `NODE_VERSION` for Cloudflare Pages in `README.md`.
- Added GitHub Actions CI workflow (`.github/workflows/ci.yml`) running `npm ci`, `npm test`, and `npm run build` on pushes and pull requests to `main`.
- Verified clean-checkout install, unit test, and production build reproducibility (`package-lock.json` committed).
- Added `CHANGELOG.md` and a `Releasing` guide in `README.md`.

## v1.1.1 — 2026-12-05
- Tightened once-ever confetti gating so only the exact four milestone events (`first_green`, `seven_greens`, `first_profit_week`, `goal_completion`) can trigger confetti, fixing a duplicate/repeat fire path in `GoalCompleteShowcase` and adding dedicated unit tests.
- Confirmed exact streak flame tiers (`1–2`, `3–6`, `7–13`, `14+`) with boundary tests and simplified `CoachNoteCard` to a pure staggered fade with immediate full-DOM text availability.
- Added Firefox and WebKit Playwright projects (`npm run test:e2e:all`) and explicit uncached HTTP `200` assertions for all five production security headers on every route.
- Audited production dependencies (`npm audit --omit=dev`: 0 vulnerabilities) and added Third-party licenses and Go-live checklist sections to `README.md`.

## v1.1.0 — 2026-12-05
- **Delight Pass (Stages A–C):** Added shared motion system (`full` / `subtle` / `off` + OS `prefers-reduced-motion` clamping), `@number-flow/react` tabular numerals, subtle ambient aurora, interactive card depth, View Transitions for theme switch and route slides, and lazy-loaded `cmdk` Command Palette (`Ctrl/Cmd+K`).
- Added lazy-loaded GSAP (`Flip` + `DrawSVGPlugin`) signature moments: Quick-Add save flight, skippable Close Day ritual, skippable Career Score Reveal, Journey progress bar, Milestone StreakFlame, XP/badge toasts, and Goal Completion showcase.
- Polished heatmaps, charts, Daily Cap ring, empty states, Coach Note card, starter checklist, and opt-in Web Audio cues (off by default).
- Added Playwright headless-Chromium E2E + CSP + CLS test suite and disabled small-font base64 inlining (`assetsInlineLimit: 0`) so strict `font-src 'self'` CSP holds in production while reducing initial route bundle size below `v1.0.0`.

## v1.0.1 — 2026-12-05
- Added static-host SPA fallbacks and strict production security headers/CSP (`public/_headers`, `public/_redirects`, `vercel.json`, and `vite.config.ts` preview headers).
- Added `robots` `noindex` meta tag and deployment/privacy documentation in `README.md`.

## v1.0.0 — 2026-12-05
- Initial complete release across Milestones 1–6: Money Tracker (5-second quick-add, Wallet Check reconciliation, cap ring, currency lock, leak detection), Career Goal Tracker (deterministic 4-pillar scoring, draft autosave, Journey bar, rest tokens, pace projections), rule-based Coach Note Advice Engine (24 rules × 4 variants), History (heatmaps, charts, summaries, Day Detail Drawer), Progression (XP, 5 levels, 6 badges, starter week), atomic JSON backup/restore, persistent storage request, midnight rollover, WCAG 2.2 AA contrast tests, route code-splitting, and `README.md`.
