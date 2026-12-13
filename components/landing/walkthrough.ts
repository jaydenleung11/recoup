import { getRent, SCENARIOS, type Scenario } from "./audit-demo-data";

export type Step = "invoice" | "evidence" | "history" | "review";
export const steps: Step[] = ["invoice", "evidence", "history", "review"];

export function initialAudit(scenario: Scenario = "issues") {
  return {
    scenario,
    step: "invoice" as Step,
    period: SCENARIOS[scenario].dashboard.currentMonth.period,
    chargeId: getRent(scenario).line.id,
    playing: false,
    retrieving: false,
    opened: false,
    edits: {} as Record<string, string>,
  };
}

type State = ReturnType<typeof initialAudit>;
export type Action =
  | { type: "start"; scenario: Scenario; animate: boolean }
  | { type: "inspectRent" }
  | { type: "step"; step: Step }
  | { type: "select"; chargeId: string }
  | { type: "month"; period: string }
  | { type: "edit"; findingId: string; value: string }
  | { type: "pause" | "resume" | "tick" };

export function transition(state: State, action: Action): State {
  const manual = { ...state, playing: false, retrieving: false };
  switch (action.type) {
    case "start":
      return { ...initialAudit(action.scenario), playing: action.animate, retrieving: action.animate };
    case "inspectRent":
      return { ...initialAudit(), step: "evidence", edits: state.scenario === "issues" ? state.edits : {} };
    case "step":
      if (action.step === "invoice") {
        return { ...initialAudit(state.scenario), edits: state.edits, opened: state.retrieving };
      }
      return { ...manual, step: action.step };
    case "select":
      return { ...manual, chargeId: action.chargeId, step: "evidence" };
    case "month":
      return { ...manual, period: action.period };
    case "edit":
      return { ...manual, edits: { ...state.edits, [action.findingId]: action.value } };
    case "pause":
      return { ...state, playing: false };
    case "resume":
      return {
        ...state,
        playing: state.step !== "review",
        retrieving: state.step === "invoice" && !state.opened,
        period: SCENARIOS[state.scenario].dashboard.currentMonth.period,
      };
    case "tick": {
      if (!state.playing) return state;
      if (state.retrieving) return { ...state, retrieving: false, opened: true };
      const next = steps[steps.indexOf(state.step) + 1] ?? "review";
      return { ...state, step: next, playing: next !== "review" };
    }
  }
}
