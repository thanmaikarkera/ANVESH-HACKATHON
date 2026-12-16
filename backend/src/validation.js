import { badRequest } from './errors.js';
import { getFactor } from './factors.js';
import { toCanonical, supportedUnits } from './units.js';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_QTY = 100000;

export function isValidDate(s) {
  if (typeof s !== 'string' || !DATE_RE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export function addDays(dateStr, n) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function str(v, field, max, errors) {
  if (typeof v !== 'string' || v.trim().length === 0) {
    errors.push({ field, message: `${field} is required` });
    return null;
  }
  const t = v.trim();
  if (t.length > max) errors.push({ field, message: `${field} must be at most ${max} characters` });
  return t;
}

function fail(message, errors) {
  if (errors.length) throw badRequest(message, errors);
}

export function validateProfile(body) {
  const errors = [];
  const name = str(body?.name, 'name', 80, errors);
  const city = str(body?.city, 'city', 120, errors);
  fail('Invalid profile', errors);
  return { name, city };
}

function quantityError(q) {
  return typeof q !== 'number' || !Number.isFinite(q) || q <= 0 || q > MAX_QTY;
}

export function validateActivity(body) {
  const errors = [];
  if (body?.profileId !== undefined && (typeof body.profileId !== 'string' || !body.profileId.trim())) errors.push({ field: 'profileId', message: 'profileId must be a non-empty string' });
  const factor = typeof body?.factorId === 'string' ? getFactor(body.factorId) : undefined;
  if (!factor) errors.push({ field: 'factorId', message: 'factorId must be an id from GET /api/factors' });
  if (quantityError(body?.quantity)) errors.push({ field: 'quantity', message: `quantity must be a finite number greater than 0 and at most ${MAX_QTY}` });
  if (body?.unit !== undefined && factor && toCanonical(1, body.unit, factor.unit) === null) errors.push({ field: 'unit', message: `unit must be one of ${supportedUnits(factor.unit).join(', ')}` });
  if (!isValidDate(body?.date)) errors.push({ field: 'date', message: 'date must be a valid YYYY-MM-DD calendar date' });
  const note = body?.note ?? null;
  if (note !== null && (typeof note !== 'string' || note.length > 280)) errors.push({ field: 'note', message: 'note must be a string of at most 280 characters' });
  if (body?.clientRequestId !== undefined && (typeof body.clientRequestId !== 'string' || body.clientRequestId.length > 100)) errors.push({ field: 'clientRequestId', message: 'string up to 100 characters' });
  fail('Invalid activity', errors);
  return { profileId: body.profileId?.trim(), factorId: body.factorId, quantity: body.quantity, unit: body.unit, date: body.date, note, clientRequestId: body.clientRequestId };
}

export function validateCalculate(body) {
  const list = body?.activities;
  if (!Array.isArray(list) || list.length === 0 || list.length > 50) {
    throw badRequest('activities must be a non-empty array of at most 50 items', [{ field: 'activities', message: 'expected 1 to 50 items' }]);
  }
  const errors = [];
  list.forEach((a, i) => {
    if (typeof a?.factorId !== 'string' || !getFactor(a.factorId)) errors.push({ field: `activities[${i}].factorId`, message: 'unknown factorId' });
    if (quantityError(a?.quantity)) errors.push({ field: `activities[${i}].quantity`, message: `quantity must be a finite number greater than 0 and at most ${MAX_QTY}` });
  });
  fail('Invalid calculation request', errors);
  return list.map((a) => ({ factorId: a.factorId, quantity: a.quantity }));
}

// from/to are optional and inclusive. Defaults: to = today (UTC), from = to - 6 days.
export function validateRange(q, { defaultDays = 7, maxDays = 366 } = {}) {
  const errors = [];
  const to = q?.to ?? new Date().toISOString().slice(0, 10);
  if (!isValidDate(to)) errors.push({ field: 'to', message: 'to must be YYYY-MM-DD' });
  const from = q?.from ?? (isValidDate(to) ? addDays(to, -(defaultDays - 1)) : undefined);
  if (!isValidDate(from)) errors.push({ field: 'from', message: 'from must be YYYY-MM-DD' });
  fail('Invalid date range', errors);
  if (from > to) throw badRequest('from must not be after to', [{ field: 'from', message: 'from must not be after to' }]);
  const span = (new Date(`${to}T00:00:00Z`) - new Date(`${from}T00:00:00Z`)) / 86400000 + 1;
  if (span > maxDays) throw badRequest(`date range must be at most ${maxDays} days`, [{ field: 'from', message: 'range too long' }]);
  return { from, to };
}
