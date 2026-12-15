// Mappa MapLibre con lo stile OpenFreeMap ricolorato per tema. Si carica solo quando serve.
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Map as MLMap, StyleSpecification } from 'maplibre-gl';
import { decodificaPolilinea } from '../motore/servizi';

export interface Segnaposto { lat: number; lng: number; testo: string; colore?: string; casa?: boolean; titolo?: string; onTocca?: () => void }
export interface Tratto { da: [number, number]; a: [number, number]; modo: 'piedi' | 'mezzi'; poly?: string; colore: string }

let base: Promise<StyleSpecification> | null = null;
// se il primo tentativo fallisce (senza rete) non si ricorda l'errore: al prossimo si riprova
export const stileBase = () => (base ??= fetch('https://tiles.openfreemap.org/styles/positron')
  .then((r) => { if (!r.ok) throw new Error('stile'); return r.json() as Promise<StyleSpecification>; })
  .catch((e) => { base = null; throw e; }));

export function ricolora(s: StyleSpecification, notte: boolean): StyleSpecification {
  const c = notte ? { bg: '#12151A', wa: '#1F3340', bu: '#1B1F26', rd: '#2A303A', lb: '#8A919B', pk: '#14201B' } : { bg: '#F4F5F7', wa: '#BFD7EA', bu: '#E7E9ED', rd: '#FFFFFF', lb: '#6E747E', pk: '#E3EFE6' };
  const out = JSON.parse(JSON.stringify(s)) as StyleSpecification;
  for (const l of out.layers as { id: string; type: string; paint?: Record<string, unknown> }[]) {
    const p = (l.paint ??= {});
    if (l.id === 'background') p['background-color'] = c.bg;
    else if (l.id === 'water' || l.id === 'waterway') p[l.type === 'fill' ? 'fill-color' : 'line-color'] = c.wa;
    else if (l.id === 'park' || l.id === 'landcover_wood') p['fill-color'] = c.pk;
    else if (l.id === 'landuse_residential') p['fill-color'] = c.bg;
    else if (l.id === 'building') { p['fill-color'] = c.bu; p['fill-outline-color'] = c.bu; }
    else if (l.type === 'line' && /rail|transit/.test(l.id)) p['line-color'] = c.bu;
    else if (l.type === 'line' && /highway|road/.test(l.id) && !/casing/.test(l.id)) p['line-color'] = c.rd;
    else if (l.type === 'line' && /casing/.test(l.id)) p['line-color'] = c.bu;
    else if (l.type === 'symbol' && p['text-color']) { p['text-color'] = c.lb; p['text-halo-color'] = c.bg; }
  }
  return out;
}

const CASA = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 11 12 4l8 7v9H4z"/><path d="M10 20v-5h4v5"/></svg>';

/** Mappa ferma (anteprima) o interattiva (a tutto schermo). Segnaposti numerati e tratti del giorno. */
export function Mappa(p: { punti: Segnaposto[]; tratti?: Tratto[]; interattiva?: boolean; altezza?: string; etichetta: string }) {
  const el = useRef<HTMLDivElement>(null);
  const [errore, setErrore] = useState(false);
  const chiave = JSON.stringify([p.punti.map((x) => [x.lat, x.lng, x.testo, x.colore]), p.tratti]);
  useEffect(() => {
    let m: MLMap | null = null;
    let ro: ResizeObserver | null = null;
    let vivo = true;
    (async () => {
      try {
        const [ml, s, w] = await Promise.all([import('maplibre-gl'), stileBase(), import('maplibre-gl/dist/maplibre-gl-worker.mjs?url'), import('maplibre-gl/dist/maplibre-gl.css')]);
        ml.setWorkerUrl(w.default);
        if (!vivo || !el.current) return;
        const notte = document.documentElement.classList.contains('B');
        const b = new ml.LngLatBounds();
        p.punti.forEach((x) => b.extend([x.lng, x.lat]));
        const mm = new ml.Map({ container: el.current, style: ricolora(s, notte), interactive: !!p.interattiva, attributionControl: { compact: true },
          bounds: p.punti.length ? b : undefined, center: p.punti.length ? undefined : [19.05, 47.5], zoom: p.punti.length ? undefined : 12,
          fitBoundsOptions: { padding: p.interattiva ? { top: 90, bottom: 60, left: 40, right: 40 } : 30, maxZoom: 15 } });
        m = mm;
        // dentro un foglio che si apre la misura cambia: la mappa si riadatta e torna a inquadrare tutto
        if (typeof ResizeObserver !== 'undefined' && el.current) {
          let prima = el.current.clientWidth;
          ro = new ResizeObserver(() => { const w = el.current?.clientWidth ?? 0; if (w && w !== prima) { prima = w; mm.resize(); if (p.punti.length > 1) mm.fitBounds(b, { padding: 30, maxZoom: 15, animate: false }); } });
          ro.observe(el.current);
        }
        if (p.interattiva) { mm.dragRotate.disable(); mm.touchZoomRotate.disableRotation(); }
        for (const x of [...p.punti.filter((y) => !y.casa), ...p.punti.filter((y) => y.casa)]) {
          const e = document.createElement(x.onTocca ? 'button' : 'div');
          e.className = 'mk' + (x.casa ? ' casa' : '');
          if (x.casa) e.innerHTML = CASA; else e.textContent = x.testo;
          if (x.colore) e.style.background = x.colore;
          e.setAttribute('aria-label', x.titolo ?? x.testo);
          if (x.onTocca) e.addEventListener('click', (ev) => { ev.stopPropagation(); x.onTocca!(); });
          new ml.Marker({ element: e }).setLngLat([x.lng, x.lat]).addTo(mm);
        }
        mm.on('load', () => {
          // i crediti restano raggiungibili dal tasto (i), ma non coprono la mappa
          el.current?.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show');
          if (!p.tratti?.length) return;
          const f = (modo: 'piedi' | 'mezzi') => ({ type: 'FeatureCollection' as const, features: p.tratti!.filter((t) => t.modo === modo).map((t) => ({
            type: 'Feature' as const, properties: { c: t.colore },
            geometry: { type: 'LineString' as const, coordinates: t.poly ? decodificaPolilinea(t.poly) : [[t.da[1], t.da[0]], [t.a[1], t.a[0]]] } })) });
          mm.addSource('piedi', { type: 'geojson', data: f('piedi') });
          mm.addSource('mezzi', { type: 'geojson', data: f('mezzi') });
          mm.addLayer({ id: 'piedi', type: 'line', source: 'piedi', paint: { 'line-color': ['get', 'c'], 'line-width': 3, 'line-dasharray': [1.2, 1.4] }, layout: { 'line-cap': 'round' } });
          mm.addLayer({ id: 'mezzi', type: 'line', source: 'mezzi', paint: { 'line-color': ['get', 'c'], 'line-width': 5, 'line-opacity': 0.85 }, layout: { 'line-cap': 'round' } });
        });
      } catch { if (vivo) setErrore(true); }
    })();
    return () => { vivo = false; ro?.disconnect(); m?.remove(); };
  }, [chiave, p.interattiva]);
  return (
    <div class="mappa" style={{ height: p.altezza ?? "200px" }} role={p.interattiva ? "region" : "img"} aria-label={p.etichetta}>
      <div ref={el} style="position:absolute;inset:0" />
      {errore && <div class="mappa-err">La mappa non si carica senza rete.</div>}
    </div>
  );
}
