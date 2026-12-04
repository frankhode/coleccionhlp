import { albumPhotos, assignAlbumLocations } from './inventory-model.js';
import { boxNumber } from './box-catalog-model.js';
import { PAGE, cutSegments, guidePoints } from './album-layout.js';
const el = (tag, value, cls) => { const n = document.createElement(tag); if (value != null) n.textContent = value; if (cls) n.className = cls; return n; };
const button = (label, action, cls = '') => { const n = el('button', label, cls); n.type = 'button'; n.onclick = action; return n; };
const svgNode = (tag, attributes) => { const n = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [key, value] of Object.entries(attributes)) n.setAttribute(key, value); return n; };
export function renderAlbumWorkspace({ panel, data, boxId, selectedIds, getVersion, persist, getData, onBack, onStatus }) {
  const photos = albumPhotos(data.catalogRecords.filter(r => selectedIds.all.has(r.id)), boxId, data.boxes[boxId]);
  let version = getVersion(); let worker = null, disposed = false, plan = null;
  panel.replaceChildren(); panel.classList.remove('bc-quick-active');
  const heading = el('div', null, 'bc-editor-head'); heading.append(el('h2', 'Preparar hojas de álbum'), button('Volver a la carga', onBack)); panel.append(heading);
  const settings = el('div', null, 'bc-album-settings'), scopeLabel = el('label', 'Fotos que se van a distribuir'), scope = el('select'); scope.setAttribute('aria-label', 'Fotos que se van a distribuir');
  scope.append(new Option(`Toda la caja (${photos.length})`, 'all'));
  if (selectedIds.filtered.size !== selectedIds.all.size) scope.append(new Option(`Selección filtrada (${selectedIds.filtered.size})`, 'filtered'));
  scope.append(new Option('Sin hoja asignada', 'unassigned'));
  for (const group of [...new Set(photos.map(p => p.group))].sort((a, b) => a.localeCompare(b, 'es'))) scope.append(new Option(`Grupo: ${group || 'Sin grupo'}`, 'group:' + group));
  if (selectedIds.filtered.size !== selectedIds.all.size) scope.value = 'filtered';
  else if (data.catalogRecords.some(r => selectedIds.all.has(r.id) && r.boxWork?.sheet)) scope.value = 'unassigned';
  scopeLabel.append(scope); settings.append(scopeLabel);
  const options = el('div', null, 'bc-album-options');
  function check(label, checked) { const wrap = el('label', null, 'bc-check'), input = el('input'); input.type = 'checkbox'; input.checked = checked; wrap.append(input, el('span', label)); options.append(wrap); return input; }
  const rotate = check('Permitir giros de 90°', true), assign = check('Registrar hoja y posición en las fichas', true), overwrite = check('Actualizar ubicaciones existentes', false);
  const printIndex = check('Imprimir índice', false);
  printIndex.setAttribute('aria-label', 'Imprimir índice');
  settings.append(el('p', 'Si activás «Imprimir índice», se agrega al final del PDF, ordenado por barcode y con el número de hoja correspondiente.', 'bc-hint'));
  const firstLabel = el('label', 'Número que se imprimirá en la primera hoja'), first = el('input'); first.type = 'number'; first.min = '1'; first.max = '99999'; first.value = '1'; first.setAttribute('aria-label', 'Primera hoja'); firstLabel.append(first); options.append(firstLabel);
  const numbering = el('p', '', 'bc-album-summary'); numbering.setAttribute('role', 'status');
  settings.append(options, numbering, el('p', 'La numeración empieza en 1. Solo cambia si editás «Primera hoja»; las ubicaciones guardadas no la adelantan.', 'bc-hint'), el('p', 'A4 vertical · Margen de encuadernación: 25 mm · Separación: 3 mm · Imprimir al 100%, sin ajustar.', 'bc-hint')); panel.append(settings);
  const summary = el('p', 'Distribuyendo las fotos…', 'bc-album-summary'), errors = el('p', '', 'bc-error'), preview = el('div', null, 'bc-album-preview'), omitted = el('details', null, 'bc-album-omitted'); errors.setAttribute('role', 'alert');
  const save = button('Descargar PDF', () => savePdf(), 'bc-primary'); save.disabled = true;
  panel.append(summary, errors, save, preview, omitted);
  function updateNumbering() {
    const start = Number(first.value), valid = Number.isInteger(start) && start >= 1 && start <= 99999;
    if (!valid) numbering.textContent = 'Ingresá un número inicial entero entre 1 y 99999.';
    else if (!plan?.sheets.length) numbering.textContent = `La primera hoja del PDF llevará el número ${start}.`;
    else {
      const last = Math.max(...plan.sheets.map(sheet => sheet.number)) + start - 1;
      const groups = new Set(plan.sheets.map(sheet => JSON.stringify([sheet.boxNumber, sheet.group])));
      numbering.textContent = `Numeración impresa: ${start} a ${last}.${groups.size > 1 ? ' La secuencia se reinicia en cada grupo.' : ''}`;
    }
    save.disabled = !valid || !plan?.sheets.length;
    first.setAttribute('aria-invalid', String(!valid));
    numbering.classList.toggle('bc-error', !valid);
    return valid;
  }
  function chosenPhotos() {
    if (scope.value === 'filtered') return photos.filter(p => selectedIds.filtered.has(p.id));
    if (scope.value === 'unassigned') return photos.filter(p => !data.catalogRecords.find(r => r.id === p.id)?.boxWork?.sheet);
    if (scope.value.startsWith('group:')) return photos.filter(p => p.group === scope.value.slice(6));
    return photos;
  }
  function paintPreview(limit = 12) {
    preview.replaceChildren(); if (!plan || !updateNumbering()) return;
    for (const sheet of plan.sheets.slice(0, limit)) {
      const figure = el('figure'), svg = svgNode('svg', { viewBox: '0 0 210 297', role: 'img', 'aria-label': `Hoja ${sheet.number + Number(first.value || 1) - 1}` });
      svg.append(svgNode('rect', { x: 0, y: 0, width: 210, height: 297, fill: 'white' }));
      const title = svgNode('text', { x: PAGE.left, y: 11, 'font-size': 3.3, fill: '#21494b' }); title.textContent = `Caja ${sheet.boxNumber} · ${sheet.group || sheet.boxTheme} · Hoja ${sheet.number + Number(first.value || 1) - 1}`; svg.append(title);
      for (const p of sheet.placements) {
        if (['oval', 'circle'].includes(p.photo.shape?.kind)) svg.append(svgNode('ellipse', { cx: p.x + p.width / 2, cy: p.y + p.height / 2, rx: p.width / 2, ry: p.height / 2, fill: '#f2f6f5', stroke: '#a4bcb7', 'stroke-width': .2 }));
        else svg.append(svgNode('polygon', { points: guidePoints(p).map(v => `${v.x},${v.y}`).join(' '), fill: '#f2f6f5', stroke: '#a4bcb7', 'stroke-width': .2 }));
        for (const [x1, y1, x2, y2] of cutSegments(p)) svg.append(svgNode('line', { x1, y1, x2, y2, stroke: '#234548', 'stroke-width': .5 }));
        for (const [value, y] of [[`${p.photo.height.toLocaleString('es-AR')} × ${p.photo.width.toLocaleString('es-AR')} mm`, p.y + p.height / 2], [p.photo.barcode, p.y + p.height + 5]]) {
          const label = svgNode('text', { x: p.x + p.width / 2, y, 'font-size': 3.5, 'text-anchor': 'middle', fill: '#52736d' }); label.textContent = value; svg.append(label);
        }
      }
      if (sheet.rigidNote) { const note = svgNode('text', { x: 25, y: sheet.referenceOnly ? 28 : 285, 'font-size': 3, fill: '#21494b' }); note.textContent = `Excluidas por soporte rígido: ${sheet.rigidNote.count}`; svg.append(note); }
      figure.append(svg, el('figcaption', `Hoja ${sheet.number + Number(first.value || 1) - 1} · ${sheet.placements.length} fotos`)); preview.append(figure);
    }
    if (plan.sheets.length > limit) preview.append(button(`Ver las ${plan.sheets.length} hojas`, () => paintPreview(plan.sheets.length)));
  }
  function generate() {
    worker?.terminate(); plan = null; save.disabled = true; errors.textContent = ''; preview.replaceChildren(); omitted.replaceChildren(); summary.textContent = 'Distribuyendo las fotos…';
    const selected = chosenPhotos();
    worker = new Worker(new URL('./album-worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data: result }) => {
      if (disposed) return;
      if (result.error) { errors.textContent = result.error; summary.textContent = 'No se pudieron preparar las hojas.'; return; }
      plan = result.plan; summary.textContent = `${plan.sheets.length} ${plan.sheets.length === 1 ? 'hoja' : 'hojas'} · ${plan.count} ${plan.count === 1 ? 'foto incluida' : 'fotos incluidas'} · ${plan.omitted.length} excluidas`;
      updateNumbering();
      omitted.append(el('summary', `Revisar excluidas (${plan.omitted.length})`));
      const list = el('ul'); for (const { photo, reason } of plan.omitted) list.append(el('li', `${photo.barcode}: ${reason}`)); omitted.append(list);
      if (plan.omitted.some(o => o.photo.rigid)) omitted.append(el('p', 'Las excluidas por soporte rígido también figuran con sus códigos en el PDF.'));
      paintPreview(); worker.terminate(); worker = null;
    };
    worker.onerror = () => { if (!disposed) { errors.textContent = 'No se pudo preparar la distribución. Recargá HLP para volver a intentarlo.'; summary.textContent = 'Error al preparar las hojas.'; } };
    worker.postMessage({ photos: selected, rotate: rotate.checked });
  }
  async function savePdf() {
    if (!plan || save.disabled) return;
    save.disabled = true; errors.textContent = '';
    try {
      const start = Number(first.value);
      if (!Number.isInteger(start) || start < 1 || start > 99999) throw new Error('La primera hoja debe ser un número entre 1 y 99999.');
      let next;
      if (assign.checked) {
        if (getVersion() !== version) throw new Error('El inventario cambió. Volvé a preparar las hojas antes de asignar ubicaciones.');
        next = assignAlbumLocations(getData(), plan, start, overwrite.checked);
      }
      const includeIndex = printIndex.checked;
      const { renderAlbumPdf, albumFilename } = await import('./album-pdf.js?v=20261204-index');
      const doc = renderAlbumPdf(plan, { startSheet: start, includeIndex }), blob = doc.output('blob');
      if (next) { await persist(next, `Hojas de álbum · Caja ${boxNumber(boxId)}`); version = getVersion(); }
      const url = URL.createObjectURL(blob), a = el('a'); a.href = url; a.download = albumFilename(plan, start, includeIndex); a.click(); setTimeout(() => URL.revokeObjectURL(url), 30000);
      onStatus(next ? `PDF descargado desde la hoja ${start}. Hoja y posición registradas; la guarda física sigue pendiente de confirmar.` : `PDF descargado desde la hoja ${start}.`);
    } catch (error) { errors.textContent = error.message; }
    finally { updateNumbering(); }
  }
  scope.onchange = generate; rotate.onchange = generate; first.oninput = () => { updateNumbering(); paintPreview(); }; updateNumbering(); generate();
  return () => { disposed = true; worker?.terminate(); };
}
