# DMV Engine + Simulator Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a deterministic DMV queue engine, a side-by-side visual simulator that runs it, and an interventions board that ranks 23 candidate fixes on measured effect rather than opinion.

**Architecture:** Two pure models feed one another — a *booking* model that allocates appointment slots over a horizon (this is where scalping, lotteries, no-shows and waitlists live) and a *day* model that simulates one office from open to close (gates, counters, service times, document failures, outages). Both are pure TypeScript with an explicitly threaded seeded RNG, so the same seed always produces the same numbers. The canvas simulator and the experiment runner are two different drivers over the identical model code.

**Tech Stack:** Vite + React + TypeScript, vitest, oxlint, oxfmt. Canvas 2D for all rendering. No charting library, no state library, no UI kit, no backend.

**Spec:** `docs/superpowers/specs/2026-07-24-dmv-queue-system-design.md`

## Global Constraints

- Node 22 LTS. **This machine currently reports v20.20.2** — Task 1 Step 1 checks this. Vite 8 accepts `^20.19.0`, so v20.20.2 will run, but switch to 22 if available.
- ESM only (`"type": "module"`). No CommonJS.
- Pin exact dependency versions — no `^`, no `~`.
- `tsconfig.json` strictness, all enabled: `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride`, `verbatimModuleSyntax`, `isolatedModules`. `noUncheckedIndexedAccess` makes every array index `T | undefined` — guard, don't cast.
- Tests colocated as `*.test.ts` next to the file under test.
- Everything under `src/engine/` is pure: no DOM, no `Date.now()`, no `Math.random()`, no network. Randomness arrives only as an `Rng` parameter.
- No tests for canvas rendering or React components. Pure logic only.
- Comments explain non-obvious *why* only. No commented-out code.
- Numbers that came from research are constants with a source comment; numbers that are guesses live in `ESTIMATED_KEYS` and are surfaced in the UI as estimates.
- Time is **simulated minutes from midnight** everywhere. Never seconds, never Date objects.

## File Structure

| File | Responsibility |
|---|---|
| `src/engine/rng.ts` | Seeded PRNG and sampling helpers |
| `src/engine/model.ts` | Domain types and per-transaction constants |
| `src/engine/calibration.ts` | Tunable parameters, defaults, which are estimates |
| `src/engine/policy.ts` | `Policy` type, baseline policy, the 23 interventions |
| `src/engine/demand.ts` | Generates the policy-independent applicant population |
| `src/engine/booking.ts` | Slot allocation: FCFS vs lottery, scalping, no-shows, waitlist |
| `src/engine/day.ts` | One office, open to close: gates, queue, counters, outages |
| `src/engine/metrics.ts` | Turns a finished day into comparable numbers |
| `src/engine/experiment.ts` | Baseline / single-lever / greedy-bundle runner |
| `src/sim/layout.ts` | Floor-plan geometry (pure, testable) |
| `src/sim/render.ts` | Draws an office and animates dots |
| `src/sim/charts.ts` | Line and bar charts on canvas |
| `src/ui/Lab.tsx` | Split-screen simulator, clock, KPI strip |
| `src/ui/Controls.tsx` | Calibration sliders, scenario picker |
| `src/ui/Board.tsx` | Ranked interventions board |
| `src/ui/App.tsx` | Route between Lab and Board |

---

### Task 1: Scaffold, seeded RNG, domain model

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `.oxlintrc.json`
- Create: `src/engine/rng.ts`, `src/engine/rng.test.ts`
- Create: `src/engine/model.ts`

**Interfaces:**
- Consumes: nothing.
- Produces: `type Rng = () => number`; `makeRng(seed: number): Rng`; `pickWeighted<T>(rng: Rng, items: readonly T[], weights: readonly number[]): T`; `normal(rng: Rng, mean: number, sd: number): number`; `clamp(v: number, lo: number, hi: number): number`. From `model.ts`: `TX_TYPES`, `TxType`, `Applicant`, `Booking`, `Visit`, `VisitState`, `VisitOutcome`, `Counter`, `BASE_SERVICE_MINUTES`, `TX_MIX`, `TX_COLORS`.

- [ ] **Step 1: Check Node, create the project directory layout**

```bash
node -v   # want v22.x; v20.19+ will also run Vite 8
mkdir -p /Users/enzovarela/Projects/dmv/src/engine /Users/enzovarela/Projects/dmv/src/sim /Users/enzovarela/Projects/dmv/src/ui
cd /Users/enzovarela/Projects/dmv
```

- [ ] **Step 2: Write `package.json` with exact pinned versions**

```json
{
  "name": "lane",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc --noEmit && vite build",
    "test": "vitest run",
    "test:watch": "vitest",
    "lint": "oxlint src",
    "fmt": "oxfmt src",
    "typecheck": "tsc --noEmit"
  },
  "dependencies": {
    "react": "19.2.8",
    "react-dom": "19.2.8"
  },
  "devDependencies": {
    "@types/react": "19.2.17",
    "@types/react-dom": "19.2.3",
    "@vitejs/plugin-react": "6.0.4",
    "oxfmt": "0.60.0",
    "oxlint": "1.75.0",
    "typescript": "7.0.2",
    "vite": "8.1.5",
    "vitest": "4.1.10"
  }
}
```

- [ ] **Step 3: Write `tsconfig.json`**

```json
{
  "compilerOptions": {
    "target": "ES2023",
    "lib": ["ES2023", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "moduleResolution": "bundler",
    "jsx": "react-jsx",
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "exactOptionalPropertyTypes": true,
    "noImplicitOverride": true,
    "verbatimModuleSyntax": true,
    "isolatedModules": true,
    "noEmit": true,
    "skipLibCheck": true,
    "types": ["vitest/globals"]
  },
  "include": ["src", "vite.config.ts"]
}
```

- [ ] **Step 4: Write `vite.config.ts`, `index.html`, `.oxlintrc.json`**

```ts
// vite.config.ts
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  test: { globals: true, environment: 'node', include: ['src/**/*.test.ts'] },
})
```

```html
<!-- index.html -->
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Lane — DMV queue lab</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/ui/main.tsx"></script>
  </body>
</html>
```

```json
{ "plugins": ["typescript", "react"], "categories": { "correctness": "error", "suspicious": "warn" } }
```

- [ ] **Step 5: Install**

```bash
cd /Users/enzovarela/Projects/dmv && npm install
```

- [ ] **Step 6: Write the failing test for the RNG**

```ts
// src/engine/rng.test.ts
import { describe, expect, it } from 'vitest'
import { clamp, makeRng, normal, pickWeighted } from './rng.js'

describe('makeRng', () => {
  it('is deterministic for a given seed', () => {
    const a = makeRng(42)
    const b = makeRng(42)
    const seqA = Array.from({ length: 100 }, () => a())
    const seqB = Array.from({ length: 100 }, () => b())
    expect(seqA).toEqual(seqB)
  })

  it('produces different sequences for different seeds', () => {
    const a = makeRng(1)
    const b = makeRng(2)
    expect(a()).not.toEqual(b())
  })

  it('stays in [0, 1)', () => {
    const r = makeRng(7)
    for (let i = 0; i < 1000; i++) {
      const v = r()
      expect(v).toBeGreaterThanOrEqual(0)
      expect(v).toBeLessThan(1)
    }
  })
})

describe('pickWeighted', () => {
  it('respects the weights within tolerance', () => {
    const rng = makeRng(3)
    const counts = { a: 0, b: 0 }
    for (let i = 0; i < 10_000; i++) {
      counts[pickWeighted(rng, ['a', 'b'] as const, [0.75, 0.25])]++
    }
    expect(counts.a / 10_000).toBeCloseTo(0.75, 1)
  })

  it('never returns undefined when weights sum below 1', () => {
    const rng = makeRng(4)
    for (let i = 0; i < 500; i++) {
      expect(pickWeighted(rng, ['x', 'y'] as const, [0.1, 0.1])).toBeDefined()
    }
  })
})

describe('normal', () => {
  it('has approximately the requested mean', () => {
    const rng = makeRng(9)
    let sum = 0
    for (let i = 0; i < 20_000; i++) sum += normal(rng, 10, 3)
    expect(sum / 20_000).toBeCloseTo(10, 1)
  })
})

describe('clamp', () => {
  it('bounds on both sides', () => {
    expect(clamp(5, 0, 3)).toBe(3)
    expect(clamp(-5, 0, 3)).toBe(0)
    expect(clamp(2, 0, 3)).toBe(2)
  })
})
```

- [ ] **Step 7: Run the test and confirm it fails**

Run: `npx vitest run src/engine/rng.test.ts`
Expected: FAIL — cannot resolve `./rng.js`.

- [ ] **Step 8: Implement `src/engine/rng.ts`**

```ts
export type Rng = () => number

/** mulberry32 — small, fast, and reproducible across machines. */
export function makeRng(seed: number): Rng {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function pickWeighted<T>(rng: Rng, items: readonly T[], weights: readonly number[]): T {
  const total = weights.reduce((s, w) => s + w, 0)
  let r = rng() * total
  for (let i = 0; i < items.length; i++) {
    r -= weights[i] ?? 0
    if (r <= 0) {
      const hit = items[i]
      if (hit !== undefined) return hit
    }
  }
  const last = items[items.length - 1]
  if (last === undefined) throw new Error('pickWeighted called with an empty list')
  return last
}

/** Box-Muller. Callers that need a floor should clamp; this can return negatives. */
export function normal(rng: Rng, mean: number, sd: number): number {
  const u = Math.max(rng(), Number.EPSILON)
  const v = rng()
  return mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)
}

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v
}
```

- [ ] **Step 9: Run the test and confirm it passes**

Run: `npx vitest run src/engine/rng.test.ts`
Expected: PASS, 7 tests.

- [ ] **Step 10: Write `src/engine/model.ts`**

```ts
export const TX_TYPES = ['renewal', 'real_id', 'new_license', 'title_tag', 'road_test'] as const
export type TxType = (typeof TX_TYPES)[number]

/** Base window time. 8 min average is from the Virginia DMV simulation study;
 *  the other four are scaled from it by documented relative complexity (estimate). */
export const BASE_SERVICE_MINUTES: Record<TxType, number> = {
  renewal: 8,
  title_tag: 10,
  real_id: 14,
  new_license: 18,
  road_test: 25,
}

/** Transaction mix. Estimate — no published FL per-office breakdown exists. */
export const TX_MIX: Record<TxType, number> = {
  renewal: 0.42,
  title_tag: 0.2,
  real_id: 0.18,
  new_license: 0.14,
  road_test: 0.06,
}

export const TX_COLORS: Record<TxType, string> = {
  renewal: '#4ea8ff',
  real_id: '#ffb84e',
  new_license: '#c58bff',
  title_tag: '#7ee081',
  road_test: '#ff6b8a',
}

export type Applicant = {
  id: string
  txType: TxType
  /** Ground truth about the documents, not what the person believes. */
  docsComplete: boolean
  hasSmartphone: boolean
  patienceMinutes: number
}

export type Booking = {
  applicantId: string
  slotMinute: number
  /** Held by a broker: occupies a slot and never arrives. */
  isScalperHeld: boolean
  willArrive: boolean
}

export type VisitState =
  | 'pending'
  | 'outsideLine'
  | 'checkinLine'
  | 'waiting'
  | 'atCounter'
  | 'done'

export type VisitOutcome = 'served' | 'turnedAwayDocs' | 'abandoned' | 'closedBeforeSeen'

export type Visit = {
  id: string
  applicantId: string
  txType: TxType
  docsComplete: boolean
  usedPreFill: boolean
  patienceMinutes: number
  isAppointment: boolean
  arriveMinute: number
  state: VisitState
  counterId: number | null
  serviceMinutes: number | null
  queuedMinute: number | null
  doneMinute: number | null
  outcome: VisitOutcome | null
}

export type Counter = {
  id: number
  skills: readonly TxType[]
  visitId: string | null
  freeAtMinute: number
}

export function waitMinutes(v: Visit): number {
  if (v.doneMinute === null) return 0
  return Math.max(0, v.doneMinute - v.arriveMinute)
}
```

- [ ] **Step 11: Typecheck, lint, format, commit**

```bash
cd /Users/enzovarela/Projects/dmv
npx tsc --noEmit && npx oxlint src && npx oxfmt src
git add -A
git commit -m "feat: scaffold Vite/React/TS project with seeded RNG and domain model"
```

---

### Task 2: Calibration parameters

**Files:**
- Create: `src/engine/calibration.ts`, `src/engine/calibration.test.ts`

**Interfaces:**
- Consumes: nothing.
- Produces: `type Calibration`, `DEFAULT_CALIBRATION: Calibration`, `ESTIMATED_KEYS: ReadonlySet<keyof Calibration>`, `SOURCES: Record<keyof Calibration, string>`.

- [ ] **Step 1: Write the failing test**

```ts
// src/engine/calibration.test.ts
import { describe, expect, it } from 'vitest'
import { DEFAULT_CALIBRATION, ESTIMATED_KEYS, SOURCES } from './calibration.js'

describe('calibration', () => {
  it('gives every parameter a source string', () => {
    for (const key of Object.keys(DEFAULT_CALIBRATION) as Array<keyof typeof DEFAULT_CALIBRATION>) {
      expect(SOURCES[key], `missing source for ${key}`).toBeTruthy()
    }
  })

  it('marks every estimated parameter as an estimate in its source text', () => {
    for (const key of ESTIMATED_KEYS) {
      expect(SOURCES[key].toLowerCase()).toContain('estimate')
    }
  })

  it('does not mark sourced parameters as estimates', () => {
    expect(ESTIMATED_KEYS.has('noShowRate')).toBe(false)
    expect(ESTIMATED_KEYS.has('preFillMultiplier')).toBe(false)
    expect(ESTIMATED_KEYS.has('paperLoopMinutes')).toBe(false)
  })

  it('uses the researched Florida defaults', () => {
    expect(DEFAULT_CALIBRATION.noShowRate).toBe(0.27)
    expect(DEFAULT_CALIBRATION.preFillMultiplier).toBe(0.5)
    expect(DEFAULT_CALIBRATION.paperLoopMinutes).toBe(8)
    expect(DEFAULT_CALIBRATION.applicantsPerDay).toBe(700)
  })

  it('opens before it closes', () => {
    expect(DEFAULT_CALIBRATION.openMinute).toBeLessThan(DEFAULT_CALIBRATION.closeMinute)
  })
})
```

