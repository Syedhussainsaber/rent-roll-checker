// Reading, checking and summarizing a rent roll. Money is kept in whole cents.

import { CsvSyntaxError, parseCsv, toCsv } from "./csv.ts";
import { addDays, daysBetween, formatDate, toDay, yearOf } from "./dates.ts";

export interface RentRow {
  /** Line number in the CSV file (the header is line 1). */
  line: number;
  unit: string;
  /** Empty for a vacant unit. */
  tenant: string;
  areaSqFt: number;
  /** Yearly rate per square foot, in cents. */
  rateCents: number | null;
  rentCents: number | null;
  leaseStart: string | null;
  leaseEnd: string | null;
  depositCents: number | null;
}

export const COLUMNS = ["unit", "tenant", "area_sqft", "annual_rate_per_sqft", "monthly_rent", "lease_start", "lease_end", "deposit"] as const;

export const MAX_FILE_BYTES = 1_000_000;
export const MAX_ROWS = 5_000;
export const ENDING_SOON_DAYS = 90;
/** Rent may differ from rate × area ÷ 12 by up to $1 for rounding. */
export const RENT_TOLERANCE_CENTS = 100;

export const isVacant = (r: RentRow) => r.tenant === "";
const unitKey = (unit: string) => unit.trim().toUpperCase();

export function money(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  return `${sign}$${Math.floor(abs / 100).toLocaleString("en-US")}.${String(abs % 100).padStart(2, "0")}`;
}

export const sqft = (n: number) => `${n.toLocaleString("en-US")} sq ft`;

/** What rent should be each month: area × yearly rate ÷ 12, rounded to the cent. */
export const expectedRentCents = (areaSqFt: number, rateCents: number) => Math.round((areaSqFt * rateCents) / 12);

// ---------- Reading a file ----------

export type ReadResult = { ok: true; rows: RentRow[] } | { ok: false; errors: string[] };

/** Checks a file before reading it. Returns an error message, or null if it looks fine. */
export function checkFile(name: string, sizeBytes: number): string | null {
  if (!/\.csv$/i.test(name)) return `"${name}" is not a CSV file. Save the rent roll as .csv and try again.`;
  if (sizeBytes === 0) return "The file is empty.";
  if (sizeBytes > MAX_FILE_BYTES) return `The file is ${(sizeBytes / 1_000_000).toFixed(1)} MB. The limit is 1 MB.`;
  return null;
}

const MONEY = /^\$?\s*(\d{1,3}(,\d{3})+|\d+)(\.\d{1,2})?$/;

function parseMoneyCents(raw: string): number | null {
  const s = raw.trim();
  if (!MONEY.test(s)) return null;
  const [whole, frac = ""] = s.replace(/[$,\s]/g, "").split(".");
  return Number(whole) * 100 + Number(frac.padEnd(2, "0"));
}

function parseArea(raw: string): number | null {
  const s = raw.trim().replace(/,/g, "");
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s);
  return n > 0 ? n : null;
}

