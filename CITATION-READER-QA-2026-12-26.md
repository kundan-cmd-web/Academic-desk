# PDF reader and citation QA, 26 December 2026

## Live application

Tested the published app through the existing Kundan administrator session.

- Crossref DOI lookup: `10.18653/v1/N19-1423`, BERT (Devlin et al., 2019).
- OpenAlex located the arXiv open-access PDF. Chrome rendered the paper inside the research panel without opening another tab.
- PDF content, citation selector and download button remained visible in light and dark themes. The PDF retains its publisher page colours in dark mode.
- All eight live member profiles loaded in both themes: Aastha, Akhil, Ankush, Apoorva, Bhavya, Dr Harsimran, Kundan and Ranjeet.
- A work-details dialog in each nonempty profile exposed enabled BibTeX, RIS and text citation controls in both themes. Bhavya has no work records to export; the empty state is valid.
- These are shared-profile checks through Kundan's session, not separate live Google sign-ins as eight people.

## Actual reference-manager imports

Downloaded BERT BibTeX and RIS files from the live reader to the computer's configured Desktop download folder. Imported each file into the installed Mendeley Desktop application. Both imports reported one document successfully imported. Mendeley retained one BERT reference after the second import.

Verified the imported author list, 2019 publication year, conference proceedings title, pages 4171–4186, Association for Computational Linguistics publisher, DOI and DOI URL. No Zotero installation was used. One public BERT test reference remains in Recently Added; existing library entries were not removed.

## Correction

BibTeX keys previously contained only the first author and year, so different papers from the same author/year, including undated lab manuscripts, could receive identical keys. Added a stable work-specific suffix, based on the DOI when available and otherwise the title and venue. Added regression checks for distinct papers, stable DOI keys and non-Latin author names. Display version stays TROG Desk v26.12.26; internal cache revision advances to 3.

## Limits

- External hosts can block embedded reading. The reader offers other available copies and copy-link guidance; it cannot override the publisher's restrictions.
- Missing publication metadata remains missing in exports. No author, publication year or DOI was invented.
- Individual members' Google sessions and personal device installations were unavailable for live testing.
