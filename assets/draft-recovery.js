// Only presentation settings can be reconciled automatically. Bibliographic,
// inventory, analytical and image changes always require an explicit cotejo.
const canonical = value => JSON.stringify(value, (_key, item) => item && typeof item === 'object' && !Array.isArray(item)
  ? Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]])) : item);
export const sameValue = (left, right) => canonical(left) === canonical(right);
export function reconcilePresentationDraft(saved, base, latest, head, actor = '', now = new Date().toISOString()) {
  const withoutViews = data => Object.fromEntries(Object.entries(data).filter(([key]) => key !== 'recordViews'));
  if (!sameValue(withoutViews(base.state.data), withoutViews(latest.state.data)) || !sameValue(base.assets, latest.assets)) return null;
  const before = base.state.data.recordViews || {}, remote = latest.state.data.recordViews || {};
  const local = saved.state.data.recordViews || {}, merged = structuredClone(local);
  for (const sys of new Set([...Object.keys(before), ...Object.keys(remote)])) {
    if (sameValue(before[sys], remote[sys])) continue;
    if (!sameValue(local[sys], before[sys]) && !sameValue(local[sys], remote[sys])) throw new Error(`La vista del registro ${sys} cambió en ambos lados. Tu borrador se conserva para cotejar.`);
    if (Object.hasOwn(remote, sys)) merged[sys] = remote[sys]; else delete merged[sys];
  }
  const next = structuredClone(saved);
  next.backups = [...(next.backups || []), { id: crypto.randomUUID(), label: 'Antes de conciliar la presentación con GitHub',
    kind: 'pre_reconcile', version: saved.state.version, snapshot: structuredClone(saved.state.data),
    assets: structuredClone(saved.assets), files: structuredClone(saved.files || {}), created_at: now, created_by: actor }].slice(-5);
  next.state = { ...next.state, data: { ...next.state.data, recordViews: merged },
    version: Math.max(saved.state.version, latest.state.version) + 1, updatedAt: now, updatedBy: actor };
  next.baseCommit = head; next.revision++; next.changedAt = now; next.dirty = true;
  return next;
}
