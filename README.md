# YKpchelper

Beginner-friendly PC part picker for the UK: search every part, choose new or used, and get plain-English compatibility checks.

Plain Node.js (22+), no dependencies. `npm test` runs the tests.

## How prices and parts get in

`npm run update` builds `data/catalog.json` from:

| Source | What it gives | Needs |
|---|---|---|
| eBay Browse API | Used price ranges (middle half of UK listings) and the cheapest listings, plus new eBay prices. Also finds older parts people are selling. | `EBAY_CLIENT_ID`, `EBAY_CLIENT_SECRET` from a free eBay developer account (Production keys) |
| Awin product feeds | Live new prices and stock from Overclockers UK, Scan and other shops you join | `AWIN_FEED_URLS`: Create-a-Feed download links, CSV + gzip |
| `data/*.json` | Hand-checked parts with exact sizes (cases, coolers) | nothing |

Specs are worked out from product titles (`updater/specs.js`): CPU socket and memory from the model number (Intel 4th gen to Core Ultra 200S Plus, Ryzen 1000 to 9000 incl. 9850X3D), GPU chip and power, RAM type/size/speed, motherboard chipset/size, PSU wattage, SSD size. Unknown values stay empty and the checker says "couldn't check" rather than guessing.

Without keys the site still works: every part is searchable, prices show as "no live price yet".

## Running it online for free

`.github/workflows/update-prices.yml` refreshes prices every 6 hours and commits them. Cloudflare Pages (free, works with private repos) serves the site and redeploys on each commit. Put the keys above in the repo's Actions secrets.

## Files

- `index.html`, `site/` the website. `src/compatibility.js` the rules. `src/budget.js` budget build picker.
- `updater/` price and catalogue updater. `data/bundle.js` is generated so the site also opens straight from disk.
- `data/sample-prices.json` only used by tests.

## AI assistant

The Assistant page calls `/api/assistant` (`functions/api/assistant.js`, a Cloudflare Pages Function).
It uses Claude (`claude-haiku-5-5`) when the `ANTHROPIC_API_KEY` secret is set in the Pages project,
otherwise Workers AI if an `AI` binding exists, otherwise the browser falls back to the built-in rules.
Secrets only take effect after a new deployment.
The key value must be the bare key (starts `sk-ant-api03-`, about 108 characters), saved as a Secret under Production.
If the assistant answers from rules only, `POST /api/assistant` returns `{"error":"bad-key"}` when the key is rejected.
