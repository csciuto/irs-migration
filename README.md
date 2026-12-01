# Interstate Migration

IRS tax returns, 2023 → 2024.

**Live:** [corey.sciu.to/irs-migration](https://corey.sciu.to/irs-migration/)

Built with [Claude Code](https://claude.com/claude-code).

How it's built: [ARCHITECTURE.md](ARCHITECTURE.md).

Treemaps of who lives in each state, by age and income, and what moving between states changed from 2023 to
2024, from the IRS Statistics of Income
[gross migration file](https://www.irs.gov/statistics/soi-tax-stats-migration-data-2023-2024). Pick any states
(all 50 and DC) to see side by side; switch between 2023, 2024 and the change; size by people or income; click a
block to zoom every state into the same age group or income band.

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
