# Lane — a DMV queue simulator

Florida DMV visits routinely take three hours for transactions that need eight minutes at the
window. This is a discrete-event simulator that models one office from open to close, plus a
ranked catalogue of 23 candidate fixes, so the question "what would actually help" gets answered
with measurement instead of opinion.

Two screens:

- **Simulator** — today's paper-based process and a redesigned one running side by side, on one
  clock, fed the identical seeded population. Each dot is a person walking from the outdoor line
  through check-in to a counter.
- **Interventions** — every candidate fix ranked on measured effect against the same baseline,
  including the ones the model honestly cannot measure.

```bash
npm install
npm run dev
```

Node 22 (20.19+ works). No backend, no API keys, no database.

## What it found

**The bottleneck is transaction duration, not queueing.** The three biggest levers are all "less
work per person" or "fewer people" — killing the print/scan/shred loop, letting people pre-fill
applications, and expanding what can be done online. Not one is queue management.

**The reproducible bundle** is four levers, worth roughly **59 minutes off the average wait** —
146 → 87 min, and 198 → 240 people served a day at the same staffing. Re-measured at four
different seeds the bundle lands between 86 and 89 minutes, a three-minute spread:

| lever | selected at |
|---|---|
| kill the print → scan → shred loop | 4/4 seeds |
| expand online-eligible transactions | 4/4 seeds |
| deferred lottery for appointment slots | 4/4 seeds |
| pre-filled applications | 3/4 seeds |

**Fixing the appointment system first makes waits worse.** Waitlist auto-promotion measures +21
minutes on its own, deferred lottery +13, identity-bound booking +13. Each one converts a slot
that produced nobody into a slot that produces a real arrival, against fixed capacity. The lottery
only earns its place *after* the throughput levers free up room — it makes the bundle at every
seed, but never first. **Sequencing is the finding: add throughput, then fix allocation.**

**Roughly a fifth of counter capacity is spent on people who leave empty-handed.** At the baseline,
every document rejection happens *at the window*, after the full wait — about 1,040 of 5,400
available counter-minutes.

**Removing the queue bottleneck changes who fails, not just how fast.** Take away the paper gate
and abandonment collapses about five-fold, but document rejections at the window *rise* — people
who used to give up in line now survive long enough to reach a counter and be turned away. The
gate was hiding the document problem.

## What this is honest about

The value of the tool is that its conclusions are earned, so several mechanisms exist purely to
stop it overclaiming:

- **Sourced values are separated from guesses.** `src/engine/calibration.ts` gives every parameter
  a provenance string, and `ESTIMATED_KEYS` names the ones that are estimates. Any result that
  depends on one is flagged in the UI.
- **Levers the model cannot measure say so.** "Not modeled in v1", "changes no queue dynamics" and
  "no measurable effect on average wait" are three different admissions and are rendered as three
  different things — never as a zero.
- **A lever whose interquartile range straddles zero is not ranked.** Same test is applied to each
  step of the bundle search, so a lever cannot join the bundle on noise.
- **The bundle is chosen by stability selection across seeds**, not from one run. Greedy search over
  a noisy objective is unstable — at a single lucky seed this bundle looks like 8 levers and −105
  minutes. Only levers surviving at 3 of 4 seeds are reported, and the total is given as a range.
- **Every policy faces an identical seeded population**, which is what makes the comparison a fair
  test rather than a difference in who showed up.

Known limits, stated rather than hidden: cross-office load balancing and multi-day surge staffing
are not modeled (they need more than one office and one day). Per-transaction service times are
scaled estimates from a single measured 8-minute average. The simulator tab shows the *designed*
system, which is deliberately not identical to the measured-optimal bundle.

## Where the numbers come from

Sourced, with the rest marked as estimates in the UI:

- **27% appointment no-show rate** — Texas DLD, 2023 (2,148,670 of 7,656,059). Nevada reports ~20%,
  Virginia 15%.
- **Pre-filled applications halve transaction time** — Georgia, via the Texas DLD efficiency study.
- **The paper loop costs ~8 minutes per transaction** — same study; 43% of staff call it a constant
  problem.
- **Virtual queueing cut waits 42%** — Nevada DMV with Qmatic, Q4 2019 (69 → 40 min) while serving
  22% more walk-ins at the same staffing.
- **First-come-first-served booking guarantees scalping under high demand; deferred random
  allocation eliminates it** — AEA market-design work on appointment black markets.
- **~1,000 fictitious appointments cancelled per day** — FLHSMV, 2024. Brokers resell free slots for
  up to $250 (Miami-Dade Tax Collector, 2025).
- **Statewide outages on 12 of 18 business days** — Polk County on Florida's ORION system, May 2026.

## How it works

```
src/engine/   pure TypeScript — no DOM, no network, no Date.now(), no Math.random()
              randomness arrives only as a threaded seeded Rng, so a seed reproduces a run exactly
  booking.ts    who holds a slot before doors open: scalping, no-shows, waitlists, lotteries
  day.ts        the office itself: gates, counters, document checks, abandonment, outages
  experiment.ts baseline vs each lever vs the bundle, with the measurability tests
src/sim/      canvas rendering — floor plan geometry, dot animation, charts
src/ui/       the two screens
```

The booking model and the day model are deliberately separate: allocation policy changes *who
holds a slot*, in-office policy changes *how the day goes*, and both feed one metrics function.

```bash
npm test          # 72 tests
npm run typecheck
npm run lint
```

The engine tests assert invariants rather than snapshots — nobody vanishes, no counter serves two
people at once, the same seed gives the same numbers, more counters never increases the wait, and
every modeled intervention must actually change the simulation (three interventions were caught
being silently inert that way).

## Design documents

- `docs/superpowers/specs/2026-07-24-dmv-queue-system-design.md` — the diagnosis and design
- `docs/superpowers/plans/2026-07-24-dmv-engine-and-simulator.md` — the implementation plan
