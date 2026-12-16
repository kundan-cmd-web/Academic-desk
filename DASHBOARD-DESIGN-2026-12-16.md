# Dashboard design update

TROG Desk v26.12.16, cache revision `26.12.16-14`.

## Reference review

[Eleken's dashboard examples](https://www.eleken.co/blog-posts/dashboard-design-examples-that-catch-the-eye) describe several useful patterns:

- FlourishON: readable cards and clear priority cues.
- Kipsi: summary metrics that lead into detailed records.
- TextMagic and Hirerise: grouped views that keep secondary information available without crowding the main screen.
- Tymewise and Refera: clear numbers, consistent spacing and selective use of visualisation.

These patterns suit a small lab checking deadlines and shared progress. The existing category cards and common-calendar views remain the main navigation. Additional charts, sample records and duplicate summary panels were not added.

## Implementation

- Eight existing category cards now have lightweight inline icons, aligned tabular numbers, shorter supporting text and a visible **View** or **Selected** cue. Pressed state remains available to assistive technology. Past submissions retain purple; urgent submission dates retain red.
- The common-calendar result area names the selected category, reports the event count and shows active member/stage context. Empty results explain how to adjust the selection.
- The existing deadline legend is now a compact **Deadline colours** disclosure with six labelled swatches. Its open state survives shared updates. Every colour has a text label.
- Live dashboard updates preserve keyboard focus, including when a card's count changes.
- Committee labels display **Department of Civil Engineering** for the stored values **Civil**, **Civil Engineering**, or the full name. Existing personal and shared data remain intact.
- All icons and styles remain local assets available offline.

## Verification

The browser checks cover 320, 390, 1024 and 1440 pixel widths in both themes, category selection by keyboard, focus during shared updates, record counts, filter context, empty results, wrapping and text contrast of at least 4.5:1. Department checks cover legacy and already-expanded names. The release suite also covers shared editing, access restrictions, offline storage, imports and eight member portfolios.

Testing uses isolated browser contexts and simulated providers. It does not represent physical-device testing or signing in as other members.
