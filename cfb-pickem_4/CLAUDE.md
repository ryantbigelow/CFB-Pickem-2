# CFB Pickem — context for Claude

Read this before touching anything. It captures decisions already made, so you
don't re-litigate them or ask Ryan again. `SPEC.md` has the long form.

**Ryan has no programming experience.** Explain what you're doing in plain
language as you go. Don't assume he knows what a migration, an env var, or a
foreign key is. Never leave him with a step that's just "configure your
environment."

---

## The guiding principle

This pool has run for four seasons in a spreadsheet, over a group text, between
six family members. **The group text is the product.** The app exists to kill
the spreadsheet's arithmetic, not to replace the conversation.

Ryan's words: *"I want to preserve the feel of our group."*

So: no bot, no shot clock, no nagging, no automated trash talk. When you're
tempted to add automation that "improves engagement," don't. Anything that moves
banter out of the group text and into software is a regression, even if it works.

**The deliberate exceptions are the Weekend Preview and the weekly period
advance** (both documented below) — Ryan asked for each explicitly, by
name, with real specifics about how they should behave. They're carve-outs,
not a precedent: neither licenses adding more automation elsewhere on your
own initiative.

---

## V1 scope — no accounts

1. **Picks** (`/`) — the whole slate, four slots per game, taken ones showing who
   owns them. Open to anyone with the URL; no login.
2. **Scoreboard** (`/scoreboard`) — live scores for picked games, updating, with
   each pick showing whether it's currently covering.
3. **Results** (`/results`) — the spreadsheet grid: W/L per player per week,
   season totals, money owed. Rows: every period with a graded pick, plus
   every open/upcoming period as a blank row; a past period with nothing
   graded (Wk 14 in 2026) is hidden.
   Below the table, "Money over the season" (`app/results/money-chart.tsx`):
   each player's running net $ after every graded period, from $0, the $0
   line as the x-axis — same formula as `payouts`, one period at a time, so
   the last point equals the Money row (checked against live data, Dec
   2026). Colors are per player (`--series-1..6` in `globals.css`), never
   by rank; end labels and a now/high/low legend carry identity too.
4. **History** (`/history`) — the four archived pre-app seasons: an all-time
   leaderboard, charts, a "record book" of superlatives, and the AI Lock of the
   Week's track record.
5. **Weekend Preview** (`/weekend-preview`) — Saturdays only. See its own
   section below; it's one of the two deliberate exceptions to "no bot."

