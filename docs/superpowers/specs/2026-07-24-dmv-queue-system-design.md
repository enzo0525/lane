# DMV Queue System + Simulator — Design

**Date:** 2026-07-24
**Status:** Approved for planning
**Working name:** Lane (rename freely; nothing depends on it)

## 1. Problem

Florida driver license offices routinely produce multi-hour waits for
transactions that take under ten minutes at the window. The author's own visit:
a 10:45 AM appointment, roughly an hour in an outdoor line, a second line
inside, then a numbered ticket and a wait for a TV display — leaving around
1:00–2:00 PM.

The observed process has three serial stages before service:

1. An outdoor line where a staff member walks down the queue asking each person
   whether they have an appointment, checks a printed master list by hand, and
   issues a handwritten slip with a transaction code.
2. An indoor line where that slip is handed to a clerk who enters it into a
   computer and prints a numbered ticket (e.g. `E395`).
3. A seated wait watching a display until that number is called to a window.

### 1.1 Evidence

Sourced facts. Anything not listed here and used in the model is marked as an
estimate in §7.

**Appointment scalping and phantom scarcity**
- Miami-Dade Tax Collector (Mar 2025) found single phone numbers holding ~100
  appointments; brokers resell free DMV slots for up to $250. County ordinance
  proposed to fine or jail slot resellers.
- FLHSMV (Jul 2024) stated it cancels approximately **1,000 fictitious
  appointments per day** and that third-party brokers reserve free slots to
  resell them.
- Broward and Miami-Dade portals routinely showed no openings eight weeks out
  while lines formed overnight; reported arrival times of 12:30 AM and 3:00 AM,
  "I was No. 77 in line." Some offices accept ~30 walk-ins per day.
- Driving schools were booking hundreds of slots per day that mostly went
  unused, until booking-per-phone-number limits were introduced.

**No-shows**
- Texas DLD, 2023: **27%** no-show rate (2,148,670 of 7,656,059 appointments).
  The state's Rider 29 report puts FY23 at 29.9% of 7,030,222 scheduled.
- Nevada DMV, Oct 2025: "about one in five customers with appointments did not
  show up."
- Virginia DMV, 2021: 15% (≈500,000 of 3,000,000).

**Service time and paperwork**
- Texas DLD study, citing Georgia: allowing customers to pre-fill applications
  online **reduces transaction times by half, which translates to doubling
  capacity.**
- Same study: the most frequent contributor to long service times is
  **incomplete applications and missing information** (n=910 staff). Credit card
  reader problems rank third.
- Same study: offices lacking a paperless workflow print, scan, and shred
  documents, adding **~8 minutes per transaction**; 43.1% of employees report
  this is *always* a problem.

**Virtual queue results**
- Nevada DMV + Qmatic, Q4 2019 vs Q4 2018: average walk-in wait **69 → 40
  minutes (−42%)** while walk-ins served rose **356,075 → 436,832 (+22%)**, with
  no staffing increase credited.
- Nevada DMV + WaitWell, 2024: appointment backlog moved from "two months or
  more" to "just days"; QR check-in for both appointments and walk-ins.
- QLess (vendor-reported, treat as upper bound): +50% citizens served, −35%
  no-shows, −75% of customers who see a line and leave.

**Market design**
- Peer-reviewed work on appointment black markets (AEA) models first-come-
  first-served online booking and shows scalpers profitably enter under high
  demand. The proposed alternative — collect applications over a fixed window,
  then **randomly allocate** slots (deferred allocation) — removes the value of
  speed *and* blocks identity transfer via cancel-and-rebook. Lab experiments
  confirm scalper profit falls to zero. A refundable deposit alone does **not**
  eliminate scalping under FCFS.

**Findings that contradict intuition**
- Texas DLD: allowing check-in from off-site (30 minutes before through 30
  minutes after the appointment) **increased** waits, because customers were
  called while not physically present and had to be requeued. Recommendation:
  check in only once on site.
- A published discrete-event simulation of a Virginia DMV office (Arena) found
  adding **self-check-in kiosks produced no significant improvement**; the
  binding constraints were arrival rate and window count.
- Virginia found that offering appointments and walk-ins *simultaneously*
  produced "long lines, confused and dissatisfied customers," and moved to
  alternating appointment-only and walk-in-only days.

