# Private feedback

MiniMTA ships static assets. The existing app reads subway data, and there is no private submission endpoint, datastore or administrator login.

## What works in this branch

Expand **What was still hard to figure out?** below the watch view. **Count on device** increments one of four counters in this browser. The totals appear beside the choices. This works for repeated usability sessions on one test device. **Clear saved counts** removes the four counters. Other scripts on the same web origin and people using the same browser profile can read those totals. Clearing site data also removes them.

The only stored value is an array of four numbers under `minimta.feedback.counts.v1` in local storage. The order is finding the train, trusting the ETA, knowing where to meet, and something else. No route, trip ID, device ID, timestamps, stop names, URL or note are attached. The optional 180-character note stays in the current view. **Copy answer** places the selected label and optional note on the system clipboard for the rider to share privately if they choose. The train link never contains feedback. Clipboard history may retain copied text.

MiniMTA receives no submissions. The counters cannot establish which problem repeats across different riders’ devices. If storage is blocked, the app reports that counts cannot be saved.

## Smallest option for central collection

Before a public study, the owner could create one private hosted form, such as a Google Form, using a designated account. Link to it without URL parameters and with `rel="noreferrer"`. Ask the same single-choice question and allow a short optional note. Disable sign-in, email collection, response summaries for respondents and receipt emails. Restrict the response sheet and editor access to the owner. Check from a signed-out browser that submission works and past answers are inaccessible.

Tell respondents which provider processes the answers and that it may retain request metadata. Review responses weekly, keep just aggregate counts by choice, and remove notes and submission timestamps within 30 days from both the form and any linked sheet. Replace the device-only controls with the private form link only once the owner has verified the privacy settings and retention process. This branch provisions no service.
