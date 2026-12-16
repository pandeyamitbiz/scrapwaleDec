# Landing: dark-theme contrast (2026-12-16)
Status: deployed to scrapwale.tech 2026-12-16 and verified. Uncommitted (`landing/` is untracked).
- Cause: visitor's OS dark theme flips backgrounds, but headings used `--color-secondary` (stays dark teal).
- Fix: `@media (prefers-color-scheme:dark)` block at the end of `landing/src/styles/global.css`. Don't change `--color-secondary`; admin-crm uses it as a background.
- Any new fixed dark colour used as text in landing needs a line in that block.
- Checked: all 10 pages en + hi and 404, dark and light, contrast sweep.
- Open: admin-crm `.btn.danger` is white on light red in dark theme (low contrast), not fixed.
- Deploy: copy `landing/dist/*` over `/var/www/landing` (no wipe). No `.env` needed; defaults point at scrapwale.tech.
