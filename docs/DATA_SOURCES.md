# Data sources and emission factors

Catalog version: 2026-12-16.1. Machine-readable files: `backend/catalog/factors.json` and `backend/catalog/sources.json`. Also served at `GET /api/v2/factors` and `GET /api/v2/datasets`.

## What has actually been validated

- **CEA v22.0 (India grid):** values read from the official User Guide PDF by automated text extraction. Four places in the document agree (Annexure-I p.22, Figure 3 p.15, Tables A and B p.28). **Not yet cross-checked by a person** against the XLSX, because the host is blocked from the build environment.
- **India GHG Program road and rail (2015):** tables extracted from the official PDFs by automated text extraction and copied digit-for-digit. **Not yet cross-checked by a person.** These are historical factors (2011-15 data).
- **Poore & Nemecek via OWID:** machine-readable CSV downloaded and stored in `backend/catalog/raw/`. `npm run validate` checks every food factor against it automatically (15 of 15 match).
- **DESNZ 2026: NOT retrieved.** Both the cloud environment and the laptop sandbox block the download host. No factor uses DESNZ 2026. Two proxy factors (metro, domestic flight) and the superseded v1 records use **DESNZ 2025 values from a secondary reproduction** (greencalculus.com), and they are labelled that way.
- **Arithmetic validation:** see VALIDATION_REPORT.md. It proves the calculations apply the factors correctly. It does not prove real-world accuracy.

## Provenance labels

- `verified_primary`: value taken from the official publication (extraction method stated per dataset).
- `secondary`: taken from a reproduction or processed dataset (OWID, greencalculus).
- `illustrative`: a rough estimate or an assumed recipe. Treat it as a demo value.
- `derived`: computed from other catalog factors (recomputed automatically whenever they change).
- `definition`: zero by system-boundary definition (walking or cycling).
- `user_reported`: quantity stated by the user (removal certificates).

Geography status: `national` (India), `international_proxy` (UK values used because no Indian value was found; never described as Indian data), `global_average`.

## Greenhouse-gas basis

The CEA and India GHG Program factors are **CO2 only** (combustion and generation). The Poore & Nemecek and DESNZ factors are **CO2e** (GWP100). Comparisons and summaries that mix them include a warning (`warnings` or `gasBasisNote`).

## Datasets

