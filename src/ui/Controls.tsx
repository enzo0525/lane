import { type Calibration, ESTIMATED_KEYS, SOURCES } from "../engine/calibration.js";

export type Range = { key: keyof Calibration; min: number; max: number; step: number };

export const RANGES: Range[] = [
  { key: "applicantsPerDay", min: 100, max: 1500, step: 25 },
  { key: "slotsPerDay", min: 0, max: 1000, step: 20 },
  { key: "counters", min: 2, max: 40, step: 1 },
  { key: "openMinute", min: 360, max: 660, step: 15 },
  { key: "closeMinute", min: 720, max: 1200, step: 15 },
  { key: "noShowRate", min: 0, max: 0.6, step: 0.01 },
  { key: "scalperShare", min: 0, max: 0.8, step: 0.01 },
  { key: "docFailRate", min: 0, max: 0.5, step: 0.01 },
  { key: "gateMinutes", min: 0.2, max: 4, step: 0.1 },
  { key: "deskMinutes", min: 0.2, max: 4, step: 0.1 },
  { key: "paperLoopMinutes", min: 0, max: 20, step: 0.5 },
  { key: "preFillMultiplier", min: 0.3, max: 1, step: 0.05 },
  { key: "preFillAdoption", min: 0, max: 1, step: 0.05 },
  { key: "reminderNoShowMultiplier", min: 0.3, max: 1, step: 0.05 },
  { key: "depositNoShowMultiplier", min: 0.3, max: 1, step: 0.05 },
  { key: "patienceMeanMinutes", min: 30, max: 400, step: 10 },
  { key: "patienceSdMinutes", min: 10, max: 200, step: 5 },
  { key: "outageMinutesPerDay", min: 0, max: 240, step: 15 },
  { key: "onlineEligibleShare", min: 0, max: 0.8, step: 0.05 },
  { key: "preClearanceRate", min: 0, max: 1, step: 0.05 },
  { key: "mailFulfillmentMinutes", min: 0, max: 5, step: 0.5 },
  { key: "tapToPayMinutes", min: 0, max: 3, step: 0.1 },
  { key: "crossTrainedShare", min: 0, max: 1, step: 0.05 },
];

export function Controls({
  cal,
  onChange,
}: {
  cal: Calibration;
  onChange: (c: Calibration) => void;
}) {
  return (
    <div className="sliders">
      {RANGES.map(({ key, min, max, step }) => (
        <div className="slider" key={key}>
          <label title={SOURCES[key]}>
            <span>
              {key}
              {ESTIMATED_KEYS.has(key) ? <span className="est">estimate</span> : null}
            </span>
            <span>{cal[key]}</span>
          </label>
          <input
            type="range"
            min={min}
            max={max}
            step={step}
            value={cal[key]}
            onChange={(e) => onChange({ ...cal, [key]: Number(e.target.value) })}
          />
        </div>
      ))}
    </div>
  );
}
