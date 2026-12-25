import { db, activePeriod, GridRow, Payout } from "@/lib/db";
import { money } from "@/lib/format";
import MoneyChart, { MoneySeries } from "./money-chart";

export const dynamic = "force-dynamic";

export default async function Results() {
  let active;
  try {
    active = await activePeriod();
  } catch (e: any) {
    return <p className="sub">{e.message}</p>;
  }
  if (!active) return <p className="sub">No active season.</p>;

  const [{ data: grid }, { data: pay }, { data: seasonRow }] = await Promise.all([
    db().from("weekly_grid").select("*").eq("season_id", active.season.id).order("seq"),
    db().from("payouts").select("*").eq("season_id", active.season.id),
    db().from("seasons").select("stake_usd").eq("id", active.season.id).single(),
  ]);

  const rows = (grid ?? []) as GridRow[];
  const payouts = ((pay ?? []) as Payout[]).sort((a, b) => b.net_usd - a.net_usd);

  // Player columns in draft order where possible, else alphabetical.
  const names = [...new Set(rows.map((r) => r.name))].sort();
  // Which periods get a row: any period where something has been graded,
  // plus every period still to come (open or upcoming) as a blank row, so
  // the grid shows the whole rest of the season like the old spreadsheet
  // (Ryan, Dec 2026). What stays hidden is a period that's already behind
  // us with nothing graded -- Wk 14, skipped in 2026 because the calendar
  // only had 13 regular-season Saturdays -- which used to show as a
  // confusing blank line.
  const played = new Set(rows.filter((r) => r.w + r.l > 0).map((r) => r.seq));
  const periods: [number, string][] = active.periods
    .filter((p: any) => played.has(p.seq) || p.status === "open" || p.status === "upcoming")
    .map((p: any) => [p.seq as number, p.label as string]);

  const cell = (seq: number, name: string) =>
    rows.find((r) => r.seq === seq && r.name === name);

  const totals = Object.fromEntries(
    names.map((n) => {
      const w = rows.filter((r) => r.name === n).reduce((s, r) => s + r.w, 0);
      const l = rows.filter((r) => r.name === n).reduce((s, r) => s + r.l, 0);
      return [n, { w, l }];
    })
  );

  // net_usd per player, keyed by name, for the money row under Total —
  // same layout as Ryan's old spreadsheet: one cell, spanning both of a
  // player's W/L columns, centered directly beneath their season total.
  const netByName = Object.fromEntries(
    (payouts as Payout[]).map((p) => [p.name, p.net_usd])
  );

  const anyPlayed = rows.some((r) => r.w + r.l > 0);

  // The running money chart: each player's cumulative net $ after every
  // period that has graded picks, starting from $0. Same formula as the
  // payouts view (CLAUDE.md, "Money"), applied one period at a time:
  //   stake x [ n x (your W-L that week) - (pool's W-L that week) ]
  // so the last point is exactly the Money row. n is the roster size --
  // every roster player has a weekly_grid row, so names.length is it.
  const stake = Number(seasonRow?.stake_usd ?? 10);
  const chartPeriods = periods.filter(([seq]) => played.has(seq));
  const running = Object.fromEntries(names.map((n) => [n, [0]])) as Record<string, number[]>;
  for (const [seq] of chartPeriods) {
    const wl = names.map((n) => {
      const c = cell(seq, n);
      return c ? c.w - c.l : 0;
    });
    const pool = wl.reduce((a, b) => a + b, 0);
    names.forEach((n, i) => {
      const prev = running[n][running[n].length - 1];
      running[n].push(prev + stake * (names.length * wl[i] - pool));
    });
  }
  const chartLabels = ["Start", ...chartPeriods.map(([, label]) => label.replace(/^Wk /, ""))];
  const chartSeries: MoneySeries[] = names.map((n) => ({ name: n, values: running[n] }));

  return (
    <>
      <h1>Results</h1>
      <p className="sub">{active.season.label} · $10 per game</p>

      {!anyPlayed && (
        <div className="card">
          <div className="empty">
            Nothing graded yet — this fills in as games go final.
          </div>
        </div>
      )}

      {/* The spreadsheet grid, week down the side, players across the top.
          className="cols" scopes the centered/divided/shaded styling in
          globals.css to just this table. Each row is tagged "merged" (one
          colSpan={2} cell per player -- the name row, the Money row) or
          "pairs" (a separate W and L cell per player -- everything else),
          since the two shapes need different nth-child math to land the
          divider in the same place under every row. */}
      <div className="card" style={{ overflowX: "auto" }}>
        <table className="cols">
          <thead>
            <tr className="merged">
              <th></th>
              {names.map((n) => (
                <th key={n} colSpan={2}>
                  {n}
                </th>
              ))}
            </tr>
            <tr className="pairs">
              <th></th>
              {names.map((n) => [
                <th key={n + "w"}>W</th>,
                <th key={n + "l"}>L</th>,
              ])}
            </tr>
          </thead>
          <tbody>
            {periods.map(([seq, label]) => (
              <tr className="pairs" key={seq}>
                <td>{label}</td>
                {names.map((n) => {
                  const c = cell(seq, n);
                  const played = c && c.w + c.l > 0;
                  return [
                    <td key={n + "w"}>{played ? c!.w : ""}</td>,
                    <td key={n + "l"}>{played ? c!.l : ""}</td>,
                  ];
                })}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="pairs">
              <td>Total</td>
              {names.map((n) => [
                <td key={n + "w"}>{totals[n].w}</td>,
                <td key={n + "l"}>{totals[n].l}</td>,
              ])}
            </tr>
            {payouts.length > 0 && (
              <tr className="merged">
                <td>Money</td>
                {names.map((n) => {
                  const net = netByName[n];
                  return (
                    <td
                      key={n}
                      colSpan={2}
                      className={net === undefined ? undefined : net >= 0 ? "pos" : "neg"}
                    >
                      {net === undefined ? "" : money(net)}
                    </td>
                  );
                })}
              </tr>
            )}
          </tfoot>
        </table>
      </div>

      {chartPeriods.length > 0 && (
        <div className="card" style={{ marginTop: 18 }}>
          <h2 style={{ margin: "0 0 2px", fontSize: 17 }}>Money over the season</h2>
          <p className="sub" style={{ margin: "0 0 10px" }}>
            Each player&apos;s running total after every week. Above the line is up
            money, below is down. Hover or tap a week for everyone&apos;s number.
          </p>
          <MoneyChart labels={chartLabels} series={chartSeries} />
        </div>
      )}
    </>
  );
}
