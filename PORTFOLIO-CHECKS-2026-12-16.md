# Portfolio checks, TROG Desk v26.12.16

Release cache revision: `26.12.16-13`.

## Changes

- Each member's achievements, manuscripts and shared-event status groups show three entries initially. Additional entries appear under **Show N more**, using the number remaining. **Show less** collapses the section.
- Expansion and keyboard focus survive incoming record updates. Each member and section has its own expansion state. Sign-out clears that state.
- Source-event achievements now provide Edit and Move to Bin icons to the source event's owner and administrator. A member's stage update does not grant control over someone else's event.
- Existing aligned action columns and responsive two-column portfolios remain in place, including entries inside expanded sections.

## Verification

The eight current roster profiles were tested using private read-only snapshots of their saved records. Authenticated identities were simulated locally. Additional clearly labelled test records and all edit/Bin/restore operations stayed in isolated memory copies; no live records were changed.

- Eight profiles at four viewport widths (320, 390, 1024 and 1440 pixels) in two themes: 64 layout combinations.
- Empty, one-, two-, three- and four-entry boundaries, including removal of the expansion control when the count returns to three.
- Correct preview counts, independent toggles, keyboard expansion, focus after refresh and retained expansion state.
- Text wrapping, page overflow, action-column alignment and 44-pixel icon targets.
- Author edit/Bin/recovery for activities, manuscripts and source-event achievements; administrator controls and restrictions on other members' records.
- Existing shared-workspace checks cover cross-session updates, author/admin actions, deadline filters, shared Bin recovery, verified-account access and offline cached sessions.

These checks use browser viewport emulation and provider adapters. Physical phones and live sign-ins as other members were not used.
