// A portal build has no Box Office (src/insights.js): the portals forbid other analytics. Same signature, does nothing.
export function track() {}
export function createInsights() { return { load() {}, sync() {}, injected: false }; }
