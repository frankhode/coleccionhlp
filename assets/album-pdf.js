import { barcodePattern } from './album-plan.js';
export { createAlbumPlan } from './album-plan.js';
import './vendor/jspdf.umd.min.js';
const {jsPDF}=globalThis.jspdf;
import { PAGE, planAlbum, cutSegments, guidePoints } from './album-layout.js';
import { shapeLabel } from './album-shape.js';
import { appendAlbumIndex } from './album-index.js';
function barcode(doc, code, x, y, photoWidth) {
    const pattern = barcodePattern(code), bw = pattern.length * PAGE.barcodeModule;
    const start = x + (photoWidth - bw) / 2;
    doc.setFillColor(0, 0, 0);
    for(let i = 0; i < pattern.length;){
        if (pattern[i] !== '1') {
            i++;
            continue;
        }
        let end = i + 1;
        while(pattern[end] === '1')end++;
        doc.rect(start + i * PAGE.barcodeModule, y, (end - i) * PAGE.barcodeModule, 6, 'F');
        i = end;
    }
}
function photoGuide(doc, p) {
    const { x, y, width: w, height: h } = p;
    doc.setDrawColor(193);
    doc.setLineWidth(0.12);
    doc.setLineDashPattern([
        1,
        1
    ], 0);
    if (p.photo.shape?.kind === 'oval' || p.photo.shape?.kind === 'circle') doc.ellipse(x + w / 2, y + h / 2, w / 2, h / 2);
    else {
        const points = guidePoints(p);
        points.forEach((v, i)=>{
            const next = points[(i + 1) % points.length];
            doc.line(v.x, v.y, next.x, next.y);
        });
    }
    doc.setLineDashPattern([], 0);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(169);
    const size = `${p.photo.shape?.kind === 'quadrilateral' ? 'Total: ' : ''}${p.photo.height.toLocaleString('es-AR')} × ${p.photo.width.toLocaleString('es-AR')} mm`;
    doc.text(size, x + w / 2, y + h / 2, {
        align: 'center'
    });
    const notes = [
        p.photo.shape && p.photo.shape.kind !== 'rectangle' ? shapeLabel(p.photo.shape) : '',
        p.rotated ? 'Girada 90°' : ''
    ].filter(Boolean);
    doc.setFontSize(7);
    notes.forEach((note, i)=>doc.text(note, x + w / 2, y + h / 2 + 4 + i * 4, {
            align: 'center'
        }));
    doc.setDrawColor(0);
    doc.setLineWidth(0.3);
    cutSegments(p).forEach(([x1, y1, x2, y2])=>doc.line(x1, y1, x2, y2));
    barcode(doc, p.photo.barcode, x, y + h + 1, w);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(0);
    const box = 2.2, labelGap = 1.1, itemGap = 3;
    const labels = [
        'Catalogado',
        'Digitalizado'
    ];
    const widths = labels.map((label)=>box + labelGap + doc.getTextWidth(label));
    doc.setFont('courier', 'normal');
    const codeWidth = doc.getTextWidth(p.photo.barcode);
    let labelX = x + (w - codeWidth - widths[0] - widths[1] - itemGap * 2) / 2;
    doc.text(p.photo.barcode, labelX, y + h + 9.5);
    labelX += codeWidth + itemGap;
    doc.setFont('helvetica', 'normal');
    doc.setDrawColor(0);
    doc.setLineWidth(0.18);
    labels.forEach((label, i)=>{
        doc.rect(labelX, y + h + 7.6, box, box);
        doc.text(label, labelX + box + labelGap, y + h + 9.5);
        labelX += widths[i] + itemGap;
    });
}
export function renderAlbumPdf(plan, { startSheet = 1, includeIndex = false } = {}) {
    if (!plan.sheets.length) throw new Error('No hay fotos aptas que entren en las hojas A4.');
    if (!Number.isInteger(startSheet) || startSheet < 1 || startSheet > 99999) throw new Error('El número inicial de hoja debe ser un entero entre 1 y 99999.');
    const doc = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
        compress: true,
        precision: 4
    });
    doc.setProperties({
        title: 'Fototeca · Hojas para álbumes',
        subject: 'Plantillas A4 a tamaño real con ranuras y códigos Code 128',
        creator: 'Colección HLP'
    });
    for(let index = 0; index < plan.sheets.length; index++){
        if (index) doc.addPage('a4', 'portrait');
        const sheet = plan.sheets[index], title = `Caja ${sheet.boxNumber} - ${sheet.boxTheme} / ${sheet.group || 'Sin grupo'} / Hoja ${sheet.number + startSheet - 1}`;
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(0);
        let titleSize = 11;
        doc.setFontSize(titleSize);
        while(doc.getTextWidth(title) > 177 && titleSize > 8.5){
            titleSize -= 0.25;
            doc.setFontSize(titleSize);
        }
        let titleLines = doc.splitTextToSize(title, 177);
        while(titleLines.length > 2 && titleSize > 6){
            titleSize -= 0.25;
            doc.setFontSize(titleSize);
            titleLines = doc.splitTextToSize(title, 177);
        }
        titleLines.forEach((line, i)=>doc.text(line, PAGE.left, titleLines.length > 2 ? 7 + i * 3.5 : (titleLines.length > 1 ? 8.5 : 10.5) + i * 4));
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.5);
        doc.setTextColor(110);
        if (titleLines.length <= 2) doc.text(sheet.referenceOnly ? 'Referencia del grupo' : `${sheet.placements.length} ${sheet.placements.length === 1 ? 'foto' : 'fotos'}`, 202, 15.5, {
            align: 'right'
        });
        sheet.placements.forEach((p)=>photoGuide(doc, p));
        if (sheet.rigidNote) {
            const noteY = sheet.referenceOnly ? 26 : 284.5;
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(8.5);
            doc.setTextColor(0);
            doc.text(`Excluidas por soporte rígido (${sheet.rigidNote.count})`, PAGE.left, noteY);
            doc.setFont('courier', 'normal');
            doc.setFontSize(8);
            sheet.rigidNote.lines.forEach((line, i)=>doc.text(line, PAGE.left, noteY + 4 + i * 4));
        }
    }
    if (includeIndex) appendAlbumIndex(doc, plan, { startSheet });
    return doc;
}
export function albumFilename(plan, startSheet = 1, includeIndex = false) {
    const sheet = plan.sheets[0];
    const name = plan.sheets.every((p)=>p.boxNumber === sheet.boxNumber && p.group === sheet.group) ? `Caja_${sheet.boxNumber}_${sheet.group || 'Sin_grupo'}_A4` : 'Fototeca_hojas_A4';
    const last = Math.max(...plan.sheets.map(p => p.number)) + startSheet - 1;
    return name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 150) + `_hojas_${startSheet}-${last}${includeIndex ? '_con_indice' : ''}.pdf`;
}
