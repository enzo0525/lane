export const TX_TYPES = ["renewal", "real_id", "new_license", "title_tag", "road_test"] as const;
export type TxType = (typeof TX_TYPES)[number];

/** Base window time. 8 min average is from the Virginia DMV simulation study;
 *  the other four are scaled from it by documented relative complexity (estimate). */
export const BASE_SERVICE_MINUTES: Record<TxType, number> = {
  renewal: 8,
  title_tag: 10,
  real_id: 14,
  new_license: 18,
  road_test: 25,
};

/** Transaction mix. Estimate — no published FL per-office breakdown exists. */
export const TX_MIX: Record<TxType, number> = {
  renewal: 0.42,
  title_tag: 0.2,
  real_id: 0.18,
  new_license: 0.14,
  road_test: 0.06,
};

export const TX_COLORS: Record<TxType, string> = {
  renewal: "#4ea8ff",
  real_id: "#ffb84e",
  new_license: "#c58bff",
  title_tag: "#7ee081",
  road_test: "#ff6b8a",
};

export type Applicant = {
  id: string;
  txType: TxType;
  /** Ground truth about the documents, not what the person believes. */
  docsComplete: boolean;
  hasSmartphone: boolean;
  patienceMinutes: number;
};

export type Booking = {
  applicantId: string;
  slotMinute: number;
  /** Held by a broker: occupies a slot and never arrives. */
  isScalperHeld: boolean;
  willArrive: boolean;
};

export type VisitState =
  | "pending"
  | "outsideLine"
  | "checkinLine"
  | "waiting"
  | "atCounter"
  | "done";

export type VisitOutcome = "served" | "turnedAwayDocs" | "abandoned" | "closedBeforeSeen";

export type Visit = {
  id: string;
  applicantId: string;
  txType: TxType;
  docsComplete: boolean;
  usedPreFill: boolean;
  patienceMinutes: number;
  isAppointment: boolean;
  arriveMinute: number;
  state: VisitState;
  counterId: number | null;
  serviceEndMinute: number | null;
  queuedMinute: number | null;
  doneMinute: number | null;
  outcome: VisitOutcome | null;
};

export type Counter = {
  id: number;
  skills: readonly TxType[];
  visitId: string | null;
  freeAtMinute: number;
};

export function waitMinutes(v: Visit): number {
  if (v.doneMinute === null) return 0;
  return Math.max(0, v.doneMinute - v.arriveMinute);
}
