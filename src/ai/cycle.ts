// The cycle for the AI requests: only for a woman who isn't pregnant and who allowed it.
import { cycleForAi } from "../calc/cycle";
import { isPregnant } from "../calc/women";
import { getState, profileOf, type State } from "../store";

export function aiCycle(s: State = getState()): string {
  const p = profileOf(s);
  return p?.sex === "FEMALE" && !isPregnant(p) ? cycleForAi(s.prefs.web_cycle) : "";
}
