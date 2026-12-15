// Icone disegnate a mano, a tratto, coerenti con i prototipi.
const P = { fill: 'none', stroke: 'currentColor', 'stroke-width': 1.75, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' } as const;

export const Icone = {
  adesso: () => <svg viewBox="0 0 24 24" {...P}><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></svg>,
  prepara: () => <svg viewBox="0 0 24 24" {...P}><path d="M4 5.5 9 3.5l6 2 5-2v15l-5 2-6-2-5 2z" /><path d="M9 3.5v15M15 5.5v15" /></svg>,
  cerca: () => <svg viewBox="0 0 24 24" {...P}><circle cx="10.5" cy="10.5" r="6" /><path d="m15 15 5 5" /></svg>,
  strumenti: () => <svg viewBox="0 0 24 24" {...P}><rect x="3.5" y="3.5" width="7" height="7" rx="2" /><rect x="13.5" y="3.5" width="7" height="7" rx="2" /><rect x="3.5" y="13.5" width="7" height="7" rx="2" /><rect x="13.5" y="13.5" width="7" height="7" rx="2" /></svg>,
  impostazioni: () => <svg viewBox="0 0 24 24" {...P}><path d="M4 7h9M17 7h3M4 17h3M11 17h9" /><circle cx="15" cy="7" r="2" /><circle cx="9" cy="17" r="2" /></svg>,
  indietro: () => <svg viewBox="0 0 24 24" {...P}><path d="M15 5l-7 7 7 7" /></svg>,
  fotocamera: () => <svg viewBox="0 0 24 24" {...P}><path d="M4 8h3l2-2.5h6L17 8h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></svg>,
  voce: () => <svg viewBox="0 0 24 24" {...P}><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" /></svg>,
  // fondamenta del sistema (design.md): categorie e comandi, a tratto 1.75 come il resto
  mangiare: () => <svg viewBox="0 0 24 24" {...P}><path d="M7 3v8a2 2 0 0 0 2 2v8M11 3v8a2 2 0 0 1-2 2M17 21V3c-2 1-3 4-3 8h3" /></svg>,
  caffe: () => <svg viewBox="0 0 24 24" {...P}><path d="M4 9h13v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM17 10h1.5a2.5 2.5 0 0 1 0 5H17M8 3.5v2.5M12 3.5v2.5" /></svg>,
  bere: () => <svg viewBox="0 0 24 24" {...P}><path d="M7 3h10l-1 6a4 4 0 0 1-8 0zM12 13v7M8.5 21h7" /></svg>,
  servizi: () => <svg viewBox="0 0 24 24" {...P}><rect x="3.5" y="3.5" width="17" height="17" rx="4" /><path d="M12 8v8M8 12h8" /></svg>,
  info: () => <svg viewBox="0 0 24 24" {...P}><circle cx="12" cy="12" r="8.5" /><path d="M12 11v5M12 7.6v.4" /></svg>,
  luogo: () => <svg viewBox="0 0 24 24" {...P}><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" /><circle cx="12" cy="10" r="2.3" /></svg>,
  avanti: () => <svg viewBox="0 0 24 24" {...P}><path d="M9 5l7 7-7 7" /></svg>,
  chiudi: () => <svg viewBox="0 0 24 24" {...P}><path d="M6 6l12 12M18 6 6 18" /></svg>,
  invia: () => <svg viewBox="0 0 24 24" {...P}><path d="M12 19V5M6 11l6-6 6 6" /></svg>,
  affina: () => <svg viewBox="0 0 24 24" {...P}><path d="M4 7h10M18 7h2M4 17h4M12 17h8" /><circle cx="16" cy="7" r="2" /><circle cx="10" cy="17" r="2" /></svg>,
  mappa: () => <svg viewBox="0 0 24 24" {...P}><path d="M4 5.5 9 3.5l6 2 5-2v15l-5 2-6-2-5 2z" /><path d="M9 3.5v15M15 5.5v15" /></svg>,
  avviso: () => <svg viewBox="0 0 24 24" {...P}><path d="M12 4 2.8 19.5h18.4z" /><path d="M12 10v4.5M12 17.2v.3" /></svg>,
  ok: () => <svg viewBox="0 0 24 24" {...P}><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>,
  fonte: () => <svg viewBox="0 0 24 24" {...P}><path d="M6 3.5h8l4 4v13H6z" /><path d="M14 3.5v4h4M9 12h6M9 16h4" /></svg>,
  stella: () => <svg viewBox="0 0 24 24" fill="currentColor"><path d="m12 3 2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.8l-5.4 2.9 1.1-6.1-4.5-4.2 6.1-.8z" /></svg>,
  // simboli degli assistenti
  consulente: () => <svg viewBox="0 0 24 24" {...P}><circle cx="12" cy="12" r="9" /><path d="m15.5 8.5-2 5-5 2 2-5z" fill="currentColor" /></svg>,
  guida: () => <svg viewBox="0 0 24 24" fill="currentColor"><ellipse cx="8" cy="9" rx="2.6" ry="3.8" /><ellipse cx="8" cy="15.6" rx="1.8" ry="1.4" /><ellipse cx="16" cy="7.2" rx="2.6" ry="3.8" transform="rotate(8 16 7.2)" /><ellipse cx="15.6" cy="13.8" rx="1.8" ry="1.4" /></svg>,
  cercatore: () => <svg viewBox="0 0 24 24" {...P} stroke-width={2.2}><circle cx="10.5" cy="10.5" r="6" /><path d="m15 15 5 5" /></svg>,
  sentinella: () => <svg viewBox="0 0 24 24" {...P}><path d="M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15z" /><path d="M10 20.5a2 2 0 0 0 4 0" /></svg>,
};

export const Mezzi = {
  aereo: () => <svg viewBox="0 0 24 24" {...P}><path d="M10.5 3.5c0-.8.7-1.5 1.5-1.5s1.5.7 1.5 1.5V9l7 4v2l-7-2v5l2 1.5V21L12 20l-3.5 1v-1.5l2-1.5v-5l-7 2v-2l7-4z" /></svg>,
  treno: () => <svg viewBox="0 0 24 24" {...P}><rect x="5" y="3" width="14" height="14" rx="3" /><path d="M5 11h14M9 21l1.5-4M15 21l-1.5-4" /><circle cx="9" cy="14" r=".6" fill="currentColor" /><circle cx="15" cy="14" r=".6" fill="currentColor" /></svg>,
  bus: () => <svg viewBox="0 0 24 24" {...P}><rect x="4" y="3" width="16" height="15" rx="3" /><path d="M4 11h16M7 18v2.5M17 18v2.5" /><circle cx="8" cy="14.5" r=".6" fill="currentColor" /><circle cx="16" cy="14.5" r=".6" fill="currentColor" /></svg>,
  taxi: () => <svg viewBox="0 0 24 24" {...P}><path d="M5 16V11l2-5h10l2 5v5zM3 16h18M6 16v3M18 16v3M10 3.5h4" /></svg>,
  auto: () => <svg viewBox="0 0 24 24" {...P}><path d="M5 16V11l2-5h10l2 5v5zM3 16h18M6 16v3M18 16v3" /></svg>,
  piedi: () => <svg viewBox="0 0 24 24" {...P}><circle cx="13" cy="4.5" r="1.8" /><path d="M10 21l2-6 3 3v3M9 12l2-4.5 4 1.5 2 3M12 15l-1.5-4" /></svg>,
  alloggio: () => <svg viewBox="0 0 24 24" {...P}><path d="M4 11l8-6 8 6v9H4z" /><path d="M10 20v-5h4v5" /></svg>,
  lucchetto: () => <svg viewBox="0 0 24 24" {...P}><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>,
  piano: () => <svg viewBox="0 0 24 24" {...P}><path d="M5 4h14v16H5z" /><path d="M9 9h6M9 13h6M9 17h3" /></svg>,
  chiave: () => <svg viewBox="0 0 24 24" {...P}><circle cx="8" cy="14" r="4" /><path d="M11 11l8-8M16 6l3 3M14 8l2 2" /></svg>,
  rete: () => <svg viewBox="0 0 24 24" {...P}><path d="M3 9a14 14 0 0 1 18 0M6.5 12.5a9 9 0 0 1 11 0M10 16a4 4 0 0 1 4 0" /><circle cx="12" cy="19.5" r="1" fill="currentColor" /><path d="M3 3l18 18" /></svg>,
};
export const iconaMezzo = (m: string) => (Mezzi as Record<string, () => preact.JSX.Element>)[m === 'transfer' ? 'auto' : m === 'metro' || m === 'tram' ? 'treno' : m] ?? Mezzi.auto;
