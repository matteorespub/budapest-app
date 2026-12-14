// Coordinate da un link di Google Maps, senza chiamare servizi esterni.
// Funziona con i link lunghi (quelli con @lat,lng o !3d...!4d...). I link brevi (maps.app.goo.gl)
// vanno aperti nel browser e ricopiati, oppure si scrive l'indirizzo.

export interface DaLink { lat: number; lng: number; nome?: string }

export function leggiLinkMappe(link: string): DaLink | 'breve' | null {
  const s = link.trim();
  if (/^https?:\/\/(maps\.app\.goo\.gl|goo\.gl\/maps)\//i.test(s)) return 'breve';
  if (!/google\.[a-z.]+\/maps|maps\.google\./i.test(s)) return null;
  let m = s.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/); // posizione del luogo, più precisa
  if (!m) m = s.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);   // centro della mappa
  if (!m) m = s.match(/[?&](?:q|query|ll)=(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/);
  if (!m) return null;
  const lat = Number(m[1]), lng = Number(m[2]);
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  const nome = s.match(/\/place\/([^/@]+)/)?.[1];
  return { lat, lng, nome: nome ? decodeURIComponent(nome.replace(/\+/g, ' ')) : undefined };
}

/** Distanza in linea d'aria (km). */
export function distanzaKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371, r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