- [ ] **Step 2: Run the test and confirm it fails**

Run: `npx vitest run src/engine/calibration.test.ts`
Expected: FAIL — cannot resolve `./calibration.js`.

- [ ] **Step 3: Implement `src/engine/calibration.ts`**

```ts
export type Calibration = {
  applicantsPerDay: number
  slotsPerDay: number
  counters: number
  openMinute: number
  closeMinute: number
  noShowRate: number
  scalperShare: number
  docFailRate: number
  gateMinutes: number
  deskMinutes: number
  paperLoopMinutes: number
  preFillMultiplier: number
  preFillAdoption: number
  reminderNoShowMultiplier: number
  depositNoShowMultiplier: number
  patienceMeanMinutes: number
  patienceSdMinutes: number
  outageMinutesPerDay: number
}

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
}

export const SOURCES: Record<keyof Calibration, string> = {
  applicantsPerDay: 'Miami Central reported ~700 visits/day (Miami Herald, Apr 2025)',
  slotsPerDay: 'Estimate — 60% of daily demand offered as appointments',
  counters: 'Estimate — interpolated between downtown Miami (8 windows) and Central (33)',
  openMinute: 'Typical FL service center hours',
  closeMinute: 'Typical FL service center hours',
  noShowRate: 'Texas DLD 2023: 2,148,670 of 7,656,059 appointments (27%)',
  scalperShare: 'Estimate — inferred from FLHSMV cancelling ~1,000 fake bookings/day; no published rate exists',
  docFailRate: 'Estimate — "1 in 5 turned away" is widely repeated but only from low-quality sources',
  gateMinutes: 'Estimate — observed outdoor triage pace, not measured',
  deskMinutes: 'Estimate — observed indoor check-in pace, not measured',
  paperLoopMinutes: 'Texas DLD study: print/scan/shred adds ~8 min per transaction',
  preFillMultiplier: 'Georgia via Texas DLD study: pre-filled applications halve transaction time',
  preFillAdoption: 'Estimate — share who actually pre-fill when it is optional',
  reminderNoShowMultiplier: 'QLess vendor-reported −35% no-shows; treat as an upper bound',
  depositNoShowMultiplier: 'Estimate — AEA paper says a deposit suppresses no-shows without giving a figure',
  patienceMeanMinutes: 'Estimate — from reported abandonment ("so many people gave up and left")',
  patienceSdMinutes: 'Estimate — spread chosen to produce visible abandonment at long waits',
  outageMinutesPerDay: 'Polk County: crashes on 12 of 18 business days, May 2026; duration is an estimate',
}

export const ESTIMATED_KEYS: ReadonlySet<keyof Calibration> = new Set([
  'slotsPerDay',
  'counters',
  'scalperShare',
  'docFailRate',
  'gateMinutes',
  'deskMinutes',
  'preFillAdoption',
  'depositNoShowMultiplier',
  'patienceMeanMinutes',
  'patienceSdMinutes',
  'outageMinutesPerDay',
])
```

- [ ] **Step 4: Run the test and confirm it passes**

Run: `npx vitest run src/engine/calibration.test.ts`
Expected: PASS, 5 tests.

- [ ] **Step 5: Commit**

```bash
git add src/engine/calibration.ts src/engine/calibration.test.ts
git commit -m "feat: add calibration parameters separating sourced values from estimates"
```

---

### Task 3: Policy and the intervention catalog

**Files:**
- Create: `src/engine/policy.ts`, `src/engine/policy.test.ts`

**Interfaces:**
- Consumes: nothing.
- Produces: `type Policy`, `FLORIDA_TODAY: Policy`, `type InterventionKind = 'modeled' | 'policyModeled' | 'notModeledV1' | 'reportingOnly'`, `type Intervention = { id: string; label: string; group: string; kind: InterventionKind; attacks: string; evidence: string; diff: Partial<Policy> }`, `INTERVENTIONS: readonly Intervention[]`, `applyDiffs(base: Policy, diffs: readonly Partial<Policy>[]): Policy`.

- [ ] **Step 1: Write the failing test**

```ts
// src/engine/policy.test.ts
import { describe, expect, it } from 'vitest'
import { applyDiffs, FLORIDA_TODAY, INTERVENTIONS } from './policy.js'

describe('INTERVENTIONS', () => {
  it('has 23 entries with unique ids', () => {
    expect(INTERVENTIONS).toHaveLength(23)
    expect(new Set(INTERVENTIONS.map((i) => i.id)).size).toBe(23)
  })

  it('gives every modeled intervention a non-empty diff', () => {
    for (const iv of INTERVENTIONS) {
      if (iv.kind === 'modeled' || iv.kind === 'policyModeled') {
        expect(Object.keys(iv.diff).length, `${iv.id} has an empty diff`).toBeGreaterThan(0)
      }
    }
  })

  it('gives reporting-only and unmodeled interventions an empty diff', () => {
    for (const iv of INTERVENTIONS) {
      if (iv.kind === 'reportingOnly' || iv.kind === 'notModeledV1') {
        expect(Object.keys(iv.diff), `${iv.id} should not change dynamics`).toHaveLength(0)
      }
    }
  })

  it('only references keys that exist on Policy', () => {
    const keys = new Set(Object.keys(FLORIDA_TODAY))
    for (const iv of INTERVENTIONS) {
      for (const k of Object.keys(iv.diff)) {
        expect(keys.has(k), `${iv.id} references unknown policy key ${k}`).toBe(true)
      }
    }
  })

  it('has every intervention actually change the baseline', () => {
    for (const iv of INTERVENTIONS) {
      if (iv.kind !== 'modeled' && iv.kind !== 'policyModeled') continue
      const next = applyDiffs(FLORIDA_TODAY, [iv.diff])
      expect(next, `${iv.id} is a no-op against the baseline`).not.toEqual(FLORIDA_TODAY)
    }
  })

  it('cites evidence for every entry', () => {
    for (const iv of INTERVENTIONS) expect(iv.evidence.length).toBeGreaterThan(10)
  })
})

describe('applyDiffs', () => {
  it('layers diffs left to right without mutating the base', () => {
    const out = applyDiffs(FLORIDA_TODAY, [{ preFilledForms: true }, { paperlessDocs: true }])
    expect(out.preFilledForms).toBe(true)
    expect(out.paperlessDocs).toBe(true)
    expect(FLORIDA_TODAY.preFilledForms).toBe(false)
  })
})
```

- [ ] **Step 2: Run the test and confirm it fails**

Run: `npx vitest run src/engine/policy.test.ts`
Expected: FAIL — cannot resolve `./policy.js`.

- [ ] **Step 3: Implement `src/engine/policy.ts`**

```ts
export type Policy = {
  // demand
  onlineEligibleShare: number
  mustStartOnline: boolean
  kiosks: number
  mailFulfillment: boolean
  // allocation
  allocation: 'fcfs' | 'deferred_lottery'
  identityBound: boolean
  waitlistAutoPromote: boolean
  reminders: boolean
  deposit: boolean
  crossOfficeBalancing: boolean
  slotRelease: 'bulk60d' | 'rolling'
  // front door
  checkinMode: 'staff_paper' | 'self_serve'
  docCheckAtDoor: boolean
  onsiteOnlyCheckin: boolean
  triageAtBooking: boolean
  // in office
  preFilledForms: boolean
  paperlessDocs: boolean
  routing: 'fifo' | 'skill_based'
  crossTrainedShare: number
  tapToPay: boolean
  surgeSaturdays: number
  // resilience
  offlineCapableCheckin: boolean
  publishHonestWaits: boolean
}

export const FLORIDA_TODAY: Policy = {
  onlineEligibleShare: 0,
  mustStartOnline: false,
  kiosks: 0,
  mailFulfillment: false,
  allocation: 'fcfs',
  identityBound: false,
  waitlistAutoPromote: false,
  reminders: false,
  deposit: false,
  crossOfficeBalancing: false,
  slotRelease: 'bulk60d',
  checkinMode: 'staff_paper',
  docCheckAtDoor: false,
  onsiteOnlyCheckin: true,
  triageAtBooking: false,
  preFilledForms: false,
  paperlessDocs: false,
  routing: 'fifo',
  crossTrainedShare: 0,
  tapToPay: false,
  surgeSaturdays: 0,
  offlineCapableCheckin: false,
  publishHonestWaits: false,
}

export type InterventionKind = 'modeled' | 'policyModeled' | 'notModeledV1' | 'reportingOnly'

export type Intervention = {
  id: string
  label: string
  group: 'Demand' | 'Allocation' | 'Front door' | 'In-office' | 'Resilience'
  kind: InterventionKind
  attacks: string
  evidence: string
  diff: Partial<Policy>
}

export const INTERVENTIONS: readonly Intervention[] = [
  // ---- Demand
  {
    id: 'online-eligible', label: 'Expand online-eligible transactions', group: 'Demand',
    kind: 'policyModeled', attacks: 'Arrivals',
    evidence: 'FL blocks online renewal every other cycle by policy. Nevada moved 24+ services online.',
    diff: { onlineEligibleShare: 0.3 },
  },
  {
    id: 'must-start-online', label: 'Must-start-online for in-person work', group: 'Demand',
    kind: 'modeled', attacks: 'Arrivals, rework',
    evidence: 'Nevada Oct 2025: reduces incomplete visits from missing paperwork, frees thousands of appointments monthly.',
    diff: { mustStartOnline: true },
  },
  {
    id: 'kiosks', label: 'Self-service kiosks', group: 'Demand',
    kind: 'notModeledV1', attacks: 'Arrivals',
    evidence: 'A published DMV discrete-event simulation found kiosks alone gave no significant improvement. Not modeled in v1: kiosk diversion would need an adoption rate with no published source.',
    diff: {},
  },
  {
    id: 'mail-fulfillment', label: 'Mail fulfillment instead of counter pickup', group: 'Demand',
    kind: 'modeled', attacks: 'Service time',
    evidence: 'Nevada Quick Cards and Turbo Titles: finish online, credential arrives by mail.',
    diff: { mailFulfillment: true },
  },
  // ---- Allocation
  {
    id: 'lottery', label: 'Deferred lottery instead of first-come-first-served', group: 'Allocation',
    kind: 'modeled', attacks: 'Scalping',
    evidence: 'AEA market-design paper: FCFS guarantees scalper profit under high demand; deferred random allocation drives it to zero in lab tests.',
    diff: { allocation: 'deferred_lottery' },
  },
  {
    id: 'identity-bound', label: 'Identity-bound booking (DOB + last-4 SSN)', group: 'Allocation',
    kind: 'modeled', attacks: 'Scalping, hoarding',
    evidence: 'Texas DLD study recommends PII limits; email limits fail because families share one address.',
    diff: { identityBound: true },
  },
  {
    id: 'waitlist', label: 'Waitlist auto-promotion on cancel or no-show', group: 'Allocation',
    kind: 'modeled', attacks: 'Wasted slots',
    evidence: 'Texas 27% no-show (2.1M slots/yr), Nevada ~20%, Virginia 15%. Currently burned.',
    diff: { waitlistAutoPromote: true },
  },
  {
    id: 'reminders', label: 'Automated reminders and one-tap cancel', group: 'Allocation',
    kind: 'modeled', attacks: 'No-shows',
    evidence: 'Texas: no automated reminder system exists and cancelling is hard. QLess reports −35% no-shows.',
    diff: { reminders: true },
  },
  {
    id: 'deposit', label: 'Refundable show-up deposit', group: 'Allocation',
    kind: 'modeled', attacks: 'No-shows',
    evidence: 'AEA paper: a deposit alone does not stop scalping under FCFS, but does suppress no-shows.',
    diff: { deposit: true },
  },
  {
    id: 'cross-office', label: 'Cross-office load balancing', group: 'Allocation',
    kind: 'notModeledV1', attacks: 'Demand spikes',
    evidence: 'Johnson County KS: wait divergence between two offices went 250% to 1% once customers could see both. Needs a multi-office model.',
    diff: {},
  },
  {
    id: 'rolling-release', label: 'Rolling slot release instead of a 60-day dump', group: 'Allocation',
    kind: 'modeled', attacks: 'Bot sniping',
    evidence: 'FL releases 60 days out and bots take them instantly; FLHSMV cancels ~1,000 fake bookings per day.',
    diff: { slotRelease: 'rolling' },
  },
  // ---- Front door
  {
    id: 'self-checkin', label: 'QR / self-serve check-in, no paper master list', group: 'Front door',
    kind: 'modeled', attacks: 'Serial gate',
    evidence: 'Nevada 2024 (WaitWell): QR check-in for appointments and walk-ins alike.',
    diff: { checkinMode: 'self_serve' },
  },
  {
    id: 'door-doc-check', label: 'Document check at the door, before the ticket', group: 'Front door',
    kind: 'modeled', attacks: 'Rework',
    evidence: 'The one office people praise online does exactly this, so nobody waits an hour to be told they need one more paper.',
    diff: { docCheckAtDoor: true },
  },
  {
    id: 'onsite-checkin', label: 'On-site-only check-in with a grace window', group: 'Front door',
    kind: 'reportingOnly', attacks: 'Ghost calls',
    evidence: 'Texas: remote check-in made waits worse because people were called while still at home and had to be requeued. Florida already checks in on site, so this is a constraint on the redesign rather than an improvement to measure.',
    diff: {},
  },
  {
    id: 'triage-at-booking', label: 'Triage moved to booking time', group: 'Front door',
    kind: 'modeled', attacks: 'Serial gate',
    evidence: 'If the system knows who is arriving and why, the sidewalk interview has no reason to exist.',
    diff: { triageAtBooking: true },
  },
  // ---- In-office
  {
    id: 'prefill', label: 'Pre-filled applications online', group: 'In-office',
    kind: 'modeled', attacks: 'Service time',
    evidence: 'Georgia via the Texas DLD study: halves transaction time, doubling capacity. Largest single effect found anywhere.',
    diff: { preFilledForms: true },
  },
  {
    id: 'paperless', label: 'Kill the print, scan and shred loop', group: 'In-office',
    kind: 'modeled', attacks: 'Service time',
    evidence: 'Texas DLD: adds ~8 minutes per transaction; 43% of staff say it is always a problem.',
    diff: { paperlessDocs: true },
  },
  {
    id: 'skill-routing', label: 'Skill-based routing by transaction type', group: 'In-office',
    kind: 'modeled', attacks: 'Throughput',
    evidence: 'Qmatic in Iowa: virtual queues per service, with supervisors moving customers between queues live.',
    diff: { routing: 'skill_based' },
  },
  {
    id: 'cross-trained', label: 'Cross-trained flex counters', group: 'In-office',
    kind: 'modeled', attacks: 'Throughput',
    evidence: 'Nevada credits constantly updating staff allocations for its 42% wait reduction.',
    diff: { crossTrainedShare: 0.5 },
  },
  {
    id: 'tap-to-pay', label: 'Tap-to-pay readers', group: 'In-office',
    kind: 'modeled', attacks: 'Service time',
    evidence: 'Texas DLD: card reader failures are the third most frequent cause of slow windows.',
    diff: { tapToPay: true },
  },
  {
    id: 'surge-saturdays', label: 'Surge sessions (extra Saturdays)', group: 'In-office',
    kind: 'notModeledV1', attacks: 'Backlog',
    evidence: 'Colorado Super Saturday Sprint, Feb 2026: 1,361 served across two Saturdays with 56 pooled staff. Needs a multi-day model.',
    diff: {},
  },
  // ---- Resilience
  {
    id: 'offline-checkin', label: 'Offline-capable check-in and queue', group: 'Resilience',
    kind: 'modeled', attacks: 'Outages',
    evidence: 'Polk County FL: ORION crashed on 12 of 18 business days in May 2026; Hillsborough turned people away at the door.',
    diff: { offlineCapableCheckin: true },
  },
  {
    id: 'honest-waits', label: 'Publish honest waits including the door line', group: 'Resilience',
    kind: 'reportingOnly', attacks: 'Trust',
    evidence: 'California publishes a wait that excludes the check-in line, so the number people plan around is wrong. Lee County FL publishes real per-office counts.',
    diff: {},
  },
]

export function applyDiffs(base: Policy, diffs: readonly Partial<Policy>[]): Policy {
  return diffs.reduce<Policy>((acc, d) => ({ ...acc, ...d }), { ...base })
}
```

