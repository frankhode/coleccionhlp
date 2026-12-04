import test from 'node:test';
import assert from 'node:assert/strict';
import { entryFields, findEntry, saveEntryField, entryValue } from '../assets/field-entry-model.js';
import { createWorkspace, Workspace } from '../assets/store.js';

function initial() {
  return { containers: [], boxes: { 'box-82': { title: 'Mujeres' }, 'box-83': { title: 'Otra caja' } },
    bibliographicItems: [{ sys: '001234567', barcode: '000001', targetId: 'box-82', record: { author: 'Autor compartido', date: '1900' } },
      { sys: '001234567', barcode: '000003', targetId: 'box-82', record: { author: 'Autor compartido', date: '1900' } }],
    catalogRecords: [
      { id: 'one', barcode: '000001', identifier: '000001', targetId: 'box-82', creator: 'Autor A', date: '1900', format: 'CDV',
        title: 'Retrato', custom: { keep: true }, boxWork: { dateFrom: '1900', dateKind: 'documented', sheet: '4', housed: true,
          measurement: { height: 100, width: 60, rigid: true, shape: { kind: 'rectangle' } } } },
      { id: 'two', barcode: 'FO000002', targetId: 'box-83', title: 'Otro retrato', creator: 'Autor B', format: 'Cabinet' },
    ], analyticRecords: [
      { id: 'a-one', source: 'inventory', sourceKey: 'inventory:one', sourceCatalogRecordId: 'one', itemBarcode: '000001', author: 'Autor A', date: '1900', notes: 'Notas propias', digitalAssetIds: [] },
      { id: 'a-two', source: 'inventory', sourceCatalogRecordId: 'two', author: 'Autor B', digitalAssetIds: [] },
      { id: 'manual', source: 'manual', parentSys: '001234567', itemBarcode: '000001', author: 'Autor manual', digitalAssetIds: [] },
    ] };
}
const save = (data, field, value, barcode = '000001') => saveEntryField(data, { barcode, field, value }, 'Fran');

