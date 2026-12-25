"use client";

import { useEffect, useRef, useState } from "react";
import { money } from "@/lib/format";

/**
 * Running money total per player, week by week (Ryan, Dec 2026): each
 * week on the x-axis, each player's cumulative net $ on the y-axis, the
 * $0 line drawn as the axis, every player on one chart. Shows how deep
 * someone's hole got (or how high they peaked) and ends at today's
 * standing -- the last point equals the Money row in the table above.
 *
 * Drawn at the container's real pixel width (ResizeObserver), not a
 * scaled viewBox, so labels stay readable on a phone. Colors follow the
 * player, never their rank (--series-1..6 in globals.css, validated for
 * colorblind separation in light and dark). Because some light-mode
 * colors are faint against the page, every line also carries its name at
 * its end, and the legend repeats each player's now / high / low.
 */

export type MoneySeries = { name: string; values: number[] };

const M = { top: 14, right: 92, bottom: 30, left: 50 };

/** Axis money: "$0" on the zero line rather than "+$0". */
const axisMoney = (v: number) => (v === 0 ? "$0" : money(v));
/** "7" on the axis reads "Wk 7" in the tooltip. */
const fullLabel = (l: string) => (/^\d/.test(l) ? `Wk ${l}` : l);
const TIP_W = 150;
const H = 300;

export default function MoneyChart({
  labels,
  series,
}: {
  labels: string[];
  series: MoneySeries[];
}) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  const all = series.flatMap((s) => s.values);
  const lo = Math.min(0, ...all);
  const hi = Math.max(0, ...all);
  const step = niceStep((hi - lo) / 5 || 50);
  const yMin = Math.floor(lo / step) * step;
  const yMax = Math.ceil(hi / step) * step || step;

  const plotW = Math.max(w - M.left - M.right, 10);
  const plotH = H - M.top - M.bottom;
  const x = (i: number) => M.left + (labels.length > 1 ? (i / (labels.length - 1)) * plotW : 0);
  const y = (v: number) => M.top + ((yMax - v) / (yMax - yMin)) * plotH;

  const ticks: number[] = [];
  for (let v = yMin; v <= yMax + 1e-9; v += step) ticks.push(v);

  // Thin the week labels on narrow screens so they never overlap.
  const every = Math.max(1, Math.ceil((labels.length * 30) / plotW));

  // End labels: start at each line's last value, then push apart so no
  // two overlap (13px minimum), keeping them inside the plot.
  const last = labels.length - 1;
  const ends = series
    .map((s, i) => ({ i, name: s.name, v: s.values[last], ty: y(s.values[last]) }))
    .sort((a, b) => a.ty - b.ty);
  for (let k = 1; k < ends.length; k++) {
    if (ends[k].ty - ends[k - 1].ty < 13) ends[k].ty = ends[k - 1].ty + 13;
  }
  const overflow = ends.length ? ends[ends.length - 1].ty - (M.top + plotH) : 0;
  if (overflow > 0) for (const e of ends) e.ty -= overflow;

  function onMove(e: React.PointerEvent<SVGSVGElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - r.left;
    const i = Math.round(((px - M.left) / plotW) * last);
    setHover(Math.min(last, Math.max(0, i)));
  }

  const tip =
    hover === null
      ? null
      : series
          .map((s, i) => ({ i, name: s.name, v: s.values[hover] }))
          .sort((a, b) => b.v - a.v);

  return (
    <div className="moneychart">
      <div ref={box} style={{ position: "relative" }}>
        {w > 0 && (
          <svg
            width={w}
            height={H}
            role="img"
            aria-label="Running money total for each player, week by week"
            onPointerMove={onMove}
            onPointerDown={onMove}
            onPointerLeave={() => setHover(null)}
            style={{ display: "block", touchAction: "pan-y" }}
          >
            {ticks.map((v) => (
              <g key={v}>
                <line
                  x1={M.left} x2={M.left + plotW} y1={y(v)} y2={y(v)}
                  style={{ stroke: "var(--grid)", strokeWidth: 1 }}
                />
                <text x={M.left - 8} y={y(v) + 4} textAnchor="end" className="tick">
                  {axisMoney(v)}
                </text>
              </g>
            ))}

            {/* The x-axis sits at $0: above it is up money, below it is down. */}
            <line
              x1={M.left} x2={M.left + plotW} y1={y(0)} y2={y(0)}
              style={{ stroke: "var(--ink-2)", strokeWidth: 1.5 }}
            />

            {labels.map((l, i) =>
              i % every === 0 || i === last ? (
                <text key={l} x={x(i)} y={H - 10} textAnchor="middle" className="tick">
                  {l}
                </text>
              ) : null
            )}

            {hover !== null && (
              <line
                x1={x(hover)} x2={x(hover)} y1={M.top} y2={M.top + plotH}
                style={{ stroke: "var(--line)", strokeWidth: 1 }}
              />
            )}

            {series.map((s, i) => (
              <polyline
                key={s.name}
                points={s.values.map((v, j) => `${x(j)},${y(v)}`).join(" ")}
                style={{
                  fill: "none",
                  stroke: `var(--series-${(i % 6) + 1})`,
                  strokeWidth: 2,
                  strokeLinejoin: "round",
                  strokeLinecap: "round",
                }}
              />
            ))}

            {series.map((s, i) => {
              const j = hover ?? last;
              return (
                <circle
                  key={s.name}
                  cx={x(j)} cy={y(s.values[j])} r={4}
                  style={{
                    fill: `var(--series-${(i % 6) + 1})`,
                    stroke: "var(--surface)",
                    strokeWidth: 2,
                  }}
                />
              );
            })}

            {ends.map((e) => (
              <g key={e.name}>
                <line
                  x1={x(last) + 6} x2={x(last) + 12} y1={y(e.v)} y2={e.ty}
                  style={{ stroke: `var(--series-${(e.i % 6) + 1})`, strokeWidth: 1.5 }}
                />
                <text x={x(last) + 15} y={e.ty + 4} className="endlabel">
                  {e.name} {money(e.v)}
                </text>
              </g>
            ))}
          </svg>
        )}

        {tip && hover !== null && (
          <div
            className="tip"
            style={{
              // Beside the crosshair, on whichever side has more room, so it
              // never sits on top of the week being read.
              left: Math.min(
                Math.max(x(hover) > w / 2 ? x(hover) - TIP_W - 12 : x(hover) + 12, 0),
                Math.max(w - TIP_W, 0)
              ),
              top: 4,
              width: TIP_W,
            }}
          >
            <strong>{fullLabel(labels[hover])}</strong>
            {tip.map((t) => (
              <div key={t.name} className="row">
                <span>
                  <i style={{ background: `var(--series-${(t.i % 6) + 1})` }} />
                  {t.name}
                </span>
                <span>{money(t.v)}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Legend doubles as the table view: each player's current standing
          plus the highest and lowest their running total has been. */}
      <div className="legend">
        {series.map((s, i) => (
          <div key={s.name}>
            <i style={{ background: `var(--series-${(i % 6) + 1})` }} />
            <strong>{s.name}</strong> {money(s.values[last])}
            <span className="hl">
              {" "}· high {money(Math.max(...s.values))} · low {money(Math.min(...s.values))}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** 1, 2, 2.5 or 5 x a power of ten -- gridlines at round dollar amounts. */
function niceStep(raw: number) {
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const f = raw / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
}
