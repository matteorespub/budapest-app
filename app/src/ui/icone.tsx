// Icone disegnate a mano, a tratto, coerenti con i prototipi.
const P = { fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' } as const;

export const Icone = {
  adesso: () => <svg viewBox="0 0 24 24" {...P}><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></svg>,
  prepara: () => <svg viewBox="0 0 24 24" {...P}><path d="M4 5.5 9 3.5l6 2 5-2v15l-5 2-6-2-5 2z" /><path d="M9 3.5v15M15 5.5v15" /></svg>,
  cerca: () => <svg viewBox="0 0 24 24" {...P}><circle cx="10.5" cy="10.5" r="6" /><path d="m15 15 5 5" /></svg>,
  strumenti: () => <svg viewBox="0 0 24 24" {...P}><rect x="3.5" y="3.5" width="7" height="7" rx="2" /><rect x="13.5" y="3.5" width="7" height="7" rx="2" /><rect x="3.5" y="13.5" width="7" height="7" rx="2" /><rect x="13.5" y="13.5" width="7" height="7" rx="2" /></svg>,
  impostazioni: () => <svg viewBox="0 0 24 24" {...P}><path d="M4 7h9M17 7h3M4 17h3M11 17h9" /><circle cx="15" cy="7" r="2" /><circle cx="9" cy="17" r="2" /></svg>,
  indietro: () => <svg viewBox="0 0 24 24" {...P}><path d="M15 5l-7 7 7 7" /></svg>,
  fotocamera: () => <svg viewBox="0 0 24 24" {...P}><path d="M4 8h3l2-2.5h6L17 8h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></svg>,
  voce: () => <svg viewBox="0 0 24 24" {...P}><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" /></svg>,
  // simboli degli assistenti
  consulente: () => <svg viewBox="0 0 24 24" {...P}><circle cx="12" cy="12" r="9" /><path d="m15.5 8.5-2 5-5 2 2-5z" fill="currentColor" /></svg>,
  guida: () => <svg viewBox="0 0 24 24" fill="currentColor"><ellipse cx="8" cy="9" rx="2.6" ry="3.8" /><ellipse cx="8" cy="15.6" rx="1.8" ry="1.4" /><ellipse cx="16" cy="7.2" rx="2.6" ry="3.8" transform="rotate(8 16 7.2)" /><ellipse cx="15.6" cy="13.8" rx="1.8" ry="1.4" /></svg>,
  cercatore: () => <svg viewBox="0 0 24 24" {...P} stroke-width={2.2}><circle cx="10.5" cy="10.5" r="6" /><path d="m15 15 5 5" /></svg>,
  sentinella: () => <svg viewBox="0 0 24 24" {...P}><path d="M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15z" /><path d="M10 20.5a2 2 0 0 0 4 0" /></svg>,
};