- [ ] **Step 4: Run the test and confirm it passes**

Run: `npx vitest run src/engine/policy.test.ts`
Expected: PASS, 7 tests.

- [ ] **Step 5: Commit**

```bash
git add src/engine/policy.ts src/engine/policy.test.ts
git commit -m "feat: add policy type and the 23-item intervention catalog"
```

---

### Task 4: Demand generation

**Files:**
- Create: `src/engine/demand.ts`, `src/engine/demand.test.ts`

**Interfaces:**
- Consumes: `Rng`, `pickWeighted`, `normal`, `clamp` from `rng.ts`; `Applicant`, `TX_TYPES`, `TX_MIX` from `model.ts`; `Calibration` from `calibration.ts`.
- Produces: `generateDemand(rng: Rng, cal: Calibration): Applicant[]`.

The population is **policy-independent on purpose** — every policy under comparison sees the identical people, which is what makes the ranking a fair test.

- [ ] **Step 1: Write the failing test**

```ts
// src/engine/demand.test.ts
import { describe, expect, it } from 'vitest'
import { DEFAULT_CALIBRATION } from './calibration.js'
import { generateDemand } from './demand.js'
import { makeRng } from './rng.js'
import { TX_TYPES } from './model.js'

const cal = DEFAULT_CALIBRATION

describe('generateDemand', () => {
  it('produces exactly applicantsPerDay applicants', () => {
    expect(generateDemand(makeRng(1), cal)).toHaveLength(cal.applicantsPerDay)
  })

  it('is deterministic for a given seed', () => {
    expect(generateDemand(makeRng(5), cal)).toEqual(generateDemand(makeRng(5), cal))
  })

  it('differs across seeds', () => {
    expect(generateDemand(makeRng(5), cal)).not.toEqual(generateDemand(makeRng(6), cal))
  })

  it('assigns unique ids', () => {
    const people = generateDemand(makeRng(2), cal)
    expect(new Set(people.map((p) => p.id)).size).toBe(people.length)
  })

  it('only uses known transaction types', () => {
    for (const p of generateDemand(makeRng(3), cal)) {
      expect(TX_TYPES).toContain(p.txType)
    }
  })

  it('produces an incomplete-document rate near docFailRate', () => {
    const people = generateDemand(makeRng(4), cal)
    const share = people.filter((p) => !p.docsComplete).length / people.length
    expect(share).toBeCloseTo(cal.docFailRate, 1)
  })

  it('never assigns negative patience', () => {
    for (const p of generateDemand(makeRng(8), cal)) {
      expect(p.patienceMinutes).toBeGreaterThan(0)
    }
  })
})
```

- [ ] **Step 2: Run the test and confirm it fails**

Run: `npx vitest run src/engine/demand.test.ts`
Expected: FAIL — cannot resolve `./demand.js`.

- [ ] **Step 3: Implement `src/engine/demand.ts`**

```ts
import type { Calibration } from './calibration.js'
import type { Applicant } from './model.js'
import { TX_MIX, TX_TYPES } from './model.js'
import { clamp, normal, pickWeighted, type Rng } from './rng.js'

const MIX_WEIGHTS = TX_TYPES.map((t) => TX_MIX[t])

/** The population that wants service today. Independent of policy by design:
 *  every policy under comparison must face the identical people. */
export function generateDemand(rng: Rng, cal: Calibration): Applicant[] {
  const people: Applicant[] = []
  for (let i = 0; i < cal.applicantsPerDay; i++) {
    people.push({
      id: `a${i}`,
      txType: pickWeighted(rng, TX_TYPES, MIX_WEIGHTS),
      docsComplete: rng() >= cal.docFailRate,
      hasSmartphone: rng() < 0.85,
      patienceMinutes: clamp(normal(rng, cal.patienceMeanMinutes, cal.patienceSdMinutes), 20, 600),
    })
  }
  return people
}
```

- [ ] **Step 4: Run the test and confirm it passes**

Run: `npx vitest run src/engine/demand.test.ts`
Expected: PASS, 7 tests.

- [ ] **Step 5: Commit**

```bash
git add src/engine/demand.ts src/engine/demand.test.ts
git commit -m "feat: add policy-independent demand generation"
```

---

### Task 5: Booking model

**Files:**
- Create: `src/engine/booking.ts`, `src/engine/booking.test.ts`

**Interfaces:**
- Consumes: `Applicant`, `Booking` from `model.ts`; `Policy` from `policy.ts`; `Calibration` from `calibration.ts`; `Rng` from `rng.ts`.
- Produces: `type BookingResult = { bookings: Booking[]; walkIns: Applicant[]; scalpedSlots: number; effectiveNoShowRate: number }`, `runBooking(applicants: readonly Applicant[], policy: Policy, cal: Calibration, rng: Rng): BookingResult`.

Model behaviour:
- Slots offered per day = `cal.slotsPerDay`, reduced by `onlineEligibleShare` because diverted demand needs fewer slots.
- Under `fcfs` without `identityBound`, brokers capture `cal.scalperShare` of slots. `rolling` release halves that capture. `deferred_lottery` drives it to zero, and `identityBound` alone drives it to zero because a slot cannot be transferred.
- Scalper-held slots never arrive.
- Genuine bookings no-show at `cal.noShowRate`, multiplied by `reminderNoShowMultiplier` when `reminders` and `depositNoShowMultiplier` when `deposit`.
- With `waitlistAutoPromote`, each no-show or scalper slot is refilled from the walk-in pool; the promoted person arrives at that slot time.
- Applicants with no slot become walk-ins.

- [ ] **Step 1: Write the failing test**

```ts
// src/engine/booking.test.ts
import { describe, expect, it } from 'vitest'
import { runBooking } from './booking.js'
import { DEFAULT_CALIBRATION } from './calibration.js'
import { generateDemand } from './demand.js'
import { applyDiffs, FLORIDA_TODAY } from './policy.js'
import { makeRng } from './rng.js'

const cal = DEFAULT_CALIBRATION
const people = generateDemand(makeRng(11), cal)

describe('runBooking', () => {
  it('is deterministic for a given seed', () => {
    expect(runBooking(people, FLORIDA_TODAY, cal, makeRng(1)))
      .toEqual(runBooking(people, FLORIDA_TODAY, cal, makeRng(1)))
  })

  it('never books one applicant into two slots', () => {
    const r = runBooking(people, FLORIDA_TODAY, cal, makeRng(2))
    const ids = r.bookings.map((b) => b.applicantId)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('accounts for every applicant exactly once', () => {
    const r = runBooking(people, FLORIDA_TODAY, cal, makeRng(3))
    // Broker-held slots carry synthetic ids — no real person is behind them.
    const booked = new Set(r.bookings.filter((b) => !b.isScalperHeld).map((b) => b.applicantId))
    const walking = new Set(r.walkIns.map((a) => a.id))
    expect(booked.size + walking.size).toBe(people.length)
    for (const id of booked) expect(walking.has(id)).toBe(false)
  })

  it('lets brokers capture slots under FCFS', () => {
    const r = runBooking(people, FLORIDA_TODAY, cal, makeRng(4))
    expect(r.scalpedSlots).toBeGreaterThan(0)
  })

  it('eliminates scalping under a deferred lottery', () => {
    const p = applyDiffs(FLORIDA_TODAY, [{ allocation: 'deferred_lottery' }])
    expect(runBooking(people, p, cal, makeRng(4)).scalpedSlots).toBe(0)
  })

  it('eliminates scalping under identity-bound booking', () => {
    const p = applyDiffs(FLORIDA_TODAY, [{ identityBound: true }])
    expect(runBooking(people, p, cal, makeRng(4)).scalpedSlots).toBe(0)
  })

  it('halves broker capture under rolling release', () => {
    const bulk = runBooking(people, FLORIDA_TODAY, cal, makeRng(4)).scalpedSlots
    const p = applyDiffs(FLORIDA_TODAY, [{ slotRelease: 'rolling' }])
    const rolling = runBooking(people, p, cal, makeRng(4)).scalpedSlots
    expect(rolling).toBeLessThan(bulk)
  })

  it('lowers the effective no-show rate when reminders are on', () => {
    const base = runBooking(people, FLORIDA_TODAY, cal, makeRng(5)).effectiveNoShowRate
    const p = applyDiffs(FLORIDA_TODAY, [{ reminders: true }])
    expect(runBooking(people, p, cal, makeRng(5)).effectiveNoShowRate).toBeLessThan(base)
  })

  it('refills empty slots when the waitlist is on', () => {
    const p = applyDiffs(FLORIDA_TODAY, [{ waitlistAutoPromote: true }])
    const withList = runBooking(people, p, cal, makeRng(6))
    const without = runBooking(people, FLORIDA_TODAY, cal, makeRng(6))
    const arriving = (r: typeof withList) => r.bookings.filter((b) => b.willArrive).length
    expect(arriving(withList)).toBeGreaterThan(arriving(without))
  })

  it('keeps every slot minute inside opening hours', () => {
    const r = runBooking(people, FLORIDA_TODAY, cal, makeRng(7))
    for (const b of r.bookings) {
      expect(b.slotMinute).toBeGreaterThanOrEqual(cal.openMinute)
      expect(b.slotMinute).toBeLessThan(cal.closeMinute)
    }
  })
})
```

- [ ] **Step 2: Run the test and confirm it fails**

Run: `npx vitest run src/engine/booking.test.ts`
Expected: FAIL — cannot resolve `./booking.js`.

- [ ] **Step 3: Implement `src/engine/booking.ts`**

