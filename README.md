# TROG Desk

[Open TROG Desk](https://kundan-cmd-web.github.io/Academic-desk/). This installable web app combines a personal deadline manager with a rostered lab workspace. Open **All events** or **Calendar** to use the personal tools without signing in. Records prefixed **DEMO** are fictional. There is no checkout or subscription.

## Local use

From the project folder, run `node dev-server.mjs` and open `http://127.0.0.1:4174`. The server binds to loopback and serves the public application files. Keep using the same browser profile, hostname and port to access the same personal database. The installed GitHub Pages app has separate browser storage. Use **Privacy & data → Download personal backup** and **Restore personal backup** to move records between origins.

Use **Install app** in the header on any page, including before sign-in. Supported browsers open their installation prompt. iPhone and other browsers show installation instructions. The button hides when the app runs in installed mode. Load the app online once to cache its files. Personal events, calendar, deadline filters, manuscripts, reports, JSON backups and the Bin then work offline. A browser can clear its site storage. Keep a backup of important records.

## Lab access and optional services

- Shared data uses Firebase Authentication and Firestore. Returning members sign in with their linked Google account. On the original browser, a legacy anonymous member can open the profile and choose **Link Google account** before switching devices. Use a separate browser profile for each person on a shared machine.
- The Firebase project owner provisions the administrator and roster in the Firebase console. The administrator needs a `labMembers/{uid}` document with a display name and a `labSettings/admin` document whose `uid` matches their Authentication UID. Keep existing member IDs when updating an installation. To provision a new reviewer, use a separate test Firebase project and roster their Authentication UID there. Production member credentials are never required for the personal demo.
- After deploying the updated Firestore rules, the administrator can use **Administrator controls > Add lab member** to enter a display name and Google account email. The app creates the profile and account mapping together, prevents duplicate accounts, and retains old contributions when access is removed. Removing a member in Administrator controls removes their roster entry. A linked member can reauthenticate under **Privacy & data** and delete their roster entry and Firebase Authentication user. The project owner handles older anonymous accounts, recovery, owner transfers and requests to remove retained shared contributions. Offline copies already downloaded onto other devices can persist. The privacy page explains local storage, sign-out, personal erasure and data transfers.
- Shared records sync through Firestore. Previously loaded records can be read from its device cache. Initial sign-in, linking identities, administrator verification for AI, and restoring or purging the shared Bin require a network connection.
- Optional Drive sync uses an OAuth web client, the Drive API, and the private app-data scope. Configure your exact app origin in Google Cloud. Automatic sync requires an authorized Google session. Keep a JSON copy before replacing a device’s records.
- Basic image recognition uses Tesseract on-device and downloads software and language data. Signed-in lab members may send an image or public link to Gemini to draft an event. Verify its output before saving. Each member supplies their own Gemini key once per browser profile and lab account. Restrict that key to the Gemini API and trusted origins. A server-side secret requires a separately operated authenticated backend. Do not put an organization-wide secret into this static site.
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

Run `node --check app.js`, `node --check db.js`, and `node --check service-worker.js`. For browser regression coverage, install Playwright in a development environment, install Chromium with `npx playwright install chromium`, then run `node tests/release-audit.cjs`. Alternatively, set `BROWSER_PATH` to an installed Chromium-based browser. The suite starts its own loopback server on port 4798, uses fresh browser profiles, and supplies a simulated Firebase provider. It never needs a real lab login or a Gemini key.

For a production-provider acceptance test, use two authorized test accounts on separate devices in a staging Firebase project. Check sharing, reconnection, roster removal, permissions, OAuth consent and sign-out. Test notification delivery and PWA installation on each target mobile OS. GitHub Pages is the distribution channel. Native store screenshots, signing, reviewer credentials and declarations are separate deliverables if a store submission is planned.
