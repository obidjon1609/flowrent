import fs from 'fs';
import path from 'path';
import { validateExternalUrl } from './universal-api.js';

const CBU_USD_URL = 'https://cbu.uz/uz/arkhiv-kursov-valyut/json/USD/';
const TONAPI_RATES_URL = 'https://tonapi.io/v2/rates?tokens=ton&currencies=usd';
const COINGECKO_TON_URL = 'https://api.coingecko.com/api/v3/simple/price?ids=the-open-network&vs_currencies=usd';

/**
 * Fetch real USD/UZS rate from Central Bank of Uzbekistan (cbu.uz).
 */
export async function fetchCbuUsdUzs() {
  const resp = await fetch(CBU_USD_URL, {
    signal: AbortSignal.timeout(7000),
    headers: { Accept: 'application/json', 'User-Agent': 'FStars-WebApp/1.0' },
  });
  if (!resp.ok) throw new Error(`CBU HTTP ${resp.status}`);
  const data = await resp.json();
  const row = Array.isArray(data) ? data[0] : data;
  const rate = Number(row?.Rate);
  if (!Number.isFinite(rate) || rate <= 0) throw new Error('Invalid CBU rate');
  return { rate, date: row?.Date || '' };
}

/**
 * Fetch real TON/USD market price from TonAPI with CoinGecko fallback.
 */
export async function fetchLiveTonUsd() {
  try {
    const resp = await fetch(TONAPI_RATES_URL, {
      signal: AbortSignal.timeout(7000),
      headers: { Accept: 'application/json', 'User-Agent': 'FStars-WebApp/1.0' },
    });
    if (resp.ok) {
      const data = await resp.json();
      const usd = Number(data?.rates?.TON?.prices?.USD);
      if (Number.isFinite(usd) && usd > 0) return usd;
    }
  } catch {
    // fallback to CoinGecko
  }

  const resp2 = await fetch(COINGECKO_TON_URL, {
    signal: AbortSignal.timeout(7000),
    headers: { Accept: 'application/json', 'User-Agent': 'FStars-WebApp/1.0' },
  });
  if (!resp2.ok) throw new Error(`CoinGecko HTTP ${resp2.status}`);
  const data2 = await resp2.json();
  const usd2 = Number(data2?.['the-open-network']?.usd);
  if (!Number.isFinite(usd2) || usd2 <= 0) throw new Error('Invalid TON/USD rate');
  return usd2;
}

/**
 * Parse real prices if a connected external Telegram Bot exposes JSON (/api/bootstrap, /api/catalog, /prices, etc.)
 */
export async function fetchPricesFromExternalBot(botPricingUrl, authHeaderValue = '') {
  const safeUrl = validateExternalUrl(botPricingUrl);
  const headers = { Accept: 'application/json', 'User-Agent': 'FStars-BotSync/1.0' };
  if (authHeaderValue) {
    headers.Authorization = authHeaderValue.startsWith('Bearer ') ? authHeaderValue : `Bearer ${authHeaderValue}`;
    headers['X-API-Key'] = authHeaderValue.replace(/^Bearer\s+/i, '');
  }

  const resp = await fetch(safeUrl, {
    signal: AbortSignal.timeout(8000),
    headers,
  });
  if (!resp.ok) throw new Error(`Bot API HTTP ${resp.status}`);
  const data = await resp.json();

  const rates = data?.rates || data?.data?.rates || data?.settings || data;
  const products = Array.isArray(data?.products)
    ? data.products
    : Array.isArray(data?.services)
    ? data.services
    : Array.isArray(data?.data?.products)
    ? data.data.products
    : null;
  const nfts = Array.isArray(data?.rent_nfts)
    ? data.rent_nfts
    : Array.isArray(data?.nfts)
    ? data.nfts
    : null;

  return {
    rates: {
      post_star_price_uzs: Number(rates?.post_star_price_uzs || rates?.post_star_price || 0) || null,
      stars_uzs_rate: Number(rates?.stars_uzs_rate || rates?.star_price_uzs || rates?.star_price || 0) || null,
      ton_uzs_rate: Number(rates?.ton_uzs_rate || rates?.ton_price_uzs || 0) || null,
      min_post_stars: Number(rates?.min_post_stars || 0) || null,
    },
    products,
    nfts,
    bot_username: data?.bot?.username || data?.bot_username || '',
  };
}

/**
 * Try reading optional price annotations from the connected Telegram bot's description via Bot API.
 * Example format in bot description if configured: "star=220 post_star=230 ton=10500"
 */
