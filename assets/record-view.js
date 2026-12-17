import { galleryEntries, createImageComponents, imageBibliography, relatedTerms, imageDocumentation, imageYearRange } from './gallery.js?v=20261217-proportions';

export const recordViewOptions = [
  ['standard', 'Habitual · ficha desplegable'],
  ['collection', 'Colección · galería en ventana'],
];
export const recordViewType = (data, sys) => data?.recordViews?.[sys] === 'collection' ? 'collection' : 'standard';
const normalize = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es').trim();

// Search the photograph's own description. The parent's long contents note must
// not make every photograph match a word found in just one analytic.
export function filterCollectionEntries(entries, filters = {}) {
  const includes = (values, value) => !normalize(value) || normalize(values.filter(Boolean).join(' ')).includes(normalize(value));
  return entries.filter(entry => {
    const description = entry.analytic || entry.record;
    const terms = relatedTerms(entry);
    const range = imageYearRange(entry);
    const from = Number(filters.from) || null, to = Number(filters.to) || null;
    return includes([description.author], filters.author)
      && includes(terms.subjects, filters.subject) && includes(terms.genres, filters.genre)
      && (!(from || to) || range && (!from || range.to >= from) && (!to || range.from <= to))
      && includes([entry.title, description.author, description.date, description.notes,
        description.barcode, description.itemBarcode, description.physical,
        ...terms.subjects, ...terms.genres, ...imageDocumentation(entry).map(([, value]) => value), ...entry.images.map(image => image.originalName)], filters.query);
  });
}

export function collectionPage(entries, page, pageSize) {
  const size = [12, 24, 48].includes(Number(pageSize)) ? Number(pageSize) : 24;
  const pages = Math.max(1, Math.ceil(entries.length / size));
  const current = Math.min(pages, Math.max(1, Number(page) || 1));
  return { page: current, pages, pageSize: size, entries: entries.slice((current - 1) * size, current * size) };
}

