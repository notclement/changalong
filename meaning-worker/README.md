# Shared song meanings

The GitHub Pages app runs without this optional Worker. It sends only the provider track ID to the Worker when Song Info opens. The Worker fetches the track, removes repeated lines, and asks DeepSeek to interpret the lyrics. Songs over 6,000 unique characters use the beginning and ending.

The /lyrics route searches the public LyricPinyin Blogger feed for a Chinese title and optional singer. The Worker reads up to three matching posts, discards markup, and returns plain lyrics and attribution. These searches do not call DeepSeek. LyricPinyin post IDs use a p prefix to keep them separate from LRCLIB IDs.

## Configuration

- Run `node worker.test.mjs` with Node 22.13 or later for offline tests.
- Set APP_ORIGIN to the exact site origin without a path or trailing slash. The intended origin is https://sing.clement.sg.
- From this directory, deploy with `npx wrangler@4 deploy` after Cloudflare sign-in. The first deployment has no DeepSeek key and returns an unavailable response for uncached tracks.
- Add DEEPSEEK_API_KEY as an encrypted Worker secret through Cloudflare, or enter it at the private prompt from `npx wrangler@4 secret put DEEPSEEK_API_KEY`. Never put it in the Pages files or Git.
- Set MEANING_ORIGIN in app.js to the HTTPS Worker origin, without a trailing slash. Update app, HTML and cache versions together when publishing.

One SQLite-backed Durable Object shares results for 30 days. The default limit is 25 uncached attempts per UTC day across all visitors, including upstream failures. Existing cached answers remain available after the quota is reached. The origin check is a browser restriction, not user authentication. Keep the global limit in place.

DeepSeek Flash uses the paid API balance of the site owner. To disable new generations set DAILY_LIMIT to 0. If the service is unavailable, the app falls back to the original providers.
