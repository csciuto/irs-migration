# How Interstate Migration is built

A static page: two HTML pages, one stylesheet, two scripts and one data file. No framework and no bundler.
Everything runs in the browser.

## Runtime

| Piece | What it uses |
|---|---|
| Treemaps | **d3 7.9.0** (cdnjs, pinned with an SRI hash): `d3.hierarchy`, `d3.treemap` with `treemapResquarify`, selections drawing SVG |
| Data | `data.js`: 2,856 rows (51 states × 8 AGI classes × 7 age groups) from the IRS gross migration file, inlined as arrays (~260 KB) |
| Colors | CSS custom properties for the theme; a fixed hue per block, shaded per cell with a CSS `brightness()` filter; the change view interpolates from a neutral to the theme's blue or orange |
| State | `URLSearchParams` and `history.replaceState`: states, view, size, blocks and zoom live in the address |

Dev only: Node's built-in test runner, Playwright + axe-core (browser and accessibility tests), Python 3
(`scripts/extract.py`, no dependencies).

## Files

```
index.html          the page: the states strip (circles to scale, add/remove), controls (Year, Change and Trend, Size by, Blocks),
                    legend, one card per state
help.html           notes: how to read the views, what the data covers, the source
style.css           both pages' styles and theme tokens
data.js             IRS_YEARS, IRS_COLUMNS and IRS_ROWS, per file: base, in, out (generated)
migration.js        pure: indexRows() lookup, MEASURES (base, moves in/out per file), YEARS, PERIODS,
                    periodOf()/yearOf(), at()/movedIn()/movedOut()/net()/rate() over a period,
                    avgIncome() (left / arrived / stayed), tableRows()/toCSV() for the numbers,
                    scaleMax() for the change colors, number formats, readState()/writeState()
app.js              draws the treemaps and the Trend line charts, tooltips, button hints, zoom (click, Enter, tap-tap), add/remove states
scripts/extract.py  downloads the five *inmigall.csv files (2019–20 to 2023–24) and writes data.js
tests/              migration.test.js (data, measures, formats, URL), page.test.js
e2e/                smoke, main flows (views, sizes, add/remove, zoom, keyboard, links, tooltips, phone), axe
```

## How it fits together

```mermaid
flowchart LR
  IRS[IRS 2324inmigall.csv] --> X[scripts/extract.py] --> D[data.js]
  D --> I[migration.js indexRows]
  I --> M[MEASURES: base, in, out per year]
  M --> A[app.js layout + draw]
  U[URL ?s=MA,FL&view=…] <--> A
  A --> SVG[one SVG treemap per state]
```

## Core techniques

- **One box per state, all the same size.** Each state's treemap fills the same area, so states compare by makeup,
  not population. Blocks are age groups (or income bands) and cells are the other dimension.
- **A strip for real size.** The row of state pills at the top puts a circle for each state side by side, its
  area the state's total people or income, scaled to the largest state (California); zoomed in, an inner circle is
  the group. Pills also remove a state (×), jump to its card, and end with "+ Add a state".
- **Years and changes.** Each IRS file counts only returns filed in both of its years. data.js keeps, per file
  (named by its first year), the first-year size (the IRS `nonmig` + `samest` + `outflow` columns), moves in and
  moves out. 2019–2023 are those first-year sizes; 2024 is 2023 + moves in − moves out. Income is each file's
  `y2_agi` columns (the second-year returns). Each change view is exactly one file, so end = start + in − out
  (`after()`), and colors each cell by net ÷ its first-year size.
- **No multi-year changes.** Files are different sets of returns, sorted by that year's age and income (fixed-dollar
  bands that raises and inflation push people across), so a file's end isn't the next file's start and adding
  files up would mix moving with everything else. Only change views measure moving.
- **Trend.** A line chart per state in place of the treemap: x is the five files, y is each year's net ÷ that
  year's group (`series()`), one line per block plus the bold total; zoomed in, one per cell plus the group. One
  y-scale for every card (the largest |rate| on screen). A wide invisible stroke per line takes hover (nearest
  year), tap and click; block lines are focusable buttons that zoom. Its Numbers table is lines × years, and its
  CSV is every cell for every year with a Years column (`tableColumns(null)`).
- **Under 10 returns.** The gross file publishes any count under 10 as 0 (those returns go into another AGI class
  in the same age group and state). `hidden()` flags a 0 moved-in, moved-out or base; tooltips say "under 10
  returns", tables show "<10" and mark the net ≈, Trend draws a hollow point, and a 0 base gives no rate (NaN, shown
  "—", skipped by the scales and lines). The CSV keeps the published 0s.
- **Pills in a year view** show the change starting that year (2024: 2023–24), and name it (’19–20); the Numbers
  tables and CSV follow the same file.
- **Boxes stay put between years.** The layout is computed for 2023 and then re-run with the shown year's values through
  `treemapResquarify`, which keeps the arrangement and only resizes, so flipping years shows how small the change is.
- **Shared color scale.** The darkest change shade is the 90th percentile of |change| among the boxes on screen,
  capped at 6%, so a few tiny cells don't wash out the rest; the legend prints the value.
- **Labels that fit.** Each cell tries name, number and share (or net and %) as three lines and keeps only lines
  that fit; block headings fall back from full name with value, to short name, to nothing.
- **Zoom everywhere at once.** Clicking a block (or Enter on it, or a second tap on a phone) sets `zoom` for every
  card, so the same group is compared across states. Block rects are focusable buttons.
- **The numbers.** A closed `<details>` under the treemaps holds one table per chosen state (56 rows: every age ×
  income cell plus totals) for screen readers and anyone who wants the figures; Download CSV builds the same rows
  in the browser (a `Blob` link), so there is no file to keep in sync.
- **Touch.** A first tap shows a box's numbers; a second tap on the same box zooms.

## Testing and deploy

- `npm test`: Node's test runner. Pins Massachusetts' totals to the IRS file, checks that every state's income
  bands and age groups add up to its total, checks 2024 and each year's change, the color scale, number formats and URL
  round trips.
- `npm run test:e2e`: Playwright at desktop and phone size, with axe on both pages.
- Pushing to `main` runs both in GitHub Actions (the shared workflow in
  [csciuto/app-template](https://github.com/csciuto/app-template)); only if they pass is the site stamped with
  a version and published to GitHub Pages.

## Known limits

- Only returns filed in both years of each file: deaths, first-time filers and people who stopped filing are left
  out, and each file's set differs (2020–21 matched notably fewer). Income isn't adjusted for inflation, and the
  bands are fixed dollar amounts, so comparing year views mixes moving with raises, inflation and aging. Only the
  totals per cell exist, so neither can be corrected.
- The IRS top band is $200K+; millionaires can't be separated out.
- A state's moves in and out include moves to and from outside the 50 states (abroad, Puerto Rico, military
  addresses overseas): about 3% of moves out and 2% of moves in, per the IRS state-to-state files. The gross file
  can't separate them. Negative-AGI returns are left out.
- Narrow cells can't fit a label; their numbers are in the tooltip.
