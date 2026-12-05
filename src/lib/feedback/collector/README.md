# Usage-log collector (Google Sheet + Apps Script)

The page posts batches of usage events to a Google Apps Script web app. The script checks each
event against the same allowlist as `../telemetry.js` and appends a row to a Google Sheet.
Apps Script never gives a script the sender's IP address, and `Code.js` stores none.

## Set up (once)

1. Create a Google Sheet in the **UW Google account** the protocol allows. Name it something
   plain ("brailletools usage log"). Share it only with the people the protocol names.
2. In the sheet: Extensions → Apps Script. Delete the starter code and paste in all of `Code.js`.
   (The first line, `@ts-nocheck`, can stay.)
3. Deploy → New deployment → type **Web app**.
   - Execute as: **Me**
   - Who has access: **Anyone** (the browser has no Google login; the allowlist is the guard)
4. Authorize when asked, then copy the web app URL (ends in `/exec`).
5. Put that URL in `../config.js` as `LOG_ENDPOINT`.
6. Test: run this in a terminal, with your real URL in place of `YOUR_EXEC_URL` (keep the quotes):

   ```
   curl -L -d '{"v":1,"id":"123e4567-e89b-42d3-a456-426614174000","visit":1,"events":[{"event":"export","fields":{"export_format":"tex","grade":"2"}}]}' 'YOUR_EXEC_URL'
   ```

   It should print `ok` and add a row to a tab called `log`. Delete that test row afterwards.

## Testing from your own machine

The dev server (`pnpm run dev`) and the Playwright tests do **not** send anything to the collector,
so they cannot add rows to the real Sheet. To try logging locally, run this once in the browser
console on the dev page, then reload (the console then shows `[usage log]` lines):

```
localStorage.setItem('brailletools-dev-logging', '1')
```

Turn it off again with `localStorage.removeItem('brailletools-dev-logging')`. Delete test rows
from the Sheet afterwards.

## Changing it

- Edit `Code.js` here, then paste it into the Apps Script project again, and use
  Deploy → Manage deployments → Edit → **New version**. Saving alone doesn't change the live app.
- If you change `EVENTS` in `../telemetry.js`, change `ALLOWED` in `Code.js` to match;
  `collector.test.js` fails until they agree. A changed field list is a change to what the
  IRB protocol approved, so check it first.

## Things to know

- Columns: `received` (server time), `id` (random browser id), `visit`, `event`, then one
  column per field. List fields (such as `toggles_used`) are joined with `|`.
- Apps Script has daily quotas, and a sheet holds up to 10 million cells. That is far more than
  this study should need. If rows stop appearing, check the Executions tab in Apps Script.
- Stopping the study: Deploy → Manage deployments → Archive. Browsers then fail silently.
- Download the data with File → Download. Keep the sheet separate from the survey responses;
  do not join them (the survey has no browser id).
