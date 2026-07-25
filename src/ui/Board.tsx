import { useState } from "react";
import { DEFAULT_CALIBRATION } from "../engine/calibration.js";
import { type ExperimentResult, runExperiment } from "../engine/experiment.js";

const REPLICATIONS = 12;

export function Board() {
  const [result, setResult] = useState<ExperimentResult | null>(null);
  const [running, setRunning] = useState(false);

  const run = (): void => {
    setRunning(true);
    // Yield a frame so the button repaints before the synchronous run blocks.
    requestAnimationFrame(() => {
      setResult(runExperiment(DEFAULT_CALIBRATION, REPLICATIONS, 1234));
      setRunning(false);
    });
  };

  if (!result) {
    return (
      <div className="panel">
        <p style={{ color: "#8b9bb0" }}>
          Ranks all 23 interventions against the same seeded day, {REPLICATIONS} replications each,
          then builds the bundle by greedy selection. Takes a few seconds.
        </p>
        <button className="mock-button" onClick={run} disabled={running}>
          {running ? "Running…" : "Run the experiment"}
        </button>
      </div>
    );
  }

  const fmt = (m: number): string => `${m > 0 ? "+" : ""}${Math.round(m)}m`;
  const chosen = new Set(result.bundle.ids);

  return (
    <div className="panel">
      <h3 style={{ margin: "0 0 6px" }}>Measured bundle</h3>
      <p style={{ color: "#8b9bb0", fontSize: 13 }}>
        {result.bundle.ids.join(" · ")} — average wait{" "}
        <b className="bad">{Math.round(result.baseline.avgWaitMinutes)}m</b> →{" "}
        <b className="good">{Math.round(result.bundle.metrics.avgWaitMinutes)}m</b>, served{" "}
        {Math.round(result.baseline.served)} → {Math.round(result.bundle.metrics.served)}.
      </p>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12, marginTop: 12 }}>
        <thead>
          <tr style={{ color: "#5d6c7e", textAlign: "left" }}>
            <th>Intervention</th>
            <th>Group</th>
            <th>Δ avg wait</th>
            <th>Δ served</th>
            <th>IQR</th>
            <th>Notes</th>
          </tr>
        </thead>
        <tbody>
          {result.levers.map((l) => (
            <tr key={l.intervention.id} style={{ borderTop: "1px solid #161d26" }}>
              <td style={{ padding: "8px 6px", color: "#e6edf5" }}>
                {chosen.has(l.intervention.id) ? "★ " : ""}
                {l.intervention.label}
              </td>
              <td style={{ color: "#8b9bb0" }}>{l.intervention.group}</td>
              <td className={l.measurable ? (l.deltaAvgWait < 0 ? "good" : "bad") : undefined}>
                {l.measurable ? fmt(l.deltaAvgWait) : "—"}
              </td>
              <td style={{ color: "#8b9bb0" }}>
                {l.measurable ? Math.round(l.mean.served - result.baseline.served) : "—"}
              </td>
              <td style={{ color: "#5d6c7e" }}>
                {l.measurable
                  ? `${Math.round(l.iqrAvgWait[0])} … ${Math.round(l.iqrAvgWait[1])}`
                  : "—"}
              </td>
              <td style={{ color: "#8b9bb0" }}>
                {!l.measurable && l.intervention.kind === "notModeledV1"
                  ? "not modeled in v1"
                  : null}
                {!l.measurable && l.intervention.kind === "reportingOnly"
                  ? "changes no queue dynamics"
                  : null}
                {!l.measurable &&
                (l.intervention.kind === "modeled" || l.intervention.kind === "policyModeled")
                  ? "no measurable effect"
                  : null}
                {l.dependsOnEstimate ? <span className="est">rests on an estimate</span> : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
