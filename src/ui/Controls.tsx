import { type Calibration, ESTIMATED_KEYS, SOURCES } from "../engine/calibration.js";

const RANGES: Record<keyof Calibration, [number, number, number]> = {
  applicantsPerDay: [100, 1500, 25],
  slotsPerDay: [0, 1000, 20],
  counters: [2, 40, 1],
  openMinute: [360, 660, 15],
  closeMinute: [720, 1200, 15],
  noShowRate: [0, 0.6, 0.01],
  scalperShare: [0, 0.8, 0.01],
  docFailRate: [0, 0.5, 0.01],
  gateMinutes: [0.2, 4, 0.1],
  deskMinutes: [0.2, 4, 0.1],
  paperLoopMinutes: [0, 20, 0.5],
  preFillMultiplier: [0.3, 1, 0.05],
  preFillAdoption: [0, 1, 0.05],
  reminderNoShowMultiplier: [0.3, 1, 0.05],
  depositNoShowMultiplier: [0.3, 1, 0.05],
  patienceMeanMinutes: [30, 400, 10],
  patienceSdMinutes: [10, 200, 5],
  outageMinutesPerDay: [0, 240, 15],
};

export function Controls({
  cal,
  onChange,
}: {
  cal: Calibration;
  onChange: (c: Calibration) => void;
}) {
  return (
    <div className="sliders">
      {(Object.keys(RANGES) as Array<keyof Calibration>).map((key) => {
        const range = RANGES[key];
        return (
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
              min={range[0]}
              max={range[1]}
              step={range[2]}
              value={cal[key]}
              onChange={(e) => onChange({ ...cal, [key]: Number(e.target.value) })}
            />
          </div>
        );
      })}
    </div>
  );
}
