import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.window = globalThis;
const { createAlbumPlan, renderAlbumPdf, albumFilename } = await import('../assets/album-pdf.js');
const { barcodePattern } = await import('../assets/album-plan.js');
const photo = (barcode, extra = {}) => ({ id: barcode, barcode, boxNumber: '27', boxTheme: 'Mujeres', hasGroups: true, group: 'Mantillas', height: 140, width: 90, rigid: false, shape: { kind: 'rectangle' }, ...extra });
test('local Code128 renderer preserves leading zeros and prints only supported codes', () => {
  assert.match(barcodePattern('000042'), /^[01]+$/); assert.notEqual(barcodePattern('000042'), barcodePattern('42'));
  assert.throws(() => barcodePattern('código inválido'), /Code 128/);
});
test('album PDF is A4 at full scale, includes codes and rigid-support exclusions', () => {
  const plan = createAlbumPlan([photo('FO097405'), photo('FO097406', { rigid: true })]);
  const doc = renderAlbumPdf(plan, { startSheet: 3 });
  assert(Math.abs(doc.internal.pageSize.getWidth() - 210) < .01); assert(Math.abs(doc.internal.pageSize.getHeight() - 297) < .01);
  const pdf = doc.output('arraybuffer'); assert(Buffer.from(pdf).subarray(0, 5).toString() === '%PDF-');
  assert.equal(plan.count, 1); assert.equal(plan.omitted[0].photo.barcode, 'FO097406');
  assert(plan.sheets.some(s => s.rigidNote.lines.join(' ').includes('FO097406')));
  assert.throws(() => renderAlbumPdf(plan, { startSheet: 0 }), /número inicial/);
});
test('a 220-photo box stays separated by group and includes each eligible barcode once', () => {
  const photos = Array.from({ length: 220 }, (_, i) => photo('FO' + String(100000 + i), { height: 80 + i % 3, width: 130 + i % 5, group: i < 150 ? 'Mantillas' : 'Retratos' }));
  const start = performance.now(), plan = createAlbumPlan(photos);
  assert.equal(plan.count, 220); assert.equal(plan.omitted.length, 0);
  const all = plan.sheets.flatMap(s => s.placements.map(p => p.photo.barcode)); assert.equal(new Set(all).size, 220);
  assert(plan.sheets.every(s => s.placements.every(p => p.photo.group === s.group)));
  console.log('Distribución de 220 fotos:', Math.round(performance.now() - start), 'ms');
});
test('PDF numbering starts at one without changing placements and the filename identifies the range', () => {
  const plan = createAlbumPlan([photo('A', { width: 160, height: 240 }), photo('B', { width: 160, height: 240 })]);
  const original = structuredClone(plan), doc = renderAlbumPdf(plan), shifted = renderAlbumPdf(plan, { startSheet: 225 });
  assert.equal(doc.internal.getNumberOfPages(), 2);
  assert(doc.internal.pages[1].join('\n').includes('Hoja 1'));
  assert(doc.internal.pages[2].join('\n').includes('Hoja 2'));
  assert(shifted.internal.pages[1].join('\n').includes('Hoja 225'));
  assert.match(albumFilename(plan), /_hojas_1-2\.pdf$/);
  assert.match(albumFilename(plan, 225), /_hojas_225-226\.pdf$/);
  assert.deepEqual(plan, original);
});
