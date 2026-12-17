"use client";

import { useMemo, useReducer, useRef, useState } from "react";
import { formatDate } from "@/lib/dates.ts";
import { checkRows, FLAG_LABEL, money, sqft, summarize, isVacant, type Flag, type FlagType, type RentRow } from "@/lib/rentroll.ts";
import { counts, emptyReview, exportCsv, HOLD_REASONS, reviewReducer, type Decision } from "@/lib/review.ts";
import { downloadText } from "@/lib/download.ts";

const FLAG_TONE: Record<FlagType, string> = {
  expired: "bg-bad-soft text-bad",
  "rent-mismatch": "bg-bad-soft text-bad",
  "duplicate-unit": "bg-bad-soft text-bad",
  "ending-soon": "bg-warn-soft text-warn",
  "missing-deposit": "bg-warn-soft text-warn",
};

const button =
  "inline-flex min-h-11 cursor-pointer items-center justify-center rounded-md border px-4 py-2 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50";

export default function Workspace({ rows, asOf }: { rows: RentRow[]; asOf: string }) {
  const flags = useMemo(() => checkRows(rows, asOf), [rows, asOf]);
  const summary = useMemo(() => summarize(rows, asOf), [rows, asOf]);
  const [review, dispatch] = useReducer(reviewReducer, emptyReview);
  const [announcement, setAnnouncement] = useState("");
  const tally = counts(flags, review);
  const lastStep = review.history.at(-1);
  const flagsByLine = useMemo(() => {
    const m = new Map<number, Flag[]>();
    for (const f of flags) m.set(f.line, [...(m.get(f.line) ?? []), f]);
    return m;
  }, [flags]);

  const act = (action: Parameters<typeof dispatch>[0], message: string) => {
    dispatch(action);
    setAnnouncement(message);
  };

  return (
    <>
      <Summary summary={summary} flagCount={flags.length} />

      <section aria-labelledby="flags-title" className="rounded-lg border border-line bg-card p-4 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 id="flags-title" className="text-lg font-bold">
              Flags to review
            </h2>
            <p className="mt-1 text-sm text-ink-soft">
              <span className="num">{tally.total}</span> flags: <span className="num">{tally.approved}</span> approved,{" "}
              <span className="num">{tally.held}</span> held, <span className="num">{tally.open}</span> not reviewed.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              disabled={!lastStep}
              onClick={() => lastStep && act({ type: "undo" }, `Undone: ${lastStep.label}.`)}
              className={`${button} border-line bg-card hover:bg-paper`}
            >
              {lastStep ? `Undo: ${lastStep.label}` : "Undo"}
            </button>
            <button
              type="button"
              disabled={flags.length === 0}
              onClick={() => downloadText(`rent-roll-review-${asOf}.csv`, exportCsv(flags, review, asOf))}
              className={`${button} border-teal bg-teal text-white hover:bg-teal/90`}
            >
              Export results CSV
            </button>
          </div>
        </div>
        <p className="sr-only" role="status" aria-live="polite">
          {announcement}
        </p>

        {flags.length === 0 ? (
          <p className="mt-6 rounded-md bg-ok-soft p-4 text-sm font-semibold text-ok">No problems found as of {formatDate(asOf)}.</p>
        ) : (
          <ul className="mt-6 space-y-3">
            {flags.map((f) => (
              <FlagCard
                key={f.id}
                flag={f}
                decision={review.decisions[f.id]}
                onApprove={() => act({ type: "approve", flag: f }, `Approved unit ${f.unit}: ${FLAG_LABEL[f.type].toLowerCase()}.`)}
                onHold={(reason) => act({ type: "hold", flag: f, reason }, `Held unit ${f.unit}: ${FLAG_LABEL[f.type].toLowerCase()}. Reason: ${reason}.`)}
              />
            ))}
          </ul>
        )}
      </section>

      <RentRollTable rows={rows} flagsByLine={flagsByLine} />
    </>
  );
}

