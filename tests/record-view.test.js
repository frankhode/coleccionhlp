import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { galleryEntries } from '../assets/gallery.js';
import { filterCollectionEntries, collectionPage, recordViewType } from '../assets/record-view.js';
import { BrowserAPI } from '../assets/api.js';
import { Workspace, createWorkspace } from '../assets/store.js';

const state = JSON.parse(await readFile(new URL('../data/tree.json', import.meta.url)));
const digitals = JSON.parse(await readFile(new URL('../data/digitals.json', import.meta.url)));
const sys = '001668046';
const parent = state.data.bibliographicItems.find(item => item.sys === sys).record;
const analytics = state.data.analyticRecords.filter(item => item.parentSys === sys);
const entries = galleryEntries([{ record: parent }], Object.values(digitals.assets), analytics);

test('Tierra del Fuego retains 61 photographs, 122 images and its 38 analytical descriptions', () => {
  assert.equal(recordViewType(state.data, sys), 'collection');
  assert.equal(recordViewType(state.data, 'unknown'), 'standard');
  assert.equal(entries.length, 61);
  assert.equal(entries.flatMap(entry => entry.images).length, 122);
  assert.equal(new Set(entries.map(entry => entry.analytic.id)).size, 38);
  assert.ok(entries.every(entry => entry.images.length === 2));
  const grouped = entries.filter(entry => entry.analytic.title.startsWith('37-59.'));
  assert.equal(grouped.length, 23);
  assert.equal(new Set(grouped.map(entry => entry.analytic.id)).size, 1);
});

test('pagination bounds the gallery, clamps after filtering and never loses a photograph', () => {
  const pages = [1, 2, 3].map(page => collectionPage(entries, page, 24));
  assert.deepEqual(pages.map(page => page.entries.length), [24, 24, 13]);
  assert.equal(new Set(pages.flatMap(page => page.entries.map(entry => entry.asset.id))).size, 61);
  assert.equal(collectionPage(entries.slice(0, 2), 3, 24).page, 1);
  assert.equal(collectionPage([], 100, 24).pages, 1);
});

test('local queries narrow to a photograph or its analytic, without matching the parent contents list', () => {
  assert.equal(filterCollectionEntries(entries, { query: 'caida de agua' }).length, 1);
  assert.equal(filterCollectionEntries(entries, { query: 'FO092377_014' }).length, 1);
  assert.equal(filterCollectionEntries(entries, { query: '37-59' }).length, 23);
  assert.equal(filterCollectionEntries(entries, { subject: 'Marinos' }).length, 1);
  assert.equal(filterCollectionEntries(entries, { from: '1938', to: '1938' }).length, 61);
  assert.equal(filterCollectionEntries(entries, { from: '1940' }).length, 0);
});

test('saving a presentation uses the draft revision and preserves every record and image association', async () => {
  const workspace = new Workspace({ async write() {} }, createWorkspace(state, digitals.assets, 'a'.repeat(40)), { name: 'Prueba' });
  const api = new BrowserAPI({ workspace, actor: { name: 'Prueba' }, baseURL: 'https://example.test/' });
  const data = structuredClone(state.data);
  data.recordViews[sys] = 'standard';
  const response = await api.handle(new URL('https://example.test/api/tree'), { method: 'POST',
    body: JSON.stringify({ data, expectedVersion: state.version, action: 'Vista del registro' }) });
  assert.equal(response.status, 200);
  assert.equal(recordViewType(workspace.value.state.data, sys), 'standard');
  assert.deepEqual(workspace.value.state.data.analyticRecords, state.data.analyticRecords);
  assert.deepEqual(workspace.value.assets, digitals.assets);
  const stale = await api.handle(new URL('https://example.test/api/tree'), { method: 'POST',
    body: JSON.stringify({ data: state.data, expectedVersion: state.version }) });
  assert.equal(stale.status, 409);
});
