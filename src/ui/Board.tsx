import { useState } from "react";
import { DEFAULT_CALIBRATION } from "../engine/calibration.js";
import { type ExperimentResult, type LeverResult, runExperiment } from "../engine/experiment.js";
import { INTERVENTIONS } from "../engine/policy.js";

const REPLICATIONS = 20;
const SEED = 1234;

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
  const [result, setResult] = useState<ExperimentResult | null>(null);
  const [running, setRunning] = useState(false);

  const run = (): void => {
    setRunning(true);
    // Yield a frame so the button repaints before the synchronous run blocks.
    requestAnimationFrame(() => {
      setResult(runExperiment(DEFAULT_CALIBRATION, REPLICATIONS, SEED));
      setRunning(false);
    });
  };

  if (!result) {
    return (
      <div className="panel">
        <p style={{ color: "#8b9bb0" }}>
          Ranks the {MODELED_COUNT} modeled interventions against the same seeded day,{" "}
          {REPLICATIONS} replications each, then builds the bundle by greedy selection. The other{" "}
          {UNMODELED_COUNT} are listed with the reason they are not modeled, and never simulated.
          Takes a minute or two.
        </p>
        <button className="mock-button" onClick={run} disabled={running}>
          {running ? "Running…" : "Run the experiment"}
        </button>
      </div>
    );
  }

  const fmt = (m: number): string => `${m > 0 ? "+" : ""}${Math.round(m)}m`;
  const num = (n: number): string => `${n > 0 ? "+" : ""}${Math.round(n)}`;
  const chosen = new Set(result.bundle.ids);
  const chosenLabels = result.levers
    .filter((l) => chosen.has(l.intervention.id))
    .map((l) => l.intervention.label);

  return (
    <div className="panel">
      <h3 style={{ margin: "0 0 6px" }}>Measured bundle</h3>
      <p style={{ color: "#8b9bb0", fontSize: 13 }}>
        {chosenLabels.join(" · ") || "no lever cleared the bar"} — average wait{" "}
        <b className="bad">{Math.round(result.baseline.avgWaitMinutes)}m</b> →{" "}
        <b className="good">{Math.round(result.bundle.metrics.avgWaitMinutes)}m</b>, served{" "}
        {Math.round(result.baseline.served)} → {Math.round(result.bundle.metrics.served)}.
      </p>
      <p style={{ color: "#5d6c7e", fontSize: 12 }}>
        Seed {SEED}, {REPLICATIONS} replications. A lever enters the bundle only when its paired
        marginal deltas against the current bundle have an IQR entirely below zero <i>and</i> it
        buys more than 2 minutes — but greedy selection is still a search over a noisy objective,
        and the bundle does not reproduce across seeds. At the default calibration, seeds 7 and 99
        both give the same four levers for −59m, seed 5555 gives three for −53m, and this seed gives
        seven for −105m. Seed {SEED} is the most favourable of the four; the four-lever result is
        the reproducible one. Read this as one measured bundle, not the bundle. Every
        per-transaction service time is also a scaled estimate from a single measured 8-minute
        average, so every lever acting through service time inherits that.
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
          {result.levers.map((l) => {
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
                    fmt(l.mean.p90WaitMinutes - result.baseline.p90WaitMinutes),
                  )}
                </td>
                <td style={{ color: "#8b9bb0" }}>
                  {cell(
                    l.measurableTurnedAway,
                    num(l.mean.turnedAwayDocs - result.baseline.turnedAwayDocs),
                  )}
                </td>
                <td style={{ color: "#8b9bb0" }}>
                  {cell(
                    l.measurablePeakLine,
                    num(l.mean.peakOutsideLine - result.baseline.peakOutsideLine),
                  )}
                </td>
                <td style={{ color: "#8b9bb0" }}>
                  {cell(l.measurable, num(l.mean.served - result.baseline.served))}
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
        Every column is gated on its own IQR test against the same {REPLICATIONS} paired
        replications; a dash means that outcome did not separate from the baseline, not that it is
        zero. Ranking is by Δ average wait, which is why a lever can rank last and still be the only
        one that empties the sidewalk.
      </p>
    </div>
  );
}