(Picks/Scoreboard/Results used to be called Picker / Live / Scoreboard, in that
order — renamed August 2026. If you see those old names elsewhere in this
repo's docs or comments, they mean the same pages.)

**One person (Ryan) enters everyone's picks.** Picks arrive in the group text;
he types them in. Later: logins so each player manages their own. Not now.

**Explicitly out of scope for v1:** logins, GroupMe/SMS/any bot, shot clocks,
turn enforcement, notifications.

---

## The game

- **Roster & Week 1 order:** Luke, Ryan, Nick, Mark, Steve, Scott
- **Rotation:** first picker one week picks last the next; everyone else moves up
  one. Both rounds use the same order — it does NOT snake. The app **displays**
  the order; it never enforces it. Sequencing happens in the group text.
- **"Up next" on the Picks page is the same non-enforcement, made visible.**
  `next_picker()` (`db/schema.sql`) walks `draft_board()`'s full sequence
  (round 1 for everyone, then round 2, never snaking) and reports the first
  slot whose player hasn't made that many picks yet — so if someone picks
  out of turn, the indicator keeps naming whoever's actually still owed a
  turn, it doesn't just advance because *a* pick came in. Nothing here
  blocks or slows anyone down; the Pick dialog (`app/picker.tsx`) just adds
  a one-line, non-blocking joke ("You trying to jump the gun?") when the
  player chosen in the dropdown isn't the one currently indicated. Purely
  cosmetic — never add a real restriction here; see the guiding principle.
- **Four slots per game, but one side per bet:** spread/home, spread/away,
  total/over, total/under. Since Dec 2026 (Ryan's call), once someone takes
  one side of a bet, the other side is closed — nobody can take the over if
  someone has the under, or the other team against the spread. So each game
  is really two claimable bets per period. Enforced by the database
  (`one_side_per_market`, `db/migrate-011.sql`); the Picks page greys out
  the closed side and names who holds the other one (`slot_board.blocked_by`).
  Capacity math for sizing a period is therefore **2 picks per game**, not 4.
- **Two picks per player per week**, except postseason rounds — hence
  `picks_per_player` on `periods`.
- **A game is claimable until its own kickoff.**
- **Week 0 and Week 1 are ONE period** (Aug 27 – Sep 7, 2026).
- **Periods/season:** Wk 0-1, Wk 2..Wk 14, Chmp, Bowl 1, Bowl 2, then the
  playoff. 26-27 ended with 18: the old "CFB" period became CFP 1 (the
  quarterfinals) on Christmas, and the semis + title aren't picked at all
  — see the postseason section below.

## Picks are editable — this is a requirement, not an edge case

*"People will inevitably want to change their pick and we allow it sometimes.
Make sure that's possible."*

- Any pick can be changed or deleted at any time. Never build a flow that
  refuses an edit.
- Every change is logged automatically to `pick_edits` by a database trigger.
  Allowing edits is easy; **remembering what changed is what prevents the
  argument in November.** Show that history in the UI.
- Editing off a slot frees it for everyone else. Editing *onto* a slot someone
  already owns fails on the unique constraint — catch it and say "Steve has that
  one," don't crash.

## Lines can be entered by hand

`picks.line_source` is `'api'` or `'manual'`.

This matters more than it looks. A pick arrives by text — "I'll take Bama −7" —
and gets typed in hours later, when the live line says −9. **The pool honors what
was agreed in the text.** So the Picks page pre-fills the live number but always lets
Ryan override it. Never silently overwrite a manual line with an API value.

## Money

$10 per game. Verified against four seasons of Ryan's spreadsheet:

```
net $ = stake × Σ over each opponent of [ (your W−L) − (their W−L) ]
      = stake × [ n × (your W−L) − (pool's total W−L) ]
```

**Pushes are voided** — no win, no loss, no money. Zero-sum by construction.

`n` must always come from counting `season_players` rows. Ryan's spreadsheet
broke precisely because it hardcoded the opponent count; adding a sixth player
silently mis-paid everyone. Never hardcode it.

## Non-negotiables

1. **Never store computed totals.** No wins/losses/money columns. Records and
   payouts are views over `picks`.
2. **Slot exclusivity is enforced by the database.** Never "check then insert" —
   catch the unique violation.
3. **Never let an API refresh overwrite `picks.line`.** Live numbers live on
   `games.current_spread` / `current_total`. They are different things.
4. **No bot. No shot clock.** See the guiding principle.

## Stack

Next.js (App Router) · Supabase (Postgres) · Vercel · The Odds API (lines) ·
scores API (see open question).

**No auth in v1**, which means the write path must not be a public Supabase
anon-key insert or anyone with the URL can vandalize the season. Put writes
behind a server-side route with a single shared passphrase in an env var. Crude,
but right-sized for six family members.

## Deploying: push to `main` after verifying — that IS the production deploy

Vercel deploys production from `main` automatically; any other branch only
ever gets a Preview that Ryan has to promote by hand. Ryan chose (October
2026) to stop promoting by hand: **after a change is verified (tsc, build,
the SQL suite when the schema moved), push it to `main` too.** A push to
`main` goes live for the family immediately — the verification steps are
the checkpoint now, there is no manual one after. Work still happens on
the session's feature branch; `main` just follows it. Before pushing,
confirm it's a fast-forward (`git merge-base --is-ancestor origin/main
<branch>`); if `main` has somehow diverged, stop and ask rather than
force-push. If a change needs a Supabase migration, say so in the same
message — the code can be live before the migration is run (every
migration is written to be safe in either order), but Ryan still has to
run it.

## Resolved: editing and scores

**Line on edit — the commissioner types it, pre-filled with the current line.**
The Picks page suggests today's number and Ryan overwrites it with whatever was
actually agreed in the group text. This applies to new picks and edits alike.
Never auto-apply a line change to an existing pick.

**Live scores — ESPN's public scoreboard endpoint** (`lib/scores.ts`). Free and
unlimited, so we can poll through a Saturday. It's undocumented, so the client
is written defensively: a missing field yields a stale score, never a crash. If
scores stop updating, look there first. CollegeFootballData stays as the
fallback and its key is still in `.env.example`. The same event also
supplies the TV channel (`games.tv`, `db/migrate-008.sql`; `toTv()` in
`lib/scores.ts` reads `broadcasts[].names`, falling back to
`geoBroadcasts` minus radio) — null until ESPN publishes the assignment,
usually about a week out, and refreshed on every sync, so it fills itself
in. The Scoreboard card shows it ahead of the kickoff time and drops it
once the game's final.

**Team-name matching is the known fragile point.** Games come from The Odds API,
scores from ESPN, and the two don't name teams identically. `findEspnMatch()`
(`lib/scores.ts`) matches on normalized name AND kickoff day, never name
alone — and against **every** name ESPN publishes for a team (full, short,
location: "Appalachian State Mountaineers" / "App State" / "Appalachian
State"), not just the full one. That's what closed the "App State" miss in
October 2026: The Odds API said "App State," ESPN's full name isn't a
substring of it either way, and the game sat unmatched — no scores, no
grade, no link, no channel — with only a Vercel log line to say so.
Two guarantees now: (1) one exactly-matched team on the right day is
enough (a team plays once a day, so it's unique by construction) and the
date is allowed to disagree by a day for exact matches; (2) **any game
still unmatched shows a visible "Not matched to ESPN yet" flag on its
Scoreboard card**, so a miss can't go unnoticed until a grade is wrong.
A flagged game is fixed by making the names match in `findEspnMatch()`'s
tiers or, for a one-off, pinning `games.espn_id` by hand in Supabase.
Punctuation becomes a space during normalization ("Louisiana-Monroe" is
"louisiana monroe"), apostrophes vanish ("Hawai'i" is "hawaii").

**`games.espn_id` is now actually persisted** (`lib/sync.ts`, on every
match) — the comment above said to do this for a while before the column
existed; `db/migrate-005.sql` added it. It does double duty: a stable id
for re-matching, and it's what lets a game's team names link out to
ESPN's real game page (`https://www.espn.com/college-football/game/_/gameId/<espn_id>`
— `app/scoreboard/page.tsx`'s cards, and `app/picker.tsx`'s matchup line
on the Picks page). A game that hasn't matched ESPN yet has a null
`espn_id`, so it stays plain, unlinked text rather than a dead link —
check `normalizeTeam()` in `lib/scores.ts` first if a game that should
clearly be matched still isn't clickable.

**Matching is attempted before kickoff now too, not just once a game goes
live.** `syncScores()` used to skip a scheduled game entirely until its
kickoff time had passed — fine for scores (nothing to show yet anyway),
but it meant a Picks-page game could never link out until it started,
since that's the only place matching ever ran. Now: (1) `syncScores()`
also runs from `app/page.tsx` (the Picks page), not just the Scoreboard,
and (2) it fetches ESPN's scoreboard once per distinct kickoff **day**
actually present in the period (`fetchScores(date)`, not the bare
no-args call that only returns *today's* slate) — a whole week's games
span several different days, and the old bare call would never see
Wednesday's game while loading the Picks page on a Monday. "Worth
checking" now also triggers on any game simply missing an `espn_id`, not
only on one that's live or already kicked off.

**The fuzzy match rule can collide two genuinely different teams — this
already cost a real grade once.** `sameGame()`'s substring/superstring
check ("Miami" should match "Miami Hurricanes") is exactly what let
Virginia's game get grouped with the wrong ESPN event: "Virginia" is a
real substring of "West Virginia" AND "Virginia Tech" — three different
programs — and the same shape recurs all over college football (any
"X" / "X State" pair: Kansas/Kansas State, Ohio/Ohio State, Washington/
Washington State, Michigan/Michigan State, Mississippi/Mississippi
State...). The old code took whichever ESPN event `.find()` hit first,
silently — not a missed sync, a **wrong score attached to the game**.

Fixed with `findEspnMatch()` in `lib/scores.ts`, used by `lib/sync.ts`
instead of a bare `.find()`:
1. Tiers, strictest first, each against every alias ESPN publishes for a
   team: EXACT both teams → EXACT either team (a team plays once a day,
   so one is enough; checked against both of the event's sides so a
   swapped home/away can't break it) → the same two widened to the
   adjacent days → FUZZY (substring) both teams → FUZZY either team. The
   fuzzy tiers never widen past the day: loose *and* wide is how you get
   the wrong game.
2. A tier only wins when it identifies exactly ONE candidate. Two or more
   returns `"ambiguous"` — stop there, don't fall through to a looser
   tier — logged loudly with every candidate's team names and ESPN id,
   rather than guessing. That game just doesn't auto-grade until
   `games.espn_id` is set by hand (Supabase table editor) to the correct
   one, and its Scoreboard card says so.
3. **A game that already has an `espn_id` skips name-matching entirely**
   on every later sync — an exact id lookup in ESPN's event list. This
   was the original intent of persisting `espn_id` in the first place
   (see above); once a game is correctly pinned, no future ambiguous
   pass can ever reassign it.

If a game's score looks wrong (not just missing), check the server logs
for an `AMBIGUOUS ESPN match` warning before assuming it's some other
bug — that warning names the real culprit directly.

## `periods.window_start`/`window_end` — the other half of "this week's games"

The Odds API has no concept of "college football week 4" — `fetchSlate()`
(`lib/odds.ts`) just returns every upcoming NCAAF game in the country,
full stop. `refreshLinesIfStale()` (`lib/lines.ts`) used to tag every
single one of those with whatever period happened to be open at that
moment. That's exactly what let Week 2 and Week 3's games pollute Week
4's Picks tab: each week's own refresh, while its own period was open,
imported the ENTIRE remaining season under its own `period_id`, and
those rows just sat there, never cleaned up, once the period moved on.
(Week 1's games weren't part of the pile only because by the time this
was noticed, Week 1's games were no longer "upcoming" to anything.)

Fixed with a real per-period calendar window:
- `periods.window_start`/`window_end` (nullable dates) hold each week's
  actual real-world date range. Backfilled for the regular season in
  `db/seed.sql` and, for an existing database, `db/migrate-007.sql` —
  **these are 26-27-specific calendar dates, not a formula that
  regenerates itself.** Update them by hand for a later season, or leave
  them null and accept the old (unfiltered) behavior.
- `refreshLinesIfStale()` now skips any event outside the period's
  window before ever inserting it — stops the contamination at the
  source, going forward.
- `app/page.tsx` ALSO filters `slot_board`'s rows by the same window
  before grouping them into games — belt-and-suspenders against any
  already-mis-tagged row from before this fix, without needing a
  one-time manual cleanup of the live data (though nothing stops you
  from doing one; the stray rows are just inert, permanently invisible
  clutter otherwise).
- A period with no window set (the postseason, until its dates are
  known for the year) keeps the old fully-unfiltered behavior — safe
  there in practice, since the regular season's games are long done by
  the time Chmp/Bowl 1/Bowl 2/CFB open.

**Both filters compare the game's kickoff in `APP_TIMEZONE` (`lib/time.ts`),
never a raw UTC date slice.** A Monday-night game at 8pm Central is
already Tuesday in UTC — slicing the ISO string directly would misfile
it into the following week, right at the one boundary where it actually
matters. This is the exact ambiguity `lib/time.ts` was written to close
for the Weekend Preview's "is it Saturday" check; reuse it here rather
than reintroduce the bug in a new spot.

## Scores sync on page load, NOT on a cron

Vercel Hobby allows daily crons only, so a frequent score cron isn't available —
and isn't wanted. `lib/sync.ts` pulls scores when the Scoreboard page renders,
throttled by `games.scores_updated` to once per 25s, and skips entirely when
nothing has kicked off. The page auto-reloads every 30s, so an open tab stays
current. `vercel.json` has two crons: the daily lines refresh, and the weekly
Weekend Preview generation (below) — both fire at most once a day on the days
they fire at all, which is what Hobby actually requires (not "one cron total").

Do not reintroduce a *frequent* cron; it will fail the Hobby plan check at
deploy time and Ryan sees a red build.

## Cron requests need CRON_SECRET, not just ?key=

Both `/api/refresh` and `/api/generate-preview` accept a human hitting the URL
with `?key=<PICK_PASSPHRASE>`, **or** Vercel's own Cron trigger, checked via
`lib/cronAuth.ts`. Vercel signs its cron requests with
`Authorization: Bearer $CRON_SECRET` automatically, but only once a
`CRON_SECRET` env var exists on the project — without it, a scheduled request
carries no credential at all and gets the same 401 a wrong passphrase would.
`/api/refresh`'s cron almost certainly ran into exactly this for a while before
`CRON_SECRET` was added — if lines ever look stale for a day found long after
this fix shipped, check that `CRON_SECRET` is actually still set in Vercel
before assuming something else broke.

## Weekend Preview — the one deliberate automation

Every Saturday morning (`vercel.json`'s second cron → `/api/generate-preview`
→ `lib/preview.ts`), the app hands Claude this pool's own data — this week's
picks, season records, last period's (or last *season's*, on a season's first
period — `lib/legacy-history.ts`) results, and each player's betting tendencies
— and asks for a sassy recap plus one confident "AI Lock of the Week" call.
The result is stored once in `weekend_previews`; the page only ever reads it.

**Never let a page view trigger generation.** This mirrors the odds-credit
leak fixed earlier: `/api/generate-preview` is the only caller of the Claude
API for this feature, gated behind cron/passphrase auth, and it's a no-op if a
preview already exists for the period (unless `?force=1`). If you're ever
tempted to add a "generate on demand if missing" fallback on the page itself,
don't — that's exactly the failure mode that already cost real money once.

**Grounding, not real handicapping.** The system prompt in `lib/preview.ts`
explicitly forbids inventing stats about real teams — every number it's
allowed to use comes from this pool's own database (which we can verify),
never from the model's outside "knowledge" of actual college football (which
we can't). The "Lock of the Week" is comedy with real numbers behind it, not
a real prediction.

**Repetition is fought at the data/code layer, not left to the model's
self-restraint.** Early columns started reading like reruns of each other —
same joke shapes, same opening line, week after week. `lib/preview.ts` now:
- hands the model its own last one or two columns (`recentPreviews`) with a
  hard "don't reuse a joke/phrase/sentence shape from these" instruction;
- picks a structural frame for the week itself (`STYLE_MENU`, a persona
  like "courtroom verdict" or "nature documentary," chosen deterministically
  by hashing the period id — the model never picks its own frame, which is
  what actually forces variety instead of just requesting it);
- feeds it two data angles it didn't have before: each player's current
  win/loss `streaks`, and the week's overall `weeklyLean` (chalk vs. dogs,
  overs vs. unders across the whole pool).

If it starts feeling stale again, the next lever is more data, not a
longer "please be funnier" instruction — the model needs new material, not
more encouragement. (Second round of this, October 2026: a `FORMAT_MENU`
— the *shape* of the player section: letter grades, power rankings,
scouting report, prop bets... — chosen independently of the voice, so
12 voices × 8 shapes = 96 briefs; three prior columns instead of two,
with their opening sentences extracted into an explicit `bannedOpeners`
list; and new material each week: `headToHead` (two players on opposite
sides of one game), `moneyStandings`, and `lockRecord` — the AI's own
Lock-of-the-Week record, so it can own last week's whiff.)

**Games that already happened by Saturday morning are news, not previews.**
`generateWeekendPreview()` now forces a score sync first
(`syncScores(period.id, true)`), then splits the week's picks into
`alreadyPlayed` (final, with the real score, result, and cover margin),
`inProgress`, and `upcoming`. The prompt leads with what already
happened, roasts the losers and credits the winners by score, and —
enforced in code, not just asked — the Lock may only come from
`lockCandidates` (upcoming games). A lock on a finished game would be
stored and then "graded" by History as a free hit; the generator throws
instead. If every game is already final, `lock` is null and the row's
lock columns are null (the page already handles a missing lock).

**Two inside jokes, gated by code.** Ryan asked for "Guido" (a shadowy
fixer the family blames for every loss) and "rigged" (the standing
position that any bad result was) — *from time to time*, not every
week. So `runningJokes` is decided from the period hash (Guido roughly
half the weeks, "rigged" roughly a third) and the prompt says use each at
most once and only when its flag is true. Letting the model decide would
mean both, every week; occasional is what makes them land. Both are bits
about the games, never about a person — the PG-13 rule still applies.

**The page now says *why* it's empty.** Every run of
`/api/generate-preview` — generated, skipped, failed, or rejected at the
door with a 401 — writes `app_state.weekend_preview_last_attempt`
(`recordPreviewAttempt()` in `lib/preview.ts`), and the Weekend Preview
page shows that line under "Nothing here yet." Three of the first four
Saturdays failed for three different reasons, and each one cost a round
of "hit the URL by hand and paste what it says." A 401 recorded at 7am
Central on a Saturday means `CRON_SECRET` is missing or mismatched in
Vercel; anything else is the real error message. Check that line before
anything else.

**`max_tokens` has to cover thinking too, and it grew.** The model thinks by
default (adaptive), spending part of the response's token budget on
invisible reasoning before it writes anything — that's not optional unless
you explicitly disable it. The anti-repetition data above made both the
prompt and the model's reasoning about it bigger, and `max_tokens: 2500`
— already thin — got a real response truncated mid-JSON (`stop_reason:
"max_tokens"`) one Saturday. If truncation ever recurs, that error message
names the exact `stop_reason` — check that before assuming it's a repeat
of the old "parsed the wrong content block" bug (a different failure with
the same "invalid JSON" symptom, fixed separately — see the git history on
this file).

**The column's JSON is enforced by the API, not requested** (December
2026). `callClaude()` sends `output_config.format` with `COLUMN_SCHEMA`
(structured outputs), so the reply always parses. Before this, the prompt
just said "respond with only raw JSON," and the Nov 28 preview was lost
that way: a complete, finished column (`stop_reason: end_turn`) that
`JSON.parse` rejected over one stray character, most likely a quote inside
a joke. If you change the column's fields, change `COLUMN_SCHEMA` and
`GeneratedContent` together; every object in the schema needs
`additionalProperties: false` and a full `required` list, and min/max
constraints aren't allowed (API rules). Don't take `format` out to "fix"
a schema error.

**It's Opus 5 now, with a five-minute route budget** (October 2026 —
Ryan asked for both). `app/api/generate-preview/route.ts` has
`maxDuration = 300`, which on Vercel's Hobby plan requires Fluid Compute
on the project (default for projects created since 2025; otherwise
Settings → Functions). A deploy that fails complaining about
`maxDuration` means exactly that — enable Fluid Compute, don't lower the
number. `lib/preview.ts` aborts the Claude call itself at 270s
(`CLAUDE_TIMEOUT_MS`): a Vercel hard kill at the limit never reaches the
catch block, so nothing would be recorded for the page to show, whereas
our own abort is an ordinary, recorded error. `max_tokens` is 16000 and
`effort` is `"high"` (the default) — time stopped being the constraint,
and high effort is what Opus is for. The request also sends
`fallbacks: "default"` under the `server-side-fallback-2026-07-01` beta
header: Opus 5's safety classifiers can decline a request, and a column
that jokes about a fixer rigging games could plausibly trip one; with
this, a declined request is re-run server-side on Anthropic's recommended
substitute instead of coming back as a refusal. `stop_reason: "refusal"`
on the final response (every model in the chain declined) is checked
explicitly before reading content, since a pre-output refusal has an
empty content array that would otherwise masquerade as "invalid JSON."
Model, header, and body field are per the `claude-api` skill's current
reference, not recalled from training — re-check there before changing
any of them. Cost: one call a week at Opus 5 rates is well under a dollar
a month.

**"Is it Saturday" is timezone-explicit** (`lib/time.ts`, `APP_TIMEZONE =
"America/Chicago"`) — computed the same way regardless of what timezone the
server process happens to run in, the same ambiguity that caused the
kickoff-time bug this app used to have. This is a *shared* fact (same answer
for every viewer), unlike a kickoff time, so it's fine to compute server-side
without a client component.

**The once-a-Saturday redirect lives in `middleware.ts`**, using a cookie
holding the date (not a plain boolean) so it self-resets every new Saturday
with no cleanup job needed. No accounts exist in this app, so a cookie (per
browser) is the same "who's asking" proxy the rest of the app already uses.

## The weekly period advance — one more deliberate automation

`periods.status` used to be *purely* manual (a hand-written SQL update in
Supabase). It still can be, but a third cron (`vercel.json` → Sunday noon
Central → `/api/advance-period` → `lib/periods.ts`) now does it every week
on its own: whatever period is `open` gets `locked`, and the next one by
`seq` gets `open`. This is a second deliberate exception alongside the
Weekend Preview — same caveat applies: it's a carve-out Ryan asked for by
name, not license to automate anything else on your own initiative.

**It follows the period's dates, not the calendar week** (December 2026).
Bowl periods span several Sundays, and a blind "move forward one" would
have run through all four postseason periods by Dec 27. So: every
period's window ends on a Monday, and the Sunday cron advances only when
the open period's `window_end` is tomorrow or sooner (in `APP_TIMEZONE`);
otherwise it returns "holding" (`periodStillRunning()`). A regular-season
week is a single Tue–Mon window, so it flips every Sunday exactly as
before; a period with no window falls back to the weekly flip. The 26-27
postseason schedule as it actually ran is in `db/migrate-009.sql` and
`db/migrate-012.sql`/`013`: Chmp Dec 1–14 incl. Army–Navy (2 picks);
Bowl 1 Dec 15–24 (2); Bowl 2 Dec 25–Jan 2, opened early on Christmas with
Bowl 1's seven unpicked games moved into it, **non-playoff bowls only**
(2); CFP 1 Dec 30–Jan 1, the four quarterfinals (1) — **the season's last
period.** A CFP 2 (semis + title, 1 pick) was created and dropped the same
day: with one side per bet, 3 games are 6 bets for 6 players, so the last
pickers would have had no real choice. Ryan's call.

**Overlapping periods (Dec 2026).** Bowl 2 and CFP 1 share dates — the
quarterfinals are played between other bowls — so for the first time two
periods' games run at once. Still only ONE period is `open` for picking
at a time; what changed is everything that used to assume the open period
is the only one that matters:
- **Games are sorted by hand, not by date.** The quarterfinals were moved
  into CFP 1 by editing `games.period_id`, and `refreshLinesIfStale()`
  (`lib/lines.ts`) now never imports an event that already has a row in
  another period of the season — otherwise Bowl 2's hourly refresh would
  copy them straight back. That lookup runs before the paid odds call and
  fails closed (skips the refresh) on error.
- **Scores and grading cover every period in play** — the open one plus
  any with an ungraded pick (`periodsInPlay()`/`syncSeason()` in
  `lib/sync.ts`), from the Picks page, the Scoreboard, and `/api/refresh`.
  Before this, a closed period's late games never got scored or graded
  (also closes the latent Monday-night-game hole for regular weeks).
- **The Scoreboard shows every period in play:** the open one, plus any
  period with a picked game not final or kicked off within 36 hours, each
  card labeled with its period when more than one is showing.
- **"Next" skips a period that's already over** (`nextPeriodAfter()` in
  `lib/periods.ts`, used by the Sunday cron and the Picks page): Bowl 2
  still open on Sun Jan 3 won't open CFP 1 after its games are done.