**Resilience**
- Florida's statewide ORION system launched January 2026. Polk County reported
  crashes or delays on **12 of 18 business days in May 2026**. On 1 June 2026
  Hillsborough customers waited two hours in the heat and staff could not issue
  tickets; some customers were turned away at the door.

**Policy-manufactured demand**
- FLHSMV permits online renewal only **every other renewal period**, and not at
  all for customers who are not REAL ID compliant, want a photo update, are
  changing a name, or are first-time applicants. A large share of in-office
  renewals exist because of this rule, not because the transaction requires a
  human.

### 1.2 Diagnosis

Counter capacity is not the binding constraint. Miami Central went from ~12
windows serving ~450 visits/day to 33 windows serving ~700 visits/day — 2.75×
the windows for 1.5× the throughput. Three upstream failures dominate:

1. **Allocation failure.** Slots are free, anonymous, transferable, and
   unlimited per booker. Under excess demand that combination is provably
   exploitable, and it is being exploited. The scarcity is largely manufactured.
2. **Serialization at the door.** The outdoor triage clerk and the indoor
   check-in clerk are two *single-server* queues in front of an N-server counter
   bank. Throughput is capped at the slower gate regardless of how many windows
   are open, which is why counters idle while a line grows outside.
3. **Rework.** Document problems are discovered *at the window*, after the full
   wait. The visit fails, the person returns, and the same demand is served
   twice.

## 2. Goals and non-goals

### Goals
- A working queue-and-appointment **system** that addresses all three failures,
  runnable in a browser with no backend.
- A **simulator** that runs the same engine, so measured comparisons are
  comparisons of the real design rather than a caricature.
- An **interventions board** cataloguing every candidate fix found in research,
  ranked on simulator-measured effect against one shared baseline.
- Grounding in Florida's documented situation, with sourced numbers separated
  from estimates.

### Non-goals
- Real identity verification (mocked), real payments, or integration with any
  government system.
- A production-grade, accessibility-certified government application. Basic
  keyboard and contrast hygiene only.
- A server. State is local until that demonstrably hurts.
- Solving Florida's "every other renewal in person" rule. Modeled as a demand
  parameter and reported, not fixed.
- Native mobile apps.

## 3. The system

Four mechanisms, one per failure, plus one resilience requirement.

**M1 — Identity-bound slots.** A booking binds to a verified person and a
specific transaction type. One active booking per person, enforced on identity
(date of birth + last four of SSN), not email — families share email addresses.
Slots are non-transferable, so there is nothing to resell. Cancellations and
detected no-shows return the slot to the pool within the hour.

**M2 — Deferred allocation.** Requests for a given day are collected over a
fixed window and allocated by lottery at the close of that window, rather than
awarded instantly on submission. Speed stops being an advantage, and the
cancel-and-rebook path that lets a scalper move a slot from a fake name to a
buyer is closed. Configurable back to FCFS so the simulator can measure the
difference.

**M3 — No human gate.** Check-in is a self-serve scan of the pass at the door,
or a walk-in registration at a kiosk, or a staff tablet as fallback — never a
printed master list. Triage already happened at booking, because the system
already knows who is arriving and why. Check-in is valid only on site
(per the Texas finding), with a grace window and one automatic requeue.

**M4 — Pre-clearance.** Applications are filled in before the visit and required
documents are submitted and checked ahead of time. A booking is not confirmed
until the applicant is cleared. Anyone arriving uncleared gets their documents
checked **at the door, before joining the queue**, so a failed visit costs
minutes instead of hours.

**R1 — Degraded mode.** Check-in, queueing, and calling continue when the
upstream system is unreachable. The office keeps running and reconciles when the
link returns. Given ORION's record this is a requirement, not a nicety.

The queue is one stream containing both appointments and walk-ins, routed by
transaction type, with appointments prioritized inside their window. Live
position and estimated wait are visible to the person and on the lobby display.

## 4. Architecture

One engine, two clocks. The simulator and the live application execute the same
code; only the clock and the event source differ. This is what makes the
comparison honest, and it is less code than writing the logic twice.

