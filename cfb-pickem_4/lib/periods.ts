/**
 * Which period is "open" for picks. Still fundamentally manual by design —
 * nothing here infers it from game dates or scores — but two paths now
 * change it instead of a hand-written SQL UPDATE:
 *
 *   1. A Sunday-noon-Central cron (vercel.json -> /api/advance-period)
 *      moves the pool forward exactly one period, every week, all season.
 *   2. The "Change week" selector on the Picks page, for anyone who needs
 *      to override that -- jump ahead, back, or skip a period (bowls
 *      don't line up one-per-week the way the regular season does).
 *
 * Both funnel through setOpenPeriod() below, so there's exactly one place
 * that ever writes periods.status.
 */

import { db, activePeriod } from "./db";
import { APP_TIMEZONE, todayKeyIn } from "./time";

export type AdvanceResult =
  | { advanced: true; from: string; to: string }
  | { advanced: false; reason: string };

/**
 * Whether the open period still has more than this weekend left, judged
 * from its window_end (periods table) in the pool's own timezone.
 *
 * Every period's window ends on a MONDAY (Monday-night games belong to the
 * week they're played in), and the cron fires on SUNDAY -- so "ends
 * tomorrow or sooner" means this is the Sunday to flip. A window ending
 * later than tomorrow means the period spans more weekends, so hold.
 * Regular-season weeks are a single Tue-Mon week, so this is a no-op for
 * them; it's what lets a multi-week bowl period stay open across several
 * Sundays instead of being bumped forward every week. A period with no
 * window falls back to the old behavior (advance every Sunday).
 */
export function periodStillRunning(windowEnd: string | null | undefined, now = new Date()): boolean {
  if (!windowEnd) return false;
  const tomorrow = todayKeyIn(APP_TIMEZONE, new Date(now.getTime() + 86_400_000));
  return windowEnd > tomorrow;
}

/**
 * The period that comes after `current`: the next one by seq whose window
 * hasn't already ended (or that has no window). Shared by the Sunday cron
 * and the Picks page's "all picks are in" note, so both agree on "next."
 *
 * The skip matters when periods overlap (Dec 2026): CFP 1 (the
 * quarterfinals, Dec 30 - Jan 1) comes after Bowl 2 by seq but ends first.
 * If Bowl 2 is somehow still open on Sun Jan 3, plain seq+1 would open
 * CFP 1 after its games are over; this skips it (and, with nothing after
 * it in 26-27, leaves Bowl 2 open).
 */
export function nextPeriodAfter<P extends { seq: number; window_end?: string | null }>(
  periods: P[],
  current: { seq: number },
  now = new Date()
): P | null {
  const today = todayKeyIn(APP_TIMEZONE, now);
  return (
    [...periods]
      .filter((p) => p.seq > current.seq)
      .sort((a, b) => a.seq - b.seq)
      .find((p) => !p.window_end || p.window_end >= today) ?? null
  );
}

/** Close whatever period is open, open the next one by seq -- unless the
 * open period's own dates say it runs past this weekend (see
 * periodStillRunning). If nothing is currently open, opens the earliest
 * 'upcoming' period instead of guessing which one "next" means. */
export async function advanceToNextPeriod(): Promise<AdvanceResult> {
  const active = await activePeriod();
  if (!active) return { advanced: false, reason: "no active season" };
  const { periods } = active;

  const currentlyOpen = periods.find((p: any) => p.status === "open");
  if (currentlyOpen && periodStillRunning(currentlyOpen.window_end)) {
    return {
      advanced: false,
      reason: `"${currentlyOpen.label}" runs through ${currentlyOpen.window_end} -- holding`,
    };
  }
  if (!currentlyOpen) {
    const first = periods.find((p: any) => p.status === "upcoming");
    if (!first) return { advanced: false, reason: "no upcoming period to open" };
    await setOpenPeriod(null, first.id);
    return { advanced: true, from: "(none open)", to: first.label };
  }

  const next = nextPeriodAfter(periods, currentlyOpen);
  if (!next) {
    return {
      advanced: false,
      reason: `no period after "${currentlyOpen.label}" (seq ${currentlyOpen.seq}) -- season's over`,
    };
  }

  await setOpenPeriod(currentlyOpen.id, next.id);
  return { advanced: true, from: currentlyOpen.label, to: next.label };
}

export type SetPeriodResult =
  | { ok: true; label: string }
  | { ok: false; reason: string };

/** Set a specific period 'open' by id, e.g. from the Picks-page selector.
 * Locks whichever period was open before, if any and if different. */
export async function setOpenPeriodById(periodId: string): Promise<SetPeriodResult> {
  const active = await activePeriod();
  if (!active) return { ok: false, reason: "No active season." };

  const target = active.periods.find((p: any) => p.id === periodId);
  if (!target) return { ok: false, reason: "That period doesn't exist." };

  const currentlyOpen = active.periods.find((p: any) => p.status === "open");
  await setOpenPeriod(currentlyOpen?.id ?? null, target.id);
  return { ok: true, label: target.label };
}

async function setOpenPeriod(fromPeriodId: string | null, toPeriodId: string) {
  const s = db();
  // 'locked', not 'final': games in the outgoing period may not all be
  // graded yet (the auto-advance in particular doesn't wait to check) --
  // 'locked' means "no new picks," not "fully settled." gradeFinished()
  // (lib/sync.ts) is what actually grades picks, independent of this.
  if (fromPeriodId && fromPeriodId !== toPeriodId) {
    await s.from("periods").update({ status: "locked" }).eq("id", fromPeriodId);
  }
  await s.from("periods").update({ status: "open" }).eq("id", toPeriodId);
}