- **The Picks page says when a period's picks are all in**, which period
  is next, and when that period's first game kicks off — a reminder only;
  opening it is still a Change week click. That timing is the one real
  risk: a game can only be picked until kickoff, so CFP 1 had to be open
  before Miami @ Utah (Wed Dec 30, 6:30 PM Central).
- Moving between periods with Change week never touches picks: Ryan can
  go back to Bowl 2 to fix a pick and return to CFP 1.
- As the last period, CFP 1 is never closed by the Sunday cron (nothing
  after it to open); its window ending Jan 1 keeps the semis and title
  from ever being imported.

A one-week Bowl 1/Bowl 2 split was written up but never run in Supabase;
when Mark picked a Dec 23 game under Bowl 1, the family chose to keep
Bowl 1 as made, and that file was removed. **Check the live `periods`
table (Supabase MCP) before assuming a migration in this repo was
applied.**
2026 had only 13 regular-season Saturdays, so "Wk 14" went unused — count
the Saturdays when setting up a future season.

**Otherwise stateless, on purpose.** No "did this already run this week"
check — it's a pure function of periods.status, the open period's
window, and today's date. That's what makes the manual override safe: the **Change week** button on
the Picks page (`app/period-selector.tsx` → `/api/set-period` →
`setOpenPeriodById()`) can jump to any period, any time, and next Sunday's
cron just continues forward from wherever that landed. Nothing needs
reconciling between the two paths — they're both thin callers of the same
`setOpenPeriod()` in `lib/periods.ts`.

