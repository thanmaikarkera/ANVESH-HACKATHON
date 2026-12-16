import { randomUUID } from 'node:crypto';
import { compare } from './comparison.js';
import { getFactor } from './factors.js';
import { round3 } from './calc.js';
import { badRequest, notFound, ApiError } from './errors.js';
import { isValidDate } from './validation.js';

const EVIDENCE = ['user_reported', 'sensor_observed'];

export function validatePlan(body) {
  const errors = [];
  for (const k of ['baselineFactorId', 'alternativeFactorId']) if (typeof body?.[k] !== 'string') errors.push({ field: k, message: 'required' });
  if (typeof body?.quantity !== 'number' || !Number.isFinite(body.quantity) || body.quantity <= 0 || body.quantity > 10000) errors.push({ field: 'quantity', message: 'must be > 0 and <= 10000' });
  if (body?.plannedDate !== undefined && !isValidDate(body.plannedDate)) errors.push({ field: 'plannedDate', message: 'YYYY-MM-DD' });
  if (body?.note !== undefined && (typeof body.note !== 'string' || body.note.length > 280)) errors.push({ field: 'note', message: 'max 280 characters' });
  if (body?.clientRequestId !== undefined && (typeof body.clientRequestId !== 'string' || body.clientRequestId.length > 100)) errors.push({ field: 'clientRequestId', message: 'string up to 100 characters' });
  if (errors.length) throw badRequest('Invalid action', errors);
  return body;
}

// Planned actions never enter completed totals.
export function planAction(repo, profile, body) {
  const b = validatePlan(body);
  if (b.clientRequestId) {
    const existing = repo.findActionByClientRequest(profile.id, b.clientRequestId);
    if (existing) return { action: existing, duplicate: true };
  }
  const c = compare(b);
  const plan = {
    evidenceState: 'planned',
    estimateAtPlanning: { baselineKg: c.baseline.kgCO2e, alternativeKg: c.alternative.kgCO2e, differenceKg: c.differenceKg, differenceType: c.differenceType },
    baseline: c.baseline,
    alternative: c.alternative,
    baselineOccupancy: b.baselineOccupancy ?? 1,
    alternativeOccupancy: b.alternativeOccupancy ?? 1,
    warnings: c.warnings,
    plannedAt: new Date().toISOString(),
  };
  const action = repo.insertAction({ profileId: profile.id, baselineFactorId: b.baselineFactorId, alternativeFactorId: b.alternativeFactorId, quantity: c.quantity, unit: c.unit, plannedDate: b.plannedDate, note: b.note, plan, clientRequestId: b.clientRequestId });
  return { action, duplicate: false };
}