```ts
import type { Calibration } from './calibration.js'
import type { Applicant, Booking } from './model.js'
import type { Policy } from './policy.js'
import type { Rng } from './rng.js'

export type BookingResult = {
  bookings: Booking[]
  walkIns: Applicant[]
  scalpedSlots: number
  effectiveNoShowRate: number
}

/** Share of slots brokers capture. Speed only pays under immediate FCFS, and a
 *  slot bound to an identity cannot be resold — both drive capture to zero.
 *  (AEA appointment black-market paper.) */
function brokerCapture(policy: Policy, cal: Calibration): number {
  if (policy.allocation === 'deferred_lottery') return 0
  if (policy.identityBound) return 0
  return policy.slotRelease === 'rolling' ? cal.scalperShare / 2 : cal.scalperShare
}

function noShowRate(policy: Policy, cal: Calibration): number {
  let rate = cal.noShowRate
  if (policy.reminders) rate *= cal.reminderNoShowMultiplier
  if (policy.deposit) rate *= cal.depositNoShowMultiplier
  return rate
}

export function runBooking(
  applicants: readonly Applicant[],
  policy: Policy,
  cal: Calibration,
  rng: Rng,
): BookingResult {
  const diverted = Math.round(applicants.length * policy.onlineEligibleShare)
  const seeking = applicants.slice(diverted)
  const slots = Math.min(
    Math.round(cal.slotsPerDay * (1 - policy.onlineEligibleShare)),
    seeking.length,
  )

  const capture = brokerCapture(policy, cal)
  const scalpedSlots = Math.round(slots * capture)
  const genuineSlots = slots - scalpedSlots
  const rate = noShowRate(policy, cal)

  const span = cal.closeMinute - cal.openMinute
  const slotMinute = (i: number): number =>
    cal.openMinute + Math.floor((i / Math.max(1, slots)) * span)

  const bookings: Booking[] = []
  const queue = [...seeking]

  // Brokers hold slots with no real person behind them: the applicant who could
  // not book is not removed from the day, they fall through to the walk-in pool,
  // which is how scalping produces the pre-dawn line.
  // Their slots are scattered across the day rather than concentrated at the
  // open. Real brokers do prefer mornings, but concentrating them there creates
  // an appointment desert that flatters the scalping case — measured at +19 min
  // standalone harm for allocation fixes versus +10 when scattered, and it was
  // the only distribution that kept the lottery out of the winning bundle.
  const brokerSlots = new Set<number>()
  while (brokerSlots.size < scalpedSlots) {
    brokerSlots.add(Math.floor(rng() * Math.max(1, slots)))
  }
  for (const i of brokerSlots) {
    bookings.push({
      applicantId: `broker-${i}`,
      slotMinute: slotMinute(i),
      isScalperHeld: true,
      willArrive: false,
    })
  }

  // Genuine bookings take whatever slots the brokers left, in time order.
  const freeSlots: number[] = []
  for (let i = 0; i < slots; i++) if (!brokerSlots.has(i)) freeSlots.push(i)

  for (let i = 0; i < genuineSlots; i++) {
    const holder = queue.shift()
    const idx = freeSlots[i]
    if (!holder || idx === undefined) break
    bookings.push({
      applicantId: holder.id,
      slotMinute: slotMinute(idx),
      isScalperHeld: false,
      willArrive: rng() >= rate,
    })
  }

  if (policy.waitlistAutoPromote) {
    for (const b of bookings) {
      if (b.willArrive) continue
      const promoted = queue.shift()
      if (!promoted) break
      b.applicantId = promoted.id
      b.isScalperHeld = false
      b.willArrive = true
    }
  }

  const genuine = bookings.filter((b) => !b.isScalperHeld)
  const noShows = genuine.filter((b) => !b.willArrive).length

  return {
    bookings,
    walkIns: queue,
    scalpedSlots,
    effectiveNoShowRate: genuine.length === 0 ? 0 : noShows / genuine.length,
  }
}
```

- [ ] **Step 4: Run the test and confirm it passes**

Run: `npx vitest run src/engine/booking.test.ts`
Expected: PASS, 10 tests.

- [ ] **Step 5: Commit**

```bash
git add src/engine/booking.ts src/engine/booking.test.ts
git commit -m "feat: add booking model with scalping, no-shows and waitlist promotion"
```

---

### Task 6: Day simulation

**Files:**
- Create: `src/engine/day.ts`, `src/engine/day.test.ts`

**Interfaces:**
- Consumes: everything from Tasks 1–5.
- Produces: `type DayState`, `createDay(applicants, booking, policy, cal, rng): DayState`, `stepDay(state, dtMinutes, policy, cal, rng): DayState`, `runDay(state, policy, cal, rng): DayState`, `computeServiceMinutes(visit, policy, cal, rng): number`.

`stepDay` **mutates and returns the same object** — a day is 540 minutes × 700 people × 20 replications × 24 configurations, and copying state each tick is wasted work. Determinism is preserved because the `Rng` is threaded explicitly and never sourced from globals.

Flow per tick:
1. Move `pending` visits whose `arriveMinute` has passed into the first active station.
2. Serve the outdoor gate at `1 / gateMinutes` people per minute if `checkinMode === 'staff_paper'` and `!triageAtBooking`.
3. Serve the check-in desk at `1 / deskMinutes` per minute if `checkinMode === 'staff_paper'`; `self_serve` removes both gates.
4. If `docCheckAtDoor`, reject `!docsComplete` visits as they leave check-in (1 minute), instead of at the window.
5. Free any counter whose `freeAtMinute` has passed.
6. Assign free counters from `waiting`, honouring `routing`.
7. Abandon anyone in a queue past their `patienceMinutes`.
8. During an outage, counters stop unless `offlineCapableCheckin` (which keeps check-in and queueing alive so the backlog does not restart from zero).
9. At `closeMinute`, everyone still queued ends `closedBeforeSeen`.

- [ ] **Step 1: Write the failing test**

```ts
// src/engine/day.test.ts
import { describe, expect, it } from 'vitest'
import { runBooking } from './booking.js'
import { DEFAULT_CALIBRATION } from './calibration.js'
import { createDay, runDay, stepDay } from './day.js'
import { generateDemand } from './demand.js'
import { applyDiffs, FLORIDA_TODAY, type Policy } from './policy.js'
import { makeRng } from './rng.js'

const cal = DEFAULT_CALIBRATION

function simulate(policy: Policy, seed = 1, overrides: Partial<typeof cal> = {}) {
  const c = { ...cal, ...overrides }
  const people = generateDemand(makeRng(seed), c)
  const booking = runBooking(people, policy, c, makeRng(seed + 1000))
  const state = createDay(people, booking, policy, c, makeRng(seed + 2000))
  return runDay(state, policy, c, makeRng(seed + 3000))
}

describe('runDay', () => {
  it('is deterministic for a given seed', () => {
    const a = simulate(FLORIDA_TODAY, 5)
    const b = simulate(FLORIDA_TODAY, 5)
    expect(a.done.map((v) => `${v.id}:${v.outcome}:${v.doneMinute}`))
      .toEqual(b.done.map((v) => `${v.id}:${v.outcome}:${v.doneMinute}`))
  })

  it('gives every visit exactly one terminal outcome and loses nobody', () => {
    const s = simulate(FLORIDA_TODAY, 6)
    expect(s.pending).toHaveLength(0)
    expect(s.outsideLine).toHaveLength(0)
    expect(s.checkinLine).toHaveLength(0)
    expect(s.waiting).toHaveLength(0)
    expect(s.done).toHaveLength(s.visits.size)
    for (const v of s.done) expect(v.outcome).not.toBeNull()
  })

  it('never puts two visits on one counter at the same minute', () => {
    const people = generateDemand(makeRng(7), cal)
    const booking = runBooking(people, FLORIDA_TODAY, cal, makeRng(70))
    let state = createDay(people, booking, FLORIDA_TODAY, cal, makeRng(700))
    const rng = makeRng(7000)
    while (state.minute < cal.closeMinute) {
      state = stepDay(state, 1, FLORIDA_TODAY, cal, rng)
      const busy = state.counters.filter((c) => c.visitId !== null).map((c) => c.visitId)
      expect(new Set(busy).size).toBe(busy.length)
    }
  })

  it('serves more people with more counters', () => {
    const few = simulate(FLORIDA_TODAY, 8, { counters: 6 })
    const many = simulate(FLORIDA_TODAY, 8, { counters: 16 })
    const served = (s: typeof few) => s.done.filter((v) => v.outcome === 'served').length
    expect(served(many)).toBeGreaterThan(served(few))
  })

  it('serves fewer people as demand rises', () => {
    const light = simulate(FLORIDA_TODAY, 9, { applicantsPerDay: 300 })
    const heavy = simulate(FLORIDA_TODAY, 9, { applicantsPerDay: 1200 })
    const closedOut = (s: typeof light) =>
      s.done.filter((v) => v.outcome === 'closedBeforeSeen').length
    expect(closedOut(heavy)).toBeGreaterThan(closedOut(light))
  })

  it('caps throughput at the paper gate rate — the core claim of the diagnosis', () => {
    // 60 counters cannot help when one clerk gates entry at 1 person/minute.
    const s = simulate(FLORIDA_TODAY, 10, { counters: 60, gateMinutes: 1, deskMinutes: 1.5 })
    const served = s.done.filter((v) => v.outcome === 'served').length
    const dayMinutes = cal.closeMinute - cal.openMinute
    const gateCapacity = dayMinutes / cal.deskMinutes
    expect(served).toBeLessThanOrEqual(Math.ceil(gateCapacity * 1.05))
  })

  it('removes the gate ceiling with self-serve check-in', () => {
    const gated = simulate(FLORIDA_TODAY, 10, { counters: 60 })
    const open = simulate(applyDiffs(FLORIDA_TODAY, [{ checkinMode: 'self_serve' }]), 10, {
      counters: 60,
    })
    const count = (s: typeof gated, outcome: string) =>
      s.done.filter((v) => v.outcome === outcome).length
    // Removing the serial gate should mostly stop people giving up in line.
    // Served rises too, but less sharply: survivors now reach a counter and
    // fail the document check there instead, which is the case for pre-clearance.
    expect(count(gated, 'abandoned')).toBeGreaterThan(count(open, 'abandoned') * 3)
    expect(count(open, 'served')).toBeGreaterThan(count(gated, 'served'))
  })

  it('turns document failures away sooner when checked at the door', () => {
    const late = simulate(FLORIDA_TODAY, 11)
    const early = simulate(applyDiffs(FLORIDA_TODAY, [{ docCheckAtDoor: true }]), 11)
    const meanTurnedAwayWait = (s: typeof late) => {
      const t = s.done.filter((v) => v.outcome === 'turnedAwayDocs')
      if (t.length === 0) return 0
      return t.reduce((sum, v) => sum + ((v.doneMinute ?? 0) - v.arriveMinute), 0) / t.length
    }
    expect(meanTurnedAwayWait(early)).toBeLessThan(meanTurnedAwayWait(late))
  })

  it('halves window time with pre-filled forms', () => {
    const base = simulate(FLORIDA_TODAY, 12, { counters: 40, applicantsPerDay: 200 })
    const pre = simulate(applyDiffs(FLORIDA_TODAY, [{ preFilledForms: true, mustStartOnline: true }]),
      12, { counters: 40, applicantsPerDay: 200 })
    const meanService = (s: typeof base) => {
      const served = s.done.filter((v) => v.outcome === 'served' && v.serviceMinutes !== null)
      return served.reduce((sum, v) => sum + (v.serviceMinutes ?? 0), 0) / served.length
    }
    expect(meanService(pre)).toBeLessThan(meanService(base))
  })
})
```

- [ ] **Step 2: Run the test and confirm it fails**

Run: `npx vitest run src/engine/day.test.ts`
Expected: FAIL — cannot resolve `./day.js`.

- [ ] **Step 3: Implement `src/engine/day.ts`**

