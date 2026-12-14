// Genera una coppia di chiavi VAPID (P-256) per le notifiche push.
// Stampa un JSON adatto a "wrangler secret bulk": { "VAPID_PUBBLICA": "...", "VAPID_PRIVATA": "..." }.
// La chiave privata non va mai scritta nel repository.
const coppia = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const jwk = await crypto.subtle.exportKey('jwk', coppia.privateKey);
const pubblica = Buffer.from(await crypto.subtle.exportKey('raw', coppia.publicKey)).toString('base64url');
process.stdout.write(JSON.stringify({ VAPID_PUBBLICA: pubblica, VAPID_PRIVATA: jwk.d }));
