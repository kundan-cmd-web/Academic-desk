# TROG Desk

[Open TROG Desk](https://kundan-cmd-web.github.io/Academic-desk/). This installable web app combines a personal deadline manager with a rostered lab workspace. All workspace tools require a verified Google account approved by the administrator. Direct links to personal tools also require sign-in. Installation instructions and theme selection remain available on the sign-in screen. Records prefixed **DEMO** in component tests are fictional. There is no checkout or subscription.

## Local use

From the project folder, run `node dev-server.mjs` and open `http://127.0.0.1:4174`. The server binds to loopback and serves the public application files. Keep using the same browser profile, hostname and port to access the same personal database. The installed GitHub Pages app has separate browser storage. Use **Privacy & data → Download personal backup** and **Restore personal backup** to move records between origins.

Use **Install app** in the header on any page, including before sign-in. Supported browsers open their installation prompt. iPhone and other browsers show installation instructions. The button hides when the app runs in installed mode. Load the app online once to cache its files. Personal events, calendar, deadline filters, manuscripts, reports, JSON backups and the Bin then work offline. A browser can clear its site storage. Keep a backup of important records.

## Lab access and optional services

- Shared data uses Firebase Authentication and Firestore. Only verified Google identities with an approved email mapping and an existing roster profile can read or write shared records. Direct profile IDs, anonymous identities and password identities do not bypass the roster. Use a separate browser profile for each person on a shared machine.
- The Firebase project owner provisions the administrator and roster in the Firebase console. The administrator needs a `labMembers/{uid}` document with a display name and a `labSettings/admin` document whose `uid` matches their Authentication UID. Keep existing member IDs when updating an installation. To provision a new reviewer, use a separate test Firebase project and roster their Authentication UID there. Production member credentials are never required for the personal demo.
- After deploying the updated Firestore rules, the administrator can use **Administrator controls > Add lab member** to enter a display name and Google account email. The app creates the profile and account mapping together, prevents duplicate accounts, and retains old contributions when access is removed. Removing a member in Administrator controls removes their roster entry. A linked member can reauthenticate under **Privacy & data** and delete their roster entry and Firebase Authentication user. The project owner handles older anonymous accounts, recovery, owner transfers and requests to remove retained shared contributions. Offline copies already downloaded onto other devices can persist. The privacy page explains local storage, sign-out, personal erasure and data transfers.
- Shared records sync through Firestore. Previously authenticated members can use cached records offline while their persisted Google session and cached roster are available. Initial sign-in, checking membership on a new device, administrator verification for AI, and restoring or purging the shared Bin require a network connection. Membership is checked again against the server on reconnection. Remote revocation cannot erase records already downloaded onto a disconnected device.
- Optional Drive sync uses an OAuth web client, the Drive API, and the private app-data scope. Configure your exact app origin in Google Cloud. Automatic sync requires an authorized Google session. Keep a JSON copy before replacing a device’s records.

### Publisher decision emails

1. In a Google Cloud project, enable the Gmail API and authorize your exact app origin on a Web application OAuth client. For GitHub Pages the origin is `https://kundan-cmd-web.github.io`. Configure OAuth consent for the accounts you intend to connect. Gmail read-only is a restricted scope and Workspace administrators can restrict third-party access.
2. In Gmail, create the label `TROG-Desk`. Label official decision emails or create a Gmail filter for the publisher's decision messages.
3. In TROG Desk, open **My submissions → Gmail decisions**. Choose your manuscript, enter the publisher's exact sender address and the submission ID for the abstract, full paper or both, then save. Add the submission portal URL under **Edit manuscript → Track publisher status**.
4. Enter the public OAuth client ID and choose **Connect Gmail** using the same account as your lab sign-in. **Check now** runs a check immediately. Automatic checks run every three minutes while the app is visible and online, and on return to the app or network. Reconnect after refreshing the app or when Google authorization expires.

The scanner checks labeled messages from the last 180 days using sender and subject headers. It requires passing sender-domain authentication and an unambiguous manuscript ID and decision. If both parts share an ID, the subject needs to say which part the decision concerns. Ambiguous decisions can be checked in the submission portal. The author sees new decisions in the app bell, and browsers with notification permission can also show a device notification. OAuth tokens and message headers stay in memory. TROG Desk shares only the extracted status, source and dates with the lab.
- Basic image recognition uses Tesseract on-device and downloads software and language data. Signed-in lab members may send an image or public link to Gemini to draft an event. Verify its output before saving. Each member supplies their own Gemini key once per browser profile and lab account. Restrict that key to the Gemini API and trusted origins. A server-side secret requires a separately operated authenticated backend. Do not put an organization-wide secret into this static site.
- Verified lab members can browse Akhil’s and Apoorva’s Journal Lists and add journals to Lab additions. Kundan’s workbook is private to his Google account. Journal figures retain the provenance available at import. Entries with conflicting workbook indexing are marked for review.
- **All shortlisted journals** combines all lists available to your account. Search in the page header and click a column to change sorting or reverse its direction. The Scopus and Web of Science quartile filters accept multiple selections. The full IIT (BHU) APC catalog has its own tab.
- In **Journal List**, use **Add from website** to draft journal details from a public publisher page. **Check for calls** searches for open calls and special issues. Its progress shows unique sites attempted and cumulative Gemini requests, including retries. Resume starts with the remaining unconfirmed journals. Use the Google AI Studio link for project-wide usage and limits. Automatic checks are optional and run about once a day while the app is open and online. If a journal needs a different publisher link, open its details and save the official website for CFP checks.
- **Refresh journal metrics** checks accessible shortlists and Lab additions, using your own Gemini key to read journal and metrics sources. The report separates fresh results, saved source records, and missing evidence. Review the source, reporting year, and quartile category before saving. Unsupported or older figures keep their stored values. A private list owner can save updates to their list. Administrators can save reviewed changes to shared shortlists.
- Browser notifications are opt-in under **Personal reminders**. While the app is open it checks personal dates at 30, 15, 7, 3, 1 and 0 days. Operating systems control delivery and may suspend the app. The in-app lists remain available if permission is denied.
- Calendar exchange uses dated ICS events. All-day ranges retain their inclusive last day in TROG Desk. Recurrences require confirmation to import the explicitly listed dates. JSON is the full-fidelity personal backup format.

## Deploy

Publish the static files through GitHub Pages over HTTPS. Keep relative asset paths for project sites. Set the visible version in the app, HTML and manifest to the release date in Asia/Kolkata. Update the service worker cache revision and matching asset imports on every release. Reload the app after the new worker installs.

**Deploy Firestore rules separately.** GitHub Pages cannot publish backend access rules. In a Firebase CLI session authorized for the existing project, compare the deployed rules with `firestore.rules` and deploy the reviewed file:

```sh
firebase deploy --only firestore:rules --project academic-desk-lab-workspace
```

Verify the active rules release in Firebase Console. Provision the roster and administrator before enabling the shared workspace in a new project. The web configuration in `lab-config.js` identifies the Firebase project. Access control belongs in the deployed rules. No PostgreSQL or mail service is required to run this application.

## Release checks

Run `node tests/workflow-tools.cjs` for date boundaries, linked reminders, member/stage filtering and shared-copy calculations. The browser suite also covers Common calendar filters, optional manuscript checklists, reminder recipients, archive safety and cached/pending/server-confirmed sync states.

The browser suite runs legacy personal component checks on the loopback-only `tests/component-server.mjs` harness, which removes the access wrapper solely from that test response. It runs the complete production access gate and authenticated shared UI on a separate normal development server. No bypass flag or test identity is included in the deployed app. Security-rule tests run separately through the Firebase Rules API and must pass before publishing backend rules.

Run `node --check app.js`, `node --check db.js`, and `node --check service-worker.js`. For browser regression coverage, install Playwright in a development environment, install Chromium with `npx playwright install chromium`, then run `node tests/release-audit.cjs`. Alternatively, set `BROWSER_PATH` to an installed Chromium-based browser. The suite starts its own loopback server on port 4798, uses fresh browser profiles, and supplies a simulated Firebase provider. It never needs a real lab login or a Gemini key.

The portfolio matrix covers all eight roster roles at 320, 390, 1024 and 1440 pixels in light and dark themes. It checks three-entry previews, remaining counts, keyboard expansion, refresh persistence, action alignment, wrapping, owner/admin permissions and edit/Bin/restore flows. Its default records are synthetic. An optional `PORTFOLIO_FIXTURE` path can supply a private read-only data snapshot; every test write stays in an isolated memory copy. Never commit private fixtures or use other members' credentials.

For a production-provider acceptance test, use two authorized test accounts on separate devices in a staging Firebase project. Check sharing, reconnection, roster removal, permissions, OAuth consent and sign-out. Test notification delivery and PWA installation on each target mobile OS. GitHub Pages is the distribution channel. Native store screenshots, signing, reviewer credentials and declarations are separate deliverables if a store submission is planned.
