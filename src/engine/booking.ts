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
  const diverted = Math.round(applicants.length * policy.onlineEligibleShare);
  const seeking = applicants.slice(diverted);
  const slots = Math.min(
    Math.round(cal.slotsPerDay * (1 - policy.onlineEligibleShare)),
    seeking.length,
  );

  const capture = brokerCapture(policy, cal);
  const scalpedSlots = Math.round(slots * capture);
  const genuineSlots = slots - scalpedSlots;
  const rate = noShowRate(policy, cal);

  const span = cal.closeMinute - cal.openMinute;
  const slotMinute = (i: number): number =>
    cal.openMinute + Math.floor((i / Math.max(1, slots)) * span);

  const bookings: Booking[] = [];
  const queue = [...seeking];

  // Brokers take the earliest slots first — sniping the front of the day is the
  // point. They hold the slot without a real person behind it: the applicant who
  // could not book is not removed from the day, they fall through to the walk-in
  // pool, which is exactly how scalping produces the pre-dawn line.
  for (let i = 0; i < scalpedSlots; i++) {
    bookings.push({
      applicantId: `broker-${i}`,
      slotMinute: slotMinute(i),
      isScalperHeld: true,
      willArrive: false,
    });
  }

  for (let i = 0; i < genuineSlots; i++) {
    const holder = queue.shift();
    if (!holder) break;
    bookings.push({
      applicantId: holder.id,
      slotMinute: slotMinute(scalpedSlots + i),
      isScalperHeld: false,
      willArrive: rng() >= rate,
    });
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
