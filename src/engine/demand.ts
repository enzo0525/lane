import type { Calibration } from "./calibration.js";
import type { Applicant } from "./model.js";
import { TX_MIX, TX_TYPES } from "./model.js";
import { clamp, normal, pickWeighted, type Rng } from "./rng.js";

const MIX_WEIGHTS = TX_TYPES.map((t) => TX_MIX[t]);

/** The population that wants service today. Independent of policy by design:
 *  every policy under comparison must face the identical people. */
export function generateDemand(rng: Rng, cal: Calibration): Applicant[] {
  const people: Applicant[] = [];
  for (let i = 0; i < cal.applicantsPerDay; i++) {
    people.push({
      id: `a${i}`,
      txType: pickWeighted(rng, TX_TYPES, MIX_WEIGHTS),
      docsComplete: rng() >= cal.docFailRate,
      hasSmartphone: rng() < 0.85,
      patienceMinutes: clamp(normal(rng, cal.patienceMeanMinutes, cal.patienceSdMinutes), 20, 600),
    });
  }
  return people;
}
