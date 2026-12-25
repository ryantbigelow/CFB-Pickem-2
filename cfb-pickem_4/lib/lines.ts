/**
 * Refreshing betting lines on page load, without ever running out of credits.
 *
 * THE ECONOMICS, because they drive every number in this file:
 *   - ESPN scores: free, unlimited. Sync aggressively (lib/sync.ts, 25s).
 *   - The Odds API: 500 credits/month, 2 per slate refresh. That's 250
 *     refreshes for the WHOLE SEASON — about 8 per day.
 *
 * THE RULE (Ryan's, and it's deliberately simple):
 *   Refresh lines whenever the picker loads, at most once per hour.
 *
 * That's it. No cleverness about whether the draft is finished or whether
 * games have kicked off — if you reload and it's been an hour, you get fresh
 * numbers.
 *
 * THE HOURLY FLOOR IS UNCONDITIONAL. /api/refresh (the daily cron, and
 * anyone who hits that URL by hand with the passphrase) also goes through
 * this function, with `force=true` — but force only bypasses the
 * low-credit pause below, never the clock. A repeated manual hit or a
 * duplicate cron still can't double-pull inside the hour. Learned this one
 * the hard way: the site went live and a night of manual troubleshooting
 * hits burned 200+ credits before this floor applied to `force` too.
 *
 * The ONE thing force *does* bypass is a hard credit floor, because the
 * alternative failure is worse: burning the month's budget in week two and
 * then showing no lines at all. Below CREDIT_FLOOR the automatic (Picks-page)
 * refresh pauses and says so out loud; a forced refresh still gets through,
 * just capped at once an hour like everything else.
 *
 * BUDGET REALITY: hourly, unconditional, is up to 24 refreshes a day at 2
 * credits each — 48/day against 500/month. Heavy daily use could exhaust the
 * free tier in about ten days. If that starts happening, the cheapest fix is
 * to stop refreshing once the week's picks are all in; that gate is three
 * lines and is described at the bottom of this file. Failing that, The Odds
 * API's next tier up is $30/month.
 *
 * And remember: the displayed line is a STARTING POINT. Ryan types the number
 * actually agreed in the group text, so an hour-old line is fine. It never
 * needs to be accurate to the second, which is exactly why hourly is safe in a
 * way it wouldn't be for scores.
 */

import { db } from "./db";
import {
  fetchSlate,
  BOOK,
  lastRemaining,
  CREDIT_FLOOR,
  MONTHLY_CREDIT_BUDGET,
} from "./odds";
import { APP_TIMEZONE, todayKeyIn } from "./time";

export const LINES_STALE_AFTER_MS = 60 * 60 * 1000; // once per hour

export type LinesResult = {
  refreshed: boolean;
  reason: "ok" | "fresh" | "low-credits" | "error";
  updatedAt: string | null;
  creditsLeft: number | null;
};

/** Read-only: the last credit count we saw, no API call. Safe to call from
 * any page (Picks refreshes lines and gets this as a side effect; Scoreboard
 * just wants to display it). */
export async function readCredits(): Promise<number | null> {
  if (lastRemaining !== null) return lastRemaining;
  const { data } = await db()
    .from("app_state").select("value").eq("key", "odds_credits_remaining").maybeSingle();
  return data ? Number(data.value) : null;
}

/** "123 used · 377 left" for the odds-API-pulls counter, or null before
 * we've ever made a call. */
export function creditsSummary(creditsLeft: number | null): string | null {
  if (creditsLeft === null) return null;
  const used = Math.max(0, MONTHLY_CREDIT_BUDGET - creditsLeft);
  return `${used} used · ${creditsLeft} left`;
}

async function writeCredits(n: number | null) {
  if (n === null) return;
  await db().from("app_state").upsert({
    key: "odds_credits_remaining",
    value: String(n),
    updated_at: new Date().toISOString(),
  });
}

