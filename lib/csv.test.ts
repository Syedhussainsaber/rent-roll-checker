import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { CsvSyntaxError, csvCell, parseCsv, toCsv } from "./csv.ts";
import { addDays, daysBetween, formatDate, toDay } from "./dates.ts";

describe("parseCsv", () => {
  it("reads plain rows with \\n or \\r\\n endings", () => {
    assert.deepEqual(parseCsv("a,b\n1,2\n"), [["a", "b"], ["1", "2"]]);
    assert.deepEqual(parseCsv("a,b\r\n1,2"), [["a", "b"], ["1", "2"]]);
  });

  it("handles quoted commas, doubled quotes and line breaks inside quotes", () => {
    assert.deepEqual(parseCsv('name,note\n"Alder, Finch","said ""hi""\nthen left"\n'), [
      ["name", "note"],
      ["Alder, Finch", 'said "hi"\nthen left'],
    ]);
  });

  it("ignores the byte-order mark that Excel adds", () => {
    assert.deepEqual(parseCsv("﻿unit\n101"), [["unit"], ["101"]]);
  });

  it("reports an unclosed quote with the line it started on", () => {
    assert.throws(
      () => parseCsv('a\n"open\nstill open'),
      (e: unknown) => e instanceof CsvSyntaxError && e.line === 2,
    );
  });

  it("rejects a quote in the middle of a value", () => {
    assert.throws(() => parseCsv('a\nab"c"'), CsvSyntaxError);
  });
});

describe("csv writing", () => {
  it("quotes only when needed and round-trips through the reader", () => {
    const rows = [["unit", "note"], ["101", 'Says "hi", twice'], ["102", "plain"]];
    assert.deepEqual(parseCsv(toCsv(rows)), rows);
    assert.equal(csvCell("plain"), "plain");
  });

  it("stops spreadsheet formulas from running", () => {
    assert.equal(csvCell("=HYPERLINK(1)"), "'=HYPERLINK(1)");
    assert.equal(csvCell("+1"), "'+1");
    assert.equal(csvCell(-5), "-5"); // real numbers are left alone
  });
});

describe("dates", () => {
  it("accepts real dates and rejects impossible ones", () => {
    assert.notEqual(toDay("2028-02-29"), null);
    assert.equal(toDay("2027-02-29"), null);
    assert.equal(toDay("2027-13-01"), null);
    assert.equal(toDay("03/04/2027"), null);
  });

  it("counts whole days across month and year ends", () => {
    assert.equal(daysBetween("2026-12-17", "2027-01-16"), 30);
    assert.equal(addDays("2026-12-17", -20), "2026-11-27");
    assert.equal(formatDate("2027-03-05"), "Mar 5, 2027");
  });
});
