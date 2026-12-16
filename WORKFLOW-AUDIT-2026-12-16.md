# TROG Desk v26.12.16: lab workflow audit

Reviewed 16 December 2026. Scope: dashboard coordination, event status, reminders, sharing, submissions, personal deadlines, Bin and administrator workflows. Evidence comes from source inspection, isolated browser integration tests and a narrowly scoped production ISOCARP record repair. Browser tests simulate Google/Firebase; they do not prove delivery on every member's physical device.

**Release update:** the findings below describe the original audit. The implementation update at the end records the subsequent fixes in cache revision `26.12.16-9`.

## CHECK: existing features

### Fixed in this release

- **High: event details > My event status.** A member without a saved status started in Conference Paper, which omitted Targeting. The form now starts in Planning / discussion. Two members can target the same event independently; clearing or advancing one member's status preserves the other's. Existing saved work types remain selected. Evidence: `refreshSharedProgress`, `bindSharedProgress`; two-session regression test.
- **Medium: Achievements & academic activity.** Ordinary research updates displayed entire source notes and lengthy progress descriptions on both dashboard and member portfolios. Cards now show title, stage and author. Clicking the title opens full notes for any lab member. Records and source notes are preserved. This applies to every member, including Aastha, Apoorva and Kundan.
- **High: event details > Important dates.** Add deadline used a random ID with arrayUnion, allowing repeated deadline type/date pairs. Shared dates now have owner/admin edit controls, a status field and a remove action. Online changes read the latest event in a transaction, block duplicates and retain unrelated dates. Personal event forms also reject repeated type/date pairs. Different deadline types may share a date.
- **Production data repair:** the 62nd ISOCARP World Planning Congress had two identical Abstract submission rows for 29 December 2026. One duplicate was removed after a local backup and server-version check; all other event fields were verified unchanged.

### Working workflows to retain

- **Member assignment:** per-member event stages are separate records. Manuscripts support co-authors and appear in their shared portfolios. Editing remains restricted to the record owner or administrator; being a co-author alone does not grant editing.
- **My submissions:** a personal working view of the signed-in member's shared manuscripts and linked submissions. Other members inspect those records through Lab members. Do not make every person's working list appear under “My”.
- **Personal deadlines:** includes local events and shared events authored or tracked by the signed-in member. A saved status other than Targeting also counts as tracking.
- **Bin:** personal and shared records have separate recovery paths, permanent deletion and Empty Bin. Shared restore/purge requires an online permission check. These distinctions prevent accidental deletion of another person's local data.
- **Administrator controls:** a collapsed administrative area supports roster additions, name changes and access removal. Removing a member retains their contributions. Keep it outside daily deadline work.

### Remaining findings

| Severity | Panel or workflow | Verified issue | Concrete change |
| --- | --- | --- | --- |
| High | Header sync message | A silent Drive failure can replace the shared dashboard message with “Open Data backup & sync to reconnect Drive.” Guests cannot open that administrator-only destination. Firestore sharing is separate from Drive. | Show separate **Lab sync** and **Personal backup** states. Show a reconnect control only where the member can use it. |
| High | Shared changes while offline | The connection badge uses browser connectivity. Snapshot subscriptions do not expose pending writes or last server confirmation in the dashboard. “Online” therefore does not establish that colleagues received an update. | Show **On this device / Waiting to sync / Synced**, pending count and last server acknowledgement using Firestore metadata. |
| Medium | Common calendar > Added | Ten shared records lack their original personal creation timestamp. Their Added field legitimately reads “Date unavailable.” | Preserve unknown dates. Use **Original date not recorded** in details, omit empty metadata from compact cards, and collect timestamps on future records. Do not substitute event dates or sharing dates. |
| Medium | Upcoming reminders > Use a calendar date | Manual reminders copy a title and date but do not persist an event/deadline identifier. Changing the source deadline can leave the reminder on its old date. | Store source event/deadline IDs, optional recipient IDs and a lead interval; recalculate linked reminders. Keep **Automatic** and **Added by [member]** distinct. |
| Medium | Dashboard category cards > Common calendar | Cards count all matching shared events, while the list excludes events already shown in achievements. The count and visible results can differ. | Reconcile counts with the displayed list, or state how many are already in achievements and link there. Keep each event displayed once. |
| Medium | Archived events | A passed individual deadline or any member's Submitted status can classify an event as archived even when other deadlines remain open. | Distinguish **my submission finished** from **event closed for everyone**. Keep future actionable dates in the active calendar. Retain the requested label **Past submissions**. |
| Medium | Personal event > Share with lab | Sharing publishes a copy; later local edits require sharing again. A member may assume the copy stays linked automatically. | Show **Shared copy is current / Changes not yet shared** in personal details, with one **Update shared copy** action. |

## ADD: practical additions