export function readRentRoll(text: string): ReadResult {
  if (text.trim() === "") return { ok: false, errors: ["The file is empty."] };

  let table: string[][];
  try {
    table = parseCsv(text);
  } catch (e) {
    if (e instanceof CsvSyntaxError) return { ok: false, errors: [`Line ${e.line}: ${e.message}`] };
    throw e;
  }

  const header = table[0].map((h) => h.trim().toLowerCase().replace(/\s+/g, "_"));
  if (header.length === 1) {
    const raw = table[0][0];
    const sep = raw.includes(";") ? "semicolons" : raw.includes("\t") ? "tabs" : null;
    if (sep) return { ok: false, errors: [`This file separates values with ${sep}. Save it as a comma-separated CSV and try again.`] };
  }
  const missing = COLUMNS.filter((c) => !header.includes(c));
  if (missing.length) {
    return {
      ok: false,
      errors: [`Missing column${missing.length > 1 ? "s" : ""}: ${missing.join(", ")}. The first row must name these columns: ${COLUMNS.join(", ")}.`],
    };
  }
  const col = Object.fromEntries(COLUMNS.map((c) => [c, header.indexOf(c)])) as Record<(typeof COLUMNS)[number], number>;

  const dataLines = table
    .map((cells, i) => ({ cells, line: i + 1 }))
    .slice(1)
    .filter(({ cells }) => cells.some((c) => c.trim() !== ""));
  if (dataLines.length === 0) return { ok: false, errors: ["The file has a header row but no units."] };
  if (dataLines.length > MAX_ROWS) return { ok: false, errors: [`The file has ${dataLines.length} rows. The limit is ${MAX_ROWS}.`] };

  const errors: string[] = [];
  const rows: RentRow[] = [];
  for (const { cells, line } of dataLines) {
    if (cells.length !== header.length) {
      errors.push(`Line ${line}: has ${cells.length} values, but the header has ${header.length}.`);
      continue;
    }
    const get = (c: (typeof COLUMNS)[number]) => cells[col[c]].trim();
    const unit = get("unit");
    const tenant = get("tenant");
    const problems: string[] = [];
    if (!unit) problems.push("unit is blank");
    const areaSqFt = parseArea(get("area_sqft"));
    if (areaSqFt === null) problems.push(`area_sqft "${get("area_sqft")}" is not a positive number`);

    let rateCents: number | null = null;
    let rentCents: number | null = null;
    let leaseStart: string | null = null;
    let leaseEnd: string | null = null;
    let depositCents: number | null = null;

    if (tenant) {
      rateCents = parseMoneyCents(get("annual_rate_per_sqft"));
      if (rateCents === null || rateCents === 0) problems.push(`annual_rate_per_sqft "${get("annual_rate_per_sqft")}" is not a positive amount`);
      rentCents = parseMoneyCents(get("monthly_rent"));
      if (rentCents === null) problems.push(`monthly_rent "${get("monthly_rent")}" is not an amount`);
      leaseStart = toDay(get("lease_start")) === null ? null : get("lease_start");
      if (!leaseStart) problems.push(`lease_start "${get("lease_start")}" is not a date like 2027-03-31`);
      leaseEnd = toDay(get("lease_end")) === null ? null : get("lease_end");
      if (!leaseEnd) problems.push(`lease_end "${get("lease_end")}" is not a date like 2027-03-31`);
      if (leaseStart && leaseEnd && toDay(leaseEnd)! < toDay(leaseStart)!) problems.push("lease_end is before lease_start");
      if (get("deposit") !== "") {
        depositCents = parseMoneyCents(get("deposit"));
        if (depositCents === null) problems.push(`deposit "${get("deposit")}" is not an amount`);
      }
    }

    if (problems.length) errors.push(`Line ${line}: ${problems.join("; ")}.`);
    else rows.push({ line, unit, tenant, areaSqFt: areaSqFt!, rateCents, rentCents, leaseStart, leaseEnd, depositCents });
  }

  if (errors.length) {
    const shown = errors.slice(0, 20);
    if (errors.length > 20) shown.push(`…and ${errors.length - 20} more problems.`);
    return { ok: false, errors: shown };
  }
  return { ok: true, rows };
}

// ---------- Flags ----------

export type FlagType = "expired" | "ending-soon" | "rent-mismatch" | "missing-deposit" | "duplicate-unit";

export const FLAG_LABEL: Record<FlagType, string> = {
  expired: "Lease expired",
  "ending-soon": "Ending within 90 days",
  "rent-mismatch": "Rent doesn't match",
  "missing-deposit": "Missing deposit",
  "duplicate-unit": "Unit listed twice",
};

export interface Flag {
  id: string;
  line: number;
  unit: string;
  tenant: string;
  type: FlagType;
  reason: string;
}

export function checkRows(rows: RentRow[], asOf: string): Flag[] {
  const flags: Flag[] = [];
  const add = (r: RentRow, type: FlagType, reason: string) =>
    flags.push({ id: `${r.line}-${type}`, line: r.line, unit: r.unit, tenant: r.tenant, type, reason });

  const linesByUnit = new Map<string, number[]>();
  for (const r of rows) linesByUnit.set(unitKey(r.unit), [...(linesByUnit.get(unitKey(r.unit)) ?? []), r.line]);

  for (const r of rows) {
    const sameUnit = linesByUnit.get(unitKey(r.unit))!;
    if (sameUnit.length > 1) {
      add(r, "duplicate-unit", `Unit ${r.unit} is listed ${sameUnit.length} times (lines ${sameUnit.join(" and ")}). Only one lease can hold a unit.`);
    }
    if (isVacant(r)) continue;

    const daysLeft = daysBetween(asOf, r.leaseEnd!);
    if (daysLeft < 0) {
      const ago = -daysLeft;
      add(r, "expired", `Lease ended ${formatDate(r.leaseEnd!)}, ${ago} day${ago === 1 ? "" : "s"} before the as-of date, but the tenant is still listed.`);
    } else if (daysLeft <= ENDING_SOON_DAYS) {
      add(r, "ending-soon", `Lease ends ${formatDate(r.leaseEnd!)}, ${daysLeft === 0 ? "today" : `in ${daysLeft} day${daysLeft === 1 ? "" : "s"}`}.`);
    }

    const expected = expectedRentCents(r.areaSqFt, r.rateCents!);
    const diff = r.rentCents! - expected;
    if (Math.abs(diff) > RENT_TOLERANCE_CENTS) {
      add(
        r,
        "rent-mismatch",
        `Monthly rent is ${money(r.rentCents!)}, but ${sqft(r.areaSqFt)} × ${money(r.rateCents!)} a year ÷ 12 = ${money(expected)}. ${diff < 0 ? "Short" : "Over"} by ${money(Math.abs(diff))}.`,
      );
    }

    if (!r.depositCents) add(r, "missing-deposit", r.depositCents === 0 ? "Deposit is recorded as $0.00." : "No security deposit is recorded.");
  }
  return flags.sort((a, b) => a.line - b.line);
}