export async function fetchPricesFromTelegramBotProfile(botToken) {
  if (!botToken) return null;
  try {
    const resp = await fetch(`https://api.telegram.org/bot${botToken}/getMyDescription`, {
      signal: AbortSignal.timeout(5000),
    });
    const data = await resp.json();
    const desc = String(data?.result?.description || '');
    if (!desc) return null;
    const out = {};
    const starMatch = desc.match(/(?:stars?_rate|star_uzs|1\s*star)\s*[:=]\s*(\d{2,6})/i);
    const postMatch = desc.match(/(?:post_star|post_stars?)\s*[:=]\s*(\d{2,6})/i);
    const tonMatch = desc.match(/(?:ton_rate|ton_uzs|1\s*ton)\s*[:=]\s*(\d{3,8})/i);
    if (starMatch) out.stars_uzs_rate = Number(starMatch[1]);
    if (postMatch) out.post_star_price_uzs = Number(postMatch[1]);
    if (tonMatch) out.ton_uzs_rate = Number(tonMatch[1]);
    return Object.keys(out).length ? out : null;
  } catch {
    return null;
  }
}

/**
 * Recalculate stars package prices from stars_uzs_rate and ensure every product stays synced.
 */
export function recalculateCatalogPrices(store) {
  const starsRate = Math.max(1, Number(store.settings.stars_uzs_rate || 0));
  if (!starsRate) return;

  for (const prod of store.products) {
    if (prod.category === 'stars') {
      const m = String(prod.api_code || prod.title).match(/(\d+)/);
      const qty = m ? Number(m[1]) : 0;
      if (qty > 0 && prod.price_locked !== true) {
        prod.price_uzs = Math.round(qty * starsRate);
      }
    } else if (prod.base_stars && prod.price_locked !== true) {
      prod.price_uzs = Math.round(Number(prod.base_stars) * starsRate);
    }
  }
}

/**
 * Real Fragment.com live listing scraper (gifts, usernames, numbers) with 5-minute TTL cache.
 */
const fragmentCache = {
  items: [],
  fetchedAt: 0,
  ttlMs: 5 * 60 * 1000,
};

function decodeHtmlEntities(str) {
  return String(str || '')
    .replaceAll('&nbsp;', ' ')
    .replaceAll('&amp;', '&')
    .replaceAll('&#036;', '$')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .trim();
}