export async function refreshLinesIfStale(
  period: {
    id: string;
    season_id?: string;
    window_start?: string | null;
    window_end?: string | null;
  },
  force = false
): Promise<LinesResult> {
  const s = db();

  const { data: games } = await s
    .from("games").select("id,kickoff,lines_updated").eq("period_id", period.id);

  const freshest = (games ?? []).reduce(
    (max, g) => Math.max(max, g.lines_updated ? Date.parse(g.lines_updated) : 0),
    0
  );
  const updatedAt = freshest ? new Date(freshest).toISOString() : null;
  const credits = await readCredits();
  const stop = (reason: LinesResult["reason"]): LinesResult => ({
    refreshed: false, reason, updatedAt, creditsLeft: credits,
  });

  // The hourly floor is unconditional — even a forced call (the daily cron,
  // or a manual hit on /api/refresh) will not double-pull within the hour.
  // This is what actually stops the odds API bill from a repeated manual
  // hit or a duplicate cron: force only ever meant "bypass the low-credit
  // pause below," never "ignore the clock."
  if (Date.now() - freshest < LINES_STALE_AFTER_MS) return stop("fresh");

  if (!force) {
    // The one safety net for the automatic (Picks-page) path. Running dry
    // mid-season is worse than a stale line. force bypasses this one on
    // purpose — the cron and manual troubleshooting should still get
    // through when credits are tight, just never more than once an hour.
    if (credits !== null && credits < CREDIT_FLOOR) return stop("low-credits");
  }

  // A game belongs to exactly one period. Since Dec 2026 periods can
  // share dates (the CFP quarterfinals moved out of Bowl 2 into CFP 1,
  // on the same days as other bowls), so the window alone can't decide
  // it any more: skip any event that already has a row in ANOTHER period
  // of this season. Without this, Bowl 2's next hourly refresh would
  // re-import the quarterfinals right back into Bowl 2 (the upsert below
  // is keyed on period_id + external_id, so the same game can land in
  // two periods). Moving a game between periods is therefore a hand edit
  // of games.period_id, and it stays put.
  //
  // Looked up BEFORE the paid odds call, and fails closed: if we can't
  // tell which games are claimed, skip this round entirely (no credits
  // spent) rather than risk duplicating one. Only games from yesterday on
  // matter -- fetchSlate() returns upcoming games only.
  let elsewhere = new Set<string>();
  if (period.season_id) {
    const { data: siblings, error: sibErr } = await s
      .from("periods").select("id")
      .eq("season_id", period.season_id).neq("id", period.id);
    if (sibErr) {
      console.error("[lines] period lookup failed:", sibErr);
      return stop("error");
    }
    const siblingIds = (siblings ?? []).map((p: any) => p.id as string);
    if (siblingIds.length) {
      const { data: claimed, error: claimErr } = await s
        .from("games").select("external_id")
        .in("period_id", siblingIds)
        .gte("kickoff", new Date(Date.now() - 86_400_000).toISOString());
      if (claimErr) {
        console.error("[lines] claimed-games lookup failed:", claimErr);
        return stop("error");
      }
      elsewhere = new Set((claimed ?? []).map((g: any) => g.external_id as string));
    }
  }

  try {
    const events = await fetchSlate();
    const stamp = new Date().toISOString();

    // fetchSlate() returns EVERY upcoming NCAAF game in the country, not
    // just this week's -- there's no such thing as "this week" to The Odds
    // API. Without this filter, every game still on the schedule at all
    // gets tagged with whatever period happens to be open right now. That's
    // exactly what let Week 2 and Week 3's games bleed into Week 4's Picks
    // tab: each week's refresh, while ITS period was open, imported the
    // entire remaining season under its own period_id, and those rows never
    // got cleaned up once the period moved on. window_start/window_end
    // (periods table -- see db/schema.sql) are this period's real calendar
    // dates; skip anything outside them. A period with no window set (the
    // postseason, until its dates are known) keeps the old unfiltered
    // behavior -- safe there since the regular season's games are long done
    // by the time those periods open.
    //
    // The day a game "falls on" has to be judged in the pool's own
    // timezone, not raw UTC -- a Monday-night game kicking off at 8pm
    // Central is already Tuesday in UTC. Slicing the ISO string directly
    // would misfile it into the following week, right at the boundary
    // where it matters most. This is the exact ambiguity lib/time.ts was
    // written to close (see its own comment) -- reuse it here rather than
    // reintroduce a raw UTC slice.
    const inWindow = (iso: string) => {
      if (!period.window_start || !period.window_end) return true;
      const day = todayKeyIn(APP_TIMEZONE, new Date(iso));
      return day >= period.window_start && day <= period.window_end;
    };
    const inWindowEvents = events.filter((e) => inWindow(e.commence_time));

    // Skip games another period already owns (looked up above, before
    // the paid call).
    const inScope = inWindowEvents.filter((e) => !elsewhere.has(e.id));

    const rows = inScope.map((e) => {
      const bk = e.bookmakers?.find((b) => b.key === BOOK);
      const spreads = bk?.markets?.find((m) => m.key === "spreads");
      const totals = bk?.markets?.find((m) => m.key === "totals");
      const home = spreads?.outcomes?.find((o) => o.name === e.home_team);
      return {
        period_id: period.id,
        external_id: e.id,
        home_team: e.home_team,
        away_team: e.away_team,
        kickoff: e.commence_time,
        current_spread: home?.point ?? null,
        current_total: totals?.outcomes?.[0]?.point ?? null,
        lines_updated: stamp,
      };
    });

    if (rows.length) {
      // Upsert only touches games.current_*. picks.line is never written here
      // — a frozen line stays frozen no matter how often this runs.
      await s.from("games").upsert(rows, { onConflict: "period_id,external_id" });
    }

    await writeCredits(lastRemaining);
    return {
      refreshed: true, reason: "ok", updatedAt: stamp, creditsLeft: lastRemaining,
    };
  } catch (e) {
    console.error("[lines] refresh failed:", e);
    return stop("error");
  }
}

/** "12 minutes ago" for the picker's freshness note. */
export function ago(iso: string | null): string {
  if (!iso) return "never";
  const mins = Math.floor((Date.now() - Date.parse(iso)) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.round(hrs / 24)}d ago`;
}

/* ---------------------------------------------------------------------
 * IF CREDITS GET TIGHT — the cheapest saver, drop this into the !force
 * block above. It stops refreshing once every pick for the week is in,
 * which is when a fresher line stops mattering anyway:
 *
 *   const [{ count: made }, { count: roster }] = await Promise.all([
 *     s.from("picks").select("id", { count: "exact", head: true })
 *       .eq("period_id", period.id),
 *     s.from("season_players").select("player_id", { count: "exact", head: true }),
 *   ]);
 *   if ((made ?? 0) >= (roster ?? 6) * picksPerPlayer) return stop("fresh");
 * ------------------------------------------------------------------- */
