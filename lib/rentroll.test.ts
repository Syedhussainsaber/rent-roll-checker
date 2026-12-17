import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { COLUMNS, SAMPLE_BUILDING, checkFile, checkRows, expectedRentCents, money, readRentRoll, sampleCsv, summarize, type RentRow } from "./rentroll.ts";

const AS_OF = "2026-12-17";
const HEADER = COLUMNS.join(",");

function rows(csv: string): RentRow[] {
  const r = readRentRoll(csv);
  if (!r.ok) throw new Error(r.errors.join("\n"));
  return r.rows;
}

const one = (line: string) => rows(`${HEADER}\n${line}\n`);
const flagTypes = (csvLine: string) => checkRows(one(csvLine), AS_OF).map((f) => f.type);

describe("rent maths", () => {
  it("expected rent is area x yearly rate / 12, to the cent", () => {
    assert.equal(expectedRentCents(1200, 3000), 300000); // 1,200 sq ft at $30.00 = $3,000.00
    assert.equal(expectedRentCents(950, 2800), 221667); // $2,216.666... rounds to $2,216.67
  });

  it("formats money with cents and thousands separators", () => {
    assert.equal(money(342_000_00), "$342,000.00");
    assert.equal(money(5), "$0.05");
  });
});

describe("each flag", () => {
  it("clean lease: no flags", () => {
    assert.deepEqual(flagTypes("101,Clean Co,1200,30.00,3000.00,2025-01-01,2029-12-31,6000"), []);
  });

  it("lease expired", () => {
    const f = checkRows(one("101,Old Co,1200,30.00,3000.00,2020-01-01,2026-11-27,6000"), AS_OF);
    assert.deepEqual(f.map((x) => x.type), ["expired"]);
    assert.match(f[0].reason, /Nov 27, 2026, 20 days before/);
  });

  it("ending within 90 days, including exactly 90 and today, but not 91", () => {
    assert.deepEqual(flagTypes("101,A,1200,30,3000,2020-01-01,2027-03-17,"), ["ending-soon", "missing-deposit"]); // 90 days
    assert.deepEqual(flagTypes("101,A,1200,30,3000,2020-01-01,2026-12-17,1"), ["ending-soon"]); // today
    assert.deepEqual(flagTypes("101,A,1200,30,3000,2020-01-01,2027-03-18,1"), []); // 91 days
  });

  it("rent mismatch only beyond $1, with the working shown", () => {
    assert.deepEqual(flagTypes("101,A,1200,30.00,3001.00,2025-01-01,2029-12-31,1"), []); // $1.00 off is rounding
    const f = checkRows(one("202,B,1300,31.00,3158.33,2025-01-01,2029-12-31,1"), AS_OF);
    assert.deepEqual(f.map((x) => x.type), ["rent-mismatch"]);
    assert.equal(f[0].reason, "Monthly rent is $3,158.33, but 1,300 sq ft × $31.00 a year ÷ 12 = $3,358.33. Short by $200.00.");
  });

  it("missing deposit: blank or $0", () => {
    assert.deepEqual(flagTypes("101,A,1200,30,3000,2025-01-01,2029-12-31,"), ["missing-deposit"]);
    assert.deepEqual(flagTypes("101,A,1200,30,3000,2025-01-01,2029-12-31,0"), ["missing-deposit"]);
  });

  it("same unit listed twice flags both lines, ignoring case and spaces", () => {
    const r = rows(`${HEADER}\n203,A,800,27,1800,2025-01-01,2029-12-31,1\n 203 ,B,800,27,1800,2025-01-01,2029-12-31,1\n`);
    const f = checkRows(r, AS_OF);
    assert.deepEqual(f.map((x) => [x.line, x.type]), [[2, "duplicate-unit"], [3, "duplicate-unit"]]);
    assert.match(f[0].reason, /listed 2 times \(lines 2 and 3\)/);
  });

  it("vacant units get no lease flags", () => {
    assert.deepEqual(flagTypes("103,,1100,,,,,"), []);
  });
});

