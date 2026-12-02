# Academic Desk v26.12.02 release audit

2 December 2026, cache revision 5. The audit used a disposable Chromium browser profile, real IndexedDB and service workers, and synthetic lab accounts. It did not modify a production member or event.

| Area | Finding and change | Verification |
| --- | --- | --- |
| Core workflows | Calendar export omitted submission deadlines and event end dates. Calendar import could save part of an invalid file and assign an extra day to all-day events. Calendar imports now validate before committing and preserve all-day ranges and deadline rows. Backup validation also runs before writing. | ICS import/export, duplicate import, deadline rows, JSON restore, invalid record rollback, deadline filtering, manuscript edit and stage change, Bin restore and purge. |
| Offline and stability | The old worker used the app HTML as a fallback for failed service requests and removed unrelated caches. The worker now caches its own shell and specific public SDK files. Personal records remain available during a lab outage. | Disconnected the browser, reloaded the installed shell, created and edited a record, restored it from the Bin and delivered a reminder. Reconnected and exercised provider failure recovery. |
| Interface and accessibility | Fixed contrast in dark dialogs, labelled dialog controls, removed the full-page live region, followed the OS theme on first use, and scaled text with the browser font setting. | Seven personal screens at widths of 320, 390, 768, 1024 and 1440 pixels, including landscape. Checked a 320-pixel lab dashboard, large text, theme switching and keyboard dismissal of the mobile drawer. Manual assistive-technology testing is still needed for an accessibility conformance statement. |
| Performance and integrations | Cache hits now serve installed assets without waiting for network requests. Lab navigation reuses snapshot listeners and batches dashboard updates. Drive reuses an unexpired access token. Automatic sync reports when a user needs to reconnect. | Real offline browser launch. Simulated Drive first upload and update, linked account sign-in, shared event propagation and rejected roster check. Network latency, battery use and production concurrency were not benchmarked. |
| Privacy and security | Replaced self-enrolment and first-user administrator claims in the rules. Added roster-based access, author preservation and revision checks for shared edits. Restricted administrator routes in the UI, checked external website protocols, added a privacy page, sign-out, personal erasure and linked-member account deletion. | Tested member and administrator navigation, a signed-out deep link, local erasure, rejected nonmember, sign-out and member deletion. The provider simulation verifies client behavior. Production enforcement depends on the Firebase rules release. |
| Distribution | Corrected obsolete setup and reviewer instructions. Added a manifest description, stable app identity, scope and language. Verified 192×192 and 512×512 PNG icon sizes. | Static app runs at the GitHub Pages project path. No checkout, paid subscription or native store listing is part of this release. |

## Boundaries

- GitHub Pages deploys the client. The Firebase project owner must publish the reviewed Firestore rules through an authorized Firebase session. The deployed project can have different rules from the source repository.
- Production Google OAuth, Firebase permissions and Gemini extraction require authorized staging credentials and representative inputs. A browser test adapter cannot certify those services. Physical iOS and Android installation, OS notification policy and a screen-reader pass require device testing.
- An open app can deliver permitted reminders. Browsers can suspend closed or background apps, and storage eviction can remove local data. JSON backups provide a portable recovery path.
- A client-side Gemini key remains accessible to its browser profile. Use a trusted device and a restricted personal key. A private shared service key requires a server-side integration.
- Linked-account deletion removes the member’s roster entry and Firebase Authentication user. Shared contributions retain their saved names. Clearing a browser’s site storage removes previously cached records on that device. The lab owner handles ownership transfers and data removal requests involving shared records.

Reproduce the tests with the commands in [README.md](README.md).

## Follow-up on 2 December 2026, cache revision 8

Firebase Console showed the reviewed roster-only rules as the active production release at 3:22 PM. The rules require membership to read shared records. A production write or revocation exercise with live member accounts remains outstanding.

The Windows Chrome and Edge suites passed after the pagination and dashboard changes. With 125 events, All events mounted 50 rows, showed 25 on the last page, and found a first-page event when searching from another page. With six shared announcements, the dashboard initially mounted three and showed all six after keyboard expansion while retaining focus. The release also limits ICS imports to 10 MiB, adds a keyboard shortcut button to skip navigation, and matches native form controls to the selected theme. Physical mobile, screen-reader and participant testing remain open.
Past submission countdowns and calendar markers now use purple. Red covers today through three days ahead. The regression suite exercises yesterday, today, day three, day four and a completed deadline.
