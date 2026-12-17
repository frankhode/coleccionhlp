import { barcodeKey, recordBarcode, belongsToBox } from './box-catalog-model.js';
import { knownBibliographicSys } from './inventory-model.js?v=20261217-caja82';
import { measurementDescription, reviewedTranscription } from './photograph-description.js?v=20261217-caja82';
export { measurementDescription, reviewedTranscription } from './photograph-description.js?v=20261217-caja82';

const copy = value => structuredClone(value);
const text = value => String(value ?? '').trim();
export function reviewedDateBounds(record) {
  const value = text(record.date), years = [...value.matchAll(/(?:17|18|19|20)\d{2}/g)].map(match => Number(match[0]));
  if (!years.length) return { from: '', to: '', kind: '' };
  const from = Math.min(...years), to = /^década de /i.test(value) ? from + 9 : Math.max(...years);
  return { from: String(from), to: to === from ? '' : String(to),
    kind: record.hlp82?.tipoFecha === 'Estimada' ? 'estimated' : 'documented' };
}
export function reviewedImages(record) {
  return [[record.frontName, 'front'], [record.backName, 'back'], [record.hlp82?.complemento, 'other-detail']]
    .filter(([name]) => name).map(([name, face]) => ({ name, face }));
}
export function validateReviewedDocument(document) {
  if (document?.collection !== 'HLP' || !Array.isArray(document.records) || !document.records.length) throw new Error('El archivo no contiene fichas revisadas de HLP.');
  const seen = new Set(), names = new Set();
  for (const record of document.records) {
    const code = barcodeKey(record.id);
    if (!/^FO\d{6}$/.test(code) || seen.has(code)) throw new Error(`Inventario ausente, inválido o duplicado: ${record.id}.`);
    if (!text(record.title) || !record.frontName) throw new Error(`${code}: falta título o frente.`);
    seen.add(code);
    for (const image of reviewedImages(record)) {
      if (image.name.includes('/') || image.name.includes('\\') || names.has(image.name)) throw new Error(`Referencia de imagen inválida o repetida: ${image.name}.`);
      names.add(image.name);
    }
  }
  return { records: document.records.length, images: names.size,
    withoutBack: document.records.filter(record => !record.backName).length,
    documented: document.records.filter(record => record.hlp82?.tipoFecha === 'Consignada').length,
    estimated: document.records.filter(record => record.hlp82?.tipoFecha === 'Estimada').length };
}

