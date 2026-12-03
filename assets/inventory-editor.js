import { quickValues } from './inventory-model.js';
const el = (tag, value, cls) => { const n = document.createElement(tag); if (value != null) n.textContent = value; if (cls) n.className = cls; return n; };
const button = (label, action, cls = '') => { const n = el('button', label, cls); n.type = 'button'; n.onclick = action; return n; };
export function renderInventoryEditor({ panel, record, group, last, keepMeasures, keepCreator, setKeepMeasures, setKeepCreator, onChange, onSave, onNew, onDetails, onRead, onDiscard, authors }) {
  const values = quickValues(record, group), fields = new Map();
  if (!record && last) {
    if (keepMeasures) for (const key of ['height', 'width', 'shapeKind', 'rigid', 'top', 'bottom', 'left', 'right', 'diagonal']) values[key] = last[key];
    if (keepCreator) values.creator = last.creator;
  }
  let editedData = false;
  panel.replaceChildren(); panel.classList.add('bc-quick-active');
  const head = el('div', null, 'bc-quick-head');
  head.append(el('h2', record ? values.barcode : 'Nueva fotografía'), button('Datos ampliados', onDetails, 'bc-quiet'));
  panel.append(head);
  const form = el('form', null, 'bc-quick-form'); form.onsubmit = event => { event.preventDefault(); onSave(); }; panel.append(form);
  function field(parent, name, label, options = {}) {
    const wrap = el('label', null, `bc-q-field${options.cls ? ' ' + options.cls : ''}`); wrap.append(el('span', label));
    const input = el(options.multiline ? 'textarea' : options.select ? 'select' : 'input');
    input.setAttribute('aria-label', label); input.name = name;
    if (options.select) for (const [value, title] of options.select) input.append(new Option(title, value));
    input.value = values[name] ?? '';
    if (options.placeholder) input.placeholder = options.placeholder;
    if (options.decimal) { input.inputMode = 'decimal'; input.autocomplete = 'off'; }
    if (options.multiline) input.rows = 6;
    input.addEventListener(options.select ? 'change' : 'input', () => {
      values[name] = input.value; if (name !== 'barcode') editedData = true;
      onChange(); if (name === 'shapeKind') updateShape();
    });
    input.addEventListener('keydown', async event => {
      if (event.key !== 'Enter' || event.ctrlKey || event.metaKey || options.multiline || event.isComposing) return;
      event.preventDefault();
      if (name === 'barcode') { const opened = await onRead(values.barcode, editedData); if (!opened) focusMeasures(); return; }
      const next = [...fields.values()].filter(n => !n.disabled && !n.readOnly && !n.closest('[hidden]'));
      const index = next.indexOf(input); next[index + 1]?.focus(); next[index + 1]?.select?.();
    });
    fields.set(name, input); wrap.append(input); parent.append(wrap); return input;
  }
  const identity = el('div', null, 'bc-q-identity');
  const code = field(identity, 'barcode', 'Barcode', { placeholder: 'Leer código y Enter', cls: 'bc-q-barcode' });
  code.autocomplete = 'off'; code.spellcheck = false; code.readOnly = !!record;
  code.addEventListener('keydown', async event => {
    if (event.key === 'Tab' && !event.shiftKey && !record && values.barcode.trim()) {
      // Read a scanner configured with a trailing Tab as well as one configured with Enter.
      event.preventDefault(); if (!(await onRead(values.barcode, editedData))) focusMeasures();
    }
  });
  field(identity, 'group', 'Grupo (opcional)', { placeholder: 'Se mantiene para la siguiente foto' }); form.append(identity);
  const columns = el('div', null, 'bc-q-columns'), physical = el('section', null, 'bc-q-physical'), basic = el('section', null, 'bc-q-description');
  physical.append(el('h3', 'Medidas para la guarda'));
  const shapeRow = el('div', null, 'bc-q-shape');
  field(shapeRow, 'shapeKind', 'Forma', { select: [['rectangle', 'Rectángulo'], ['oval', 'Óvalo'], ['circle', 'Círculo'], ['quadrilateral', 'Lados desparejos']] });
  physical.append(shapeRow);
  const dimensions = el('div', null, 'bc-q-dimensions'), height = field(dimensions, 'height', 'Alto · mm', { decimal: true }), width = field(dimensions, 'width', 'Ancho · mm', { decimal: true }); physical.append(dimensions);
  const irregular = el('div', null, 'bc-q-irregular');
  for (const [key, label] of [['top', 'Ancho superior · mm'], ['bottom', 'Ancho inferior · mm'], ['left', 'Alto izquierdo · mm'], ['right', 'Alto derecho · mm'], ['diagonal', 'Diagonal · mm']]) field(irregular, key, label, { decimal: true });
  physical.append(irregular);
  const rigidLabel = el('label', null, 'bc-check'), rigid = el('input'); rigid.type = 'checkbox'; rigid.checked = values.rigid;
  rigid.onchange = () => { values.rigid = rigid.checked; editedData = true; onChange(); }; rigidLabel.append(rigid, el('span', 'Soporte rígido · excluir de ranuras')); physical.append(rigidLabel);
  function updateShape() {
    const kind = values.shapeKind;
    dimensions.hidden = kind === 'quadrilateral'; irregular.hidden = kind !== 'quadrilateral';
    height.closest('label').hidden = kind === 'circle';
    width.setAttribute('aria-label', kind === 'circle' ? 'Diámetro · mm' : 'Ancho · mm'); width.previousElementSibling.textContent = kind === 'circle' ? 'Diámetro · mm' : 'Ancho · mm';
  }
  updateShape();
  function focusMeasures() { const name = values.shapeKind === 'quadrilateral' ? 'top' : values.shapeKind === 'circle' ? 'width' : 'height'; fields.get(name).focus(); fields.get(name).select(); }
  const repeat = button('Repetir medidas anteriores · Alt+M', () => repeatMeasures(), 'bc-repeat'); repeat.disabled = !last; physical.append(repeat);
  function repeatMeasures() {
    if (!last) return;
    for (const key of ['height', 'width', 'shapeKind', 'top', 'bottom', 'left', 'right', 'diagonal']) { values[key] = last[key]; fields.get(key).value = last[key] ?? ''; }
    values.rigid = !!last.rigid; rigid.checked = values.rigid; editedData = true; updateShape(); onChange();
    fields.get('creator')?.focus();
  }
  basic.append(el('h3', 'Primera descripción'));
  const author = field(basic, 'creator', 'Autor / estudio', { placeholder: 'Opcional · buscar o escribir' }); author.setAttribute('list', 'bc-quick-authors');
  const datalist = el('datalist'); datalist.id = 'bc-quick-authors'; for (const value of authors) datalist.append(new Option(value)); basic.append(datalist);
  field(basic, 'date', 'Fecha', { placeholder: '1905 · ca. 1905 · 1900–1910 · en blanco si se desconoce' });
  field(basic, 'transcription', 'Texto · transcripción literal', { multiline: true, placeholder: 'Conservá la grafía y los saltos de línea.' });
  columns.append(physical, basic); form.append(columns);
  const prefs = el('div', null, 'bc-q-prefs');
  function preference(label, checked, action) { const wrap = el('label', null, 'bc-check'), input = el('input'); input.type = 'checkbox'; input.checked = checked; input.onchange = () => action(input.checked); wrap.append(input, el('span', label)); prefs.append(wrap); }
  preference('Mantener medidas para las siguientes', keepMeasures, setKeepMeasures);
  preference('Mantener autor para las siguientes', keepCreator, setKeepCreator); form.append(prefs);
  const controls = el('div', null, 'bc-q-controls'); controls.append(button('Guardar y nueva', onNew, 'bc-primary'), button('Guardar', onSave), button('Descartar cambios', onDiscard, 'bc-quiet'));
  form.append(controls, el('p', 'Tab: siguiente campo · Ctrl+Enter: guardar y nueva · Autor, fecha y texto pueden quedar vacíos.', 'bc-hint'));
  if (last) panel.append(el('p', `Última guardada: ${last.barcode}${last.height && last.width ? ` · ${last.height} × ${last.width} mm` : ''}${last.creator ? ` · ${last.creator}` : ''}`, 'bc-last-saved'));
  if (!record) code.focus(); else focusMeasures();
  return { values, get editedData() { return editedData; }, focusCode() { code.focus(); }, repeatMeasures, setSaved() { code.readOnly = true; } };
}
