import test from 'node:test';
import assert from 'node:assert/strict';
import { readMeasurements, applyMeasurementImport, planMeasurementImport, upsertBoxRecord, summarizeBox, recordsCsv, boxRecords, linkedAssets } from '../assets/box-catalog-model.js';
import { Workspace, createWorkspace } from '../assets/store.js';
import { BrowserAPI } from '../assets/api.js';
import { LocalImages } from '../assets/images.js';
const initial = () => ({ containers: [], boxes: { 'box-27': { title: 'Mujeres' }, 'box-28': { title: 'Otra' } }, catalogRecords: [], bibliographicItems: [] });
const photo = (barcode = 'FO097405', extra = {}) => ({ barcode, boxNumber: '27', boxTheme: 'Mujeres', group: 'Mantillas', hasGroups: true, height: 140, width: 90, rigid: false, shape: { kind: 'rectangle' }, ...extra });
const exported = photos => JSON.stringify({ version: 2, unit: 'mm', dimensionOrder: 'alto × ancho', photos });

test('current Medidas JSON preserves box, group, height/width, rigid support and irregular shape', () => {
  const rows = readMeasurements(exported([photo('000041', { shape: { kind: 'oval' }, rigid: true }), photo('000042', { height: 100, width: 100, shape: { kind: 'circle' } }), photo('000043', { shape: { kind: 'quadrilateral', top: 90, bottom: 85, left: 140, right: 138, diagonal: 165 } })]));
  const imported = applyMeasurementImport(initial(), 'box-27', rows).data;
  assert.equal(imported.catalogRecords.length, 3);
  assert.equal(imported.catalogRecords[0].barcode, '000041');
  assert.deepEqual(imported.catalogRecords[0].boxWork.measurement, rows[0]);
  assert.equal(imported.catalogRecords[2].boxWork.measurement.shape.diagonal, 165);
  assert.equal(imported.catalogRecords[0].alephSys, '');
});

test('repeat imports are idempotent and measure updates preserve description and housing', () => {
  const rows = readMeasurements(exported([photo()]));
  let data = applyMeasurementImport(initial(), 'box-27', rows).data;
  const record = data.catalogRecords[0]; Object.assign(record, { title: 'Retrato de mujer', frontText: 'Texto original\nOtra línea', status: 'complete', date: '1905' });
  Object.assign(record.boxWork, { housed: true, sheet: '3', group: 'Grupo corregido' });
  assert.equal(planMeasurementImport(data, 'box-27', rows).unchanged, 1);
  const next = readMeasurements(exported([photo('FO097405', { height: 145 })]));
  data = applyMeasurementImport(data, 'box-27', next).data;
  assert.equal(data.catalogRecords.length, 1);
  assert.equal(data.catalogRecords[0].frontText, 'Texto original\nOtra línea');
  assert.equal(data.catalogRecords[0].boxWork.sheet, '3');
  assert.equal(data.catalogRecords[0].boxWork.group, 'Grupo corregido');
  assert.equal(data.catalogRecords[0].boxWork.measurement.height, 145);
});

test('other-box imports are skipped and cross-box barcode collisions block the transaction', () => {
  const data = applyMeasurementImport(initial(), 'box-28', [photo('FO097405', { boxNumber: '28' })]).data;
  assert.equal(planMeasurementImport(data, 'box-27', [photo('OTHER', { boxNumber: '28' })]).skipped, 1);
  assert.throws(() => applyMeasurementImport(data, 'box-27', [photo(), photo('NEW')]), /otro contenedor/);
  assert.equal(data.catalogRecords.length, 1);
});

test('duplicate input and ambiguous existing barcode prevent silent replacement', () => {
  assert.throws(() => readMeasurements(exported([photo(), photo('fo097405')])), /repetido/);
  const data = initial(); data.catalogRecords = [{ id: 'a', barcode: 'FO01', targetId: 'box-27' }, { id: 'b', identifier: 'fo01', targetId: 'box-27' }];
  assert.equal(planMeasurementImport(data, 'box-27', [photo('FO01')]).conflicts.length, 1);
  assert.throws(() => upsertBoxRecord(data, { id: 'c', barcode: 'FO01', boxWork: { boxId: 'box-27' } }), /ya tiene/);
});

