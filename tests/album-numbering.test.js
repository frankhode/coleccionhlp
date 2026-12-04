import test from 'node:test';
import assert from 'node:assert/strict';
import { renderAlbumWorkspace } from '../assets/album-workspace.js';

class Element {
  constructor(tag) {
    this.tagName = tag; this.children = []; this.attributes = {}; this.value = '';
    this.classList = { add() {}, remove() {}, toggle() {} };
  }
  append(...children) { this.children.push(...children); }
  replaceChildren(...children) { this.children = children; }
  setAttribute(key, value) { this.attributes[key] = value; }
}
const all = node => [node, ...node.children.flatMap(all)];

test('saved sheet 224 never advances a new PDF to 225; scope and rotation preserve the explicit start', () => {
  const previous = { document: globalThis.document, Worker: globalThis.Worker, Option: globalThis.Option };
  const workers = [];
  globalThis.document = { createElement: tag => new Element(tag), createElementNS: (_, tag) => new Element(tag) };
  globalThis.Option = class extends Element { constructor(label, value) { super('option'); this.textContent = label; this.value = value; } };
  globalThis.Worker = class {
    constructor() { workers.push(this); }
    postMessage(message) { this.message = message; }
    terminate() {}
  };
  try {
    const record = (id, sheet) => ({ id, barcode: id, targetId: 'box-82', boxWork: { group: '', sheet,
      measurement: { height: 100, width: 70, rigid: false, shape: { kind: 'rectangle' } } } });
    const panel = new Element('main'), data = { boxes: { 'box-82': { title: 'Mujeres' } }, catalogRecords: [record('A', '224'), record('B', '')] };
    const ids = new Set(['A', 'B']);
    const cleanup = renderAlbumWorkspace({ panel, data, boxId: 'box-82', selectedIds: { all: ids, filtered: ids },
      getVersion: () => 1, getData: () => data, persist: async () => {}, onBack() {}, onStatus() {} });
    const first = all(panel).find(n => n.attributes['aria-label'] === 'Primera hoja');
    const scope = all(panel).find(n => n.attributes['aria-label'] === 'Fotos que se van a distribuir');
    const rotate = all(panel).find(n => n.type === 'checkbox');
    const printIndex = all(panel).find(n => n.attributes['aria-label'] === 'Imprimir índice');
    assert.equal(printIndex.checked, false);
    assert.equal(scope.value, 'unassigned');
    assert.equal(first.value, '1');
    assert.deepEqual(workers[0].message.photos.map(p => p.id), ['B']);
    const plan = { sheets: [{ number: 1, boxNumber: '82', boxTheme: 'Mujeres', group: '', placements: [] }], count: 0, omitted: [] };
    workers[0].onmessage({ data: { plan } });
    assert(all(panel).some(n => n.textContent === 'Numeración impresa: 1 a 1.'));
    assert(all(panel).some(n => n.attributes['aria-label'] === 'Hoja 1'));
    first.value = '7'; first.oninput(); rotate.onchange();
    assert.equal(first.value, '7');
    workers.at(-1).onmessage({ data: { plan } });
    assert(all(panel).some(n => n.textContent === 'Numeración impresa: 7 a 7.'));
    scope.value = 'all'; scope.onchange();
    assert.equal(first.value, '7');
    assert.equal(workers.at(-1).message.photos.length, 2);
    workers.at(-1).onmessage({ data: { plan } });
    first.value = ''; first.oninput();
    assert.equal(all(panel).find(n => n.textContent === 'Descargar PDF').disabled, true);
    cleanup();
    assert.equal(data.catalogRecords[0].boxWork.sheet, '224');
  } finally {
    for (const [key, value] of Object.entries(previous)) if (value === undefined) delete globalThis[key]; else globalThis[key] = value;
  }
});
