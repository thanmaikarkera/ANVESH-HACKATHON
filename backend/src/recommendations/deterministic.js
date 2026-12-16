import { round3 } from '../calc.js';
import { getFactor } from '../factors.js';

// Rule-based tips computed only from the user's own logged data.
// Used whenever the AI provider is missing, slow, failing or returns bad output.
export function deterministicRecommendations({ summary, activities }) {
  const recs = [];
  const qtyBy = (id) => activities.filter((a) => a.factorId === id).reduce((s, a) => s + a.quantity, 0);

  if (activities.length === 0) {
    return [{
      title: 'Start with one day of logging',
      action: 'Log your travel, electricity use and meals for today.',
      reason: 'There are no activities in this period yet, so there is nothing to compare.',
    }];
  }

  const carKm = qtyBy('car_petrol_km') + qtyBy('car_diesel_km');
  if (carKm > 0) {
    const bus = getFactor('bus_km').kgPerUnit;
    const car = getFactor('car_petrol_km').kgPerUnit;
    const shift = carKm * 0.25;
    recs.push({
      title: 'Shift a quarter of your car trips',
      action: `Take the bus, walk or cycle for about ${round3(shift)} km of the ${round3(carKm)} km you drove.`,
      reason: `By bus that saves about ${round3(shift * (car - bus))} kg CO2e; walking or cycling saves about ${round3(shift * car)} kg CO2e (petrol-car baseline).`,
    });
  }

  const bikeKm = qtyBy('motorbike_km');
  if (bikeKm > 0) {
    recs.push({
      title: 'Combine short scooter trips',
      action: 'Group errands into one trip, or walk trips under 2 km.',
      reason: `Your motorbike/scooter use added about ${round3(bikeKm * getFactor('motorbike_km').kgPerUnit)} kg CO2e in this period.`,
    });
  }

  const kwh = qtyBy('electricity_kwh');
  if (kwh > 0) {
    recs.push({
      title: 'Trim electricity use by 10%',
      action: 'Switch off standby devices, raise the AC set point to 24-26 °C and use fans where possible.',
      reason: `A 10% cut on ${round3(kwh)} kWh avoids about ${round3(kwh * 0.1 * getFactor('electricity_kwh').kgPerUnit)} kg CO2 at the India grid average.`,
    });
  }

  const meat = qtyBy('meal_meat_heavy');
  if (meat > 0) {
    const diff = getFactor('meal_meat_heavy').kgPerUnit - getFactor('meal_vegetarian').kgPerUnit;
    recs.push({
      title: 'Swap some meat-heavy meals',
      action: `Replace ${Math.max(1, Math.round(meat / 2))} of your ${meat} meat-heavy meals with vegetarian ones.`,
      reason: `Each swap saves roughly ${round3(diff)} kg CO2e (illustrative meal factors).`,
    });
  }

  const flights = qtyBy('flight_domestic_km');
  if (flights > 0) {
    recs.push({
      title: 'Consider rail for your next domestic trip',
      action: 'Check train options before booking short domestic flights.',
      reason: `Flights logged in this period added about ${round3(flights * getFactor('flight_domestic_km').kgPerUnit)} kg CO2e; rail is far lower per km.`,
    });
  }

  if (summary.avoidedKg > 0) {
    recs.push({
      title: 'Keep up your climate-positive habits',
      action: 'Repeat the low-carbon choices you logged this period.',
      reason: `You logged about ${summary.avoidedKg} kg CO2e of avoided emissions compared with the stated baselines. This is an estimated saving, not a removal.`,
    });
  }

  if (recs.length === 0) {
    const top = summary.byCategory[0];
    recs.push({
      title: `Look at your ${top?.category ?? 'largest'} emissions`,
      action: 'Pick one activity in this category and try a lower-carbon alternative this week.',
      reason: top ? `${top.category} is your largest category at ${top.emittedKg} kg CO2e in this period.` : 'This is where most of your footprint comes from.',
    });
  }
  return recs.slice(0, 5);
}
