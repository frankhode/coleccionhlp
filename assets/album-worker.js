// JsBarcode only needs a browser-global alias when encoding into an object.
globalThis.window = globalThis;
const planner = import('./album-plan.js');
// Install the listener before awaiting imports so the initial request is never lost.
self.onmessage = async ({ data }) => {
  try {
    const { createAlbumPlan } = await planner;
    self.postMessage({ plan: createAlbumPlan(data.photos, data.rotate) });
  } catch (error) { self.postMessage({ error: error.message || 'No se pudieron distribuir las fotos.' }); }
};
