# Oasis Agritech master roadmap

Owner and principal investigator: Hicham Haddad, ORCID [0009-0006-3958-1190](https://orcid.org/0009-0006-3958-1190).
Organisation: [Oasis Agritech](https://oasisagritech.org) (GitHub `oasisagritech`).
Status as of 5 December 2026. Every kit is a research prototype: no field-validation results have been published yet.

> **Drafting note.** The four-tier structure below is built only from what is already in the repositories
> (the portfolio plan and the Tier-1 release list). Tiers 2 to 4 are marked **to confirm**: edit them to match
> your final strategy, then keep this file as the single source of truth.

## 1. The four-tier validation roadmap

| Tier | Meaning | Products | State |
|---|---|---|---|
| **0. Shared data layer** | Common export format, validator, merger and cautious cross-kit scan; flags exploratory signals only | [oasis-discovery](https://github.com/oasisagritech/oasis-discovery) | `v0.1.0` code, tested on synthetic data only; not yet released or archived |
| **1. Priority archived releases** | Citable release with a Zenodo DOI, citation metadata and a bench or protocol plan | SalinityEye, PyroEye, BSF-Pulse, SpectraFeed | `v0.1.0` published 4 Dec 2026 |
| **2. Proposed field trials (to confirm)** | A written trial protocol with decision criteria, waiting for a host farm or university | Wool Ridge, Drumline (plus the SalinityEye and BSF-Pulse trials in the validation page) | Protocols in `field-design/validation.html` |
| **3. Bench or prospective studies (to confirm)** | Instrument built, accuracy not yet measured against an independent reference | HerdWatch, PivotEye, AquaGreen, RumenMic, Camel Curd Optics, Kid Call, Hatch listener, fish and poultry monitors | Archived `v0.1.x` releases |
| **4. Concepts in discovery (to confirm)** | Idea only, needs a host, a reference measurement and a farm decision | FrassPulse, StemPulse, MilkConduct (repos created 5 Dec 2026, no build or data), plus items listed under "new product concepts" on the Studies page | Scaffolds only |

Rule for moving up a tier: an independent reference measurement, a named host, and a decision the output would change.

## 2. Zenodo and ORCID authorship workflow

1. Every repository carries a valid `CITATION.cff` (version 1.2.0) with author Haddad, Hicham, affiliation Oasis Agritech, `orcid: https://orcid.org/0009-0006-3958-1190`, MIT licence, `url` and `repository-code`.
2. Zenodo is linked to the GitHub organisation. Publishing a GitHub Release creates the Zenodo version, and Zenodo reads `CITATION.cff` for the creator and ORCID.
3. Release steps: update `CITATION.cff` version and date, write `RELEASE_NOTES.md`, tag `vX.Y.Z`, publish the release, then copy the minted DOI back into `CITATION.cff` and the product page badge.
4. Partner trials: co-authors are added through their own ORCID iDs. Anonymised trial datasets are released on Zenodo under CC-BY-4.0 before or with the paper.
5. Edit `products.yaml` in the site source, not the generated `CITATION.cff`; `gen_cff.py` overwrites generated files.

## 3. Division of work

| Area | ChatGPT | Claude |
|---|---|---|
| Literature search and reference lists (DOIs checked against Crossref) | Lead | Cross-check |
| Draft papers, protocols, grant text | Lead | Review |
| Marketing: ORCID biography, LinkedIn, posts, MOU wording | Lead | Draft and edit |
| Code, firmware, data pipelines, tests | | Lead |
| `CITATION.cff`, release notes, repository metadata | | Lead |
| Website updates (product pages, Studies page) | | Lead |

Rules that apply to both: never invent a DOI or a result; label simulated data wherever it appears; ask Hicham before merging to `main`, deploying the site or publishing a release.

## 4. Open items

- Add topics `open-hardware`, `offline-first`, `raspberry-pi`, `biochar`, `soil-salinity` to `oasis-pyroeye` (GitHub repository settings).
- Paste verified citations into the Scientific basis block of each product page and the Studies page (template in `field-design/scientific-basis-template.html`).
- Confirm the Zenodo DOIs already written into each `CITATION.cff` resolve to published records.
- Fill in Tiers 2 to 4 above.