test('author entry changes one barcode and its linked analytic while preserving every other field and record', () => {
  const data = initial(), original = structuredClone(data), result = save(data, 'creator', 'Autor corregido');
  assert.deepEqual(data, original);
  const expected = { ...original.catalogRecords[0], creator: 'Autor corregido', updatedAt: result.record.updatedAt, createdAt: result.record.createdAt, createdBy: 'Fran' };
  assert.deepEqual(result.record, expected);
  assert.deepEqual(result.data.catalogRecords[1], original.catalogRecords[1]);
  assert.deepEqual(result.data.bibliographicItems, original.bibliographicItems);
  assert.equal(result.data.analyticRecords[0].author, 'Autor corregido');
  assert.equal(result.data.analyticRecords[0].notes, 'Notas propias');
  assert.deepEqual(result.data.analyticRecords.slice(1), original.analyticRecords.slice(1));
});
test('barcode lookup is global, case-insensitive and preserves leading zeroes; unknown or ambiguous codes do not write', () => {
  const data = initial();
  assert.equal(findEntry(data, ' fo000002 ').record.id, 'two');
  assert.equal(findEntry(data, '000001').record.id, 'one');
  assert.throws(() => findEntry(data, '1'), /no encontrado/);
  assert.throws(() => save(data, 'creator', 'X', ''), /válido/);
  data.catalogRecords.push({ id: 'duplicate', barcode: '000001' });
  const original = structuredClone(data);
  assert.throws(() => save(data, 'creator', 'X'), /varias fichas/);
  assert.deepEqual(data, original);
});
test('a bibliographic-only barcode gets an individual overlay, leaving siblings and shared Aleph data intact', () => {
  const data = initial(), original = structuredClone(data), result = save(data, 'creator', 'Autora de esta foto', '000003');
  assert.equal(result.data.catalogRecords.length, 3); assert.equal(result.record.barcode, '000003');
  assert.equal(result.record.targetId, 'box-82'); assert.equal(result.record.alephSys, '001234567');
  assert.deepEqual(result.data.bibliographicItems, original.bibliographicItems);
  assert.deepEqual(result.data.catalogRecords.slice(0, 2), original.catalogRecords);
  assert.deepEqual(result.data.analyticRecords.slice(0, 3), original.analyticRecords);
  assert.equal(result.data.analyticRecords[3].itemBarcode, '000003');
  assert.equal(result.data.analyticRecords[3].author, 'Autora de esta foto');
});
test('dates normalize only the selected item and clear stale bounds on literal or empty dates', () => {
  const data = initial(), estimated = save(data, 'date', 'ca. 1910–1920');
  assert.equal(estimated.record.boxWork.dateFrom, '1910'); assert.equal(estimated.record.boxWork.dateTo, '1920');
  assert.equal(estimated.record.boxWork.dateKind, 'estimated'); assert.equal(estimated.record.boxWork.sheet, '4');
  assert.equal(estimated.data.analyticRecords[0].date, 'ca. 1910–1920');
  const cleared = save(estimated.data, 'date', '');
  assert.equal(cleared.record.boxWork.dateFrom, ''); assert.equal(cleared.record.boxWork.dateTo, '');
  assert.equal(cleared.data.analyticRecords[0].date, '');
  assert.throws(() => save(data, 'boxWork.dateTo', '1800'), /posterior/);
  assert.throws(() => save(data, 'boxWork.dateFrom', '9'), /cuatro cifras/);
});
test('format, lists, literal text and booleans retain their data types and unrelated metadata', () => {
  const data = initial();
  assert.equal(save(data, 'format', 'Boudoir').record.creator, 'Autor A');
  assert.deepEqual(save(data, 'subjects', ['Mujeres', 'Mujeres', 'Retratos']).record.subjects, ['Mujeres', 'Retratos']);
  assert.deepEqual(save(data, 'subjects', []).record.subjects, []);
  const literal = '  Línea uno\n\nLínea dos  ';
  const result = save(data, 'boxWork.transcription', literal);
  assert.equal(result.record.boxWork.transcription, literal); assert.equal(result.data.analyticRecords[0].notes, literal);
  assert.equal(save(data, 'boxWork.housed', false).record.boxWork.housed, false);
  assert.equal(save(data, 'boxWork.rigid', false).record.boxWork.measurement.rigid, false);
  assert.throws(() => save(data, '__proto__.bad', 'X'), /campo disponible/);
  assert.throws(() => save(data, 'subjects', 'X'), /término/);
});
test('measurements validate geometry while preserving housing, support and description', () => {
  const data = initial();
  const result = save(data, 'boxWork.measurement', { shapeKind: 'oval', height: '90,5', width: '60' });
  assert.equal(result.record.boxWork.measurement.height, 90.5); assert.equal(result.record.boxWork.measurement.rigid, true);
  assert.equal(result.record.boxWork.sheet, '4'); assert.equal(result.record.creator, 'Autor A');
  assert.throws(() => save(data, 'boxWork.measurement', { height: '-1', width: '60' }), /alto y ancho/);
});
test('barcode corrections reject collisions and retain item links; stale identity is rejected', () => {
  const data = initial();
  assert.throws(() => save(data, 'barcode', 'FO000002'), /otro ítem/);
  assert.throws(() => save(data, 'barcode', '000003'), /otro ítem/);
  const result = save(data, 'barcode', '000004');
  assert.equal(result.record.id, 'one'); assert.equal(result.record.identifier, '000004');
  assert.equal(result.record.boxWork.measurement.barcode, '000004');
  assert.equal(result.data.analyticRecords[0].itemBarcode, '000004');
  assert.throws(() => saveEntryField(data, { barcode: '000001', field: 'creator', value: 'X', expectedId: 'removed' }), /cambió/);
});
test('field saves use the existing draft transaction, preserve failed writes, and can be undone', async () => {
  const value = createWorkspace({ version: 1, data: initial() }, {}, 'base'); let fail = true;
  const workspace = new Workspace({ write: async () => { if (fail) throw new Error('Sin espacio'); } }, value, { name: 'Fran' });
  const result = save(value.state.data, 'creator', 'Nueva autora');
  await assert.rejects(workspace.saveTree(result.data, 1, 'Carga por campo'), /Sin espacio/);
  assert.equal(workspace.value, value); assert.equal(workspace.value.state.data.catalogRecords[0].creator, 'Autor A');
  fail = false; await workspace.saveTree(result.data, 1, 'Carga por campo');
  assert.equal(workspace.value.state.data.catalogRecords[0].creator, 'Nueva autora');
  await workspace.undo(2); assert.equal(workspace.value.state.data.catalogRecords[0].creator, 'Autor A');
});
test('all description fields from the catalog profiles and detailed inventory are available', () => {
  const keys = new Set(entryFields.map(f => f.key));
  assert.equal(keys.size, entryFields.length);
  for (const key of ['creator', 'date', 'format', 'frontText', 'backText', 'titleNature', 'imageClass', 'identifiedPeople',
    'binding', 'dividedBack', 'sender', 'recipient', 'unitCount', 'boxWork.capturePlace', 'boxWork.dateSource', 'boxWork.sheet', 'boxWork.measurement']) assert(keys.has(key), key);
  assert.equal(entryValue(initial().catalogRecords[0], 'boxWork.rigid'), true);
});
