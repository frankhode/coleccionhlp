import { entryFields, entryField, entryValue, findEntry, saveEntryField } from './field-entry-model.js?v=20261217-caja82';
import { recordBarcode, boxNumber } from './box-catalog-model.js';
import { quickValues } from './inventory-model.js?v=20261217-caja82';

const el = (tag, text, cls) => { const n = document.createElement(tag); if (text != null) n.textContent = text; if (cls) n.className = cls; return n; };
function button(label, action, cls = '') { const n = el('button', label, cls); n.type = 'button'; n.onclick = action; return n; }
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const display = value => value == null || value === '' || Array.isArray(value) && !value.length ? 'Sin consignar'
  : typeof value === 'boolean' ? value ? 'Sí' : 'No' : Array.isArray(value) ? value.join('\n')
  : typeof value === 'object' ? `${value.height} × ${value.width} mm` : String(value);

export function openFieldEntry({ workspace, onClose = () => {} }) {
  if (document.querySelector('#hlp-field-entry')) return;
  const previousFocus = document.activeElement, data = () => workspace.value.state.data;
  const dialog = el('dialog', null, 'fe-dialog'); dialog.id = 'hlp-field-entry'; dialog.setAttribute('aria-labelledby', 'fe-title');
  const header = el('header', null, 'fe-header'), heading = el('div');
  const title = el('h1', 'Carga por campo'); title.id = 'fe-title';
  heading.append(el('span', 'COLECCIÓN HLP', 'fe-eyebrow'), title);
  header.append(heading, button('Cerrar', close));
  const intro = el('p', 'Elegí un campo y leé el barcode. Cada guardado se aplica solo a ese ítem.', 'fe-intro');
  const status = el('p', 'Listo para leer un barcode.', 'fe-status'); status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
  const controls = el('section', null, 'fe-controls');
  const searchLabel = el('label', 'Buscar campo'), search = el('input'); search.type = 'search'; search.placeholder = 'Autor, fecha, formato…'; searchLabel.append(search);
  const fieldLabel = el('label', 'Campo a cargar'), select = el('select'); select.id = 'fe-field'; fieldLabel.append(select);
  const keepLabel = el('label', null, 'fe-check'), keep = el('input'); keep.type = 'checkbox';
  keepLabel.append(keep, el('span', 'Repetir el último valor en el siguiente barcode'));
  controls.append(searchLabel, fieldLabel, keepLabel);
  const barcodeForm = el('form', null, 'fe-barcode-form'), barcodeLabel = el('label', 'Barcode'), barcode = el('input');
  barcode.id = 'fe-barcode'; barcode.autocomplete = 'off'; barcode.spellcheck = false; barcode.placeholder = 'Leer o escribir y Enter'; barcode.required = true;
  barcodeLabel.append(barcode);
  const read = el('button', 'Buscar'); read.type = 'submit';
  const another = button('Otro barcode', () => { if (discard()) reset(); }); another.hidden = true;
  barcodeForm.append(barcodeLabel, read, another);
  const panel = el('section', null, 'fe-panel'); panel.hidden = true;
  const footer = el('p', 'Los cambios se guardan en el borrador de este navegador. Al terminar, usá «Publicar cambios».', 'fe-footer');
  dialog.append(header, intro, controls, barcodeForm, status, panel, footer); document.body.append(dialog);
  let selected = 'creator', loaded = null, loadedVersion = null, loadedCode = '', busy = false, readEditor = null, initialValue, retained;
  const say = (text, error = false) => { status.textContent = text; status.classList.toggle('fe-error', error); };
  const dirty = () => loaded && readEditor && !same(readEditor(), initialValue);
  function discard() { return !dirty() || window.confirm('¿Descartar el valor sin guardar de este barcode?'); }
  function setBusy(value) {
    busy = value; dialog.setAttribute('aria-busy', String(value));
    for (const node of dialog.querySelectorAll('button,input,select,textarea')) node.disabled = value;
    read.disabled = value || !!loaded;
  }
  function fillFields() {
    const query = search.value.trim().toLocaleLowerCase('es');
    select.replaceChildren(); let currentGroup, options;
    for (const field of entryFields) {
      if (field.key !== selected && query && !`${field.label} ${field.group}`.toLocaleLowerCase('es').includes(query)) continue;
      if (field.group !== currentGroup) { currentGroup = field.group; options = el('optgroup'); options.label = currentGroup; select.append(options); }
      options.append(new Option(field.label, field.key));
    }
    select.value = selected;
  }
  search.oninput = fillFields;
  select.onchange = () => {
    const next = select.value; select.value = selected;
    if (!discard()) return;
    selected = next; retained = undefined; fillFields();
    if (loaded) renderEditor(); else barcode.focus();
  };
  keep.onchange = () => { if (!keep.checked) retained = undefined; };
  function reset() {
    loaded = null; loadedCode = ''; readEditor = null; panel.replaceChildren(); panel.hidden = true;
    barcode.value = ''; barcode.readOnly = false; read.disabled = false; another.hidden = true; barcode.focus();
  }
  function load() {
    if (busy || loaded) return;
    try {
      loaded = findEntry(data(), barcode.value); loadedVersion = workspace.value.state.version;
      loadedCode = recordBarcode(loaded.record); barcode.value = loadedCode; barcode.readOnly = true; read.disabled = true; another.hidden = false;
      renderEditor(); say(loaded.isNew ? 'Ítem de Aleph encontrado. El valor se guardará en su ficha individual de HLP.' : 'Barcode encontrado. Revisá el valor y guardá.');
    } catch (error) { loaded = null; say(error.message, true); barcode.focus(); barcode.select(); }
  }
  barcodeForm.onsubmit = event => { event.preventDefault(); load(); };
  barcode.onkeydown = event => {
    if (event.key === 'Tab' && !event.shiftKey && !loaded && barcode.value.trim()) { event.preventDefault(); load(); }
  };
  function renderEditor() {
    panel.replaceChildren(); panel.hidden = false;
    const record = loaded.record, field = entryField(selected), current = entryValue(record, selected);
    const identity = el('div', null, 'fe-identity');
    identity.append(el('h2', loadedCode), el('p', record.title || 'Sin título'));
    const target = record.boxWork?.boxId || record.targetId;
    const box = data().boxes[target], container = data().containers?.find(c => c.id === target);
    identity.append(el('small', box ? `Caja ${boxNumber(target)} · ${box.title || 'Sin título'}` : container?.title || target || 'Sin ubicación asignada'));
    const currentBox = el('div', null, 'fe-current'); currentBox.append(el('strong', `Valor actual · ${field.label}`), el('p', display(current)));
    panel.append(identity, currentBox);
    const form = el('form', null, 'fe-value-form'); form.onsubmit = event => { event.preventDefault(); save(true); };
    const label = el('label', field.label), inputId = 'fe-value';
    const raw = field.type === 'measurement' ? quickValues(record) : field.type === 'terms' ? current || [] : field.type === 'boolean' ? !!current : current ?? '';
    const value = keep.checked && retained !== undefined ? structuredClone(retained) : raw;
    let focus;
    if (field.type === 'measurement') {
      const grid = el('div', null, 'fe-measures'), inputs = new Map();
      for (const [key, caption] of [['shapeKind', 'Forma'], ['height', 'Alto · mm'], ['width', 'Ancho / diámetro · mm'],
        ['top', 'Ancho superior · mm'], ['bottom', 'Ancho inferior · mm'], ['left', 'Alto izquierdo · mm'], ['right', 'Alto derecho · mm'], ['diagonal', 'Diagonal · mm']]) {
        const wrap = el('label', caption), input = el(key === 'shapeKind' ? 'select' : 'input');
        if (key === 'shapeKind') for (const [v, title] of [['rectangle', 'Rectángulo'], ['oval', 'Óvalo'], ['circle', 'Círculo'], ['quadrilateral', 'Lados desparejos']]) input.append(new Option(title, v));
        else input.inputMode = 'decimal';
        input.value = value[key] ?? ''; input.name = key; wrap.append(input); grid.append(wrap); inputs.set(key, input);
      }
      function shape() {
        const kind = inputs.get('shapeKind').value;
        for (const [key, input] of inputs) input.parentElement.hidden = key === 'shapeKind' ? false
          : ['top', 'bottom', 'left', 'right', 'diagonal'].includes(key) ? kind !== 'quadrilateral'
          : kind === 'quadrilateral' || key === 'height' && kind === 'circle';
      }
      inputs.get('shapeKind').onchange = shape; shape();
      readEditor = () => Object.fromEntries([...inputs].map(([key, input]) => [key, input.value]));
      form.append(el('p', 'Medidas físicas en milímetros. El tipo de soporte se carga en su propio campo.', 'fe-hint'), grid); focus = inputs.get('shapeKind');
    } else {
      const input = el(field.type === 'select' ? 'select' : ['terms', 'multiline'].includes(field.type) ? 'textarea' : 'input');
      input.id = inputId; label.htmlFor = inputId;
      if (field.type === 'select') {
        if (!field.options.some(([v]) => v === value)) input.append(new Option(value || 'Sin consignar', value));
        for (const [v, caption] of field.options) input.append(new Option(caption, v));
      }
      if (field.type === 'boolean') { input.type = 'checkbox'; input.checked = value; label.className = 'fe-check'; }
      else input.value = field.type === 'terms' ? value.join('\n') : value;
      if (input.tagName === 'TEXTAREA') input.rows = 5;
      if (field.type === 'year') { input.inputMode = 'numeric'; input.maxLength = 4; }
      if (field.placeholder) input.placeholder = field.placeholder;
      if (field.type === 'text') {
        const suggestions = [...new Set((data().catalogRecords || []).map(r => entryValue(r, selected)).filter(v => typeof v === 'string' && v.trim()))].sort((a, b) => a.localeCompare(b, 'es'));
        const list = el('datalist'); list.id = 'fe-suggestions'; for (const v of suggestions) list.append(new Option(v));
        input.setAttribute('list', list.id); form.append(list);
      }
      readEditor = () => field.type === 'boolean' ? input.checked : field.type === 'terms' ? input.value.split('\n').map(v => v.trim()).filter(Boolean) : input.value;
      label.append(input); form.append(label); focus = input;
      if (field.type === 'terms') form.append(el('p', 'Un término por línea. Al guardar se reemplaza la lista de este ítem.', 'fe-hint'));
    }
    initialValue = field.type === 'measurement' ? Object.fromEntries(['shapeKind', 'height', 'width', 'top', 'bottom', 'left', 'right', 'diagonal'].map(key => [key, raw[key] ?? ''])) : structuredClone(raw);
    // Read the rendered initial value so unchanged selects and measurement key order compare consistently.
    if (!(keep.checked && retained !== undefined)) initialValue = structuredClone(readEditor());
    if (keep.checked && retained !== undefined) form.append(el('p', 'Se propone el último valor guardado. Revisalo antes de aplicar.', 'fe-hint'));
    const actions = el('div', null, 'fe-actions');
    const next = el('button', 'Guardar y siguiente', 'fe-primary'); next.type = 'submit';
    actions.append(next, button('Guardar', () => save(false)), button('Descartar cambios', () => { if (discard()) { retained = undefined; renderEditor(); } }));
    form.append(actions, el('p', 'Enter: guardar y siguiente · Ctrl+Enter: guardar desde cualquier campo · En textos, Enter agrega una línea.', 'fe-hint'));
    panel.append(form); focus.focus(); if (focus.type !== 'checkbox') focus.select?.();
  }
  async function save(nextBarcode) {
    if (busy || !loaded || !readEditor) return;
    const value = readEditor(), field = entryField(selected), oldCode = loadedCode;
    setBusy(true);
    try {
      if (workspace.value.state.version !== loadedVersion) throw new Error('El borrador cambió desde que abriste la ficha. Volvé a leer el barcode antes de guardar.');
      const result = saveEntryField(data(), { barcode: oldCode, field: selected, value, expectedId: loaded.record.id || null }, workspace.actor.name, workspace.value.assets);
      await workspace.saveTree(result.data, loadedVersion, `Carga por campo: ${oldCode} · ${field.label}`);
      window.dispatchEvent(new CustomEvent('hlp:tree-change', { detail: workspace.value.state }));
      retained = keep.checked ? structuredClone(value) : undefined;
      if (nextBarcode) reset();
      else { loaded = { record: result.record, isNew: false }; loadedCode = recordBarcode(result.record); loadedVersion = workspace.value.state.version; barcode.value = loadedCode; renderEditor(); }
      say(`Guardado ${oldCode} · ${field.label}. ${nextBarcode ? 'Leé el siguiente barcode.' : 'Valor guardado en el borrador.'}`);
    } catch (error) { say(error.message, true); }
    finally { setBusy(false); if (nextBarcode && !loaded) barcode.focus(); }
  }
  function beforeUnload(event) { if (dirty()) { event.preventDefault(); event.returnValue = ''; } }
  function close() {
    if (busy || !discard()) return;
    window.removeEventListener('beforeunload', beforeUnload); dialog.close(); dialog.remove(); onClose(); previousFocus?.focus();
  }
  dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
  dialog.addEventListener('keydown', event => {
    if (event.isComposing) return;
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') { event.preventDefault(); save(true); }
  });
  window.addEventListener('beforeunload', beforeUnload);
  fillFields(); dialog.showModal(); barcode.focus();
}
