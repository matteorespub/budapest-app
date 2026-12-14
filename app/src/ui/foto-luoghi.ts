// Foto dei luoghi più noti, tenute nell'app (Wikimedia Commons, ridotte a 640 px): servono senza Google.
// Con la chiave di Google la foto viene da Google e ha la precedenza.

const FOTO: [RegExp, string][] = [
  [/parlament|orsz[aá]gh[aá]z/i, 'parlamento'], [/basilica|szent istv/i, 'basilica'], [/bastion|hal[aá]szb/i, 'bastione'],
  [/castell|palazzo reale|galleria nazionale/i, 'castello'], [/ponte delle catene|l[aá]nch[ií]d|crociera/i, 'catene'], [/gell[eé]rt/i, 'gellert'],
  [/mercato centrale|v[aá]s[aá]rcsarnok/i, 'mercato'], [/v[oö]r[oö]smarty|mercatin|natale|avvento/i, 'natale'], [/opera/i, 'opera'],
  [/sinagog|doh[aá]ny/i, 'sinagoga'], [/sz[eé]chenyi/i, 'szechenyi'], [/szimpla|ruin bar/i, 'szimpla'], [/belle arti|sz[eé]pm/i, 'belle'],
];

export const CREDITI_FOTO = 'Foto: Wikimedia Commons, Godot13 (CC BY-SA 4.0), Karl Gruber (CC BY-SA 3.0 at), Robot8A (CC BY-SA 4.0), Erudy (pubblico dominio), Perituss (CC0), HartOve (CC BY 4.0), Jules Verne Times Two (CC BY-SA 4.0), Jakub Hałun (CC BY-SA 4.0), Acediscovery (CC BY 4.0), Marc Ryckaert (CC BY 3.0), Yelkrokoyade (CC BY-SA 3.0), Wilfredo Rodríguez (CC0), Jeremy Oakley (CC BY 2.0).';

/** La foto nell'app per un luogo, dal nome; null se non c'è. */
export function fotoStatica(nome: string): string | null {
  const f = FOTO.find(([re]) => re.test(nome));
  return f ? `${import.meta.env.BASE_URL}foto/${f[1]}.jpg` : null;
}
