import { useEffect, useRef, useState } from "react";
import { type Calibration, DEFAULT_CALIBRATION } from "../engine/calibration.js";
import { type DayState, stepDay } from "../engine/day.js";
import { buildDay, dayRng } from "../engine/experiment.js";
import { computeMetrics } from "../engine/metrics.js";
import { applyDiffs, FLORIDA_TODAY, INTERVENTIONS, type Policy } from "../engine/policy.js";
import { drawLineChart, drawUtilBars } from "../sim/charts.js";
import { makeFloorPlan } from "../sim/layout.js";
import { type Dot, drawOffice, stepDots, syncDots } from "../sim/render.js";
import { Controls } from "./Controls.js";

const SEED = 1;

/** The redesign as it was designed, before anything was measured. Deliberately
 *  not the greedily-selected bundle the Interventions tab reports — this is the
 *  hypothesis the measurement was built to test, kept so the two can disagree. */
const BUNDLE_IDS = [
  "prefill",
  "must-start-online",
  "self-checkin",
  "triage-at-booking",
  "paperless",
  "waitlist",
  "identity-bound",
  "lottery",
  "door-doc-check",
];

const NEW_SYSTEM: Policy = applyDiffs(
  FLORIDA_TODAY,
  INTERVENTIONS.filter((i) => BUNDLE_IDS.includes(i.id)).map((i) => i.diff),
);

const SPEEDS = [2, 6, 15, 40] as const;

type WorldState = {
  left: DayState;
  right: DayState;
  dotsL: Map<string, Dot>;
  dotsR: Map<string, Dot>;
  histL: number[];
  histR: number[];
};

function buildWorld(cal: Calibration): WorldState {
  return {
    left: buildDay(FLORIDA_TODAY, cal, SEED),
    right: buildDay(NEW_SYSTEM, cal, SEED),
    dotsL: new Map(),
    dotsR: new Map(),
    histL: [],
    histR: [],
  };
}

