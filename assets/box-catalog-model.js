// Box work uses the existing catalogRecords; barcodes remain strings throughout.
export const barcodeKey = value => String(value ?? '').trim().toUpperCase();
export const shapeNames = { rectangle: 'Rectángulo', oval: 'Óvalo', circle: 'Círculo', quadrilateral: 'Cuatro lados desparejos' };
const text = value => String(value ?? '').trim();
const numberKey = value => text(value).replace(/^0+(?=\d)/, '').toLowerCase();
export const boxNumber = id => text(id).replace(/^box-/, '');
export const recordBarcode = record => text(record.barcode || record.identifier);
export function belongsToBox(record, id, data) {
  let target = record.targetId;
  const seen = new Set();
  while (target && !seen.has(target)) {
    if (target === id || target.startsWith(`${id}-`)) return true;
    seen.add(target);
    target = data.containers.find(c => c.id === target)?.parentId;
  }
  return !record.targetId && record.boxWork?.boxId === id;
}
export const boxRecords = (data, id) => (data.catalogRecords || []).filter(r => belongsToBox(r, id, data));

export function parseDelimited(source) {
  const input = source.replace(/^\uFEFF/, '');
  const delimiter = input.split(/\r?\n/, 1)[0].includes(';') ? ';' : ',';
  const rows = []; let row = [], value = '', quoted = false;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (ch === '"') {
      if (quoted && input[i + 1] === '"') { value += '"'; i++; }
      else if (quoted || !value) quoted = !quoted;
      else throw new Error('CSV inválido: comillas fuera de una celda.');
    } else if (!quoted && ch === delimiter) { row.push(value); value = ''; }
    else if (!quoted && (ch === '\n' || ch === '\r')) {
      if (ch === '\r' && input[i + 1] === '\n') i++;
      row.push(value); if (row.some(v => v !== '')) rows.push(row); row = []; value = '';
    } else value += ch;
  }
  if (quoted) throw new Error('CSV inválido: hay comillas sin cerrar.');
  row.push(value); if (row.some(v => v !== '')) rows.push(row);
  if (rows.length < 2) throw new Error('La planilla no contiene fotografías.');
  const headers = rows.shift().map(text);
  if (new Set(headers).size !== headers.length) throw new Error('El CSV tiene columnas duplicadas.');
  return rows.map((cells, i) => {
    if (cells.length !== headers.length) throw new Error(`Fila ${i + 2}: cantidad de columnas incorrecta.`);
    return Object.fromEntries(headers.map((header, j) => [header, cells[j]]));
  });
}
const readBoolean = value => value == null || value === '' || value === 'sin consignar' ? null
  : value === true || ['sí', 'si', 'true'].includes(text(value).toLowerCase()) ? true
  : value === false || ['no', 'false'].includes(text(value).toLowerCase()) ? false
  : (() => { throw new Error('Valor de soporte o grupos inválido.'); })();