```
engine/          pure TypeScript · no DOM · no network · seeded RNG · deterministic
  model.ts       Person, Visit, TransactionType, Counter, Slot, Office
  policy.ts      every intervention as one flags + params object
  engine.ts      reduce(state, event) → state ; tick(state, dtMinutes) → { state, events }
  metrics.ts     wait, p90 wait, throughput, utilization, turned-away, slots recovered
  rank.ts        experiment runner: baseline, single-lever, greedy bundle
sim/             canvas floor plans, agent movement, charts; drives engine at ×360
app/             live surfaces; drive the same engine at ×1
scenarios/       florida-today.json + one policy diff per intervention
```

### 4.1 State sharing between surfaces

`engine.ts` is a deterministic reducer over an append-only event log. Every tab
appends to a shared log in `localStorage` and broadcasts a notification over
`BroadcastChannel`; each tab replays the log to reach identical state. No host
election, no server, and no divergence, because the reducer is deterministic.

This is also the honest implementation of R1: an offline surface keeps appending
locally and reconciles by replaying the merged log when it reconnects. The
degraded-mode story is a property of the architecture rather than a bolted-on
feature.

Move to Supabase only when real multi-device operation is needed. Nothing in the
engine changes when that happens — only the log transport.

### 4.2 Routes

| Route | Who | What |
|---|---|---|
| `/lab` | you | Simulator, scenario controls, sliders, ranked interventions board |
| `/book` | citizen | Request a slot, pre-fill the application, submit documents, clearance status, pass with QR, live position |
| `/door` | office | Scan a pass, register a walk-in, document pre-check, issue queue position |
| `/counter` | staff | Call next, complete, mark no-show, flag a document problem |
| `/board` | lobby | Now serving, per-window |

Live status lives inside `/book`. There is no separate route for it.

## 5. Data model

```ts
type TxType = 'renewal' | 'real_id' | 'new_license' | 'title_tag' | 'road_test'

type Person = {
  id: string
  txType: TxType
  hasSmartphone: boolean          // equity path: SMS and kiosk fallbacks
  isScalperHeld: boolean          // slot held by a broker, will not arrive
  docsComplete: boolean           // ground truth, not what the person believes
  patienceMinutes: number         // abandons above this
}

type Slot = {
  id: string
  startMinute: number
  txType: TxType
  holderId: string | null
  releasedAt: number | null       // when a no-show or cancel returned it
}

type Visit = {
  id: string
  personId: string
  slotId: string | null           // null for walk-ins
  state: 'traveling' | 'outsideLine' | 'checkinLine' | 'waiting'
       | 'atCounter' | 'done'
  counterId: string | null
  timestamps: Partial<Record<'arrived'|'checkedIn'|'queued'|'called'|'served'|'left', number>>
  outcome: 'served' | 'turnedAwayDocs' | 'abandoned' | 'closedBeforeSeen' | null
}

type Counter = { id: string; skills: TxType[]; busyUntil: number; visitId: string | null }

type Office = {
  counters: Counter[]
  openMinute: number              // minutes from midnight
  closeMinute: number
  walkInCap: number | null
  outageWindows: Array<[number, number]>
}
```

Time is simulated minutes from midnight throughout. The live application uses
wall-clock minutes through the same field, so no conversion layer exists.

## 6. The intervention catalog

23 candidates, grouped by the failure they attack. `flag` names the field in
`Policy`. "Modeled" means the simulator can measure it; "policy" means it cannot
be shipped as software and is modeled as a demand shift and reported separately.

### Demand
| # | Intervention | Flag | Kind |
|---|---|---|---|
| 1 | Expand online-eligible transactions | `onlineEligibleShare` | policy |
| 2 | Must-start-online for in-person work | `mustStartOnline` | modeled |
| 3 | Self-service kiosks | `kiosks` | modeled |
| 4 | Mail fulfillment instead of counter pickup | `mailFulfillment` | modeled |

### Allocation
| # | Intervention | Flag | Kind |
|---|---|---|---|
| 5 | Deferred lottery instead of FCFS | `allocation` | modeled |
| 6 | Identity-bound booking (DOB + last-4) | `identityBound` | modeled |
| 7 | Waitlist auto-promotion on cancel/no-show | `waitlistAutoPromote` | modeled |
| 8 | Automated reminders + one-tap cancel | `reminders` | modeled |
| 9 | Refundable show-up deposit | `deposit` | modeled |
| 10 | Cross-office load balancing | `crossOfficeBalancing` | modeled |
| 11 | Rolling slot release instead of a 60-day dump | `slotRelease` | modeled |

