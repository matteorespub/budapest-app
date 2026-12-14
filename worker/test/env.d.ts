declare namespace Cloudflare {
  interface Env {
    DB: D1Database;
    VAPID_PUBBLICA?: string;
    VAPID_PRIVATA?: string;
    VAPID_SOGGETTO?: string;
  }
}
