# IRS Migration 2023–2024

**Live:** [corey.sciu.to/irs-migration](https://corey.sciu.to/irs-migration/)

How it's built: [ARCHITECTURE.md](ARCHITECTURE.md).

Who moved in and out of Massachusetts and seven comparison states from 2023 to 2024, by income and age, from IRS tax returns.

Built with [Claude Code](https://claude.com/claude-code).

## Development

No build step: plain HTML, CSS and JavaScript. Each push to `main` runs the tests in GitHub Actions and, if they
pass, publishes to GitHub Pages with a version stamp.

```bash
npm run serve                                     # http://localhost:8090
npm install && npx playwright install chromium   # first time only
npm test                                          # unit tests (node --test)
npm run test:e2e                                  # browser tests, desktop and phone, with accessibility checks
npm run screenshot                                # refreshes preview.png, used for link previews
```
