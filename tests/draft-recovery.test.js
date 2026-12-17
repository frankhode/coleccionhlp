import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { reconcilePresentationDraft } from '../assets/draft-recovery.js';
import { createWorkspace } from '../assets/store.js';
import { GitHub } from '../assets/github.js';

function fixture() {
  const state = { version: 10, data: { containers: [], boxes: {}, bibliographicItems: [{ id: 'old', sys: '001' }],
    analyticRecords: [], catalogRecords: [{ id: 'photo', title: 'Original' }] } };
  const base = { state, assets: { image: { id: 'image', path: 'images/001/photo.webp' } } };
  const saved = createWorkspace(structuredClone(state), structuredClone(base.assets), 'old');
  saved.revision = 4; saved.dirty = true; saved.state.version = 14;
  saved.state.data.bibliographicItems.push({ id: 'caja82', sys: '002', record: { title: 'Fotografías de mujeres' } });
  saved.state.data.catalogRecords[0].title = 'Título revisado';
  saved.files['images/002/front.webp'] = new Blob(['RIFF test bytes']);
  const latest = structuredClone(base); latest.state.version = 11;
  latest.state.data.recordViews = { '001': 'collection' };
  return { base, saved, latest };
}

test('presentation recovery preserves local Aleph imports, edits, pending images and a complete pre-recovery backup', async () => {
  const { base, saved, latest } = fixture(), original = structuredClone(saved);
  const next = reconcilePresentationDraft(saved, base, latest, 'head', 'Fran', '2026-12-17');
  assert.deepEqual(saved, original);
  assert.deepEqual(next.state.data.bibliographicItems, saved.state.data.bibliographicItems);
  assert.deepEqual(next.state.data.catalogRecords, saved.state.data.catalogRecords);
  assert.equal(next.state.data.recordViews['001'], 'collection');
  assert.equal(await next.files['images/002/front.webp'].text(), 'RIFF test bytes');
  assert.deepEqual(next.backups.at(-1).snapshot, original.state.data);
  assert.equal(await next.backups.at(-1).files['images/002/front.webp'].text(), 'RIFF test bytes');
  assert.equal(next.baseCommit, 'head'); assert.equal(next.state.version, 15); assert.equal(next.revision, 5);
});

test('remote bibliographic, cataloguing, analytical or image-metadata changes cannot be auto-reconciled', () => {
  for (const field of ['bibliographicItems', 'catalogRecords', 'analyticRecords']) {
    const { base, saved, latest } = fixture(); latest.state.data[field].push({ id: 'remote change' });
    assert.equal(reconcilePresentationDraft(saved, base, latest, 'head'), null);
  }
  const { base, saved, latest } = fixture(); latest.assets.image.path = 'images/001/replaced.webp';
  assert.equal(reconcilePresentationDraft(saved, base, latest, 'head'), null);
});

test('different record-view edits coexist, and conflicting edits to the same record remain untouched', () => {
  const { base, saved, latest } = fixture();
  saved.state.data.recordViews = { '002': 'collection' };
  assert.deepEqual(reconcilePresentationDraft(saved, base, latest, 'head').state.data.recordViews,
    { '001': 'collection', '002': 'collection' });
  saved.state.data.recordViews['001'] = 'standard'; const original = structuredClone(saved);
  assert.throws(() => reconcilePresentationDraft(saved, base, latest, 'head'), /ambos lados/);
  assert.deepEqual(saved, original);
});

test('a change to actual image files prevents recovery even when image metadata matches', async () => {
  const github = new GitHub('test');
  github.catalogIdentity = async sha => ['data', sha === 'old' ? 'old-images' : 'new-images'];
  github.load = async () => { throw new Error('must not load'); };
  assert.equal(await github.recoverPresentationDraft(fixture().saved, 'head'), null);
});

test('the real presentation-only deployment can recover a draft containing the unpublished caja 82 record', async () => {
  const current = JSON.parse(await readFile(new URL('../data/tree.json', import.meta.url)));
  const base = { state: structuredClone(current), assets: {} }; delete base.state.data.recordViews;
  const saved = createWorkspace(structuredClone(base.state), {}, 'base'); saved.dirty = true;
  saved.state.data.bibliographicItems.push({ id: 'caja82-new', sys: 'test-only', record: { title: 'Fotografías de mujeres' } });
  const next = reconcilePresentationDraft(saved, base, { state: current, assets: {} }, 'head');
  assert.equal(next.state.data.bibliographicItems.length, current.data.bibliographicItems.length + 1);
  assert.deepEqual(next.state.data.recordViews, current.data.recordViews);
});