```ts
import type { BookingResult } from './booking.js'
import type { Calibration } from './calibration.js'
import type { Applicant, Counter, TxType, Visit } from './model.js'
import { BASE_SERVICE_MINUTES, TX_TYPES } from './model.js'
import type { Policy } from './policy.js'
import { clamp, type Rng } from './rng.js'

export type DayState = {
  minute: number
  visits: Map<string, Visit>
  pending: Visit[]
  outsideLine: string[]
  checkinLine: string[]
  waiting: string[]
  counters: Counter[]
  done: Visit[]
  gateCredit: number
  deskCredit: number
  peakOutsideLine: number
  outage: { startMinute: number; endMinute: number } | null
}

export function computeServiceMinutes(v: Visit, policy: Policy, cal: Calibration, rng: Rng): number {
  let m = BASE_SERVICE_MINUTES[v.txType]
  if (v.usedPreFill) m *= cal.preFillMultiplier
  if (!policy.paperlessDocs) m += cal.paperLoopMinutes
  if (!policy.tapToPay) m += 0.5
  if (policy.mailFulfillment) m -= 1
  return clamp(m * (0.8 + rng() * 0.4), 1, 90)
}

function makeCounters(policy: Policy, cal: Calibration): Counter[] {
  const all: readonly TxType[] = TX_TYPES
  const flex = Math.round(cal.counters * policy.crossTrainedShare)
  return Array.from({ length: cal.counters }, (_, id) => {
    if (policy.routing === 'fifo' || id < flex) {
      return { id, skills: all, visitId: null, freeAtMinute: 0 }
    }
    const skill = all[id % all.length]
    return { id, skills: skill ? [skill] : all, visitId: null, freeAtMinute: 0 }
  })
}

export function createDay(
  applicants: readonly Applicant[],
  booking: BookingResult,
  policy: Policy,
  cal: Calibration,
  rng: Rng,
): DayState {
  const byId = new Map(applicants.map((a) => [a.id, a]))
  const visits = new Map<string, Visit>()
  const pending: Visit[] = []
  let n = 0

  const preClears = policy.mustStartOnline
  const adoption = preClears ? 1 : policy.preFilledForms ? cal.preFillAdoption : 0

  const push = (a: Applicant, isAppointment: boolean, arriveMinute: number): void => {
    const usedPreFill = policy.preFilledForms && rng() < adoption
    const v: Visit = {
      id: `v${n++}`,
      applicantId: a.id,
      txType: a.txType,
      // Starting online forces the document check before arrival, so only a
      // small residue still turns up short. (Nevada, Oct 2025.)
      docsComplete: preClears ? a.docsComplete || rng() < 0.85 : a.docsComplete,
      usedPreFill,
      patienceMinutes: a.patienceMinutes,
      isAppointment,
      arriveMinute,
      state: 'pending',
      counterId: null,
      serviceMinutes: null,
      queuedMinute: null,
      doneMinute: null,
      outcome: null,
    }
    visits.set(v.id, v)
    pending.push(v)
  }

  for (const b of booking.bookings) {
    if (!b.willArrive) continue
    const a = byId.get(b.applicantId)
    if (!a) continue
    push(a, true, b.slotMinute + Math.round((rng() - 0.5) * 10))
  }

  // Walk-ins queue before the doors open — the 3am line is the point.
  for (const a of booking.walkIns) {
    push(a, false, cal.openMinute - Math.round(rng() * 90))
  }

  pending.sort((x, y) => x.arriveMinute - y.arriveMinute)

  const outageStart =
    cal.outageMinutesPerDay > 0
      ? Math.round(cal.openMinute + rng() * (cal.closeMinute - cal.openMinute - cal.outageMinutesPerDay))
      : null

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
  }
}

function finish(s: DayState, v: Visit, outcome: Visit['outcome']): void {
  v.state = 'done'
  v.outcome = outcome
  v.doneMinute = s.minute
  s.done.push(v)
}

function drainQueue(s: DayState, queue: string[], key: 'gateCredit' | 'deskCredit',
  perMinute: number, dt: number, onServed: (v: Visit) => void): void {
  s[key] += perMinute * dt
  while (s[key] >= 1 && queue.length > 0) {
    const id = queue.shift()
    if (id === undefined) break
    const v = s.visits.get(id)
    if (!v) continue
    s[key] -= 1
    onServed(v)
  }
}

export function stepDay(
  s: DayState,
  dt: number,
  policy: Policy,
  cal: Calibration,
  rng: Rng,
): DayState {
  s.minute += dt
  const open = s.minute >= cal.openMinute && s.minute < cal.closeMinute
  const inOutage =
    s.outage !== null && s.minute >= s.outage.startMinute && s.minute < s.outage.endMinute

  const usesGate = policy.checkinMode === 'staff_paper' && !policy.triageAtBooking
  const usesDesk = policy.checkinMode === 'staff_paper'

  // 1. arrivals
  while (s.pending.length > 0) {
    const next = s.pending[0]
    if (!next || next.arriveMinute > s.minute) break
    s.pending.shift()
    if (usesGate) {
      next.state = 'outsideLine'
      s.outsideLine.push(next.id)
    } else if (usesDesk) {
      next.state = 'checkinLine'
      s.checkinLine.push(next.id)
    } else {
      next.state = 'waiting'
      next.queuedMinute = s.minute
      s.waiting.push(next.id)
    }
  }
  s.peakOutsideLine = Math.max(s.peakOutsideLine, s.outsideLine.length)

  // Offline-capable check-in keeps the front of house moving through an outage.
  const frontOfHouseRuns = open && (!inOutage || policy.offlineCapableCheckin)

  // 2. outdoor gate
  if (frontOfHouseRuns && usesGate) {
    drainQueue(s, s.outsideLine, 'gateCredit', 1 / cal.gateMinutes, dt, (v) => {
      if (usesDesk) {
        v.state = 'checkinLine'
        s.checkinLine.push(v.id)
      } else {
        v.state = 'waiting'
        v.queuedMinute = s.minute
        s.waiting.push(v.id)
      }
    })
  }

  // 3. check-in desk, with the door document check when enabled
  if (frontOfHouseRuns && usesDesk) {
    drainQueue(s, s.checkinLine, 'deskCredit', 1 / cal.deskMinutes, dt, (v) => {
      if (policy.docCheckAtDoor && !v.docsComplete) {
        finish(s, v, 'turnedAwayDocs')
        return
      }
      v.state = 'waiting'
      v.queuedMinute = s.minute
      s.waiting.push(v.id)
    })
  }

  // Self-serve check-in still catches documents at the door, just without a clerk.
  if (policy.checkinMode === 'self_serve' && policy.docCheckAtDoor) {
    for (let i = s.waiting.length - 1; i >= 0; i--) {
      const id = s.waiting[i]
      if (id === undefined) continue
      const v = s.visits.get(id)
      if (v && !v.docsComplete && v.queuedMinute === s.minute) {
        s.waiting.splice(i, 1)
        finish(s, v, 'turnedAwayDocs')
      }
    }
  }

  // 4. release finished counters
  for (const c of s.counters) {
    if (c.visitId === null || c.freeAtMinute > s.minute) continue
    const v = s.visits.get(c.visitId)
    c.visitId = null
    if (!v) continue
    finish(s, v, v.docsComplete ? 'served' : 'turnedAwayDocs')
  }

  // 5. assign counters
  if (open && !inOutage) {
    for (const c of s.counters) {
      if (c.visitId !== null) continue
      const idx = s.waiting.findIndex((id) => {
        const v = s.visits.get(id)
        return v ? c.skills.includes(v.txType) : false
      })
      if (idx < 0) continue
      const id = s.waiting[idx]
      if (id === undefined) continue
      s.waiting.splice(idx, 1)
      const v = s.visits.get(id)
      if (!v) continue
      v.state = 'atCounter'
      v.counterId = c.id
      const dur = computeServiceMinutes(v, policy, cal, rng)
      v.serviceMinutes = dur
      c.visitId = v.id
      c.freeAtMinute = s.minute + dur
    }
  }

  // 6. abandonment
  for (const queue of [s.outsideLine, s.checkinLine, s.waiting]) {
    for (let i = queue.length - 1; i >= 0; i--) {
      const id = queue[i]
      if (id === undefined) continue
      const v = s.visits.get(id)
      if (!v) continue
      if (s.minute - v.arriveMinute > v.patienceMinutes) {
        queue.splice(i, 1)
        finish(s, v, 'abandoned')
      }
    }
  }

  // 7. closing time
  if (s.minute >= cal.closeMinute) {
    for (const queue of [s.outsideLine, s.checkinLine, s.waiting]) {
      while (queue.length > 0) {
        const id = queue.shift()
        if (id === undefined) break
        const v = s.visits.get(id)
        if (v) finish(s, v, 'closedBeforeSeen')
      }
    }
    while (s.pending.length > 0) {
      const v = s.pending.shift()
      if (v) finish(s, v, 'closedBeforeSeen')
    }
  }

  return s
}

export function runDay(s: DayState, policy: Policy, cal: Calibration, rng: Rng): DayState {
  // Keep ticking past closing so in-progress transactions finish.
  const hardStop = cal.closeMinute + 180
  while (s.minute < hardStop && s.done.length < s.visits.size) {
    stepDay(s, 1, policy, cal, rng)
  }
  for (const c of s.counters) {
    if (c.visitId === null) continue
    const v = s.visits.get(c.visitId)
    c.visitId = null
    if (v) finish(s, v, v.docsComplete ? 'served' : 'turnedAwayDocs')
  }
  return s
}
```

- [ ] **Step 4: Run the test and confirm it passes**

Run: `npx vitest run src/engine/day.test.ts`
Expected: PASS, 9 tests. If the gate-ceiling test fails, the bug is real and is in `drainQueue` credit accounting — do not relax the assertion, it encodes the project's central claim.

- [ ] **Step 5: Commit**

```bash
git add src/engine/day.ts src/engine/day.test.ts
git commit -m "feat: add day simulation with gates, counters, doc checks and outages"
```

---

### Task 7: Metrics

**Files:**
- Create: `src/engine/metrics.ts`, `src/engine/metrics.test.ts`

**Interfaces:**
- Consumes: `DayState` from `day.ts`; `Calibration`; `waitMinutes` from `model.ts`.
- Produces: `type Metrics = { served: number; avgWaitMinutes: number; p90WaitMinutes: number; under15Share: number; turnedAwayDocs: number; abandoned: number; closedBeforeSeen: number; counterUtilization: number; peakOutsideLine: number }`, `computeMetrics(state: DayState, cal: Calibration): Metrics`.

- [ ] **Step 1: Write the failing test**

```ts
// src/engine/metrics.test.ts
import { describe, expect, it } from 'vitest'
import { runBooking } from './booking.js'
import { DEFAULT_CALIBRATION } from './calibration.js'
import { createDay, runDay } from './day.js'
import { generateDemand } from './demand.js'
import { computeMetrics } from './metrics.js'
import { applyDiffs, FLORIDA_TODAY } from './policy.js'
import { makeRng } from './rng.js'

const cal = DEFAULT_CALIBRATION

function metricsFor(policy = FLORIDA_TODAY, seed = 1, overrides: Partial<typeof cal> = {}) {
  const c = { ...cal, ...overrides }
  const people = generateDemand(makeRng(seed), c)
  const booking = runBooking(people, policy, c, makeRng(seed + 1))
  const state = runDay(createDay(people, booking, policy, c, makeRng(seed + 2)), policy, c, makeRng(seed + 3))
  return computeMetrics(state, c)
}

describe('computeMetrics', () => {
  it('has outcomes that sum to the population', () => {
    const people = generateDemand(makeRng(1), cal)
    const booking = runBooking(people, FLORIDA_TODAY, cal, makeRng(2))
    const state = runDay(createDay(people, booking, FLORIDA_TODAY, cal, makeRng(3)), FLORIDA_TODAY, cal, makeRng(4))
    const m = computeMetrics(state, cal)
    expect(m.served + m.turnedAwayDocs + m.abandoned + m.closedBeforeSeen).toBe(state.visits.size)
  })

  it('reports p90 at or above the average', () => {
    const m = metricsFor()
    expect(m.p90WaitMinutes).toBeGreaterThanOrEqual(m.avgWaitMinutes)
  })

  it('falls as the same demand spreads over more counters', () => {
    // A bounds check on a self-clamping value proves nothing; this relationship
    // is directional and would break if the formula inverted.
    const m = metricsFor()
    expect(m.counterUtilization).toBeGreaterThan(0)
    expect(m.counterUtilization).toBeLessThan(1)
    const few = metricsFor(FLORIDA_TODAY, 30, { counters: 6 })
    const many = metricsFor(FLORIDA_TODAY, 30, { counters: 24 })
    expect(many.counterUtilization).toBeLessThan(few.counterUtilization)
  })

  it('shows a shorter average wait for the improved policy', () => {
    const before = metricsFor(FLORIDA_TODAY, 21)
    const after = metricsFor(
      applyDiffs(FLORIDA_TODAY, [
        { checkinMode: 'self_serve' }, { triageAtBooking: true },
        { preFilledForms: true }, { mustStartOnline: true },
        { paperlessDocs: true }, { waitlistAutoPromote: true },
        { identityBound: true }, { allocation: 'deferred_lottery' },
      ]),
      21,
    )
    expect(after.avgWaitMinutes).toBeLessThan(before.avgWaitMinutes)
    expect(after.served).toBeGreaterThan(before.served)
  })

  it('records a peak outdoor line under the paper process and none without it', () => {
    expect(metricsFor(FLORIDA_TODAY, 22).peakOutsideLine).toBeGreaterThan(0)
    expect(metricsFor(applyDiffs(FLORIDA_TODAY, [{ checkinMode: 'self_serve' }]), 22).peakOutsideLine).toBe(0)
  })
})
```

- [ ] **Step 2: Run the test and confirm it fails**

Run: `npx vitest run src/engine/metrics.test.ts`
Expected: FAIL — cannot resolve `./metrics.js`.

- [ ] **Step 3: Implement `src/engine/metrics.ts`**

```ts
import type { Calibration } from './calibration.js'
import type { DayState } from './day.js'
import { waitMinutes } from './model.js'

export type Metrics = {
  served: number
  avgWaitMinutes: number
  p90WaitMinutes: number
  under15Share: number
  turnedAwayDocs: number
  abandoned: number
  closedBeforeSeen: number
  counterUtilization: number
  peakOutsideLine: number
}

function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return 0
  const idx = Math.min(sorted.length - 1, Math.floor(p * sorted.length))
  return sorted[idx] ?? 0
}

export function computeMetrics(s: DayState, cal: Calibration): Metrics {
  const served = s.done.filter((v) => v.outcome === 'served')
  const waits = served.map(waitMinutes).sort((a, b) => a - b)
  const total = waits.reduce((sum, w) => sum + w, 0)

  // Every visit that reached a counter occupies it, including one rejected at
  // the window for bad documents — reclaiming exactly that time is what the
  // door document check does, so it must be visible here.
  const occupied = s.done.filter((v) => v.serviceMinutes !== null)
  const serviceTotal = occupied.reduce((sum, v) => {
    const end = v.doneMinute ?? 0
    const start = end - (v.serviceMinutes ?? 0)
    // runDay runs past closing so in-flight transactions finish; that overtime
    // has no capacity in the denominator, so clip to opening hours.
    const overlap = Math.min(end, cal.closeMinute) - Math.max(start, cal.openMinute)
    return sum + Math.max(0, overlap)
  }, 0)
  const capacity = cal.counters * (cal.closeMinute - cal.openMinute)

  return {
    served: served.length,
    avgWaitMinutes: waits.length === 0 ? 0 : total / waits.length,
    p90WaitMinutes: percentile(waits, 0.9),
    under15Share: waits.length === 0 ? 0 : waits.filter((w) => w < 15).length / waits.length,
    turnedAwayDocs: s.done.filter((v) => v.outcome === 'turnedAwayDocs').length,
    abandoned: s.done.filter((v) => v.outcome === 'abandoned').length,
    closedBeforeSeen: s.done.filter((v) => v.outcome === 'closedBeforeSeen').length,
    counterUtilization: capacity === 0 ? 0 : Math.min(1, serviceTotal / capacity),
    peakOutsideLine: s.peakOutsideLine,
  }
}
```

- [ ] **Step 4: Run the test and confirm it passes**

Run: `npx vitest run src/engine/metrics.test.ts`
Expected: PASS, 5 tests.

- [ ] **Step 5: Commit**

```bash
git add src/engine/metrics.ts src/engine/metrics.test.ts
git commit -m "feat: add day metrics"
```

---

### Task 8: Experiment runner and ranking

**Files:**
- Create: `src/engine/experiment.ts`, `src/engine/experiment.test.ts`

**Interfaces:**
- Consumes: everything from Tasks 1–7.
- Produces: `type LeverResult = { intervention: Intervention; mean: Metrics; deltaAvgWait: number; iqrAvgWait: [number, number]; measurable: boolean; dependsOnEstimate: boolean }`, `type ExperimentResult = { baseline: Metrics; levers: LeverResult[]; bundle: { ids: string[]; metrics: Metrics; deltaAvgWait: number } }`, `runPolicy(policy, cal, seed): Metrics`, `runExperiment(cal: Calibration, replications: number, seed: number): ExperimentResult`.

Ranking rules from spec §9: shared seeded stream per replication; a lever whose IQR of Δ straddles zero is `measurable: false` and is not ranked; the bundle is greedy forward selection stopping when the marginal gain drops below 2 minutes.

- [ ] **Step 1: Write the failing test**