// Atomically: record the actual alternative activity, the estimated avoided
// emissions (only if positive) and a receipt. Repeat calls return the existing
// receipt instead of double counting.
export function confirmAction(repo, profile, actionId, body = {}) {
  const errors = [];
  if (!isValidDate(body.date)) errors.push({ field: 'date', message: 'date (YYYY-MM-DD) is required' });
  const evidenceState = body.evidenceState ?? 'user_reported';
  if (!EVIDENCE.includes(evidenceState)) errors.push({ field: 'evidenceState', message: `one of ${EVIDENCE.join(', ')}` });
  if (evidenceState === 'sensor_observed') errors.push({ field: 'evidenceState', message: 'sensor_observed requires the Carbon Sentinel integration, which is not enabled' });
  if (body.evidenceRef !== undefined && (typeof body.evidenceRef !== 'string' || body.evidenceRef.length > 500)) errors.push({ field: 'evidenceRef', message: 'string up to 500 characters' });
  if (body.note !== undefined && (typeof body.note !== 'string' || body.note.length > 280)) errors.push({ field: 'note', message: 'max 280 characters' });
  if (errors.length) throw badRequest('Invalid confirmation', errors);

  return repo.tx(() => {
    const action = repo.getAction(actionId, profile.id);
    if (!action) throw notFound('Action not found');
    if (action.status === 'completed') {
      return { duplicate: true, receipt: repo.getReceiptByAction(action.id, profile.id) };
    }
    if (action.status === 'cancelled') throw new ApiError(409, 'ACTION_CANCELLED', 'This action was cancelled');

    const c = compare({
      baselineFactorId: action.baselineFactorId,
      alternativeFactorId: action.alternativeFactorId,
      quantity: action.quantity,
      baselineOccupancy: action.plan.baselineOccupancy,
      alternativeOccupancy: action.plan.alternativeOccupancy,
    });
    const altFactor = getFactor(action.alternativeFactorId);

    let activity;
    if (body.existingActivityId) {
      activity = repo.getActivity(body.existingActivityId);
      if (!activity || activity.profileId !== profile.id) throw notFound('existingActivityId not found');
      if (activity.factorId !== action.alternativeFactorId || Math.abs(activity.quantity - action.quantity) > 1e-9 || activity.date !== body.date) {
        throw badRequest('existingActivityId does not match this action (factor, quantity and date must match)', [{ field: 'existingActivityId', message: 'mismatch' }]);
      }
      if (repo.isActivityLinked(activity.id)) throw new ApiError(409, 'ALREADY_LINKED', 'That activity is already linked to another receipt');
    } else {
      activity = repo.insertActivity({
        profileId: profile.id,
        factorId: altFactor.id,
        factorVersion: altFactor.version,
        label: altFactor.label,
        category: altFactor.category,
        kind: 'emitted',
        quantity: action.quantity,
        unit: altFactor.unit,
        kgPerUnit: altFactor.kgPerUnit,
        kgCO2e: c.alternative.kgCO2e,
        gasBasis: altFactor.gasBasis,
        date: body.date,
        source: altFactor.source,
        assumptions: altFactor.assumptions,
        status: altFactor.status,
        note: body.note ?? null,
        origin: 'action_confirmation',
        actionId: action.id,
        snapshot: { ...c.alternative.factor, occupancy: c.alternative.occupancy },
      });
    }

    let avoidedActivity = null;
    if (c.differenceType === 'reduction') {
      avoidedActivity = repo.insertActivity({
        profileId: profile.id,
        factorId: `scenario:${c.baseline.factorId}->${c.alternative.factorId}`,
        factorVersion: `${c.baseline.factor.factorVersion}|${c.alternative.factor.factorVersion}`,
        label: `Avoided vs ${c.baseline.label} (estimate)`,
        category: altFactor.category,
        kind: 'avoided',
        quantity: action.quantity,
        unit: altFactor.unit,
        kgPerUnit: round3(c.raw.diff / action.quantity),
        kgCO2e: c.differenceKg,
        gasBasis: c.baseline.factor.gasBasis === c.alternative.factor.gasBasis ? c.baseline.factor.gasBasis : 'mixed',
        date: body.date,
        source: 'Estimated difference: baseline minus adopted alternative (see receipt)',
        assumptions: 'Hypothetical saving versus the explicitly selected baseline. Not a removal and not independently verified.',
        status: 'documented',
        origin: 'action_confirmation',
        actionId: action.id,
        snapshot: { baseline: c.baseline.factor, alternative: c.alternative.factor },
      });
    }

    if (!repo.markActionCompleted(action.id, profile.id)) throw new ApiError(409, 'ACTION_STATE_CHANGED', 'Action is no longer planned');
    const now = new Date().toISOString();
    const receipt = repo.insertReceipt({
      id: `RCPT-${randomUUID()}`,
      profileId: profile.id,
      actionId: action.id,
      activityId: activity.id,
      avoidedActivityId: avoidedActivity?.id ?? null,
      date: body.date,
      createdAt: now,
      evidenceState,
      evidenceRef: body.evidenceRef ?? null,
      note: body.note ?? null,
      baseline: { label: c.baseline.label, factorId: c.baseline.factorId, kgCO2e: c.baseline.kgCO2e, occupancy: c.baseline.occupancy, factor: c.baseline.factor },
      alternative: { label: c.alternative.label, factorId: c.alternative.factorId, kgCO2e: c.alternative.kgCO2e, occupancy: c.alternative.occupancy, factor: c.alternative.factor },
      quantity: action.quantity,
      unit: altFactor.unit,
      differenceKg: c.differenceKg,
      differenceType: c.differenceType,
      differenceLabel: c.differenceType === 'reduction'
        ? `Estimated avoided emissions: ${c.differenceKg} kg`
        : c.differenceType === 'increase'
          ? `Estimated emissions increase: ${round3(-c.differenceKg)} kg`
          : 'No estimated difference',
      estimateAtPlanning: action.plan.estimateAtPlanning,
      warnings: c.warnings,
      disclaimer: 'Estimate based on average emission factors and your report. A user report or sensor observation is not independent verification of carbon savings. This is a record of an action, not a carbon credit.',
    });
    return { duplicate: false, receipt, activity, avoidedActivity };
  });
}
