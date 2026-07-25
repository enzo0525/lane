// Policy says whether a lever is switched on; Calibration says how big it is.
// Diffs are static objects and cannot read Calibration, so any lever with a
// tunable magnitude is a flag here and a number there.
export type Policy = {
  // demand
  onlineEligible: boolean;
  mustStartOnline: boolean;
  kiosks: number;
  mailFulfillment: boolean;
  // allocation
  allocation: "fcfs" | "deferred_lottery";
  identityBound: boolean;
  waitlistAutoPromote: boolean;
  reminders: boolean;
  deposit: boolean;
  crossOfficeBalancing: boolean;
  slotRelease: "bulk60d" | "rolling";
  // front door
  checkinMode: "staff_paper" | "self_serve";
  docCheckAtDoor: boolean;
  onsiteOnlyCheckin: boolean;
  triageAtBooking: boolean;
  // in office
  preFilledForms: boolean;
  paperlessDocs: boolean;
  routing: "fifo" | "skill_based";
  crossTrained: boolean;
  tapToPay: boolean;
  surgeSaturdays: number;
  // resilience
  offlineCapableCheckin: boolean;
  publishHonestWaits: boolean;
};

export const FLORIDA_TODAY: Policy = {
  onlineEligible: false,
  mustStartOnline: false,
  kiosks: 0,
  mailFulfillment: false,
  allocation: "fcfs",
  identityBound: false,
  waitlistAutoPromote: false,
  reminders: false,
  deposit: false,
  crossOfficeBalancing: false,
  slotRelease: "bulk60d",
  checkinMode: "staff_paper",
  docCheckAtDoor: false,
  onsiteOnlyCheckin: true,
  triageAtBooking: false,
  preFilledForms: false,
  paperlessDocs: false,
  routing: "fifo",
  crossTrained: false,
  tapToPay: false,
  surgeSaturdays: 0,
  offlineCapableCheckin: false,
  publishHonestWaits: false,
};

export type InterventionKind = "modeled" | "policyModeled" | "notModeledV1" | "reportingOnly";

export type Intervention = {
  id: string;
  label: string;
  group: "Demand" | "Allocation" | "Front door" | "In-office" | "Resilience";
  kind: InterventionKind;
  attacks: string;
  evidence: string;
  diff: Partial<Policy>;
};

