# Workspace design update

TROG Desk v26.12.16, cache revision `26.12.16-15`.

## All events

- A compact count badge and current sort description explain the list without adding another search field or toolbar.
- Sortable headings use a visible selected state and retain `aria-sort`. Direction arrows keep sufficient contrast on selected headings.
- Type badges, date labels and row spacing follow the dashboard's typography and surfaces. Desktop columns reserve usable space for type, location, deadline and actions. Mobile and narrower desktop windows use the existing card layout.
- Search, category views, all five column sorts, pagination, detail opening, duplicate, edit and Bin actions remain available.

## Calendar

- Period navigation, date jump, view selection and existing action menus share one compact surface. A live context line counts distinct events and deadlines in the displayed period, including the active contributor filter.
- The colour key remains to the side on desktop, with readable swatches and a regular grid on smaller screens. Labels retain the established meanings.
- Selected dates, weekday labels and the date detail panel have clearer visual separation. Event cards use a darker blue surface in dark mode.
- Month, week, day, agenda and year views, sorting, contributor filtering, imports, AI import, date selection and rescheduling remain in place.
- Calendar record refreshes preserve keyboard focus where the corresponding control still exists.

## Academic portfolios

- Member selection uses a border, check symbol and `aria-current`, while retaining each member's distinct colour and initials.
- Existing achievement, manuscript and shared-event headings use consistent icons, spacing and type sizes. Status groups have subtle labelled colour cues.
- The desktop columns, mobile stacking, three-entry previews, independent expansion, member switching, owner/admin actions, milestones and committee records remain in place.

## Verification

Browser checks cover 320, 390, 1024 and 1440 pixel widths in light and dark themes. They exercise sortable headings, search, details, all five calendar views, contributor filters, menu access, result counts, member selection, text wrapping and text contrast of at least 4.5:1. Existing release checks cover offline reload, IndexedDB CRUD, imports/exports, access restrictions and the eight-profile portfolio matrix.

Tests use isolated browser sessions and simulated providers. They do not use physical phones or other members' live Google sessions, and they do not change production records.
