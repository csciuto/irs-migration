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
index.html          the page: the states strip (circles to scale, add/remove), controls (View, Size by, Blocks),
                    legend, one card per state
help.html           notes: how to read the views, what the data covers, the source
style.css           both pages' styles and theme tokens
data.js             IRS_COLUMNS and IRS_ROWS (generated)
migration.js        pure: indexRows() lookup, MEASURES (2023 base, moves in/out), at()/net()/rate(),
                    avgIncome() (left / arrived / stayed), tableRows()/toCSV() for the numbers,
                    scaleMax() for the change colors, number formats, readState()/writeState()
app.js              draws the treemaps, tooltips, button hints, zoom (click, Enter, tap-tap), add/remove states
scripts/extract.py  downloads 2324inmigall.csv and writes data.js
tests/              migration.test.js (data, measures, formats, URL), page.test.js
e2e/                smoke, main flows (views, sizes, add/remove, zoom, keyboard, links, tooltips, phone), axe
```

## How it fits together

```mermaid
flowchart LR
  IRS[IRS 2324inmigall.csv] --> X[scripts/extract.py] --> D[data.js]
  D --> I[migration.js indexRows]
  I --> M[MEASURES: 2023 base, in, out]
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
- **2023, 2024, change.** The IRS file counts only returns filed in both years. A cell's 2023 size is those that
  stayed, moved within the state or left (the IRS `nonmig`, `samest` and `outflow` columns); 2024 is the same
  returns by where they filed in 2024, which is 2023 + moves in − moves out. Income is the `y2_agi` columns (2024
  returns, 2023 tax year) in both views. The change view keeps the 2023 layout and colors each cell by net ÷ its
  2023 size.
- **Boxes stay put between years.** The layout is computed for 2023 and then re-run with 2024 values through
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
  bands and age groups add up to its total, checks 2024 and the change, the color scale, number formats and URL
  round trips.
- `npm run test:e2e`: Playwright at desktop and phone size, with axe on both pages.
- Pushing to `main` runs both in GitHub Actions (the shared workflow in
  [csciuto/app-template](https://github.com/csciuto/app-template)); only if they pass is the site stamped with
  a version and published to GitHub Pages.

## Known limits

- One year pair (2023 → 2024), and only returns filed in both years: deaths, first-time filers and people who
  stopped filing are in neither year.
- The IRS top band is $200K+; millionaires can't be separated out.
- A state's moves in and out include moves to and from outside the 50 states (abroad, Puerto Rico, military
  addresses overseas): about 3% of moves out and 2% of moves in, per the IRS state-to-state files. The gross file
  can't separate them. Negative-AGI returns are left out.
- Narrow cells can't fit a label; their numbers are in the tooltip.
