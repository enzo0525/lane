import { useState } from "react";
import { DEFAULT_CALIBRATION } from "../engine/calibration.js";
import {
  type ExperimentResult,
  type LeverResult,
  runExperiment,
  stableBundle,
  type StableResult,
} from "../engine/experiment.js";
import { INTERVENTIONS } from "../engine/policy.js";

const REPLICATIONS = 20;
const SEEDS = [1234, 7, 99, 5555] as const;
const RANK_SEED = SEEDS[0];

const MODELED_COUNT = INTERVENTIONS.filter(
  (i) => i.kind === "modeled" || i.kind === "policyModeled",
).length;
const UNMODELED_COUNT = INTERVENTIONS.length - MODELED_COUNT;

/** A lever is simulated unless it was short-circuited to the baseline, in which
 *  case its mean IS the baseline and every delta below is a meaningless zero. */
function isSimulated(l: LeverResult): boolean {
  return l.intervention.kind === "modeled" || l.intervention.kind === "policyModeled";
}

export function Board() {
  const [result, setResult] = useState<StableResult | null>(null);
  const [progress, setProgress] = useState(0);

  // One seed per macrotask. setTimeout rather than requestAnimationFrame
  // because rAF callbacks run before paint, so the progress label would not
  // appear until the work it describes had already finished.
  const run = (): void => {
    const done: ExperimentResult[] = [];
    const step = (i: number): void => {
      const seed = SEEDS[i];
      if (seed === undefined) {
        setProgress(SEEDS.length + 1);
        setTimeout(() => {
          setResult(stableBundle(done, DEFAULT_CALIBRATION, REPLICATIONS, SEEDS));
          setProgress(0);
        }, 0);
        return;
      }
      setProgress(i + 1);
      setTimeout(() => {
        done.push(runExperiment(DEFAULT_CALIBRATION, REPLICATIONS, seed));
        step(i + 1);
      }, 0);
    };
    step(0);
  };

  if (!result) {
    const label =
      progress === 0
        ? "Run the experiment"
        : progress > SEEDS.length
          ? "Selecting the stable bundle…"
          : `Running seed ${progress} of ${SEEDS.length}…`;
    return (
      <div className="panel">
        <p style={{ color: "#8b9bb0" }}>
          Ranks the {MODELED_COUNT} modeled interventions against the same seeded day,{" "}
          {REPLICATIONS} replications each, then builds the bundle by greedy selection at{" "}
          {SEEDS.length} separate seeds and keeps only the levers that survive at least{" "}
          {SEEDS.length - 1} of them. The other {UNMODELED_COUNT} are listed with the reason they
          are not modeled, and never simulated. Takes about ten seconds.
        </p>
        <button className="mock-button" onClick={run} disabled={progress !== 0}>
          {label}
        </button>
      </div>
    );
  }

  const fmt = (m: number): string => `${m > 0 ? "+" : ""}${Math.round(m)}m`;
  const num = (n: number): string => `${n > 0 ? "+" : ""}${Math.round(n)}`;
  const chosen = new Set(result.stable.map((l) => l.intervention.id));
  const ranking = result.ranking;
  const freq = (n: number): string => `${n}/${SEEDS.length} seeds`;

  return (
    <div className="panel">
      <h3 style={{ margin: "0 0 6px" }}>Reproducible bundle</h3>
      <p style={{ color: "#8b9bb0", fontSize: 13 }}>
        {result.stable.length === 0
          ? "No lever survived at enough seeds."
          : result.stable.map((l, i) => (
              <span key={l.intervention.id}>
                {i > 0 ? " · " : ""}
                {l.intervention.label} <span className="est">{freq(l.selectedAt)}</span>
              </span>
            ))}
      </p>
      <p style={{ color: "#8b9bb0", fontSize: 13 }}>
        Average wait <b className="bad">{Math.round(result.baselineAvgWait.mean)}m</b> →{" "}
        <b className="good">{Math.round(result.bundleAvgWait.mean)}m</b> (range{" "}
        {Math.round(result.bundleAvgWait.min)}–{Math.round(result.bundleAvgWait.max)}m across{" "}
        {SEEDS.length} seeds), served {Math.round(ranking.baseline.served)} →{" "}
        {Math.round(result.bundleServed.mean)} ({Math.round(result.bundleServed.min)}–
        {Math.round(result.bundleServed.max)}).
      </p>
      {result.unstable.length > 0 ? (
        <p style={{ color: "#5d6c7e", fontSize: 12 }}>
          Selected at some seeds but not reproducibly, so excluded:{" "}
          {result.unstable
            .map(
              (l) =>
                `${l.intervention.label} (${freq(l.selectedAt)}, ${fmt(l.deltaAvgWait)} standalone)`,
            )
            .join("; ")}
          . A lever with a positive standalone effect can still be picked by a greedy path once
          earlier levers have freed capacity — that is why the tail exists and why it is not the
          finding.
        </p>
      ) : null}
      <p style={{ color: "#5d6c7e", fontSize: 12 }}>
        {REPLICATIONS} replications at each of seeds {SEEDS.join(", ")}. A lever enters a seed's
        bundle only when its paired marginal deltas against the current bundle have an IQR entirely
        below zero <i>and</i> it buys more than 2 minutes; it enters the reproducible bundle only if
        it survives at least {SEEDS.length - 1} of the {SEEDS.length} seeds. The range above is that
        one bundle re-measured at every seed. The seeds' own greedy bundles reached{" "}
        {Math.round(result.greedyAvgWait.min)}–{Math.round(result.greedyAvgWait.max)}m, but that is
        the spread of the search across bundles of different sizes — the best of them got there with
        seven levers, so it is not this bundle's range. Every per-transaction service time is a
        scaled estimate from a single measured 8-minute average, so every lever acting through
        service time inherits that.
      </p>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12, marginTop: 12 }}>
        <thead>
          <tr style={{ color: "#5d6c7e", textAlign: "left" }}>
            <th>Intervention</th>
            <th>Group</th>
            <th>Δ avg wait</th>
            <th>IQR</th>
            <th>Δ p90</th>
            <th>Δ turned away</th>
            <th>Δ peak outdoor line</th>
            <th>Δ served</th>
            <th>Notes</th>
          </tr>
        </thead>
        <tbody>
          {ranking.levers.map((l) => {
            const sim = isSimulated(l);
            const cell = (ok: boolean, value: string): string => (sim && ok ? value : "—");
            return (
              <tr key={l.intervention.id} style={{ borderTop: "1px solid #161d26" }}>
                <td style={{ padding: "8px 6px", color: "#e6edf5" }}>
                  {chosen.has(l.intervention.id) ? "★ " : ""}
                  {l.intervention.label}
                </td>
                <td style={{ color: "#8b9bb0" }}>{l.intervention.group}</td>
                <td className={l.measurable ? (l.deltaAvgWait < 0 ? "good" : "bad") : undefined}>
                  {cell(l.measurable, fmt(l.deltaAvgWait))}
                </td>
                <td style={{ color: "#5d6c7e" }}>
                  {cell(
                    l.measurable,
                    `${Math.round(l.iqrAvgWait[0])} … ${Math.round(l.iqrAvgWait[1])}`,
                  )}
                </td>
                <td style={{ color: "#8b9bb0" }}>
                  {cell(
                    l.measurableP90,
                    fmt(l.mean.p90WaitMinutes - ranking.baseline.p90WaitMinutes),
                  )}
                </td>
                <td style={{ color: "#8b9bb0" }}>
                  {cell(
                    l.measurableTurnedAway,
                    num(l.mean.turnedAwayDocs - ranking.baseline.turnedAwayDocs),
                  )}
                </td>
                <td style={{ color: "#8b9bb0" }}>
                  {cell(
                    l.measurablePeakLine,
                    num(l.mean.peakOutsideLine - ranking.baseline.peakOutsideLine),
                  )}
                </td>
                <td style={{ color: "#8b9bb0" }}>
                  {cell(l.measurable, num(l.mean.served - ranking.baseline.served))}
                </td>
                <td style={{ color: "#8b9bb0" }}>
                  {!l.measurable && l.intervention.kind === "notModeledV1"
                    ? "not modeled in v1"
                    : null}
                  {!l.measurable && l.intervention.kind === "reportingOnly"
                    ? "changes no queue dynamics"
                    : null}
                  {!l.measurable && sim ? "no measurable effect on average wait" : null}
                  {l.intervention.id === "online-eligible" ? (
                    <span> A negative Δ served means those people were served online instead.</span>
                  ) : null}
                  {l.dependsOnEstimate ? <span className="est">rests on an estimate</span> : null}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p style={{ color: "#5d6c7e", fontSize: 12, marginTop: 10 }}>
        <b>
          This table is one seed ({RANK_SEED}), {REPLICATIONS} replications
        </b>{" "}
        — only the bundle above is the multi-seed result, and ★ marks membership in it. Every column
        is gated on its own IQR test against the same paired replications; a dash means that outcome
        did not separate from the baseline, not that it is zero. Ranking is by Δ average wait, which
        is why a lever can rank last and still be the only one that empties the sidewalk.
      </p>
    </div>
  );
}