function parseTonNumber(raw) {
  const cleaned = String(raw || '').replace(/[^\d.]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export async function fetchLiveFragmentCatalog(force = false) {
  if (!force && fragmentCache.items.length > 0 && Date.now() - fragmentCache.fetchedAt < fragmentCache.ttlMs) {
    return fragmentCache.items;
  }

  const results = [];
  const fetchText = async (url) => {
    const r = await fetch(url, {
      signal: AbortSignal.timeout(8000),
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; FStarsCatalog/1.0)' },
    });
    if (!r.ok) throw new Error(`Fragment HTTP ${r.status}`);
    return r.text();
  };

  // 1. Live Collectible Gifts
  try {
    let html = await fetchText('https://fragment.com/gifts?filter=sale');
    let cards = [...html.matchAll(/<a[^>]+href="(\/gift\/[^"]+)"[^>]*class="tm-grid-item"[\s\S]*?<\/a>/g)];
    if (cards.length === 0) {
      html = await fetchText('https://fragment.com/gifts');
      cards = [...html.matchAll(/<a[^>]+href="(\/gift\/[^"]+)"[^>]*class="tm-grid-item"[\s\S]*?<\/a>/g)];
    }
    for (const m of cards.slice(0, 24)) {
      const href = m[1];
      const block = m[0];
      const name = decodeHtmlEntities(block.match(/<span class="item-name">([^<]+)<\/span>/)?.[1] || 'Telegram Gift');
      const num = decodeHtmlEntities(block.match(/<span class="item-num">([^<]+)<\/span>/)?.[1] || '');
      const priceRaw = block.match(/tm-grid-item-value[^>]*>([^<]+)</)?.[1] || '';
      const status = decodeHtmlEntities(block.match(/tm-grid-item-status[^>]*>([^<]+)</)?.[1] || 'Fragment');
      const imgUrl = block.match(/<img[^>]+src="([^"]+)"/)?.[1] || '';
      const priceTon = parseTonNumber(priceRaw);
      if (!priceTon) continue;
      results.push({
        id: `frag-gift-${results.length + 1}`,
        category: 'gifts',
        title: `${name} ${num}`.trim(),
        subtitle: `Fragment Gift · ${status}`,
        price_ton: priceTon,
        price_label: `${priceTon.toLocaleString('en-US')} TON`,
        url: `https://fragment.com${href}`,
        image_url: imgUrl,
      });
    }
  } catch (err) {
    console.warn('[Fragment] gifts fetch skipped:', err.message);
  }

  // 2. Live Usernames
  try {
    const html = await fetchText('https://fragment.com/usernames');
    const rows = [...html.matchAll(/<tr class="tm-row-selectable">([\s\S]*?)<\/tr>/g)];
    for (const r of rows.slice(0, 24)) {
      const row = r[1];
      const href = row.match(/href="(\/username\/[^"]+)"/)?.[1];
      const title = decodeHtmlEntities(row.match(/<div class="table-cell-value tm-value">(@[^<]+)<\/div>/)?.[1]);
      const priceRaw = row.match(/icon-ton">([^<]+)</)?.[1];
      const status = decodeHtmlEntities(row.match(/table-cell-status-thin">([^<]+)</)?.[1] || 'Auksion');
      const priceTon = parseTonNumber(priceRaw);
      if (!href || !title || !priceTon) continue;
      results.push({
        id: `frag-user-${results.length + 1}`,
        category: 'usernames',
        title,
        subtitle: `Fragment Username · ${status}`,
        price_ton: priceTon,
        price_label: `${priceTon.toLocaleString('en-US')} TON`,
        url: `https://fragment.com${href}`,
        model: 'username',
        model_label: 'Fragment Username',
        backdrop: 'caramel_silk',
        backdrop_label: status,
        pattern: 'arabesque',
        pattern_label: '.t.me',
      });
    }
  } catch (err) {
    console.warn('[Fragment] usernames fetch skipped:', err.message);
  }

  // 3. Live +888 Anonymous Numbers
  try {
    const html = await fetchText('https://fragment.com/numbers');
    const rows = [...html.matchAll(/<tr class="tm-row-selectable">([\s\S]*?)<\/tr>/g)];
    for (const r of rows.slice(0, 20)) {
      const row = r[1];
      const href = row.match(/href="(\/number\/[^"]+)"/)?.[1];
      const title = decodeHtmlEntities(row.match(/<div class="table-cell-value tm-value">(\+888[^<]+)<\/div>/)?.[1]);
      const priceRaw = row.match(/icon-ton">([^<]+)</)?.[1];
      const status = decodeHtmlEntities(row.match(/table-cell-status-thin">([^<]+)</)?.[1] || 'Auksion');
      const priceTon = parseTonNumber(priceRaw);
      if (!href || !title || !priceTon) continue;
      results.push({
        id: `frag-num-${results.length + 1}`,
        category: 'numbers',
        title,
        subtitle: `Anonymous Number · ${status}`,
        price_ton: priceTon,
        price_label: `${priceTon.toLocaleString('en-US')} TON`,
        url: `https://fragment.com${href}`,
        model: 'number',
        model_label: 'Anonymous SIM',
        backdrop: 'obsidian_gold',
        backdrop_label: status,
        pattern: 'hexgrid',
        pattern_label: '+888',
      });
    }
  } catch (err) {
    console.warn('[Fragment] numbers fetch skipped:', err.message);
  }

  if (results.length > 0) {
    fragmentCache.items = results;
    fragmentCache.fetchedAt = Date.now();
  }
  return fragmentCache.items;
}

/**
 * Persist and load application store to JSON file so bot & web app share real state across restarts.
 */
export function loadStoreFromDisk(filePath, store) {
  try {
    if (!fs.existsSync(filePath)) return false;
    const raw = fs.readFileSync(filePath, 'utf8');
    if (!raw.trim()) return false;
    const saved = JSON.parse(raw);

    if (saved.settings && typeof saved.settings === 'object') {
      Object.assign(store.settings, saved.settings);
    }
    if (Array.isArray(saved.products) && saved.products.length > 0) {
      store.products.splice(0, store.products.length, ...saved.products);
    }
    if (Array.isArray(saved.nfts)) {
      store.nfts.splice(0, store.nfts.length, ...saved.nfts);
    }
    if (Array.isArray(saved.users)) {
      store.users.clear();
      for (const u of saved.users) {
        if (u?.user_id) store.users.set(Number(u.user_id), u);
      }
    }
    if (Array.isArray(saved.orders)) {
      store.orders.clear();
      for (const o of saved.orders) {
        if (o?.order_uid) store.orders.set(o.order_uid, o);
      }
    }
    if (Array.isArray(saved.rentals)) {
      store.rentals.clear();
      for (const r of saved.rentals) {
        if (r?.id) store.rentals.set(Number(r.id), r);
      }
    }
    if (saved.apiProviders && typeof saved.apiProviders === 'object') {
      for (const [k, v] of Object.entries(saved.apiProviders)) {
        if (store.apiProviders[k]) Object.assign(store.apiProviders[k], v);
      }
    }
    if (saved.inboundApiKey) {
      store.inboundApiKey = saved.inboundApiKey;
    }
    if (saved.priceMeta && typeof saved.priceMeta === 'object') {
      Object.assign(store.priceMeta, saved.priceMeta);
    }
    if (typeof saved.adminPassHash === 'string' && saved.adminPassHash) {
      store.adminPassHash = saved.adminPassHash;
    }
    return true;
  } catch (err) {
    console.warn('[Store] Disk load failed:', err.message);
    return false;
  }
}

export function saveStoreToDisk(filePath, store) {
  try {
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const snapshot = {
      settings: store.settings,
      products: store.products,
      nfts: store.nfts,
      users: Array.from(store.users.values()),
      orders: Array.from(store.orders.values()),
      rentals: Array.from(store.rentals.values()),
      apiProviders: store.apiProviders,
      inboundApiKey: store.inboundApiKey,
      priceMeta: store.priceMeta,
      adminPassHash: store.adminPassHash || '',
      saved_at: new Date().toISOString(),
    };
    const tmp = `${filePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(snapshot, null, 2), 'utf8');
    fs.renameSync(tmp, filePath);
  } catch (err) {
    console.warn('[Store] Disk save failed:', err.message);
  }
}
