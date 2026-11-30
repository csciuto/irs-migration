# IRS Migration 2023–2024

**Live:** [corey.sciu.to/irs-migration](https://corey.sciu.to/irs-migration/)

Built with [Claude Code](https://claude.com/claude-code).

How it's built: [ARCHITECTURE.md](ARCHITECTURE.md).

Who moved in and out of Massachusetts and seven comparison states (NH, FL, NY, CA, TX, IL, NC) from 2023 to 2024,
by income and age, from the IRS Statistics of Income
[gross migration file](https://www.irs.gov/statistics/soi-tax-stats-migration-data-2023-2024). Moves in, moves
out and the net, as returns, people, income (AGI) or a share of each group's filers; which age and income groups
leave faster than their state's average filer; and every age × income cell for one state.

## Development

No build step: plain HTML, CSS and JavaScript, with d3 from a CDN. Each push to `main` runs the tests in GitHub
Actions and, if they pass, publishes to GitHub Pages with a version stamp.

```bash
npm run serve                                     # http://localhost:8090
npm install && npx playwright install chromium   # first time only
npm test                                          # unit tests (node --test)
npm run test:e2e                                  # browser tests, desktop and phone, with accessibility checks
npm run screenshot                                # refreshes preview.png, used for link previews
npm run data                                      # re-downloads the IRS file and rewrites data.js
```

Data: IRS Statistics of Income, U.S. Population Migration Data, 2023–2024 (public domain).
