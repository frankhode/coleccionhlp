import { syncReviewedEvidence } from './photograph-description.js?v=20261217-caja82';
import {measurementSignature} from './measurement-sync.js?v=20261217-unify';
import { barcodeKey, boxNumber, recordBarcode, boxRecords, belongsToBox, upsertBoxRecord, dateInterval, linkedAssets } from './box-catalog-model.js';
import { quadGeometry, validateShape } from './album-shape.js';

const text = value => String(value ?? '').trim();
const decimal = value => Number(text(value).replace(',', '.'));
export function quickMeasurement(values) {
  const kind = values.shapeKind || 'rectangle';
  if (!['rectangle', 'oval', 'circle', 'quadrilateral'].includes(kind)) throw new Error('Elegí una forma válida.');
  if (typeof values.rigid !== 'boolean') throw new Error('Indicá el tipo de soporte.');
  let height, width, shape;
  if (kind === 'quadrilateral') {
    const measures = Object.fromEntries(['top', 'bottom', 'left', 'right', 'diagonal'].map(key => [key, decimal(values[key])]));
    const geometry = quadGeometry(measures); height = geometry.height; width = geometry.width; shape = { kind, ...measures };
  } else {
    if (!text(values.height) && !text(values.width)) return null;
    width = decimal(values.width); height = kind === 'circle' ? width : decimal(values.height); shape = { kind };
    if (![height, width].every(v => Number.isFinite(v) && v > 0 && v <= 3000)) throw new Error('Completá alto y ancho en mm, mayores que 0 y de hasta 3000.');
  }
  validateShape(shape, width, height);
  return { height, width, shape, rigid: values.rigid };
}
export function barcodeMatch(data, barcode, boxId) {
  const key = barcodeKey(barcode);
  const matches = (data.catalogRecords || []).filter(r => [r.barcode, r.identifier].some(v => v && barcodeKey(v) === key));
  if (matches.length > 1) throw new Error('El barcode aparece en más de una ficha. Revisá los duplicados antes de continuar.');
  if (matches[0] && !belongsToBox(matches[0], boxId, data)) throw new Error('Ese barcode ya está relevado en otra caja.');
  return matches[0] || null;
}
export function knownBibliographicSys(data) {
  return new Set([...(data.bibliographicItems || []).map(r => r.sys), ...(data.fasEntries || []).flatMap(e => (e.records || []).map(r => r.sys))].filter(Boolean));
}
export function boxParentSys(data, boxId) {
  if (data.boxes[boxId]?.alephSys) return data.boxes[boxId].alephSys;
  const values = new Set((data.bibliographicItems || []).filter(r => belongsToBox(r, boxId, data)).map(r => r.sys).filter(Boolean));
  return values.size === 1 ? [...values][0] : '';
}
export function inventoryTranscription(record) {
  if (record.boxWork?.transcription != null) return String(record.boxWork.transcription);
  return [record.frontText && `Frente:\n${record.frontText}`, record.backText && `Reverso:\n${record.backText}`].filter(Boolean).join('\n\n');
}
export function quickValues(record, group = '') {
  const m = record?.boxWork?.measurement;
  return { barcode: record ? recordBarcode(record) : '', group: record?.boxWork?.group ?? m?.group ?? group,
    height: m?.height == null ? '' : String(m.height), width: m?.width == null ? '' : String(m.width),
    shapeKind: m?.shape?.kind || 'rectangle', rigid: m?.rigid ?? record?.boxWork?.rigid ?? false,
    ...Object.fromEntries(['top', 'bottom', 'left', 'right', 'diagonal'].map(k => [k, m?.shape?.[k] == null ? '' : String(m.shape[k])])),
    creator: record?.creator || '', date: record?.date || '', transcription: record ? inventoryTranscription(record) : '' };
}
export function saveQuickInventory(data, boxId, values, currentId = null, actor = '', assets = {}) {
  if (!data.boxes[boxId]) throw new Error('Elegí una caja.');
  const existing = currentId ? data.catalogRecords?.find(r => r.id === currentId) : null;
  if (currentId && !existing) throw new Error('La ficha ya no existe. Volvé a abrirla.');
  if (existing && !belongsToBox(existing, boxId, data)) throw new Error('La ficha cambió de caja. Volvé a abrirla.');
  const match = barcodeMatch(data, values.barcode, boxId);
  if (match && match.id !== currentId) throw new Error('Este barcode ya está cargado. Leelo con Enter para abrir su ficha.');
  const barcode = text(values.barcode), group = text(values.group), measure = quickMeasurement(values), now = new Date().toISOString();
  const record = { ...existing, id: existing?.id || `catalog-${crypto.randomUUID()}`, targetId: existing?.targetId || boxId,
    profile: existing?.profile || 'other', status: existing?.status || 'draft', materialType: existing?.materialType || 'Fotografía',
    title: existing?.title || `Fotografía ${barcode}`, titleManual: true, barcode, identifier: existing?.identifier || barcode,
    creator: text(values.creator), date: text(values.date), identifiedPeople: existing?.identifiedPeople || [], subjects: existing?.subjects || [], genres: existing?.genres || [],
    alephSys: existing?.alephSys || boxParentSys(data, boxId),
    boxWork: { ...existing?.boxWork, boxId, group, rigid: values.rigid, inventoried: true, inventoryUpdatedAt: now, transcription: String(values.transcription ?? '') } };
  if (!existing || existing.date !== record.date) {
    const interval = dateInterval({ date: record.date, boxWork: {} });
    record.boxWork.dateFrom = interval ? String(interval.from) : '';
    record.boxWork.dateTo = interval && interval.to !== interval.from ? String(interval.to) : '';
    record.boxWork.dateKind = interval?.estimated ? 'estimated' : 'documented';
  }
  if (measure) record.boxWork.measurement = { ...measure, barcode, group, boxNumber: boxNumber(boxId), boxTheme: data.boxes[boxId].title || 'Sin tema', hasGroups: !!group };
  else delete record.boxWork.measurement;
  record.boxWork.measurementSource = 'manual';
  if(measurementSignature(existing?.boxWork?.measurement)!==measurementSignature(record.boxWork.measurement))record.boxWork.measurementSyncState='pending';
  const next = upsertBoxRecord(data, record, actor);
  syncInventoryAnalytic(next, next.catalogRecords.find(r => r.id === record.id), assets, actor);
  return { data: next, record: next.catalogRecords.find(r => r.id === record.id) };
}
function syncInventoryAnalytic(data, record, assets, actor) {
  const parentSys = boxParentSys(data, record.boxWork.boxId);
  if (!parentSys || !knownBibliographicSys(data).has(parentSys)) return;
  record.alephSys = parentSys;
  data.analyticRecords ||= [];
  const sourceKey = `inventory:${record.id}`, existing = data.analyticRecords.find(r => r.sourceKey === sourceKey);
  const title = record.title || `Fotografía ${recordBarcode(record)}`;
  const now = new Date().toISOString();
  const analytic = { ...existing, id: existing?.id || `analytic-${crypto.randomUUID()}`, parentSys, source: 'inventory', sourceKey,
    sourceCatalogRecordId: record.id, itemBarcode: recordBarcode(record), barcode: recordBarcode(record), status: 'published',
    title: existing?.inventoryTitle && existing.title !== existing.inventoryTitle ? existing.title : title, inventoryTitle: title,
    author: record.creator || '', date: record.date || '', notes: inventoryTranscription(record), subjects: record.subjects || [], genres: record.genres || [],
    digitalAssetIds: [...new Set([...(existing?.digitalAssetIds || []).filter(id => assets[id]?.sys === parentSys), ...linkedAssets(record, assets).filter(a => a.sys === parentSys).map(a => a.id)])],
    createdAt: existing?.createdAt || now, updatedAt: now, createdBy: existing?.createdBy || actor };
  const index = data.analyticRecords.findIndex(r => r.id === analytic.id);
  if (index < 0) data.analyticRecords.push(analytic); else data.analyticRecords[index] = analytic;
  syncReviewedEvidence(record, data.analyticRecords);
}
export function linkBoxParent(data, boxId, sys, assets = {}, actor = '') {
  sys = text(sys); if (/^\d{1,9}$/.test(sys)) sys = sys.padStart(9, '0');
  if (!sys || !knownBibliographicSys(data).has(sys)) throw new Error('Ese SYS no está en HLP. Importá el registro de Aleph antes de vincularlo.');
  const next = structuredClone(data); next.boxes[boxId].alephSys = sys;
  for (const record of boxRecords(next, boxId)) {
    record.boxWork = { ...record.boxWork, boxId };
    syncInventoryAnalytic(next, record, assets, actor);
  }
  return next;
}
export function albumPhotos(records, boxId, box) {
  return records.map(r => {
    const m = r.boxWork?.measurement, group = r.boxWork?.group ?? m?.group ?? '';
    return { ...m, id: r.id, barcode: recordBarcode(r), boxNumber: boxNumber(boxId), boxTheme: box.title || 'Sin tema', group, hasGroups: !!group,
      width: m?.width ?? 0, height: m?.height ?? 0, rigid: m?.rigid ?? r.boxWork?.rigid ?? null };
  });
}
export function assignAlbumLocations(data, plan, startSheet = 1, allowOverwrite = false) {
  if (!Number.isInteger(startSheet) || startSheet < 1 || startSheet > 99999) throw new Error('Ingresá una primera hoja entre 1 y 99999.');
  const next = structuredClone(data), used = new Set();
  for (const sheet of plan.sheets) for (let i = 0; i < sheet.placements.length; i++) {
    const p = sheet.placements[i], record = next.catalogRecords.find(r => r.id === p.photo.id);
    if (!record || recordBarcode(record) !== p.photo.barcode || used.has(record.id)) throw new Error('Las fichas cambiaron. Volvé a preparar las hojas.');
    used.add(record.id); const w = record.boxWork || {}, n = String(sheet.number + startSheet - 1), position = String(i + 1);
    if (!allowOverwrite && w.sheet && (String(w.sheet) !== n || String(w.position) !== position)) throw new Error(`${recordBarcode(record)} ya tiene una hoja asignada. Elegí «Sin hoja asignada» o habilitá actualizar ubicaciones.`);
    record.boxWork = { ...w, sheet: n, position, albumGroup: sheet.group, albumAssignedAt: new Date().toISOString() };
  }
  return next;
}

