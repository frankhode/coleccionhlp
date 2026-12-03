import test from 'node:test';
import assert from 'node:assert/strict';
import { quickMeasurement, quickValues, saveQuickInventory, barcodeMatch, linkBoxParent, boxParentSys, albumPhotos, assignAlbumLocations, inventoryTranscription } from '../assets/inventory-model.js';
import { summarizeBox, recordsCsv } from '../assets/box-catalog-model.js';
const initial = () => ({ boxes: { 'box-27': { title: 'Mujeres' }, 'box-28': { title: 'Otra caja' } }, containers: [], catalogRecords: [], analyticRecords: [], bibliographicItems: [] });
const values = (extra = {}) => ({ barcode: '000042', group: 'Mantillas', height: '140', width: '90', shapeKind: 'rectangle', rigid: false, creator: '', date: '', transcription: '', ...extra });

test('inventory saves a measured barcode without requiring title, author, date, text or images', () => {
  const data = initial(), result = saveQuickInventory(data, 'box-27', values());
  assert.equal(result.record.barcode, '000042'); assert.equal(result.record.boxWork.measurement.height, 140);
  assert.equal(result.record.creator, ''); assert.equal(result.record.date, ''); assert.equal(result.record.boxWork.transcription, '');
  assert.equal(data.catalogRecords.length, 0); assert.equal(result.data.analyticRecords.length, 0);
});
test('existing barcode edits preserve unknown fields, housing, and exact transcription', () => {
  const first = saveQuickInventory(initial(), 'box-27', values({ creator: 'Autora', transcription: 'Línea 1\n  Línea 2' }));
  first.record.boxWork.housed = true; first.record.boxWork.sheet = '3'; first.record.condition = 'Esquina rota'; first.record.frontText = 'Texto anterior';
  const second = saveQuickInventory(first.data, 'box-27', values({ creator: 'Autora corregida', height: '141,5', transcription: 'Texto "literal"\nOtra línea' }), first.record.id);
  assert.equal(second.data.catalogRecords.length, 1); assert.equal(second.record.condition, 'Esquina rota'); assert.equal(second.record.boxWork.sheet, '3');
  assert.equal(second.record.boxWork.measurement.height, 141.5); assert.equal(second.record.frontText, 'Texto anterior');
  assert.equal(inventoryTranscription(second.record), 'Texto "literal"\nOtra línea'); assert.ok(recordsCsv(second.data.catalogRecords).includes('texto_transcrito'));
});
test('scanner lookup recognizes repeated barcode and blocks a barcode in another box', () => {
  const first = saveQuickInventory(initial(), 'box-27', values({ barcode: 'FO000042' }));
  assert.equal(barcodeMatch(first.data, ' fo000042 ', 'box-27').id, first.record.id);
  assert.throws(() => barcodeMatch(first.data, 'FO000042', 'box-28'), /otra caja/);
  assert.throws(() => saveQuickInventory(first.data, 'box-27', values({ barcode: 'FO000042' })), /ya está cargado/);
});
test('measurements preserve comma decimals, ovals, circles and manually measured irregular contours', () => {
  assert.equal(quickMeasurement(values({ height: '140,5', shapeKind: 'oval' })).height, 140.5);
  assert.deepEqual(quickMeasurement(values({ shapeKind: 'circle', width: '95', height: '' })).shape, { kind: 'circle' });
  assert.equal(quickMeasurement(values({ shapeKind: 'circle', width: '95', height: '' })).height, 95);
  const q = quickMeasurement(values({ shapeKind: 'quadrilateral', top: '100', bottom: '100', left: '80', right: '80', diagonal: String(Math.hypot(100, 80)) }));
  assert(Math.abs(q.width - 100) < 1e-6); assert(Math.abs(q.height - 80) < 1e-6);
  assert.throws(() => quickMeasurement(values({ shapeKind: 'quadrilateral', top: '100', bottom: '100', left: '80', right: '80', diagonal: '300' })), /figura/);
  assert.equal(quickMeasurement(values({ height: '', width: '' })), null);
  assert.throws(() => quickMeasurement(values({ height: '', width: '90' })), /alto y ancho/);
});
test('a later date correction removes stale normalized years and distinguishes estimated ranges', () => {
  const first = saveQuickInventory(initial(), 'box-27', values({ date: '1900–1910' }));
  assert.equal(first.record.boxWork.dateFrom, '1900'); assert.equal(first.record.boxWork.dateTo, '1910');
  const second = saveQuickInventory(first.data, 'box-27', values({ date: 'ca. 1930' }), first.record.id);
  const summary = summarizeBox(second.data.catalogRecords); assert.equal(summary.documentedCount, 0); assert.equal(summary.estimatedSpan, '1930–1930');
  const third = saveQuickInventory(second.data, 'box-27', values({ date: '' }), second.record.id);
  assert.equal(third.record.boxWork.dateFrom, ''); assert.equal(summarizeBox(third.data.catalogRecords).withoutNormalizedDate, 1);
});
test('one box bibliographic record receives one HLP analytic per barcode and repeated saves update in place', () => {
  let data = initial(); data.bibliographicItems = [{ sys: '001679463', barcode: '000042', targetId: 'box-27' }];
  assert.equal(boxParentSys(data, 'box-27'), '001679463');
  const a = saveQuickInventory(data, 'box-27', values({ creator: 'Estudio A', date: '1905', transcription: 'Para María\nCon cariño' }));
  data = saveQuickInventory(a.data, 'box-27', values({ barcode: '000043', creator: 'Estudio B' })).data;
  assert.equal(data.analyticRecords.length, 2); assert.equal(data.bibliographicItems.length, 1);
  assert.ok(data.analyticRecords.every(r => r.parentSys === '001679463'));
  const updated = saveQuickInventory(data, 'box-27', values({ creator: 'Estudio A corregido', date: '1906', transcription: 'Texto corregido' }), a.record.id).data;
  assert.equal(updated.analyticRecords.length, 2);
  const analytic = updated.analyticRecords.find(r => r.itemBarcode === '000042');
  assert.equal(analytic.author, 'Estudio A corregido'); assert.equal(analytic.date, '1906'); assert.equal(analytic.notes, 'Texto corregido');
  assert.equal(analytic.status, 'published'); assert.equal(analytic.sourceCatalogRecordId, a.record.id);
});
test('inventory can precede Aleph; later linking creates only inventory analytics and preserves manual ones', () => {
  let data = saveQuickInventory(initial(), 'box-27', values()).data;
  data.analyticRecords.push({ id: 'manual', parentSys: '001679463', title: 'Descripción manual', source: 'manual' });
  data.bibliographicItems.push({ sys: '001679463', barcode: '000042', targetId: null });
  data = linkBoxParent(data, 'box-27', '1679463');
  assert.equal(data.boxes['box-27'].alephSys, '001679463'); assert.equal(data.analyticRecords.length, 2);
  assert.equal(data.analyticRecords.find(r => r.id === 'manual').title, 'Descripción manual');
  assert.equal(linkBoxParent(data, 'box-27', '001679463').analyticRecords.length, 2);
  assert.throws(() => linkBoxParent(data, 'box-27', '999999999'), /no está en HLP/);
});
test('retained quick values never copy a prior barcode or transcription into a fresh record', () => {
  const { record } = saveQuickInventory(initial(), 'box-27', values({ transcription: 'Texto particular' }));
  const existing = quickValues(record); assert.equal(existing.barcode, '000042');
  const fresh = quickValues(null, existing.group); assert.equal(fresh.barcode, ''); assert.equal(fresh.transcription, ''); assert.equal(fresh.creator, ''); assert.equal(fresh.group, 'Mantillas');
});
test('album location assignment preserves description and does not mark physical housing complete', () => {
  const first = saveQuickInventory(initial(), 'box-27', values({ creator: 'Autora' }));
  const photos = albumPhotos(first.data.catalogRecords, 'box-27', first.data.boxes['box-27']);
  const plan = { sheets: [{ group: 'Mantillas', number: 1, placements: [{ photo: photos[0] }] }] };
  let data = assignAlbumLocations(first.data, plan, 3);
  assert.equal(data.catalogRecords[0].boxWork.sheet, '3'); assert.equal(data.catalogRecords[0].boxWork.position, '1');
  assert.equal(data.catalogRecords[0].creator, 'Autora'); assert.equal(data.catalogRecords[0].boxWork.housed, undefined);
  assert.throws(() => assignAlbumLocations(data, plan, 4), /ya tiene una hoja/);
  data = assignAlbumLocations(data, plan, 4, true); assert.equal(data.catalogRecords[0].boxWork.sheet, '4');
  assert.equal(first.record.boxWork.sheet, undefined);
});
test('known support is retained even when the measurements are still pending', () => {
  const result = saveQuickInventory(initial(), 'box-27', values({ height: '', width: '', rigid: true }));
  assert.equal(quickValues(result.record).rigid, true);
  assert.equal(albumPhotos(result.data.catalogRecords, 'box-27', result.data.boxes['box-27'])[0].rigid, true);
});
