// Readable gallery components, using the React runtime already bundled with HLP.
const secondaryFaces = new Set(['back', 'stereo-left', 'stereo-right', 'other-detail']);
const faceNames = { front: 'Frente', back: 'Reverso', 'other-front': 'Frente',
  'other-detail': 'Complementaria', 'stereo-full': 'Completa',
  'stereo-left': 'Izquierda', 'stereo-right': 'Derecha' };
const cleanTerm = value => value.replace(/\s+Fotografías[.,;:]?$/i, '').replace(/\s+/g, ' ').trim();
const unique = values => [...new Set(values.filter(Boolean))];

export function galleryEntries(records, assets, analytics = []) {
  const byRecord = new Map(), groups = new Map(), descriptions = new Map(), describedRecords = new Set();
  for (const asset of assets) {
    if (!byRecord.has(asset.sys)) byRecord.set(asset.sys, []);
    byRecord.get(asset.sys).push(asset);
    if (asset.pairId) {
      const key = `${asset.sys}:${asset.pairId}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(asset);
    }
  }
  for (const analytic of [...analytics].sort((a, b) => (a.sequence || 0) - (b.sequence || 0))) {
    if ((analytic.status ?? 'published') !== 'published') continue;
    describedRecords.add(analytic.parentSys);
    for (const id of analytic.digitalAssetIds || []) {
      const key = `${analytic.parentSys}:${id}`;
      if (!descriptions.has(key)) descriptions.set(key, analytic);
    }
  }
  return records.flatMap(({ record, items = [] }) => (byRecord.get(record.sys) || [])
    .filter(asset => !secondaryFaces.has(asset.face))
    .sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id))
    .map(asset => {
      const companions = asset.pairId ? groups.get(`${asset.sys}:${asset.pairId}`) : [asset];
      const images = [asset, ...companions.filter(image => image.id !== asset.id)
        .sort((a, b) => Number(a.face === 'other-detail') - Number(b.face === 'other-detail')
          || (a.groupOrder ?? a.sortOrder) - (b.groupOrder ?? b.sortOrder))];
      const analytic = images.map(image => descriptions.get(`${record.sys}:${image.id}`)).find(Boolean);
      return { asset, images, record, items, analytic, hasDescriptions: describedRecords.has(record.sys),
        title: analytic?.title || record.cardTitle || record.title || 'Sin título' };
    }));
}

export function filterGalleryEntries(entries, filters = {}) {
  const normalize = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLocaleLowerCase('es');
  const includes = (values, term) => !normalize(term) || normalize(values.filter(Boolean).join(' ')).includes(normalize(term));
  const from = Number(filters.from) || null, to = Number(filters.to) || from;
  return entries.filter(({ record, analytic, items, asset, hasDescriptions }) => {
    const subjects = [...(record.access || []), ...(analytic?.subjects || [])];
    const genres = [...(record.genres || []), ...(analytic?.genres || [])];
    const range = imageYearRange({ record, analytic });
    // A MARC contents list describes the whole set. Searching it on every tile
    // would make a hit in one published analytic retrieve all its siblings.
    const extraFields = [...(record.notes || []), ...(record.allFields || [])]
      .filter(value => !hasDescriptions || !/\s--\s/.test(value));
    return includes([record.author, record.responsibility, analytic?.author], filters.author)
      && includes(subjects, filters.subject) && includes(genres, filters.genre)
      && (!from && !to || range && (!from || range.to >= from) && (!to || range.from <= to))
      && includes([record.sys, record.title, record.author, record.responsibility, record.date, record.physical,
        ...extraFields, ...(record.locations || []),
        ...subjects, ...genres, analytic?.title, analytic?.author, analytic?.date, analytic?.notes, analytic?.barcode,
        analytic?.itemBarcode, analytic?.physical, ...imageDocumentation({ analytic }).map(([, value]) => value),
        ...items.flatMap(item => [item.barcode, item.location]), asset.originalName], filters.query);
  });
}

export function relatedTerms(entry) {
  const description = entry.analytic || entry.record;
  return {
    subjects: unique((description.subjects || description.access || []).map(cleanTerm)),
    genres: unique(description.genres || []),
  };
}

export function imageBibliography(entry) {
  const description = entry.analytic || entry.record;
  return {
    author: description.author || '', date: description.date || '', physical: description.physical || '',
    notes: typeof description.notes === 'string' ? description.notes : '',
  };
}

export function imageDocumentation(entry) {
  const value = entry.analytic;
  if (!value) return [];
  return [['Inventario', value.barcode || value.itemBarcode], ['Tipo de fecha', value.dateKind],
    ['Fundamento de la fecha', value.dateSource], ['Posible autor o marca', value.authorPossible],
    ['Tipo de imagen', value.imageClass], ['Encuadre', value.framing], ['Pose', value.pose],
    ['Objetos', (value.objects || []).join(' · ')], ['Observaciones', value.descriptionNotes],
    ['Texto del recorte asociado', value.complementText]].filter(([, text]) => text);
}

export function imageYearRange(entry) {
  const description = entry.analytic || entry.record;
  if (description.dateFrom) return { from: Number(description.dateFrom), to: Number(description.dateTo || description.dateFrom) };
  const years = [...String(description.date || '').matchAll(/(?:17|18|19|20)\d{2}/g)].map(match => Number(match[0]));
  return years.length ? { from: Math.min(...years), to: /^década de /i.test(description.date) ? Math.min(...years) + 9 : Math.max(...years) } : null;
}

export function createImageComponents(React, ReactDOM) {
  const h = React.createElement;
  const { useState, useEffect, useMemo, useRef } = React;

  function Photograph({ image, title, large = false, zoomed = false }) {
    const [original, setOriginal] = useState(null);
    const preview = image.thumbnailUrl || image.url;
    useEffect(() => {
      let active = true;
      setOriginal(null);
      if (large) globalThis.HLP_LOCAL_IMAGE?.(image).then(url => {
        if (active && url) setOriginal(url);
      }).catch(() => {});
      return () => { active = false; };
    }, [image.id, preview, large]);
    return h('img', { src: original || (large ? image.url : preview), alt: title,
      loading: large ? 'eager' : 'lazy', decoding: 'async',
      width: image.width, height: image.height,
      className: zoomed ? 'is-zoomed' : '',
      onError: event => {
        const element = event.currentTarget;
        if (element.src !== new URL(preview, location.href).href) element.src = preview;
        else element.classList.add('image-unavailable');
      } });
  }

  function ImageCard({ entry, index, total, onClose, onNavigate, onRelated, onRecord, onEdit }) {
    const dialog = useRef(null), menuButton = useRef(null), swipe = useRef(null), stage = useRef(null);
    const [face, setFace] = useState(entry.asset.id), [zoomed, setZoomed] = useState(false);
    const [mobile, setMobile] = useState(() => window.matchMedia('(max-width: 760px)').matches);
    const [menuOpen, setMenuOpen] = useState(false);
    const image = entry.images.find(item => item.id === face) || entry.asset;
    const { record, analytic } = entry;
    const { author, date, physical, notes } = imageBibliography(entry);
    const terms = relatedTerms(entry);
    useEffect(() => {
      const media = window.matchMedia('(max-width: 760px)');
      const update = () => { setMobile(media.matches); setMenuOpen(false); };
      media.addEventListener('change', update);
      return () => media.removeEventListener('change', update);
    }, []);
    useEffect(() => { setFace(entry.asset.id); setZoomed(false); setMenuOpen(false); }, [entry.asset.id]);
    useEffect(() => { stage.current?.scrollTo(0, 0); }, [image.id, zoomed]);
    useEffect(() => {
      const previousFocus = document.activeElement, previousOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      dialog.current.showModal();
      return () => {
        document.body.style.overflow = previousOverflow;
        if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
      };
    }, []);
    useEffect(() => {
      if (menuOpen) dialog.current?.querySelector('.hlp-mobile-menu-close')?.focus({ preventScroll: true });
    }, [menuOpen]);
    const closeMenu = () => { setMenuOpen(false); menuButton.current?.focus({ preventScroll: true }); };
    const navigate = delta => { setMenuOpen(false); onNavigate(delta); };
    const related = (kind, term) => onRelated(kind, term, record, !!analytic);
    const selectFace = id => { setFace(id); setZoomed(false); setMenuOpen(false); };
    const viewName = (item, position) => {
      const name = faceNames[item.face] || `Imagen ${position + 1}`;
      const siblings = entry.images.filter(view => view.face === item.face);
      return siblings.length > 1 && faceNames[item.face]
        ? `${name} ${siblings.findIndex(view => view.id === item.id) + 1}` : name;
    };
    const icon = path => h('svg', { viewBox: '0 0 24 24', width: 21, height: 21,
      fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round',
      strokeLinejoin: 'round', 'aria-hidden': true }, h('path', { d: path }));
    const toolbar = h('header', { className: 'hlp-image-toolbar', 'aria-label': 'Controles de imagen' },
      h('button', { type: 'button', className: 'hlp-image-mobile-menu-button', ref: menuButton,
        'aria-label': 'Ficha de la imagen', 'aria-expanded': menuOpen,
        'aria-controls': 'hlp-mobile-image-menu', onClick: () => menuOpen ? closeMenu() : setMenuOpen(true),
        title: 'Ficha de la imagen' }, icon('M4 6h16M4 12h16M4 18h16')),
      h('div', { className: 'hlp-image-toolbar-tools' },
        h('div', { className: 'hlp-image-controls', role: 'group', 'aria-label': 'Navegación y zoom' },
          h('button', { type: 'button', disabled: index === 0, onClick: () => navigate(-1),
            'aria-label': 'Imagen anterior', title: 'Imagen anterior' }, icon('M14 6l-6 6 6 6')),
          h('span', { className: 'hlp-image-position', 'aria-live': 'polite' }, `${index + 1} / ${total}`),
          h('button', { type: 'button', disabled: index === total - 1, onClick: () => navigate(1),
            'aria-label': 'Imagen siguiente', title: 'Imagen siguiente' }, icon('M10 6l6 6-6 6')),
          h('button', { type: 'button', 'aria-pressed': zoomed, 'aria-label': zoomed ? 'Ajustar imagen' : 'Ampliar imagen',
            title: zoomed ? 'Ajustar imagen' : 'Ampliar imagen',
            onClick: () => { setZoomed(value => !value); setMenuOpen(false); } },
            icon(zoomed ? 'M9 4H4v5M15 4h5v5M4 15v5h5M20 15v5h-5' : 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13M15.5 15.5L21 21M8 10.5h5M10.5 8v5'))),
        entry.images.length > 1 && h(React.Fragment, null,
          h('div', { className: 'hlp-image-faces', role: 'group', 'aria-label': 'Vistas de la pieza' },
            entry.images.map((item, position) => h('button', { key: item.id, type: 'button',
              'aria-pressed': item.id === image.id, onClick: () => selectFace(item.id),
              title: viewName(item, position) }, viewName(item, position)))),
          h('select', { className: 'hlp-image-face-select', 'aria-label': 'Vista de la pieza', value: image.id,
            onChange: event => selectFace(event.target.value) },
            entry.images.map((item, position) => h('option', { key: item.id, value: item.id }, viewName(item, position)))))),
      h('button', { type: 'button', className: 'hlp-image-close', onClick: onClose,
        'aria-label': 'Cerrar imagen', title: 'Cerrar imagen', autoFocus: true }, icon('M6 6l12 12M18 6L6 18')));
    const information = h('aside', { className: 'hlp-image-information' },
      h('h2', { id: 'hlp-image-title' }, entry.title),
      author && h('button', { type: 'button', className: 'hlp-image-author',
        onClick: () => related('author', author) }, author),
      date && h('p', { className: 'hlp-image-date' }, date),
      physical && h('p', { className: 'hlp-image-physical' }, physical),
      notes && h('p', { className: 'hlp-image-notes' }, notes),
      imageDocumentation(entry).length > 0 && h('dl', { className: 'hlp-image-documentation' },
        imageDocumentation(entry).map(([label, value]) => h(React.Fragment, { key: label }, h('dt', null, label), h('dd', null, value)))),
      (terms.subjects.length > 0 || terms.genres.length > 0) && h('section', { className: 'hlp-image-related' },
        h('h3', null, 'Seguir explorando'),
        h('div', null,
          terms.subjects.map(term => h('button', { key: `subject:${term}`, type: 'button',
            onClick: () => related('subject', term) }, term)),
          terms.genres.map(term => h('button', { key: `genre:${term}`, type: 'button',
            className: 'genre', onClick: () => related('genre', term) }, term)))),
      onEdit && analytic && h('button', { type: 'button', className: 'hlp-image-bibliography',
        onClick: () => onEdit(analytic) }, 'Editar analítica'),
      analytic && h('p', { className: 'hlp-image-parent' }, 'En: ',
        h('button', { type: 'button', onClick: () => onRecord(record.sys) }, record.title)),
      !analytic && h('button', { type: 'button', className: 'hlp-image-bibliography', onClick: () => onRecord(record.sys) },
        'Ver ficha bibliográfica'));
    return ReactDOM.createPortal(h('dialog', {
      className: 'hlp-image-card', ref: dialog,
      'aria-label': entry.title,
      onCancel: event => { event.preventDefault(); if (menuOpen) closeMenu(); else onClose(); },
      onClick: event => { if (event.target === event.currentTarget) onClose(); },
      onKeyDown: event => {
        if (event.target.closest('input, select, textarea')) return;
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
          event.preventDefault(); navigate(event.key === 'ArrowLeft' ? -1 : 1);
        }
      },
    }, h('div', { className: 'hlp-image-card-layout' },
      toolbar,
      h('section', { className: 'hlp-image-presentation', 'aria-label': 'Imagen y vistas vinculadas' },
        h('div', { className: `hlp-image-stage ${zoomed ? 'is-zoomed' : ''}`, ref: stage, tabIndex: 0,
          'aria-label': mobile ? 'Imagen. Deslizá hacia los lados para recorrer los resultados.' : 'Imagen. Usá las flechas del teclado para recorrer los resultados.',
          onTouchStart: event => {
            swipe.current = mobile && !zoomed && event.touches.length === 1
              ? { x: event.touches[0].clientX, y: event.touches[0].clientY, time: Date.now() } : null;
          },
          onTouchMove: event => { if (event.touches.length !== 1) swipe.current = null; },
          onTouchCancel: () => { swipe.current = null; },
          onTouchEnd: event => {
            const start = swipe.current; swipe.current = null;
            if (!start || !mobile || zoomed || menuOpen || event.touches.length || !event.changedTouches.length) return;
            const touch = event.changedTouches[0], dx = touch.clientX - start.x, dy = touch.clientY - start.y;
            if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5 && Date.now() - start.time < 800) navigate(dx < 0 ? 1 : -1);
          },
        }, h(Photograph, { key: image.id, image, title: entry.title, large: true, zoomed }))),
      menuOpen && h(React.Fragment, null,
        h('div', { className: 'hlp-mobile-menu-scrim', onClick: closeMenu, 'aria-hidden': true }),
        h('section', { id: 'hlp-mobile-image-menu', className: 'hlp-mobile-image-menu', role: 'region',
          'aria-label': 'Ficha de la imagen' },
        h('header', { className: 'hlp-mobile-menu-heading' }, h('strong', null, 'Ficha de la imagen'),
          h('button', { type: 'button', className: 'hlp-mobile-menu-close', onClick: closeMenu, 'aria-label': 'Cerrar menú de imagen' }, '×')),
        h('div', { className: 'hlp-mobile-menu-content' }, information))))), document.body);
  }

  return { Photograph, ImageCard };
}

export function createGallery(React, ReactDOM) {
  const h = React.createElement;
  const { useState, useEffect, useMemo } = React;
  const { Photograph, ImageCard } = createImageComponents(React, ReactDOM);
  return function Gallery({ records, analytics, filters, version, onRelated, onRecord, onClear, gallerySize = 'medium' }) {
    const [assets, setAssets] = useState(null), [error, setError] = useState('');
    const [attempt, setAttempt] = useState(0), [selected, setSelected] = useState(null);
    const [limit, setLimit] = useState(120);
    useEffect(() => {
      let active = true;
      setError('');
      fetch('/api/digitals?all=1').then(response => {
        if (!response.ok) throw new Error('No se pudieron cargar las imágenes.');
        return response.json();
      }).then(result => { if (active) setAssets(result.assets); })
        .catch(failure => { if (active) setError(failure.message); });
      return () => { active = false; };
    }, [version, attempt]);
    const entries = useMemo(() => filterGalleryEntries(galleryEntries(records, assets || [], analytics), filters),
      [records, assets, analytics, filters.query, filters.author, filters.subject, filters.genre, filters.from, filters.to]);
    useEffect(() => { setLimit(120); }, [records]);
    const index = entries.findIndex(entry => entry.asset.id === selected), entry = entries[index];
    const recordCount = new Set(entries.map(item => item.record.sys)).size;
    const navigate = delta => { if (entries[index + delta]) setSelected(entries[index + delta].asset.id); };
    if (error) return h('div', { className: 'aleph-empty', role: 'alert' }, h('p', null, error),
      h('button', { type: 'button', onClick: () => setAttempt(value => value + 1) }, 'Reintentar'));
    if (!assets) return h('p', { role: 'status' }, 'Cargando imágenes…');
    if (!entries.length) return h('div', { className: 'aleph-empty' }, h('strong', null, 'Sin imágenes para mostrar'),
      h('p', null, 'Probá ampliar la búsqueda o quitar filtros. Los registros sin imágenes se pueden consultar en el catálogo bibliográfico.'),
      h('button', { type: 'button', onClick: onClear }, 'Limpiar filtros'));
    return h(React.Fragment, null,
      h('p', { className: 'hlp-gallery-count', role: 'status' },
        `${entries.length} ${entries.length === 1 ? 'imagen' : 'imágenes'} · ${recordCount} ${recordCount === 1 ? 'registro' : 'registros'}`),
      h('div', { className: 'hlp-gallery-grid', 'data-size': gallerySize, 'aria-label': 'Galería de imágenes' },
        entries.slice(0, limit).map(item => h('button', { key: item.asset.id, type: 'button',
          className: 'hlp-gallery-tile', 'aria-label': item.title, onClick: () => setSelected(item.asset.id) },
        h(Photograph, { image: item.asset, title: '' }), h('span', { className: 'hlp-gallery-title' }, item.title)))),
      entries.length > limit && h('button', { type: 'button', className: 'hlp-gallery-more',
        onClick: () => setLimit(value => value + 120) }, `Mostrar más imágenes (${limit} de ${entries.length})`),
      entry && h(ImageCard, { entry, index, total: entries.length, onClose: () => setSelected(null),
        onNavigate: navigate, onRecord, onRelated: (...args) => { setSelected(null); onRelated(...args); } }));
  };
}
