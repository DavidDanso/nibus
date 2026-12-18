# Nimbus

Nimbus is a local-first, desktop-first web application combining two focused daily systems:

1. **Money Tracker** — Log expenses and income in ~5 seconds during the day, reconcile with an evening Wallet Check (cash + mobile money), separate Savings from loss, detect repeated small spending leaks, and review clear profit/loss across Day, Week, Month, and Year views.
2. **Career Goal Tracker (Understanding Log v2 + AI Quiz v3)** — Set a target role (e.g., Cloud Engineer), deadline, and core skill tags. Log each studied topic via blind Step Cards, rate true understanding on a `1–5` dial, and complete a closed-book **AI check** (powered by Gemini via a private AWS Lambda proxy) blending `35%` self-grade + `65%` quiz score (`75+` = emerald day, `<75` or gate-held at `74` = crimson day), with Open Questions, 3-day and 10-day recall checks, separate Weekly Job-Hunt Targets, a segmented Journey Bar, rest tokens, pace projections, and calm, data-backed Coach Notes.

---

## Quick Start

### Prerequisites
- Node.js 20+ and npm 10+

### Install, Run, Test & Build

```bash
# Install dependencies
npm install

# Start local development server (http://localhost:5173)
npm run dev

# Run all unit tests (Vitest)
npm test

# Type-check and create production build (dist/)
npm run build

# Preview production build locally
npm run preview

# Run headless Chromium E2E & CSP tests (Playwright against preview)
npm run test:e2e

# Run cross-browser baseline + delight E2E across Chromium, Firefox, and WebKit
npm run test:e2e:all
```

---

## Folder Structure

```text
nimbus/
├── public/                     # Static assets (favicon.svg, favicon.ico)
├── src/
│   ├── config/
│   │   └── app-config.ts       # Single editable home for all tunable constants
│   ├── domain/                 # 100% pure TypeScript logic (no React/Dexie imports)
│   │   ├── types.ts            # Core interfaces & enums
│   │   ├── dates.ts            # Local YYYY-MM-DD math, ISO weeks, edit windows
│   │   ├── midnight.ts         # Local midnight rollover helpers
│   │   ├── money-math.ts       # Exact integer minor-unit currency arithmetic
│   │   ├── currencies.ts       # 8 supported currencies, formatting, 60d/30d lock
│   │   ├── money.ts            # Day Result, Wallet Check, aggregates, leaks, streaks
│   │   ├── scoring.ts          # Legacy v1 SCORING_CONFIG + 4-pillar evaluator (read-only for old days)
│   │   ├── scoring-v2.ts       # Understanding Log v2 formulas, gate, sealing, skill mastery
│   │   ├── learning.ts         # Open questions, 3/10-day re-rates, calibration & weekly job-hunt targets
│   │   ├── day-status.ts       # Pure dayStatus, cutoff math, verdictTier, comeback plan
│   │   ├── career.ts           # Journey bar, projection, at-risk, rest tokens, streaks
│   │   ├── advice.ts           # Rule-based Coach Note engine (30 rules × 4 variants)
│   │   ├── history.ts          # Calendar grids, heatmap status mappers, chart builders
│   │   ├── progression.ts      # Idempotent XP, 5 levels, 6 badges, starter week, reminders
│   │   ├── backup-schema.ts    # Backup payload builder & zero-dependency JSON validator
│   │   ├── contrast.ts         # WCAG 2.2 AA contrast calculator & theme color tokens
│   │   ├── demo-data.ts        # Dev-only 45-day realistic dataset generator
│   │   └── __tests__/          # Vitest unit & Dexie migration/rollback test suites
│   ├── db/                     # Dexie IndexedDB schema, actions, range queries & backup
│   ├── hooks/                  # Theme, keyboard shortcuts, midnight clock, sound, storage
│   ├── components/             # Layout shell, UI primitives, Money, Career, Advice, History
│   └── pages/                  # Lazy-loaded route pages (Dashboard, Money, Career, History, Settings, Onboarding)
```

---

## Where Tunable Constants Live

No magic numbers are hidden inside logic. Tune every threshold in two places:

- **[src/config/app-config.ts](src/config/app-config.ts)**:
  - Currency lock windows (`60` days initial, `30` days subsequent)
  - Late-entry edit windows (`14` days Money, `7` days Career)
  - Daily Career cutoff (`careerCutoff`: default `"21:00"`, allowed Settings range `"18:00"`–`"23:00"` in 30-min steps; persisted as optional `settings.careerCutoffTime`)
  - Understanding Log v2 (`understandingLog`: rating shares `0/25/60/90/100%`, word/minute/entry limits, `25%` standard gate / `30m` strict gate, `74` gate cap, `sealAfterSave: true`, `[3, 10]` re-rate intervals, `0.5` calibration threshold, `"Get unstuck"` clipboard template) and `weeklyTargets` defaults (`5/3/2/1/2/1`)
  - Default greens ratio (`1.0` — automatic days until deadline), daily target hours (`4`), rest tokens/week (`1`)
  - Daily spending cap ring thresholds (`75%` amber, `100%` crimson)
  - Per-currency Money Leak ceilings & minimum count (`3` small expenses/week)
  - Advice thresholds (`35%` Want share, `10%` savings share, `3` no-pipeline days, `[14, 7, 3]` streak milestones) and rule priority orders
  - Period advice catch-up caps (`8` weeks, `3` months, `1` year)
  - Backup reminder interval (`7` days default, configurable in Settings to `7` / `14` / `30` days)
  - XP awards, 5-level thresholds (`Foundation` → `Architect`), and 6-badge thresholds
