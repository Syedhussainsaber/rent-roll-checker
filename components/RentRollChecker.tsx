"use client";

import { useId, useRef, useState } from "react";
import { toDay } from "@/lib/dates.ts";
import { checkFile, readRentRoll, SAMPLE_AS_OF, SAMPLE_BUILDING, sampleCsv, type RentRow } from "@/lib/rentroll.ts";
import { downloadText } from "@/lib/download.ts";
import Workspace from "./Workspace";

// The sample has a fixed as-of date, so the server can render the finished page (no layout shift).
// An uploaded file switches to today in the visitor's own time zone.
function localToday() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

const sample = readRentRoll(sampleCsv(SAMPLE_AS_OF));
const SAMPLE: { id: number; name: string; rows: RentRow[] } = { id: 0, name: SAMPLE_BUILDING, rows: sample.ok ? sample.rows : [] };

interface Dataset {
  id: number;
  name: string;
  rows: RentRow[];
}

const button =
  "inline-flex min-h-11 cursor-pointer items-center justify-center rounded-md border px-4 py-2 text-sm font-semibold transition-colors";

export default function RentRollChecker() {
  const [uploaded, setUploaded] = useState<Dataset | null>(null);
  const [asOfInput, setAsOf] = useState(SAMPLE_AS_OF);
  const [problem, setProblem] = useState<{ file: string; errors: string[] } | null>(null);
  const [reading, setReading] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const errorBox = useRef<HTMLDivElement>(null);
  const asOfId = useId();

  // While a date is half-typed, keep checking against the last full date.
  const [lastGood, setLastGood] = useState(SAMPLE_AS_OF);
  const asOf = toDay(asOfInput) !== null ? asOfInput : lastGood;
  if (asOf !== lastGood) setLastGood(asOf);
  const data: Dataset = uploaded ?? SAMPLE;

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // lets the same file be chosen again after fixing it
    if (!file) return;
    const fail = (errors: string[]) => {
      setProblem({ file: file.name, errors });
      requestAnimationFrame(() => errorBox.current?.focus());
    };
    const early = checkFile(file.name, file.size);
    if (early) return fail([early]);
    setReading(true);
    try {
      const result = readRentRoll(await file.text());
      if (!result.ok) return fail(result.errors);
      setProblem(null);
      setUploaded({ id: Date.now(), name: file.name, rows: result.rows });
      setAsOf(localToday());
    } catch {
      fail(["The file could not be read. Check that it is a plain-text CSV file."]);
    } finally {
      setReading(false);
    }
  }

  return (
    <div className="mt-8 space-y-8">
      <section aria-labelledby="data-title" className="rounded-lg border border-line bg-card p-4 sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h2 id="data-title" className="text-lg font-bold">
              Rent roll
            </h2>
            <p className="mt-1 text-sm text-ink-soft">
              Showing: <span className="font-semibold text-ink">{data.name}</span> ({data.rows.length} lines)
            </p>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex flex-col gap-1">
              <label htmlFor={asOfId} className="text-sm font-semibold">
                As of
              </label>
              <input
                id={asOfId}
                type="date"
                value={asOfInput}
                onChange={(e) => setAsOf(e.target.value)}
                className="num min-h-11 rounded-md border border-line bg-paper px-3 text-sm"
              />
            </div>
            <button type="button" onClick={() => fileInput.current?.click()} disabled={reading} className={`${button} border-teal bg-teal text-white hover:bg-teal/90`}>
              {reading ? "Reading…" : "Upload CSV"}
            </button>
            <input ref={fileInput} type="file" accept=".csv,text/csv" onChange={onFile} className="sr-only" tabIndex={-1} aria-hidden="true" />
            <button type="button" onClick={() => downloadText("sample-rent-roll.csv", sampleCsv(SAMPLE_AS_OF))} className={`${button} border-line bg-card hover:bg-paper`}>
              Download sample CSV
            </button>
            {uploaded && (
              <button
                type="button"
                onClick={() => {
                  setUploaded(null);
                  setProblem(null);
                  setAsOf(SAMPLE_AS_OF);
                }}
                className={`${button} border-line bg-card hover:bg-paper`}
              >
                Back to sample
              </button>
            )}
          </div>
        </div>
        <p className="mt-3 text-xs text-ink-soft">
          CSV columns: unit, tenant, area_sqft, annual_rate_per_sqft, monthly_rent, lease_start, lease_end, deposit. Dates as YYYY-MM-DD. Leave tenant
          blank for a vacant unit. Up to 1 MB. Files stay in your browser.
        </p>

        {problem && (
          <div ref={errorBox} tabIndex={-1} role="alert" className="mt-4 rounded-md border border-bad/40 bg-bad-soft p-4 text-sm text-bad">
            <p className="font-bold">
              &ldquo;{problem.file}&rdquo; was not loaded. {uploaded ? "Still showing the previous file." : "Still showing the sample."}
            </p>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              {problem.errors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <Workspace key={data.id} rows={data.rows} asOf={asOf} />
    </div>
  );
}
