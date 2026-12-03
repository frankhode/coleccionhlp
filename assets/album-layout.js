import { shapePoints, validateShape } from './album-shape.js';
export const PAGE = {
    width: 210,
    height: 297,
    left: 25,
    right: 8,
    top: 20,
    bottom: 17,
    gap: 3,
    labelHeight: 10,
    labelMinWidth: 59,
    barcodeModule: 0.25,
    quietModules: 10,
    slot: 7,
    slotExtension: 1
};
export function guidePoints(p) {
    const points = shapePoints(p.photo.width, p.photo.height, p.photo.shape);
    return points.map((v)=>p.rotated ? {
            x: p.x + p.photo.height - v.y,
            y: p.y + v.x
        } : {
            x: p.x + v.x,
            y: p.y + v.y
        });
}
export function cutSegments(p) {
    const { x, y, width: w, height: h } = p, s = Math.min(PAGE.slot, w / 5, h / 5), e = PAGE.slotExtension;
    const kind = p.photo?.shape?.kind || 'rectangle';
    const extend = (a, b)=>{
        const length = Math.hypot(b.x - a.x, b.y - a.y);
        const dx = (b.x - a.x) / length * e, dy = (b.y - a.y) / length * e;
        return [
            a.x - dx,
            a.y - dy,
            b.x + dx,
            b.y + dy
        ];
    };
    if (kind === 'circle' || kind === 'oval') {
        const a = w / 2, b = h / 2;
        return [
            Math.PI / 4,
            3 * Math.PI / 4,
            5 * Math.PI / 4,
            7 * Math.PI / 4
        ].map((t)=>{
            const support = 1 / Math.hypot(Math.cos(t) / a, Math.sin(t) / b);
            const depth = Math.min(2, Math.min(a, b) / 10), angle = Math.acos(1 - depth / support);
            return extend({
                x: x + a + a * Math.cos(t - angle),
                y: y + b + b * Math.sin(t - angle)
            }, {
                x: x + a + a * Math.cos(t + angle),
                y: y + b + b * Math.sin(t + angle)
            });
        });
    }
    if (kind === 'quadrilateral' && p.photo) {
        const points = guidePoints(p);
        return points.map((v, i)=>{
            const prev = points[(i + 3) % 4], next = points[(i + 1) % 4];
            const before = Math.hypot(prev.x - v.x, prev.y - v.y), after = Math.hypot(next.x - v.x, next.y - v.y);
            const offset = Math.min(PAGE.slot, before / 5, after / 5);
            return extend({
                x: v.x + (prev.x - v.x) * offset / before,
                y: v.y + (prev.y - v.y) * offset / before
            }, {
                x: v.x + (next.x - v.x) * offset / after,
                y: v.y + (next.y - v.y) * offset / after
            });
        });
    }
    return [
        [
            x - e,
            y + s + e,
            x + s + e,
            y - e
        ],
        [
            x + w - s - e,
            y - e,
            x + w + e,
            y + s + e
        ],
        [
            x - e,
            y + h - s - e,
            x + s + e,
            y + h + e
        ],
        [
            x + w - s - e,
            y + h + e,
            x + w + e,
            y + h - s - e
        ]
    ];
}
const EPS = 0.000001;
const inside = (a, b)=>a.x >= b.x - EPS && a.y >= b.y - EPS && a.x + a.w <= b.x + b.w + EPS && a.y + a.h <= b.y + b.h + EPS;
function split(free, used) {
    const next = [];
    for (const r of free){
        if (used.x >= r.x + r.w - EPS || used.x + used.w <= r.x + EPS || used.y >= r.y + r.h - EPS || used.y + used.h <= r.y + EPS) {
            next.push(r);
            continue;
        }
        if (used.x > r.x + EPS) next.push({
            x: r.x,
            y: r.y,
            w: used.x - r.x,
            h: r.h
        });
        if (used.x + used.w < r.x + r.w - EPS) next.push({
            x: used.x + used.w,
            y: r.y,
            w: r.x + r.w - used.x - used.w,
            h: r.h
        });
        if (used.y > r.y + EPS) next.push({
            x: r.x,
            y: r.y,
            w: r.w,
            h: used.y - r.y
        });
        if (used.y + used.h < r.y + r.h - EPS) next.push({
            x: r.x,
            y: used.y + used.h,
            w: r.w,
            h: r.y + r.h - used.y - used.h
        });
    }
    return next.filter((r, i)=>!next.some((other, j)=>j !== i && inside(r, other) && (!inside(other, r) || j < i)));
}
function variants(item, rotate) {
    return [
        false,
        ...rotate && item.photo.width !== item.photo.height ? [
            true
        ] : []
    ].map((rotated)=>{
        const width = rotated ? item.photo.height : item.photo.width, height = rotated ? item.photo.width : item.photo.height;
        return {
            width,
            height,
            blockWidth: Math.max(width, item.barcodeWidth, PAGE.labelMinWidth),
            blockHeight: height + PAGE.labelHeight,
            rotated
        };
    });
}
function score(r, w, h, mode) {
    const a = r.w - w, b = r.h - h;
    return mode === 0 ? [
        Math.min(a, b),
        Math.max(a, b),
        r.y,
        r.x
    ] : mode === 1 ? [
        r.w * r.h - w * h,
        Math.min(a, b),
        r.y,
        r.x
    ] : mode === 2 ? [
        r.y + h,
        r.x,
        Math.min(a, b),
        r.w * r.h - w * h
    ] : [
        Math.max(a, b),
        Math.min(a, b),
        r.y,
        r.x
    ];
}
const better = (a, b)=>{
    for(let i = 0; i < a.length; i++){
        if (a[i] < b[i] - EPS) return true;
        if (a[i] > b[i] + EPS) return false;
    }
    return false;
};
function pack(items, rotate, mode) {
    const width = PAGE.width - PAGE.left - PAGE.right, height = PAGE.height - PAGE.top - PAGE.bottom;
    const pages = [];
    for (const item of items){
        let chosen = null;
        for(let page = 0; page < pages.length; page++)for (const r of pages[page].free)for (const v of variants(item, rotate)){
            const w = v.blockWidth + PAGE.gap, h = v.blockHeight + PAGE.gap;
            if (w <= r.w + EPS && h <= r.h + EPS) {
                const rank = [
                    page,
                    ...score(r, w, h, mode)
                ];
                if (!chosen || better(rank, chosen.rank)) chosen = {
                    page,
                    r,
                    v,
                    rank
                };
            }
        }
        if (!chosen) {
            const page = pages.length, r = {
                x: 0,
                y: 0,
                w: width + PAGE.gap,
                h: height + PAGE.gap
            };
            pages.push({
                free: [
                    r
                ],
                placements: []
            });
            for (const v of variants(item, rotate))if (v.blockWidth <= width + EPS && v.blockHeight <= height + EPS) {
                const rank = score(r, v.blockWidth + PAGE.gap, v.blockHeight + PAGE.gap, mode);
                if (!chosen || better(rank, chosen.rank)) chosen = {
                    page,
                    r,
                    v,
                    rank
                };
            }
        }
        if (!chosen) throw new Error('No se encontró una posición para ' + item.photo.barcode);
        const { page, r, v } = chosen;
        const x = PAGE.left + r.x + (v.blockWidth - v.width) / 2, y = PAGE.top + r.y;
        pages[page].placements.push({
            photo: item.photo,
            x,
            y,
            ...v
        });
        pages[page].free = split(pages[page].free, {
            x: r.x,
            y: r.y,
            w: v.blockWidth + PAGE.gap,
            h: v.blockHeight + PAGE.gap
        });
    }
    return pages.map((p)=>p.placements);
}
function optimize(items, rotate) {
    items = [
        ...items
    ].sort((a, b)=>a.photo.barcode.localeCompare(b.photo.barcode));
    const keys = [
        (p)=>p.photo.width * p.photo.height,
        (p)=>Math.max(p.photo.width, p.photo.height),
        (p)=>Math.min(p.photo.width, p.photo.height),
        (p)=>p.photo.width + p.photo.height,
        (p)=>p.photo.width,
        (p)=>p.photo.height
    ];
    const orders = keys.flatMap((key)=>[
            items.toSorted((a, b)=>key(b) - key(a) || a.photo.barcode.localeCompare(b.photo.barcode)),
            items.toSorted((a, b)=>key(a) - key(b) || a.photo.barcode.localeCompare(b.photo.barcode))
        ]);
    if (items.length <= 120) {
        let seed = 20261202;
        for(let attempt = 0; attempt < 60; attempt++){
            const copy = [
                ...items
            ];
            for(let i = copy.length - 1; i > 0; i--){
                seed = Math.imul(seed, 1664525) + 1013904223 >>> 0;
                const j = seed % (i + 1);
                [copy[i], copy[j]] = [
                    copy[j],
                    copy[i]
                ];
            }
            orders.push(copy);
        }
    }
    let best = null, bestWaste = Infinity;
    for (const order of orders)for(let mode = 0; mode < 4; mode++){
        const result = pack(order, rotate, mode);
        const waste = result.reduce((sum, page)=>sum + Math.max(...page.map((p)=>p.y + p.blockHeight)), 0);
        if (!best || result.length < best.length || result.length === best.length && waste < bestWaste) {
            best = result;
            bestWaste = waste;
        }
    }
    return best || [];
}
export function planAlbum(photos, barcodeWidth, rotate = true) {
    const omitted = [], groups = new Map(), width = PAGE.width - PAGE.left - PAGE.right, height = PAGE.height - PAGE.top - PAGE.bottom;
    const rigidGroups = new Map();
    const ids = new Set();
    for (const photo of photos){
        if (ids.has(photo.id)) throw new Error('Registro duplicado: ' + photo.barcode);
        ids.add(photo.id);
        let reason = '';
        if (photo.rigid === true) reason = 'Soporte rígido';
        else if (photo.rigid !== false) reason = 'Soporte sin consignar';
        else if (!photo.boxNumber?.trim() || !photo.boxTheme?.trim() || typeof photo.hasGroups !== 'boolean' || photo.hasGroups && !photo.group?.trim()) reason = 'Falta completar caja o grupo';
        else if (!Number.isFinite(photo.width) || !Number.isFinite(photo.height) || photo.width <= 0 || photo.height <= 0) reason = 'Medidas inválidas';
        if (!reason) {
            try {
                validateShape(photo.shape, photo.width, photo.height);
            } catch  {
                reason = 'Forma o medidas de contorno inválidas';
            }
        }
        let item;
        if (!reason) {
            try {
                item = {
                    photo,
                    barcodeWidth: barcodeWidth(photo.barcode)
                };
                if (!Number.isFinite(item.barcodeWidth) || item.barcodeWidth <= 0) throw new Error();
                if (!variants(item, rotate).some((v)=>v.blockWidth <= width + EPS && v.blockHeight <= height + EPS)) reason = 'No entra en A4 con margen y etiqueta';
            } catch  {
                reason = 'Código no compatible con Code 128';
            }
        }
        if (reason || !item) {
            omitted.push({
                photo,
                reason
            });
            if (photo.rigid === true) {
                const key = JSON.stringify([
                    photo.boxNumber || 'Sin consignar',
                    photo.boxTheme || 'Sin consignar',
                    photo.hasGroups ? photo.group || '' : ''
                ]);
                rigidGroups.set(key, [
                    ...rigidGroups.get(key) || [],
                    photo
                ]);
                if (!groups.has(key)) groups.set(key, []);
            }
            continue;
        }
        const key = JSON.stringify([
            photo.boxNumber,
            photo.boxTheme,
            photo.hasGroups ? photo.group : ''
        ]);
        groups.set(key, [
            ...groups.get(key) || [],
            item
        ]);
    }
    const sheets = [];
    for (const [key, items] of [
        ...groups.entries()
    ].sort(([a], [b])=>a.localeCompare(b, 'es', {
            numeric: true
        }))){
        const [boxNumber, boxTheme, group] = JSON.parse(key);
        const groupSheets = optimize(items, rotate).map((placements, index)=>({
                boxNumber,
                boxTheme,
                group,
                number: index + 1,
                placements: placements.toSorted((a, b)=>a.y - b.y || a.x - b.x)
            }));
        const rigid = rigidGroups.get(key) || [];
        if (rigid.length) {
            const codes = rigid.toSorted((a, b)=>a.barcode.localeCompare(b.barcode, 'es', {
                    numeric: true
                })).map((p)=>p.barcode);
            const lines = [];
            for (const code of codes){
                const parts = code.match(/.{1,95}/g) || [
                    'Sin código'
                ];
                for (const part of parts){
                    const last = lines.length - 1;
                    if (last >= 0 && lines[last].length + 3 + part.length <= 95) lines[last] += ' / ' + part;
                    else lines.push(part);
                }
            }
            if (groupSheets.length && lines.length <= 2) groupSheets[groupSheets.length - 1].rigidNote = {
                count: rigid.length,
                lines
            };
            else for(let i = 0; i < lines.length; i += 60)groupSheets.push({
                boxNumber,
                boxTheme,
                group,
                number: groupSheets.length + 1,
                placements: [],
                referenceOnly: true,
                rigidNote: {
                    count: rigid.length,
                    lines: lines.slice(i, i + 60)
                }
            });
        }
        sheets.push(...groupSheets);
    }
    return {
        sheets,
        omitted,
        count: sheets.reduce((n, s)=>n + s.placements.length, 0)
    };
}
