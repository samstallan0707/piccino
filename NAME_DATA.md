# Piccino baby name catalogue

Contains public sector information licensed under the [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/).

Source: [ONS, Baby names in England and Wales from 1996](https://www.ons.gov.uk/peoplepopulationandcommunity/birthsdeathsandmarriages/livebirths/datasets/babynamesinenglandandwalesfrom1996), 1996–2024 edition. CSV prepared by Nicola Rennie for [TidyTuesday, 16 June 2026](https://github.com/rfordatascience/tidytuesday/tree/main/data/2026/2026-06-16); source blob 2d2c3837eb1d3c82601bdf5539e95ffab15d0579.

Includes usable spellings published in 2024, plus older spellings with at least 10 registrations in a single year and all original starter names. Names are NFC-normalised and deduplicated case-insensitively. Ordered by total 2024 registrations then largest historic annual count. Existing starter gender labels are retained; other categories are inferred from recorded sex counts. A name with at least 10 registrations for each sex and a minority-to-majority count ratio of at least 10% is labelled Unisex. This is a Piccino discovery heuristic, not an ONS classification. 2024 ranks are sex-specific; missing ranks are not zero. Names below the ONS disclosure threshold are not published.

Existing starter IDs remain unchanged. No name meanings or origins were imported. Simply Baby Name was reviewed for ideas but its proprietary catalogue and editorial text were not copied.


## v0.0.12 discovery data

The historical popularity view uses the same ONS/TidyTuesday CSV blob, checked against all 349,987 data rows. The 15,862 existing catalogue entries and IDs are unchanged. Every existing 2024 boys' and girls' rank was cross-checked with zero mismatches. `rank-history.js` contains historical snapshots for 13,177 existing spellings: 1996, 2000, 2005, 2010, 2015 and 2020 (two ranks per year: boys then girls). 2024 uses the original catalogue. A zero in the compact data file represents no published rank, never zero births. UI displays these as dashes. All popularity data refers to England and Wales, not the whole UK. Original public-sector source licence above applies.

The 20 short origin/meaning reference notes in `name-tools.js` are independently worded factual summaries, each linking to the relevant Behind the Name reference entry. No bulk name-meaning catalogue or editorial descriptions have been copied. Disputed origins and different usages are qualified. Other spellings are honestly marked unverified. Syllable counts use an approximate spelling heuristic with a small set of common-name overrides; they are not authoritative pronunciations. Similar spellings are based on edit distance, not asserted relationships or phonetic similarity.

