const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Printable Carbon Receipt (self-contained HTML, no scripts).
export function renderReceiptHtml(r) {
  const row = (k, v) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`;
  const f = (x) => `${x.factor.kgPerUnit} kg/${x.factor.unit} (${x.factor.basis}, ${x.factor.gasBasis}); ${x.factor.datasetName ?? 'no dataset'} ${x.factor.datasetVersion ?? ''}; factor ${x.factor.factorId}@${x.factor.factorVersion}; ${x.factor.geography} (${x.factor.geographyStatus})`;
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Carbon Receipt ${esc(r.id)}</title>
<style>body{font-family:system-ui,sans-serif;max-width:720px;margin:2rem auto;color:#1d2b22}h1{font-size:1.4rem}table{border-collapse:collapse;width:100%}th,td{text-align:left;vertical-align:top;padding:.4rem;border-bottom:1px solid #ddd}th{width:32%}.note{font-size:.85rem;color:#555}</style></head><body>
<h1>Carbon Receipt</h1><table>
${row('Receipt ID', r.id)}${row('Profile ID', r.profileId)}${row('Action ID', r.actionId)}${row('Activity ID', r.activityId)}
${row('Date', r.date)}${row('Recorded at (UTC)', r.createdAt)}${row('Evidence state', r.evidenceState)}${row('Evidence reference', r.evidenceRef ?? '-')}
${row('Quantity', `${r.quantity} ${r.unit}`)}
${row('Baseline', `${r.baseline.label}: ${r.baseline.kgCO2e} kg`)}${row('Baseline factor', f(r.baseline))}
${row('Adopted alternative', `${r.alternative.label}: ${r.alternative.kgCO2e} kg`)}${row('Alternative factor', f(r.alternative))}
${row('Result', r.differenceLabel)}${row('Note', r.note ?? '-')}
</table>
${r.warnings?.length ? `<p class="note">Warnings: ${r.warnings.map(esc).join(' ')}</p>` : ''}
<p class="note">${esc(r.disclaimer)}</p></body></html>`;
}