function millimeters(value) {
  const n = typeof value === 'number' ? value : Number(text(value).replace(',', '.'));
  if (!Number.isFinite(n) || n <= 0 || n > 3000) throw new Error('Las medidas deben ser mayores que 0 y de hasta 3000 mm.');
  return n;
}
export function readMeasurements(source) {
  const input = source.replace(/^\uFEFF/, '').trim();
  let rows;
  if (/^[\[{]/.test(input)) {
    const payload = JSON.parse(input);
    if (!Array.isArray(payload) && payload.unit !== 'mm') throw new Error('El JSON debe indicar unit: "mm". Exportá «Respaldo completo» desde Medidas.');
    rows = Array.isArray(payload) ? payload : payload.photos;
  } else rows = parseDelimited(input).map(r => ({
    barcode: r.codigo, boxNumber: r.caja_numero, boxTheme: r.caja_tema, group: r.grupo,
    hasGroups: r.tiene_grupos, height: r.alto_mm, width: r.ancho_mm, rigid: r.soporte_rigido,
    shape: r.medidas_forma_json ? JSON.parse(r.medidas_forma_json) : { kind: r.forma || 'rectangle' },
  }));
  if (!Array.isArray(rows) || !rows.length) throw new Error('El archivo no contiene medidas de fotografías.');
  if (rows.length > 10000) throw new Error('Importá hasta 10.000 fotografías por archivo.');
  const seen = new Set();
  return rows.map((r, i) => {
    try {
      const barcode = text(r.barcode);
      if (!barcode || barcode.length > 120 || /[\x00-\x1f\x7f]/.test(barcode)) throw new Error('Falta un barcode válido.');
      if (seen.has(barcodeKey(barcode))) throw new Error(`Barcode repetido: ${barcode}.`);
      seen.add(barcodeKey(barcode));
      const height = millimeters(r.height), width = millimeters(r.width);
      const shape = r.shape || { kind: 'rectangle' };
      if (!Object.hasOwn(shapeNames, shape.kind)) throw new Error('Forma desconocida.');
      if (shape.kind === 'circle' && Math.abs(height - width) > .01) throw new Error('El círculo tiene diámetros diferentes.');
      if (shape.kind === 'quadrilateral') for (const field of ['top', 'bottom', 'left', 'right', 'diagonal']) millimeters(shape[field]);
      return { barcode, boxNumber: text(r.boxNumber), boxTheme: text(r.boxTheme), group: text(r.group),
        hasGroups: readBoolean(r.hasGroups), height, width, rigid: readBoolean(r.rigid), shape: structuredClone(shape) };
    } catch (error) { throw new Error(`Fotografía ${i + 1}: ${error.message}`); }
  });
}
function indexRecords(data) {
  const index = new Map();
  for (const r of data.catalogRecords || []) {
    for (const key of new Set([r.barcode, r.identifier].map(barcodeKey).filter(Boolean))) {
      if (!index.has(key)) index.set(key, []);
      index.get(key).push(r);
    }
  }
  return index;
}
export function planMeasurementImport(data, id, rows) {
  if (!data.boxes[id]) throw new Error('Elegí una caja existente en HLP.');
  const index = indexRecords(data), changes = [], conflicts = []; let skipped = 0, unchanged = 0;
  for (const row of rows) {
    if (row.boxNumber && numberKey(row.boxNumber) !== numberKey(boxNumber(id))) { skipped++; continue; }
    const matches = index.get(barcodeKey(row.barcode)) || [];
    if (matches.length > 1) { conflicts.push(`${row.barcode}: aparece en varias fichas de HLP.`); continue; }
    const existing = matches[0];
    if (existing && !belongsToBox(existing, id, data)) { conflicts.push(`${row.barcode}: ya pertenece a otro contenedor. No se moverá.`); continue; }
    if (existing && JSON.stringify(existing.boxWork?.measurement) === JSON.stringify(row)) { unchanged++; continue; }
    changes.push({ row, existingId: existing?.id || null });
  }
  return { changes, conflicts, skipped, unchanged, added: changes.filter(c => !c.existingId).length, updated: changes.filter(c => c.existingId).length };
}
export function applyMeasurementImport(data, id, rows, actor = '') {
  const plan = planMeasurementImport(data, id, rows);
  if (plan.conflicts.length) throw new Error(plan.conflicts.join('\n'));
  const next = structuredClone(data); next.catalogRecords ||= [];
  const now = new Date().toISOString();
  for (const { row, existingId } of plan.changes) {
    let record = next.catalogRecords.find(r => r.id === existingId);
    if (!record) {
      const item = (next.bibliographicItems || []).find(r => barcodeKey(r.barcode) === barcodeKey(row.barcode));
      record = { id: `catalog-${crypto.randomUUID()}`, targetId: id, profile: 'other', status: 'draft', title: '',
        titleManual: true, barcode: row.barcode, identifier: row.barcode, materialType: 'Fotografía',
        identifiedPeople: [], subjects: [], genres: [], objects: [], alephSys: item?.sys || '', createdAt: now, createdBy: actor };
      next.catalogRecords.push(record);
    }
    record.barcode ||= row.barcode;
    record.boxWork = { ...record.boxWork, boxId: id, measurement: row, measurementImportedAt: now };
    record.updatedAt = now;
  }
  return { data: next, plan };
}
export function validateRecord(record, data) {
  const barcode = recordBarcode(record);
  if (!barcode || barcode.length > 120 || /[\x00-\x1f\x7f]/.test(barcode)) throw new Error('Ingresá un barcode válido.');
  if ((data.catalogRecords || []).some(r => r.id !== record.id && [r.barcode, r.identifier].some(v => barcodeKey(v) === barcodeKey(barcode)))) throw new Error('Ese barcode ya tiene una ficha. Buscalo antes de crear otra.');
  const work = record.boxWork || {};
  if (!data.boxes[work.boxId]) throw new Error('Elegí una caja existente.');
  if (record.status === 'complete' && !text(record.title)) throw new Error('Completá el título antes de marcar la descripción revisada.');
  const years = [work.dateFrom, work.dateTo].filter(v => v !== '' && v != null);
  if (years.some(v => !/^\d{4}$/.test(String(v)) || Number(v) < 1000 || Number(v) > 2999)) throw new Error('Los años deben tener cuatro cifras (1000–2999).');
  if (work.dateTo && !work.dateFrom) throw new Error('Completá el año inicial del intervalo.');
  if (work.dateFrom && work.dateTo && Number(work.dateFrom) > Number(work.dateTo)) throw new Error('El año inicial no puede ser posterior al final.');
  return record;
}
export function upsertBoxRecord(data, record, actor = '') {
  validateRecord(record, data);
  const next = structuredClone(data), now = new Date().toISOString();
  const saved = { ...structuredClone(record), barcode: recordBarcode(record), updatedAt: now, createdAt: record.createdAt || now, createdBy: record.createdBy || actor };
  next.catalogRecords ||= [];
  const index = next.catalogRecords.findIndex(r => r.id === saved.id);
  if (index < 0) next.catalogRecords.push(saved); else next.catalogRecords[index] = saved;
  return next;
}
export function linkedAssets(record, assets) {
  const barcode = barcodeKey(recordBarcode(record));
  return Object.values(assets).filter(a => {
    if (a.catalogRecordId) return a.catalogRecordId === record.id;
    const stem = text(a.originalName).replace(/\.(jpe?g|png|webp|tiff?)$/i, '');
    return barcode && (barcodeKey(stem) === barcode || barcodeKey(stem).startsWith(`${barcode}_`) || barcodeKey(stem).startsWith(`${barcode}-`) || barcodeKey(stem).startsWith(`${barcode} `));
  }).sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
}
export function dateInterval(record) {
  const w = record.boxWork || {};
  if (w.dateFrom) return { from: Number(w.dateFrom), to: Number(w.dateTo || w.dateFrom), estimated: w.dateKind === 'estimated' };
  const date = text(record.date);
  // Only unambiguous years and intervals are inferred; inscriptions remain untouched.
  const match = date.match(/^\[?\s*(?:(ca\.?|circa|entre)\s*)?(\d{4})(?:\s*[-–/]\s*(\d{4}))?\s*\]?\.?$/i);
  if (!match) return null;
  const from = Number(match[2]), to = Number(match[3] || match[2]);
  return from >= 1000 && to <= 2999 && from <= to ? { from, to, estimated: !!match[1] || /[\[\]]/.test(date) } : null;
}
function imageIndex(records, assets) {
  const byId = new Map(records.map(record => [record.id, []]));
  const byBarcode = new Map(records.filter(recordBarcode).map(record => [barcodeKey(recordBarcode(record)), record.id]));
  for (const asset of Object.values(assets)) {
    if (asset.catalogRecordId) { byId.get(asset.catalogRecordId)?.push(asset); continue; }
    const stem = barcodeKey(text(asset.originalName).replace(/\.(jpe?g|png|webp|tiff?)$/i, ''));
    let target = byBarcode.get(stem);
    if (!target) {
      const boundaries = [...stem.matchAll(/[_ -]/g)].map(match => match.index).reverse();
      for (const end of boundaries) { target = byBarcode.get(stem.slice(0, end)); if (target) break; }
    }
    if (target) byId.get(target)?.push(asset);
  }
  return byId;
}
export function summarizeBox(records, assets = {}) {
  const images = imageIndex(records, assets);
  const countTerms = get => {
    const map = new Map();
    for (const r of records) for (const value of new Set((Array.isArray(get(r)) ? get(r) : [get(r)]).map(text).filter(Boolean))) map.set(value, (map.get(value) || 0) + 1);
    return [...map].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es'));
  };
  const dated = records.map(r => dateInterval(r)), documented = dated.filter(d => d && !d.estimated), estimated = dated.filter(d => d?.estimated);
  const span = dates => dates.length ? `${Math.min(...dates.map(d => d.from))}–${Math.max(...dates.map(d => d.to))}` : 'Sin determinar';
  const assetIds = new Set([...images.values()].flatMap(items => items.map(a => a.id)));
  return { total: records.length, images: assetIds.size, withImages: records.filter(r => images.get(r.id)?.length).length,
    measured: records.filter(r => r.boxWork?.measurement).length, described: records.filter(r => r.status === 'complete').length,
    digitized: records.filter(r => r.boxWork?.digitized).length, housed: records.filter(r => r.boxWork?.housed).length,
    documentedSpan: span(documented), estimatedSpan: span(estimated), documentedCount: documented.length, estimatedCount: estimated.length,
    withoutNormalizedDate: dated.filter(d => !d).length, creators: countTerms(r => r.creator), places: countTerms(r => r.studioPlace),
    capturePlaces: countTerms(r => r.boxWork?.capturePlace), people: countTerms(r => r.identifiedPeople), formats: countTerms(r => r.format),
    processes: countTerms(r => r.process), conditions: countTerms(r => r.condition),
    dimensions: countTerms(r => r.boxWork?.measurement ? `${r.boxWork.measurement.height} × ${r.boxWork.measurement.width} mm · ${shapeNames[r.boxWork.measurement.shape.kind]}` : r.dimensions),
    groups: countTerms(r => r.boxWork?.group ?? r.boxWork?.measurement?.group) };
}
export function summaryText(label, records, assets) {
  const s = summarizeBox(records, assets), terms = values => values.length ? values.map(([v, n]) => `${v} (${n})`).join('; ') : 'Sin consignar';
  return `${label}\n\n${s.total} ${s.total === 1 ? 'fotografía física' : 'fotografías físicas'} · ${s.images} ${s.images === 1 ? 'imagen digital vinculada' : 'imágenes digitales vinculadas'}.\nFechas documentadas: ${s.documentedSpan} (${s.documentedCount} fotografías).\nFechas estimadas: ${s.estimatedSpan} (${s.estimatedCount} fotografías).\nSin fecha normalizada: ${s.withoutNormalizedDate}.\n\nFotógrafos / estudios: ${terms(s.creators)}.\nLugares del estudio: ${terms(s.places)}.\nLugares de la toma: ${terms(s.capturePlaces)}.\nPersonas identificadas: ${terms(s.people)}.\nFormatos: ${terms(s.formats)}.\nTécnicas / procesos: ${terms(s.processes)}.\nDimensiones (alto × ancho): ${terms(s.dimensions)}.\nConservación: ${terms(s.conditions)}.\n\nAvance: ${s.measured} medidas relevadas; ${s.described} descripciones revisadas; ${s.digitized} digitalizaciones revisadas; ${s.housed} piezas guardadas.\n\nBorrador de alcance y contenido:\nConjunto de ${s.total} ${s.total === 1 ? 'fotografía' : 'fotografías'}. [Completar descripción del contenido, responsables, fechas y características a partir del relevamiento.]\n\nPreparación para Aleph: revisar el registro bibliográfico de la caja y sus ítems. Autor, fecha y transcripción se conservan por barcode en HLP.\n`;
}
const csvCell = value => { let s = String(value ?? ''); if (/^[\s]*[=+@-]/.test(s)) s = "'" + s; return '"' + s.replaceAll('"', '""') + '"'; };
export function recordsCsv(records) {
  const rows = [['barcode', 'titulo', 'fotografo_estudio', 'fecha_literal', 'desde', 'hasta', 'tipo_fecha', 'lugar_estudio', 'direccion_estudio', 'lugar_toma', 'personas', 'texto_transcrito', 'texto_frente', 'texto_reverso', 'sellos_marcas', 'formato', 'tecnica', 'alto_mm', 'ancho_mm', 'forma_json', 'soporte_rigido', 'conservacion', 'caja', 'grupo', 'hoja', 'posicion', 'descripcion_revisada', 'digitalizacion_revisada', 'guardada', 'sys_aleph', 'notas'], ...records.map(r => {
    const w = r.boxWork || {}, m = w.measurement || {};
    return [recordBarcode(r), r.title, r.creator, r.date, w.dateFrom, w.dateTo, w.dateKind, r.studioPlace, r.studioAddress, w.capturePlace, (r.identifiedPeople || []).join(' | '), w.transcription, r.frontText, r.backText, r.marks, r.format, r.process, m.height, m.width, m.shape ? JSON.stringify(m.shape) : '', m.rigid == null ? '' : m.rigid ? 'sí' : 'no', r.condition, boxNumber(w.boxId || r.targetId), w.group ?? m.group, w.sheet, w.position, r.status === 'complete' ? 'sí' : 'no', w.digitized ? 'sí' : 'no', w.housed ? 'sí' : 'no', r.alephSys, r.notes];
  })];
  return '\uFEFF' + rows.map(row => row.map(csvCell).join(';')).join('\r\n');
}
