# Shared song meanings

The GitHub Pages app runs without this optional Worker. It sends only the provider track ID to the Worker when Song Info opens. The Worker fetches the track, removes repeated lines, and asks DeepSeek to interpret the lyrics. Songs over 6,000 unique characters use the beginning and ending.

The /lyrics route searches the public LyricPinyin Blogger feed for a Chinese title and optional singer. The Worker reads up to three matching posts, discards markup, and returns plain lyrics and attribution. These searches do not call DeepSeek. LyricPinyin post IDs use a p prefix to keep them separate from LRCLIB IDs.

## Search suggestions

On unresolved searches, /search accepts title and optional artist or pinyin initials. DeepSeek Flash receives only those fields. The global SEARCH_DAILY_LIMIT is 500 attempts per UTC day, independent of the meaning quota. A failed upstream call consumes a slot. Positive suggestions are shared for 30 days and unknown answers for one day in the same database as meanings. Only the Worker holds the key.

## Configuration

- Run `node worker.test.mjs` with Node 22.13 or later for offline tests.
- Set APP_ORIGIN to the exact site origin without a path or trailing slash. The intended origin is https://sing.clement.sg.
- From this directory, deploy with `npx wrangler@4 deploy` after Cloudflare sign-in. The first deployment has no DeepSeek key and returns an unavailable response for uncached tracks.
- Add DEEPSEEK_API_KEY as an encrypted Worker secret through Cloudflare, or enter it at the private prompt from `npx wrangler@4 secret put DEEPSEEK_API_KEY`. Never put it in the Pages files or Git.
- Set MEANING_ORIGIN in app.js to the HTTPS Worker origin, without a trailing slash. Update app, HTML and cache versions together when publishing.

One SQLite-backed Durable Object stores song meanings by provider ID for 365 days. An expired meaning remains available for 30 additional days if a refresh fails. The default song meaning limit is 500 uncached attempts per UTC day across all visitors, including upstream failures. Existing cached answers remain available after the quota is reached. The origin check is a browser restriction, not user authentication. Keep the global limit in place.

DeepSeek Flash uses the paid API balance of the site owner. Set DAILY_LIMIT or SEARCH_DAILY_LIMIT to 0 to disable new calls for that feature. When the search quota runs out, ordinary lyric searches still work.

## Shared lookups

The /artist route checks paired localized Apple credits. It starts with a server-only index of 523 verified recordings and pauses new upstream requests for one hour per object instance after a 403 or 429. If the Worker cannot resolve a recording, the browser can verify the storefront IDs directly and retain that result locally. The server only saves independently verified results. It requires matching track IDs, artist IDs, title and durations within three seconds. The database shares positive results for 30 days by title and artist. Each object allows nine fresh lookups per rolling minute, with up to two catalog requests each. The browser can also resolve a recording from its own Apple artwork lookup.

The /lrclib, /amll and /lyrics routes cache positive searches per Cloudflare location for up to six hours for synced results and ten minutes for plain text. Browser reuse lasts five minutes. The client can still reach LRCLIB directly during a Worker outage. Empty lyric results and provider failures are not stored.

Once a day per active object instance, a meaning or search request starts an asynchronous balance check. The Worker logs only low, ok or unknown. The low threshold is ten yuan or approximately US$1.40 in combined funds. No balance details go to the browser.

## In-app translation

GET /translation/{id} accepts the same provider IDs as song meanings. It fetches the recording independently, sends unique lyric lines to DeepSeek, and returns pairs of source text and English text. Only complete responses are cached. The same daily cap covers meanings and translations, with separate cache keys for each. Inputs over 180 unique lines or 9,000 characters are declined rather than truncated.

## StreetVoice

The /streetvoice route searches the public song listings by title and checks the credits on up to three candidate recording pages. A source ID combines the numeric song ID and profile slug. The Worker uses this ID to re-read the same public page for meanings and translations. A dynamic lyric badge alone never qualifies a track as synced. No audio or private endpoints are used.

## Private DeepSeek usage

Run `powershell.exe -NoProfile -File .\usage.ps1` in this directory under the Windows account that configured the Worker. Add `-Json` for machine-readable results. The script reads the dedicated USAGE_TOKEN from a Windows-encrypted credential in %LOCALAPPDATA%\ChangAlong\usage.xml. Keep this credential outside the repository. A replacement must be set both there and as the Worker secret USAGE_TOKEN. Never use the DeepSeek key for reporting.

The report contains all-time and current-month totals since installation, feature totals and the most recent 31 UTC dates. The live balance is account-wide. Only calls from this Worker count toward the estimate. Cache hits and coalesced work do not trigger extra completion calls. In-flight requests, failures and replies without usable token counts appear as unpriced. No titles, lyrics or prompts are added to the usage table.

Prices in usage.mjs are estimates in USD using DeepSeek Flash rates at the start of each request. Review https://api-docs.deepseek.com/quick_start/pricing/ after model or price changes. Weekday peak estimates may be high on Chinese public holidays. Account currency, discounts and provider billing can differ. Historical estimates are stored at the rates used when each call was made.

## Rolling 30-day visitors

The footer counts distinct browser IDs during the current Singapore date and the 29 prior dates. Each page load sends a random browser ID once after startup. The Worker hashes it before storage and keeps first and last visit dates and an open count. Clearing storage, using multiple browsers, blocked storage or bots can affect accuracy. Test mode and read-only requests do not register visits. There is no visitor data from before launch.

Use /?visitorMode=test to include daily seeds in the preview, or /?visitorMode=live to reset this browser. The preview uses the same footer and never writes simulated visitors to the organic totals. One random integer from 1 through 3 is saved per Singapore date starting at first use. Quiet dates are filled on the next request. Preview access is for testing, not authentication.

Run `powershell.exe -NoProfile -File .isitors.ps1` from this directory using the same Windows profile as usage.ps1. Add -OrganicOnly to omit seeds or -Json for the dashboard data. GET /visitor-report uses the existing operator bearer credential. Never embed that credential in a public page.

The report shows organic, seeds, total (preview), opens and daily history. Each daily row contains first-time browsers (new_browsers), distinct visitors on that day (active), organic opens, daily seeds and rolling organic_30d and seeds_30d values. For a historical rolling count, use the row for the end date. Summing active across days double-counts returning visitors.