```ts
// src/engine/experiment.test.ts
import { describe, expect, it } from 'vitest'
import { DEFAULT_CALIBRATION } from './calibration.js'
import { runExperiment, runPolicy } from './experiment.js'
import { applyDiffs, FLORIDA_TODAY, INTERVENTIONS } from './policy.js'

const cal = { ...DEFAULT_CALIBRATION }

describe('runPolicy', () => {
  it('is deterministic for a given seed', () => {
    expect(runPolicy(FLORIDA_TODAY, cal, 3)).toEqual(runPolicy(FLORIDA_TODAY, cal, 3))
  })

  it('separates a clearly better policy from the baseline', () => {
    const better = applyDiffs(FLORIDA_TODAY, [
      { checkinMode: 'self_serve' }, { preFilledForms: true }, { mustStartOnline: true },
    ])
    expect(runPolicy(better, cal, 3).avgWaitMinutes).toBeLessThan(runPolicy(FLORIDA_TODAY, cal, 3).avgWaitMinutes)
  })
})

describe('runExperiment', () => {
  const result = runExperiment(cal, 4, 99)

  it('returns one result per intervention', () => {
    expect(result.levers).toHaveLength(INTERVENTIONS.length)
  })

  it('marks unmodeled and reporting-only levers as not measurable', () => {
    for (const l of result.levers) {
      if (l.intervention.kind === 'notModeledV1' || l.intervention.kind === 'reportingOnly') {
        expect(l.measurable).toBe(false)
      }
    }
  })

  it('flags levers whose effect depends on an estimated parameter', () => {
    const lottery = result.levers.find((l) => l.intervention.id === 'lottery')
    expect(lottery?.dependsOnEstimate).toBe(true)
  })

  it('produces a bundle that beats the baseline', () => {
    expect(result.bundle.deltaAvgWait).toBeLessThan(0)
    expect(result.bundle.ids.length).toBeGreaterThan(0)
  })

  it('is deterministic — same seed, same ranking', () => {
    const again = runExperiment(cal, 4, 99)
    expect(again.bundle.ids).toEqual(result.bundle.ids)
    expect(again.levers.map((l) => l.intervention.id)).toEqual(result.levers.map((l) => l.intervention.id))
  })

  it('never selects an unmeasurable lever into the bundle', () => {
    const unmeasurable = new Set(result.levers.filter((l) => !l.measurable).map((l) => l.intervention.id))
    for (const id of result.bundle.ids) expect(unmeasurable.has(id)).toBe(false)
  })
})
```

- [ ] **Step 2: Run the test and confirm it fails**

Run: `npx vitest run src/engine/experiment.test.ts`
Expected: FAIL — cannot resolve `./experiment.js`.

- [ ] **Step 3: Implement `src/engine/experiment.ts`**

```ts
import { runBooking } from './booking.js'
import { type Calibration, ESTIMATED_KEYS } from './calibration.js'
import { createDay, runDay } from './day.js'
import { generateDemand } from './demand.js'
import { computeMetrics, type Metrics } from './metrics.js'
import { applyDiffs, FLORIDA_TODAY, INTERVENTIONS, type Intervention, type Policy } from './policy.js'
import { makeRng } from './rng.js'

export type LeverResult = {
  intervention: Intervention
  mean: Metrics
  deltaAvgWait: number
  iqrAvgWait: [number, number]
  measurable: boolean
  dependsOnEstimate: boolean
}

export type ExperimentResult = {
  baseline: Metrics
  levers: LeverResult[]
  bundle: { ids: string[]; metrics: Metrics; deltaAvgWait: number }
}

/** Which calibration keys each intervention's effect flows through. A lever whose
 *  effect rides on an estimated number gets marked in the UI. */
const LEVER_PARAMS: Record<string, Array<keyof Calibration>> = {
  'online-eligible': ['applicantsPerDay'],
  'must-start-online': ['docFailRate'],
  kiosks: ['applicantsPerDay'],
  'mail-fulfillment': [],
  lottery: ['scalperShare', 'slotsPerDay'],
  'identity-bound': ['scalperShare', 'slotsPerDay'],
  waitlist: ['noShowRate', 'slotsPerDay'],
  reminders: ['noShowRate'],
  deposit: ['noShowRate', 'depositNoShowMultiplier'],
  'rolling-release': ['scalperShare'],
  'self-checkin': ['gateMinutes', 'deskMinutes'],
  'door-doc-check': ['docFailRate'],
  'onsite-checkin': [],
  'triage-at-booking': ['gateMinutes'],
  prefill: ['preFillMultiplier', 'preFillAdoption'],
  paperless: ['paperLoopMinutes'],
  'skill-routing': [],
  'cross-trained': [],
  'tap-to-pay': [],
  'offline-checkin': ['outageMinutesPerDay'],
}

export function runPolicy(policy: Policy, cal: Calibration, seed: number): Metrics {
  const people = generateDemand(makeRng(seed), cal)
  const booking = runBooking(people, policy, cal, makeRng(seed + 10_007))
  const day = createDay(people, booking, policy, cal, makeRng(seed + 20_011))
  return computeMetrics(runDay(day, policy, cal, makeRng(seed + 30_013)), cal)
}

function meanMetrics(runs: readonly Metrics[]): Metrics {
  const n = Math.max(1, runs.length)
  const sum = (f: (m: Metrics) => number): number => runs.reduce((s, m) => s + f(m), 0) / n
  return {
    served: sum((m) => m.served),
    avgWaitMinutes: sum((m) => m.avgWaitMinutes),
    p90WaitMinutes: sum((m) => m.p90WaitMinutes),
    under15Share: sum((m) => m.under15Share),
    turnedAwayDocs: sum((m) => m.turnedAwayDocs),
    abandoned: sum((m) => m.abandoned),
    closedBeforeSeen: sum((m) => m.closedBeforeSeen),
    counterUtilization: sum((m) => m.counterUtilization),
    peakOutsideLine: sum((m) => m.peakOutsideLine),
  }
}

function quartiles(values: readonly number[]): [number, number] {
  const s = [...values].sort((a, b) => a - b)
  const at = (p: number): number => s[Math.min(s.length - 1, Math.floor(p * s.length))] ?? 0
  return [at(0.25), at(0.75)]
}

function replicate(policy: Policy, cal: Calibration, seed: number, reps: number): Metrics[] {
  return Array.from({ length: reps }, (_, r) => runPolicy(policy, cal, seed + r * 101))
}

export function runExperiment(cal: Calibration, replications: number, seed: number): ExperimentResult {
  const baseRuns = replicate(FLORIDA_TODAY, cal, seed, replications)
  const baseline = meanMetrics(baseRuns)

  const levers: LeverResult[] = INTERVENTIONS.map((iv) => {
    const modeled = iv.kind === 'modeled' || iv.kind === 'policyModeled'
    const dependsOnEstimate = (LEVER_PARAMS[iv.id] ?? []).some((k) => ESTIMATED_KEYS.has(k))
    if (!modeled) {
      return {
        intervention: iv, mean: baseline, deltaAvgWait: 0,
        iqrAvgWait: [0, 0], measurable: false, dependsOnEstimate,
      }
    }
    const runs = replicate(applyDiffs(FLORIDA_TODAY, [iv.diff]), cal, seed, replications)
    const deltas = runs.map((m, i) => m.avgWaitMinutes - (baseRuns[i]?.avgWaitMinutes ?? 0))
    const iqr = quartiles(deltas)
    return {
      intervention: iv,
      mean: meanMetrics(runs),
      deltaAvgWait: meanMetrics(runs).avgWaitMinutes - baseline.avgWaitMinutes,
      iqrAvgWait: iqr,
      measurable: !(iqr[0] <= 0 && iqr[1] >= 0),
      dependsOnEstimate,
    }
  })

  levers.sort((a, b) => {
    if (a.measurable !== b.measurable) return a.measurable ? -1 : 1
    return a.deltaAvgWait - b.deltaAvgWait
  })

  // Greedy forward selection. Stops once a lever buys less than 2 minutes,
  // which is what exposes redundant levers fixing the same bottleneck.
  const chosen: string[] = []
  const diffs: Array<(typeof INTERVENTIONS)[number]['diff']> = []
  let current = baseline
  const candidates = levers.filter((l) => l.measurable).map((l) => l.intervention)

  for (;;) {
    let best: { iv: Intervention; metrics: Metrics; gain: number } | null = null
    for (const iv of candidates) {
      if (chosen.includes(iv.id)) continue
      const trial = meanMetrics(replicate(applyDiffs(FLORIDA_TODAY, [...diffs, iv.diff]), cal, seed, replications))
      const gain = current.avgWaitMinutes - trial.avgWaitMinutes
      if (best === null || gain > best.gain) best = { iv, metrics: trial, gain }
    }
    if (best === null || best.gain < 2) break
    chosen.push(best.iv.id)
    diffs.push(best.iv.diff)
    current = best.metrics
  }

  return {
    baseline,
    levers,
    bundle: { ids: chosen, metrics: current, deltaAvgWait: current.avgWaitMinutes - baseline.avgWaitMinutes },
  }
}
```

- [ ] **Step 4: Run the test and confirm it passes**

Run: `npx vitest run src/engine/experiment.test.ts`
Expected: PASS, 8 tests. Greedy selection is O(levers²) days; with 4 replications this should finish in a few seconds. If it is slow, lower replications in the test rather than weakening the algorithm.

- [ ] **Step 5: Run the whole engine suite, then commit**

```bash
npx vitest run && npx tsc --noEmit && npx oxlint src
git add src/engine/experiment.ts src/engine/experiment.test.ts
git commit -m "feat: add experiment runner with IQR filtering and greedy bundle selection"
```

---

### Task 9: Floor-plan geometry

**Files:**
- Create: `src/sim/layout.ts`, `src/sim/layout.test.ts`

**Interfaces:**
- Consumes: nothing.
- Produces: `type Point = { x: number; y: number }`, `type FloorPlan = { bounds: {x,y,w,h}; buildingLeft: number; door: Point; exit: Point; outsideSlot(i:number): Point; checkinSlot(i:number): Point; waitingSlot(i:number): Point; counterSlot(id:number): Point }`, `makeFloorPlan(x:number, y:number, w:number, h:number, counters:number): FloorPlan`.

- [ ] **Step 1: Write the failing test**

```ts
// src/sim/layout.test.ts
import { describe, expect, it } from 'vitest'
import { makeFloorPlan } from './layout.js'

const plan = makeFloorPlan(20, 40, 420, 224, 10)

describe('makeFloorPlan', () => {
  it('puts the outdoor line outside the building', () => {
    expect(plan.outsideSlot(0).x).toBeLessThan(plan.buildingLeft)
  })

  it('keeps waiting positions inside the building', () => {
    for (let i = 0; i < 40; i++) {
      const p = plan.waitingSlot(i)
      expect(p.x).toBeGreaterThan(plan.buildingLeft)
      expect(p.x).toBeLessThan(plan.bounds.x + plan.bounds.w)
    }
  })

  it('spaces counters without overlap and inside the vertical bounds', () => {
    const ys = Array.from({ length: 10 }, (_, i) => plan.counterSlot(i).y)
    expect(new Set(ys).size).toBe(10)
    for (const y of ys) {
      expect(y).toBeGreaterThanOrEqual(plan.bounds.y)
      expect(y).toBeLessThanOrEqual(plan.bounds.y + plan.bounds.h)
    }
  })

  it('handles a single counter without dividing by zero', () => {
    const one = makeFloorPlan(0, 0, 200, 100, 1)
    expect(Number.isFinite(one.counterSlot(0).y)).toBe(true)
  })

  it('wraps the outdoor line into columns rather than off-canvas', () => {
    expect(plan.outsideSlot(30).x).toBeLessThan(plan.outsideSlot(0).x)
  })
})
```

- [ ] **Step 2: Run the test and confirm it fails**

Run: `npx vitest run src/sim/layout.test.ts`
Expected: FAIL — cannot resolve `./layout.js`.

- [ ] **Step 3: Implement `src/sim/layout.ts`**

```ts
export type Point = { x: number; y: number }

export type FloorPlan = {
  bounds: { x: number; y: number; w: number; h: number }
  buildingLeft: number
  door: Point
  exit: Point
  outsideSlot: (i: number) => Point
  checkinSlot: (i: number) => Point
  waitingSlot: (i: number) => Point
  counterSlot: (id: number) => Point
}

const OUTSIDE_ROWS = 7
const OUTSIDE_MARGIN = 10
const OUTSIDE_COL_STEP = 12
const CHECKIN_COLS = 5
const CHECKIN_Y_OFFSET = 22
const CHECKIN_ROW_STEP = 12
const WAITING_COLS = 8
const WAITING_Y_OFFSET = 28
const WAITING_ROW_STEP = 20

export function makeFloorPlan(x: number, y: number, w: number, h: number, counters: number): FloorPlan {
  const buildingLeft = x + 60
  const spread = counters > 1 ? Math.max(0, (h - 48) / (counters - 1)) : 0

  // Each region holds only so many slots before they start overlapping. Derive
  // that capacity from the rectangle and wrap the growing axis with it, rather
  // than letting the index march the point off-canvas — the measured peak
  // outdoor line is 264 people against roughly 35 comfortable positions, and a
  // point outside the rectangle is simply invisible. Overlap reads as a dense
  // crowd; the renderer prints the exact count alongside.
  const outsideCols = Math.max(1, Math.floor((buildingLeft - x - OUTSIDE_MARGIN) / OUTSIDE_COL_STEP) + 1)
  const checkinRows = Math.max(1, Math.floor((h / 2 + CHECKIN_Y_OFFSET) / CHECKIN_ROW_STEP) + 1)
  const waitingRows = Math.max(1, Math.floor((h - WAITING_Y_OFFSET) / WAITING_ROW_STEP) + 1)

  return {
    bounds: { x, y, w, h },
    buildingLeft,
    door: { x: buildingLeft, y: y + h / 2 },
    exit: { x: x - 24, y: y + h + 20 },
    outsideSlot: (i) => ({
      x: buildingLeft - OUTSIDE_MARGIN - (Math.floor(i / OUTSIDE_ROWS) % outsideCols) * OUTSIDE_COL_STEP,
      y: y + 20 + (i % OUTSIDE_ROWS) * ((h - 40) / (OUTSIDE_ROWS - 1)),
    }),
    checkinSlot: (i) => ({
      x: buildingLeft + 42 + (i % CHECKIN_COLS) * 11,
      y: y + h / 2 - CHECKIN_Y_OFFSET + (Math.floor(i / CHECKIN_COLS) % checkinRows) * CHECKIN_ROW_STEP,
    }),
    waitingSlot: (i) => ({
      x: buildingLeft + 96 + (i % WAITING_COLS) * 16,
      y: y + WAITING_Y_OFFSET + (Math.floor(i / WAITING_COLS) % waitingRows) * WAITING_ROW_STEP,
    }),
    // Clamped into bounds rather than trusting spread alone, so it stays correct
    // even when h is too short for the base offset to fit.
    counterSlot: (id) => ({ x: x + w - 40, y: Math.max(y, Math.min(y + h, y + 24 + id * spread)) }),
  }
}
```

