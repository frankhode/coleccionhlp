import test from 'node:test';
import assert from 'node:assert/strict';
import { albumIndexSections } from '../assets/album-index.js';
globalThis.window = globalThis;
const { createAlbumPlan, renderAlbumPdf } = await import('../assets/album-pdf.js');
const photo = (barcode, extra = {}) => ({ id: barcode, barcode, boxNumber: '82', boxTheme: 'Mujeres', group: '', hasGroups: false,
  width: 160, height: 240, rigid: false, shape: { kind: 'rectangle' }, ...extra });

test('index sorts exact barcodes and uses printed sheet numbers while keeping excluded photos separate', () => {
  const plan = createAlbumPlan([photo('FO000003'), photo('000001'), photo('FO000002', { rigid: true })]);
  const before = structuredClone(plan), [section] = albumIndexSections(plan, 225);
  assert.deepEqual(section.entries.map(e => e.barcode), ['000001', 'FO000003']);
  for (const entry of section.entries) assert.equal(entry.sheet, plan.sheets.find(s => s.placements.some(p => p.photo.barcode === entry.barcode)).number + 224);
  assert.deepEqual(section.excluded, [{ barcode: 'FO000002', reason: 'Soporte rígido' }]);
  assert.deepEqual(plan, before);
});
test('index is optional, follows the templates, and never changes template content or page numbers', () => {
  const plan = createAlbumPlan([photo('FO000003'), photo('000001'), photo('FO000002', { rigid: true })]);
  const without = renderAlbumPdf(plan, { startSheet: 225 }), withIndex = renderAlbumPdf(plan, { startSheet: 225, includeIndex: true });
  assert.equal(without.internal.getNumberOfPages(), plan.sheets.length);
  assert.equal(withIndex.internal.getNumberOfPages(), plan.sheets.length + 2);
  for (let page = 1; page <= plan.sheets.length; page++) assert.deepEqual(withIndex.internal.pages[page], without.internal.pages[page]);
  const indexText = withIndex.internal.pages.slice(plan.sheets.length + 1).flat().join('\n');
  assert(indexText.includes('000001')); assert(indexText.includes('FO000002')); assert(indexText.includes('225'));
  assert(indexText.includes('Sin hoja de guarda asignada'));
});
test('index retains group context when different groups reuse a sheet number and spans long indexes', () => {
  const photos = Array.from({ length: 200 }, (_, n) => photo('FO' + String(n).padStart(6, '0'), { width: 60, height: 90 }));
  const plan = createAlbumPlan([...photos, photo('FO999999', { hasGroups: true, group: 'Otro grupo' })]);
  const sections = albumIndexSections(plan);
  assert.equal(sections.length, 2); assert.equal(sections.find(s => s.group === '').entries.length, 200);
  const doc = renderAlbumPdf(plan, { includeIndex: true });
  assert.equal(doc.internal.getNumberOfPages(), plan.sheets.length + 3);
  assert.throws(() => albumIndexSections(plan, 0), /primera hoja/);
});
test('a 35-photo exclusion list fits on one index page', () => {
  const plan = createAlbumPlan([photo('FO000000'), ...Array.from({ length: 35 }, (_, i) => photo('FO' + String(i + 1).padStart(6, '0'), { rigid: true }))]);
  const doc = renderAlbumPdf(plan, { includeIndex: true });
  assert.equal(doc.internal.getNumberOfPages(), plan.sheets.length + 2);
});
