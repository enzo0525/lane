import type { BookingResult } from "./booking.js";
import type { Calibration } from "./calibration.js";
import type { Applicant, Counter, TxType, Visit } from "./model.js";
import { BASE_SERVICE_MINUTES, TX_TYPES } from "./model.js";
import type { Policy } from "./policy.js";
import { clamp, type Rng } from "./rng.js";

export type DayState = {
  minute: number;
  visits: Map<string, Visit>;
  pending: Visit[];
  outsideLine: string[];
  checkinLine: string[];
  waiting: string[];
  counters: Counter[];
  done: Visit[];
  gateCredit: number;
  deskCredit: number;
  peakOutsideLine: number;
  outage: { startMinute: number; endMinute: number } | null;
};

export function computeServiceMinutes(
  v: Visit,
  policy: Policy,
  cal: Calibration,
  rng: Rng,
): number {
  let m = BASE_SERVICE_MINUTES[v.txType];
  if (v.usedPreFill) m *= cal.preFillMultiplier;
  if (!policy.paperlessDocs) m += cal.paperLoopMinutes;
  if (!policy.tapToPay) m += cal.tapToPayMinutes;
  if (policy.mailFulfillment) m -= cal.mailFulfillmentMinutes;
  return clamp(m * (0.8 + rng() * 0.4), 1, 90);
}

function makeCounters(policy: Policy, cal: Calibration): Counter[] {
  const all: readonly TxType[] = TX_TYPES;
  const flex = policy.crossTrained ? Math.round(cal.counters * cal.crossTrainedShare) : 0;
  return Array.from({ length: cal.counters }, (_, id) => {
    if (policy.routing === "fifo" || id < flex) {
      return { id, skills: all, visitId: null, freeAtMinute: 0 };
    }
    const skill = all[id % all.length];
    return { id, skills: skill ? [skill] : all, visitId: null, freeAtMinute: 0 };
  });
}

export function createDay(
  applicants: readonly Applicant[],
  booking: BookingResult,
  policy: Policy,
  cal: Calibration,
  rng: Rng,
): DayState {
  const byId = new Map(applicants.map((a) => [a.id, a]));
  const visits = new Map<string, Visit>();
  const pending: Visit[] = [];
  let n = 0;

  const preClears = policy.mustStartOnline;
  const adoption = preClears ? 1 : policy.preFilledForms ? cal.preFillAdoption : 0;

  const push = (a: Applicant, isAppointment: boolean, arriveMinute: number): void => {
    const usedPreFill = policy.preFilledForms && rng() < adoption;
    const v: Visit = {
      id: `v${n++}`,
      applicantId: a.id,
      txType: a.txType,
      // Starting online forces the document check before arrival, so only a
      // small residue still turns up short. (Nevada, Oct 2025.)
      docsComplete: preClears ? a.docsComplete || rng() < cal.preClearanceRate : a.docsComplete,
      usedPreFill,
      patienceMinutes: a.patienceMinutes,
      isAppointment,
      arriveMinute,
      state: "pending",
      counterId: null,
      serviceMinutes: null,
      queuedMinute: null,
      doneMinute: null,
      outcome: null,
    };
    visits.set(v.id, v);
    pending.push(v);
  };

  for (const b of booking.bookings) {
    if (!b.willArrive) continue;
    const a = byId.get(b.applicantId);
    if (!a) continue;
    push(a, true, b.slotMinute + Math.round((rng() - 0.5) * 10));
  }

  // Walk-ins queue before the doors open — the 3am line is the point.
  for (const a of booking.walkIns) {
    push(a, false, cal.openMinute - Math.round(rng() * 90));
  }

  pending.sort((x, y) => x.arriveMinute - y.arriveMinute);

  const outageStart =
    cal.outageMinutesPerDay > 0
      ? Math.round(
          cal.openMinute + rng() * (cal.closeMinute - cal.openMinute - cal.outageMinutesPerDay),
        )
      : null;

  return {
    minute: cal.openMinute - 90,
    visits,
    pending,
    outsideLine: [],
    checkinLine: [],
    waiting: [],
    counters: makeCounters(policy, cal),
    done: [],
    gateCredit: 0,
    deskCredit: 0,
    peakOutsideLine: 0,
    outage:
      outageStart === null
        ? null
        : { startMinute: outageStart, endMinute: outageStart + cal.outageMinutesPerDay },
  };
}

function finish(s: DayState, v: Visit, outcome: Visit["outcome"]): void {
  v.state = "done";
  v.outcome = outcome;
  v.doneMinute = s.minute;
  s.done.push(v);
}

function drainQueue(
  s: DayState,
  queue: string[],
  key: "gateCredit" | "deskCredit",
  perMinute: number,
  dt: number,
  onServed: (v: Visit) => void,
): void {
  s[key] += perMinute * dt;
  while (s[key] >= 1 && queue.length > 0) {
    const id = queue.shift();
    if (id === undefined) break;
    const v = s.visits.get(id);
    if (!v) continue;
    s[key] -= 1;
    onServed(v);
  }
}