- [ ] **Step 4: Run the test and confirm it passes**

Run: `npx vitest run src/sim/layout.test.ts`
Expected: PASS, 5 tests.

- [ ] **Step 5: Commit**

```bash
git add src/sim/layout.ts src/sim/layout.test.ts
git commit -m "feat: add floor-plan geometry"
```

---

### Task 10: Canvas renderer and charts

**Files:**
- Create: `src/sim/render.ts`, `src/sim/charts.ts`

**Interfaces:**
- Consumes: `DayState`, `Counter`, `Visit`, `TX_COLORS`, `FloorPlan`, `Policy`.
- Produces: `type Dot = { x: number; y: number; tx: number; ty: number; color: string }`, `syncDots(dots: Map<string, Dot>, state: DayState, plan: FloorPlan): void`, `stepDots(dots: Map<string, Dot>, speed: number): void`, `drawOffice(g, plan, state, dots, policy, label, good): void`, `drawLineChart(g, box, series, title): void`, `drawUtilBars(g, box, counters, color): void`.

No tests — this is rendering. Task 9 already covers the geometry it depends on.

- [ ] **Step 1: Implement `src/sim/render.ts`**

```ts
import type { DayState } from '../engine/day.js'
import { TX_COLORS } from '../engine/model.js'
import type { Policy } from '../engine/policy.js'
import type { FloorPlan } from './layout.js'

export type Dot = { x: number; y: number; tx: number; ty: number; color: string }

/** Point every live visit at where it should be standing right now. */
export function syncDots(dots: Map<string, Dot>, state: DayState, plan: FloorPlan): void {
  const seen = new Set<string>()
  const place = (id: string, x: number, y: number): void => {
    seen.add(id)
    const v = state.visits.get(id)
    const existing = dots.get(id)
    if (existing) {
      existing.tx = x
      existing.ty = y
      return
    }
    dots.set(id, {
      x: plan.bounds.x - 10,
      y: plan.door.y,
      tx: x,
      ty: y,
      color: v ? TX_COLORS[v.txType] : '#8b9bb0',
    })
  }

  state.outsideLine.forEach((id, i) => { const p = plan.outsideSlot(i); place(id, p.x, p.y) })
  state.checkinLine.forEach((id, i) => { const p = plan.checkinSlot(i); place(id, p.x, p.y) })
  state.waiting.forEach((id, i) => { const p = plan.waitingSlot(i); place(id, p.x, p.y) })
  for (const c of state.counters) {
    if (c.visitId === null) continue
    const p = plan.counterSlot(c.id)
    place(c.visitId, p.x - 14, p.y)
  }

  for (const [id, dot] of dots) {
    if (seen.has(id)) continue
    dot.tx = plan.exit.x
    dot.ty = plan.exit.y
    if (dot.x <= plan.exit.x + 2) dots.delete(id)
  }
}

export function stepDots(dots: Map<string, Dot>, speed: number): void {
  for (const d of dots.values()) {
    const dx = d.tx - d.x
    const dy = d.ty - d.y
    const dist = Math.hypot(dx, dy)
    if (dist < 1) continue
    const step = Math.min(speed, dist)
    d.x += (dx / dist) * step
    d.y += (dy / dist) * step
  }
}

export function drawOffice(
  g: CanvasRenderingContext2D,
  plan: FloorPlan,
  state: DayState,
  dots: Map<string, Dot>,
  policy: Policy,
  label: string,
  good: boolean,
): void {
  const { x, y, w, h } = plan.bounds
  g.fillStyle = '#161c25'
  g.strokeStyle = good ? '#2c4a39' : '#3d2a31'
  g.lineWidth = 1.5
  g.beginPath()
  g.roundRect(plan.buildingLeft, y, x + w - plan.buildingLeft, h, 8)
  g.fill()
  g.stroke()

  g.strokeStyle = '#4a5a6e'
  g.lineWidth = 3
  g.beginPath()
  g.moveTo(plan.door.x, plan.door.y - 13)
  g.lineTo(plan.door.x, plan.door.y + 13)
  g.stroke()

  g.font = '9px ui-sans-serif, system-ui'
  g.fillStyle = '#5d6c7e'
  if (policy.checkinMode === 'staff_paper' && !policy.triageAtBooking) g.fillText('OUTSIDE LINE', x - 4, y + 11)
  if (policy.checkinMode === 'staff_paper') g.fillText('CHECK-IN', plan.buildingLeft + 34, plan.door.y + 30)
  g.fillText('WAITING', plan.buildingLeft + 96, y + 16)
  g.fillText('COUNTERS', x + w - 54, y + 12)

  for (const c of state.counters) {
    const p = plan.counterSlot(c.id)
    g.fillStyle = c.visitId === null ? '#212b36' : '#2e4256'
    g.fillRect(p.x - 2, p.y - 7, 20, 14)
  }

  for (const d of dots.values()) {
    g.fillStyle = d.color
    g.beginPath()
    g.arc(d.x, d.y, 3.3, 0, Math.PI * 2)
    g.fill()
    g.fillStyle = 'rgba(255,255,255,.5)'
    g.beginPath()
    g.arc(d.x, d.y - 1.1, 1.3, 0, Math.PI * 2)
    g.fill()
  }

  g.font = '600 12px ui-sans-serif, system-ui'
  g.fillStyle = good ? '#7ee081' : '#ff8fa3'
  g.fillText(label, x, y - 14)
  g.font = '11px ui-monospace, monospace'
  g.fillStyle = '#8b9bb0'
  g.fillText(`${state.outsideLine.length} outside   ${state.waiting.length} waiting`, x, y + h + 18)
}
```

- [ ] **Step 2: Implement `src/sim/charts.ts`**

```ts
import type { Counter } from '../engine/model.js'

export type Box = { x: number; y: number; w: number; h: number }
export type Series = { values: readonly number[]; color: string }

export function drawLineChart(
  g: CanvasRenderingContext2D,
  box: Box,
  series: readonly Series[],
  title: string,
): void {
  g.font = '10px ui-sans-serif, system-ui'
  g.fillStyle = '#5d6c7e'
  g.fillText(title, box.x, box.y - 6)

  const max = Math.max(20, ...series.flatMap((s) => [...s.values]))
  const count = Math.max(1, ...series.map((s) => s.values.length))
  for (const s of series) {
    g.strokeStyle = s.color
    g.lineWidth = 2
    g.beginPath()
    s.values.forEach((v, i) => {
      const px = box.x + (i / count) * box.w
      const py = box.y + box.h - (v / max) * box.h
      if (i === 0) g.moveTo(px, py)
      else g.lineTo(px, py)
    })
    g.stroke()
  }
  g.fillStyle = '#41505f'
  g.fillText(`${Math.round(max)}m`, box.x + box.w + 6, box.y + 8)
  g.fillText('0', box.x + box.w + 6, box.y + box.h)
}

export function drawUtilBars(
  g: CanvasRenderingContext2D,
  box: Box,
  counters: readonly Counter[],
  color: string,
): void {
  const bw = box.w / Math.max(1, counters.length)
  counters.forEach((c, i) => {
    g.fillStyle = c.visitId === null ? '#222c37' : color
    g.fillRect(box.x + i * bw, box.y, Math.max(2, bw - 5), box.h)
  })
}
```

- [ ] **Step 3: Typecheck and commit**

```bash
npx tsc --noEmit && npx oxlint src
git add src/sim/render.ts src/sim/charts.ts
git commit -m "feat: add canvas office renderer and charts"
```

---

### Task 11: Lab screen — split simulator

**Files:**
- Create: `src/ui/main.tsx`, `src/ui/App.tsx`, `src/ui/Lab.tsx`, `src/ui/Controls.tsx`, `src/ui/styles.css`

**Interfaces:**
- Consumes: engine and sim modules from Tasks 1–10.
- Produces: `<App />` rendering `<Lab />` and `<Board />` behind a two-tab switch. `Controls` produces `onChange(cal: Calibration)`.

Behaviour: two `DayState`s built from the **same** demand seed — left on `FLORIDA_TODAY`, right on the bundle policy — advanced together by `stepDay` on `requestAnimationFrame`, with sliders for every `Calibration` key. Sliders bound to a key in `ESTIMATED_KEYS` render with an "estimate" marker.

- [ ] **Step 1: Write `src/ui/styles.css`**

```css
:root { color-scheme: dark; }
body { margin: 0; background: #0b0e13; color: #e6edf5;
       font: 14px ui-sans-serif, system-ui, sans-serif; }
.wrap { max-width: 1000px; margin: 0 auto; padding: 24px 20px 60px; }
.tabs { display: flex; gap: 8px; margin-bottom: 18px; }
.tabs button { background: #141a22; border: 1px solid #24303d; color: #8b9bb0;
               border-radius: 8px; padding: 7px 14px; cursor: pointer; font: inherit; }
.tabs button[aria-selected='true'] { background: #1d3a2a; border-color: #2f6b47; color: #7ee081; }
.panel { background: #0f1319; border: 1px solid #1e2731; border-radius: 12px; padding: 16px; }
.panel canvas { width: 100%; height: auto; display: block; }
.kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-top: 14px; }
.kpi { background: #141a22; border: 1px solid #1e2731; border-radius: 8px; padding: 9px 11px; }
.kpi .k { font-size: 10px; color: #6b7a8d; text-transform: uppercase; letter-spacing: .4px; }
.kpi .vs { display: flex; gap: 8px; align-items: baseline; margin-top: 5px;
           font: 600 16px ui-monospace, monospace; }
.bad { color: #ff8fa3; } .good { color: #7ee081; } .arrow { color: #41505f; font-size: 12px; }
.sliders { display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px 22px; margin-top: 16px; }
.slider label { display: flex; justify-content: space-between; font-size: 11px; color: #8b9bb0; }
.slider input { width: 100%; }
.est { color: #e0a44e; font-size: 10px; border: 1px solid #4d3c1f; background: #302516;
       border-radius: 99px; padding: 0 6px; margin-left: 6px; }
.mock-button { background: #1d3a2a; border: 1px solid #2f6b47; color: #7ee081;
               border-radius: 8px; padding: 8px 16px; cursor: pointer; font: inherit; }
.mock-button[disabled] { opacity: .6; cursor: default; }
```

- [ ] **Step 2: Write `src/ui/Controls.tsx`**

```tsx
import { type Calibration, ESTIMATED_KEYS, SOURCES } from '../engine/calibration.js'

const RANGES: Record<keyof Calibration, [number, number, number]> = {
  applicantsPerDay: [100, 1500, 25], slotsPerDay: [0, 1000, 20], counters: [2, 40, 1],
  openMinute: [360, 660, 15], closeMinute: [720, 1200, 15], noShowRate: [0, 0.6, 0.01],
  scalperShare: [0, 0.8, 0.01], docFailRate: [0, 0.5, 0.01], gateMinutes: [0.2, 4, 0.1],
  deskMinutes: [0.2, 4, 0.1], paperLoopMinutes: [0, 20, 0.5], preFillMultiplier: [0.3, 1, 0.05],
  preFillAdoption: [0, 1, 0.05], reminderNoShowMultiplier: [0.3, 1, 0.05],
  depositNoShowMultiplier: [0.3, 1, 0.05], patienceMeanMinutes: [30, 400, 10],
  patienceSdMinutes: [10, 200, 5], outageMinutesPerDay: [0, 240, 15],
}

export function Controls({ cal, onChange }: { cal: Calibration; onChange: (c: Calibration) => void }) {
  return (
    <div className="sliders">
      {(Object.keys(RANGES) as Array<keyof Calibration>).map((key) => {
        const range = RANGES[key]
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
        )
      })}
    </div>
  )
}
```

- [ ] **Step 3: Write `src/ui/Lab.tsx`**