test('current CSV supports BOM, semicolons, comma decimals and quoted multiline groups', () => {
  const rows = readMeasurements('\uFEFF"codigo";"caja_numero";"caja_tema";"tiene_grupos";"grupo";"alto_mm";"ancho_mm";"soporte_rigido";"forma";"medidas_forma_json";"estado"\r\n"000042";"27";"Mujeres";"sí";"Grupo ""A""\nLínea 2";"140,5";"90";"no";"oval";"{""kind"":""oval""}";"sincronizado"');
  assert.equal(rows[0].barcode, '000042'); assert.equal(rows[0].height, 140.5); assert.equal(rows[0].group, 'Grupo "A"\nLínea 2');
  assert.throws(() => readMeasurements(exported([photo('', {})])), /barcode/);
  assert.throws(() => readMeasurements(exported([photo('A', { height: -1 })])), /medidas/);
  assert.throws(() => readMeasurements(JSON.stringify({ unit: 'cm', photos: [photo()] })), /unit/);
});

test('dates distinguish documented, estimated and unnormalized without inventing bounds', () => {
  const records = [
    { id: '1', date: '1900', creator: 'Estudio A', identifiedPeople: ['Ana', 'Ana'], boxWork: { housed: true } },
    { id: '2', date: '[ca. 1885].', creator: 'Estudio A', boxWork: { digitized: true } },
    { id: '3', date: 'inscripción 3/4/1905', boxWork: {} },
    { id: '4', date: 'sin fecha', boxWork: { dateFrom: '1910', dateTo: '1920', dateKind: 'estimated' } },
  ];
  const summary = summarizeBox(records);
  assert.equal(summary.documentedSpan, '1900–1900'); assert.equal(summary.estimatedSpan, '1885–1920'); assert.equal(summary.withoutNormalizedDate, 1);
  assert.deepEqual(summary.creators, [['Estudio A', 2]]); assert.deepEqual(summary.people, [['Ana', 1]]); assert.equal(summary.housed, 1);
  assert.throws(() => upsertBoxRecord(initial(), { id: 'a', barcode: 'A', boxWork: { boxId: 'box-27', dateFrom: '1920', dateTo: '1910' } }), /posterior/);
});

test('front/back counts one physical photograph and matches filenames without prefix collisions', () => {
  const record = { id: 'a', barcode: 'FO001', targetId: 'box-27' };
  const assets = { a: { id: 'a', originalName: 'FO001_frente.tif' }, b: { id: 'b', originalName: 'FO001_reverso.tif' }, c: { id: 'c', originalName: 'FO0010_frente.tif' }, d: { id: 'd', originalName: 'arbitrary.jpg', catalogRecordId: 'a' } };
  assert.equal(linkedAssets(record, assets).length, 3);
  const summary = summarizeBox([record], assets); assert.equal(summary.total, 1); assert.equal(summary.images, 3);
});

test('physical target remains authoritative after moving a shared catalog record', () => {
  const data = initial(); data.catalogRecords.push({ id: 'a', targetId: 'box-28-bag-1', boxWork: { boxId: 'box-27' } });
  assert.equal(boxRecords(data, 'box-27').length, 0); assert.equal(boxRecords(data, 'box-28').length, 1);
});

test('CSV exports preserve transcription lines and protect spreadsheet formulas', () => {
  const csv = recordsCsv([{ barcode: '0001', title: '=1+1', frontText: 'Una "nota"\nDos', identifiedPeople: [], boxWork: { boxId: 'box-27' } }]);
  assert.ok(csv.includes('"0001"')); assert.ok(csv.includes('"\'=1+1"')); assert.ok(csv.includes('"Una ""nota""\nDos"'));
});

class MemoryStore { async write(value) { this.value = structuredClone(value); } }
function setup() {
  const store = new MemoryStore(), actor = { name: 'Fran', role: 'admin' };
  const data = applyMeasurementImport(initial(), 'box-27', [photo()]).data;
  const workspace = new Workspace(store, createWorkspace({ version: 1, data }, {}, 'a'.repeat(40)), actor);
  return { workspace, api: new BrowserAPI({ workspace, actor, localImages: new LocalImages(), baseURL: 'https://example.test/' }) };
}
test('catalog image uploads reject wrong record destinations before reading any files', async () => {
  const { api, workspace } = setup();
  const form = new FormData(); form.set('sys', 'WRONG'); form.set('catalogRecordId', workspace.value.state.data.catalogRecords[0].id); form.set('face', 'front');
  const response = await api.handle(new URL('https://example.test/api/digitals'), { method: 'POST', body: form });
  assert.equal(response.status, 400); assert.match((await response.json()).error, /barcode/); assert.equal(workspace.value.revision, 0);
});

