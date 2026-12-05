# Nimbus

Nimbus is a local-first, desktop-first web application combining two focused daily systems:

1. **Money Tracker** — Log expenses and income in ~5 seconds during the day, reconcile with an evening Wallet Check (cash + mobile money), separate Savings from loss, detect repeated small spending leaks, and review clear profit/loss across Day, Week, Month, and Year views.
2. **Career Goal Tracker** — Set a target role (e.g., Cloud Engineer), deadline, and core skill tags. Log daily work and receive a deterministic **0–100** score across four transparent pillars (`75+` = emerald day, `<75` = crimson day) with a segmented Journey Bar, rest tokens, pace projections, and calm, data-backed Coach Notes.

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
│   │   ├── scoring.ts          # SCORING_CONFIG + deterministic 4-pillar evaluator
│   │   ├── career.ts           # Journey bar, projection, at-risk, rest tokens, streaks
│   │   ├── advice.ts           # Rule-based Coach Note engine (24 rules × 4 variants)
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
  - Default greens ratio (`0.8`), daily target hours (`4`), rest tokens/week (`1`)
  - Daily spending cap ring thresholds (`75%` amber, `100%` crimson)
  - Per-currency Money Leak ceilings & minimum count (`3` small expenses/week)
  - Advice thresholds (`35%` Want share, `10%` savings share, `3` no-pipeline days, `[14, 7, 3]` streak milestones) and rule priority orders
  - Period advice catch-up caps (`8` weeks, `3` months, `1` year)
  - Backup reminder interval (`30` days)
  - XP awards, 5-level thresholds (`Foundation` → `Architect`), and 6-badge thresholds
- **[src/domain/scoring.ts](src/domain/scoring.ts)** (`SCORING_CONFIG`, also re-exported from `app-config.ts`):
  - Green day threshold (`75`), pillar maximums (`40 / 25 / 20 / 15`), mode weights (`Build 1.0`, `Practice 0.9`, `Study 0.5`), pipeline action points & cap (`20`), specificity weights, tech keyword dictionary, and outcome verb list.

---

## How Career Scoring Works (Plain English)

Every logged career day is scored deterministically from **0 to 100** with zero AI or external APIs. **75 or above** earns an emerald (green) day that fills one segment of your Journey Bar; **below 75** records a crimson (red) day without removing any existing greens.

1. **Execution & Tangible Output (0–40 pts)**
   - **Effort (0–28):** Minutes on role-aligned skill tags weighted by mode (`Build 1.0×`, `Practice 0.9×`, `Study 0.5×`, `Off-target 0×`) compared to your daily target hours.
   - **Output (0–12):** `12` if yesterday's committed task is finished (`Yes`), `6` if `Partly`. Selecting any artifact chip with proof guarantees at least `8`.
2. **Role-Aligned Skill Depth (0–25 pts)**
   - **Focus (0–15):** Share of total logged minutes spent on your core role skill tags (or `"Job search & networking"`).
   - **Deep block (0–10):** `10` if any single core skill tag has `90+` minutes that day, `5` for `45–89` minutes.
3. **Hiring Pipeline Momentum (0–20 pts, capped at 20)**
   - Job applications (`8` each), tailored CV/LinkedIn (`5`), GitHub/portfolio publish (`5`), interview prep/mock (`5`), networking/outreach (`4` each), public content post (`3`).
4. **Specificity & Clarity (0–15 pts)**
   - Valid `http(s)` proof link (`6`) or proof note (`3`), detailed activity descriptions averaging `12+` words (`4`) or `6+` words (`2`), naming a specific tool/technology (`3`), and stating a concrete number or outcome verb (`2`).

---

## Keyboard Shortcuts

Press **`?`** anywhere in the app to open the shortcut reference:
- **`E`** — Log new expense (~5 seconds: amount → Tab → arrows to pick category → Enter)
- **`I`** — Log new income
- **`C`** — Close the day (with optional Wallet Check & no-spend option)
- **`L`** — Log career day
- **`G`** — Go to Career
- **`H`** — Go to History

---

## Data and Privacy

All data in Nimbus stays strictly inside **this browser's IndexedDB for this exact origin** (for example, `http://localhost:5173` and a deployed HTTPS domain are completely separate storage buckets). Nothing is transmitted to any server, there is no backend, no analytics, and no user account. Because data is stored locally per browser and origin, moving to another URL, browser, or device requires exporting a JSON backup and importing it at the new destination. To keep historical totals consistent without exchange-rate conversion, your **initial currency choice is locked for 60 days** after onboarding (and for 30 days after any subsequent change).

---

## Backup, Restore & Browser Storage Notice

- **Export:** Open **Settings → Backup & local storage → Export JSON backup**. This downloads `nimbus-backup-YYYY-MM-DD.json` containing all tables (excluding dev-only demo records). Nimbus also shows a gentle reminder if you have not backed up in 30 days (or after your first 7 days).
- **Import:** Click **Import JSON backup** in Settings. Nimbus validates the JSON structure and schema version, displays a preview of every table count, automatically downloads a safety backup of your current data first, and applies the restore inside a single atomic IndexedDB transaction (all or nothing).
- **Persistent storage:** After onboarding, Nimbus calls `navigator.storage.persist()` to lower the risk of browser storage eviction, and displays the status under **Settings → Storage**. Clearing browser site data still deletes IndexedDB, so keep periodic JSON backups.

---

## Deploying as a Static Site

Nimbus is a client-side SPA built with Vite. Any static host must serve `dist/index.html` with HTTP `200` for unknown paths so browser refreshes on `/money`, `/career`, `/history`, or `/settings` resolve cleanly.

### Cloudflare Pages or Netlify
1. Connect this repository in Cloudflare Pages or Netlify.
2. Set **Build command** to `npm run build`.
3. Set **Build output / Publish directory** to `dist`.
4. Deploy. `public/_redirects` (SPA fallback) and `public/_headers` (security headers & CSP) are automatically copied into `dist/`.
*(For Vercel, `vercel.json` at the repo root already configures the equivalent SPA rewrite and security headers.)*

### AWS S3 + CloudFront
1. Run `npm run build` and upload the contents of `dist/` to a **private S3 bucket** (block all public access).
2. Create a CloudFront distribution pointing to the S3 bucket using **Origin Access Control (OAC)** and attach the generated S3 bucket policy.
3. Set **Default root object** to `index.html`.
4. Under **Error pages**, create two custom error responses so client-side routes work on refresh:
   - HTTP `403` → Customize error response → Response page path `/index.html` → HTTP Response code `200`
   - HTTP `404` → Customize error response → Response page path `/index.html` → HTTP Response code `200`
5. Attach a CloudFront **Response Headers Policy** matching the headers in `public/_headers` (`X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`, `Permissions-Policy`, and `Content-Security-Policy`).