describe("summary", () => {
  const sample = rows(sampleCsv(AS_OF));

  it("sample has 12 tenants in 14 rows and 13 distinct units", () => {
    const s = summarize(sample, AS_OF);
    assert.equal(sample.length, 14);
    assert.equal(s.tenants, 12);
    assert.equal(s.units, 13);
  });

  it("the building name states the real unit count", () => {
    assert.match(SAMPLE_BUILDING, new RegExp(`\\b${summarize(sample, AS_OF).units}-unit\\b`));
  });

  it("occupancy is current leased area / total area, counting each unit once", () => {
    const s = summarize(sample, AS_OF);
    assert.equal(s.totalAreaSqFt, 16950);
    assert.equal(s.occupiedAreaSqFt, 13550); // minus 2 vacant units and the expired lease
    assert.equal(s.occupancyPct, 79.9);
  });

  it("total monthly rent counts current leases only, and a listed-twice unit once", () => {
    assert.equal(summarize(sample, AS_OF).totalMonthlyRentCents, 3_420_000);
  });

  it("groups current leases by the year they end", () => {
    assert.deepEqual(summarize(sample, AS_OF).endingByYear, [
      { year: 2027, leases: 3, areaSqFt: 3000 }, // 102, 203 (first listing), 304
      { year: 2028, leases: 3, areaSqFt: 3250 }, // 101, 201, 204
      { year: 2029, leases: 1, areaSqFt: 1300 }, // 202
      { year: 2030, leases: 1, areaSqFt: 1600 }, // 301
      { year: 2031, leases: 2, areaSqFt: 4400 }, // 302, 401
    ]);
  });

  it("an empty building is 0% occupied, not a division error", () => {
    const s = summarize(one("101,,500,,,,,"), AS_OF);
    assert.equal(s.occupancyPct, 0);
    assert.equal(s.totalMonthlyRentCents, 0);
  });

  it("the sample shows every kind of flag", () => {
    const f = checkRows(sample, AS_OF);
    assert.deepEqual(
      f.map((x) => `${x.unit} ${x.type}`),
      ["102 ending-soon", "104 expired", "202 rent-mismatch", "203 duplicate-unit", "203 ending-soon", "203 duplicate-unit", "204 missing-deposit"],
    );
  });
});

describe("reading files", () => {
  it("rejects wrong type, empty and too-large files before reading them", () => {
    assert.match(checkFile("roll.xlsx", 100)!, /not a CSV/);
    assert.match(checkFile("roll.csv", 0)!, /empty/);
    assert.match(checkFile("roll.csv", 2_500_000)!, /2\.5 MB/);
    assert.equal(checkFile("ROLL.CSV", 100), null);
  });

  it("names missing columns", () => {
    const r = readRentRoll("unit,tenant\n101,A\n");
    assert.equal(r.ok, false);
    assert.match((r as { errors: string[] }).errors[0], /Missing columns: area_sqft, annual_rate_per_sqft/);
  });

  it("accepts headers in any order and case, $ signs and commas in amounts", () => {
    const r = rows("Tenant,Unit,Area SqFt,Annual Rate Per SqFt,Monthly Rent,Lease Start,Lease End,Deposit\nA,101,\"1,200\",$30.00,\"$3,000.00\",2025-01-01,2029-12-31,\"$6,000\"\n");
    assert.equal(r[0].unit, "101");
    assert.equal(r[0].areaSqFt, 1200);
    assert.equal(r[0].rentCents, 300000);
    assert.equal(r[0].depositCents, 600000);
  });

  it("lists every bad row with its line number", () => {
    const r = readRentRoll(`${HEADER}\n101,A,abc,30,3000,2025-01-01,2029-12-31,1\n102,B,900,30,3000,2025-01-01,31/12/2029,1\n103,C,900\n`);
    assert.equal(r.ok, false);
    const errors = (r as { errors: string[] }).errors;
    assert.match(errors[0], /^Line 2: area_sqft "abc" is not a positive number/);
    assert.match(errors[1], /^Line 3: lease_end "31\/12\/2029" is not a date/);
    assert.match(errors[2], /^Line 4: has 3 values, but the header has 8/);
  });

  it("catches a lease that ends before it starts, and broken quotes", () => {
    assert.match((readRentRoll(`${HEADER}\n101,A,900,30,2250,2027-01-01,2026-01-01,1\n`) as { errors: string[] }).errors[0], /lease_end is before lease_start/);
    assert.match((readRentRoll(`${HEADER}\n"101,A\n`) as { errors: string[] }).errors[0], /Line 2: A quoted value is never closed/);
  });

  it("explains a file separated by semicolons or tabs instead of commas", () => {
    assert.deepEqual(readRentRoll("unit;tenant;area_sqft\n101;A;1000\n"), {
      ok: false,
      errors: ["This file separates values with semicolons. Save it as a comma-separated CSV and try again."],
    });
    assert.match((readRentRoll("unit\ttenant\n101\tA\n") as { errors: string[] }).errors[0], /separates values with tabs/);
  });

  it("rejects an empty file and a header with no units", () => {
    assert.deepEqual(readRentRoll("  \n"), { ok: false, errors: ["The file is empty."] });
    assert.deepEqual(readRentRoll(`${HEADER}\n\n`), { ok: false, errors: ["The file has a header row but no units."] });
  });

  it("the downloadable sample CSV reads back without errors", () => {
    assert.equal(readRentRoll(sampleCsv(AS_OF)).ok, true);
  });
});