// A reviewed JSON supplies individual descriptions. The parent must already be
// present in HLP; neither the template's 001 nor its collective dates are reused.
export function importReviewedBox(data, assets, { boxId, parentSys, document, imageAssets,
  sourceId, actor = '', now = new Date().toISOString() }) {
  const summary = validateReviewedDocument(document);
  if (!data.boxes?.[boxId]) throw new Error('La caja no existe en HLP.');
  if (!parentSys || !knownBibliographicSys(data).has(parentSys)) throw new Error('Importá primero el registro bibliográfico real de Aleph en HLP.');
  if (!sourceId) throw new Error('Falta la identificación de la fuente revisada.');
  const next = copy(data), nextAssets = copy(assets);
  next.catalogRecords ||= []; next.analyticRecords ||= [];
  const byCode = new Map(), byName = new Map();
  for (const record of next.catalogRecords) {
    const code = barcodeKey(recordBarcode(record));
    if (!byCode.has(code)) byCode.set(code, []);
    byCode.get(code).push(record);
  }
  for (const image of imageAssets) {
    if (byName.has(image.originalName)) throw new Error(`Imagen duplicada: ${image.originalName}.`);
    byName.set(image.originalName, image);
  }
  let added = 0, updated = 0, unchanged = 0;
  for (const source of document.records) {
    const code = barcodeKey(source.id), matches = byCode.get(code) || [];
    const items = (next.bibliographicItems || []).filter(item => barcodeKey(item.barcode) === code);
    if (items.length && !items.some(item => item.sys === parentSys)) throw new Error(`${code}: su ítem de Aleph pertenece a otro registro.`);
    if (matches.length > 1 || matches.some(record => !belongsToBox(record, boxId, next))) throw new Error(`${code}: inventario ambiguo o perteneciente a otra caja.`);
    const existing = matches[0];
    const record = existing || { id: `catalog-reviewed-${boxId}-${code}`, barcode: code, identifier: code,
      targetId: boxId, profile: 'other', status: 'draft', materialType: 'Fotografía', createdAt: now, createdBy: actor };
    const sourceKey = `inventory:${record.id}`;
    const previous = next.analyticRecords.filter(analytic => analytic.sourceKey === sourceKey);
    if (previous.length > 1 || next.analyticRecords.some(analytic => analytic.parentSys === parentSys && analytic.status !== 'discarded'
      && barcodeKey(analytic.itemBarcode || analytic.barcode) === code && analytic.sourceKey !== sourceKey)) throw new Error(`${code}: ya tiene una analítica diferente; revisá su vínculo antes de importar.`);
    const analytic = previous[0];
    if (analytic && analytic.parentSys !== parentSys) throw new Error(`${code}: la analítica pertenece a otro registro.`);
    const links = reviewedImages(source).map(({ name, face }) => {
      const image = byName.get(name);
      if (!image || image.sys !== parentSys || image.face !== face || image.catalogRecordId !== record.id) throw new Error(`${code}: imagen ausente o mal vinculada: ${name}.`);
      if (nextAssets[image.id] && JSON.stringify(nextAssets[image.id]) !== JSON.stringify(image)) throw new Error(`La imagen ${name} ya existe con otros datos.`);
      nextAssets[image.id] = copy(image);
      return image.id;
    });
    const date = reviewedDateBounds(source);
    const fields = { title: source.title, titleManual: true, creator: source.photographer || '', authorPossible: source.hlp82?.autorPosible || '', date: source.date || '',
      frontText: source.frontText || '', mountText: source.mountText || '', backText: source.backText || '', marks: source.stamps || '',
      studioAddress: source.studioAddress || '', studioPlace: source.place || '', identifiedPeople: source.identifiedPeople || [],
      imageClass: source.imageClass || '', depictedTypes: source.depictedTypes || [], peopleCounts: source.peopleCounts || {},
      pose: source.pose || '', framing: source.framing || '', objects: source.objects || [],
      format: source.format || '', process: source.process || '', notes: source.notes || '' };
    if (record.reviewedImport) for (const key of Object.keys(fields)) {
      const base = record.reviewedImport.appliedFields[key];
      if (JSON.stringify(record[key]) !== JSON.stringify(base) && JSON.stringify(record[key]) !== JSON.stringify(fields[key])) {
        throw new Error(`${code}: ${key} fue editado después de importar. Se conserva para cotejo.`);
      }
    }
    const old = record.reviewedImport;
    const identical = old?.sourceId === sourceId && JSON.stringify(old.sourceRecord) === JSON.stringify(source)
      && record.alephSys === parentSys && analytic && links.every(id => analytic.digitalAssetIds.includes(id));
    if (identical) { unchanged++; continue; }
    const previousDescription = old?.previousDescription || Object.fromEntries([...Object.keys(fields), 'boxWork'].filter(key => Object.hasOwn(record, key)).map(key => [key, copy(record[key])]));
    Object.assign(record, copy(fields), { alephSys: parentSys, updatedAt: now });
    record.boxWork = { ...record.boxWork, boxId, transcription: reviewedTranscription(source),
      dateFrom: date.from, dateTo: date.to, dateKind: date.kind, dateSource: source.hlp82?.fuenteFecha || '' };
    record.reviewedImport = { sourceId, importedAt: now, sourceRecord: copy(source), appliedFields: copy(fields), previousDescription };
    if (!existing) next.catalogRecords.push(record);
    const description = { ...analytic, id: analytic?.id || `analytic-reviewed-${boxId}-${code}`, parentSys,
      source: 'inventory', sourceKey, sourceCatalogRecordId: record.id, itemBarcode: code, barcode: code,
      status: 'published', sequence: document.records.indexOf(source) + 1,
      title: analytic?.inventoryTitle && analytic.title !== analytic.inventoryTitle ? analytic.title : record.title, inventoryTitle: record.title,
      author: record.creator, authorPossible: source.hlp82?.autorPosible || '', date: record.date,
      dateKind: source.hlp82?.tipoFecha || '', dateSource: source.hlp82?.fuenteFecha || '',
      dateFrom: date.from, dateTo: date.to, physical: measurementDescription(record.boxWork.measurement),
      measurement: copy(record.boxWork.measurement), notes: record.boxWork.transcription,
      descriptionNotes: source.notes || '', complementText: source.hlp82?.textoComplemento || '',
      imageClass: record.imageClass, pose: record.pose, framing: record.framing, objects: copy(record.objects),
      subjects: copy(record.subjects || []), genres: copy(record.genres || []),
      digitalAssetIds: [...new Set([...(analytic?.digitalAssetIds || []), ...links])],
      createdAt: analytic?.createdAt || now, updatedAt: now, createdBy: analytic?.createdBy || actor,
      reviewedSourceId: sourceId };
    if (analytic) { next.analyticRecords[next.analyticRecords.indexOf(analytic)] = description; updated++; }
    else { next.analyticRecords.push(description); added++; }
  }
  next.boxes[boxId] = { ...next.boxes[boxId], alephSys: parentSys };
  next.recordViews = { ...next.recordViews, [parentSys]: 'collection' };
  return { data: next, assets: nextAssets, summary: { ...summary, added, updated, unchanged } };
}