### Front door
| # | Intervention | Flag | Kind |
|---|---|---|---|
| 12 | QR / self-serve check-in, no paper master list | `checkinMode` | modeled |
| 13 | Document check at the door, before the ticket | `docCheckAtDoor` | modeled |
| 14 | On-site-only check-in with grace window | `onsiteOnlyCheckin` | modeled |
| 15 | Triage moved to booking time | `triageAtBooking` | modeled |

### In-office
| # | Intervention | Flag | Kind |
|---|---|---|---|
| 16 | Pre-filled applications online | `preFilledForms` | modeled |
| 17 | Kill the print → scan → shred loop | `paperlessDocs` | modeled |
| 18 | Skill-based routing by transaction type | `routing` | modeled |
| 19 | Cross-trained flex counters | `crossTrainedShare` | modeled |
| 20 | Tap-to-pay readers | `tapToPay` | modeled |
| 21 | Surge sessions (extra Saturdays) | `surgeSaturdays` | modeled |

### Resilience and honesty
| # | Intervention | Flag | Kind |
|---|---|---|---|
| 22 | Offline-capable check-in and queue | `offlineCapableCheckin` | modeled |
| 23 | Publish honest waits including the door line | `publishHonestWaits` | reporting only |

Numbering runs to 23 because "publish honest waits" changes no queue dynamics —
it changes what the office tells people, and it exists in the catalog so the
board can state that explicitly rather than silently omit it.

## 7. Calibration

Every parameter is a slider. These are the defaults for `florida-today.json`,
modeling one busy urban office.

**Sourced**
| Parameter | Default | Source |
|---|---|---|
| Arrivals per day | 700 | Miami Central reported daily visits |
| Counters | 10 | Between downtown Miami's 8 and Central's 33 |
| No-show rate | 27% | Texas DLD 2023 |
| Reminder effect on no-shows | ×0.65 | QLess −35%, vendor-reported |
| Pre-filled forms effect on service time | ×0.5 | Georgia via Texas DLD study |
| Paper loop cost | +8 min/transaction | Texas DLD study |
| Base service time | 8 min | Virginia DMV simulation, average transaction |
| Office hours | 08:00–17:00 | Typical FL service center |

**Estimated — flagged in the UI as estimates, not measurements**
| Parameter | Default | Basis |
|---|---|---|
| Scalper-held slot share | 25% | Inferred from FLHSMV's ~1,000 daily cancellations and Miami-Dade's findings; no published rate exists |
| Document-failure rate | 18% | Widely repeated "1 in 5 turned away," but only from low-quality sources; Texas tracks the metric without publishing a value |
| Triage gate service time | 60 s/person | Observed process, not measured |
| Check-in desk service time | 90 s/person | Observed process, not measured |
| Service time by type | renewal 8, title_tag 10, real_id 14, new_license 18, road_test 25 min | Scaled from the 8-minute average by documented relative complexity |
| Patience before abandoning | 150 min, wide spread | Reported behavior ("so many people gave up and left") |
| Outage probability | 12 of 18 business days, 45 min each | Polk County May 2026 frequency; duration estimated |

The distinction is load-bearing. The interventions board displays a marker on
any result whose ranking depends on an estimated parameter, and sensitivity
across the plausible range is reported alongside.

## 8. Simulator

Two office floor plans side by side, driven by one clock and one seeded arrival
stream, so both offices receive identical people. Left runs the baseline policy;
right runs the candidate policy.

- **Floor plan.** Top-down. People are colored dots by transaction type, moving
  through outside line → check-in → waiting area → counter → exit. Stations
  present depend on policy: with `checkinMode: 'qr'` the outdoor line does not
  exist and the space is visibly empty.
- **Charts.** Average wait across the day for both offices on shared axes;
  per-counter utilization for both; queue composition over time.
- **KPI strip.** Average wait, p90 wait, served, share completed under 15
  minutes, turned away, abandoned — baseline → candidate.
