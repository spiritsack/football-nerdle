# Football Nerdle

A football (soccer) trivia web app with multiple game modes, deployed to GitHub Pages.

## Tech Stack

- **Framework**: React 19 + TypeScript
- **Build**: Vite 8
- **Styling**: Tailwind CSS 4 (via `@tailwindcss/vite` plugin)
- **Routing**: React Router DOM 7 (HashRouter for GitHub Pages compatibility)
- **Backend**: Supabase (Postgres + Realtime + Auth) — player data, multiplayer rooms, admin auth
- **Data Sources**: [TransferMarkt datasets](https://github.com/dcaribou/transfermarkt-datasets) (~47k players) + [Wikidata](https://www.wikidata.org/) (career backfill for ~18k players missing transfer history)
- **Deployment**: GitHub Pages at `https://spiritsack.github.io/football-nerdle/`

## Environment Variables

| Variable | Purpose |
|----------|---------|
| `VITE_SUPABASE_URL` | Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | Supabase anonymous/public key (or `VITE_SUPABASE_PUBLISHABLE_DEFAULT_KEY`) |
| `SUPABASE_SERVICE_ROLE_KEY` | Service role key for import scripts only (never in browser) |

## Commands

- `npm run dev` — Start dev server (production database)
- `npm run build` — Type-check (`tsc -b`) then build with Vite
- `npm run lint` — ESLint
- `npm run preview` — Preview production build
- `npm test` — Unit tests (Vitest)
- `npm run test:e2e` — E2E tests (Playwright)
- `npx tsx scripts/import-transfermarkt.ts` — Import target league players
- `npx tsx scripts/import-transfermarkt.ts --all` — Import all players from dataset
- `npx tsx scripts/backfill-wikidata.ts` — Backfill missing club history from Wikidata
- `npx tsx --env-file=.env scripts/backfill-club-logos.ts --dry-run` — Find logos for clubs with no badge on Wikidata/Wikipedia, most-used first (`--club <id>`, `--limit <n>`; drop `--dry-run` to save them)
- `npx tsx scripts/copy-db.ts` — Copy data between Supabase instances (e.g. production to a new or local project)

## Project Structure

```
src/
  main.tsx              — Entry point
  App.tsx               — Routes: /, /battle, /guess, /guess/archive, /battle/multiplayer, /admin, * (NotFound)
  types.ts              — Shared types: Player, FormerTeam, PlayerWithTeams, GameRoom
  constants.ts          — Shared constants (TURN_TIME)
  index.css             — Theme tokens (`@theme`: pitch/gold/night colours, font-body/font-display), glass surfaces, background glow
  theme.ts              — Shared class strings for buttons, panels, labels and alerts
  api/
    supabaseClient.ts   — Supabase client singleton
    playerCache.ts      — Player data queries: search, lookup
    dailySchedule.ts    — Daily player selection (Supabase daily_schedule table)
    dailyFallback.ts    — Pure daily auto-pick rules: candidate order, first playable pick (max 5), DailyPuzzleError
    dailyLeaderboard.ts — Community leaderboard: submit results, fetch distribution
    multiplayerRoom.ts  — Room CRUD: createRoom, joinRoom, updateTurn, subscribeToRoom
    adminApi.ts         — Admin write operations: schedule, clubs (incl. createClub, findSimilarClubs, getCountries), crests, player thumbnails, auto-clean writes
    wikipedia.ts        — Find a player's English Wikipedia page (Wikidata P2446 → enwiki, name search fallback) and fetch its wikitext from the browser
    clubLogoLookup.ts   — Find a club's logo (Wikidata P154, else the article's lead image if it looks like a crest) and download it; shared with the backfill script
    clubCrestStorage.ts — Store a crest in the `club-crests` bucket and point `clubs.badge` at it; fill a sportsdb/tm_ duplicate pair (takes a Supabase client, shared with the script)
    useAdminAuth.ts     — Supabase Auth hook for admin sign-in/sign-out
  pages/
    Home/               — Landing page with game mode selection
      index.tsx
    Battle/             — Single-player Battle Mode
      index.tsx, types.ts, constants.ts, helpers.ts, useGame.ts
    GuessThePlayer/     — Guess the Player game
      index.tsx, types.ts, constants.ts, helpers.ts, useGuessGame.ts
      Archive/          — Archive page (past daily puzzles)
    MultiplayerBattle/  — Online multiplayer Battle Mode
      index.tsx, types.ts, constants.ts, helpers.ts
      useMultiplayerRoom.ts, useMultiplayerGame.ts
      MultiplayerGame/  — In-game component
        index.tsx
    Admin/              — Admin interface (auth-protected)
      index.tsx, types.ts, constants.ts
      ScheduleManager.tsx — Daily schedule curation with search; suggests unused seeds, or once they run out the same repeats the daily auto-pick uses (`getSuggestionPoolIds` in `helpers.ts`)
      PlayerClubList.tsx  — Club history editor (reorder, hide, loan/youth flags, crests)
      AutoCleanPanel.tsx  — "Auto-clean": current vs Wikipedia-suggested history, accept all or per row
      clubHistoryCleanup.ts — Pure infobox parser + diff (loan splits, youth hiding, current club, review notes)
      ImageDropZone.tsx   — Drag-and-drop image upload (club crests, player photos)
      CreateClubForm.tsx  — "Create new club" panel inside AddClubForm: name, country, crest; lists same/similar existing clubs ("Use this club" or "Create anyway") before the insert
      createClub.ts       — Pure club-creation rules: `admin_<uuid>` ids, name validation, duplicate search terms and same/similar ranking
      clubLogo.ts         — Pure logo lookup rules: club id → Wikidata/TransferMarkt/name lookup, article pick, crest-vs-photo check
      FindLogoPanel.tsx   — "Find logo" on a club row with no badge: preview, Accept/Skip
      MissingLogosPanel.tsx — "Fill all missing": clubs without a badge, most-used first (`get_clubs_without_badge` RPC), a page at a time, found vs check-by-hand, accept all or per row
      LogoCandidate.tsx   — Logo preview (or check-by-hand reason) shared by both
    NotFound/           — Catch-all "Page not found" screen with a link back to Home
      index.tsx, types.ts
  components/
    AppShell/           — Player-facing page frame: background, fonts, SiteHeader (Admin doesn't use it)
    SiteHeader/         — Sticky header: wordmark, nav (Home / Guess Player / Battle Mode / Archive), mobile menu
    PageHeader/         — Title bar with icon and "Back to Home" link for game screens
    TurnTimer/          — 15-second ring timer (Battle + Multiplayer)
    CurrentLinkCard/    — Current player in a Battle chain
    PlayerChain/        — Chain of linked players as chips
    HowToPlayModal/     — Rules dialog opened from Home
    PlayerSearch/       — Reusable player autocomplete (searches Supabase)
      index.tsx, types.ts, constants.ts, helpers.ts (debounced search that drops stale responses)
    PlayerCard/         — Player card with club history, hints, legacy styling, and guess input
      index.tsx, types.ts
    DailyLeaderboard/   — Community result distribution bar chart
      index.tsx
  utils/
    gameLogic.ts        — didPlayTogether (pure function), ApiError
    dates.ts            — Shared date formatting (getTodayString)
    clubNames.ts        — Club name normalization
    clubSpells.ts       — canMergeLoanStatus: the loan-merge rule shared by sortAndMergeTeams and mergeConsecutiveClubs
  data/
    seedPlayers.ts      — 254 seed players for daily puzzle (TransferMarkt IDs)
scripts/
  import-transfermarkt.ts — Import players/transfers from TransferMarkt CSVs (--all for full dataset)
  backfill-wikidata.ts    — Backfill missing club history from Wikidata SPARQL API
  backfill-club-logos.ts  — Fill empty club badges from Wikidata/Wikipedia (same lookup and storage as the Admin UI)
  copy-db.ts              — Copy data between Supabase instances
  seed-players.ts         — Pre-populate players from top clubs
supabase/
  migrations/           — SQL migration files for Supabase schema
e2e/                    — Playwright E2E tests
```

## Architecture

- **Player data**: All player data lives in Supabase, imported from TransferMarkt datasets (~47k players) with club history backfilled from Wikidata (~18k additional players). No runtime API calls to external services. Player search queries the Supabase `players` table directly.
- **Legacy players**: Retired players (no current club) are auto-detected and shown with vintage-styled cards. Admin can override via `is_legacy` field.
- **Daily leaderboard**: Anonymous result submissions to `daily_results` table. Shown as a bar chart after game completion; counts are aggregated server-side via the `get_daily_leaderboard` RPC. Deduplicated client-side via localStorage.
- **Admin authentication**: Supabase Auth (email/password) protects the admin interface. An `admin_users` table stores allowed emails. The `is_admin()` SQL function checks the JWT against this table. No service role key in client code.
- **RLS policies**: Data tables allow SELECT for anyone, INSERT/UPDATE restricted to admin users. `daily_schedule` allows anon INSERT (game auto-creates daily entries). `game_rooms` allows full anon access (multiplayer).
- **`didPlayTogether`**: Pure function in `utils/gameLogic.ts` — checks if two players overlapped at the same club. No API calls.
- **Multiplayer**: Supabase Realtime (Postgres Changes) syncs game room state between two clients. The `game_rooms` DB row is the single source of truth. Optimistic locking on `current_turn` prevents race conditions.

## Supabase Schema

| Table | Purpose | RLS |
|-------|---------|-----|
| `countries` | Country names | Read: anyone, Write: admin |
| `clubs` | Club data with badges, league, country | Read: anyone, Write: admin |
| `players` | Player identity, nationality, thumbnail | Read: anyone, Write: admin |
| `player_clubs` | Player club history (joined/departed, loan/youth flags) | Read: anyone, Write: admin |
| `game_rooms` | Multiplayer game state | Read + Write: anyone |
| `pool_refresh` | Tracks daily pool refresh | Read: anyone, Write: admin |
| `daily_schedule` | Daily player selection (one per day) | Read + Insert: anyone, Update + Delete: admin |
| `daily_results` | Anonymous game result submissions for leaderboard | Read + Insert: anyone |
| `admin_users` | Allowed admin emails | Read: admin only |

## Git Workflow

- **Never push directly to main** — all changes go through feature branches and pull requests
- Branch naming: `feat/description`, `fix/description`, `refactor/description`, `docs/description`
- **Conventional commits**: `feat:`, `fix:`, `refactor:`, `test:`, `docs:`, `chore:`
- CI runs type check, lint, unit tests (Vitest), and E2E tests (Playwright) on PRs
- Deploy workflow only triggers for app code changes (skips docs, tests, scripts, config)
- Main branch auto-deploys to GitHub Pages on merge

## Testing

- **Unit tests**: `npm test` — Vitest, files in `src/__tests__/`
- **E2E tests**: `npm run test:e2e` — Playwright, files in `e2e/`
- Changes that affect behavior must include test updates
- E2E tests use real Supabase data
- E2E runs against a production build (`vite build` + `vite preview`, port 4173, override with `E2E_PORT`), not the StrictMode dev server, so each puzzle loads once
- Playwright retries failed tests twice in CI only, as a safety net; a test that needed a retry is reported as "flaky" and should be fixed, not left to the retry
- In E2E specs import `test`/`expect` from `e2e/fixtures.ts` (its `blockDbWrites` auto fixture stubs writes to `daily_schedule`, `daily_results` and `game_rooms`). Wait for data with `loadPuzzle`/`searchFor` and `DATA_TIMEOUT` (never `waitForTimeout`), seed localStorage with `seedStorage`, and use `mockDailySchedule` for a daily puzzle

## Conventions

- All components are function components with default exports
- Each page/component gets its own folder with `index.tsx`, `types.ts`, and optionally `helpers.ts`, `constants.ts`
- Page-specific hooks live alongside their page (e.g. `pages/Battle/useGame.ts`)
- Shared types/constants live at `src/types.ts` and `src/constants.ts`
- No state management library; hooks + useState
- Tailwind utility classes inline. Player-facing screens use the theme in `index.css` (`bg-night`, `pitch-*` green, `gold-*` amber, `font-body` Plus Jakarta Sans, `font-display` Teko, `glass-panel`/`glass-card`) and the class strings in `src/theme.ts`; don't hard-code hex colours
- Icons: `lucide-react`, with `aria-hidden` on decorative ones
- Admin keeps its own gray-900 styling and does not use AppShell

## Game-specific docs

- [src/pages/Battle/CLAUDE.md](src/pages/Battle/CLAUDE.md) — Battle Mode details
- [src/pages/GuessThePlayer/CLAUDE.md](src/pages/GuessThePlayer/CLAUDE.md) — Guess the Player details
- [src/pages/MultiplayerBattle/CLAUDE.md](src/pages/MultiplayerBattle/CLAUDE.md) — Multiplayer Battle details
