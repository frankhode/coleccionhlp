import test from 'node:test';
import assert from 'node:assert/strict';
import { importReviewedBox, reviewedDateBounds, validateReviewedDocument } from '../assets/reviewed-import.js';
import { filterCollectionEntries } from '../assets/record-view.js';
import { galleryEntries, imageDocumentation } from '../assets/gallery.js';

function fixture() {
  const data = { containers: [], boxes: { 'box-82': { title: 'Mujeres' } },
    bibliographicItems: [{ id: 'item', sys: '001234567', barcode: 'FO103314', targetId: 'box-82', record: { sys: '001234567', title: 'Caja 82', date: '1906–1965' } }],
    catalogRecords: [{ id: 'catalog-photo', barcode: 'FO103314', targetId: 'box-82', title: 'Fotografía FO103314', creator: 'Nombre provisorio', status: 'draft',
      boxWork: { sheet: '225', housed: true, measurement: { height: 183, width: 98, rigid: true, shape: { kind: 'rectangle' } } } }],
    analyticRecords: [{ id: 'other', source: 'manual', parentSys: 'other', title: 'Conservar' }] };
  const record = { id: 'FO103314', title: 'Retrato de mujer de pie', photographer: '', date: 'Década de 1890',
    frontName: 'FO103314_frente.webp', backName: 'FO103314_reverso.webp', backText: 'Primer párrafo\n\nSegundo párrafo',
    imageClass: 'Retrato individual', objects: ['Flores'], hlp82: { autorPosible: 'C. Cappelli [?]', tipoFecha: 'Estimada', fuenteFecha: 'Estimación visual; hipótesis de trabajo.' } };
  const images = [['front', record.frontName], ['back', record.backName]].map(([face, name]) => ({ id: face, sys: '001234567', face,
    originalName: name, catalogRecordId: 'catalog-photo', pairId: 'piece', sortOrder: face === 'front' ? 1 : 2, path: `images/001234567/${name}` }));
  return { data, assets: {}, input: { boxId: 'box-82', parentSys: '001234567', document: { collection: 'HLP', records: [record] },
    imageAssets: images, sourceId: 'source-hash', actor: 'Fran', now: '2026-12-17' } };
}

test('a reviewed import joins by inventory, retains housing and exact measurements, and preserves uncertainty and paragraphs', () => {
  const { data, assets, input } = fixture(), original = structuredClone(data);
  const result = importReviewedBox(data, assets, input);
  assert.deepEqual(data, original); assert.deepEqual(assets, {});
  assert.deepEqual(result.data.bibliographicItems, original.bibliographicItems);
  const record = result.data.catalogRecords[0], analytic = result.data.analyticRecords[1];
  assert.deepEqual(record.boxWork.measurement, original.catalogRecords[0].boxWork.measurement);
  assert.equal(record.boxWork.sheet, '225'); assert.equal(record.boxWork.housed, true);
  assert.equal(record.creator, ''); assert.equal(analytic.author, '');
  assert.equal(analytic.authorPossible, 'C. Cappelli [?]'); assert.equal(analytic.dateKind, 'Estimada');
  assert.equal(analytic.physical, '183 × 98 mm'); assert.equal(analytic.notes, 'Reverso:\nPrimer párrafo\n\nSegundo párrafo');
  assert.equal(analytic.dateFrom, '1890'); assert.equal(analytic.dateTo, '1899');
  assert.deepEqual(result.data.analyticRecords[0], original.analyticRecords[0]);
  assert.equal(result.data.recordViews['001234567'], 'collection');
  assert.equal(record.reviewedImport.previousDescription.creator, 'Nombre provisorio');
});

test('repeating an import preserves identities and manual edits are never silently overwritten', () => {
  const { data, assets, input } = fixture(); const first = importReviewedBox(data, assets, input);
  const again = importReviewedBox(first.data, first.assets, input);
  assert.deepEqual(again.data, first.data); assert.equal(again.summary.unchanged, 1);
  first.data.catalogRecords[0].title = 'Corrección posterior';
  assert.throws(() => importReviewedBox(first.data, first.assets, input), /editado después/);
  assert.equal(first.data.catalogRecords[0].title, 'Corrección posterior');
});

test('an absent parent, ambiguous inventory or missing image aborts before altering any source', () => {
  const { data, assets, input } = fixture();
  assert.throws(() => importReviewedBox(data, assets, { ...input, parentSys: 'absent' }), /registro bibliográfico real/);
  assert.throws(() => importReviewedBox(data, assets, { ...input, imageAssets: input.imageAssets.slice(0, 1) }), /imagen ausente/);
  const duplicate = structuredClone(input.document); duplicate.records.push(structuredClone(duplicate.records[0]));
  assert.throws(() => validateReviewedDocument(duplicate), /duplicado/);
  data.catalogRecords.push({ ...data.catalogRecords[0], id: 'duplicate' });
  assert.throws(() => importReviewedBox(data, assets, input), /ambiguo/);
});

test('the collection finds individual inventories, objects and years inside estimated decades, without borrowing parent dates', () => {
  const { data, assets, input } = fixture(); const result = importReviewedBox(data, assets, input);
  const entries = galleryEntries([{ record: data.bibliographicItems[0].record }], Object.values(result.assets), result.data.analyticRecords);
  assert.equal(entries.length, 1);
  assert.equal(filterCollectionEntries(entries, { query: 'FO103314' }).length, 1);
  assert.equal(filterCollectionEntries(entries, { query: 'Flores' }).length, 1);
  assert.equal(filterCollectionEntries(entries, { from: '1895', to: '1896' }).length, 1);
  assert.equal(filterCollectionEntries(entries, { from: '1930', to: '1930' }).length, 0);
  assert(imageDocumentation(entries[0]).some(([key, value]) => key === 'Fundamento de la fecha' && value.includes('hipótesis')));
  assert.deepEqual(reviewedDateBounds({ date: '1965-03', hlp82: { tipoFecha: 'Consignada' } }), { from: '1965', to: '', kind: 'documented' });
});

test('later measurement and inscription edits keep the imported analytical description in sync', async () => {
  const { saveEntryField } = await import('../assets/field-entry-model.js');
  const { data, assets, input } = fixture(); const imported = importReviewedBox(data, assets, input);
  const measured = saveEntryField(imported.data, { barcode: 'FO103314', field: 'boxWork.measurement', value: { height: '184', width: '99', shapeKind: 'rectangle' } }, 'Fran', imported.assets);
  assert.equal(measured.data.analyticRecords[1].physical, '184 × 99 mm');
  assert.equal(measured.data.analyticRecords[1].authorPossible, 'C. Cappelli [?]');
  const transcribed = saveEntryField(measured.data, { barcode: 'FO103314', field: 'backText', value: 'Texto corregido\n\nSegundo párrafo' }, 'Fran', imported.assets);
  assert.equal(transcribed.data.analyticRecords[1].notes, 'Reverso:\nTexto corregido\n\nSegundo párrafo');
});
