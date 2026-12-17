import { syncReviewedEvidence, reviewedTranscription } from './photograph-description.js?v=20261217-caja82';
import { barcodeKey, recordBarcode, dateInterval, linkedAssets } from './box-catalog-model.js';
import { quickMeasurement, inventoryTranscription } from './inventory-model.js?v=20261217-caja82';

// Item description fields across all catalog profiles, plus inventory and housing.
// Record IDs, audit timestamps and parent bibliographic records are not editable fields.
const fields = [];
function group(name, definitions) {
  for (const [key, label, type = 'text', extra = {}] of definitions) fields.push({ key, label, type, group: name, ...extra });
}
group('Identificación', [
  ['title', 'Título / descripción breve'], ['barcode', 'Barcode'], ['identifier', 'Identificador'],
  ['materialType', 'Tipo de material'], ['collectorCode', 'Código del coleccionista'],
  ['originalSignature', 'Signatura / numeración original'], ['pieceNumbers', 'Numeraciones de la pieza'],
  ['alephSys', 'SYS Aleph del ítem'],
  ['status', 'Estado de descripción', 'select', { options: [['draft', 'Borrador'], ['complete', 'Revisada']] }],
]);
group('Autoría y fecha', [
  ['creator', 'Fotógrafo / autor / estudio'], ['date', 'Fecha', 'text', { placeholder: '1905 · ca. 1905 · 1900–1910' }],
  ['boxWork.dateFrom', 'Año desde', 'year'], ['boxWork.dateTo', 'Año hasta', 'year'],
  ['boxWork.dateKind', 'Origen de la fecha normalizada', 'select', { options: [['', 'Sin consignar'], ['documented', 'Documentada'], ['estimated', 'Estimada / atribuida']] }],
  ['boxWork.dateSource', 'Fuente de la fecha / atribución'], ['publisher', 'Editor / editorial'],
]);
group('Lugares y personas', [
  ['studioPlace', 'Lugar del estudio'], ['studioAddress', 'Dirección del estudio'], ['boxWork.capturePlace', 'Lugar de la toma'],
  ['identifiedPeople', 'Personas identificadas', 'terms'], ['boxWork.identificationNotes', 'Fuente y dudas de las identificaciones', 'multiline'],
  ['depictedPeople', 'Personas representadas'], ['depictedTypes', 'Tipos de personas representadas', 'terms'],
  ['portraitTypes', 'Tipos de retrato', 'terms'], ['pose', 'Pose'], ['framing', 'Encuadre'], ['objects', 'Objetos', 'terms'],
]);
group('Textos y contenido', [
  ['boxWork.transcription', 'Texto · transcripción literal', 'multiline'], ['frontText', 'Texto del frente', 'multiline'],
  ['backText', 'Texto del reverso', 'multiline'], ['mountText', 'Texto del soporte', 'multiline'],
  ['marks', 'Sellos y marcas', 'multiline'], ['description', 'Descripción', 'multiline'],
  ['subjects', 'Materias', 'terms'], ['genres', 'Género / forma', 'terms'], ['forms', 'Formas', 'terms'], ['notes', 'Observaciones', 'multiline'],
]);
group('Características físicas', [
  ['format', 'Formato'], ['process', 'Técnica / proceso'], ['imageClass', 'Clase de imagen'],
  ['extent', 'Extensión'], ['dimensions', 'Dimensiones (descripción)'], ['imageDimensions', 'Dimensiones de la imagen'],
  ['supportDimensions', 'Dimensiones del soporte'], ['support', 'Soporte'], ['mounted', 'Montada'],
  ['condition', 'Estado de conservación', 'multiline'], ['binding', 'Encuadernación'], ['pages', 'Páginas'],
  ['imageCount', 'Cantidad de imágenes'], ['integrity', 'Integridad'], ['unitCount', 'Cantidad de unidades'],
  ['groupingCriteria', 'Criterio de agrupación', 'multiline'], ['boxWork.measurement', 'Medidas para la guarda · mm', 'measurement'],
  ['boxWork.rigid', 'Soporte rígido · excluir de ranuras', 'boolean'],
]);
group('Postales y correspondencia', [
  ['circulated', 'Circulada'], ['dividedBack', 'Reverso dividido'], ['series', 'Serie'], ['postmark', 'Matasellos'],
  ['sender', 'Remitente'], ['recipient', 'Destinatario'],
]);
group('Título y referencias de imagen', [
  ['titleNature', 'Naturaleza del título'], ['titleSource', 'Fuente del título'], ['titleStrategy', 'Criterio del título'],
  ['titleNucleus', 'Núcleo del título'], ['placeView', 'Expresión de vista / lugar'], ['titleManual', 'Título manual', 'boolean'],
  ['imageFront', 'Referencia de imagen del frente'], ['imageBack', 'Referencia de imagen del reverso'],
]);
group('Organización y guarda', [
  ['boxWork.group', 'Grupo'], ['boxWork.sheet', 'Hoja / sobre'], ['boxWork.position', 'Posición'],
  ['boxWork.digitized', 'Digitalización revisada', 'boolean'], ['boxWork.housed', 'Guarda completada', 'boolean'],
]);
function choices(key, options) { Object.assign(fields.find(f => f.key === key), { type: 'select', options }); }
choices('titleNature', [['', 'Sin consignar'], ['original', 'Título original'], ['asignado', 'Título asignado']]);
choices('titleStrategy', [['', 'Sin consignar'], ['retrato', 'Retrato'], ['lugar', 'Lugar / vista'], ['escena', 'Escena'], ['evento', 'Evento'], ['objeto', 'Objeto'], ['libre', 'Descripción libre']]);
choices('imageClass', [['', 'Sin consignar'], ...['Retrato individual', 'Retrato de pareja', 'Retrato colectivo', 'Retrato de grupo familiar', 'Escena', 'Reproducción fotográfica', 'Otro'].map(v => [v, v])]);
for (const key of ['circulated', 'dividedBack']) choices(key, [['', 'Sin determinar'], ['Sí', 'Sí'], ['No', 'No']]);
export const entryFields = Object.freeze(fields.map(Object.freeze));
export function entryField(key) {
  const field = entryFields.find(f => f.key === key);
  if (!field) throw new Error('Elegí un campo disponible.');
  return field;
}
const text = value => String(value ?? '').trim();
const at = (record, key) => key.split('.').reduce((value, part) => value?.[part], record);
function put(record, key, value) {
  const parts = key.split('.'), leaf = parts.pop();
  let parent = record;
  for (const part of parts) parent = parent[part] ||= {};
  parent[leaf] = value;
}
export function entryValue(record, key) {
  entryField(key);
  if (key === 'boxWork.transcription') return inventoryTranscription(record);
  if (key === 'boxWork.rigid') return record.boxWork?.measurement?.rigid ?? record.boxWork?.rigid ?? false;
  return at(record, key);
}
function validBarcode(value) {
  const code = text(value);
  if (!code || code.length > 120 || /[\x00-\x1f\x7f]/.test(code)) throw new Error('Ingresá un barcode válido.');
  return code;
}
export function findEntry(data, barcode) {
  const code = validBarcode(barcode), key = barcodeKey(code);
  const records = (data.catalogRecords || []).filter(r => [r.barcode, r.identifier].some(v => v && barcodeKey(v) === key));
  if (records.length > 1) throw new Error('El barcode aparece en varias fichas. Corregí el duplicado antes de cargar datos.');
  if (records.length) return { record: records[0], isNew: false };
  const items = (data.bibliographicItems || []).filter(r => barcodeKey(r.barcode) === key);
  if (!items.length) throw new Error('Barcode no encontrado en HLP. Cargalo primero en el inventario.');
  if (new Set(items.map(r => `${r.sys}:${r.targetId || ''}`)).size > 1) throw new Error('El barcode aparece en varios ítems de Aleph. Revisá las asignaciones.');
  const item = items[0];
  // An item overlay leaves the shared Aleph description intact.
  return { isNew: true, record: { id: '', barcode: item.barcode, identifier: item.barcode, targetId: item.targetId || '',
    profile: 'other', status: 'draft', materialType: 'Fotografía', title: `Fotografía ${item.barcode}`, titleManual: true,
    alephSys: item.sys || '', identifiedPeople: [], subjects: [], genres: [] } };
}
function normalize(field, value) {
  if (field.type === 'boolean') {
    if (typeof value !== 'boolean') throw new Error('Indicá si corresponde la marca.');
    return value;
  }
  if (field.type === 'terms') {
    if (!Array.isArray(value) || value.some(v => typeof v !== 'string')) throw new Error('Ingresá un término por línea.');
    return [...new Set(value.map(text).filter(Boolean))];
  }
  if (field.type === 'measurement') return value;
  if (typeof value !== 'string') throw new Error('Ingresá un valor válido.');
  const result = field.type === 'multiline' ? value : value.trim();
  if (field.type === 'select' && !field.options.some(([v]) => v === result)) throw new Error('Elegí una opción válida.');
  if (field.type === 'year' && result && !/^[12]\d{3}$/.test(result)) throw new Error('El año debe tener cuatro cifras (1000–2999).');
  return result;
}
function checkYears(record) {
  const w = record.boxWork || {};
  if (w.dateTo && !w.dateFrom) throw new Error('Cargá primero el año inicial.');
  if (w.dateFrom && w.dateTo && Number(w.dateFrom) > Number(w.dateTo)) throw new Error('El año inicial no puede ser posterior al final.');
}
function syncAnalytic(data, record, field, assets, actor) {
  const mapped = { creator: 'author', date: 'date', title: 'title', subjects: 'subjects', genres: 'genres',
    'boxWork.transcription': 'notes', frontText: 'notes', backText: 'notes', mountText: 'notes', marks: 'notes' };
  const key = mapped[field];
  if (!key && field !== 'barcode') return;
  const matches = (data.analyticRecords || []).filter(a => a.source === 'inventory' &&
    (a.sourceCatalogRecordId === record.id || a.sourceKey === `inventory:${record.id}`));
  if (!matches.length && key) {
    const sys = record.alephSys || data.boxes[record.boxWork?.boxId || record.targetId]?.alephSys;
    const known = (data.bibliographicItems || []).some(i => i.sys === sys) || (data.fasEntries || []).some(e => e.records?.some(r => r.sys === sys));
    if (!sys || !known) return;
    data.analyticRecords ||= [];
    const now = new Date().toISOString();
    data.analyticRecords.push({ id: `analytic-${crypto.randomUUID()}`, parentSys: sys, source: 'inventory', sourceKey: `inventory:${record.id}`,
      sourceCatalogRecordId: record.id, itemBarcode: recordBarcode(record), barcode: recordBarcode(record), status: 'published',
      title: record.title || `Fotografía ${recordBarcode(record)}`, inventoryTitle: record.title || `Fotografía ${recordBarcode(record)}`,
      author: record.creator || '', date: record.date || '', notes: inventoryTranscription(record), subjects: record.subjects || [], genres: record.genres || [],
      digitalAssetIds: linkedAssets(record, assets).filter(a => a.sys === sys).map(a => a.id), createdAt: now, updatedAt: now, createdBy: actor });
    return;
  }
  for (const analytic of matches) {
    if (key) analytic[key] = key === 'notes' ? inventoryTranscription(record) : structuredClone(record[field] ?? '');
    if (field === 'title') analytic.inventoryTitle = record.title;
    if (field === 'barcode') { analytic.barcode = recordBarcode(record); analytic.itemBarcode = recordBarcode(record); }
    analytic.updatedAt = new Date().toISOString();
  }
}
export function saveEntryField(data, { barcode, field: key, value, expectedId }, actor = '', assets = {}) {
  const field = entryField(key), found = findEntry(data, barcode), previous = found.record;
  if (expectedId !== undefined && (previous.id || null) !== expectedId) throw new Error('La ficha cambió. Volvé a leer el barcode.');
  const next = structuredClone(data), record = structuredClone(previous), now = new Date().toISOString();
  const normalized = normalize(field, value);
  if (key === 'barcode' || key === 'identifier') {
    validBarcode(normalized);
    const used = (next.catalogRecords || []).some(r => r.id !== record.id && [r.barcode, r.identifier].some(v => v && barcodeKey(v) === barcodeKey(normalized))) ||
      (next.bibliographicItems || []).some(r => barcodeKey(r.barcode) === barcodeKey(normalized) && barcodeKey(r.barcode) !== barcodeKey(recordBarcode(record)));
    if (used) throw new Error('Ese código ya pertenece a otro ítem.');
  }
  if (field.type === 'measurement') {
    if (!normalized || typeof normalized !== 'object') throw new Error('Completá las medidas.');
    const measure = quickMeasurement({ ...normalized, rigid: !!entryValue(record, 'boxWork.rigid') });
    if (!measure) throw new Error('Completá las medidas.');
    put(record, key, { ...record.boxWork?.measurement, ...measure, rigid: record.boxWork?.measurement?.rigid ?? record.boxWork?.rigid ?? null,
      barcode: recordBarcode(record), group: record.boxWork?.group ?? record.boxWork?.measurement?.group ?? '' });
    record.boxWork.measurementSource = 'manual';
  } else put(record, key, normalized);
  if (key === 'title') record.titleManual = true;
  if (key === 'barcode') {
    if (!previous.identifier || barcodeKey(previous.identifier) === barcodeKey(recordBarcode(previous))) record.identifier = normalized;
    if (record.boxWork?.measurement) record.boxWork.measurement.barcode = normalized;
  }
  if (key === 'boxWork.rigid' && record.boxWork?.measurement) record.boxWork.measurement.rigid = normalized;
  if (key === 'boxWork.group' && record.boxWork?.measurement) {
    record.boxWork.measurement.group = normalized; record.boxWork.measurement.hasGroups = !!normalized;
  }
  if (key === 'date') {
    const interval = dateInterval({ date: normalized });
    put(record, 'boxWork.dateFrom', interval ? String(interval.from) : '');
    put(record, 'boxWork.dateTo', interval && interval.to !== interval.from ? String(interval.to) : '');
    put(record, 'boxWork.dateKind', interval?.estimated ? 'estimated' : 'documented');
  }
  if (key === 'boxWork.dateFrom' || key === 'boxWork.dateTo') checkYears(record);
  if (key === 'status' && normalized === 'complete' && !text(record.title)) throw new Error('Completá el título antes de marcar la descripción revisada.');
  record.id ||= `catalog-${crypto.randomUUID()}`;
  record.createdAt ||= now; record.createdBy ||= actor; record.updatedAt = now;
  next.catalogRecords ||= [];
  const index = next.catalogRecords.findIndex(r => r.id === record.id);
  if (index < 0) next.catalogRecords.push(record); else next.catalogRecords[index] = record;
  if (record.reviewedImport && ['frontText', 'backText', 'mountText', 'marks'].includes(key)) record.boxWork.transcription = reviewedTranscription(record);
  syncAnalytic(next, record, key, assets, actor);
  syncReviewedEvidence(record, next.analyticRecords);
  return { data: next, record };
}