// ---------- Summary ----------

export interface Summary {
  units: number;
  tenants: number;
  totalAreaSqFt: number;
  occupiedAreaSqFt: number;
  /** Percent, one decimal place. */
  occupancyPct: number;
  totalMonthlyRentCents: number;
  endingByYear: { year: number; leases: number; areaSqFt: number }[];
}

const isCurrent = (r: RentRow, asOf: string) =>
  !isVacant(r) && toDay(r.leaseStart!)! <= toDay(asOf)! && toDay(r.leaseEnd!)! >= toDay(asOf)!;

/**
 * Totals count each unit once. If a unit is listed twice, the first current lease for it is used,
 * so a duplicate line never doubles the rent or the occupied area.
 */
export function summarize(rows: RentRow[], asOf: string): Summary {
  const firstByUnit = new Map<string, RentRow>();
  const currentByUnit = new Map<string, RentRow>();
  for (const r of rows) {
    const k = unitKey(r.unit);
    if (!firstByUnit.has(k)) firstByUnit.set(k, r);
    if (!currentByUnit.has(k) && isCurrent(r, asOf)) currentByUnit.set(k, r);
  }
  const totalAreaSqFt = [...firstByUnit.values()].reduce((s, r) => s + r.areaSqFt, 0);
  const current = [...currentByUnit.values()];
  const occupiedAreaSqFt = current.reduce((s, r) => s + r.areaSqFt, 0);

  const byYear = new Map<number, { leases: number; areaSqFt: number }>();
  for (const r of current) {
    const y = yearOf(r.leaseEnd!);
    const v = byYear.get(y) ?? { leases: 0, areaSqFt: 0 };
    byYear.set(y, { leases: v.leases + 1, areaSqFt: v.areaSqFt + r.areaSqFt });
  }

  return {
    units: firstByUnit.size,
    tenants: rows.filter((r) => !isVacant(r)).length,
    totalAreaSqFt,
    occupiedAreaSqFt,
    occupancyPct: totalAreaSqFt ? Math.round((occupiedAreaSqFt / totalAreaSqFt) * 1000) / 10 : 0,
    totalMonthlyRentCents: current.reduce((s, r) => s + r.rentCents!, 0),
    endingByYear: [...byYear.entries()].sort(([a], [b]) => a - b).map(([year, v]) => ({ year, ...v })),
  };
}

// ---------- Sample data ----------

/** An invented 13-unit building (14 lines: unit 203 is listed twice). Dates are set relative to `asOf` so the sample always shows each kind of flag. */
export function sampleCsv(asOf: string): string {
  const d = (days: number) => addDays(asOf, days);
  const rows: (string | number)[][] = [
    [...COLUMNS],
    ["101", "Alder & Finch Design", 1200, "30.00", "3000.00", d(-700), d(400), "6000.00"],
    ["102", "Northgate Tutoring", 950, "28.00", "2216.67", d(-300), d(30), "4433.34"],
    ["103", "", 1100, "", "", "", "", ""],
    ["104", "Pine Street Bakery", 1400, "32.00", "3733.33", d(-1000), d(-20), "7466.66"],
    ["201", "Harbor Light Physio", 1050, "29.50", "2581.25", d(-500), d(600), "5162.50"],
    ["202", "Quarry Hill Legal", 1300, "31.00", "3158.33", d(-200), d(900), "6716.66"],
    ["203", "Copperleaf Studio", 800, "27.00", "1800.00", d(-400), d(75), "3600.00"],
    ["203", "Meridian Print Co", 800, "27.00", "1800.00", d(-100), d(1000), "3600.00"],
    ["204", "Wren Accounting", 1000, "30.00", "2500.00", d(-250), d(500), ""],
    ["301", "Bluestem Yoga", 1600, "26.00", "3466.67", d(-800), d(1200), "6933.34"],
    ["302", "Fieldnote Software", 2000, "33.00", "5500.00", d(-150), d(1500), "11000.00"],
    ["303", "", 900, "", "", "", "", ""],
    ["304", "Tidewater Insurance Agency", 1250, "30.50", "3177.08", d(-600), d(300), "6354.16"],
    ["401", "Granary Architects", 2400, "34.00", "6800.00", d(-365), d(1800), "13600.00"],
  ];
  return toCsv(rows);
}

/** The date the sample rent roll is checked against. Fixed, so every visitor sees the same flags. */
export const SAMPLE_AS_OF = "2026-12-17";

export const SAMPLE_BUILDING = "Larkspur Commons, an invented 13-unit office building";
