# Shared dashboard API v1

Each app exposes GET /api/v1/metrics on its own backend. The future clement.sg/dashboards server can keep a registry of app IDs, fixed endpoint URLs and per-app secret references. Authenticate the dashboard viewer before returning metrics. Keep tokens on the server and disable caching of private responses.

For ChàngAlong, set CHANGALONG_METRICS_TOKEN on the dashboard server to the existing Worker USAGE_TOKEN. This credential also reads the legacy usage and visitor reports. Never include it in a URL, browser bundle or log.

~~~js
async function readChangAlong() {
  const token = process.env.CHANGALONG_METRICS_TOKEN;
  if (!token) throw new Error('Missing ChàngAlong metrics token');
  const response = await fetch('https://changalong-meanings.clement-392.workers.dev/api/v1/metrics', {
    headers: { Authorization: 'Bearer ' + token },
    redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(8000)
  });
  if (!response.ok) throw new Error('Metrics unavailable ' + response.status);
  const data = await response.json();
  if (data.schemaVersion !== 1 || data.app.id !== 'changalong') throw new Error('Unexpected metrics');
  return data;
}
~~~

## Contract

- schemaVersion is 1. app contains id, name and url. generatedAt is an ISO UTC timestamp.
- metrics contains visitors and ai. A failed section is null and listed in unavailable. Show missing data as unavailable, never zero. HTTP 200 can carry partial results. HTTP 503 means both failed. Bad credentials, query parameters and unsupported methods return HTTP 404.
- visitors covers start through end inclusive, 30 Singapore calendar days including today. uniqueBrowsers counts distinct browser IDs. seeds counts simulated additions. activityScore is their sum. opens counts recorded opens. Use uniqueBrowsers for organic-only views. Browser IDs cannot deduplicate people across apps.
- visitors.daily contains available days newest first, with day, newBrowsers, activeBrowsers, opens, seeds, uniqueBrowsers30d and seeds30d. Rolling counts overlap and must never be summed across dates.
- ai includes provider, timeZone, asOf, firstCallMs, total, monthToDate, all-time byFeature and daily by feature for up to 31 UTC dates. Each usage bucket contains calls, metered, unpriced, cachedInputTokens, uncachedInputTokens, outputTokens and estimatedUsd. Unpriced calls are excluded from cost estimates. AI search calls cover only searches using AI. No account balance or raw visitor IDs are exposed.
