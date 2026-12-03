export const shapeNames = {
    rectangle: 'Rectángulo',
    oval: 'Óvalo',
    circle: 'Círculo',
    quadrilateral: 'Cuatro lados desparejos'
};
export function shapeLabel(shape) {
    return shapeNames[shape?.kind || 'rectangle'];
}
function measure(value, label) {
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0 || value > 3000) throw new Error(`${label}: ingresá una medida mayor que 0 y de hasta 3000 mm.`);
    return value;
}
export function quadGeometry(m) {
    for (const [key, label] of Object.entries({
        top: 'Ancho superior',
        bottom: 'Ancho inferior',
        left: 'Alto izquierdo',
        right: 'Alto derecho',
        diagonal: 'Diagonal'
    }))measure(m[key], label);
    const { top, bottom, left, right, diagonal: d } = m;
    const cx = (top * top + d * d - right * right) / (2 * top), cy2 = d * d - cx * cx;
    const along = (left * left + d * d - bottom * bottom) / (2 * d), across2 = left * left - along * along;
    if (cy2 <= 0 || across2 <= 0) throw new Error('Los lados y la diagonal no pueden formar esta figura. Revisá las medidas.');
    const cy = Math.sqrt(cy2), across = Math.sqrt(across2);
    const raw = [
        {
            x: 0,
            y: 0
        },
        {
            x: top,
            y: 0
        },
        {
            x: cx,
            y: cy
        },
        {
            x: (along * cx - across * cy) / d,
            y: (along * cy + across * cx) / d
        }
    ];
    for(let i = 0; i < 4; i++){
        const a = raw[i], b = raw[(i + 1) % 4], c = raw[(i + 2) % 4];
        if ((b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x) <= .01) throw new Error('Las medidas deben formar cuatro lados convexos, sin cruces ni entrantes.');
    }
    const minX = Math.min(...raw.map((p)=>p.x)), minY = Math.min(...raw.map((p)=>p.y));
    const points = raw.map((p)=>({
            x: p.x - minX,
            y: p.y - minY
        }));
    const width = Math.max(...points.map((p)=>p.x)), height = Math.max(...points.map((p)=>p.y));
    measure(width, 'Ancho total');
    measure(height, 'Alto total');
    return {
        points,
        width,
        height
    };
}
export function validateShape(raw, width, height) {
    if (raw === undefined) return undefined;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Forma inválida.');
    const s = raw;
    if (![
        'rectangle',
        'oval',
        'circle',
        'quadrilateral'
    ].includes(String(s.kind))) throw new Error('Elegí una forma válida.');
    if (s.kind === 'quadrilateral') {
        const m = {
            top: measure(s.top, 'Ancho superior'),
            bottom: measure(s.bottom, 'Ancho inferior'),
            left: measure(s.left, 'Alto izquierdo'),
            right: measure(s.right, 'Alto derecho'),
            diagonal: measure(s.diagonal, 'Diagonal')
        };
        const geometry = quadGeometry(m);
        if (Math.abs(width - geometry.width) > .05 || Math.abs(height - geometry.height) > .05) throw new Error('El tamaño total no coincide con los lados y la diagonal.');
        return {
            kind: 'quadrilateral',
            ...m
        };
    }
    if (s.kind === 'circle' && Math.abs(width - height) > .01) throw new Error('El círculo debe tener el mismo diámetro en alto y ancho.');
    return {
        kind: s.kind
    };
}
export function shapePoints(width, height, shape) {
    return shape?.kind === 'quadrilateral' ? quadGeometry(shape).points : [
        {
            x: 0,
            y: 0
        },
        {
            x: width,
            y: 0
        },
        {
            x: width,
            y: height
        },
        {
            x: 0,
            y: height
        }
    ];
}
export function shapeKey(shape) {
    return shape?.kind === 'quadrilateral' ? JSON.stringify(shape) : shape?.kind || 'rectangle';
}
