export function measurementDescription(measurement) {
  if (!measurement?.height || !measurement?.width) return '';
  const number = value => Number(value).toLocaleString('es-AR', { maximumFractionDigits: 2, useGrouping: false });
  const shape = { oval: ' · óvalo', circle: ' · círculo', quadrilateral: ' · contorno irregular' }[measurement.shape?.kind] || '';
  return `${number(measurement.height)} × ${number(measurement.width)} mm${shape}`;
}
export function reviewedTranscription(record) {
  return [['Frente', record.frontText], ['Soporte', record.mountText], ['Reverso', record.backText], ['Sellos', record.marks || record.stamps]]
    .filter(([, value]) => value).map(([label, value]) => `${label}:\n${value}`).join('\n\n');
}
export function syncReviewedEvidence(record, analytics) {
  if (!record.reviewedImport) return;
  for (const analytic of analytics || []) {
    if (analytic.source !== 'inventory' || analytic.sourceCatalogRecordId !== record.id) continue;
    Object.assign(analytic, { authorPossible: record.authorPossible || '', dateSource: record.boxWork?.dateSource || '',
      dateKind: record.boxWork?.dateKind === 'estimated' ? 'Estimada' : record.boxWork?.dateKind === 'documented' ? 'Consignada' : '',
      dateFrom: record.boxWork?.dateFrom || '', dateTo: record.boxWork?.dateTo || '',
      physical: measurementDescription(record.boxWork?.measurement), measurement: structuredClone(record.boxWork?.measurement),
      imageClass: record.imageClass || '', pose: record.pose || '', framing: record.framing || '', objects: structuredClone(record.objects || []),
      descriptionNotes: record.notes || '' });
  }
}
