# How IRS Migration 2023–2024 is built

A static explainer page: two HTML pages, one stylesheet, two scripts and one data file. No framework and no
bundler. Everything runs in the browser.

## Runtime

| Piece | What it uses |
|---|---|
| Charts | **d3 7.9.0** (cdnjs, pinned with an SRI hash): scales, symbols and selections drawing SVG |
| Data | `data.js`: 448 rows from the IRS gross migration file, inlined as arrays |
| Colors | CSS custom properties, so charts follow the light or dark theme |
| State | `URLSearchParams` and `history.replaceState`: every control lives in the address |

Dev only: Node's built-in test runner, Playwright + axe-core (browser and accessibility tests), Python 3
(`scripts/extract.py`, no dependencies).

## Files

```
index.html          the page: headline, then all-state views (overview, by income, by age), a pick-a-group
                    comparison and one state up close; pickers that change a whole section sit in its
                    heading, a chart's own controls sit in its card
help.html           notes: how to read each measure, what the data covers, the source
style.css           both pages' styles and theme tokens
data.js             IRS_COLUMNS and IRS_ROWS: 8 states × 8 AGI classes × 7 age groups (generated)
migration.js        pure: flows() (nets, dollars, rates, ratios), stateTotals(), takeaway(), number
                    formats, readState()/writeState() for the URL
app.js              draws with d3: diverging bars, stacked bars, the age × income grid, tables, tooltips;
                    wires the controls to the URL
scripts/extract.py  downloads 2324inmigall.csv and writes data.js
tests/              migration.test.js (data, logic, headline, formats, URL), page.test.js
e2e/                smoke, main flows (controls, URL, tooltips, hints, phone width), axe on both pages
```

## How it fits together

```mermaid
flowchart LR
  IRS[IRS 2324inmigall.csv] --> X[scripts/extract.py] --> D[data.js]
  D --> F[migration.js flows]
  F --> T[stateTotals] --> H[takeaway: headline]
  F --> A[app.js]
  T --> A
  U[URL ?ov=…&st=…] <--> A
  A --> SVG[SVG charts + tables]
```

## Core techniques

- **One shape for every chart.** Moves in are bars above zero, moves out below, and the net a diamond. The same
  `diverge()` draws the state overview, the group comparison (with dashed state-average marks) and the 16
  small multiples; `stack()` stacks income brackets inside each age column; `heat()` shades each age × income
  cell by its distance from zero (or 1.00× for ratios).
- **Rates use the group's own 2023 base**: returns that didn't move + moved within the state + moved out
  (the IRS `nonmig`, `samest` and `outflow` columns). "Leaves vs. state average" divides a group's departure rate
  by its state's.
- **Income is 2024 AGI** (`y2_agi` columns), in thousands of dollars in the file, dollars on the page.
- **The headline is computed**, not typed: `takeaway()` picks the biggest gain and loss and Massachusetts'
  numbers, and a test pins its exact text.
- **Hints say what's divided by what.** Measure buttons and the % table headers carry `data-tip`; one shared
  `#hint` element shows it on mouse hover, keyboard focus (wired with `aria-describedby`) or a tap, which
  phones need since they can't hover. A tap hint hides after four seconds.
- **Labels measured before layout.** Axis widths come from measuring tick text; x labels rotate when they would
  collide, so charts fit from phone width up. Charts redraw on a width change.

## Testing and deploy

- `npm test`: Node's test runner. Pins Massachusetts' totals to the IRS file, checks that brackets and age
  groups add up to every state's total, checks the rates, the 100% cell shares, the headline text, number
  formats and URL round trips.
- `npm run test:e2e`: Playwright at desktop and phone size, with axe on both pages.
- Pushing to `main` runs both in GitHub Actions (the shared workflow in
  [csciuto/app-template](https://github.com/csciuto/app-template)); only if they pass is the site stamped with
  a version and published to GitHub Pages.

## Known limits

- One year pair (2023 → 2024) and eight states. Adding states means editing `STATES` in `scripts/extract.py`
  and `migration.js`, and the tests' counts.
- The IRS top bracket is $200K+; millionaires can't be separated out.
- The gross file leaves out international moves and negative-AGI returns, so totals differ a little from the
  state-to-state files.
- Started as a Claude dashboard artifact; this repo is the standalone version.
