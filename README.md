# Rent Roll Checker (sample)

A sample tool for commercial real estate analysts. It checks a rent roll and explains every problem it finds.
**The building, tenants and figures are made up.**

## What it does

- Opens with an invented 13-unit office building, checked as of Dec 17, 2026. The rent roll has 14 lines: 12 tenant lines (unit 203 is listed twice, on purpose) and 2 vacant units.
- Upload your own CSV, or download the sample CSV to see the format.
- Flags five problems, each with a plain reason:

  | Flag | Rule |
  |---|---|
  | Lease expired | Lease end is before the as-of date, but a tenant is still listed |
  | Ending within 90 days | Lease ends between the as-of date and 90 days after it |
  | Rent doesn't match | Monthly rent differs from area × yearly rate ÷ 12 by more than $1 |
  | Missing deposit | Deposit is blank or $0 |
  | Unit listed twice | The same unit appears on more than one line (case and spaces ignored) |

- Shows total monthly rent, occupancy % and a chart of leases ending by year.
- Approve or hold each flag (a hold needs a reason), with step-by-step undo.
- Export the review as CSV.

## How the figures are worked out

- **Money is kept in whole cents**, so totals never pick up floating-point errors.
- **A current lease** has started on or before the as-of date and ends on or after it.
- **Total monthly rent** is the sum of current leases.
- **Occupancy** is current leased area ÷ total area, to one decimal place.
- **A unit listed twice is counted once**, using its first current lease, so a duplicate never doubles the rent or the area.
- **Dates are handled as whole days**, so time zones can't move a lease end by a day.

## CSV format

```
unit,tenant,area_sqft,annual_rate_per_sqft,monthly_rent,lease_start,lease_end,deposit
101,Alder & Finch Design,1200,30.00,3000.00,2025-01-16,2028-01-21,6000.00
103,,1100,,,,,
```

- Leave `tenant` blank for a vacant unit.
- Dates are `YYYY-MM-DD`.
- Amounts may include `$` and thousands commas.
- Columns can be in any order.

Bad files are refused with a reason. That covers:
- a file that isn't CSV, is empty, or is over 1 MB;
- missing columns;
- rows with the wrong number of values;
- numbers or dates that don't parse, or impossible dates such as 2027-02-29;
- a lease that ends before it starts;
- broken quotes.

Each row problem gives its line number.

## Privacy

Files are read in the browser with `File.text()` and never leave the device. There is no server code and no database.
Exported text that starts with `=`, `+`, `-` or `@` gets a leading `'`, so a spreadsheet won't run it as a formula.

## Not included

There is no AI or machine learning in this tool. Every flag comes from the fixed rules above.

## Tests

```bash
npm install
npm test
```

There are 39 tests, run with Node's built-in test runner. They cover:
- every flag, including its edges: exactly 90 days, today, 91 days, and $1 of rounding;
- every summary figure;
- the CSV reader and each of its error messages;
- approve, hold and undo;
- the export.

## Stack

Next.js (App Router), TypeScript and Tailwind CSS.

Sample by Syed Hussain Saber.
