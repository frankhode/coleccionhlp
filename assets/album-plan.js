import './vendor/JsBarcode.all.min.js';
import { PAGE, planAlbum } from './album-layout.js';
const JsBarcode = globalThis.JsBarcode;
const cache = new Map();
export function barcodePattern(code) {
    if (cache.has(code)) return cache.get(code);
    if (!code || code.length > 120 || /[^\x20-\x7E]/.test(code)) throw new Error('Código no compatible con Code 128: ' + code);
    const target = {};
    JsBarcode(target, code, {
        format: 'CODE128',
        displayValue: false,
        margin: 0
    });
    const pattern = target.encodings?.map((e)=>e.data).join('');
    if (!pattern || !/^[01]+$/.test(pattern)) throw new Error('No se pudo generar el código ' + code);
    cache.set(code, pattern);
    return pattern;
}
export function createAlbumPlan(photos, rotate = true) {
    return planAlbum(photos, (code)=>(barcodePattern(code).length + PAGE.quietModules * 2) * PAGE.barcodeModule, rotate);
}
