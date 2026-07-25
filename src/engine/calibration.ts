export type Calibration = {
  applicantsPerDay: number;
  slotsPerDay: number;
  counters: number;
  openMinute: number;
  closeMinute: number;
  noShowRate: number;
  scalperShare: number;
  docFailRate: number;
  gateMinutes: number;
  deskMinutes: number;
  paperLoopMinutes: number;
  preFillMultiplier: number;
  preFillAdoption: number;
  reminderNoShowMultiplier: number;
  depositNoShowMultiplier: number;
  patienceMeanMinutes: number;
  patienceSdMinutes: number;
  outageMinutesPerDay: number;
  onlineEligibleShare: number;
  preClearanceRate: number;
  mailFulfillmentMinutes: number;
  tapToPayMinutes: number;
  crossTrainedShare: number;
};

export const DEFAULT_CALIBRATION: Calibration = {
  applicantsPerDay: 700,
  slotsPerDay: 420,
  counters: 10,
  openMinute: 8 * 60,
  closeMinute: 17 * 60,
  noShowRate: 0.27,
  scalperShare: 0.25,
  docFailRate: 0.18,
  gateMinutes: 1,
  deskMinutes: 1.5,
  paperLoopMinutes: 8,
  preFillMultiplier: 0.5,
  preFillAdoption: 0.6,
  reminderNoShowMultiplier: 0.65,
  depositNoShowMultiplier: 0.8,
  patienceMeanMinutes: 150,
  patienceSdMinutes: 60,
  outageMinutesPerDay: 45,
  onlineEligibleShare: 0.3,
  preClearanceRate: 0.85,
  mailFulfillmentMinutes: 1,
  tapToPayMinutes: 0.5,
  crossTrainedShare: 0.5,
};

export const SOURCES: Record<keyof Calibration, string> = {
  applicantsPerDay: "Miami Central reported ~700 visits/day (Miami Herald, Apr 2025)",
  slotsPerDay: "Estimate — 60% of daily demand offered as appointments",
  counters: "Estimate — interpolated between downtown Miami (8 windows) and Central (33)",
  openMinute: "Typical FL service center hours",
  closeMinute: "Typical FL service center hours",
  noShowRate: "Texas DLD 2023: 2,148,670 of 7,656,059 appointments (27%)",
  scalperShare:
    "Estimate — inferred from FLHSMV cancelling ~1,000 fake bookings/day; no published rate exists",
  docFailRate:
    'Estimate — "1 in 5 turned away" is widely repeated but only from low-quality sources',
  gateMinutes: "Estimate — observed outdoor triage pace, not measured",
  deskMinutes: "Estimate — observed indoor check-in pace, not measured",
  paperLoopMinutes: "Texas DLD study: print/scan/shred adds ~8 min per transaction",
  preFillMultiplier: "Georgia via Texas DLD study: pre-filled applications halve transaction time",
  preFillAdoption: "Estimate — share who actually pre-fill when it is optional",
  reminderNoShowMultiplier: "QLess vendor-reported −35% no-shows; treat as an upper bound",
  depositNoShowMultiplier:
    "Estimate — AEA paper says a deposit suppresses no-shows without giving a figure",
  patienceMeanMinutes: 'Estimate — from reported abandonment ("so many people gave up and left")',
  patienceSdMinutes: "Estimate — spread chosen to produce visible abandonment at long waits",
  outageMinutesPerDay:
    "Polk County: crashes on 12 of 18 business days, May 2026; duration is an estimate",
  onlineEligibleShare:
    "Estimate — no published figure for how much FL counter work could move online; sets the entire size of the online-eligible lever",
  preClearanceRate:
    "Estimate — Nevada reports fewer incomplete visits after must-start-online but publishes no clearance rate",
  mailFulfillmentMinutes: "Estimate — counter time saved by not handing over a credential",
  tapToPayMinutes:
    "Estimate — Texas DLD ranks card-reader failure third among slow-window causes but gives no duration",
  crossTrainedShare: "Estimate — share of counters kept general-purpose under skill-based routing",
};

export const ESTIMATED_KEYS: ReadonlySet<keyof Calibration> = new Set([
  "counters",
  "slotsPerDay",
  "scalperShare",
  "docFailRate",
  "gateMinutes",
  "deskMinutes",
  "preFillAdoption",
  "depositNoShowMultiplier",
  "patienceMeanMinutes",
  "patienceSdMinutes",
  "outageMinutesPerDay",
  "onlineEligibleShare",
  "preClearanceRate",
  "mailFulfillmentMinutes",
  "tapToPayMinutes",
  "crossTrainedShare",
]);
