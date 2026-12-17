import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises';
import { resolve, join, basename } from 'node:path';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { importReviewedBox, reviewedImages } from '../assets/reviewed-import.js';

const args = process.argv.slice(2), options = {};
while (args.length) {
  const key = args.shift();
  if (key === '--apply') options.apply = true;
  else if (key.startsWith('--') && args.length) options[key.slice(2)] = args.shift();
  else throw new Error(`Argumento desconocido: ${key}`);
}
for (const key of ['document', 'image-manifest', 'images-dir', 'box', 'sys']) if (!options[key]) throw new Error(`Falta --${key}`);
const root = resolve(import.meta.dirname, '..');
const state = JSON.parse(await readFile(join(root, 'data/tree.json'), 'utf8'));
const digitals = JSON.parse(await readFile(join(root, 'data/digitals.json'), 'utf8'));
const sourceBytes = await readFile(options.document), document = JSON.parse(sourceBytes);
const sourceHash = createHash('sha256').update(sourceBytes).digest('hex');
const manifest = JSON.parse(await readFile(options['image-manifest'], 'utf8'));
const byName = new Map(manifest.map(image => [image.name, image]));
const now = options.now || new Date().toISOString(), imageAssets = [];
const sourceId = `sha256:${sourceHash}`;
for (const [index, source] of document.records.entries()) {
  const records = state.data.catalogRecords.filter(record => (record.barcode || record.identifier) === source.id);
  if (records.length !== 1) throw new Error(`${source.id}: se esperaba una ficha de inventario única.`);
  const catalogRecordId = records[0].id;
  const images = reviewedImages(source);
  for (const [position, { name, face }] of images.entries()) {
    assert.equal(basename(name), name, 'El archivo de imagen debe ser un nombre simple');
    const input = byName.get(name); assert(input, `Falta ${name} en el manifiesto`);
    const bytes = await readFile(join(options['images-dir'], name));
    assert.equal(bytes.length, input.sizeBytes, `Tamaño cambiado: ${name}`);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), input.sha256, `Imagen cambiada: ${name}`);
    assert.equal(bytes.subarray(0, 4).toString(), 'RIFF'); assert.equal(bytes.subarray(8, 12).toString(), 'WEBP');
    imageAssets.push({ id: `review-${source.id}-${face}`, sys: options.sys, catalogRecordId,
      originalName: name, originalPath: `${source.sourcePath || ''}/${name}`.replaceAll('\\', '/').replace(/^\//, ''),
      path: `images/${options.sys}/${name}`, contentType: 'image/webp', sizeBytes: bytes.length,
      width: input.width, height: input.height, sortOrder: index * 3 + position, label: '',
      pairId: images.length > 1 ? `review-pair-${source.id}` : null, face,
      ...(face === 'other-detail' ? { groupOrder: position } : {}), createdAt: digitals.assets[`review-${source.id}-${face}`]?.createdAt || now, createdBy: digitals.assets[`review-${source.id}-${face}`]?.createdBy || 'frankhode',
      sourceSha256: input.sha256 });
  }
}
const result = importReviewedBox(state.data, digitals.assets, { boxId: options.box, parentSys: options.sys,
  document, imageAssets, sourceId, actor: 'frankhode', now });
const repeated = importReviewedBox(result.data, result.assets, { boxId: options.box, parentSys: options.sys,
  document, imageAssets, sourceId, actor: 'frankhode', now });
assert.deepEqual(repeated.data, result.data, 'La importación repetida modifica datos');
assert.deepEqual(repeated.assets, result.assets, 'La importación repetida modifica imágenes');
assert.equal(repeated.summary.unchanged, document.records.length);
assert.deepEqual(result.data.bibliographicItems, state.data.bibliographicItems, 'La importación cambia Aleph');
for (const record of state.data.catalogRecords.filter(record => record.targetId === options.box)) {
  const next = result.data.catalogRecords.find(candidate => candidate.id === record.id);
  assert.deepEqual(next.boxWork.measurement, record.boxWork.measurement, `${record.barcode}: cambió la medida`);
}
const hasChanges = result.summary.added > 0 || result.summary.updated > 0;
const report = { boxId: options.box, parentSys: options.sys, sourceName: basename(options.document), sourceSha256: sourceHash,
  importedAt: now, previousVersion: state.version, resultingVersion: state.version + (hasChanges ? 1 : 0), ...result.summary,
  imageBytes: imageAssets.reduce((sum, image) => sum + image.sizeBytes, 0), preservedAlephItems: state.data.bibliographicItems.length,
  preservedHousingAndMeasurements: true, repeatedImportIsUnchanged: true };
if (options.apply && hasChanges) {
  await mkdir(join(root, 'images', options.sys), { recursive: true });
  for (const image of imageAssets) await copyFile(join(options['images-dir'], image.originalName), join(root, image.path));
  await writeFile(join(root, 'data/digitals.json'), JSON.stringify({ assets: result.assets }) + '\n');
  await writeFile(join(root, 'data/tree.json'), JSON.stringify({ ...state, version: state.version + 1, data: result.data, updatedAt: now, updatedBy: 'frankhode' }) + '\n');
  await mkdir(join(root, 'data/imports'), { recursive: true });
  await writeFile(join(root, 'data/imports/caja82-reviewed.json'), JSON.stringify(report, null, 2) + '\n');
}
console.log(JSON.stringify({ applied: !!options.apply && hasChanges, ...report }, null, 2));
