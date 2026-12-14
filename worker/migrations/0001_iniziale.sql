-- Archivio del servizio in rete (Cloudflare D1, SQLite).
-- I cambi del viaggio sono CIFRATI dal telefono: qui c'è solo un blob illeggibile.

-- Un viaggio condiviso: identificativo casuale e impronta (SHA-256) del segreto di scrittura.
CREATE TABLE viaggi (
  id TEXT PRIMARY KEY,
  impronta TEXT NOT NULL,
  creato TEXT NOT NULL,
  usato TEXT NOT NULL,
  byte INTEGER NOT NULL DEFAULT 0
);

-- I cambi, in ordine di arrivo (seq). Il blob è iv + testo cifrato AES-GCM, in base64url.
CREATE TABLE cambi (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  viaggio TEXT NOT NULL,
  id TEXT NOT NULL,
  ora TEXT NOT NULL,
  telefono TEXT NOT NULL,
  blob TEXT NOT NULL,
  ricevuto TEXT NOT NULL,
  UNIQUE (viaggio, id)
);
CREATE INDEX cambi_viaggio_seq ON cambi (viaggio, seq);
CREATE INDEX cambi_viaggio_ricevuto ON cambi (viaggio, ricevuto);

-- Sentinella: dati in chiaro che servono ai controlli (classe "quando serve"), uno per viaggio.
CREATE TABLE sentinella (
  viaggio TEXT PRIMARY KEY,
  dati TEXT NOT NULL,
  aggiornato TEXT NOT NULL
);

-- Iscrizioni alle notifiche push (una per telefono).
CREATE TABLE iscrizioni (
  viaggio TEXT NOT NULL,
  telefono TEXT NOT NULL,
  endpoint TEXT NOT NULL,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  creato TEXT NOT NULL,
  PRIMARY KEY (viaggio, telefono)
);

-- Eventi preparati dalla Sentinella. "chiave" evita di ripetere lo stesso avviso.
CREATE TABLE eventi (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  viaggio TEXT NOT NULL,
  chiave TEXT NOT NULL,
  dati TEXT NOT NULL,
  creato TEXT NOT NULL,
  UNIQUE (viaggio, chiave)
);
CREATE INDEX eventi_viaggio_seq ON eventi (viaggio, seq);

-- Contatori per i limiti di frequenza (chiave + finestra di tempo).
CREATE TABLE limiti (
  chiave TEXT NOT NULL,
  finestra INTEGER NOT NULL,
  n INTEGER NOT NULL,
  PRIMARY KEY (chiave, finestra)
);