test('failed box saves keep the original workspace, and undo restores imported records', async () => {
  const { workspace } = setup(), data = structuredClone(workspace.value.state.data);
  data.catalogRecords[0].title = 'Actualizado';
  await workspace.saveTree(data, 1, 'Edición'); await workspace.undo(2);
  assert.equal(workspace.value.state.data.catalogRecords[0].title, '');
  workspace.store.write = async () => { throw new Error('Sin espacio'); };
  await assert.rejects(workspace.saveTree(data, 3, 'Edición'), /Sin espacio/);
  assert.equal(workspace.value.state.data.catalogRecords[0].title, '');
});

test('catalog image upload atomically stores thumbnails and barcode association', async () => {
  const oldBitmap = globalThis.createImageBitmap, oldDocument = globalThis.document;
  globalThis.createImageBitmap = async () => ({ width: 120, height: 80, close() {} });
  globalThis.document = { createElement: () => ({ getContext: () => ({ drawImage() {} }), toBlob(callback) { callback(new Blob(['thumbnail'], { type: 'image/webp' })); } }) };
  try {
    const { api, workspace } = setup(), recordId = workspace.value.state.data.catalogRecords[0].id;
    const form = new FormData(); form.set('sys', 'FO097405'); form.set('catalogRecordId', recordId); form.set('face', 'back');
    form.append('files', new File([new Uint8Array([0xff,0xd8,0xff,0,0,0,0,0,0,0,0,0])], 'FO097405_reverso.jpg', { type: 'image/jpeg' }));
    const response = await api.handle(new URL('https://example.test/api/digitals'), { method: 'POST', body: form });
    assert.equal(response.status, 201, JSON.stringify(await response.clone().json()));
    const asset = (await response.json()).assets[0];
    assert.equal(asset.catalogRecordId, recordId); assert.equal(asset.face, 'back'); assert.equal(asset.originalName, 'FO097405_reverso.jpg');
    assert.ok(workspace.value.files[asset.path]); assert.equal(workspace.value.state.version, 2);
    assert.equal(summarizeBox(workspace.value.state.data.catalogRecords, workspace.value.assets).total, 1);
    assert.equal(summarizeBox(workspace.value.state.data.catalogRecords, workspace.value.assets).images, 1);
  } finally { globalThis.createImageBitmap = oldBitmap; globalThis.document = oldDocument; }
});

test('later scans attach to the barcode analytic without touching other descriptions', async () => {
  const oldBitmap = globalThis.createImageBitmap, oldDocument = globalThis.document;
  globalThis.createImageBitmap = async () => ({ width: 120, height: 80, close() {} });
  globalThis.document = { createElement: () => ({ getContext: () => ({ drawImage() {} }), toBlob(callback) { callback(new Blob(['thumbnail'], { type: 'image/webp' })); } }) };
  try {
    const { api, workspace } = setup(), record = workspace.value.state.data.catalogRecords[0];
    record.alephSys = '001679463';
    workspace.value.state.data.analyticRecords = [{ id: 'inventory', sourceCatalogRecordId: record.id, parentSys: '001679463', digitalAssetIds: [] }, { id: 'manual', parentSys: '001679463', digitalAssetIds: [] }];
    const form = new FormData(); form.set('sys', '001679463'); form.set('catalogRecordId', record.id); form.set('face', 'front');
    form.append('files', new File([new Uint8Array([0xff,0xd8,0xff,0,0,0,0,0,0,0,0,0])], 'FO097405_frente.jpg', { type: 'image/jpeg' }));
    const response = await api.handle(new URL('https://example.test/api/digitals'), { method: 'POST', body: form });
    assert.equal(response.status, 201); const asset = (await response.json()).assets[0];
    assert.deepEqual(workspace.value.state.data.analyticRecords[0].digitalAssetIds, [asset.id]);
    assert.deepEqual(workspace.value.state.data.analyticRecords[1].digitalAssetIds, []);
  } finally { globalThis.createImageBitmap = oldBitmap; globalThis.document = oldDocument; }
});
