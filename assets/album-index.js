const clean = value => String(value ?? '').trim();
const compare = (a, b) => a.localeCompare(b, 'es', { numeric: true, sensitivity: 'base' });

export function albumIndexSections(plan, startSheet = 1) {
  if (!Number.isInteger(startSheet) || startSheet < 1 || startSheet > 99999) throw new Error('La primera hoja debe ser un entero entre 1 y 99999.');
  const groups = new Map(), seen = new Set();
  function section(boxNumber, boxTheme, group) {
    const key = JSON.stringify([boxNumber, boxTheme, group || '']);
    if (!groups.has(key)) groups.set(key, { boxNumber, boxTheme, group: group || '', entries: [], excluded: [] });
    return groups.get(key);
  }
  function register(photo) {
    const code = clean(photo.barcode);
    if (!code) throw new Error('No se puede indexar una foto sin barcode.');
    if (seen.has(code.toUpperCase())) throw new Error(`Barcode duplicado en el índice: ${code}.`);
    seen.add(code.toUpperCase()); return code;
  }
  for (const sheet of plan.sheets) {
    const target = section(sheet.boxNumber, sheet.boxTheme, sheet.group);
    for (const placement of sheet.placements) target.entries.push({ barcode: register(placement.photo), sheet: sheet.number + startSheet - 1 });
  }
  for (const { photo, reason } of plan.omitted || []) {
    section(photo.boxNumber, photo.boxTheme, photo.hasGroups ? photo.group : '').excluded.push({ barcode: register(photo), reason });
  }
  return [...groups.values()].sort((a, b) => compare(a.boxNumber, b.boxNumber) || compare(a.group, b.group)).map(section => ({
    ...section, entries: section.entries.sort((a, b) => compare(a.barcode, b.barcode)), excluded: section.excluded.sort((a, b) => compare(a.barcode, b.barcode)) }));
}

// Index pages follow the templates and have their own page labels.
export function appendAlbumIndex(doc, plan, { startSheet = 1 } = {}) {
  const sections = albumIndexSections(plan, startSheet);
  const pages = [];
  function newPage(section, subtitle) {
    doc.addPage('a4', 'portrait'); pages.push(doc.internal.getNumberOfPages());
    doc.setFont('helvetica', 'bold'); doc.setFontSize(17); doc.setTextColor(35, 60, 75);
    doc.text(`Índice por barcode - Caja ${section.boxNumber}`, 16, 19);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(10);
    const heading = doc.splitTextToSize([section.boxTheme, section.group].filter(Boolean).join(' / '), 176);
    doc.text(heading.slice(0, 2), 16, 26);
    doc.setFontSize(9); doc.text(subtitle, 16, 39);
  }
  for (const section of sections) {
    const rows = 54, columns = 3, capacity = rows * columns;
    for (let start = 0; start < section.entries.length; start += capacity) {
      const entries = section.entries.slice(start, start + capacity);
      newPage(section, `${section.entries.length} fotos con hoja de guarda. Orden por barcode, de arriba hacia abajo en cada columna.`);
      for (let column = 0; column < columns; column++) {
        const x = 16 + column * 60;
        doc.setFont('helvetica', 'bold'); doc.setFontSize(9);
        doc.text('Barcode', x, 49); doc.text('Hoja', x + 49, 49, { align: 'right' });
        doc.setDrawColor(170); doc.setLineWidth(.2); doc.line(x, 51, x + 51, 51);
        for (let row = 0; row < rows; row++) {
          const entry = entries[column * rows + row]; if (!entry) break;
          const y = 56 + row * 4;
          doc.setFont('courier', 'normal'); doc.setFontSize(9);
          let size = 9; while (doc.getTextWidth(entry.barcode) > 37 && size > 5) doc.setFontSize(size -= .25);
          doc.text(entry.barcode, x, y, { maxWidth: 37 });
          doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.text(String(entry.sheet), x + 49, y, { align: 'right' });
        }
      }
    }
    if (section.excluded.length) {
      let y = 0;
      for (const entry of section.excluded) {
        const lines = doc.splitTextToSize(`${entry.barcode} - ${entry.reason}`, 176);
        if (!y || y + lines.length * 4.5 > 274) {
          newPage(section, `${section.excluded.length} fotos excluidas de las ranuras. Sin hoja de guarda asignada en esta distribución.`);
          y = 51; doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
        }
        doc.text(lines, 16, y); y += Math.max(6, lines.length * 4.5 + 1.5);
      }
    }
  }
  pages.forEach((page, index) => {
    doc.setPage(page); doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(80);
    doc.text(`Índice ${index + 1} de ${pages.length}`, 194, 286, { align: 'right' });
  });
  return doc;
}