- **Member/stage chips in the common calendar:** filter by member plus Targeting, Drafting, Submitted, Under review, Revision required, Accepted, Published or Rejected. Preserve the existing category cards rather than adding another summary strip. Show typed stages such as Conference Paper Submitted in details.
- **A short paper checklist:** optional next action, responsible member and 3–5 tasks, such as abstract, supervisor review, final file and receipt. Reuse manuscript co-authors; do not build a separate project-management system.
- **Deadline conflict notice:** a small “3 submissions this week” link when a member has multiple active deadlines. Open the existing filtered deadline list instead of creating another calendar.
- **Linked reminder ownership and sync confirmation:** prioritize the source links and server acknowledgement described above before adding email reminders or further integrations.

## REMOVE or simplify

- Keep long research descriptions and provenance out of activity cards; retain them in title-opened details. Implemented.
- Suppress identical deadline rows and reject repeat additions. Implemented. Keep distinct abstract/full-paper dates, even when they fall on the same day.
- Replace the page-wide Drive reconnect warning on shared screens with a scoped backup indicator.
- Remove unknown Added metadata from dense list rows; keep one explanatory value in details.
- Keep administrator controls collapsed. Avoid adding duplicate quick filters, separate achievement copies of manuscripts, or another dashboard for reminders.

## Implementation priority

1. **Done:** independent Targeting, compact activity cards, ISOCARP repair, editable duplicate-safe deadline rows.
2. **Quick wins:** scoped sync wording, honest missing-date labels and consistent card/result counts.
3. **Workflow corrections:** server-confirmed sync states, linked reminders, archive rules and shared-copy freshness.
4. **Optional improvements:** member/stage filters, next-action checklist and deadline conflict notice.

## Verification

- Full browser regression suite passed: offline reload and IndexedDB CRUD, deadline filters, Bin recovery, manuscripts, ICS import/export, responsive navigation, sorting, notifications, installation guidance and provider-failure recovery.
- Shared fixture passed independent two-member Targeting, clearing only one's own status, compact dashboard/portfolio cards with readable full details, legacy deadline deduplication, duplicate rejection, editing, status changes and removal.
- Deadline editor checked at 390 px and 1440 px in light and dark themes. Existing shared layout checks cover 320–1440 px. Screenshots were inspected; the Remove deadline button was corrected to use the themed button style.
- JavaScript syntax checks and Git whitespace checks passed.
- Production ISOCARP repair used an update-time precondition and a local backup. No other event fields changed.
- Still unverified: live OAuth and notification delivery on each lab member's device, and simultaneous real-server writes from physical devices. The integration adapter tests UI synchronization but does not reproduce Firestore's transaction retry engine.

## Implementation update: cache revision 26.12.16-9

Implemented in priority order:

1. **Scoped backup status:** Drive failures appear in the administrator's Personal backup indicator and backup screen. They no longer replace the shared lab sync message or send guests to a hidden tab.
2. **Honest metadata:** compact event rows omit unknown creation dates. Details retain “Original date not recorded.” No historical dates were invented.
3. **Lab sync confirmation:** Firestore metadata subscriptions now distinguish cached records, pending local writes and server-confirmed snapshots. The header shows pending updates and the last server confirmation, separately from browser connectivity and Drive backup.
4. **Linked reminders:** reminders can reference a calendar event or deadline by ID, retain a lead interval and identify recipients. Dates are derived from the current source on each device, avoiding background writes or duplicate reminder records. Missing, binned or closed sources pause their reminders. Self-assigned reminders appear in notifications, and a new due-today notice can appear after an earlier notice was read. These remain in-app reminders; no email integration was added.
5. **Archive safety:** a passed deadline or another person's Submitted stage no longer puts an event with future actionable dates into Archived. Member progress stays separate from event closure. The existing Past submissions label is unchanged.
6. **Shared-copy freshness:** personal event details show whether the published copy is current or has unshared changes, with an Update shared copy action. Updates remain intentional rather than silently publishing private edits.
7. **Common calendar filters:** a collapsed filter area combines member chips with stage chips. The same member must match the selected stage. Category counts match eligible results. When an achievement is shown as a filtered calendar result, it is omitted from the activity section on that screen.
8. **Paper checklist:** manuscripts have optional next action, responsible lab author and 3–5 editable tasks. Co-authors reuse the existing manuscript membership model. All members can read the plan; editing remains restricted to the owner or administrator.
9. **Deadline conflict notice:** members with multiple active submission deadlines this week receive a small link into the existing Personal deadlines tracker, already filtered to this week's submissions.
10. **Collapsed administration:** closing Administrator controls now remains effective after navigation and snapshot refreshes. Activity cards remain concise and identical deadline rows remain suppressed.

Regression coverage includes combined filters, category counts, archive safety, conflict navigation, linked reminder rescheduling and pausing, co-author checklist visibility, role boundaries, Drive failure isolation, and cached/pending/confirmed sync transitions. Date calculations also cover leap-day and daylight-saving boundaries. Existing offline CRUD, Bin, import/export, installation, accessibility and responsive checks are retained. Browser tests use isolated provider fixtures; real-device OAuth and Firestore transaction retry behavior remain outside this verification.
