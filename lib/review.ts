// Approve / hold decisions for flags, with undo. A pure reducer so it can be tested without a browser.

import { toCsv } from "./csv.ts";
import { FLAG_LABEL, type Flag } from "./rentroll.ts";

export type Decision = { status: "approved" } | { status: "held"; reason: string };

export interface ReviewState {
  decisions: Record<string, Decision | undefined>;
  history: { flagId: string; before: Decision | undefined; label: string }[];
}

export type ReviewAction = { type: "approve"; flag: Flag } | { type: "hold"; flag: Flag; reason: string } | { type: "undo" };

export const emptyReview: ReviewState = { decisions: {}, history: [] };

export const HOLD_REASONS = ["Check the lease file", "Ask the property manager", "Correct the rent roll"];

const same = (a: Decision | undefined, b: Decision | undefined) =>
  a?.status === b?.status && (a?.status !== "held" || (b?.status === "held" && a.reason === b.reason));

function set(state: ReviewState, flagId: string, next: Decision, label: string): ReviewState {
  const before = state.decisions[flagId];
  if (same(before, next)) return state;
  return { decisions: { ...state.decisions, [flagId]: next }, history: [...state.history, { flagId, before, label }] };
}

const name = (f: Flag) => `unit ${f.unit}: ${FLAG_LABEL[f.type].toLowerCase()}`;

export function reviewReducer(state: ReviewState, action: ReviewAction): ReviewState {
  switch (action.type) {
    case "approve":
      return set(state, action.flag.id, { status: "approved" }, `Approved ${name(action.flag)}`);
    case "hold": {
      const reason = action.reason.trim();
      if (!reason) return state; // a hold always needs a reason
      return set(state, action.flag.id, { status: "held", reason }, `Held ${name(action.flag)}`);
    }
    case "undo": {
      const last = state.history.at(-1);
      if (!last) return state;
      return { decisions: { ...state.decisions, [last.flagId]: last.before }, history: state.history.slice(0, -1) };
    }
  }
}

export function counts(flags: Flag[], state: ReviewState) {
  let approved = 0;
  let held = 0;
  for (const f of flags) {
    const d = state.decisions[f.id];
    if (d?.status === "approved") approved++;
    else if (d?.status === "held") held++;
  }
  return { total: flags.length, approved, held, open: flags.length - approved - held };
}

export function exportCsv(flags: Flag[], state: ReviewState, asOf: string): string {
  const rows: (string | number)[][] = [["as_of", "line", "unit", "tenant", "flag", "reason", "decision", "hold_reason"]];
  for (const f of flags) {
    const d = state.decisions[f.id];
    rows.push([
      asOf,
      f.line,
      f.unit,
      f.tenant || "(vacant)",
      FLAG_LABEL[f.type],
      f.reason,
      d ? (d.status === "approved" ? "Approved" : "Held") : "Not reviewed",
      d?.status === "held" ? d.reason : "",
    ]);
  }
  return toCsv(rows);
}