- **[src/domain/scoring.ts](src/domain/scoring.ts)** (`SCORING_CONFIG`, also re-exported from `app-config.ts`):
  - Green day threshold (`75`), pillar maximums (`40 / 25 / 20 / 15`), mode weights (`Build 1.0`, `Practice 0.9`, `Study 0.5`), pipeline action points & cap (`20`), specificity weights, tech keyword dictionary, and outcome verb list.

---

## How Career Scoring Works (Understanding Log v2)

Every logged career day is scored deterministically from **0 to 100** with zero AI or external APIs. **75 or above** earns an emerald (green) day that fills one segment of your Journey Bar; **below 75** records a crimson (red) day without removing any existing greens. A green day measures **understanding**, not hours spent.

### 1. Rating Scale & Effective Rating
Each learning entry records a skill tag, topic (`3–60` chars), rating (`1–5`), duration (`1–600m`, accepting `"1h 30"`), and a rating-specific follow-up:

| Rating | Label | Meaning | Counted Time Share | Follow-up Requirement |
| :---: | :--- | :--- | :---: | :--- |
| **1** | Lost | "I could not follow it." | `0%` | `"What is unclear?"` (`4+` words, or `"I can't tell yet"` chip) → creates an Open Question |
| **2** | Foggy | "I recognise it but cannot explain it." | `25%` | `"What is unclear?"` (`4+` words, or `"I can't tell yet"` chip) → creates an Open Question |
| **3** | With notes | "I can explain it using my notes." | `60%` | None |
| **4** | No notes | "I can explain it from memory." | `90%` | One-sentence explanation (`8+` words) — without it, effective rating drops to `3` |
| **5** | Hands-on | "I did it without a guide and can show proof." | `100%` | `8+` word explanation **and** proof link or note — missing proof drops to `4`, missing explanation drops to `3` |

### 2. Formula, Understanding Gate & Blind Sealing
- **Quality minutes & Learning grade:** `qualityMinutes = sum(minutes × countedShare)`, `learningGrade = floor(min(qualityMinutes / dailyTargetMinutes, 1) × 100)` (always rounded **down** using exact integer math so `74.5` stays `74`).
- **Understanding Gate (`settings.guardMode`, default `standard`):** Holds `finalScore` at **`74` (crimson)** if **either**:
  - **(a)** entries with effective rating `<= 2` make up `>= 25%` of total minutes today, **or**
  - **(b)** any entry linked to a focus topic from yesterday has effective rating `<= 2`.
  - In **`strict`** mode (Settings → Career tracker), the gate also holds if any single weak entry (`<= 2`) took `30+` minutes.
- **Blind rating & sealing (`sealAfterSave: true`):** While filling the Step Cards modal, no day score, learning grade, quality minutes, or green/red verdict is shown until you press **Save day**. After saving, the day is **sealed**: you can only lower ratings, trim minutes, or delete entries — raising a rating happens only via later re-rates or re-studying on a future day.

### 3. Open Questions, 3/10-Day Re-Rates & Weekly Job-Hunt Targets
- **Open Questions (`db.openQuestions`):** Created automatically for every entry with effective rating `<= 2` (one per normalized topic key) and resolved automatically when a later entry for the same topic reaches effective rating `>= 3`. Questions open for `3+` days are marked **Stuck** and offer a one-click **Get unstuck** button that copies a structured prompt to your clipboard (zero API calls).
- **3-Day & 10-Day Re-Rates (`db.reRates`):** Saving an effective `4` or `5` schedules recall checks `3` and `10` days later on the Dashboard and Career **Learning memory** panel (`Yes (without notes)` keeps it banked; `Mostly (need a nudge)` marks it Shaky; `No` removes it from Banked and opens a `"Re-learn: <topic>"` Open Question). Re-rates never change past day scores or XP, and the last 10 completed checks compute your **self-rating calibration** gap.
- **Weekly Job-Hunt Targets (`db.pipelineLogs`):** Hiring pipeline actions (applications, outreach, GitHub/portfolio publish, CV/LinkedIn update, interview prep, public content post) are tracked independently across each ISO week (Monday–Sunday) via the wrap-up drawer or the Career card's quick `+ Log a job-hunt action` control. Editable in **Settings → Career tracker** (defaults `5 / 3 / 2 / 1 / 2 / 1`) and never affect your daily understanding grade.

### 4. Legacy v1 Compatibility
Days saved before `v1.5.0` keep `scoringVersion: 1` (Dexie v3 → v4 migration preserves all fields untouched), render their original 4-pillar breakdown in History and Career, and have their legacy `pipelineActions` counted automatically inside weekly job-hunt progress and mixed v1+v2 period summaries. Older JSON backups (v1 and v2 schema) import cleanly without requiring the new tables or settings fields.