- **Controls.** Play/pause, speed, reset, scenario picker, and a slider per
  calibration parameter in §7.

Rendering is canvas 2D. The renderer reads engine state and never mutates it.

## 9. Ranking methodology

The board's order is produced, not asserted.

1. Generate one seeded arrival stream per replication. Every policy sees the
   identical stream.
2. Run **baseline** (`florida-today`), then **each intervention alone** on top of
   baseline, then the **bundle**.
3. 20 replications × one simulated day per configuration. Report the mean and
   the interquartile range; a lever whose IQR straddles zero is reported as "no
   measurable effect" rather than given a rank.
4. Build the bundle by greedy forward selection: repeatedly add the lever with
   the best marginal improvement in average wait, stopping when the marginal
   gain falls below 2 minutes. This surfaces redundancy — two levers fixing the
   same bottleneck will show the second one contributing almost nothing.
5. Rank on Δ average wait, with Δ p90 wait, Δ served/day, and Δ turned-away
   shown alongside. Effort is a human-assigned category (software / config /
   policy / legislative) and is labeled as a judgement, not a measurement.

**Working hypothesis, to be confirmed or killed:** the winning bundle is
pre-filled applications and pre-clearance (#16, #2), deferred identity-bound
allocation (#5, #6), no human gate (#12, #15), and waitlist auto-promotion (#7).
If the simulator does not support that, the board reports what it actually
found.

## 10. Testing

`engine/` is pure and deterministic, so it is testable without any harness
beyond vitest. No tests for canvas rendering or React views.

- **Determinism.** Identical seed and policy produce byte-identical metrics.
- **Conservation.** Every person reaches exactly one terminal outcome; none
  vanish, none are served twice.
- **Mutual exclusion.** No counter holds two visits at the same minute.
- **Slot integrity.** A released slot is never held by two people; with
  `identityBound`, one person never holds two active bookings.
- **Monotonicity.** Adding counters never increases average wait; raising the
  arrival rate never decreases it. These catch sign errors that eyeballing the
  animation will not.
- **Gate behavior.** With a single-server check-in gate, measured throughput
  matches the gate's analytic service rate within tolerance — this is the claim
  the whole diagnosis rests on, so it gets an explicit test.
- **Ranking stability.** The greedy bundle selection returns the same set across
  reruns with a fixed seed.

## 11. Stack

Vite + React + TypeScript, single SPA. Node 22 LTS, ESM. `oxlint`, `oxfmt`,
`vitest`, `tsc --noEmit`. Strict TypeScript with `noUncheckedIndexedAccess`,
`exactOptionalPropertyTypes`, `noImplicitOverride`, `verbatimModuleSyntax`,
`isolatedModules`. Exact pinned versions. Colocated `*.test.ts`.

No charting library — the charts are lines and bars on a canvas we already have.
No state library — the engine is the state. No UI kit.

## 12. Risks

- **Estimated parameters drive conclusions.** Scalper share and document-failure
  rate are the two weakest inputs and both feed high-ranking levers. Mitigation:
  sensitivity reporting (§7) and an explicit marker on affected results.
- **A simulator can be tuned to produce a desired answer.** Mitigation: one
  shared seeded arrival stream, published parameters, and a ranking procedure
  that is allowed to contradict the stated hypothesis.
- **Vendor-reported numbers are marketing.** QLess figures are labeled as
  vendor-reported; Nevada's −42% is from the agency and press, and is preferred.
- **The event log grows unboundedly** across a long simulated run. Mitigation:
  the simulator ticks state directly and only the live application uses the log;
  the log is capped and snapshotted at day boundaries.
- **Scope.** The catalog is 23 items. The plan sequences the engine, the
  simulator, and the ranking runner before any of the four live surfaces, so
  there is a demonstrable result before UI work begins.

## 13. Sequence

1. `engine/` with the baseline policy only, plus tests.
2. `sim/` split-screen renderer and charts on the baseline — reproduces the
   author's visit end to end.
3. Policy flags and `rank.ts`; the interventions board fills in with measured
   numbers.
4. Live surfaces: `/door`, `/counter`, `/board`, then `/book`.
5. Degraded mode across the live surfaces.

Detailed steps belong in the implementation plan, not here.