**Locked, not final.** The outgoing period gets `'locked'`, never
`'final'` — some of its games may not be graded yet when Sunday noon rolls
around (an MNF-style late game, mainly). `'locked'` means "no new picks";
grading is `gradeFinished()` in `lib/sync.ts`, entirely independent of this.

**Noon Central drifts an hour after daylight saving ends** (`vercel.json`'s
schedule is a fixed UTC time; Central isn't) — exact through the regular
season, an hour early for the bowls. Same tradeoff already made for the
Weekend Preview cron; not worth a second cron to chase an hour on a
handful of postseason weekends.

## "No active season" can lie — it used to mean two different things

`activePeriod()` (`lib/db.ts`) looks up the one `seasons` row with
`is_active = true`, then that season's `periods`. It used to treat ANY
failure on either query — a real "zero rows, no active season" AND a
transient network/connection hiccup — identically, returning `null` either
way. Every page shows the same "No active season / run db/seed.sql"
message for that `null`, which is flatly wrong advice when the real cause
was a one-off blip that a page refresh outran. This produced exactly that
symptom once: the season and its periods were both fine in the database,
but a single page load still showed "No active season," and reloading
fixed it.

Fixed by checking the query's actual error code: Postgrest's `PGRST116` is
the real "zero rows matched" case (genuinely no active season). Any other
error now throws with the real message instead, which every caller already
had a `try/catch` for (`app/page.tsx` and friends show `e.message`;
`app/layout.tsx`'s nav fails soft to "database not connected"). If this
happens again, the page will now say what actually went wrong instead of
pointing at `db/seed.sql`.

## Next season: plan the postseason before December

Ryan's note (Dec 2026): **plan the postseason periods out ahead of time
so it isn't so messy.** The 26-27 postseason was set up week by week and
changed four times (Chmp pick count, Army–Navy, a Bowl split that was
never run, Bowl 2 opened early on Christmas with games moved over by
hand, CFB's pick count). Before the 27-28 regular season ends:

1. Count the regular-season Saturdays (2026 had 13, so "Wk 14" sat empty).
2. Pull the real bowl and playoff calendar once it's announced and write
   every postseason period's dates, `picks_per_player`, and Sunday flip
   in one migration, then show Ryan the whole schedule as a calendar
   for a yes before running it.
3. Size each period by its game count: 6 players × picks each must leave
   room in **2 bets per game** (one side per bet — see "The game"). CFB's
   ~3 games = 6 bets for 6 picks: every bet gets taken, the last picker
   gets what's left.
4. Make sure every game day falls in exactly one window — gaps (like
   Jan 3–4 almost did) mean a game shows up nowhere.
5. Check the live `periods` table afterward, not just the repo.

**Ryan's idea for 27-28: separate the bowls from the playoff.** One or more
"Bowls" periods for the non-playoff bowls, then CFP periods for the
playoff games, instead of slicing December by date. Ryan expects the
playoff to grow to 24 teams for 27-28 — confirm the format and dates
first, don't assume. More playoff games make this work better: a round
or two per period gives plenty of slots for 2 picks each. Two rules
still hold: (a) a single game has only 2 bets (one side per bet), so a
title-game-only period can't give 6 players a pick — keep the title with the semis;
(b) playoff and bowl games share dates, so date windows alone can't
sort them. Two code changes needed before this can run, built and
tested in the offseason, not during bowl week — **both got built on
Christmas 2026 instead**, when Ryan split the 26-27 quarterfinals into
their own CFP 1 period (see "Overlapping periods" above): the never-re-import rule in
`lib/lines.ts`, and season-wide sync/grading/Scoreboard. What's still
manual: deciding which games are playoff games. That was done by hand
(Ryan named the quarterfinals; the migration moved them). And size
playoff periods for one side per bet: 26-27's semis + title period was
dropped because 3 games = 6 bets for 6 players. For 27-28,
consider tagging them automatically from ESPN's event notes ("College
Football Playoff Quarterfinal") instead of by hand.

## Open questions — ask Ryan, don't guess

- Nothing blocking.

## Verification

`db/schema.sql` has been loaded into real Postgres and tested: the Picks board,
pick entry, editing with audit trail, slot release on edit, collision rejection,
manual line override, live cover margins, the weekly grid, and the payout view
reproducing all 20 historical payouts exactly. Re-run those if you touch the
payout view, `draft_position()`, or the audit triggers.

**TEST 9** covers `weekend_preview_locks`: a Lock call matching its pick's
result (both directions), missing it, an ungraded pick, and a push — all
graded correctly against a fresh load of `schema.sql`. **Not yet covered:** an
actual call to `lib/preview.ts` against a real Anthropic key (nothing in this
repo can safely fabricate an API key to test that end-to-end) — if the stored
JSON from a real generation ever looks wrong, that's the untested seam to
check first.

**TEST 12** covers `next_picker()`: nobody's picked (first name in order),
one pick moves it to the next name, a player finishing their whole
allotment out of turn does NOT skip past whoever's actually still owed a
turn, a real turn-taker's pick moves it on to round 2, and everyone
finishing returns zero rows — all against a fresh load of `schema.sql`.
Re-run this if you touch `draft_board()` or `next_picker()`.
