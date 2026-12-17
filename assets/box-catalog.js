import {openMeasurementSync,applySharedMeasurements} from './measurement-sync.js?v=20261217-unify';
import { renderInventoryEditor } from './inventory-editor.js';
import { saveQuickInventory, barcodeMatch, linkBoxParent, boxParentSys } from './inventory-model.js?v=20261217-caja82';
import { renderAlbumWorkspace } from './album-workspace.js?v=20261204-index';
import { barcodeKey, boxNumber, recordBarcode, boxRecords, readMeasurements, planMeasurementImport, applyMeasurementImport, upsertBoxRecord, linkedAssets, summarizeBox, summaryText, recordsCsv, shapeNames } from './box-catalog-model.js';

const el = (tag, content, className) => { const n = document.createElement(tag); if (content != null) n.textContent = content; if (className) n.className = className; return n; };
function button(label, action, className = '') { const n = el('button', label, className); n.type = 'button'; n.onclick = action; return n; }
function download(content, name, type) {
  const url = URL.createObjectURL(new Blob([content], { type })), a = el('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 30000);
}
const splitTerms = value => value.split('\n').map(s => s.trim()).filter(Boolean);

export function openBoxCatalog({ workspace, api, localImages, initialBox = '', onClose = () => {} }) {
  if (document.querySelector('#hlp-box-catalog')) return;
  const previousFocus = document.activeElement;
  const dialog = el('dialog', null, 'bc-dialog'); dialog.id = 'hlp-box-catalog'; dialog.setAttribute('aria-labelledby', 'bc-title');
  const shell = el('section', null, 'bc-shell'), header = el('header', null, 'bc-header'), heading = el('div');
  const title = el('h1', 'Inventario y álbumes'); title.id = 'bc-title';
  heading.append(el('span', 'COLECCIÓN HLP · MESA DE TRABAJO', 'bc-eyebrow'), title);
  const status = el('p', 'HLP guarda la catalogación. Usá «Unificar con Medidas» para cotejar las medidas y «Publicar cambios» al terminar.', 'bc-status'); status.setAttribute('role', 'status');
  header.append(heading, button('Cerrar', () => close(), 'bc-quiet'));
  const toolbar = el('div', null, 'bc-toolbar'), boxLabel = el('label', 'Caja', 'bc-box-label'), boxSelect = el('select'); boxSelect.id = 'bc-box'; boxLabel.htmlFor = boxSelect.id;
  boxSelect.append(new Option('Elegir una caja…', ''));
  const data = () => workspace.value.state.data;
  for (const [id, box] of Object.entries(data().boxes).sort(([a], [b]) => boxNumber(a).localeCompare(boxNumber(b), 'es', { numeric: true }))) boxSelect.append(new Option(`Caja ${boxNumber(id)} · ${box.title || 'Sin título'}`, id));
  let boxId = data().boxes[initialBox] ? initialBox : '';
  boxSelect.value = boxId;
  const importButton = button('Importar medidas', () => chooseImport());
  const measuresLink = el('a', 'Abrir Medidas'); measuresLink.href = 'https://fototeca-medidas.frankhode.chatgpt.site/'; measuresLink.target = '_blank'; measuresLink.rel = 'noopener';
  toolbar.append(boxLabel, boxSelect);
  const counts = el('div', null, 'bc-counts'), actions = el('div', null, 'bc-actions');
  const newButton = button('Nueva foto', async () => { if (await flush()) edit(null); }, 'bc-primary');
  const summaryButton = button('Resumen de caja', async () => { if (await flush()) renderSummary(); });
  const extra = el('details', null, 'bc-extra'), extraSummary = el('summary', 'Más opciones'), extraControls = el('div', null, 'bc-extra-controls'); extra.append(extraSummary, extraControls);
  const albumButton = button('Preparar hojas A4', () => showAlbum());
  const unifyButton=button('Unificar con Medidas',()=>{
    if(!boxId)return;stopMeasurementLink?.();stopMeasurementLink=openMeasurementSync({getData:data,getBoxId:()=>boxId,ensureSaved:flush,onStatus:say,onResult:async(result,context)=>{const merged=applySharedMeasurements(data(),context.boxId,result.photos,{...context,...result,actor:workspace.actor.name});await persist(merged.data,'Unificar medidas por barcode');refreshCounts();refreshList();say(`${merged.synced} medidas cotejadas con Medidas · ${merged.conflicts} diferencias pendientes. Publicá los cambios de HLP al terminar.`);}});
  },'bc-primary');
  actions.append(newButton, albumButton, unifyButton, summaryButton, extra);
  extraControls.append(importButton, measuresLink, button('Exportar fichas CSV', async () => { if (await flush()) download(recordsCsv(filtered()), filename('fichas.csv'), 'text/csv;charset=utf-8'); }), button('Exportar caja JSON', async () => { if (await flush()) download(JSON.stringify({ format: 'hlp-box-catalog', version: 1, exportedAt: new Date().toISOString(), boxId, box: data().boxes[boxId], records: boxRecords(data(), boxId) }, null, 2), filename('caja.json'), 'application/json'); }));
  const parentLabel = el('label', 'SYS Aleph de esta caja'), parentInput = el('input'); parentInput.setAttribute('aria-label', 'SYS Aleph de esta caja'); parentInput.placeholder = 'Vincular cuando el registro esté importado en HLP'; parentLabel.append(parentInput);
  const linkParent = button('Vincular registro de caja y actualizar analíticas', async () => {
    if (!boxId || !(await flush())) return;
    setBusy(true);
    try {
      const next = linkBoxParent(data(), boxId, parentInput.value, api.value.assets, workspace.actor.name);
      await persist(next, `Registro de Aleph de Caja ${boxNumber(boxId)}`);
      say('Registro de caja vinculado. Autor, fecha y texto de cada barcode disponibles como analíticas en HLP.');
    } catch (error) { say(error.message, true); }
    finally { setBusy(false); }
  });
  extraControls.append(parentLabel, linkParent, el('p', 'Un registro bibliográfico para la caja; los barcodes corresponden a sus ítems. Podés relevar antes de tener el SYS.', 'bc-hint'));
  const body = el('div', null, 'bc-body'), sidebar = el('aside', null, 'bc-sidebar'), filters = el('div', null, 'bc-filters');
  const search = el('input'); search.type = 'search'; search.placeholder = 'Barcode, fotógrafo, persona, texto…'; search.setAttribute('aria-label', 'Buscar en esta caja');
  const groupFilter = el('select'); groupFilter.setAttribute('aria-label', 'Filtrar por grupo');
  const pendingFilter = el('select'); pendingFilter.setAttribute('aria-label', 'Filtrar por avance');
  for (const [value, label] of [['all', 'Todas las fichas'], ['description', 'Descripción pendiente'], ['images', 'Sin imágenes vinculadas'], ['digital', 'Digitalización sin revisar'], ['housing', 'Guarda pendiente']]) pendingFilter.append(new Option(label, value));
  filters.append(search, groupFilter, pendingFilter);
  const listLabel = el('p', '', 'bc-list-label'), list = el('div', null, 'bc-record-list');
  sidebar.append(filters, listLabel, list);
  const panel = el('main', null, 'bc-editor'); body.append(sidebar, panel); shell.append(header, status, toolbar, counts, actions, body); dialog.append(shell); document.body.append(dialog);
  let draft = null, dirty = false, busy = false, summaryDirty = false, summaryInput = null, summaryScope = null, currentAsset = 0;
  let stopMeasurementLink=null;
  let mode = 'none', quick = null, quickExistingId = null, currentGroup = '', lastQuick = null, keepMeasures = false, keepCreator = false, albumCleanup = null;
  const sessionGroups = new Map();
  const filename = tail => `hlp-caja-${boxNumber(boxId).replace(/[^\w-]/g, '_')}-${tail}`;
  const say = (message, error = false) => { status.textContent = message; status.classList.toggle('bc-error', error); };
  function setBusy(value) { busy = value; shell.classList.toggle('bc-busy', value); shell.setAttribute('aria-busy', String(value)); for (const node of shell.querySelectorAll('button,input,textarea,select')) node.disabled = value; }
  function changed() { dirty = true; say('Cambios sin guardar · Ctrl+Enter para guardar y seguir.'); }
  async function persist(next, action) {
    await workspace.saveTree(next, workspace.value.state.version, action);
    window.dispatchEvent(new CustomEvent('hlp:tree-change', { detail: workspace.value.state }));
  }
  async function flush() {
    if (busy) return false;
    if (!dirty && !summaryDirty) return true;
    setBusy(true);
    try {
      if (dirty && draft) {
        let next, savedId;
        if (mode === 'quick') {
          const result = saveQuickInventory(data(), boxId, quick.values, quickExistingId, workspace.actor.name, api.value.assets);
          next = result.data; savedId = result.record.id;
        } else { next = upsertBoxRecord(data(), draft, workspace.actor.name); savedId = draft.id; }
        await persist(next, `Inventario de caja: ${mode === 'quick' ? quick.values.barcode : recordBarcode(draft)}`);
        draft = structuredClone(next.catalogRecords.find(r => r.id === savedId)); dirty = false;
        if (mode === 'quick') {
          quickExistingId = draft.id; quick.setSaved(); lastQuick = structuredClone(quick.values);
          currentGroup = quick.values.group; sessionGroups.set(boxId, currentGroup);
        }
      }
      if (summaryDirty && summaryInput) {
        const next = structuredClone(data());
        if (summaryScope === null) next.boxes[boxId].catalogSummary = summaryInput.value;
        else { next.boxes[boxId].catalogSelectionSummaries ||= {}; next.boxes[boxId].catalogSelectionSummaries[summaryScope] = summaryInput.value; }
        await persist(next, `Resumen de Caja ${boxNumber(boxId)}`); summaryDirty = false;
      }
      say('Guardado en el borrador · «Publicar cambios» al terminar la sesión.');
      refreshList(); refreshCounts(); return true;
    } catch (error) { say(error.message, true); return false; }
    finally { setBusy(false); }
  }
  async function close() {
    if (busy) return;
    if (!(await flush()) && !window.confirm('La ficha no se pudo guardar. ¿Cerrar y descartar los cambios de esta pantalla?')) return;
    stopMeasurementLink?.();albumCleanup?.(); dialog.close(); dialog.remove(); onClose(); previousFocus?.focus();
  }
  dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
  dialog.addEventListener('keydown', event => {
    if (mode !== 'quick' || event.isComposing) return;
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') { event.preventDefault(); saveAndNew(); }
    if (event.altKey && event.key.toLowerCase() === 'm') { event.preventDefault(); quick?.repeatMeasures(); }
  });
  function resetEditor() { albumCleanup?.(); albumCleanup = null; panel.classList.remove('bc-quick-active'); quick = null; mode = 'none'; }
  async function saveAndNew() {
    if (busy || !quick) return;
    if (!quick.values.barcode.trim()) { say('Leé el barcode de la foto.', true); quick.focusCode(); return; }
    dirty = true;
    if (await flush()) { refreshGroups(); edit(null); say(`Guardada ${lastQuick.barcode} · lista la siguiente foto.`); }
  }
  function edit(record) {
    resetEditor(); mode = 'quick'; draft = record ? structuredClone(record) : {}; quickExistingId = record?.id || null;
    summaryInput = null; summaryDirty = false; dirty = false; extra.open = false;
    quick = renderInventoryEditor({ panel, record, group: currentGroup, last: lastQuick, keepMeasures, keepCreator,
      setKeepMeasures: value => { keepMeasures = value; }, setKeepCreator: value => { keepCreator = value; },
      authors: [...new Set([...(data().catalogRecords || []).map(r => r.creator), ...(data().bibliographicItems || []).map(r => r.record?.author)].filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es')),
      onChange: changed, onNew: saveAndNew,
      onSave: async () => {
        dirty = true;
        if (await flush()) { refreshGroups(); say(`Guardada ${recordBarcode(draft)}.`); }
      },
      onDetails: async () => {
        if (!quickExistingId && !quick.values.barcode.trim()) { say('Leé primero el barcode para abrir los datos ampliados.', true); quick.focusCode(); return; }
        if (!quickExistingId) dirty = true;
        if (await flush()) editDetailed(draft);
      },
      onRead: async (barcode, editedData) => {
        try {
          const match = barcodeMatch(data(), barcode, boxId);
          if (!match) return false;
          if (editedData && !window.confirm('El barcode ya tiene ficha. ¿Abrirla y descartar lo que escribiste en esta nueva carga?')) return true;
          edit(match); say(`Ficha existente: ${recordBarcode(match)}. Podés completar o corregir los datos.`); return true;
        } catch (error) { say(error.message, true); return true; }
      },
      onDiscard: () => {
        if (dirty && !window.confirm('¿Descartar los cambios sin guardar de esta foto?')) return;
        const saved = quickExistingId ? data().catalogRecords.find(r => r.id === quickExistingId) : null; dirty = false; edit(saved);
      },
    });
    refreshList();
  }
  async function showAlbum() {
    if (!boxId || !(await flush())) return;
    resetEditor(); mode = 'album'; draft = null; summaryInput = null; extra.open = false;
    albumCleanup = renderAlbumWorkspace({ panel, data: structuredClone(data()), boxId,
      selectedIds: { all: new Set(boxRecords(data(), boxId).map(r => r.id)), filtered: new Set(filtered().map(r => r.id)) },
      getVersion: () => workspace.value.state.version, getData: data,
      persist: async (next, action) => { await persist(next, action); refreshCounts(); refreshList(); },
      onBack: () => edit(null), onStatus: say });
  }

  function filtered() {
    const query = search.value.trim().toLocaleLowerCase('es'), group = groupFilter.value, pending = pendingFilter.value;
    return boxRecords(data(), boxId).filter(r => {
      const w = r.boxWork || {}, g = w.group ?? w.measurement?.group ?? '';
      if (group !== '*' && group !== g) return false;
      if (pending === 'description' && r.status === 'complete') return false;
      if (pending === 'images' && linkedAssets(r, api.value.assets).length) return false;
      if (pending === 'digital' && w.digitized) return false;
      if (pending === 'housing' && w.housed) return false;
      return !query || JSON.stringify(r).toLocaleLowerCase('es').includes(query);
    }).sort((a, b) => recordBarcode(a).localeCompare(recordBarcode(b), 'es', { numeric: true }));
  }
  function refreshCounts() {
    const records = boxRecords(data(), boxId), s = summarizeBox(records, api.value.assets); counts.replaceChildren();
    const pending=records.filter(r=>r.boxWork?.measurement&&(!r.boxWork.measurementRemoteUpdatedAt||r.boxWork.measurementSyncState!=='synced')).length;
    const badge=el('div',null,'bc-measure-sync');badge.append(el('strong',String(pending)),el('span','medidas pendientes de cotejo'));counts.append(badge);
    for (const [value, label] of [[s.total, s.total === 1 ? 'fotografía' : 'fotografías'], [s.measured, 'con medidas'], [records.filter(r => r.creator).length, 'con autor'], [records.filter(r => r.boxWork?.transcription || r.frontText || r.backText).length, 'con texto']]) {
      const item = el('div'); item.append(el('strong', String(value)), el('span', label)); counts.append(item);
    }
  }
  function refreshGroups() {
    const selected = groupFilter.value;
    groupFilter.replaceChildren(new Option('Todos los grupos', '*'));
    for (const group of [...new Set(boxRecords(data(), boxId).map(r => r.boxWork?.group ?? r.boxWork?.measurement?.group ?? ''))].sort((a, b) => a.localeCompare(b, 'es'))) groupFilter.append(new Option(group || 'Sin grupo', group));
    if ([...groupFilter.options].some(o => o.value === selected)) groupFilter.value = selected;
  }
  function refreshList() {
    list.replaceChildren(); const records = filtered(); listLabel.textContent = `${records.length} de ${boxRecords(data(), boxId).length} fotografías`;
    for (const r of records) {
      const item = button('', async () => { if (await flush()) edit(data().catalogRecords.find(v => v.id === r.id)); }, `bc-record${draft?.id === r.id ? ' bc-selected' : ''}`);
      item.append(el('strong', recordBarcode(r) || 'Sin barcode'), el('span', r.title || 'Descripción pendiente'), el('small', [r.creator, r.date].filter(Boolean).join(' · ') || 'Sin fotógrafo ni fecha consignados'));
      item.setAttribute('aria-pressed', String(draft?.id === r.id)); list.append(item);
    }
    if (!records.length) list.append(el('p', boxId ? 'Importá las medidas o agregá una fotografía por su barcode.' : 'Elegí una caja para comenzar.', 'bc-empty'));
  }
  function refreshBox() {
    resetEditor(); parentInput.value = boxId ? boxParentSys(data(), boxId) : '';
    refreshGroups(); refreshCounts(); refreshList();
    for (const node of [importButton, newButton, summaryButton, ...actions.querySelectorAll('button')]) node.disabled = !boxId;
    panel.replaceChildren(el('div', 'Elegí una caja para comenzar el inventario y preparar las hojas de álbum.', 'bc-welcome'));
    if (boxId) edit(null);
  }
  boxSelect.onchange = async () => {
    const next = boxSelect.value; boxSelect.value = boxId;
    if (!(await flush())) return;
    boxId = next; boxSelect.value = next; currentGroup = sessionGroups.get(boxId) || ''; lastQuick = null; draft = null; summaryInput = null; search.value = ''; pendingFilter.value = 'all'; refreshBox();
  };
  for (const input of [search, groupFilter, pendingFilter]) input.addEventListener(input === search ? 'input' : 'change', async () => {
    if (await flush()) { if (groupFilter.value !== '*') currentGroup = groupFilter.value; refreshList(); if (summaryInput) renderSummary(); else if (mode === 'album') showAlbum(); }
  });
  function field(parent, label, value, setter, options = {}) {
    const wrap = el('label', null, options.wide ? 'bc-field bc-wide' : 'bc-field'); wrap.append(el('span', label));
    let input;
    if (options.options) { input = el('select'); for (const [v, l] of options.options) input.append(new Option(l, v)); }
    else input = el(options.multiline ? 'textarea' : 'input');
    input.value = value ?? ''; input.setAttribute('aria-label', label); if (options.multiline) input.rows = options.rows || 3;
    if (options.placeholder) input.placeholder = options.placeholder;
    if (options.list) { input.setAttribute('list', `bc-vocab-${options.list}`); }
    if (options.numeric) { input.inputMode = 'numeric'; input.pattern = '[0-9]{4}'; input.maxLength = 4; }
    input.addEventListener(options.options ? 'change' : 'input', () => { setter(input.value); changed(); }); wrap.append(input); parent.append(wrap); return input;
  }
  function section(parent, title) { const group = el('fieldset', null, 'bc-section'); group.append(el('legend', title)); const grid = el('div', null, 'bc-form-grid'); group.append(grid); parent.append(group); return grid; }
  function check(parent, label, checked, setter) { const wrap = el('label', null, 'bc-check'), input = el('input'); input.type = 'checkbox'; input.checked = !!checked; input.onchange = () => { setter(input.checked); changed(); }; wrap.append(input, el('span', label)); parent.append(wrap); }
  function editDetailed(record) {
    resetEditor(); mode = 'detail';
    summaryInput = null; summaryDirty = false; currentAsset = 0;
    draft = record ? structuredClone(record) : { id: `catalog-${crypto.randomUUID()}`, barcode: '', identifier: '', targetId: boxId, profile: 'other', status: 'draft', title: '', titleManual: true, materialType: 'Fotografía', identifiedPeople: [], subjects: [], genres: [], boxWork: { boxId, dateKind: 'documented' } };
    draft.boxWork = { ...draft.boxWork, boxId, group: draft.boxWork?.group ?? draft.boxWork?.measurement?.group ?? '' };
    dirty = !record;
    panel.replaceChildren();
    const editorHead = el('div', null, 'bc-editor-head'); editorHead.append(el('h2', recordBarcode(draft) || 'Nueva fotografía'), button('Volver a carga rápida', async () => { if (await flush()) edit(draft); }));
    const save = button('Guardar', async () => { if (await flush()) refreshGroups(); }, 'bc-primary');
    editorHead.append(button('Descartar cambios', () => {
      if (dirty && !window.confirm('¿Descartar los cambios de esta ficha que todavía no guardaste?')) return;
      dirty = false;
      const saved = data().catalogRecords.find(r => r.id === draft.id);
      if (saved) edit(saved); else { draft = null; refreshBox(); }
    }));
    editorHead.append(save, button('Guardar y siguiente', async () => {
      const id = draft.id; if (!(await flush())) return;
      const records = filtered(), index = records.findIndex(r => r.id === id);
      const next = records[index + 1] || (index < 0 ? records[0] : null);
      if (next) edit(next); else say('Llegaste a la última ficha de esta selección. Los cambios quedaron guardados.');
    })); panel.append(editorHead);
    const columns = el('div', null, 'bc-edit-columns'), form = el('form', null, 'bc-form'); form.onsubmit = event => { event.preventDefault(); flush(); };
    const viewer = el('aside', null, 'bc-viewer'); columns.append(form, viewer); panel.append(columns);
    let grid = section(form, 'Identificación');
    const barcodeInput = field(grid, 'Barcode', recordBarcode(draft), value => { draft.barcode = value.trim(); draft.identifier = value.trim(); }, { placeholder: 'Escaneá o ingresá el código' });
    field(grid, 'Grupo', draft.boxWork.group, value => { draft.boxWork.group = value; });
    field(grid, 'Título / descripción breve', draft.title, value => { draft.title = value; draft.titleManual = true; }, { wide: true });
    grid = section(form, 'Autoría y fecha');
    field(grid, 'Fotógrafo / estudio', draft.creator, value => { draft.creator = value; }, { list: 'creator' });
    field(grid, 'Fecha tal como consta o se atribuye', draft.date, value => { draft.date = value; }, { placeholder: 'Por ejemplo: ca. 1905' });
    field(grid, 'Año desde', draft.boxWork.dateFrom, value => { draft.boxWork.dateFrom = value; }, { numeric: true });
    field(grid, 'Año hasta (si es intervalo)', draft.boxWork.dateTo, value => { draft.boxWork.dateTo = value; }, { numeric: true });
    field(grid, 'Origen de la fecha normalizada', draft.boxWork.dateKind || 'documented', value => { draft.boxWork.dateKind = value; }, { options: [['documented', 'Documentada'], ['estimated', 'Estimada / atribuida']] });
    field(grid, 'Fuente de la fecha / atribución', draft.boxWork.dateSource, value => { draft.boxWork.dateSource = value; }, { placeholder: 'Inscripción, sello, investigación…' });
    grid = section(form, 'Lugares y personas');
    field(grid, 'Lugar del estudio', draft.studioPlace, value => { draft.studioPlace = value; }, { list: 'studioPlace' });
    field(grid, 'Dirección del estudio', draft.studioAddress, value => { draft.studioAddress = value; });
    field(grid, 'Lugar de la toma', draft.boxWork.capturePlace, value => { draft.boxWork.capturePlace = value; });
    field(grid, 'Personas identificadas · una por línea', (draft.identifiedPeople || []).join('\n'), value => { draft.identifiedPeople = splitTerms(value); }, { multiline: true });
    field(grid, 'Fuente y dudas de las identificaciones', draft.boxWork.identificationNotes, value => { draft.boxWork.identificationNotes = value; }, { multiline: true, wide: true });
    grid = section(form, 'Transcripción literal');
    field(grid, 'Frente · conservar grafía y saltos de línea', draft.frontText, value => { draft.frontText = value; }, { multiline: true, wide: true });
    field(grid, 'Reverso · conservar grafía y saltos de línea', draft.backText, value => { draft.backText = value; }, { multiline: true, wide: true });
    field(grid, 'Sellos, marcas y textos del soporte', draft.marks, value => { draft.marks = value; }, { multiline: true, wide: true });
    grid = section(form, 'Características y conservación');
    field(grid, 'Formato', draft.format, value => { draft.format = value; }, { list: 'format' });
    field(grid, 'Técnica / proceso', draft.process, value => { draft.process = value; }, { list: 'process' });
    field(grid, 'Estado de conservación', draft.condition, value => { draft.condition = value; }, { multiline: true });
    field(grid, 'Materias · una por línea', (draft.subjects || []).join('\n'), value => { draft.subjects = splitTerms(value); }, { multiline: true });
    field(grid, 'Género / forma · un término por línea', (draft.genres || []).join('\n'), value => { draft.genres = splitTerms(value); }, { multiline: true });
    field(grid, 'Observaciones', draft.notes, value => { draft.notes = value; }, { multiline: true, wide: true });
    const measurement = draft.boxWork.measurement;
    if (measurement) {
      const card = el('div', null, 'bc-measurement');
      card.append(el('strong', `${measurement.height} × ${measurement.width} mm · ${shapeNames[measurement.shape.kind]}`), el('p', `${measurement.rigid == null ? 'Soporte sin consignar' : measurement.rigid ? 'Soporte rígido' : 'Apta para hojas'} · Medidas manuales`));
      if (measurement.shape.kind === 'quadrilateral') card.append(el('p', `Anchos: ${measurement.shape.top} / ${measurement.shape.bottom} mm; altos: ${measurement.shape.left} / ${measurement.shape.right} mm; diagonal: ${measurement.shape.diagonal} mm.`));
      form.append(card);
    }
    grid = section(form, 'Guarda y vínculo con Aleph');
    field(grid, 'Hoja / sobre', draft.boxWork.sheet, value => { draft.boxWork.sheet = value; });
    field(grid, 'Posición', draft.boxWork.position, value => { draft.boxWork.position = value; });
    field(grid, 'SYS Aleph (cuando exista)', draft.alephSys, value => { draft.alephSys = value; });
    field(grid, 'Signatura / numeración original', draft.originalSignature, value => { draft.originalSignature = value; });
    const checks = el('div', null, 'bc-checks');
    check(checks, 'Descripción revisada', draft.status === 'complete', value => { draft.status = value ? 'complete' : 'draft'; });
    check(checks, 'Digitalización revisada', draft.boxWork.digitized, value => { draft.boxWork.digitized = value; });
    check(checks, 'Guarda completada', draft.boxWork.housed, value => { draft.boxWork.housed = value; }); form.append(checks);
    for (const name of ['creator', 'studioPlace', 'format', 'process']) {
      const datalist = el('datalist'); datalist.id = `bc-vocab-${name}`;
      for (const value of [...new Set((data().catalogRecords || []).map(r => r[name]).filter(Boolean))].sort()) datalist.append(new Option(value)); form.append(datalist);
    }
    renderViewer(viewer);
    refreshList(); if (!record) { barcodeInput.focus(); say('Nueva ficha: ingresá el barcode y completá los datos disponibles.'); }
  }
  async function renderViewer(viewer) {
    const record = draft, assets = linkedAssets(record, api.value.assets); viewer.replaceChildren();
    viewer.append(el('h3', 'Imágenes de la fotografía'));
    const tools = el('div', null, 'bc-image-tools'); viewer.append(tools);
    let scale = 1, rotation = 0;
    const stage = el('div', null, 'bc-image-stage'), image = el('img'); image.alt = `Fotografía ${recordBarcode(record)}`;
    tools.append(button('Frente / siguiente', () => { if (assets.length) { currentAsset = (currentAsset + 1) % assets.length; renderViewer(viewer); } }), button('Acercar', () => { scale = Math.min(4, scale + .25); image.style.transform = `scale(${scale}) rotate(${rotation}deg)`; }), button('Alejar', () => { scale = Math.max(.25, scale - .25); image.style.transform = `scale(${scale}) rotate(${rotation}deg)`; }), button('Girar', () => { rotation = (rotation + 90) % 360; image.style.transform = `scale(${scale}) rotate(${rotation}deg)`; }));
    if (assets.length) {
      const asset = assets[currentAsset % assets.length];
      viewer.append(el('p', `${currentAsset % assets.length + 1} / ${assets.length} · ${asset.face === 'back' ? 'Reverso' : asset.face === 'front' ? 'Frente' : 'Imagen / detalle'} · ${asset.originalName}`, 'bc-image-caption'));
      stage.append(image); viewer.append(stage);
      try {
        const prepared = await api.asset(asset); if (draft?.id !== record.id || !viewer.isConnected) return;
        image.src = prepared.url;
        const local = await localImages.url(asset); if (local && draft?.id === record.id && viewer.isConnected) image.src = local;
        image.onerror = () => { image.onerror = null; image.src = prepared.thumbnailUrl; };
      } catch (error) { stage.append(el('p', error.message)); }
    } else { stage.append(el('p', 'Podés describir el original físico y vincular los escaneos después.')); viewer.append(stage); }
    const uploads = el('div', null, 'bc-upload-actions');
    for (const [face, label] of [['front', 'Agregar frente'], ['back', 'Agregar reverso'], ['other-detail', 'Agregar detalles']]) {
      uploads.append(button(label, () => {
        if (busy) return;
        const input = el('input'); input.type = 'file'; input.accept = 'image/jpeg,image/png,image/webp,image/tiff,.tif,.tiff'; input.multiple = face === 'other-detail';
        input.onchange = async () => {
          if (!input.files.length || !(await flush())) return;
          setBusy(true); say('Preparando y vinculando imágenes…');
          try {
            const form = new FormData(); form.set('sys', draft.alephSys || recordBarcode(draft)); form.set('catalogRecordId', draft.id); form.set('face', face);
            for (const file of input.files) form.append('files', file);
            const response = await api.handle(new URL('https://hlp.local/api/digitals'), { method: 'POST', body: form }), result = await response.json();
            if (!response.ok) throw new Error(result.error);
            window.dispatchEvent(new CustomEvent('hlp:tree-change', { detail: workspace.value.state }));
            say('Imágenes vinculadas al barcode y guardadas en el borrador.'); refreshCounts(); refreshList();
          } catch (error) { say(error.message, true); }
          finally { setBusy(false); renderViewer(viewer); }
        }; input.click();
      }));
    }
    viewer.append(uploads, el('p', 'Frente, reverso y detalles cuentan como una fotografía. Los controles de revisión son independientes.', 'bc-hint'));
  }
  async function chooseImport() {
    if (!boxId || !(await flush())) return;
    const input = el('input'); input.type = 'file'; input.accept = '.json,.csv,application/json,text/csv';
    input.onchange = async () => {
      if (!input.files.length) return;
      try {
        if (input.files[0].size > 20_000_000) throw new Error('Elegí un archivo de hasta 20 MB.');
        const rows = readMeasurements(await input.files[0].text()); renderImport(rows);
      } catch (error) { say(error.message, true); }
    }; input.click();
  }
  function renderImport(rows) {
    resetEditor(); draft = null; dirty = false; summaryInput = null;
    const plan = planMeasurementImport(data(), boxId, rows); panel.replaceChildren(el('h2', 'Revisar importación de medidas'));
    panel.append(el('p', `${plan.added} fichas nuevas · ${plan.updated} actualizaciones · ${plan.unchanged} sin cambios · ${plan.skipped} de otras cajas (se omiten).`));
    panel.append(el('p', 'Se incorporan las medidas y el grupo de origen. Las descripciones, imágenes y ubicaciones de guarda ya cargadas se conservan.'));
    for (const conflict of plan.conflicts) panel.append(el('p', conflict, 'bc-error'));
    const table = el('table', null, 'bc-import-table'), head = el('tr'); for (const label of ['Barcode', 'Grupo', 'Alto × ancho', 'Acción']) head.append(el('th', label)); const thead = el('thead'); thead.append(head); table.append(thead);
    const tbody = el('tbody');
    for (const change of plan.changes.slice(0, 100)) { const tr = el('tr'); for (const value of [change.row.barcode, change.row.group || 'Sin grupo', `${change.row.height} × ${change.row.width} mm`, change.existingId ? 'Actualizar medidas' : 'Crear ficha']) tr.append(el('td', value)); tbody.append(tr); } table.append(tbody); panel.append(table);
    if (plan.changes.length > 100) panel.append(el('p', `Se muestran las primeras 100 de ${plan.changes.length} modificaciones.`));
    const apply = button('Importar en esta caja', async () => {
      if (busy) return; setBusy(true);
      try {
        const result = applyMeasurementImport(data(), boxId, rows, workspace.actor.name);
        if (result.plan.changes.length) await persist(result.data, `Importación de medidas · Caja ${boxNumber(boxId)}`);
        say(`${result.plan.added} fichas creadas; ${result.plan.updated} actualizadas. Borrador guardado.`); refreshBox();
      } catch (error) { say(error.message, true); }
      finally { setBusy(false); apply.disabled = !!plan.conflicts.length || !plan.changes.length; }
    }, 'bc-primary'); apply.disabled = !!plan.conflicts.length || !plan.changes.length;
    panel.append(apply, button('Volver a las fichas', () => refreshBox()));
  }
  function renderSummary() {
    resetEditor(); mode = 'summary'; draft = null; dirty = false; refreshList(); const records = filtered(), s = summarizeBox(records, api.value.assets), all = boxRecords(data(), boxId).length;
    panel.replaceChildren(el('h2', 'Resumen para preparar Aleph'));
    const label = `Caja ${boxNumber(boxId)} · ${data().boxes[boxId].title || ''}`;
    const scope = el('p', `Selección actual: ${records.length} de ${all} fotografías. Los filtros de la izquierda determinan el conjunto resumido.`, 'bc-hint'); panel.append(scope);
    const facts = el('div', null, 'bc-summary-facts');
    for (const [name, value] of [['Fotografías', s.total], ['Imágenes vinculadas', s.images], ['Fechas documentadas', s.documentedSpan], ['Fechas estimadas', s.estimatedSpan], ['Sin fecha normalizada', s.withoutNormalizedDate]]) { const item = el('p'); item.append(el('strong', `${name}: `), document.createTextNode(String(value))); facts.append(item); } panel.append(facts);
    for (const [name, values] of [['Fotógrafos / estudios', s.creators], ['Lugares del estudio', s.places], ['Personas identificadas', s.people], ['Formatos', s.formats], ['Técnicas', s.processes], ['Dimensiones', s.dimensions]]) {
      const details = el('details'), summary = el('summary', `${name} · ${values.length}`); details.append(summary);
      const table = el('table', null, 'bc-summary-table');
      for (const [value, count] of values) { const tr = el('tr'); tr.append(el('td', value), el('td', String(count))); table.append(tr); }
      details.append(table); panel.append(details);
    }
    const generated = summaryText(label, records, api.value.assets);
    // Filtered summaries are exported independently; the saved box draft describes the complete box.
    const wholeBox = !search.value && groupFilter.value === '*' && pendingFilter.value === 'all';
    const wrap = el('label', 'Texto de trabajo · editable', 'bc-summary-label'); summaryInput = el('textarea'); summaryInput.rows = 18; summaryScope = wholeBox ? null : JSON.stringify([search.value, groupFilter.value, pendingFilter.value]); summaryInput.value = wholeBox ? data().boxes[boxId].catalogSummary ?? generated : data().boxes[boxId].catalogSelectionSummaries?.[summaryScope] ?? generated;
    summaryInput.oninput = () => { summaryDirty = true; say('Resumen editado: guardalo para conservarlo en la caja.'); };
    wrap.append(summaryInput); panel.append(wrap);
    const summaryActions = el('div', null, 'bc-actions');
    summaryActions.append(button(wholeBox ? 'Guardar resumen en la caja' : 'Guardar resumen de selección', () => flush(), 'bc-primary'));
    summaryActions.append(button('Descargar texto', () => download(summaryInput.value, filename('resumen-aleph.txt'), 'text/plain;charset=utf-8')), button('Descargar fichas de esta selección', () => download(recordsCsv(records), filename('seleccion.csv'), 'text/csv;charset=utf-8')),
      button('Actualizar resumen con los datos', () => { if (!window.confirm('¿Reemplazar el texto por un resumen actualizado de las fichas?')) return; summaryInput.value = generated; summaryDirty = true; }));
    panel.append(summaryActions, el('p', 'El resumen es un borrador de trabajo. La definición de registros, puntos de acceso e ítems se revisa antes de cargar en Aleph.', 'bc-hint'));
  }
  refreshBox(); dialog.showModal(); if (boxId) quick?.focusCode(); else boxSelect.focus();
}