export function Lab() {
  const [cal, setCal] = useState<Calibration>(DEFAULT_CALIBRATION);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(6);
  const [runId, setRunId] = useState(0);
  const [finished, setFinished] = useState(false);
  const [tick, setTick] = useState(0);
  const canvas = useRef<HTMLCanvasElement>(null);
  const chart = useRef<HTMLCanvasElement>(null);
  const speedRef = useRef(speed);

  // Read fresh inside the animation loop instead of restarting its effect on
  // every speed change — a speed change is a playback-rate tweak, not a new run.
  useEffect(() => {
    speedRef.current = speed;
  }, [speed]);

  const world = useRef<WorldState | null>(null);
  if (world.current === null) world.current = buildWorld(cal);

  useEffect(() => {
    world.current = buildWorld(cal);
    setFinished(false);
  }, [cal, runId]);

  useEffect(() => {
    const w = world.current;
    if (w === null) return; // populated above and by the reset effect, which runs first in this commit

    let raf = 0;
    let frames = 0;
    let lastTimeMs: number | null = null;
    let accMinutes = 0;
    const planL = makeFloorPlan(20, 44, 418, 224, cal.counters);
    const planR = makeFloorPlan(478, 44, 418, 224, cal.counters);
    const rngL = dayRng(SEED);
    const rngR = dayRng(SEED);

    const frame = (timeMs: number): void => {
      // First call has no prior timestamp to diff against — prime it and bail.
      if (lastTimeMs === null) {
        lastTimeMs = timeMs;
        raf = requestAnimationFrame(frame);
        return;
      }
      const dtSeconds = (timeMs - lastTimeMs) / 1000;
      lastTimeMs = timeMs;

      const simDone =
        w.left.done.length === w.left.visits.size && w.right.done.length === w.right.visits.size;
      if (!simDone) {
        // Whole-minute steps only: the engine's self-serve doc check compares
        // queuedMinute === s.minute and only holds at dt = 1.
        accMinutes += speedRef.current * dtSeconds;
        while (accMinutes >= 1) {
          stepDay(w.left, 1, FLORIDA_TODAY, cal, rngL);
          stepDay(w.right, 1, NEW_SYSTEM, cal, rngR);
          accMinutes -= 1;
          if (w.left.minute % 5 === 0) {
            w.histL.push(computeMetrics(w.left, cal).avgWaitMinutes);
            w.histR.push(computeMetrics(w.right, cal).avgWaitMinutes);
          }
        }
      }

      // Dots keep animating toward the exit after the day itself is done —
      // this is what lets departed people visibly walk off the floor plan.
      syncDots(w.dotsL, w.left, planL);
      syncDots(w.dotsR, w.right, planR);
      stepDots(w.dotsL, 1.8);
      stepDots(w.dotsR, 1.8);

      const g = canvas.current?.getContext("2d");
      if (g) {
        g.fillStyle = "#0f1319";
        g.fillRect(0, 0, 916, 300);
        drawOffice(g, planL, w.left, w.dotsL, FLORIDA_TODAY, "TODAY — 3 LINES, PAPER LIST", false);
        drawOffice(g, planR, w.right, w.dotsR, NEW_SYSTEM, "NEW SYSTEM", true);
      }

      const gc = chart.current?.getContext("2d");
      if (gc) {
        gc.fillStyle = "#0f1319";
        gc.fillRect(0, 0, 916, 150);
        drawLineChart(
          gc,
          { x: 14, y: 24, w: 580, h: 108 },
          [
            { values: w.histL, color: "#ff6b8a" },
            { values: w.histR, color: "#7ee081" },
          ],
          "AVERAGE WAIT OVER THE DAY",
        );
        drawUtilBars(gc, { x: 660, y: 24, w: 110, h: 108 }, w.left.counters, "#ff6b8a");
        drawUtilBars(gc, { x: 786, y: 24, w: 110, h: 108 }, w.right.counters, "#7ee081");
      }

      frames += 1;
      const dotsClear = w.dotsL.size === 0 && w.dotsR.size === 0;
      if (simDone && dotsClear) {
        setFinished(true);
        setTick((t) => (t + 1) % 1_000_000); // flush the frozen KPI/canvas state to one last render
        return; // stop scheduling — the run is fully over
      }

      // Canvas repaints every frame on its own; React only drives the KPI strip,
      // so re-render at ~4Hz instead of 60.
      if (frames % 15 === 0) setTick((t) => (t + 1) % 1_000_000);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [cal, runId]);

  const w = world.current;
  const mL = computeMetrics(w.left, cal);
  const mR = computeMetrics(w.right, cal);
  const fmt = (m: number): string =>
    m < 60 ? `${Math.round(m)}m` : `${Math.floor(m / 60)}h ${Math.round(m % 60)}m`;
  const pct = (s: number): string => `${Math.round(s * 100)}%`;
  const displayMinute = Math.min(w.left.minute, cal.closeMinute);
  const hh = Math.floor(displayMinute / 60);
  const mm = Math.floor(displayMinute % 60);

  return (
    <div className="panel" data-tick={tick}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          marginBottom: 10,
        }}
      >
        <div style={{ font: "600 15px ui-monospace, monospace" }}>
          {`${hh > 12 ? hh - 12 : hh}:${String(mm).padStart(2, "0")} ${hh < 12 ? "AM" : "PM"}`}
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <div className="tabs" style={{ margin: 0 }} role="group" aria-label="Simulation speed">
            {SPEEDS.map((s) => (
              <button key={s} type="button" aria-selected={speed === s} onClick={() => setSpeed(s)}>
                {s}m/s
              </button>
            ))}
          </div>
          <button
            type="button"
            className="mock-button"
            disabled={!finished}
            onClick={() => setRunId((n) => n + 1)}
          >
            Replay
          </button>
        </div>
      </div>
      <canvas ref={canvas} width={916} height={300} />
      <canvas ref={chart} width={916} height={150} />
      <p style={{ color: "#5d6c7e", fontSize: 12, margin: "8px 0 0" }}>
        The right-hand office is the <b>designed</b> redesign — the nine levers picked before
        anything was measured, including two (waitlist auto-promotion, identity-bound booking) that
        measured as individually harmful to average wait. It is not the measured-optimal bundle; the
        Interventions tab reports what the replicated experiment actually selected. One seed, one
        day, no variance — the numbers below will move if you change the seed or the sliders.
      </p>
      <div className="kpis">
        <div className="kpi">
          <div className="k">Avg wait</div>
          <div className="vs">
            <span className="bad">{fmt(mL.avgWaitMinutes)}</span>
            <span className="arrow">→</span>
            <span className="good">{fmt(mR.avgWaitMinutes)}</span>
          </div>
        </div>
        <div className="kpi">
          <div className="k">p90 wait</div>
          <div className="vs">
            <span className="bad">{fmt(mL.p90WaitMinutes)}</span>
            <span className="arrow">→</span>
            <span className="good">{fmt(mR.p90WaitMinutes)}</span>
          </div>
        </div>
        <div className="kpi">
          <div className="k">Served</div>
          <div className="vs">
            <span className="bad">{mL.served}</span>
            <span className="arrow">→</span>
            <span className="good">{mR.served}</span>
          </div>
        </div>
        <div className="kpi">
          <div className="k">Turned away</div>
          <div className="vs">
            <span className="bad">{mL.turnedAwayDocs}</span>
            <span className="arrow">→</span>
            <span className="good">{mR.turnedAwayDocs}</span>
          </div>
        </div>
        <div className="kpi">
          <div className="k">Gave up and left</div>
          <div className="vs">
            <span className="bad">{mL.abandoned}</span>
            <span className="arrow">→</span>
            <span className="good">{mR.abandoned}</span>
          </div>
        </div>
        <div className="kpi">
          <div className="k">Served under 15m</div>
          <div className="vs">
            <span className="bad">{pct(mL.under15Share)}</span>
            <span className="arrow">→</span>
            <span className="good">{pct(mR.under15Share)}</span>
          </div>
        </div>
      </div>
      <Controls cal={cal} onChange={setCal} />
    </div>
  );
}
