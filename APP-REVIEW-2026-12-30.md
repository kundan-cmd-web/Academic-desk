# TROG Desk v26.12.30: review and changes

Reviewed the current source, previous audit findings and automated browser workflows. This release addresses confirmed issues without changing the shared database, roster, stored records or application architecture.

## Necessary changes, in priority order

| Priority | Area | Finding | Applied change |
| --- | --- | --- | --- |
| High | Deadline and calendar freshness | The daily timer repainted the lab dashboard but did not refresh mounted Personal deadlines or Calendar screens. The shared `today` reference stayed at the app's launch date. Resuming a suspended app also waited for the timer. | Added a local-day watcher. Refresh date-dependent views on day changes and resume. Update the shared date reference. Wait until forms, mobile overlays and focused input controls are closed or left. Preserve the selected calendar period. |
| High | Search Article | Editing a query did not cancel its active request. A delayed response could display results for the previous query after the input had changed. | Cancel the request and invalidate its response when the query changes. Keep existing results and explain that Search applies the new text. |
| Medium | Citation downloads | Records with missing author or year metadata could export without telling the user which core details were missing. The success message also claimed completion before the browser confirmed a saved file. | Show a persistent missing-details notice beside the download controls. Report that a download has started. Keep exports available and never invent bibliographic values. Event-only references do not incorrectly require paper authors. |
| Medium | App updates after reconnection | An online event used the same one-minute throttle as routine focus checks. A recent failed check could delay detecting a new release after reconnection. | Reconnection bypasses the time throttle while retaining offline checks and protection against simultaneous requests. |
| Low | Help and terminology | The generic search error still said “research search.” The privacy page already used Search Article but did not explain its current mobile layout or incomplete citation exports. | Use the current feature name in the error and clarify phone/tablet reading and citation limitations. |

## Verification

- `tests/daily-reliability.cjs`: local midnight and year-boundary changes, resume, one refresh per day, sign-in gating, preservation of inline and modal drafts, incomplete citation messages, actual BibTeX/RIS downloads and layouts at 320, 390 and 1440 pixels in both themes.
- `tests/app-updates.cjs`: real service-worker updates across two clients, initial installation, same-day revisions, sign-in gating, mobile and desktop themes, deferred popup, Later, Update now, offline operation and prompt update detection after reconnection.
- `tests/academic-search.cjs`: added a delayed-response case to verify cancellation after query edits. Existing coverage includes abstracts, PDF/article frames, citations, offline saved work, keyboard navigation and four mobile/tablet widths in both themes.
- `tests/research-citations.cjs`: citation format, escaping, unique keys and missing-metadata checks.
- Full application regression suite: offline storage and recovery, calendar views and imports, shared workflows, administrator/member permissions, journal workflows and eight member profiles at 64 viewport/theme combinations. Tests use isolated records and simulated Google/Firebase accounts.

## Remaining boundaries

- Physical iOS/Android browser behaviour, assistive-technology conformance and separate live sign-ins for every member still require testing on those devices and accounts.
- Publishers may block embedded reading. The app cannot override publisher access restrictions or infer an authenticated submission portal's private decision status.
- Gemini quota and third-party service availability remain external limits. This release does not change providers, add paid services or publish Firebase rules.
- Incomplete citation data still needs author review before use in a publication.

Display version: **TROG Desk v26.12.30**. Internal release: **26.12.30-1**.
