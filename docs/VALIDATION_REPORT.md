# Validation report

Generated: 2026-12-16T09:00:18.754Z by `npm run validate`. Catalog version: 2026-12-16.1.

**Result: 15 of 15 arithmetic cases passed** (tolerance 0.0005 kg, for rounding to 3 decimals).

> Arithmetic validation cases. Expected values were calculated by hand from the source table value (quantity x factor) independently of the application code. These cases check that the API applies the documented factors correctly. They do NOT show that estimated emissions match real-world measured emissions.

| Case | Factor used | Input | Working (independent) | Expected kg | API kg | Difference | Pass |
|---|---|---|---|---|---|---|---|
| V01 | car_petrol_km@v2 = 0.14 kg/km | 25 km | 25 x 0.140 = 3.5 | 3.5 | 3.5 | 0 | PASS |
| V02 | car_diesel_km@v2 = 0.126 kg/km | 40 km | 40 x 0.126 = 5.04 | 5.04 | 5.04 | 0 | PASS |
| V03 | motorbike_km@v2 = 0.0319 kg/km | 18 km | 18 x 0.0319 = 0.5742 | 0.5742 | 0.574 | -0.0002 | PASS |
| V04 | scooter_km@v1 = 0.0368 kg/km | 12 km | 12 x 0.0368 = 0.4416 | 0.4416 | 0.442 | 0.0004 | PASS |
| V05 | bus_km@v2 = 0.015161 kg/km | 30 km | 30 x 0.015161 = 0.45483 | 0.45483 | 0.455 | 0.00017 | PASS |
| V06 | rail_km@v2 = 0.007976 kg/km | 45 km | 45 x 0.007976 = 0.35892 | 0.35892 | 0.359 | 0.00008 | PASS |
| V07 | electricity_kwh@v2 = 0.675 kg/kWh | 120 kWh | 120 x 0.675 = 81 | 81 | 81 | 0 | PASS |
| V08 | electricity_kwh@v2 = 0.675 kg/kWh | 2500 Wh | 2500 Wh = 2.5 kWh; 2.5 x 0.675 = 1.6875 | 1.6875 | 1.688 | 0.0005 | PASS |
| V09 | auto_rickshaw_cng_km@v1 = 0.10768 kg/km | 10 km | 10 x 0.10768 = 1.0768 | 1.0768 | 1.077 | 0.0002 | PASS |
| V10 | food_rice_kg@v1 = 4.45 kg/kg | 0.5 kg | 0.5 x 4.45 = 2.225 | 2.225 | 2.225 | 0 | PASS |
| V11 | food_lamb_kg@v1 = 39.72 kg/kg | 200 g | 200 g = 0.2 kg; 0.2 x 39.72 = 7.944 | 7.944 | 7.944 | 0 | PASS |
| V12 | meal_vegetarian@v2 = 1.1515 kg/meal | 1 meal | 0.6675 + 0.0895 + 0.0795 + 0.315 = 1.1515 | 1.1515 | 1.152 | 0.0005 | PASS |
| V13 | avoided_bus_vs_car_km@derived(car_petrol_km@v2,bus_km@v2) = 0.124839 kg/km | 10 km | 10 x (0.140 - 0.015161) = 1.24839 | 1.24839 | 1.248 | -0.00039 | PASS |
| V14 | car_petrol_km@v2 vs bus_km@v2 | {"baselineFactorId":"car_petrol_km","alternativeFactorId":"bus_km","quantity":10,"frequencyPerMonth":20,"months":3} | monthly baseline 10 x 0.140 x 20 = 28; alternative 10 x 0.015161 x 20 = 3.0322; (28 - 3.0322) x 3 = 74.9034 | 74.9034 | 74.903 | -0.0004 | PASS |
| V15 | car_petrol_km@v2 vs car_petrol_km@v2 | {"baselineFactorId":"car_petrol_km","alternativeFactorId":"car_petrol_km","quantity":10,"frequencyPerMonth":20,"months":2,"alternativeOccupancy":2} | baseline 10 x 0.140 x 20 = 28/month; pooled 14/month; difference 14 x 2 = 28 | 28 | 28 | 0 | PASS |

## Sources per case

- V01: India GHG Program Road 2015, Sec 5.3.1 p.28 row 5 (with uplift)
- V02: India GHG Program Road 2015, Sec 5.3.1 p.28 row 23 (with uplift)
- V03: India GHG Program Road 2015, Sec 5.1.1 p.24 row 4 (with uplift)
- V04: India GHG Program Road 2015, Sec 5.1.1 p.24 row 1 (with uplift)
- V05: India GHG Program Road 2015, Sec 5.4.1 p.30
- V06: India GHG Program Rail 2015, Exec Summary p.7 (suburban 2014-15)
- V07: CEA CO2 Baseline Database v22.0, Table B p.28, FY2025-26 0.675 tCO2/MWh
- V08: CEA v22.0 (unit conversion Wh -> kWh)
- V09: India GHG Program Road 2015, Sec 5.2.1 p.26 (CNG)
- V10: Poore & Nemecek 2018 via OWID, row Rice
- V11: Poore & Nemecek 2018 via OWID, row Lamb & Mutton (unit conversion g -> kg)
- V12: Recipe: rice 0.15 kg (4.45), pulses 0.05 kg (1.79), vegetables 0.15 kg (0.53), milk 0.10 kg (3.15), Poore & Nemecek via OWID
- V13: Derived: car 0.140 (vehicle-km, occupancy 1) - bus 0.015161 (passenger-km)
- V14: Car 0.140 vs bus 0.015161 (India GHG Program)
- V15: Car pooling: occupancy 2 halves per-person vehicle-km emissions

## Food factor snapshot check

Every catalog food factor was compared with the downloaded OWID CSV snapshot (backend/catalog/raw): 15 of 15 match exactly.

## What this does and does not show

- It shows the API multiplies quantities by the documented factor values, converts units correctly, and computes derived and scenario values as documented.
- It does not show that the factors describe any individual journey, meal or appliance accurately, or that estimates match measured emissions.
- The CEA and India GHG Program values were extracted from the official PDFs by automated text extraction. A person has not yet cross-checked them against the documents (see DATA_SOURCES.md).