export function stepDay(
  s: DayState,
  dt: number,
  policy: Policy,
  cal: Calibration,
  rng: Rng,
): DayState {
  s.minute += dt;
  const open = s.minute >= cal.openMinute && s.minute < cal.closeMinute;
  const inOutage =
    s.outage !== null && s.minute >= s.outage.startMinute && s.minute < s.outage.endMinute;

  const usesGate = policy.checkinMode === "staff_paper" && !policy.triageAtBooking;
  const usesDesk = policy.checkinMode === "staff_paper";

  // 1. arrivals
  while (s.pending.length > 0) {
    const next = s.pending[0];
    if (!next || next.arriveMinute > s.minute) break;
    s.pending.shift();
    if (usesGate) {
      next.state = "outsideLine";
      s.outsideLine.push(next.id);
    } else if (usesDesk) {
      next.state = "checkinLine";
      s.checkinLine.push(next.id);
    } else {
      next.state = "waiting";
      next.queuedMinute = s.minute;
      s.waiting.push(next.id);
    }
  }
  s.peakOutsideLine = Math.max(s.peakOutsideLine, s.outsideLine.length);

  // Offline-capable check-in keeps the front of house moving through an outage.
  const frontOfHouseRuns = open && (!inOutage || policy.offlineCapableCheckin);

  // 2. outdoor gate
  if (frontOfHouseRuns && usesGate) {
    drainQueue(s, s.outsideLine, "gateCredit", 1 / cal.gateMinutes, dt, (v) => {
      if (usesDesk) {
        v.state = "checkinLine";
        s.checkinLine.push(v.id);
      } else {
        v.state = "waiting";
        v.queuedMinute = s.minute;
        s.waiting.push(v.id);
      }
    });
  }

  // 3. check-in desk, with the door document check when enabled
  if (frontOfHouseRuns && usesDesk) {
    drainQueue(s, s.checkinLine, "deskCredit", 1 / cal.deskMinutes, dt, (v) => {
      if (policy.docCheckAtDoor && !v.docsComplete) {
        finish(s, v, "turnedAwayDocs");
        return;
      }
      v.state = "waiting";
      v.queuedMinute = s.minute;
      s.waiting.push(v.id);
    });
  }

  // Self-serve check-in still catches documents at the door, just without a
  // clerk — but only while the door is actually open and the system is up.
  if (frontOfHouseRuns && policy.checkinMode === "self_serve" && policy.docCheckAtDoor) {
    for (let i = s.waiting.length - 1; i >= 0; i--) {
      const id = s.waiting[i];
      if (id === undefined) continue;
      const v = s.visits.get(id);
      if (v && !v.docsComplete && v.queuedMinute === s.minute) {
        s.waiting.splice(i, 1);
        finish(s, v, "turnedAwayDocs");
      }
    }
  }

  // 4. release finished counters
  for (const c of s.counters) {
    if (c.visitId === null || c.freeAtMinute > s.minute) continue;
    const v = s.visits.get(c.visitId);
    c.visitId = null;
    if (!v) continue;
    finish(s, v, v.docsComplete ? "served" : "turnedAwayDocs");
  }

  // 5. assign counters
  if (open && !inOutage) {
    for (const c of s.counters) {
      if (c.visitId !== null) continue;
      const idx = s.waiting.findIndex((id) => {
        const v = s.visits.get(id);
        return v ? c.skills.includes(v.txType) : false;
      });
      if (idx < 0) continue;
      const id = s.waiting[idx];
      if (id === undefined) continue;
      s.waiting.splice(idx, 1);
      const v = s.visits.get(id);
      if (!v) continue;
      v.state = "atCounter";
      v.counterId = c.id;
      const dur = computeServiceMinutes(v, policy, cal, rng);
      v.serviceMinutes = dur;
      c.visitId = v.id;
      c.freeAtMinute = s.minute + dur;
    }
  }

  // 6. abandonment
  for (const queue of [s.outsideLine, s.checkinLine, s.waiting]) {
    for (let i = queue.length - 1; i >= 0; i--) {
      const id = queue[i];
      if (id === undefined) continue;
      const v = s.visits.get(id);
      if (!v) continue;
      if (s.minute - v.arriveMinute > v.patienceMinutes) {
        queue.splice(i, 1);
        finish(s, v, "abandoned");
      }
    }
  }

  // 7. closing time
  if (s.minute >= cal.closeMinute) {
    for (const queue of [s.outsideLine, s.checkinLine, s.waiting]) {
      while (queue.length > 0) {
        const id = queue.shift();
        if (id === undefined) break;
        const v = s.visits.get(id);
        if (v) finish(s, v, "closedBeforeSeen");
      }
    }
    while (s.pending.length > 0) {
      const v = s.pending.shift();
      if (v) finish(s, v, "closedBeforeSeen");
    }
  }

  return s;
}

export function runDay(s: DayState, policy: Policy, cal: Calibration, rng: Rng): DayState {
  // Keep ticking past closing so in-progress transactions finish.
  const hardStop = cal.closeMinute + 180;
  while (s.minute < hardStop && s.done.length < s.visits.size) {
    stepDay(s, 1, policy, cal, rng);
  }
  for (const c of s.counters) {
    if (c.visitId === null) continue;
    const v = s.visits.get(c.visitId);
    c.visitId = null;
    if (v) finish(s, v, v.docsComplete ? "served" : "turnedAwayDocs");
  }
  return s;
}