export const INTERVENTIONS: readonly Intervention[] = [
  // ---- Demand
  {
    id: "online-eligible",
    label: "Expand online-eligible transactions",
    group: "Demand",
    kind: "policyModeled",
    attacks: "Arrivals",
    evidence:
      "FL blocks online renewal every other cycle by policy. Nevada moved 24+ services online.",
    diff: { onlineEligible: true },
  },
  {
    id: "must-start-online",
    label: "Must-start-online for in-person work",
    group: "Demand",
    kind: "modeled",
    attacks: "Arrivals, rework",
    evidence:
      "Nevada Oct 2025: reduces incomplete visits from missing paperwork, frees thousands of appointments monthly.",
    diff: { mustStartOnline: true },
  },
  {
    id: "kiosks",
    label: "Self-service kiosks",
    group: "Demand",
    kind: "notModeledV1",
    attacks: "Arrivals",
    evidence:
      "A published DMV discrete-event simulation found kiosks alone gave no significant improvement. Not modeled in v1: kiosk diversion would need an adoption rate with no published source.",
    diff: {},
  },
  {
    id: "mail-fulfillment",
    label: "Mail fulfillment instead of counter pickup",
    group: "Demand",
    kind: "modeled",
    attacks: "Service time",
    evidence: "Nevada Quick Cards and Turbo Titles: finish online, credential arrives by mail.",
    diff: { mailFulfillment: true },
  },
  // ---- Allocation
  {
    id: "lottery",
    label: "Deferred lottery instead of first-come-first-served",
    group: "Allocation",
    kind: "modeled",
    attacks: "Scalping",
    evidence:
      "AEA market-design paper: FCFS guarantees scalper profit under high demand; deferred random allocation drives it to zero in lab tests.",
    diff: { allocation: "deferred_lottery" },
  },
  {
    id: "identity-bound",
    label: "Identity-bound booking (DOB + last-4 SSN)",
    group: "Allocation",
    kind: "modeled",
    attacks: "Scalping, hoarding",
    evidence:
      "Texas DLD study recommends PII limits; email limits fail because families share one address.",
    diff: { identityBound: true },
  },
  {
    id: "waitlist",
    label: "Waitlist auto-promotion on cancel or no-show",
    group: "Allocation",
    kind: "modeled",
    attacks: "Wasted slots",
    evidence: "Texas 27% no-show (2.1M slots/yr), Nevada ~20%, Virginia 15%. Currently burned.",
    diff: { waitlistAutoPromote: true },
  },
  {
    id: "reminders",
    label: "Automated reminders and one-tap cancel",
    group: "Allocation",
    kind: "modeled",
    attacks: "No-shows",
    evidence:
      "Texas: no automated reminder system exists and cancelling is hard. QLess reports −35% no-shows.",
    diff: { reminders: true },
  },
  {
    id: "deposit",
    label: "Refundable show-up deposit",
    group: "Allocation",
    kind: "modeled",
    attacks: "No-shows",
    evidence:
      "AEA paper: a deposit alone does not stop scalping under FCFS, but does suppress no-shows.",
    diff: { deposit: true },
  },
  {
    id: "cross-office",
    label: "Cross-office load balancing",
    group: "Allocation",
    kind: "notModeledV1",
    attacks: "Demand spikes",
    evidence:
      "Johnson County KS: wait divergence between two offices went 250% to 1% once customers could see both. Needs a multi-office model.",
    diff: {},
  },
  {
    id: "rolling-release",
    label: "Rolling slot release instead of a 60-day dump",
    group: "Allocation",
    kind: "modeled",
    attacks: "Bot sniping",
    evidence:
      "FL releases 60 days out and bots take them instantly; FLHSMV cancels ~1,000 fake bookings per day.",
    diff: { slotRelease: "rolling" },
  },
  // ---- Front door
  {
    id: "self-checkin",
    label: "QR / self-serve check-in, no paper master list",
    group: "Front door",
    kind: "modeled",
    attacks: "Serial gate",
    evidence: "Nevada 2024 (WaitWell): QR check-in for appointments and walk-ins alike.",
    diff: { checkinMode: "self_serve" },
  },
  {
    id: "door-doc-check",
    label: "Document check at the door, before the ticket",
    group: "Front door",
    kind: "modeled",
    attacks: "Rework",
    evidence:
      "The one office people praise online does exactly this, so nobody waits an hour to be told they need one more paper.",
    diff: { docCheckAtDoor: true },
  },
  {
    id: "onsite-checkin",
    label: "On-site-only check-in with a grace window",
    group: "Front door",
    kind: "reportingOnly",
    attacks: "Ghost calls",
    evidence:
      "Texas: remote check-in made waits worse because people were called while still at home and had to be requeued. Florida already checks in on site, so this is a constraint on the redesign rather than an improvement to measure.",
    diff: {},
  },
  {
    id: "triage-at-booking",
    label: "Triage moved to booking time",
    group: "Front door",
    kind: "modeled",
    attacks: "Serial gate",
    evidence:
      "If the system knows who is arriving and why, the sidewalk interview has no reason to exist.",
    diff: { triageAtBooking: true },
  },
  // ---- In-office
  {
    id: "prefill",
    label: "Pre-filled applications online",
    group: "In-office",
    kind: "modeled",
    attacks: "Service time",
    evidence:
      "Georgia via the Texas DLD study: halves transaction time, doubling capacity. Largest single effect found anywhere.",
    diff: { preFilledForms: true },
  },
  {
    id: "paperless",
    label: "Kill the print, scan and shred loop",
    group: "In-office",
    kind: "modeled",
    attacks: "Service time",
    evidence:
      "Texas DLD: adds ~8 minutes per transaction; 43% of staff say it is always a problem.",
    diff: { paperlessDocs: true },
  },
  {
    id: "skill-routing",
    label: "Skill-based routing by transaction type",
    group: "In-office",
    kind: "modeled",
    attacks: "Throughput",
    evidence:
      "Qmatic in Iowa: virtual queues per service, with supervisors moving customers between queues live.",
    diff: { routing: "skill_based" },
  },
  {
    id: "cross-trained",
    label: "Cross-trained flex counters",
    group: "In-office",
    kind: "modeled",
    attacks: "Throughput",
    evidence:
      "Nevada credits constantly updating staff allocations for its 42% wait reduction. Measured on top of skill-based routing: under FIFO every counter already takes every transaction, so cross-training is meaningless there.",
    diff: { routing: "skill_based", crossTrained: true },
  },
  {
    id: "tap-to-pay",
    label: "Tap-to-pay readers",
    group: "In-office",
    kind: "modeled",
    attacks: "Service time",
    evidence: "Texas DLD: card reader failures are the third most frequent cause of slow windows.",
    diff: { tapToPay: true },
  },
  {
    id: "surge-saturdays",
    label: "Surge sessions (extra Saturdays)",
    group: "In-office",
    kind: "notModeledV1",
    attacks: "Backlog",
    evidence:
      "Colorado Super Saturday Sprint, Feb 2026: 1,361 served across two Saturdays with 56 pooled staff. Needs a multi-day model.",
    diff: {},
  },
  // ---- Resilience
  {
    id: "offline-checkin",
    label: "Offline-capable check-in and queue",
    group: "Resilience",
    kind: "modeled",
    attacks: "Outages",
    evidence:
      "Polk County FL: ORION crashed on 12 of 18 business days in May 2026; Hillsborough turned people away at the door.",
    diff: { offlineCapableCheckin: true },
  },
  {
    id: "honest-waits",
    label: "Publish honest waits including the door line",
    group: "Resilience",
    kind: "reportingOnly",
    attacks: "Trust",
    evidence:
      "California publishes a wait that excludes the check-in line, so the number people plan around is wrong. Lee County FL publishes real per-office counts.",
    diff: {},
  },
];

export function applyDiffs(base: Policy, diffs: readonly Partial<Policy>[]): Policy {
  return diffs.reduce<Policy>((acc, d) => ({ ...acc, ...d }), { ...base });
}
