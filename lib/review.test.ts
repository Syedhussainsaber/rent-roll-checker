import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseCsv } from "./csv.ts";
import { checkRows, readRentRoll, sampleCsv } from "./rentroll.ts";
import { counts, emptyReview, exportCsv, reviewReducer, type ReviewAction, type ReviewState } from "./review.ts";

const AS_OF = "2026-12-17";
const r = readRentRoll(sampleCsv(AS_OF));
if (!r.ok) throw new Error("sample did not load");
const flags = checkRows(r.rows, AS_OF);
const [first, second] = flags;
const run = (...actions: ReviewAction[]): ReviewState => actions.reduce(reviewReducer, emptyReview);

describe("review", () => {
  it("approve and hold set decisions and count them", () => {
    const s = run({ type: "approve", flag: first }, { type: "hold", flag: second, reason: "Ask the property manager" });
    assert.deepEqual(counts(flags, s), { total: 7, approved: 1, held: 1, open: 5 });
  });

  it("a hold without a reason is ignored", () => {
    assert.equal(run({ type: "hold", flag: first, reason: "  " }), emptyReview);
  });

  it("undo puts back exactly the previous decision, step by step", () => {
    const s = run(
      { type: "approve", flag: first },
      { type: "hold", flag: first, reason: "Check the lease file" },
      { type: "undo" },
    );
    assert.deepEqual(s.decisions[first.id], { status: "approved" });
    assert.equal(reviewReducer(s, { type: "undo" }).decisions[first.id], undefined);
  });

  it("repeating the same decision doesn't add an undo step", () => {
    const s = run({ type: "approve", flag: first }, { type: "approve", flag: first });
    assert.equal(s.history.length, 1);
  });

  it("undo with nothing to undo changes nothing", () => {
    assert.equal(run({ type: "undo" }), emptyReview);
  });
});

describe("export", () => {
  it("writes one row per flag with its decision", () => {
    const s = run({ type: "approve", flag: first }, { type: "hold", flag: second, reason: "Check the lease file" });
    const table = parseCsv(exportCsv(flags, s, AS_OF));
    assert.deepEqual(table[0], ["as_of", "line", "unit", "tenant", "flag", "reason", "decision", "hold_reason"]);
    assert.equal(table.length, flags.length + 1);
    assert.deepEqual(table[1].slice(2, 5).concat(table[1].slice(6)), ["102", "Northgate Tutoring", "Ending within 90 days", "Approved", ""]);
    assert.deepEqual(table[2].slice(6), ["Held", "Check the lease file"]);
    assert.equal(table[3][6], "Not reviewed");
  });
});