| ID | Dataset | Organization | Version / year | Geography | Retrieved | Method |
|---|---|---|---|---|---|---|
| cea-co2-baseline-v22 | [CO2 Baseline Database for the Indian Power Sector, Version 22.0 (User Guide)](https://cea.nic.in/cdm-co2-baseline-view?lang=en&mappingId=234) | Central Electricity Authority (CEA), Government of India | 22.0 (2026) | India | 2026-12-16 | Automated text extraction of the official User Guide PDF. The XLSX could not be downloaded: the cloud environment blocks cea.nic.in. |
| india-ghgp-road-2015 | [India Specific Road Transport Emission Factors, Technical Paper v1.0 (for stakeholder consultation)](https://indiaghgp.org/transport-emission-factors) | India GHG Program (WRI India, CII, TERI) | 1.0 (2015) | India | 2026-12-16 | Automated text extraction of the official PDF (tables copied digit-for-digit). |
| india-ghgp-rail-2015 | [India Specific Rail Transport Emission Factors v1.0 (for stakeholder consultation)](https://indiaghgp.org/transport-emission-factors) | India GHG Program (WRI India, CII, TERI) | 1.0 (2015) | India | 2026-12-16 | Automated text extraction of the official PDF. |
| desnz-ghg-2025-secondary | [UK Government GHG Conversion Factors for Company Reporting 2025 (values as reproduced by greencalculus.com)](https://www.gov.uk/government/publications/greenhouse-gas-reporting-conversion-factors-2025) | UK Department for Energy Security and Net Zero (DESNZ) | 2025 (2025) | United Kingdom | 2026-12-16 | Secondary reproduction. The official XLSX could not be downloaded: the cloud environment blocks assets.publishing.service.gov.uk. |
| desnz-ghg-2026 | [UK Government GHG Conversion Factors for Company Reporting 2026](https://www.gov.uk/government/publications/greenhouse-gas-reporting-conversion-factors-2026) | UK Department for Energy Security and Net Zero (DESNZ) | 2026 (flat file revised July 2026) (2026) | United Kingdom | not retrieved | NOT RETRIEVED. The download host is blocked from both the cloud environment and the laptop sandbox. |
| poore-nemecek-2018-owid | [Greenhouse gas emissions per kilogram of food product (Poore & Nemecek 2018, processed by Our World in Data)](https://ourworldindata.org/grapher/ghg-per-kg-poore) | Our World in Data; original data Poore & Nemecek (2018), Science 360:987-992 | OWID indicator 1206176, last updated 2019-10-08 (data year 2010) (2018) | Global average | 2026-12-16 | Machine-readable CSV downloaded from OWID; snapshot in backend/catalog/raw/owid-ghg-per-kg-poore.csv. |
| gcb-owid-co2-per-capita | [CO2 emissions per capita (Global Carbon Budget 2026, processed by Our World in Data)](https://ourworldindata.org/grapher/co-emissions-per-capita?country=IND) | Global Carbon Project / Our World in Data | Global Carbon Budget 2026 (OWID updated 2026-11-10) (2026) | India | 2026-12-16 | Machine-readable CSV downloaded from OWID. |
| ghg-protocol-avoided | [Estimating and Reporting Avoided Emissions (working paper)](https://ghgprotocol.org/estimating-and-reporting-avoided-emissions) | GHG Protocol (WRI / WBCSD) | Working paper (file dated 2023-03) (2023) | n/a | 2026-12-16 | Landing page read. |

## Current factors

| Factor (version) | Kind | Value | Unit / basis | Gas | Source reference | Provenance | Geography | Notes |
|---|---|---|---|---|---|---|---|---|
| car_petrol_km (v2) | emitted | 0.14 | km / vehicle-km | CO2 | india-ghgp-road-2015: Section 5.3.1, p.28, row 5 (Hatchback <1400 CC, Gasoline), with 8% uplift | verified_primary | India (national) | Published 2015 from 2011-13 fleet data. Per vehicle-km. Divide by occupancy for per-person comparisons. Default occupancy is 1 (solo driver). |
| car_diesel_km (v2) | emitted | 0.126 | km / vehicle-km | CO2 | india-ghgp-road-2015: Section 5.3.1, p.28, row 23 (Hatchback <1400 CC, Diesel), with 8% uplift | verified_primary | India (national) | Published 2015 from 2011-13 fleet data. Per vehicle-km; default occupancy 1. |
| car_cng_km (v1) | emitted | 0.068 | km / vehicle-km | CO2 | india-ghgp-road-2015: Section 5.3.1, p.28, row 2 (Small <800 CC, CNG), with 8% uplift | verified_primary | India (national) | Published 2015. Per vehicle-km; default occupancy 1. |
| motorbike_km (v2) | emitted | 0.0319 | km / vehicle-km | CO2 | india-ghgp-road-2015: Section 5.1.1, p.24, row 4 (Motorcycle <125 CC), with 10% uplift | verified_primary | India (national) | Published 2015. Per vehicle-km; default occupancy 1 (rider only). |
| scooter_km (v1) | emitted | 0.0368 | km / vehicle-km | CO2 | india-ghgp-road-2015: Section 5.1.1, p.24, row 1 (Scooter <110 CC), with 10% uplift | verified_primary | India (national) | Published 2015. Per vehicle-km; default occupancy 1. |
| auto_rickshaw_cng_km (v1) | emitted | 0.10768 | km / vehicle-km | CO2 | india-ghgp-road-2015: Section 5.2.1, p.26 (three-wheeler, CNG) | verified_primary | India (national) | Published 2015. Per vehicle-km. The source text in section 5.2 also cites 0.05163 kg CO2/km for three-wheelers, which conflicts with this table value; the table value is used. |
| bus_km (v2) | emitted | 0.015161 | km / passenger-km | CO2 | india-ghgp-road-2015: Section 5.4.1, p.30 (intracity buses) | verified_primary | India (national) | Published 2015. Per passenger-km; average occupancy already included. Not for BRTS or intercity buses. |
| rail_km (v2) | emitted | 0.007976 | km / passenger-km | CO2 | india-ghgp-rail-2015: Executive Summary, p.7 (suburban, FY2014-15) | verified_primary | India (national) | FY2014-15 data; grid factor much higher than today, so likely an overestimate. Per passenger-km; occupancy included. Excludes metro (MRTS). |
| rail_long_distance_km (v1) | emitted | 0.007837 | km / passenger-km | CO2 | india-ghgp-rail-2015: Executive Summary, p.7 (non-suburban, FY2014-15) | verified_primary | India (national) | FY2014-15 data. Per passenger-km; no split by class (AC / non-AC). |
| metro_km (v1) | emitted | 0.0278 | km / passenger-km | CO2e | desnz-ghg-2025-secondary: London Underground (as reproduced) | secondary | United Kingdom (international_proxy) | UK factor used as an international proxy; not Indian data. No India metro factor was found in the India GHG Program papers (they exclude MRTS). |
| flight_domestic_km (v1) | emitted | 0.229 | km / passenger-km | CO2e | desnz-ghg-2025-secondary: Domestic flight average, with RF (as reproduced) | secondary | United Kingdom (international_proxy) | UK factor used as an international proxy; not Indian data. |
| walk_cycle_km (v1) | emitted | 0 | km / passenger-km | CO2 | -: Definition | definition | n/a (global_average) | Zero by definition of the system boundary, not a measured value. |
| electricity_kwh (v2) | emitted | 0.675 | kWh / kWh | CO2 | cea-co2-baseline-v22: Annexure-I p.22; Table B p.28 (Weighted Average Emission Rate incl. RES, incl. imports, FY2025-26 = 0.675 tCO2/MWh) | verified_primary | India (national) | National average. State grids differ, and T&D losses would raise the value at the plug. |
| lpg_kg (v1) | emitted | 2.94 | kg / kg | CO2e | -: None | illustrative | n/a (global_average) | ILLUSTRATIVE: close to published LPG combustion factors but not taken from a cited table in this release. |
| removal_certificate_kg (v1) | removed | 1 | kg / kg CO2 stated on certificate | CO2 | -: User certificate | user_reported | n/a (local) | Self-reported. Carbon Compass does not verify certificates, their additionality or their permanence. |
| food_rice_kg (v1) | emitted | 4.45 | kg / kg of product | CO2e | poore-nemecek-2018-owid: CSV row "Rice", year 2010 | secondary | Global average (global_average) | Global average; Indian production may differ substantially. |
| food_wheat_kg (v1) | emitted | 1.57 | kg / kg of product | CO2e | poore-nemecek-2018-owid: CSV row "Wheat & Rye", year 2010 | secondary | Global average (global_average) | Global average; Indian production may differ substantially. |
| food_pulses_kg (v1) | emitted | 1.79 | kg / kg of product | CO2e | poore-nemecek-2018-owid: CSV row "Other Pulses", year 2010 | secondary | Global average (global_average) | Global average; Indian production may differ substantially. |
| food_vegetables_kg (v1) | emitted | 0.53 | kg / kg of product | CO2e | poore-nemecek-2018-owid: CSV row "Other Vegetables", year 2010 | secondary | Global average (global_average) | Global average; Indian production may differ substantially. |
| food_milk_kg (v1) | emitted | 3.15 | kg / kg of product | CO2e | poore-nemecek-2018-owid: CSV row "Milk", year 2010 | secondary | Global average (global_average) | Global average; Indian production may differ substantially. |
| food_cheese_kg (v1) | emitted | 23.88 | kg / kg of product | CO2e | poore-nemecek-2018-owid: CSV row "Cheese", year 2010 | secondary | Global average (global_average) | Global average; Indian production may differ substantially. |
| food_eggs_kg (v1) | emitted | 4.67 | kg / kg of product | CO2e | poore-nemecek-2018-owid: CSV row "Eggs", year 2010 | secondary | Global average (global_average) | Global average; Indian production may differ substantially. |
| food_poultry_kg (v1) | emitted | 9.87 | kg / kg of product | CO2e | poore-nemecek-2018-owid: CSV row "Poultry Meat", year 2010 | secondary | Global average (global_average) | Global average; Indian production may differ substantially. |
| food_lamb_kg (v1) | emitted | 39.72 | kg / kg of product | CO2e | poore-nemecek-2018-owid: CSV row "Lamb & Mutton", year 2010 | secondary | Global average (global_average) | Global average; Indian production may differ substantially. |
| food_beef_kg (v1) | emitted | 99.48 | kg / kg of product | CO2e | poore-nemecek-2018-owid: CSV row "Beef (beef herd)", year 2010 | secondary | Global average (global_average) | Global average; Indian production may differ substantially. |
| food_fish_farmed_kg (v1) | emitted | 13.63 | kg / kg of product | CO2e | poore-nemecek-2018-owid: CSV row "Fish (farmed)", year 2010 | secondary | Global average (global_average) | Global average; Indian production may differ substantially. |
| food_tofu_kg (v1) | emitted | 3.16 | kg / kg of product | CO2e | poore-nemecek-2018-owid: CSV row "Tofu", year 2010 | secondary | Global average (global_average) | Global average; Indian production may differ substantially. |
| food_potatoes_kg (v1) | emitted | 0.46 | kg / kg of product | CO2e | poore-nemecek-2018-owid: CSV row "Potatoes", year 2010 | secondary | Global average (global_average) | Global average; Indian production may differ substantially. |
| food_bananas_kg (v1) | emitted | 0.86 | kg / kg of product | CO2e | poore-nemecek-2018-owid: CSV row "Bananas", year 2010 | secondary | Global average (global_average) | Global average; Indian production may differ substantially. |
| food_pork_kg (v1) | emitted | 12.31 | kg / kg of product | CO2e | poore-nemecek-2018-owid: CSV row "Pig Meat", year 2010 | secondary | Global average (global_average) | Global average; Indian production may differ substantially. |
| meal_vegetarian (v2) | emitted | 1.1515 | meal / meal | CO2e | poore-nemecek-2018-owid: Computed: sum of ingredient kg x Poore & Nemecek factor | illustrative | Global average (global_average) | Recipe quantities (kg per serving) are ILLUSTRATIVE assumptions: rice 0.15 kg, pulses 0.05 kg, vegetables 0.15 kg, milk 0.1 kg. Ingredient factors are global averages. Milk is a proxy for curd and dairy. |
| meal_vegan (v2) | emitted | 0.8723 | meal / meal | CO2e | poore-nemecek-2018-owid: Computed: sum of ingredient kg x Poore & Nemecek factor | illustrative | Global average (global_average) | Recipe quantities (kg per serving) are ILLUSTRATIVE assumptions: rice 0.15 kg, pulses 0.07 kg, vegetables 0.15 kg. Ingredient factors are global averages. Milk is a proxy for curd and dairy. |
| meal_meat_heavy (v2) | emitted | 2.201 | meal / meal | CO2e | poore-nemecek-2018-owid: Computed: sum of ingredient kg x Poore & Nemecek factor | illustrative | Global average (global_average) | Recipe quantities (kg per serving) are ILLUSTRATIVE assumptions: rice 0.15 kg, poultry 0.15 kg, vegetables 0.1 kg. Ingredient factors are global averages. Milk is a proxy for curd and dairy. |
| avoided_walk_cycle_vs_car_km (derived(car_petrol_km@v2,walk_cycle_km@v1)) | avoided | 0.14 | km / passenger-km | CO2 | india-ghgp-road-2015: Computed: baseline factor minus alternative factor (current versions) | derived | India (national) | Hypothetical saving compared with the stated baseline. Not a removal and never subtracted from the footprint. Vehicle-km baselines assume occupancy 1. Rooftop solar assumed to have zero operational emissions. |
| avoided_bus_vs_car_km (derived(car_petrol_km@v2,bus_km@v2)) | avoided | 0.124839 | km / passenger-km | CO2 | india-ghgp-road-2015: Computed: baseline factor minus alternative factor (current versions) | derived | India (national) | Hypothetical saving compared with the stated baseline. Not a removal and never subtracted from the footprint. Vehicle-km baselines assume occupancy 1. Rooftop solar assumed to have zero operational emissions. |
| avoided_rail_vs_car_km (derived(car_petrol_km@v2,rail_km@v2)) | avoided | 0.132024 | km / passenger-km | CO2 | india-ghgp-road-2015: Computed: baseline factor minus alternative factor (current versions) | derived | India (national) | Hypothetical saving compared with the stated baseline. Not a removal and never subtracted from the footprint. Vehicle-km baselines assume occupancy 1. Rooftop solar assumed to have zero operational emissions. |
| avoided_bus_vs_motorbike_km (derived(motorbike_km@v2,bus_km@v2)) | avoided | 0.016739 | km / passenger-km | CO2 | india-ghgp-road-2015: Computed: baseline factor minus alternative factor (current versions) | derived | India (national) | Hypothetical saving compared with the stated baseline. Not a removal and never subtracted from the footprint. Vehicle-km baselines assume occupancy 1. Rooftop solar assumed to have zero operational emissions. |
| avoided_solar_kwh (derived(electricity_kwh@v2)) | avoided | 0.675 | kWh / kWh | CO2 | cea-co2-baseline-v22: Computed: baseline factor minus alternative factor (current versions) | derived | India (national) | Hypothetical saving compared with the stated baseline. Not a removal and never subtracted from the footprint. Vehicle-km baselines assume occupancy 1. Rooftop solar assumed to have zero operational emissions. |

## Superseded versions (kept so historical records stay reproducible)

| Factor | Version | Value | Source | Replaced by |
|---|---|---|---|---|
| car_petrol_km | v1 | 0.16272 | desnz-ghg-2025-secondary | v2 |
| car_diesel_km | v1 | 0.17304 | desnz-ghg-2025-secondary | v2 |
| motorbike_km | v1 | 0.11367 | desnz-ghg-2025-secondary | v2 |
| bus_km | v1 | 0.10385 | desnz-ghg-2025-secondary | v2 |
| rail_km | v1 | 0.03546 | desnz-ghg-2025-secondary | v2 |
| electricity_kwh | v1 | 0.727 | cea-co2-baseline-v22 | v2 |
| meal_meat_heavy | v1 | 3.5 | illustrative | v2 |
| meal_vegetarian | v1 | 1 | illustrative | v2 |
| meal_vegan | v1 | 0.6 | illustrative | v2 |

## How versioning protects history

- Every saved activity stores `factorVersion`, `kgPerUnit`, `gasBasis` and a full `snapshot` (dataset, reference, geography, assumptions). Receipts store both factor snapshots.
- A catalog update adds a new version and marks the old one `superseded`. Existing records keep their stored values (tested: an HC-01 record calculated with 0.16272 stays 1.627 kg after migration).
- Derived factors (avoided emissions, meal recipes) are recomputed from the current versions at startup, and their version string names the inputs, for example `derived(car_petrol_km@v2,bus_km@v2)`.

## Contextual data (not a benchmark)

India CO2 emissions per capita, 2025: **2.188 t CO2 per person** (Global Carbon Budget 2026 via OWID, fossil fuels and industry, territorial, excludes land-use change). This is a national territorial CO2 figure. It is **not** comparable to a personal lifestyle CO2e footprint and is not used in any calculation.

## Avoided emissions method

Estimated difference = baseline emissions minus alternative emissions, against a baseline the user selects explicitly. This follows the general principles in the GHG Protocol working paper *Estimating and Reporting Avoided Emissions* (an explicit baseline, reported separately, never netted against the footprint). **No compliance or certification is claimed.**

## Pending

1. Download the DESNZ 2026 flat file and the CEA v22 XLSX on a machine with access, then replace the secondary values.
2. Have a person cross-check the extracted CEA and India GHG Program values against the PDFs.
3. Look for an India metro factor (for example DMRC sustainability reports) to replace the UK Underground proxy.
4. Find a cited LPG factor (currently illustrative).