### Career Day Status Model & Daily Cutoff

Every calendar date for a Career goal is classified purely from local clock time and saved logs via `dayStatus(date, now, goal, goalDays, config)` in [src/domain/day-status.ts](src/domain/day-status.ts). **`unlogged` is always derived, never stored in IndexedDB.**

| Status | Meaning | Counted in Journey / Streak / Projection? |
| :--- | :--- | :--- |
| **`green`** | Logged day with score **`75–100`** (day's own score, never relative improvement) | Fills 1 emerald segment; grows logged streak |
| **`red`** | **Logged** day with score **`0–74`** (never an unlogged day) | Shown in reds count & day row; never removes greens; grows logged streak |
| **`rest`** | Logged day using a weekly rest token | Neither green nor red; counts as a logged day preserving streak without inflating work-day count |
| **`unlogged`** | Past day with no log, or today from the daily cutoff onward with no log | Never fills a segment and never counted in reds; past unlogged days break streak and reduce remaining days; recoverable as a late entry within the 7-day window (and today until local midnight) |
| **`open`** | Today with no log strictly before the daily cutoff (e.g. `20:59:59` for a `21:00` cutoff) | Does not break streak; stays loggable as an on-time entry until cutoff |
| **`upcoming`** | Future date after today within the goal range | Not counted yet |
| **`outside`** | Before `goal.startDate`, after `goal.completedAt`, or `goal.startDate` when the goal was created at/after that day's cutoff | Never counted |

- **Daily cutoff setting:** Configure **Settings → Career tracker → Daily career cutoff time** (`settings.careerCutoffTime`, default `"21:00"`, selectable from `"18:00"` to `"23:00"`). Older JSON backups omitting `careerCutoffTime` import cleanly and fall back to `"21:00"`.
- **How the cutoff timer works (and its browser limitation):** The cutoff is evaluated whenever the app is open or reopened; **it cannot wake a closed browser** (no service workers or push notifications). While Nimbus is open, `TodayProvider` arms **one** DST-safe timeout for the next local boundary (today's cutoff, then local midnight) and reconciles on `visibilitychange` and `focus`. When the cutoff passes while open, Nimbus displays one calm toast per date (`"Today is now unlogged. Log it before midnight to recover it."` with a **Log day (L)** button); opening after the cutoff shows the same message on the Dashboard banner and marks any active streak as **Streak at risk** until midnight.
- **Advice & unlogged gaps:** Existing Coach Note advice rules operate on logged days only and stop at unlogged calendar gaps so streak or consecutive-red rules never cite across missing days.

### Green & Red Verdict Tiers

Logging a Career day for the first time (or flipping a result between green and red) plays a skippable verdict moment inside `ScoreRevealGsap` (`Skip` button, `Esc`, `Enter`), after data is already saved to IndexedDB. Plain non-flipping edits and revisits display a static verdict card; rest-token days show only a calm tick; unlogged days have no animation.

| Tier | Score Range | Stamp | `full` motion | `subtle` motion | `off` / Reduced motion |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`outstanding`** | `90–100` | `Outstanding day` | Gauge crosses 75 with notch flash + emerald bloom, 2 ring pulses, 1.25× heavy stamp + 36 GSAP sparkles, `+N XP` flight to sidebar XP bar, card highlight sweep | 500 ms stamp fade + scale | Static verdict card |
| **`emerald`** | `75–89` | `Emerald day` | Same as above with 24 GSAP sparkles (no card sweep) | 500 ms stamp fade + scale | Static verdict card |
| **`close`** | `60–74` | `So close` | Gauge decelerates short of 75 + 200 ms hold + `"N points to go"` gap bracket, 12% soft vignette, 1 rose ring pulse, 6 px drop-and-settle stamp (no shake/rotation), **Comeback plan** row | 500 ms stamp fade + scale + static Comeback plan | Static verdict card + gap label + Comeback plan |
| **`reset`** | `0–59` | `Reset day` | Same calm sequence as `close` ending with **Comeback plan** row | 500 ms stamp fade + scale + static Comeback plan | Static verdict card + gap label + Comeback plan |

`canvas-confetti` remains strictly reserved for the four once-ever milestones (`first_green`, `seven_greens`, `first_profit_week`, `goal_completion`). Optional Web Audio feedback (off by default in Settings) adds a quiet rising two-note chime for green verdicts and a soft low thump for red verdicts.

---

## Keyboard Shortcuts

Press **`?`** anywhere in the app to open the shortcut reference:
- **`Ctrl/Cmd + K`** — Open command palette (navigate, log entries, jump to History date, toggle theme/motion, export backup)
- **`E`** — Log new expense (~5 seconds: amount → Tab → arrows to pick category → Enter)
- **`I`** — Log new income
- **`C`** — Close the day (with optional Wallet Check & no-spend option)
- **`L`** — Log career day
- **`G`** — Go to Career
- **`H`** — Go to History

---

## Motion and Design System

Nimbus is tuned to feel calm, tactile, and alive without blocking keyboard workflows or adding heavy runtime dependencies.

### Libraries & Why No Three.js
- **Framer Motion** (`framer-motion`): Component-level enter/exit, layout glides (`layoutId` on sidebar active pill, command palette highlight, heatmap selection ring), hover, press, and tiny particle sparkles (capped at ≤ 12 particles).
- **GSAP + `@gsap/react`** (`gsap` `3.15.1` and `@gsap/react` `2.1.2`, pinned exact versions): Sequenced timelines (`CloseDayRitual`, `ScoreRevealGsap`, `GoalCompleteShowcase`), `Flip` amount flight from Quick-Add into Money Today, and `DrawSVGPlugin` stroke drawing. Loaded **lazily** in its own async chunk (`vendor-gsap`) on first use or browser idle so it never blocks initial paint.
- **NumberFlow** (`@number-flow/react`, MIT): Digit-by-digit tabular monospace rolling for money amounts, scores, percentages, and counts. Money stays in integer minor units and converts only at the final `Intl` formatting step; falls back to plain text at Motion `off`.
- **Command Palette** (`cmdk`): Lazy-loaded (`vendor-cmdk`) glassy `Ctrl/Cmd + K` palette.
- **Confetti** (`canvas-confetti`): Lazy-loaded (`vendor-confetti`), restricted to the 4 once-ever milestones, normalized to the earning element's bounding rect, capped at ≤ 80 particles with low gravity, and disabled outside Motion `full`.
- **View Transitions API**: Used with progressive enhancement for route cross-fade + 8 px slide and circular theme-switch reveals from the toggle button (with graceful fallback when unsupported or Motion `off`).
- **Why no Three.js / React Three Fiber / Lottie / Rive / tsparticles:** A 3D scene or heavy canvas particle engine would add hundreds of KB gzipped, drain laptop battery, require WebGL fallbacks, and make a daily utility app slower rather than better. If a 3D celebration is ever wanted later, it should be a single lazy-loaded scene reserved strictly for Goal Completion.

### Harbor & Sky Design System
- **Typography:** Local `@fontsource/manrope` (weights `400`, `500`, `600`, `700`) for UI text and `@fontsource/jetbrains-mono` (`400`, `500`, `600`, tabular numerals) for all money, score, percentage, and date numerals. Zero external font requests (`assetsInlineLimit: 0` + strict `font-src 'self'` CSP).
- **Radius scale:** Cards `12px` (`--radius-card`), hero cards `14px` (`--radius-hero`), buttons & inputs `10px` (`--radius-control`), category pastel tiles `8px` (`--radius-tile`), status chips fully rounded (`--radius-chip`), dialogs & drawers `14px` (`--radius-dialog`).
- **Color tokens (CSS ↔ TypeScript parity verified by `src/domain/__tests__/contrast.test.ts`):**
  - **Light theme:** canvas `#F3F7FB`, sidebar `#E8EFF6`, surface `#FFFFFF`, elevated `#FFFFFF`, border `#DCE5EF`, text `#0E1B2E`, muted `#51627A`, brand fill/focus `#1D63E0`, brand text `#1A56C4`, ink primary button `#16151F` / `#FFFFFF` (hover `#282736`), inactive track `#E5ECF4`, spark aqua `#0A7FA3`, emerald `#0B7F58`, rose `#C9254A`, amber fill `#C77A00` / text `#9A5B00` (chips `#8A5200`).
  - **Dark theme:** canvas `#0A1220`, sidebar `#070D18`, surface `#121C2F`, elevated `#1A2640`, border `#26344F`, text `#EAF1FA`, muted `#9DB0C9`, brand fill/text/focus `#7DB2FF` (`#2F6FE0` when holding white text), inverted ink primary button `#F4F4FA` / `#16151F`, inactive track `#26344F`, spark aqua `#35C9E8`, emerald `#6EEBB8`, rose `#EE5575` (chip text `#F27C95`), amber `#F2B544`.
  - **Status chips & pastel tiles:** Soft-tinted pills (`StatusChip`) for deltas, Emerald/Crimson verdicts, cap status, Rest day, and Coach Note tones (dark tints computed directly from `#121C2F` in `src/domain/contrast.ts`). Dashboard weekly spending top-6 categories render in six pastel tiles (`sky`, `aqua`, `periwinkle`, `mist`, `sand`, `blush`).
  - **CVD & contrast guardrails:** Automated WCAG 2.2 AA contrast tests cover every surface/text/chip/tile/category/hero pair in both themes, plus Machado et al. (2009) deuteranopia & protanopia CIE Lab ΔE regression tests (`≥ 15` light, `≥ 20` dark) alongside non-color heatmap glyphs and ARIA labels.
- **Hero gradient & text rules:**
  - **Harbor hero** (`Money Today`, `GoalCompleteShowcase` backdrop): `linear-gradient(135deg, #0B3D91 0%, #1D63E0 55%, #2E86F0 100%)` with white text. Small text sits on stops 1–2 (`≥ 4.5:1`); large numerals (`≥ 24px`) or text inside white pills (`#FFFFFF` with `#0A7550` emerald or `#1A56C4` brand text) may span stop 3 (`≥ 3:1`). Dimmed cents on Harbor use `#E0ECFD` (`≥ 3:1` across all three stops).
  - **Ember hero** (`Career Streak`, milestone & level-up cards): `linear-gradient(160deg, #8F2F0A 0%, #C94A14 60%, #E8662B 100%)` with white flame icon and white text (same contrast rule across stops 1–3; action pills use white background with `#8F2F0A` text).
  - Both gradients are identical in light and dark mode and remain completely static at `subtle` and `off` motion levels.

### Shared Tokens & Ownership Rule
- **Single source of truth:** All durations, easing curves, spring presets, particle caps, and celebration palette values live in **[src/motion/tokens.ts](src/motion/tokens.ts)** (`MOTION_DURATIONS`, `MOTION_EASINGS`, `MOTION_SPRINGS`, `MOTION_LIMITS`). Surface, elevation (`--shadow-xs` → `--shadow-lg`), and subtle gradient tokens live in **[src/index.css](src/index.css)** and are contrast-audited by `src/domain/__tests__/contrast.test.ts`.
- **Strict ownership rule:** Framer Motion owns component enter/exit, layout transitions, hover, and press. GSAP owns sequenced timelines, Flip flights, and DrawSVG drawing. **Never animate the same CSS property on the same DOM element with both libraries.**
- **Compositor-only & zero CLS:** Animate only `transform`, `opacity`, and `filter` (never layout properties like `width`, `height`, `top`, `left`). Use `will-change` only during active pointer interaction and clear it immediately on leave.

### Motion Levels (`full`, `subtle`, `off`)
Controlled in **Settings → Appearance → Motion** (`settings.motionLevel`, optional in backups, defaults to `full`) and resolved via `resolveEffectiveMotionLevel(userSetting, osPrefersReduced)` in **[src/motion/motion-logic.ts](src/motion/motion-logic.ts)**:
- **`full`:** Everything enabled — ambient aurora (emerald/neutral/amber, never crimson), card spotlight + ≤ 3° tilt (fine pointers only), Flip save flight, timeline sequences, placed milestone confetti.
- **`subtle`:** Feedback, transitions, and rolling numbers only — no aurora, no card tilt/spotlight, no sparkles or confetti (milestones show the static card).
- **`off`:** Instant state changes everywhere, static cards, plain numerals, and zero running CSS/WAAPI animations.
- **OS `prefers-reduced-motion: reduce`:** Automatically resolves to `off`; the user may opt up to at most `subtle` in Settings (`Full` stays disabled).
- **Tab visibility:** Ambient loops (aurora, flame flicker, bar sheen) pause automatically whenever `document.hidden` is true.

### Third-party licenses
Key bundled & UI dependencies:
- **`@fontsource/manrope`** (`^5.3.2`) — SIL Open Font License 1.1 (OFL-1.1)
- **`@fontsource/jetbrains-mono`** (`^5.3.0`) — SIL Open Font License 1.1 (OFL-1.1)
- **`gsap`** (`3.15.1`, pinned) — GSAP Standard "no charge" license (free including commercial use; see https://gsap.com/standard-license)
- **`@gsap/react`** (`2.1.2`, pinned) — GSAP Standard License (see https://gsap.com/standard-license)
- **`@number-flow/react`** (`^0.6.2`) — MIT
- **`cmdk`** (`^1.1.1`) — MIT
- **`@playwright/test` / `playwright`** (`^1.65.2`, devDependency) — Apache-2.0

### Adding a New Animation Correctly
1. Reuse timings/easings from `src/motion/tokens.ts` instead of introducing magic numbers.
2. Read `const { level } = useMotionLevel()` and define explicit behavior for `full`, `subtle`, and `off`.
3. Persist data to IndexedDB **before** starting any celebration or reveal sequence, and provide a visible **Skip** control (also bound to `Esc` and `Enter`) for anything longer than 600 ms.
4. Keep any new GSAP usage inside a `React.lazy()` component importing `src/motion/gsap-setup.ts` (`useMatchedGsap` wraps `useGSAP` + `gsap.matchMedia()` for automatic cleanup).
5. Run `npm test`, `npm run build`, and `npm run test:e2e` to confirm zero CSP violations, zero console warnings, clean reduced-motion behavior, and initial bundle budget compliance.

---

## AI Quiz (Scoring v3)

Every Career day with study topics uses a closed-book **AI check** inside the same Understanding Log dialog (steps 1–4 remain unchanged; wrap-up advances to `"Continue to AI check"`). Rest days and empty days have no quiz.

### Architecture

```text
  Nimbus PWA (CloudFront HTTPS origin)
    ├─ IndexedDB: goalDays (v3 fields), quizSessions, secrets (device token, never exported)
    ├─ Service Worker: NetworkOnly for quiz API origin (never cached or intercepted)
    └─ fetch() with Authorization: Bearer <token>, cache: no-store, referrerPolicy: no-referrer
              │
              │  HTTPS + Function URL CORS (strictly locked to CloudFront site origin)
              ▼
  ┌────────────────────────────────────────────────────────────────────────────┐
  │ AWS Lambda Function URL  (nimbus-quiz-proxy, Node.js 24, arm64, 256 MB)    │
  │  ├─ Constant-time SHA-256 token check against SSM SecureString (60s cache) │
  │  ├─ 24 KB body cap, control-char guard, strict JSON schema validation      │
  │  ├─ DynamoDB atomic UTC daily caps (8 generate / 10 grade per day + TTL)   │
  │  ├─ Jaccard stem-similarity duplicate filter + up to 2 repair rounds       │
  │  ├─ Empty / "I don't know" answers scored 0 locally (skips Gemini if all)  │
  │  └─ Strict redacted logs (route, status, latency, counts, requestId only)  │
  └───────────────────┬───────────────────────────────────────┬────────────────┘
                      │ SSM GetParameter (WithDecryption)     │ HTTPS REST (x-goog-api-key header)
                      ▼                                       ▼
          AWS SSM Parameter Store                     Google Gemini API (Paid Tier)
           • /nimbus/quiz/gemini-api-key               • Primary:  gemini-3-flash-preview (low thinking)
           • /nimbus/quiz/token-hash                   • Fallback: gemini-3.5-flash-lite
           (Terraform lifecycle ignore_changes)          (verified Dec 2026; auto-fallback on 404/429/503/timeout)
```

### Scoring v3 & Question Allocation
- **Question allocation (`src/domain/quiz/allocate.ts`):** Entries with the same normalized `topicKey` are merged by minutes: `<45m = 3`, `45–89m = 4`, `90+m = 5`, capped at **`8` questions/day** across at most **`4` topics** (priority: open-question/focus topics → lowest self-rating → most minutes; minimum `2` per quizzed topic; unquizzed topics cap at effective rating `3`).
- **Blend formula (`src/domain/quiz/scoring-v3.ts`, integer floor math):**
  - `L` = existing v2 self-based `learningGrade`
  - `Q = floor(100 × sum(non-disputed question scores) / (3 × counted questions))`
  - `finalScore = floor((35 × L + 65 × Q) / 100)` (`75+` = emerald, `<75` = crimson)
- **Gates, Banked topics & Disputes:** Existing v2 gates still apply, plus any quizzed topic with `>= 2` counted questions scoring `< 50%` holds the day at `74`. Fewer than `3` counted questions overall falls back to `unavailable` (capped at `74`). Topics are **Banked** (and scheduled for 3/10-day re-rates) at `>= 70%` topic quiz percent. You can dispute up to `2` questions per day (excluded immediately and score recomputed). Questions scored `0` or `1` (or `"I don't know"`) create/update an Open Question. Older v1 and v2 days are never recomputed.
- **Closed-book paste guard:** Paste, drop, and cut-and-paste into answer boxes are blocked by default (`aiQuizBlockPaste: true`, toggleable in **Settings → AI quiz**); typing and dictation always work.

### Security Model
- **Zero secrets in repo or Terraform state:** Terraform provisions `/nimbus/quiz/gemini-api-key` and `/nimbus/quiz/token-hash` as `SecureString` parameters with placeholder values and `lifecycle { ignore_changes = [value] }`. Real values are written solely via AWS CLI scripts.
- **Hashed device token:** `scripts/quiz-token.mjs rotate` generates a random 32-byte base64url token, stores only its SHA-256 hex digest in SSM, and writes the raw token to gitignored `.quiz-token` (`chmod 600`). Lambda verifies incoming Bearer tokens with `crypto.timingSafeEqual` and caches SSM parameters for `60s`.
- **Origin & CSP lockdown:** CORS is configured **only** on the Lambda Function URL (allowed origins = the CloudFront site origin plus optional local dev origins) and Lambda additionally rejects any request with a disallowed `Origin` header (`403`). CloudFront's CSP (`infra/terraform/headers/csp.txt`) expands `__QUIZ_ORIGIN__` strictly to that exact Function URL origin inside `connect-src`.
- **Daily caps & log redaction:** DynamoDB enforces atomic per-UTC-day counters (`8` generation calls, `10` grading calls) with automatic TTL expiry. CloudWatch logs retain 14 days and **never** emit prompts, answers, tokens, or API keys.

### Cost Expectations
- **AWS Lambda (`arm64`, 256 MB), Function URL, DynamoDB on-demand, SSM Standard SecureStrings, CloudWatch Logs (14d):** **\$0.00 / month** for personal daily usage (well within AWS Free Tier limits).
- **Gemini API (paid tier, `gemini-3-flash-preview` / `gemini-3.5-flash-lite`, docs & live catalog verified December 2026):** ~2 small JSON calls per study day (~60 calls/month) costs **a few cents per month**. Setting a low monthly spend alert in Google Cloud Billing is recommended alongside the Lambda's daily call cap.

### Rotating the Device Token & Gemini API Key
- **Rotate the Gemini API key:**
  ```bash
  node scripts/set-gemini-key.mjs
  ```
  Reads `GEMINI_API_KEY` from the environment or a hidden terminal prompt, updates `/nimbus/quiz/gemini-api-key` in SSM without printing it, and runs `scripts/verify-quiz.mjs --selftest`. Takes effect within `60s`.
- **Rotate the device token & connect devices:**
  ```bash
  node scripts/quiz-token.mjs rotate
  ```
  Writes the new SHA-256 hash to SSM, updates gitignored `.quiz-token` (`mode 600`), copies the raw token to the macOS clipboard (auto-cleared after `90s`), and prints a terminal QR code for `https://<site>/#connect=<token>`.
  - **Installed iPhone Home Screen app:** iOS standalone PWAs have separate IndexedDB storage from Safari. Open the installed Nimbus app → **Settings → AI quiz → Paste token** (using Universal Clipboard from your Mac).
  - **Safari / desktop browser:** Scan the QR code (Nimbus reads `#connect=<token>` once on startup, validates it, saves it in `db.secrets`, strips the URL hash immediately with `history.replaceState`, verifies `/v1/health`, and shows `"AI quiz connected"`).

### Privacy
- **What leaves your device:** Only when you run an AI quiz do your studied topic names, skill tags, minutes, `"what is unclear"` line, recent question stems, and quiz answers travel over HTTPS through your private AWS Lambda proxy to the **Google Gemini API (paid tier)**.
- **What stays local:** All Money data, wallets, budgets, history, and your device token (`db.secrets`) stay strictly inside your browser's IndexedDB. **Nothing is stored server-side** in AWS except anonymous UTC daily integer call counters (`generateCount`, `gradeCount`) in DynamoDB. `db.secrets` is excluded from JSON backup exports and never overwritten on import.

### Pending Days & Midnight Fallback
- Pressing `"Continue to AI check"` seals the self-assessment immediately and saves the day as `pendingQuiz` (neither green nor red, grade hidden) with a deadline at the **next local midnight after the quiz started**.
- If you tap `"Do this later"`, go offline, or hit an error, a **Resume AI check** card stays visible on Dashboard and Career until that deadline (with manual retry and automatic retry on offline → online transition).
- Once local midnight passes (or on next app open for an earlier day), the idempotent pure finalizer (`src/domain/quiz/finalize-pending.ts`) converts expired `pendingQuiz` days to a final day scored at `min(v2Grade, 74)` with `aiStatus: 'unavailable'` (`"AI check unavailable"`) or `'incomplete'` (`"AI check not completed"`).

### Troubleshooting
- **"AI quiz not connected" warning on wrap-up:** Open **Settings → AI quiz**, paste your token (from `node scripts/quiz-token.mjs rotate`), and press **Test connection**.
- **`401 Unauthorized`:** Your device holds an older token than SSM `/nimbus/quiz/token-hash`. Run `node scripts/quiz-token.mjs rotate` and reconnect the device (wait up to `60s` for the Lambda SSM cache to refresh if just rotated).
- **`429 Daily limit reached`:** You hit today's UTC call cap (`8` generate / `10` grade). The counter resets automatically at `00:00 UTC` (visible under **Settings → AI quiz**).
- **`502` or `504` temporary failure:** The client retries once with jitter; if Gemini still fails, tap **Retry** (reuses the 3-attempt daily budget) or **Do this later**. Run `node scripts/verify-quiz.mjs --selftest` locally to inspect live health without exposing secrets.
- **Installed iPhone app doesn't pick up QR scan:** Scanning opens Safari, which has separate storage from the Home Screen app. Paste the token directly into **Settings → AI quiz → Paste token** inside the installed app.

---

## Data and Privacy

All Money data, Career history, and device secrets (`db.secrets`) stay strictly inside **this browser's IndexedDB for this exact origin** (for example, `http://localhost:5173` and a deployed HTTPS domain are completely separate storage buckets). There are no user accounts, no analytics, and no database storing your personal records on any server. The only optional network calls Nimbus makes are to your own AWS Lambda AI Quiz proxy when you run a daily Career AI check (see **AI Quiz → Privacy** above). Because data is stored locally per browser and origin, moving to another URL, browser, or device requires exporting a JSON backup and importing it at the new destination. To keep historical totals consistent without exchange-rate conversion, your **initial currency choice is locked for 60 days** after onboarding (and for 30 days after any subsequent change).

---

## Backup, Restore & Browser Storage Notice

- **Export & Share:** Open **Settings → Backup & local storage → Export JSON backup** (or tap **Share backup** on phones supporting native file sharing). This creates `nimbus-backup-YYYY-MM-DD.json` containing all tables (excluding dev-only demo records). Nimbus shows a compact **"Last backup N days ago"** line on the Dashboard and a gentle reminder after `7` days by default (configurable in Settings to `7`, `14`, or `30` days).
- **Import:** Click **Import JSON backup** in Settings. Nimbus validates the JSON structure and schema version, displays a preview of every table count, automatically downloads a safety backup of your current data first, and applies the restore inside a single atomic IndexedDB transaction (all or nothing).
- **Persistent storage:** After onboarding, Nimbus calls `navigator.storage.persist()` to lower the risk of browser storage eviction, and displays the status under **Settings → Storage**. Clearing browser site data still deletes IndexedDB, so keep periodic JSON backups.

### Upgrading

Before opening a new version of Nimbus on an origin that holds real tracking data, **export a JSON backup first** (**Settings → Backup & local storage → Export JSON backup**). When Nimbus upgrades an existing IndexedDB schema (for example from schema v3 to v4), a one-time Dashboard safety banner also prompts you to export a fresh backup of the upgraded database. If you ever need to roll back or restore after an upgrade, open **Settings → Backup & local storage → Import JSON backup**, select your saved `nimbus-backup-YYYY-MM-DD.json` file, review the table counts, and confirm — Nimbus downloads a safety copy of the current browser state first and restores your backup atomically.

---

## Deploying as a Static Site

Nimbus is a client-side SPA built with Vite. Any static host must serve `dist/index.html` with HTTP `200` for unknown paths so browser refreshes on `/money`, `/career`, `/history`, or `/settings` resolve cleanly.

### Cloudflare Pages or Netlify
1. Connect this repository in Cloudflare Pages or Netlify.
2. Set **Build command** to `npm run build`.
3. Set **Build output / Publish directory** to `dist`.
4. Deploy. `public/_redirects` (SPA fallback) and `public/_headers` (security headers & CSP) are automatically copied into `dist/`.
*(For Vercel, `vercel.json` at the repo root already configures the equivalent SPA rewrite and security headers.)*

### AWS S3 + CloudFront (Terraform + GitHub OIDC — Recommended)
Nimbus includes production Terraform infrastructure (`infra/bootstrap` for the remote-state S3 bucket and `infra/terraform` for the private S3 site bucket, CloudFront with Origin Access Control, CloudFront Function SPA rewrite, single-source CSP response headers policy, optional custom domain support, GitHub Actions OIDC deploy role, and `$5/month` AWS Budget alert) plus an automated GitHub Actions deploy workflow (`.github/workflows/deploy.yml`).

- **Architecture, cost, security notes, caching, rollback, and custom domain guide:** see [infra/README.md](infra/README.md).
- **Exact copy-paste setup & phone install steps:** follow [infra/RUNBOOK.md](infra/RUNBOOK.md) in order.
- **No CloudFront invalidations needed:** `/assets/*` uses `Managed-CachingOptimized` (uploaded immutable without `--delete`), while `index.html`, `sw.js`, and `manifest.webmanifest` use `Managed-CachingDisabled` (`Cache-Control: no-cache`).
- **Critical origin warning:** Never destroy the CloudFront distribution (`lifecycle { prevent_destroy = true }`). Without a custom domain, destroying and recreating it assigns a new `*.cloudfront.net` hostname and strands each device's local IndexedDB data on the old origin. Adding a custom domain later also creates a new origin — export a JSON backup from the old URL and import it once on the new URL.

### Install on Your Phone (Offline PWA)
Nimbus ships a Web App Manifest (`public/manifest.webmanifest`), PNG + maskable + Apple Touch icons, and a Workbox precaching Service Worker (`vite-plugin-pwa`, `registerType: 'prompt'`) that caches the built app shell for instant offline launches without ever force-reloading mid-entry:
- **iPhone:** Open your permanent URL in **Safari** → tap **Share** → **Add to Home Screen**.
- **Android:** Open your permanent URL in Chrome/Edge → tap the **browser menu** → **Install app**.
- When a new version is deployed, Nimbus displays a calm **"A new version of Nimbus is ready. Reload"** toast (and releases open IndexedDB connections automatically on Dexie `versionchange`).

### Go-live checklist
- **Build command:** `npm run build` (runs `tsc --noEmit && vite build` with Workbox `generateSW`)
- **Output directory:** `dist` (includes `dist/sw.js`, `dist/manifest.webmanifest`, `dist/icons/*`, `dist/_headers`, `dist/_redirects`)
- **Node version pinned:** Node.js `26.13.1` (pinned in `.nvmrc` and `package.json` `"engines"`, npm `11.20.0`). On **Cloudflare Pages**, set the `NODE_VERSION` environment variable to `26.13.1`.
- **Header parity check:** `npm run check:headers` verifies `public/_headers`, `vercel.json`, `infra/terraform/headers/csp.txt`, and `infra/terraform/cloudfront.tf` match cleanly.
- **Verify production headers, caching & deep links after deploy:**
  ```bash
  SITE_URL="https://<your-permanent-domain>" node scripts/verify-deploy.mjs
  ```
  Or manually check with `curl -sI https://<your-permanent-domain>/`, `curl -sI https://<your-permanent-domain>/history` (must be HTTP `200`), and `curl -sI https://<your-permanent-domain>/assets/does-not-exist.js` (must be HTTP `404`, not HTML).
- **Permanent URL = your data origin:** IndexedDB storage is isolated per browser profile and exact origin (scheme + host + port). Treat preview URLs (`localhost:4173`, `localhost:5173`) as disposable, start real tracking only on your permanent URL, and export/share a JSON backup every week.

### Releasing
To cut a new release, bump `"version"` in `package.json` (and sync `package-lock.json`), add the release entry to [CHANGELOG.md](CHANGELOG.md), commit the changes on `main`, create an annotated git tag (`git tag -a vX.Y.Z -m "Nimbus vX.Y.Z"`), and push the branch and tag (`git push origin main --follow-tags`).

