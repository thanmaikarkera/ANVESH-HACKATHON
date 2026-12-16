// Unit normalization. Each factor declares its canonical unit; inputs may use
// any unit in the same dimension.
const CONVERSIONS = {
  km: { km: 1, m: 0.001, mi: 1.609344 },
  kWh: { kWh: 1, Wh: 0.001, MWh: 1000 },
  kg: { kg: 1, g: 0.001, t: 1000 },
  meal: { meal: 1 },
};

export function supportedUnits(canonical) {
  return Object.keys(CONVERSIONS[canonical] || { [canonical]: 1 });
}

// Returns the quantity in the factor's canonical unit, or null if incompatible.
export function toCanonical(quantity, inputUnit, canonical) {
  if (inputUnit === undefined || inputUnit === null || inputUnit === canonical) return quantity;
  const table = CONVERSIONS[canonical];
  if (!table || !(inputUnit in table)) return null;
  return quantity * table[inputUnit];
}