export function createRecordView(React, ReactDOM) {
  const h = React.createElement;
  const { useState, useEffect, useMemo, useRef } = React;
  const { Photograph, ImageCard } = createImageComponents(React, ReactDOM);
  const sessions = new Map();

  function Settings({ value = 'standard', busy, save }) {
    const [error, setError] = useState(''), [saving, setSaving] = useState(false);
    return h('div', { className: 'hlp-record-view-settings' },
      h('label', null, 'Vista del registro', h('select', { value, disabled: busy || saving,
        onChange: async event => {
          const next = event.target.value;
          setError(''); setSaving(true);
          try {
            if (!await save(next)) setError('No se pudo guardar la vista. Revisá el estado del borrador.');
          } catch (failure) { setError(failure.message || 'No se pudo guardar la vista.'); }
          finally { setSaving(false); }
        } }, recordViewOptions.map(([key, title]) => h('option', { key, value: key }, title)))),
      error && h('small', { role: 'alert' }, error));
  }

  function RecordView({ record, items = [], analytics = [], version, onClose, canEdit, busy,
    saveView, onEdit, onNew, adminContent, isEditing = false, locationLabel = '', caption = '' }) {
    const dialog = useRef(null), viewport = useRef(null), initial = sessions.get(record.sys) || {};
    const [filters, setFilters] = useState(initial.filters || {});
    const [page, setPage] = useState(initial.page || 1), [pageSize, setPageSize] = useState(initial.pageSize || 24);
    const [size, setSize] = useState(initial.size || 'medium');
    const [filtersOpen, setFiltersOpen] = useState(false);
    const filterMenu = useRef(null), filterButton = useRef(null);
    const [tab, setTab] = useState('gallery'), [selected, setSelected] = useState(null);
    const [assets, setAssets] = useState(null), [error, setError] = useState(''), [attempt, setAttempt] = useState(0);
    const remembered = useRef(initial), restored = useRef(false);
    const close = () => {
      if (!isEditing || confirm('Hay una analítica abierta para editar. ¿Cerrar la colección sin guardar esa edición?')) onClose();
    };
    const published = useMemo(() => analytics.filter(analytic => analytic.parentSys === record.sys
      && (analytic.status ?? 'published') === 'published'), [analytics, record.sys]);
    useEffect(() => {
      let active = true;
      setError('');
      fetch(`/api/digitals?sys=${encodeURIComponent(record.sys)}`).then(async response => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.error || 'No se pudieron cargar las fotografías.');
        return body.assets;
      }).then(result => { if (active) setAssets(result); })
        .catch(failure => { if (active) setError(failure.message); });
      return () => { active = false; };
    }, [record.sys, version, attempt]);
    const entries = useMemo(() => galleryEntries([{ record, items }], assets || [], published), [record, items, assets, published]);
    const filtered = useMemo(() => filterCollectionEntries(entries, filters), [entries, filters]);
    const pagination = collectionPage(filtered, page, pageSize);
    const index = filtered.findIndex(entry => entry.asset.id === selected), entry = filtered[index];
    const vocabulary = key => [...new Set(entries.flatMap(item => key === 'author'
      ? [imageBibliography(item).author] : relatedTerms(item).subjects).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
    const authors = vocabulary('author'), subjects = vocabulary('subject');
    useEffect(() => {
      if (!filtersOpen) return;
      const outside = event => { if (!filterMenu.current?.contains(event.target)) setFiltersOpen(false); };
      const escape = event => {
        if (event.key === 'Escape') {
          event.preventDefault(); event.stopPropagation(); setFiltersOpen(false); filterButton.current?.focus();
        }
      };
      document.addEventListener('pointerdown', outside);
      document.addEventListener('focusin', outside);
      document.addEventListener('keydown', escape, true);
      return () => {
        document.removeEventListener('pointerdown', outside);
        document.removeEventListener('focusin', outside);
        document.removeEventListener('keydown', escape, true);
      };
    }, [filtersOpen]);
    const activeFilters = Object.entries(filters).filter(([key, value]) => key !== 'query' && value).length;
    const filter = (key, value) => { setFilters(previous => ({ ...previous, [key]: value })); setPage(1); };
    const clear = () => { setFilters({}); setPage(1); };
    const navigate = delta => {
      const next = filtered[index + delta];
      if (next) { setSelected(next.asset.id); setPage(Math.floor((index + delta) / pagination.pageSize) + 1); }
    };
    useEffect(() => {
      remembered.current = { filters, page: pagination.page, pageSize, size, scroll: remembered.current.scroll || 0 };
    }, [filters, pagination.page, pageSize, size]);
    useEffect(() => {
      const previousFocus = document.activeElement, previousOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      dialog.current.showModal();
      if (viewport.current) viewport.current.scrollTop = initial.scroll || 0;
      return () => {
        sessions.set(record.sys, remembered.current);
        document.body.style.overflow = previousOverflow;
        if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
      };
    }, []);
    useEffect(() => { if (viewport.current) viewport.current.scrollTop = 0; }, [pagination.page, pageSize, size, filters]);
    useEffect(() => {
      if (assets && viewport.current && !restored.current) {
        viewport.current.scrollTop = initial.scroll || 0;
        restored.current = true;
      }
    }, [assets]);
    const edit = analytic => {
      if (isEditing && !confirm('¿Reemplazar la edición abierta por esta analítica?')) return;
      setSelected(null); onEdit(analytic); setTab('edit');
    };
    const tabButton = (key, text) => h('button', { type: 'button', role: 'tab', id: `hlp-collection-tab-${key}`,
      'aria-selected': tab === key, 'aria-controls': 'hlp-collection-panel',
      onClick: () => setTab(key) }, text);
    const field = (title, content) => content && h(React.Fragment, null, h('dt', null, title), h('dd', null, content));
    const about = h('article', { className: 'hlp-collection-about' },
      h('h2', null, record.title),
      h('dl', null,
        field('Autor', record.author), field('Responsabilidad', record.responsibility),
        field('Fecha', record.date), field('Descripción física', record.physical),
        field('Ubicación', (record.locations || []).join(' · ')), field('Estructura HLP', locationLabel),
        field('Identificador del registro', record.sys)),
      (record.notes || []).length > 0 && h('section', null, h('h3', null, 'Notas y contenido'),
        (record.notes || []).map((note, i) => h('p', { key: i }, note))),
      h('p', { className: 'hlp-collection-terms' }, [...(record.access || []), ...(record.genres || [])].join(' · ')));
    const changePage = next => { setPage(next); };
    const pager = h('nav', { className: 'hlp-collection-pagination', 'aria-label': 'Páginas de fotografías' },
      h('button', { type: 'button', disabled: pagination.page === 1, onClick: () => changePage(pagination.page - 1) }, '← Anterior'),
      h('label', null, 'Página ', h('select', { 'aria-label': 'Página de fotografías', value: pagination.page,
        onChange: event => changePage(Number(event.target.value)) },
      Array.from({ length: pagination.pages }, (_, i) => h('option', { key: i + 1, value: i + 1 }, i + 1))), ` de ${pagination.pages}`),
      h('button', { type: 'button', disabled: pagination.page === pagination.pages, onClick: () => changePage(pagination.page + 1) }, 'Siguiente →'));
    const gallery = h(React.Fragment, null,
      h('div', { className: 'hlp-collection-toolbar' },
        h('label', { className: 'hlp-collection-search' },
          h('span', { className: 'hlp-collection-sr-only' }, 'Buscar en este registro'),
          h('input', { type: 'search', value: filters.query || '',
            placeholder: 'Buscar en este registro…', onChange: event => filter('query', event.target.value) })),
        h('div', { className: 'hlp-collection-filter-menu', ref: filterMenu },
          h('button', { type: 'button', ref: filterButton, className: 'hlp-collection-filter-toggle',
            'aria-expanded': filtersOpen, 'aria-controls': 'hlp-collection-filters',
            onClick: () => setFiltersOpen(value => !value) }, 'Filtros', activeFilters ? ` (${activeFilters})` : ''),
          filtersOpen && h('div', { id: 'hlp-collection-filters', className: 'hlp-collection-filters',
            role: 'region', 'aria-label': 'Filtros del registro' },
            authors.length > 0 && h('label', null, 'Autor', h('select', { value: filters.author || '', onChange: event => filter('author', event.target.value) },
              h('option', { value: '' }, 'Todos'), authors.map(value => h('option', { key: value, value }, value)))),
            subjects.length > 0 && h('label', null, 'Tema', h('select', { value: filters.subject || '', onChange: event => filter('subject', event.target.value) },
              h('option', { value: '' }, 'Todos'), subjects.map(value => h('option', { key: value, value }, value)))),
            h('label', { className: 'hlp-collection-year' }, 'Desde', h('input', { type: 'number', inputMode: 'numeric', min: 1700, max: 2099,
              value: filters.from || '', onChange: event => filter('from', event.target.value), placeholder: 'Año' })),
            h('label', { className: 'hlp-collection-year' }, 'Hasta', h('input', { type: 'number', inputMode: 'numeric', min: 1700, max: 2099,
              value: filters.to || '', onChange: event => filter('to', event.target.value), placeholder: 'Año' })))),
        Object.values(filters).some(Boolean) && h('button', { type: 'button', className: 'hlp-collection-clear', onClick: clear }, 'Limpiar filtros'),
        h('p', { className: 'hlp-collection-count', role: 'status' }, assets ? `${filtered.length} de ${entries.length} fotografías` : 'Cargando…'),
        h('label', { className: 'hlp-collection-size' }, 'Miniaturas', h('select', { value: size, onChange: event => setSize(event.target.value) },
          [['small', 'Pequeñas'], ['medium', 'Medianas'], ['large', 'Grandes'], ['xlarge', 'Muy grandes']].map(([value, text]) => h('option', { key: value, value }, text)))),
        h('label', { className: 'hlp-collection-page-size' }, 'Por página', h('select', { value: pageSize, onChange: event => { setPageSize(Number(event.target.value)); setPage(1); } },
          [12, 24, 48].map(value => h('option', { key: value, value }, value))))),
      h('section', { className: 'hlp-collection-viewport', ref: viewport,
        onScroll: event => { remembered.current.scroll = event.currentTarget.scrollTop; }, 'aria-label': 'Fotografías del registro' },
        error ? h('div', { role: 'alert', className: 'hlp-collection-empty' }, h('p', null, error),
          h('button', { type: 'button', onClick: () => setAttempt(value => value + 1) }, 'Reintentar'))
          : assets && !filtered.length ? h('div', { className: 'hlp-collection-empty' },
            h('h2', null, entries.length ? 'Sin coincidencias' : 'Este registro todavía no tiene fotografías disponibles'),
            h('p', null, entries.length ? 'Probá cambiar o quitar los filtros.' : 'La descripción del conjunto está disponible en «Sobre este registro».'),
            entries.length > 0 && h('button', { type: 'button', onClick: clear }, 'Limpiar filtros'))
          : h('div', { className: 'hlp-gallery-grid', 'data-size': size }, pagination.entries.map(item => h('button', {
            key: item.asset.id, type: 'button', className: 'hlp-gallery-tile', 'aria-label': item.title,
            style: item.asset.width > 0 && item.asset.height > 0 ? { aspectRatio: `${item.asset.width} / ${item.asset.height}` } : undefined,
            onClick: () => setSelected(item.asset.id) }, h(Photograph, { image: item.asset, title: '' }),
          h('span', { className: 'hlp-gallery-title' }, item.title))))),
      pager);
    return ReactDOM.createPortal(h(React.Fragment, null,
      h('dialog', { className: 'hlp-record-collection', ref: dialog, 'aria-labelledby': 'hlp-collection-title',
        onCancel: event => { event.preventDefault(); close(); },
        onClick: event => { if (event.target === event.currentTarget) close(); } },
      h('header', { className: 'hlp-collection-heading' },
        h('div', { className: 'hlp-collection-heading-text' },
          h('h1', { id: 'hlp-collection-title', title: record.title }, record.cardTitle || record.title),
          h('p', null, caption || `${entries.length} fotografías`, ` · ${published.length} analíticas`)),
        h('nav', { className: 'hlp-collection-tabs', role: 'tablist', 'aria-label': 'Contenido del registro' },
          tabButton('gallery', 'Fotografías'), tabButton('about', 'Sobre este registro'),
          canEdit && tabButton('settings', 'Administración'),
          canEdit && (tab === 'edit' || isEditing) && tabButton('edit', 'Editar analítica')),
        h('button', { type: 'button', className: 'hlp-collection-close', 'aria-label': 'Cerrar colección', onClick: close, autoFocus: true }, '×')),
      h('div', { id: 'hlp-collection-panel', role: 'tabpanel', 'aria-labelledby': `hlp-collection-tab-${tab}`,
        className: `hlp-collection-panel hlp-collection-panel-${tab}`,
        onClickCapture: event => {
          const button = event.target.closest('.analytic-thumb,.analytic-image-preview');
          if (!button) return;
          const name = button.getAttribute('aria-label')?.replace(/^Ampliar /, '');
          const photograph = entries.find(item => item.images.some(image => image.originalName === name));
          if (photograph) { event.preventDefault(); event.stopPropagation(); setSelected(photograph.asset.id); }
        } },
      tab === 'gallery' ? gallery : tab === 'about' ? about : tab === 'settings'
        ? h('section', { className: 'hlp-collection-about' }, h('h2', null, 'Presentación del registro'),
          h(Settings, { value: 'collection', busy, save: saveView }),
          h('p', null, 'Los cambios quedan en el borrador. Usá «Publicar cambios» para mostrarlos en la consulta pública.'),
          h('button', { type: 'button', disabled: busy, onClick: () => { onNew(); setTab('edit'); } }, '+ Nueva analítica'))
        : adminContent)),
      entry && h(ImageCard, { entry, index, total: filtered.length, onClose: () => setSelected(null), onNavigate: navigate,
        onRecord: () => { setSelected(null); setTab('about'); }, onEdit: canEdit ? edit : undefined,
        onRelated: (kind, value) => { setSelected(null); filter(kind, value); setTab('gallery'); } })), document.body);
  }
  RecordView.Settings = Settings;
  return RecordView;
}
