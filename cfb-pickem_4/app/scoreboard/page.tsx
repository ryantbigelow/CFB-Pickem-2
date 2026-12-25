import { db, activePeriod, LivePick } from "@/lib/db";
import { syncSeason } from "@/lib/sync";
import { readCredits, creditsSummary } from "@/lib/lines";
import LocalTime from "@/app/local-time";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function Scoreboard() {
  let active;
  try {
    active = await activePeriod();
  } catch (e: any) {
    return <p className="sub">{e.message}</p>;
  }
  if (!active) return <p className="sub">No active season.</p>;

  // Pull fresh scores before rendering. Throttled to once every 25s and a
  // no-op when nothing has kicked off, so an idle tab costs nothing. This is
  // what replaces the cron Vercel's free plan won't run. Covers every
  // period with ungraded picks, not just the open one (lib/sync.ts).
  await syncSeason(active);

  // Read-only — this page never calls the odds API itself, it just shows
  // the count the Picks page last saw.
  const credits = await readCredits();

  // Which periods are on the board: the open one, plus any other period
  // of the season that still has a picked game in play, or one that kicked
  // off in the last 36 hours (so last night's finals don't vanish the
  // moment a new period opens). Since Dec 2026 two periods can overlap --
  // Bowl 2's last bowls run while CFP 1 (the quarterfinals) is open -- and
  // the board used to show only the open period, so the other one's games
  // simply disappeared. Old weeks stay off: once every pick is final and
  // more than 36h old, its period drops away by itself.
  const labels = new Map(active.periods.map((p: any) => [p.id as string, p.label as string]));
  const { data } = await db()
    .from("live_picks")
    .select("*")
    .in("period_id", [...labels.keys()])
    .order("kickoff");

  const all = (data ?? []) as LivePick[];
  const recent = Date.now() - 36 * 60 * 60 * 1000;
  const onBoard = new Set<string>([active.period.id]);
  for (const p of all) {
    if (p.status !== "final" || Date.parse(p.kickoff) > recent) onBoard.add(p.period_id);
  }
  const picks = all.filter((p) => onBoard.has(p.period_id));
  // Only label cards when there's more than one period to tell apart.
  const boardOrder = active.periods.filter((p: any) => onBoard.has(p.id));
  const periodLabel = (id: string) => (boardOrder.length > 1 ? labels.get(id) ?? null : null);
  const live = picks.filter((p) => p.status === "in_progress");
  const done = picks.filter((p) => p.status === "final");
  const soon = picks.filter((p) => p.status === "scheduled");

  return (
    <>
      {/* The page refreshes itself so it can be left open on a laptop
          during the games. 30s is well inside ESPN's update cadence. */}
      <meta httpEquiv="refresh" content="30" />

      <h1>Scoreboard</h1>
      <p className="sub">
        {boardOrder.length > 1 && `${boardOrder.map((p: any) => p.label).join(" + ")} · `}
        {live.length} in progress · {done.length} final · {soon.length} to come
        · refreshes every 30s
        {creditsSummary(credits) && ` · odds API: ${creditsSummary(credits)}`}
      </p>

      {picks.length === 0 && (
        <div className="card">
          <div className="empty">No picks in for this week yet.</div>
        </div>
      )}

      {[
        ["In progress", live],
        ["Final", done],
        ["Upcoming", soon],
      ].map(([title, rows]) => {
        const list = rows as LivePick[];
        if (!list.length) return null;
        return (
          <section key={title as string} style={{ marginBottom: 22 }}>
            <p className="sub" style={{ marginBottom: 10 }}>
              {title as string}
            </p>
            <div className="live">
              {list.map((p) => (
                <Card key={p.pick_id} p={p} period={periodLabel(p.period_id)} />
              ))}
            </div>
          </section>
        );
      })}
    </>
  );
}

function Card({ p, period }: { p: LivePick; period: string | null }) {
  const started = p.home_score !== null;
  const state =
    p.margin === null ? null : p.margin > 0 ? "cover" : p.margin < 0 ? "lose" : "push";
  const word =
    p.status === "final"
      ? state === "cover" ? "WON" : state === "lose" ? "LOST" : "PUSH"
      : state === "cover" ? "COVERING" : state === "lose" ? "LOSING" : "PUSH";

  // Once a game is final, tint the whole card so a graded pick reads at a
  // glance — green for a correct pick, red for a wrong one. Pushes stay
  // neutral; they're neither.
  const graded =
    p.status === "final"
      ? state === "cover" ? "graded-win" : state === "lose" ? "graded-loss" : ""
      : "";

  const body = (
    <>
      <div className="top">
        <span>
          {p.player}
          {period && <span className="per"> · {period}</span>}
        </span>
        <span>
          {/* Channel first ("ESPN · 2:30 PM"), dropped once the game's
              over -- nobody needs to know where a finished game aired.
              Null until ESPN publishes the assignment (lib/scores.ts). */}
          {p.status !== "final" && p.tv ? `${p.tv} · ` : ""}
          {p.status === "final"
            ? "Final"
            : p.period_clock ?? <LocalTime iso={p.kickoff} />}
        </span>
      </div>

      <div className="score">
        <span>{p.away_team}</span>
        <span>{p.away_score ?? "–"}</span>
      </div>
      <div className="score">
        <span>{p.home_team}</span>
        <span>{p.home_score ?? "–"}</span>
      </div>

      {/* A game ESPN matching couldn't place gets no scores, no grade, no
          link, and no channel -- and used to sit there silently until
          someone noticed the grade was missing. Say so on the card. The
          fix is in lib/scores.ts (findEspnMatch) or, for a one-off, pin
          games.espn_id by hand in Supabase. */}
      {!p.espn_id && (
        <div className="unmatched">Not matched to ESPN yet — no live score until it is</div>
      )}
      <div className="bet" style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
        <span>{p.bet}</span>
        {started && state && <span className={`pill ${state}`}>{word}</span>}
      </div>
    </>
  );

  // Only linkable once ESPN's game id has been matched (lib/sync.ts sets it
  // on the first successful score sync) -- a game that hasn't matched yet
  // stays a plain card instead of a dead link.
  if (p.espn_id) {
    return (
      <a
        className={`lg ${graded}`}
        href={`https://www.espn.com/college-football/game/_/gameId/${p.espn_id}`}
        target="_blank"
        rel="noopener noreferrer"
      >
        {body}
      </a>
    );
  }
  return <div className={`lg ${graded}`}>{body}</div>;
}