function Summary({ summary, flagCount }: { summary: ReturnType<typeof summarize>; flagCount: number }) {
  const most = Math.max(1, ...summary.endingByYear.map((y) => y.leases));
  return (
    <section aria-labelledby="summary-title" className="grid gap-4 lg:grid-cols-[1fr_1.2fr]">
      <h2 id="summary-title" className="sr-only">
        Summary
      </h2>
      <dl className="grid grid-cols-2 gap-4">
        <Stat label="Total monthly rent" value={money(summary.totalMonthlyRentCents)} note="Current leases only" wide />
        <Stat
          label="Occupancy"
          value={`${summary.occupancyPct.toFixed(1)}%`}
          note={`${summary.occupiedAreaSqFt.toLocaleString("en-US")} of ${sqft(summary.totalAreaSqFt)} leased`}
        />
        <Stat label="Flags" value={String(flagCount)} note={`${summary.units} unit${summary.units === 1 ? "" : "s"}, ${summary.tenants} tenant line${summary.tenants === 1 ? "" : "s"}`} />
      </dl>

      <figure className="rounded-lg border border-line bg-card p-4 sm:p-5">
        <figcaption className="font-bold">Leases ending by year</figcaption>
        <p className="mt-1 text-xs text-ink-soft">Current leases, by the year they end. Each unit counted once.</p>
        {summary.endingByYear.length === 0 ? (
          <p className="mt-4 text-sm text-ink-soft">No current leases.</p>
        ) : (
          <ul className="mt-4 space-y-2.5">
            {summary.endingByYear.map((y) => (
              <li key={y.year} className="grid grid-cols-[3rem_1fr] items-center gap-3 text-sm">
                <span className="num font-semibold">{y.year}</span>
                <span className="flex items-center gap-2">
                  <span aria-hidden="true" className="h-6 rounded-sm bg-teal" style={{ width: `${Math.max(6, (y.leases / most) * 70)}%` }} />
                  <span className="num whitespace-nowrap">
                    {y.leases} lease{y.leases === 1 ? "" : "s"}
                    <span className="text-ink-soft"> · {sqft(y.areaSqFt)}</span>
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </figure>
    </section>
  );
}

function Stat({ label, value, note, wide }: { label: string; value: string; note: string; wide?: boolean }) {
  return (
    <div className={`rounded-lg border border-line bg-card p-4 sm:p-5 ${wide ? "col-span-2" : ""}`}>
      <dt className="text-sm font-semibold text-ink-soft">{label}</dt>
      <dd className="num mt-1 text-2xl font-semibold sm:text-3xl">{value}</dd>
      <dd className="mt-1 text-xs text-ink-soft">{note}</dd>
    </div>
  );
}

function FlagCard({ flag, decision, onApprove, onHold }: { flag: Flag; decision?: Decision; onApprove: () => void; onHold: (reason: string) => void }) {
  const [reason, setReason] = useState(HOLD_REASONS[0]);
  const selectRef = useRef<HTMLSelectElement>(null);
  const status = decision?.status;
  return (
    <li className="rounded-md border border-line p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="num font-semibold">Unit {flag.unit}</span>
        <span className="text-sm text-ink-soft">{flag.tenant || "Vacant"}</span>
        <span className="text-xs text-ink-soft">· line {flag.line}</span>
        <span className={`rounded px-2 py-0.5 text-xs font-bold ${FLAG_TONE[flag.type]}`}>{FLAG_LABEL[flag.type]}</span>
        <span
          className={`ml-auto rounded px-2 py-0.5 text-xs font-bold ${
            status === "approved" ? "bg-ok-soft text-ok" : status === "held" ? "bg-warn-soft text-warn" : "bg-paper text-ink-soft"
          }`}
        >
          {status === "approved" ? "Approved" : status === "held" ? `Held: ${decision!.status === "held" && decision!.reason}` : "Not reviewed"}
        </span>
      </div>
      <p className="mt-2 text-sm">{flag.reason}</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onApprove}
          aria-pressed={status === "approved"}
          aria-label={`Approve: unit ${flag.unit}, ${FLAG_LABEL[flag.type].toLowerCase()}`}
          className={`${button} ${status === "approved" ? "border-ok bg-ok text-white" : "border-line bg-card hover:bg-paper"}`}
        >
          Approve
        </button>
        <label className="sr-only" htmlFor={`reason-${flag.id}`}>
          Hold reason for unit {flag.unit}, {FLAG_LABEL[flag.type].toLowerCase()}
        </label>
        <select
          id={`reason-${flag.id}`}
          ref={selectRef}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          className="min-h-11 max-w-full rounded-md border border-line bg-paper px-2 text-sm"
        >
          {HOLD_REASONS.map((r) => (
            <option key={r}>{r}</option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => onHold(reason)}
          aria-pressed={status === "held"}
          aria-label={`Hold: unit ${flag.unit}, ${FLAG_LABEL[flag.type].toLowerCase()}`}
          className={`${button} ${status === "held" ? "border-warn bg-warn text-white" : "border-line bg-card hover:bg-paper"}`}
        >
          Hold
        </button>
      </div>
    </li>
  );
}

function RentRollTable({ rows, flagsByLine }: { rows: RentRow[]; flagsByLine: Map<number, Flag[]> }) {
  const cell = "px-3 py-2 text-left whitespace-nowrap";
  return (
    <section aria-labelledby="table-title" className="rounded-lg border border-line bg-card p-4 sm:p-6">
      <h2 id="table-title" className="text-lg font-bold">
        All lines
      </h2>
      <p className="mt-1 text-sm text-ink-soft">Scroll sideways on a small screen. Flagged lines are shaded.</p>
      <div className="mt-4 overflow-x-auto rounded-md border border-line" tabIndex={0} role="region" aria-labelledby="table-title">
        <table className="w-full text-sm">
          <thead className="bg-paper text-xs text-ink-soft">
            <tr>
              {["Line", "Unit", "Tenant", "Area", "Rate / sq ft / yr", "Monthly rent", "Lease start", "Lease end", "Deposit", "Flags"].map((h) => (
                <th key={h} scope="col" className={`${cell} font-semibold`}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const f = flagsByLine.get(r.line) ?? [];
              return (
                <tr key={r.line} className={`border-t border-line ${f.length ? "bg-warn-soft/40" : ""}`}>
                  <td className={`${cell} num text-ink-soft`}>{r.line}</td>
                  <th scope="row" className={`${cell} num font-semibold`}>
                    {r.unit}
                  </th>
                  <td className={cell}>{isVacant(r) ? <span className="text-ink-soft">Vacant</span> : r.tenant}</td>
                  <td className={`${cell} num`}>{r.areaSqFt.toLocaleString("en-US")}</td>
                  <td className={`${cell} num`}>{r.rateCents === null ? "–" : money(r.rateCents)}</td>
                  <td className={`${cell} num`}>{r.rentCents === null ? "–" : money(r.rentCents)}</td>
                  <td className={`${cell} num`}>{r.leaseStart ?? "–"}</td>
                  <td className={`${cell} num`}>{r.leaseEnd ?? "–"}</td>
                  <td className={`${cell} num`}>{isVacant(r) ? "–" : r.depositCents ? money(r.depositCents) : <span className="text-warn">None</span>}</td>
                  <td className={cell}>{f.length ? f.map((x) => FLAG_LABEL[x.type]).join(", ") : <span className="text-ink-soft">None</span>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
