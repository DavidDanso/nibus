# Changelog

All notable releases of Nimbus are documented in this file.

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
