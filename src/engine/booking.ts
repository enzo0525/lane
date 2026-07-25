import type { Calibration } from "./calibration.js";
import type { Applicant, Booking } from "./model.js";
import type { Policy } from "./policy.js";
import type { Rng } from "./rng.js";

export type BookingResult = {
  bookings: Booking[];
  walkIns: Applicant[];
  scalpedSlots: number;
  effectiveNoShowRate: number;
};

/** Share of slots brokers capture. Speed only pays under immediate FCFS, and a
 *  slot bound to an identity cannot be resold — both drive capture to zero.
 *  (AEA appointment black-market paper.) */
function brokerCapture(policy: Policy, cal: Calibration): number {
  if (policy.allocation === "deferred_lottery") return 0;
  if (policy.identityBound) return 0;
  return policy.slotRelease === "rolling" ? cal.scalperShare / 2 : cal.scalperShare;
}

function noShowRate(policy: Policy, cal: Calibration): number {
  let rate = cal.noShowRate;
  if (policy.reminders) rate *= cal.reminderNoShowMultiplier;
  if (policy.deposit) rate *= cal.depositNoShowMultiplier;
  return rate;
}

export function runBooking(
  applicants: readonly Applicant[],
  policy: Policy,
  cal: Calibration,
  rng: Rng,
): BookingResult {
  const onlineShare = policy.onlineEligible ? cal.onlineEligibleShare : 0;
  const diverted = Math.round(applicants.length * onlineShare);
  const seeking = applicants.slice(diverted);
  const slots = Math.min(Math.round(cal.slotsPerDay * (1 - onlineShare)), seeking.length);

  const capture = brokerCapture(policy, cal);
  const scalpedSlots = Math.round(slots * capture);
  const rate = noShowRate(policy, cal);

  const span = cal.closeMinute - cal.openMinute;
  const slotMinute = (i: number): number =>
    cal.openMinute + Math.floor((i / Math.max(1, slots)) * span);

  const bookings: Booking[] = [];
  const queue = [...seeking];

  // Brokers take a scattered sample of slots across the day, not the front of
  // it: concentrating them at the open creates an appointment desert that
  // flatters the scalping case (real brokers do prefer mornings, so this is
  // the conservative assumption). They hold the slot with no real person
  // behind it — the applicant who could not book is not removed from the day,
  // they fall through to the walk-in pool, which is how scalping produces the
  // pre-dawn line.
  const shuffledIndices = Array.from({ length: slots }, (_, i) => i);
  for (let i = shuffledIndices.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const a = shuffledIndices[i];
    const b = shuffledIndices[j];
    if (a === undefined || b === undefined) continue;
    shuffledIndices[i] = b;
    shuffledIndices[j] = a;
  }
  const brokerIndices = new Set(shuffledIndices.slice(0, scalpedSlots));

  let brokerCount = 0;
  for (let i = 0; i < slots; i++) {
    if (brokerIndices.has(i)) {
      bookings.push({
        applicantId: `broker-${brokerCount++}`,
        slotMinute: slotMinute(i),
        isScalperHeld: true,
        willArrive: false,
      });
    } else {
      const holder = queue.shift();
      if (!holder) break;
      bookings.push({
        applicantId: holder.id,
        slotMinute: slotMinute(i),
        isScalperHeld: false,
        willArrive: rng() >= rate,
      });
    }
  }

  if (policy.waitlistAutoPromote) {
    for (const b of bookings) {
      if (b.willArrive) continue;
      const promoted = queue.shift();
      if (!promoted) break;
      b.applicantId = promoted.id;
      b.isScalperHeld = false;
      b.willArrive = true;
    }
  }

  const genuine = bookings.filter((b) => !b.isScalperHeld);
  const noShows = genuine.filter((b) => !b.willArrive).length;

  return {
    bookings,
    walkIns: queue,
    scalpedSlots,
    effectiveNoShowRate: genuine.length === 0 ? 0 : noShows / genuine.length,
  };
}