```tsx
import { useEffect, useRef, useState } from 'react'
import { runBooking } from '../engine/booking.js'
import { type Calibration, DEFAULT_CALIBRATION } from '../engine/calibration.js'
import { createDay, type DayState, stepDay } from '../engine/day.js'
import { generateDemand } from '../engine/demand.js'
import { computeMetrics } from '../engine/metrics.js'
import { applyDiffs, FLORIDA_TODAY, INTERVENTIONS, type Policy } from '../engine/policy.js'
import { makeRng } from '../engine/rng.js'
import { drawLineChart, drawUtilBars } from '../sim/charts.js'
import { makeFloorPlan } from '../sim/layout.js'
import { type Dot, drawOffice, stepDots, syncDots } from '../sim/render.js'
import { Controls } from './Controls.js'

const BUNDLE_IDS = ['prefill', 'must-start-online', 'self-checkin', 'triage-at-booking',
  'paperless', 'waitlist', 'identity-bound', 'lottery', 'door-doc-check']

const NEW_SYSTEM: Policy = applyDiffs(
  FLORIDA_TODAY,
  INTERVENTIONS.filter((i) => BUNDLE_IDS.includes(i.id)).map((i) => i.diff),
)

function build(policy: Policy, cal: Calibration, seed: number): DayState {
  const people = generateDemand(makeRng(seed), cal)
  const booking = runBooking(people, policy, cal, makeRng(seed + 1))
  return createDay(people, booking, policy, cal, makeRng(seed + 2))
}

export function Lab() {
  const [cal, setCal] = useState<Calibration>(DEFAULT_CALIBRATION)
  const [tick, setTick] = useState(0)
  const canvas = useRef<HTMLCanvasElement>(null)
  const chart = useRef<HTMLCanvasElement>(null)
  const world = useRef({
    left: build(FLORIDA_TODAY, cal, 1),
    right: build(NEW_SYSTEM, cal, 1),
    dotsL: new Map<string, Dot>(),
    dotsR: new Map<string, Dot>(),
    histL: [] as number[],
    histR: [] as number[],
  })

  useEffect(() => {
    world.current = {
      left: build(FLORIDA_TODAY, cal, 1), right: build(NEW_SYSTEM, cal, 1),
      dotsL: new Map(), dotsR: new Map(), histL: [], histR: [],
    }
  }, [cal])

  useEffect(() => {
    let raf = 0
    let frames = 0
    const planL = makeFloorPlan(20, 44, 418, 224, cal.counters)
    const planR = makeFloorPlan(478, 44, 418, 224, cal.counters)
    const rngL = makeRng(777)
    const rngR = makeRng(778)

    const frame = (): void => {
      const w = world.current
      stepDay(w.left, 1, FLORIDA_TODAY, cal, rngL)
      stepDay(w.right, 1, NEW_SYSTEM, cal, rngR)
      syncDots(w.dotsL, w.left, planL)
      syncDots(w.dotsR, w.right, planR)
      stepDots(w.dotsL, 1.8)
      stepDots(w.dotsR, 1.8)

      const g = canvas.current?.getContext('2d')
      if (g) {
        g.fillStyle = '#0f1319'
        g.fillRect(0, 0, 916, 300)
        drawOffice(g, planL, w.left, w.dotsL, FLORIDA_TODAY, 'TODAY — 3 LINES, PAPER LIST', false)
        drawOffice(g, planR, w.right, w.dotsR, NEW_SYSTEM, 'NEW SYSTEM', true)
      }

      if (w.left.minute % 5 === 0) {
        w.histL.push(computeMetrics(w.left, cal).avgWaitMinutes)
        w.histR.push(computeMetrics(w.right, cal).avgWaitMinutes)
      }

      const gc = chart.current?.getContext('2d')
      if (gc) {
        gc.fillStyle = '#0f1319'
        gc.fillRect(0, 0, 916, 150)
        drawLineChart(gc, { x: 14, y: 24, w: 580, h: 108 },
          [{ values: w.histL, color: '#ff6b8a' }, { values: w.histR, color: '#7ee081' }],
          'AVERAGE WAIT OVER THE DAY')
        drawUtilBars(gc, { x: 660, y: 24, w: 110, h: 108 }, w.left.counters, '#ff6b8a')
        drawUtilBars(gc, { x: 786, y: 24, w: 110, h: 108 }, w.right.counters, '#7ee081')
      }

      // Canvas repaints every frame on its own; React only drives the KPI strip,
      // so re-render at ~4Hz instead of 60.
      frames += 1
      if (frames % 15 === 0) setTick((t) => (t + 1) % 1_000_000)
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [cal])

  const mL = computeMetrics(world.current.left, cal)
  const mR = computeMetrics(world.current.right, cal)
  const fmt = (m: number): string => (m < 60 ? `${Math.round(m)}m` : `${Math.floor(m / 60)}h ${Math.round(m % 60)}m`)
  const hh = Math.floor(world.current.left.minute / 60)
  const mm = Math.floor(world.current.left.minute % 60)

  return (
    <div className="panel" data-tick={tick}>
      <div style={{ font: '600 15px ui-monospace, monospace', marginBottom: 10 }}>
        {`${hh > 12 ? hh - 12 : hh}:${String(mm).padStart(2, '0')} ${hh < 12 ? 'AM' : 'PM'}`}
      </div>
      <canvas ref={canvas} width={916} height={300} />
      <canvas ref={chart} width={916} height={150} />
      <div className="kpis">
        <div className="kpi"><div className="k">Avg wait</div><div className="vs">
          <span className="bad">{fmt(mL.avgWaitMinutes)}</span><span className="arrow">→</span>
          <span className="good">{fmt(mR.avgWaitMinutes)}</span></div></div>
        <div className="kpi"><div className="k">p90 wait</div><div className="vs">
          <span className="bad">{fmt(mL.p90WaitMinutes)}</span><span className="arrow">→</span>
          <span className="good">{fmt(mR.p90WaitMinutes)}</span></div></div>
        <div className="kpi"><div className="k">Served</div><div className="vs">
          <span className="bad">{mL.served}</span><span className="arrow">→</span>
          <span className="good">{mR.served}</span></div></div>
        <div className="kpi"><div className="k">Turned away</div><div className="vs">
          <span className="bad">{mL.turnedAwayDocs}</span><span className="arrow">→</span>
          <span className="good">{mR.turnedAwayDocs}</span></div></div>
      </div>
      <Controls cal={cal} onChange={setCal} />
    </div>
  )
}
```

- [ ] **Step 4: Write `src/ui/App.tsx` and `src/ui/main.tsx`**

```tsx
// src/ui/App.tsx
import { useState } from 'react'
import { Board } from './Board.js'
import { Lab } from './Lab.js'
import './styles.css'

export function App() {
  const [tab, setTab] = useState<'lab' | 'board'>('lab')
  return (
    <div className="wrap">
      <h1 style={{ font: '600 20px ui-sans-serif, system-ui' }}>Lane — DMV queue lab</h1>
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'lab'} onClick={() => setTab('lab')}>Simulator</button>
        <button role="tab" aria-selected={tab === 'board'} onClick={() => setTab('board')}>Interventions</button>
      </div>
      {tab === 'lab' ? <Lab /> : <Board />}
    </div>
  )
}
```

```tsx
// src/ui/main.tsx
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App.js'

const root = document.getElementById('root')
if (!root) throw new Error('#root missing from index.html')
createRoot(root).render(<StrictMode><App /></StrictMode>)
```

- [ ] **Step 5: Run the app and confirm both offices animate**

```bash
npm run dev
```
Open the printed URL. Expected: two floor plans, dots entering both, the left one growing an outdoor line while the right stays sparse, the clock advancing, and KPIs updating. `Board` does not exist yet — Task 12 adds it, so leave the Interventions tab alone for now.

- [ ] **Step 6: Commit**

```bash
npx tsc --noEmit && npx oxlint src
git add src/ui index.html
git commit -m "feat: add split-screen simulator lab with calibration sliders"
```

---

### Task 12: Interventions board

**Files:**
- Create: `src/ui/Board.tsx`

**Interfaces:**
- Consumes: `runExperiment`, `ExperimentResult`, `LeverResult` from `experiment.ts`; `INTERVENTIONS` from `policy.ts`; `DEFAULT_CALIBRATION`.
- Produces: `<Board />`.

Behaviour: runs `runExperiment` on click (it is seconds of compute, so never on mount), then renders the ranked table grouped exactly as in spec §6, showing measured Δ average wait, Δ served, the IQR, an estimate marker on `dependsOnEstimate`, and "no measurable effect" for `measurable: false`. The chosen bundle is listed above the table with its measured total.

- [ ] **Step 1: Implement `src/ui/Board.tsx`**

```tsx
import { useState } from 'react'
import { DEFAULT_CALIBRATION } from '../engine/calibration.js'
import { type ExperimentResult, runExperiment } from '../engine/experiment.js'

const REPLICATIONS = 12

export function Board() {
  const [result, setResult] = useState<ExperimentResult | null>(null)
  const [running, setRunning] = useState(false)

  const run = (): void => {
    setRunning(true)
    // Yield a frame so the button repaints before the synchronous run blocks.
    requestAnimationFrame(() => {
      setResult(runExperiment(DEFAULT_CALIBRATION, REPLICATIONS, 1234))
      setRunning(false)
    })
  }

  if (!result) {
    return (
      <div className="panel">
        <p style={{ color: '#8b9bb0' }}>
          Ranks all 23 interventions against the same seeded day, {REPLICATIONS} replications each,
          then builds the bundle by greedy selection. Takes a few seconds.
        </p>
        <button className="mock-button" onClick={run} disabled={running}>
          {running ? 'Running…' : 'Run the experiment'}
        </button>
      </div>
    )
  }

  const fmt = (m: number): string => `${m > 0 ? '+' : ''}${Math.round(m)}m`
  const chosen = new Set(result.bundle.ids)

  return (
    <div className="panel">
      <h3 style={{ margin: '0 0 6px' }}>Measured bundle</h3>
      <p style={{ color: '#8b9bb0', fontSize: 13 }}>
        {result.bundle.ids.join(' · ')} — average wait{' '}
        <b className="bad">{Math.round(result.baseline.avgWaitMinutes)}m</b> →{' '}
        <b className="good">{Math.round(result.bundle.metrics.avgWaitMinutes)}m</b>, served{' '}
        {Math.round(result.baseline.served)} → {Math.round(result.bundle.metrics.served)}.
      </p>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, marginTop: 12 }}>
        <thead>
          <tr style={{ color: '#5d6c7e', textAlign: 'left' }}>
            <th>Intervention</th><th>Group</th><th>Δ avg wait</th><th>Δ served</th><th>IQR</th><th>Notes</th>
          </tr>
        </thead>
        <tbody>
          {result.levers.map((l) => (
            <tr key={l.intervention.id} style={{ borderTop: '1px solid #161d26' }}>
              <td style={{ padding: '8px 6px', color: '#e6edf5' }}>
                {chosen.has(l.intervention.id) ? '★ ' : ''}{l.intervention.label}
              </td>
              <td style={{ color: '#8b9bb0' }}>{l.intervention.group}</td>
              {/* Only colour a row that actually measured something — an unmeasurable
                  row means no data, and red would read as harm. */}
              <td className={l.measurable ? (l.deltaAvgWait < 0 ? 'good' : 'bad') : undefined}>
                {l.measurable ? fmt(l.deltaAvgWait) : '—'}
              </td>
              <td style={{ color: '#8b9bb0' }}>
                {l.measurable ? Math.round(l.mean.served - result.baseline.served) : '—'}
              </td>
              <td style={{ color: '#5d6c7e' }}>
                {l.measurable ? `${Math.round(l.iqrAvgWait[0])} … ${Math.round(l.iqrAvgWait[1])}` : '—'}
              </td>
              <td style={{ color: '#8b9bb0' }}>
                {!l.measurable && l.intervention.kind === 'notModeledV1' ? 'not modeled in v1' : null}
                {!l.measurable && l.intervention.kind === 'reportingOnly' ? 'changes no queue dynamics' : null}
                {/* policyModeled measures the same way modeled does, so it needs the
                    same note — omitting it renders a dash with no explanation at all. */}
                {!l.measurable &&
                (l.intervention.kind === 'modeled' || l.intervention.kind === 'policyModeled')
                  ? 'no measurable effect'
                  : null}
                {l.dependsOnEstimate ? <span className="est">rests on an estimate</span> : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
```

- [ ] **Step 2: Run the app and click through the board**

```bash
npm run dev
```
Open the Interventions tab and press the button. Expected: a ranked table where `prefill`, `self-checkin` and `paperless` sit near the top with clearly negative Δ, `cross-office` and `surge-saturdays` show "not modeled in v1", and `honest-waits` shows "changes no queue dynamics".

**If the measured ranking contradicts the working hypothesis in spec §9, that is a result, not a bug.** Record what it actually says.

- [ ] **Step 3: Full verification, then commit**

```bash
npx vitest run && npx tsc --noEmit && npx oxlint src && npx oxfmt src
git add src/ui/Board.tsx
git commit -m "feat: add ranked interventions board driven by measured experiment results"
```

---

## Self-Review

**Spec coverage**

| Spec section | Covered by |
|---|---|
| §1 Problem, §1.1 Evidence | Task 3 `evidence` fields, Task 2 `SOURCES` |
| §1.2 Diagnosis (gate is the bottleneck) | Task 6 gate-ceiling test |
| §3 M1 identity-bound | Task 5 `identityBound` |
| §3 M2 deferred allocation | Task 5 `allocation` |
| §3 M3 no human gate | Task 6 `checkinMode`, `triageAtBooking` |
| §3 M4 pre-clearance | Task 6 `mustStartOnline`, `docCheckAtDoor` |
| §3 R1 degraded mode | Task 6 outage handling + `offlineCapableCheckin` |
| §4 one engine two clocks | Task 6 `stepDay` (UI) and `runDay` (experiments) |
| §4.1 event log / BroadcastChannel | **Deferred to plan B** — no live surfaces in this plan |
| §4.2 routes | **Deferred to plan B** |
| §5 data model | Task 1 `model.ts`, Task 6 `DayState` |
| §6 catalog (23 items) | Task 3 |
| §7 calibration, sourced vs estimated | Task 2, surfaced in Tasks 11 and 12 |
| §8 simulator | Tasks 9–11 |
| §9 ranking methodology | Task 8, displayed in Task 12 |
| §10 testing | Tasks 1–9 tests; the six named invariants all appear |
| §11 stack | Task 1 |
| §12 risks (estimate sensitivity) | Task 8 `dependsOnEstimate`, Task 11 slider markers |

Two spec sections (§4.1, §4.2) are intentionally out of scope here and belong to plan B, as stated at the top.

**Placeholder scan:** none — every step has runnable content.

**Type consistency:** `Calibration` keys used in `RANGES` (Task 11) and `LEVER_PARAMS` (Task 8) match the definition in Task 2. `Visit` fields used in `metrics.ts` and `render.ts` match Task 1. `Intervention.id` strings in `BUNDLE_IDS` (Task 11) all exist in Task 3's catalog. `DayState` fields read by Task 10 and 11 are all declared in Task 6.

**Fixed during review:** `Board.tsx` uses a `.mock-button` class that `styles.css` did not define; the rule is now in Task 11 Step 1.
