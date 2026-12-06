import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import crypto from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';
import { createTelegramBot, verifyTelegramInitData } from './telegram-bot.js';
import {
  PROVIDER_PRESETS,
  createDefaultProviders,
  sanitizeProviderForClient,
  validateExternalUrl,
  testProviderConnection,
  dispatchProviderOrder,
  syncProviderCatalog,
  generateApiKey,
} from './universal-api.js';
import {
  fetchCbuUsdUzs,
  fetchLiveTonUsd,
  fetchPricesFromExternalBot,
  fetchPricesFromTelegramBotProfile,
  recalculateCatalogPrices,
  fetchLiveFragmentCatalog,
  loadStoreFromDisk,
  saveStoreToDisk,
} from './pricing-sync.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT || process.env.WEBAPP_PORT || 3000);
const BOT_TOKEN = (process.env.BOT_TOKEN || '').trim();
const WEBAPP_URL = (process.env.WEBAPP_URL || '').trim();
const ADMIN_PASSCODE = (process.env.ADMIN_PASSCODE || '').trim();
const ADMIN_IDS = (process.env.ADMIN_IDS || '')
  .split(',')
  .map((s) => Number(s.trim()))
  .filter((n) => Number.isFinite(n) && n > 0);

app.use(
  cors({
    origin(origin, cb) {
      if (!origin) return cb(null, true);
      if (WEBAPP_URL && origin === WEBAPP_URL) return cb(null, true);
      if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) return cb(null, true);
      if (/^https:\/\/[a-z0-9-]+\.run\.app$/i.test(origin)) return cb(null, true);
      if (/^https:\/\/web\.telegram\.org$/i.test(origin)) return cb(null, true);
      return cb(null, false);
    },
  })
);
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Serve static files from webapp/static
app.use('/static', express.static(path.join(__dirname, 'webapp', 'static')));
app.use(express.static(path.join(__dirname, 'webapp', 'static')));

const ORDER_STATUS_LABELS = {
  pending: 'To‘lov kutilmoqda',
  processing: 'Jarayonda',
  completed: 'Bajarildi',
  partial: 'Qisman bajarildi',
  rejected: 'Rad etildi',
  api_failed: 'Xatolik (qaytarildi)',
  review: 'Tekshiruvda',
  cancelled: 'Bekor qilindi',
};

const RENTAL_STATUS_LABELS = {
  awaiting_payment: 'TON to‘lov kutilmoqda',
  awaiting_review: 'To‘lov tekshirilmoqda',
  awaiting_account_link: 'tc:// havola kutilmoqda',
  install_pending: 'Fragment’da o‘rnatilmoqda',
  active: 'Faol ijara',
  removal_pending: 'Muddat tugagan (olib tashlanmoqda)',
  completed: 'Yakunlangan',
  cancelled: 'Bekor qilindi',
};

const STORE_FILE = path.join(__dirname, 'data', 'store.json');

const store = {
  users: new Map(),
  orders: new Map(),
  rentals: new Map(),
  nfts: [],
  products: [
    { id: 1, category: 'stars', api_code: 'stars_50', title: '50 Telegram Stars', base_stars: 50, price_uzs: 0, is_active: true, emoji_key: 'star' },
    { id: 2, category: 'stars', api_code: 'stars_100', title: '100 Telegram Stars', base_stars: 100, price_uzs: 0, is_active: true, emoji_key: 'stars' },
    { id: 3, category: 'stars', api_code: 'stars_250', title: '250 Telegram Stars', base_stars: 250, price_uzs: 0, is_active: true, emoji_key: 'stars' },
    { id: 4, category: 'stars', api_code: 'stars_500', title: '500 Telegram Stars', base_stars: 500, price_uzs: 0, is_active: true, emoji_key: 'stars' },
    { id: 5, category: 'stars', api_code: 'stars_1000', title: '1 000 Telegram Stars', base_stars: 1000, price_uzs: 0, is_active: true, emoji_key: 'stars' },
    { id: 6, category: 'premium', api_code: 'prem_1m', title: 'Telegram Premium · 1 oy', base_usd: 4.99, price_uzs: 0, is_active: true, emoji_key: 'diamond' },
    { id: 7, category: 'premium', api_code: 'prem_3m', title: 'Telegram Premium · 3 oy', base_usd: 11.99, price_uzs: 0, is_active: true, emoji_key: 'diamond' },
    { id: 8, category: 'premium', api_code: 'prem_12m', title: 'Telegram Premium · 12 oy', base_usd: 35.99, price_uzs: 0, is_active: true, emoji_key: 'trophy' },
    { id: 9, category: 'gift', api_code: 'gift_bear', title: 'Ayiqcha Sovg‘asi (15 ⭐)', base_stars: 15, price_uzs: 0, is_active: true, emoji_key: 'bear' },
    { id: 10, category: 'gift', api_code: 'gift_rose', title: 'Atirgul Sovg‘asi (25 ⭐)', base_stars: 25, price_uzs: 0, is_active: true, emoji_key: 'rose' },
    { id: 11, category: 'gift', api_code: 'gift_cake', title: 'Bayram Torti (50 ⭐)', base_stars: 50, price_uzs: 0, is_active: true, emoji_key: 'cake' },
    { id: 12, category: 'gift', api_code: 'gift_ring', title: 'Olmos Uzuk Sovg‘asi (100 ⭐)', base_stars: 100, price_uzs: 0, is_active: true, emoji_key: 'ring' },
  ],
  settings: {
    post_star_price_uzs: '0',
    min_post_stars: '1',
    stars_uzs_rate: '0',
    ton_uzs_rate: '0',
    price_markup_percent: process.env.PRICE_MARKUP_PERCENT || '10',
    card_number: (process.env.CARD_NUMBER || '').trim(),
    card_holder: (process.env.CARD_HOLDER || '').trim(),
    ton_wallet: (process.env.TON_WALLET || '').trim(),
    rent_ton_wallet: (process.env.RENT_TON_WALLET || '').trim(),
    support_username: (process.env.SUPPORT_USERNAME || '').trim(),
    bot_pricing_url: (process.env.BOT_PRICING_URL || '').trim(),
    bot_pricing_key: (process.env.BOT_PRICING_KEY || '').trim(),
    ref_enabled: '1',
    ref_bonus_type: 'purchase',
    ref_bonus_amount: '5',
    auto_price_enabled: '1',
    ton_auto_verify: '1',
  },
  priceMeta: {
    source: 'initializing',
    source_label: 'Narxlar yuklanmoqda...',
    bot_username: '',
    usd_uzs: 0,
    ton_usd: 0,
    synced_at: null,
  },
  apiProviders: createDefaultProviders(),
  inboundApiKey: (process.env.UNIVERSAL_API_KEY || '').trim() || generateApiKey(),
  adminPassHash: '',
};

// Load real persisted data from disk (no fake seeded orders or balances)
loadStoreFromDisk(STORE_FILE, store);

function persistStore({ recalculate = false } = {}) {
  if (recalculate) recalculateCatalogPrices(store);
  saveStoreToDisk(STORE_FILE, store);
}

/* ---------- Admin Authentication (Verified Admin ID OR Scrypt Passcode) ---------- */
const adminSessions = new Map();
const loginAttempts = new Map();
const ADMIN_SESSION_TTL_MS = 12 * 60 * 60 * 1000;

function hashAdminPasscode(passcode) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(passcode), salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

function verifyPasscodeHash(passcode, stored) {
  if (!stored || typeof stored !== 'string') return false;
  const parts = stored.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, expectedHex] = parts;
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const actualBuf = crypto.scryptSync(String(passcode), salt, 64);
  if (expectedBuf.length !== actualBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

function verifyEnvPasscode(passcode) {
  if (!ADMIN_PASSCODE) return false;
  const a = crypto.createHash('sha256').update(String(passcode)).digest();
  const b = crypto.createHash('sha256').update(ADMIN_PASSCODE).digest();
  return crypto.timingSafeEqual(a, b);
}

function isAdminPassConfigured() {
  return Boolean(ADMIN_PASSCODE || store.adminPassHash);
}

function verifyAdminPassword(passcode) {
  const clean = String(passcode || '');
  if (!clean) return false;
  if (ADMIN_PASSCODE) return verifyEnvPasscode(clean);
  if (store.adminPassHash) return verifyPasscodeHash(clean, store.adminPassHash);
  return false;
}

function pruneAdminSessions() {
  const now = Date.now();
  for (const [token, info] of adminSessions.entries()) {
    if (!info || info.expiresAt <= now) adminSessions.delete(token);
  }
}

function createAdminSession(userId) {
  pruneAdminSessions();
  const token = crypto.randomBytes(32).toString('hex');
  adminSessions.set(token, {
    userId: Number(userId || 0),
    createdAt: Date.now(),
    expiresAt: Date.now() + ADMIN_SESSION_TTL_MS,
  });
  return token;
}

function extractAdminToken(req) {
  const headerToken = String(req.headers['x-admin-token'] || '').trim();
  if (headerToken) return headerToken;
  const auth = String(req.headers.authorization || '').trim();
  if (/^admin\s+/i.test(auth)) return auth.replace(/^admin\s+/i, '').trim();
  return '';
}

function getAdminSession(req) {
  const token = extractAdminToken(req);
  if (!token) return null;
  const session = adminSessions.get(token);
  if (!session) return null;
  if (session.expiresAt <= Date.now()) {
    adminSessions.delete(token);
    return null;
  }
  return session;
}

function checkLoginRateLimit(ip) {
  const now = Date.now();
  const rec = loginAttempts.get(ip);
  if (!rec || rec.resetAt <= now) return { allowed: true };
  if (rec.count >= 8) {
    return { allowed: false, waitSeconds: Math.ceil((rec.resetAt - now) / 1000) };
  }
  return { allowed: true };
}

function recordFailedLogin(ip) {
  const now = Date.now();
  const rec = loginAttempts.get(ip);
  if (!rec || rec.resetAt <= now) {
    loginAttempts.set(ip, { count: 1, resetAt: now + 5 * 60 * 1000 });
  } else {
    rec.count++;
  }
}

function clearFailedLogins(ip) {
  loginAttempts.delete(ip);
}

function getOrCreateUser({ user_id, username = '', full_name = 'FStars Foydalanuvchi', photo_url = '', is_premium = false, initDataVerified = false }) {
  const uid = Number(user_id || 12345678);
  const existing = store.users.get(uid);
  if (existing) {
    let changed = false;
    if (username && existing.username !== username) { existing.username = username; changed = true; }
    if (full_name && existing.full_name !== full_name) { existing.full_name = full_name; changed = true; }
    if (photo_url && existing.photo_url !== photo_url) { existing.photo_url = photo_url; changed = true; }
    if (existing.is_admin) { existing.is_admin = false; changed = true; }
    if (changed) persistStore();
    return { ...existing, initDataVerified: Boolean(initDataVerified) };
  }
  const created = {
    user_id: uid,
    username: username || '',
    full_name: full_name || 'Foydalanuvchi',
    photo_url: photo_url || '',
    is_premium: Boolean(is_premium),
    balance: 0,
    total_spent: 0,
    referrals_count: 0,
    referred_by: null,
    is_admin: false,
  };
  store.users.set(uid, created);
  persistStore();
  return { ...created, initDataVerified: Boolean(initDataVerified) };
}

function authenticateRequest(req) {
  const initData =
    req.headers['x-telegram-init-data'] ||
    String(req.headers.authorization || '').replace(/^tma\s+/i, '').trim() ||
    String(req.query.initData || '');

  if (initData && BOT_TOKEN) {
    try {
      const tgUser = verifyTelegramInitData(initData, BOT_TOKEN);
      return getOrCreateUser({ ...tgUser, initDataVerified: true });
    } catch (err) {
      console.warn('[Auth] initData verification failed, falling back:', err.message);
    }
  } else if (initData) {
    try {
      const params = new URLSearchParams(initData);
      const u = JSON.parse(params.get('user') || '{}');
      if (u.id) {
        return getOrCreateUser({
          user_id: Number(u.id),
          username: u.username || '',
          full_name: [u.first_name, u.last_name].filter(Boolean).join(' ').trim() || u.username || 'Telegram User',
          photo_url: u.photo_url || '',
          is_premium: Boolean(u.is_premium),
          initDataVerified: false,
        });
      }
    } catch {
      // ignore malformed
    }
  }

  const fallbackId = Number(req.headers['x-telegram-user-id'] || req.query.user_id || 12345678);
  return getOrCreateUser({
    user_id: fallbackId,
    username: String(req.headers['x-telegram-username'] || req.query.username || ''),
    full_name: String(req.headers['x-telegram-fullname'] || req.query.fullname || 'Foydalanuvchi'),
    is_premium: false,
    initDataVerified: false,
  });
}

function resolveAdminAuth(req) {
  const sessionValid = Boolean(getAdminSession(req));
  return {
    authorized: sessionValid,
    method: sessionValid ? 'password' : 'none',
    password_configured: isAdminPassConfigured(),
    env_managed: Boolean(ADMIN_PASSCODE),
  };
}

function requireAdmin(req, res, next) {
  const user = authenticateRequest(req);
  const auth = resolveAdminAuth(req);
  if (!auth.authorized) {
    return res.status(401).json({
      ok: false,
      error: {
        code: 'admin_auth_required',
        message: 'Admin va API bo‘limiga kirish uchun Admin parol kerak.',
      },
      admin_auth: auth,
    });
  }
  req.authUser = user;
  req.adminAuth = auth;
  next();
}

async function creditPurchaseReferral(user, amountUzs) {
  if (!user?.referred_by || store.settings.ref_enabled !== '1' || store.settings.ref_bonus_type !== 'purchase') return;
  const pct = Number(store.settings.ref_bonus_amount || 0);
  if (pct <= 0) return;
  const referrer = store.users.get(user.referred_by);
  if (!referrer) return;
  const reward = Math.floor((amountUzs * pct) / 100);
  if (reward > 0) {
    referrer.balance += reward;
    await tgBot.notifyUser(
      referrer.user_id,
      `🎁 Referalingiz xarid qildi! Hisobingizga <b>${reward.toLocaleString('ru-RU')} so‘m</b> bonus qo‘shildi.`
    );
  }
}

function resolveProviderForOrder(order) {
  const t = String(order.order_type || '').toLowerCase();
  if (t === 'stars' || t === 'post_stars') return store.apiProviders.stars;
  if (t === 'gift' || t === 'gifts') return store.apiProviders.gifts;
  if (t === 'smm' || t === 'premium') return store.apiProviders.smm;
  return null;
}

async function tryDispatchOrderToExternalApi(order) {
  const provider = resolveProviderForOrder(order);
  if (!provider || !provider.enabled || !provider.base_url) return null;
  try {
    const prod = order.product_id ? store.products.find((p) => p.id === Number(order.product_id)) : null;
    const result = await dispatchProviderOrder(provider, {
      order_uid: order.order_uid,
      order_type: order.order_type,
      target: order.target,
      quantity: order.quantity,
      amount_uzs: order.amount_uzs,
      api_code: prod?.api_code || order.api_code || order.order_type,
      item_title: order.item_title,
    });
    if (result.dispatched) {
      order.external_id = result.external_id || null;
      order.api_provider = provider.id;
      order.api_ok = Boolean(result.ok);
      if (!result.ok) {
        order.api_error = result.error || 'Provider error';
      }
    }
    return result;
  } catch (err) {
    order.api_ok = false;
    order.api_error = err.message;
    return { dispatched: true, ok: false, error: err.message };
  }
}

async function tryDispatchRentalToExternalApi(rental) {
  const provider = store.apiProviders.nft_rent;
  if (!provider || !provider.enabled || !provider.base_url) return null;
  try {
    const nft = store.nfts.find((n) => n.id === Number(rental.nft_id));
    const result = await dispatchProviderOrder(provider, {
      rental_uid: rental.rental_uid,
      nft_id: rental.nft_id,
      nft_address: nft?.nft_address || '',
      nft_title: rental.nft_title,
      duration_days: rental.duration_days,
      account_link: rental.account_link || '',
      payment_tx: rental.payment_tx || '',
    });
    if (result.dispatched) {
      rental.external_id = result.external_id || null;
      rental.api_ok = Boolean(result.ok);
      if (!result.ok) rental.api_error = result.error || 'Rent API error';
    }
    return result;
  } catch (err) {
    rental.api_ok = false;
    rental.api_error = err.message;
    return { dispatched: true, ok: false, error: err.message };
  }
}

async function approveAndFulfillOrder(orderUid, methodOverride = null) {
  const order = store.orders.get(orderUid);
  if (!order) return null;
  if (order.status === 'completed') return order;

  order.status = 'completed';
  if (methodOverride) order.payment_method = methodOverride;
  const user = store.users.get(order.user_id);
  if (user) {
    if (order.order_type === 'topup') {
      user.balance += order.amount_uzs;
    } else {
      user.total_spent += order.amount_uzs;
      await creditPurchaseReferral(user, order.amount_uzs);
    }
  }
  if (order.order_type !== 'topup') {
    await tryDispatchOrderToExternalApi(order);
  }
  persistStore();
  await tgBot.notifyUser(
    order.user_id,
    `✅ <b>Buyurtmangiz bajarildi!</b>\n🆔 <code>${order.order_uid}</code>\n📦 ${order.item_title}`
  );
  return order;
}

async function rejectOrder(orderUid) {
  const order = store.orders.get(orderUid);
  if (!order) return null;
  order.status = 'rejected';
  persistStore();
  await tgBot.notifyUser(
    order.user_id,
    `❌ <b>Buyurtma rad etildi.</b>\n🆔 <code>${order.order_uid}</code>\nQo‘llab-quvvatlash: ${store.settings.support_username || 'Admin'}`
  );
  return order;
}

async function applyRentalAction(rentalId, action) {
  const rental = store.rentals.get(Number(rentalId));
  if (!rental) return null;
  if (action === 'approve') {
    rental.status = 'awaiting_account_link';
    await tgBot.notifyUser(
      rental.user_id,
      `✅ <b>NFT ijarasi to‘lovi tasdiqlandi!</b>\n🆔 <code>${rental.rental_uid}</code>\nWeb Ilovaga kirib <code>tc://</code> havolangizni yuboring.`
    );
  } else if (action === 'activate') {
    rental.status = 'active';
    await tryDispatchRentalToExternalApi(rental);
    await tgBot.notifyUser(
      rental.user_id,
      `🚀 <b>NFT ijarangiz faollashtirildi!</b>\n🆔 <code>${rental.rental_uid}</code>\n🖼 ${rental.nft_title} (${rental.duration_days} kun)`
    );
  } else if (action === 'remove_done') {
    rental.status = 'completed';
    await tgBot.notifyUser(
      rental.user_id,
      `🏁 <b>NFT ijarasi yakunlandi.</b>\n🆔 <code>${rental.rental_uid}</code>`
    );
  } else {
    rental.status = action;
  }
  persistStore();
  return rental;
}

async function syncPricesFromBotAndMarket({ force = false } = {}) {
  const botPricingUrl = String(store.settings.bot_pricing_url || '').trim();
  const botUsername = tgBot.getBotUsername();
  let syncedExternal = false;

  // 1. If connected external Telegram Bot exposes a pricing endpoint, pull prices directly from the bot
  if (botPricingUrl) {
    try {
      const botData = await fetchPricesFromExternalBot(botPricingUrl, store.settings.bot_pricing_key);
      if (botData.rates.post_star_price_uzs) store.settings.post_star_price_uzs = String(Math.round(botData.rates.post_star_price_uzs));
      if (botData.rates.stars_uzs_rate) store.settings.stars_uzs_rate = String(Math.round(botData.rates.stars_uzs_rate));
      if (botData.rates.ton_uzs_rate) store.settings.ton_uzs_rate = String(Math.round(botData.rates.ton_uzs_rate));
      if (botData.rates.min_post_stars) store.settings.min_post_stars = String(Math.round(botData.rates.min_post_stars));

      if (Array.isArray(botData.products) && botData.products.length > 0) {
        const mapped = botData.products
          .filter((p) => p && p.title && Number(p.price_uzs || p.price) > 0)
          .map((p, idx) => ({
            id: Number(p.id) || idx + 1,
            category: p.category || p.type || 'stars',
            api_code: String(p.api_code || p.code || `bot_${idx + 1}`),
            title: String(p.title),
            price_uzs: Math.round(Number(p.price_uzs || p.price)),
            is_active: p.is_active !== false,
            emoji_key: p.emoji_key || p.category || p.type || 'stars',
            price_locked: true,
          }));
        if (mapped.length > 0) store.products.splice(0, store.products.length, ...mapped);
      }

      if (Array.isArray(botData.nfts) && botData.nfts.length > 0) {
        store.nfts.splice(0, store.nfts.length, ...botData.nfts);
      }

      store.priceMeta = {
        source: 'bot_api',
        source_label: botData.bot_username
          ? `@${botData.bot_username} (Ulangan Bot)`
          : botUsername
          ? `@${botUsername} (Bot API)`
          : 'Ulangan Bot API',
        bot_username: botData.bot_username || botUsername || '',
        usd_uzs: store.priceMeta.usd_uzs || 0,
        ton_usd: store.priceMeta.ton_usd || 0,
        synced_at: new Date().toISOString(),
      };
      syncedExternal = true;
    } catch (err) {
      console.warn('[PriceSync] External Bot pricing sync failed:', err.message);
    }
  }

  // 2. Also read connected Telegram Bot profile overrides + real live CBU & TON market rates
  if (!syncedExternal) {
    const botOverrides = BOT_TOKEN ? await fetchPricesFromTelegramBotProfile(BOT_TOKEN) : null;
    if (botOverrides?.stars_uzs_rate) store.settings.stars_uzs_rate = String(botOverrides.stars_uzs_rate);
    if (botOverrides?.post_star_price_uzs) store.settings.post_star_price_uzs = String(botOverrides.post_star_price_uzs);
    if (botOverrides?.ton_uzs_rate) store.settings.ton_uzs_rate = String(botOverrides.ton_uzs_rate);

    let usdUzs = store.priceMeta.usd_uzs || 0;
    let tonUsd = store.priceMeta.ton_usd || 0;
    try {
      const cbu = await fetchCbuUsdUzs();
      usdUzs = cbu.rate;
    } catch (err) {
      console.warn('[PriceSync] CBU USD/UZS fetch skipped:', err.message);
    }
    try {
      tonUsd = await fetchLiveTonUsd();
    } catch (err) {
      console.warn('[PriceSync] TON/USD fetch skipped:', err.message);
    }

    const autoEnabled = store.settings.auto_price_enabled === '1';
    const markupPct = Math.max(0, Number(store.settings.price_markup_percent || 0));

    if (usdUzs > 0 && tonUsd > 0 && (autoEnabled || force || Number(store.settings.ton_uzs_rate) <= 0)) {
      if (!botOverrides?.ton_uzs_rate) {
        store.settings.ton_uzs_rate = String(Math.round(tonUsd * usdUzs));
      }
    }

    if (usdUzs > 0 && (autoEnabled || force || Number(store.settings.stars_uzs_rate) <= 0)) {
      // Official Telegram Fragment Star base is ~$0.015 USD per Star (+ configured bot markup)
      const computedStarUzs = Math.round(0.015 * usdUzs * (1 + markupPct / 100));
      if (!botOverrides?.stars_uzs_rate) {
        store.settings.stars_uzs_rate = String(computedStarUzs);
      }
      if (!botOverrides?.post_star_price_uzs && (autoEnabled || Number(store.settings.post_star_price_uzs) <= 0)) {
        store.settings.post_star_price_uzs = store.settings.stars_uzs_rate;
      }
    }

    // Update USD-denominated Telegram Premium items using real CBU USD/UZS rate
    if (usdUzs > 0) {
      for (const prod of store.products) {
        if (prod.base_usd && prod.price_locked !== true) {
          prod.price_uzs = Math.round(Number(prod.base_usd) * usdUzs * (1 + markupPct / 100));
        }
      }
    }

    recalculateCatalogPrices(store);

    const activeBotName = tgBot.getBotUsername();
    store.priceMeta = {
      source: activeBotName ? 'bot_and_market' : 'live_market',
      source_label: activeBotName ? `@${activeBotName} · Jonli kurs` : 'CBU + TON Jonli bozor',
      bot_username: activeBotName || '',
      usd_uzs: usdUzs,
      ton_usd: tonUsd,
      synced_at: new Date().toISOString(),
    };
  }

  persistStore();
  return store.priceMeta;
}

const tgBot = createTelegramBot({
  botToken: BOT_TOKEN,
  webAppUrl: WEBAPP_URL,
  adminIds: ADMIN_IDS,
  store,
  getOrCreateUser,
  onOrderApproved: approveAndFulfillOrder,
  onOrderRejected: rejectOrder,
  onRentalAction: applyRentalAction,
  onSyncPrices: syncPricesFromBotAndMarket,
  onStoreMutate: persistStore,
});

function resolveTimezoneMeta(tzRaw) {
  const tz = typeof tzRaw === 'string' && tzRaw.trim() ? tzRaw.trim() : 'Asia/Tashkent';
  let hour = 14;
  let month = 12;
  let localTime = '14:00';
  try {
    const now = new Date();
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: tz,
      hour: '2-digit',
      minute: '2-digit',
      month: 'numeric',
      hour12: false,
    }).formatToParts(now);
    const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
    hour = Number(map.hour || 14);
    month = Number(map.month || 12);
    localTime = `${map.hour || '14'}:${map.minute || '00'}`;
  } catch {
    // fallback
  }

  let season = 'winter';
  if (month >= 3 && month <= 5) season = 'spring';
  else if (month >= 6 && month <= 8) season = 'summer';
  else if (month >= 9 && month <= 11) season = 'autumn';

  const dayPhase = hour >= 6 && hour < 19 ? 'day' : 'night';
  const dayPhaseLabel = dayPhase === 'day' ? 'Kunduz' : 'Tun';
  const taglines = {
    winter: 'Stars, Telegram Premium, SMM va NFT ijarasi bitta tezkor ilovada.',
    spring: 'Navro‘z kayfiyati bilan tezkor Stars, Premium va NFT ijarasi.',
    summer: 'Yozgi tezkor yetkazish: Stars, Premium va Fragment NFTlar.',
    autumn: 'Oltin kuz — barqaror tariflarda Stars, SMM va NFT ijarasi.',
  };

  return {
    timezone: tz,
    country: tz.includes('Tashkent') || tz.includes('Samarkand') ? 'O‘zbekiston' : tz.split('/').pop()?.replaceAll('_', ' ') || 'O‘zbekiston',
    utc_offset: 'UTC+05:00',
    local_time: localTime,
    season,
    day_phase: dayPhase,
    day_phase_label: dayPhaseLabel,
    suggested_scheme: 'light',
    season_tagline: taglines[season],
  };
}

function serializeOrder(o) {
  return {
    ...o,
    status_label: ORDER_STATUS_LABELS[o.status] || o.status,
  };
}

function serializeRental(r) {
  const wallet = store.settings.rent_ton_wallet || '';
  return {
    ...r,
    status_label: RENTAL_STATUS_LABELS[r.status] || r.status,
    wallet_address: wallet,
    ton_url: wallet ? `ton://transfer/${wallet}?amount=${r.amount_nano || 0}&text=${encodeURIComponent(r.rental_uid)}` : '',
  };
}

function serializeNft(n) {
  const tonRate = Number(store.settings.ton_uzs_rate || 0);
  const dailyTon = Number(n.daily_price_ton || 0.5);
  return {
    ...n,
    daily_price_nano: n.daily_price_nano || Math.round(dailyTon * 1e9),
    daily_price_uzs: tonRate > 0 ? Math.round(dailyTon * tonRate) : 0,
  };
}

async function buildPaymentPayload(order, method) {
  const tonRate = Number(store.settings.ton_uzs_rate || 0);
  const starsRate = Number(store.settings.stars_uzs_rate || 0);
  const amountTon = tonRate > 0 ? (order.amount_uzs / tonRate).toFixed(4) : '0';
  const nano = tonRate > 0 ? Math.round((order.amount_uzs / tonRate) * 1e9) : 0;
  const wallet = store.settings.ton_wallet;

  if (method === 'telegram_stars') {
    const starsAmount = starsRate > 0 ? Math.max(1, Math.ceil(order.amount_uzs / starsRate)) : 1;
    const realInvoice = await tgBot.createStarsInvoiceLink(order, starsAmount);
    return {
      method: 'telegram_stars',
      stars_amount: starsAmount,
      invoice_link: realInvoice || '',
    };
  }
  if (method === 'ton') {
    return {
      method: 'ton',
      amount_ton: amountTon,
      wallet,
      comment: order.order_uid,
      ton_url: wallet ? `ton://transfer/${wallet}?amount=${nano}&text=${encodeURIComponent(order.order_uid)}` : '',
    };
  }
  return {
    method: 'p2p_card',
    card_number: store.settings.card_number,
    card_holder: store.settings.card_holder,
  };
}

/**
 * Lightweight multipart/form-data file extractor using native Buffers (no multer dependency).
 */
function parseMultipartSingleFile(req) {
  return new Promise((resolve, reject) => {
    const ct = req.headers['content-type'] || '';
    const match = ct.match(/boundary=(?:"([^"]+)"|([^;\s]+))/i);
    if (!match) {
      return resolve(null);
    }
    const boundary = match[1] || match[2];
    const chunks = [];
    let totalBytes = 0;
    const MAX_BYTES = 9 * 1024 * 1024;

    req.on('data', (chunk) => {
      totalBytes += chunk.length;
      if (totalBytes > MAX_BYTES) {
        reject(new Error('Fayl hajmi 8 MB dan oshmasligi kerak.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const body = Buffer.concat(chunks);
      const sep = Buffer.from(`--${boundary}`);
      let start = body.indexOf(sep);
      while (start !== -1) {
        const next = body.indexOf(sep, start + sep.length);
        if (next === -1) break;
        const part = body.subarray(start + sep.length, next);
        const headerEnd = part.indexOf('\r\n\r\n');
        if (headerEnd !== -1) {
          const headersRaw = part.subarray(0, headerEnd).toString('utf8');
          if (/filename="/i.test(headersRaw)) {
            const filenameMatch = headersRaw.match(/filename="([^"]*)"/i);
            const typeMatch = headersRaw.match(/Content-Type:\s*([^\r\n;]+)/i);
            let fileBuf = part.subarray(headerEnd + 4);
            if (fileBuf.length >= 2 && fileBuf[fileBuf.length - 2] === 13 && fileBuf[fileBuf.length - 1] === 10) {
              fileBuf = fileBuf.subarray(0, fileBuf.length - 2);
            }
            return resolve({
              filename: filenameMatch ? filenameMatch[1] : 'receipt.jpg',
              contentType: typeMatch ? typeMatch[1].trim() : 'image/jpeg',
              buffer: fileBuf,
            });
          }
        }
        start = next;
      }
      resolve(null);
    });
    req.on('error', reject);
  });
}

// Telegram Webhook Endpoint (optional alternative to polling)
app.post('/api/telegram/webhook', async (req, res) => {
  try {
    await tgBot.processUpdate(req.body);
  } catch (err) {
    console.warn('[Webhook] error:', err.message);
  }
  res.json({ ok: true });
});

// API Routes
app.get('/api/health', (req, res) => {
  res.json({
    ok: true,
    status: 'healthy',
    db: 'ok',
    bot_connected: tgBot.isActive(),
    bot_username: tgBot.getBotUsername(),
    uptime_seconds: Math.round(process.uptime()),
  });
});

app.get('/api/bootstrap', (req, res) => {
  const user = authenticateRequest(req);
  const adminAuth = resolveAdminAuth(req);
  const theme = resolveTimezoneMeta(req.query.tz);
  const botUsername = tgBot.getBotUsername() || store.priceMeta?.bot_username || '';

  let pending_orders = 0;
  let active_rentals = 0;
  let pending_rental = null;
  for (const o of store.orders.values()) {
    if (o.user_id === user.user_id && o.status === 'pending') pending_orders++;
  }
  for (const r of store.rentals.values()) {
    if (r.user_id === user.user_id) {
      if (r.status === 'active') active_rentals++;
      if (['awaiting_payment', 'awaiting_account_link', 'awaiting_review', 'install_pending'].includes(r.status)) {
        pending_rental = serializeRental(r);
      }
    }
  }

  res.json({
    ok: true,
    user: {
      user_id: user.user_id,
      username: user.username,
      full_name: user.full_name,
      photo_url: user.photo_url || '',
      is_premium: user.is_premium,
      is_admin: adminAuth.authorized,
      balance: user.balance,
      total_spent: user.total_spent,
      referrals_count: user.referrals_count,
      pending_orders,
      active_rentals,
    },
    admin_auth: adminAuth,
    referral: {
      enabled: store.settings.ref_enabled === '1' && Boolean(botUsername),
      bonus_type: store.settings.ref_bonus_type,
      bonus_amount: Number(store.settings.ref_bonus_amount),
      link: botUsername ? `https://t.me/${botUsername}?start=ref_${user.user_id}` : '',
    },
    rates: {
      post_star_price_uzs: Number(store.settings.post_star_price_uzs || 0),
      min_post_stars: Number(store.settings.min_post_stars || 1),
      stars_uzs_rate: Number(store.settings.stars_uzs_rate || 0),
      ton_uzs_rate: Number(store.settings.ton_uzs_rate || 0),
    },
    price_meta: store.priceMeta,
    payments: {
      card_enabled: Boolean(store.settings.card_number),
      card_number: store.settings.card_number,
      card_holder: store.settings.card_holder,
      stars_enabled: tgBot.isActive(),
      ton_enabled: Boolean(store.settings.ton_wallet),
      ton_wallet: store.settings.ton_wallet,
      rent_ton_enabled: Boolean(store.settings.rent_ton_wallet),
      rent_ton_wallet: store.settings.rent_ton_wallet,
    },
    bot: {
      connected: tgBot.isActive(),
      username: botUsername,
      pricing_url: store.settings.bot_pricing_url || '',
    },
    pending_rental,
    support_username: store.settings.support_username || (botUsername ? `@${botUsername}` : ''),
    theme,
  });
});

app.get('/api/catalog', (req, res) => {
  const counts = { stars: 0, premium: 0, smm: 0, gift: 0, rent: 0 };
  const starsRate = Number(store.settings.stars_uzs_rate || 0);
  const tonRate = Number(store.settings.ton_uzs_rate || 0);

  const products = store.products
    .filter((p) => p.is_active)
    .map((p) => {
      if (counts[p.category] !== undefined) counts[p.category]++;
      return {
        id: p.id,
        category: p.category,
        api_code: p.api_code,
        title: p.title,
        price_uzs: p.price_uzs,
        stars_price: starsRate > 0 ? Math.max(1, Math.ceil(p.price_uzs / starsRate)) : 0,
        ton_price: tonRate > 0 ? (p.price_uzs / tonRate).toFixed(3) : '—',
        emoji_key: p.emoji_key || p.category,
      };
    });

  const rent_nfts = store.nfts
    .filter((n) => n.is_active && !n.busy)
    .map((n) => {
      counts.rent++;
      return serializeNft(n);
    });

  res.json({
    ok: true,
    counts,
    products,
    rent_nfts,
    price_meta: store.priceMeta,
  });
});

app.get('/api/orders', (req, res) => {
  const user = authenticateRequest(req);
  const orders = Array.from(store.orders.values())
    .filter((o) => o.user_id === user.user_id)
    .sort((a, b) => b.created_at - a.created_at)
    .map(serializeOrder);
  const rentals = Array.from(store.rentals.values())
    .filter((r) => r.user_id === user.user_id)
    .sort((a, b) => b.created_at - a.created_at)
    .map(serializeRental);
  res.json({ ok: true, orders, rentals });
});

app.post('/api/orders', async (req, res) => {
  const user = authenticateRequest(req);
  const { order_type, product_id, quantity, target, link, payment_method } = req.body || {};

  const orderUid = 'ORD-' + Math.floor(100000 + Math.random() * 900000);
  let amount_uzs = Number(req.body?.amount_uzs || 25000);
  let item_title = 'Telegram Stars';
  let resolvedTarget = target || link || `@${user.username}`;

  if (order_type === 'topup') {
    amount_uzs = Math.max(1000, Math.floor(Number(req.body?.amount_uzs || 1000)));
    item_title = 'Hisobni to‘ldirish';
    resolvedTarget = `Balans (${user.user_id})`;
  } else if (order_type === 'post_stars') {
    const qty = Math.max(1, Math.floor(Number(quantity || 1)));
    const postRate = Number(store.settings.post_star_price_uzs || 0);
    if (postRate <= 0) {
      return res.status(503).json({ ok: false, error: { code: 'rates_unavailable', message: 'Bot narxlari hali sinxronlanmagan.' } });
    }
    amount_uzs = qty * postRate;
    item_title = `${qty} ta Post Stars`;
    resolvedTarget = link || target || '';
  } else if (product_id) {
    const prod = store.products.find((p) => p.id === Number(product_id));
    if (!prod) {
      return res.status(404).json({ ok: false, error: { code: 'not_found', message: 'Mahsulot topilmadi.' } });
    }
    const qty = Math.max(1, Math.floor(Number(quantity || 1)));
    amount_uzs = prod.price_uzs * qty;
    item_title = prod.title;
  }

  const method = payment_method || 'balance';
  const realUser = store.users.get(user.user_id);
  if (method === 'balance') {
    if (order_type === 'topup') {
      return res.status(400).json({ ok: false, error: { code: 'invalid_method', message: 'Balansni balans bilan to‘ldirib bo‘lmaydi.' } });
    }
    if (!realUser || realUser.balance < amount_uzs) {
      return res.status(400).json({ ok: false, error: { code: 'insufficient_balance', message: 'Hisobingizda mablag‘ yetarli emas.' } });
    }
    realUser.balance -= amount_uzs;
    realUser.total_spent += amount_uzs;
  }

  const tonRate = Number(store.settings.ton_uzs_rate || 0);
  const amountTon = tonRate > 0 ? (amount_uzs / tonRate).toFixed(4) : '0';
  const nano = tonRate > 0 ? Math.round((amount_uzs / tonRate) * 1e9) : 0;
  let apiCodeResolved = '';
  if (product_id) {
    const prod = store.products.find((p) => p.id === Number(product_id));
    if (prod) apiCodeResolved = prod.api_code;
  }

  const order = {
    order_uid: orderUid,
    user_id: user.user_id,
    username: user.username,
    order_type: order_type || 'stars',
    product_id: product_id ? Number(product_id) : null,
    api_code: apiCodeResolved,
    item_title,
    target: resolvedTarget,
    amount_uzs,
    quantity: Number(quantity || 1),
    payment_method: method,
    status: method === 'balance' ? 'completed' : 'pending',
    has_receipt: false,
    ton_wallet: store.settings.ton_wallet,
    ton_amount: amountTon,
    ton_url: store.settings.ton_wallet ? `ton://transfer/${store.settings.ton_wallet}?amount=${nano}&text=${encodeURIComponent(orderUid)}` : '',
    created_at: Date.now(),
  };

  store.orders.set(orderUid, order);
  if (method === 'balance' && realUser) {
    await creditPurchaseReferral(realUser, amount_uzs);
    if (order.order_type !== 'topup') {
      await tryDispatchOrderToExternalApi(order);
    }
    await tgBot.notifyUser(
      user.user_id,
      `✅ <b>Buyurtma balansdan to‘landi!</b>\n🆔 <code>${orderUid}</code>\n📦 ${item_title}\n🎯 ${resolvedTarget}`
    );
  }
  persistStore();
  const payment = method === 'balance' ? null : await buildPaymentPayload(order, method);
  res.json({
    ok: true,
    order: serializeOrder(order),
    payment,
  });
});

async function checkTonTransactionOnChain(wallet, expectedComment, minAmountTon) {
  if (!wallet) return false;
  try {
    const apiBase = (process.env.TON_API_URL || 'https://tonapi.io').replace(/\/+$/, '');
    const headers = { Accept: 'application/json' };
    if (process.env.TON_API_KEY) headers.Authorization = `Bearer ${process.env.TON_API_KEY}`;
    const url = `${apiBase}/v2/blockchain/accounts/${encodeURIComponent(wallet)}/transactions?limit=25`;
    const resp = await fetch(url, { signal: AbortSignal.timeout(7000), headers });
    if (!resp.ok) return false;
    const data = await resp.json();
    const txs = Array.isArray(data?.transactions) ? data.transactions : [];
    const minNano = Math.round(Number(minAmountTon || 0) * 1e9 * 0.98);
    return txs.some((tx) => {
      const inMsg = tx?.in_msg;
      if (!inMsg) return false;
      const val = Number(inMsg.value || 0);
      const comment = String(inMsg.decoded_body?.text || inMsg.message || '').trim();
      return comment === expectedComment && val >= minNano;
    });
  } catch {
    return false;
  }
}

app.post('/api/orders/:uid/verify-ton', async (req, res) => {
  const user = authenticateRequest(req);
  const adminAuth = resolveAdminAuth(req, user);
  const existing = store.orders.get(req.params.uid);
  if (!existing) return res.status(404).json({ ok: false, error: { code: 'not_found', message: 'Buyurtma topilmadi.' } });
  if (existing.user_id !== user.user_id && !adminAuth.authorized) {
    return res.status(403).json({ ok: false, error: { code: 'forbidden', message: 'Ruxsat yo‘q.' } });
  }
  const confirmed = adminAuth.authorized || (await checkTonTransactionOnChain(existing.ton_wallet, existing.order_uid, existing.ton_amount));
  if (!confirmed) {
    return res.status(404).json({ ok: false, error: { code: 'tx_not_found', message: 'TON tarmog‘ida to‘lov hali topilmadi. Bir oz kuting.' } });
  }
  const order = await approveAndFulfillOrder(req.params.uid, 'ton');
  res.json({ ok: true, verified: true, order: serializeOrder(order) });
});

app.post('/api/orders/:uid/receipt', async (req, res) => {
  const user = authenticateRequest(req);
  const adminAuth = resolveAdminAuth(req, user);
  const order = store.orders.get(req.params.uid);
  if (!order) return res.status(404).json({ ok: false, error: { code: 'not_found', message: 'Buyurtma topilmadi.' } });
  if (order.user_id !== user.user_id && !adminAuth.authorized) {
    return res.status(403).json({ ok: false, error: { code: 'forbidden', message: 'Ruxsat yo‘q.' } });
  }

  let fileData = null;
  try {
    fileData = await parseMultipartSingleFile(req);
  } catch (err) {
    return res.status(400).json({ ok: false, error: { code: 'invalid_file', message: err.message } });
  }

  order.has_receipt = true;
  order.status = 'review';
  persistStore();
  await tgBot.notifyAdminsReceipt(
    order,
    fileData?.buffer || null,
    fileData?.filename || 'receipt.jpg',
    fileData?.contentType || 'image/jpeg'
  );
  res.json({ ok: true, order: serializeOrder(order), message: 'Chek qabul qilindi va tekshiruvga yuborildi' });
});

app.post('/api/orders/:uid/stars-invoice', async (req, res) => {
  const user = authenticateRequest(req);
  const adminAuth = resolveAdminAuth(req, user);
  const order = store.orders.get(req.params.uid);
  if (!order) return res.status(404).json({ ok: false, error: { code: 'not_found', message: 'Buyurtma topilmadi.' } });
  if (order.user_id !== user.user_id && !adminAuth.authorized) {
    return res.status(403).json({ ok: false, error: { code: 'forbidden', message: 'Ruxsat yo‘q.' } });
  }
  const payment = await buildPaymentPayload(order, 'telegram_stars');
  res.json({ ok: true, payment });
});

app.post('/api/orders/:uid/cancel', (req, res) => {
  const user = authenticateRequest(req);
  const adminAuth = resolveAdminAuth(req, user);
  const order = store.orders.get(req.params.uid);
  if (!order) return res.status(404).json({ ok: false, error: { code: 'not_found', message: 'Buyurtma topilmadi.' } });
  if (order.user_id !== user.user_id && !adminAuth.authorized) {
    return res.status(403).json({ ok: false, error: { code: 'forbidden', message: 'Ruxsat yo‘q.' } });
  }
  order.status = 'cancelled';
  persistStore();
  res.json({ ok: true, order: serializeOrder(order) });
});

app.get('/api/leaderboard', (req, res) => {
  const user = authenticateRequest(req);
  const items = Array.from(store.users.values())
    .filter((u) => Number(u.total_spent) > 0 || u.user_id === user.user_id)
    .sort((a, b) => Number(b.total_spent || 0) - Number(a.total_spent || 0))
    .slice(0, 10)
    .map((u, idx) => ({
      rank: idx + 1,
      full_name: u.full_name || (u.username ? `@${u.username}` : `User ${u.user_id}`),
      total_spent: Number(u.total_spent || 0),
      is_me: u.user_id === user.user_id,
    }));

  res.json({ ok: true, items });
});

app.get('/api/fragment', async (req, res) => {
  const category = String(req.query.category || 'all');
  const search = String(req.query.search || '').trim().toLowerCase();
  const sort = String(req.query.sort || 'default');
  const limit = Math.min(50, Math.max(1, Number(req.query.limit || 24)));
  const offset = Math.max(0, Number(req.query.offset || 0));

  const liveItems = await fetchLiveFragmentCatalog();
  let items = liveItems.filter((item) => {
    if (category !== 'all' && item.category !== category) return false;
    if (search && !item.title.toLowerCase().includes(search) && !item.subtitle.toLowerCase().includes(search)) return false;
    return true;
  });

  if (sort === 'price_asc') items = [...items].sort((a, b) => a.price_ton - b.price_ton);
  else if (sort === 'price_desc') items = [...items].sort((a, b) => b.price_ton - a.price_ton);

  const total = items.length;
  const paged = items.slice(offset, offset + limit);
  res.json({ ok: true, total, items: paged });
});

app.get('/api/rentals', (req, res) => {
  const user = authenticateRequest(req);
  const rentals = Array.from(store.rentals.values())
    .filter((r) => r.user_id === user.user_id)
    .map(serializeRental);
  res.json({ ok: true, rentals });
});

app.post('/api/rentals', (req, res) => {
  const user = authenticateRequest(req);
  const { nft_id, duration_days } = req.body || {};
  const nft = store.nfts.find((n) => n.id === Number(nft_id));
  if (!nft) {
    return res.status(404).json({ ok: false, error: { code: 'not_found', message: 'NFT topilmadi.' } });
  }
  const days = Math.min(365, Math.max(1, Math.floor(Number(duration_days || 7))));
  const totalNano = (nft.daily_price_nano || 500000000) * days;
  const amountTon = (totalNano / 1e9).toFixed(4).replace(/\.?0+$/, '');

  const id = store.rentals.size + 1;
  const rentalUid = 'RENT-' + Math.floor(10000 + Math.random() * 90000);
  const rental = {
    id,
    rental_uid: rentalUid,
    user_id: user.user_id,
    nft_id: nft.id,
    nft_title: nft.title,
    model: nft.model,
    model_label: nft.model_label,
    backdrop: nft.backdrop,
    backdrop_label: nft.backdrop_label,
    pattern: nft.pattern,
    pattern_label: nft.pattern_label,
    duration_days: days,
    amount_ton: amountTon,
    amount_nano: totalNano,
    status: 'awaiting_payment',
    has_tx: false,
    has_account_link: false,
    created_at: Date.now(),
  };
  store.rentals.set(id, rental);
  persistStore();
  res.json({ ok: true, rental: serializeRental(rental) });
});

app.post('/api/rentals/:id/verify-ton', async (req, res) => {
  const user = authenticateRequest(req);
  const adminAuth = resolveAdminAuth(req, user);
  const rental = store.rentals.get(Number(req.params.id));
  if (!rental) return res.status(404).json({ ok: false, error: { code: 'not_found', message: 'Ijara topilmadi.' } });
  if (rental.user_id !== user.user_id && !adminAuth.authorized) {
    return res.status(403).json({ ok: false, error: { code: 'forbidden', message: 'Ruxsat yo‘q.' } });
  }
  const confirmed = adminAuth.authorized || (await checkTonTransactionOnChain(store.settings.rent_ton_wallet, rental.rental_uid, rental.amount_ton));
  if (!confirmed) {
    return res.status(404).json({ ok: false, error: { code: 'tx_not_found', message: 'TON tarmog‘ida to‘lov hali topilmadi.' } });
  }
  rental.status = 'awaiting_account_link';
  persistStore();
  res.json({ ok: true, verified: true, rental: serializeRental(rental) });
});

app.post('/api/rentals/:id/submit-tx', async (req, res) => {
  const user = authenticateRequest(req);
  const adminAuth = resolveAdminAuth(req, user);
  const rental = store.rentals.get(Number(req.params.id));
  if (!rental) return res.status(404).json({ ok: false, error: { code: 'not_found', message: 'Ijara topilmadi.' } });
  if (rental.user_id !== user.user_id && !adminAuth.authorized) {
    return res.status(403).json({ ok: false, error: { code: 'forbidden', message: 'Ruxsat yo‘q.' } });
  }
  rental.has_tx = true;
  rental.payment_tx = req.body?.payment_tx || '';
  rental.status = 'awaiting_review';
  persistStore();
  await tgBot.notifyAdminsRental(rental, 'Yangi NFT ijara TX cheki');
  res.json({ ok: true, rental: serializeRental(rental) });
});

app.post('/api/rentals/:id/cancel', (req, res) => {
  const user = authenticateRequest(req);
  const adminAuth = resolveAdminAuth(req, user);
  const rental = store.rentals.get(Number(req.params.id));
  if (!rental) return res.status(404).json({ ok: false, error: { code: 'not_found', message: 'Ijara topilmadi.' } });
  if (rental.user_id !== user.user_id && !adminAuth.authorized) {
    return res.status(403).json({ ok: false, error: { code: 'forbidden', message: 'Ruxsat yo‘q.' } });
  }
  rental.status = 'cancelled';
  persistStore();
  res.json({ ok: true, rental: serializeRental(rental) });
});

app.post('/api/rentals/:id/account-link', async (req, res) => {
  const user = authenticateRequest(req);
  const adminAuth = resolveAdminAuth(req, user);
  const rental = store.rentals.get(Number(req.params.id));
  if (!rental) return res.status(404).json({ ok: false, error: { code: 'not_found', message: 'Ijara topilmadi.' } });
  if (rental.user_id !== user.user_id && !adminAuth.authorized) {
    return res.status(403).json({ ok: false, error: { code: 'forbidden', message: 'Ruxsat yo‘q.' } });
  }
  rental.has_account_link = true;
  rental.account_link = req.body?.account_link || '';
  rental.status = 'install_pending';
  persistStore();
  await tgBot.notifyAdminsRental(rental, 'NFT o‘rnatish uchun tc:// havola keldi');
  res.json({ ok: true, rental: serializeRental(rental) });
});

// Admin Auth Endpoints (Password login, First-run password claim, Logout, Change password)
app.get('/api/admin/auth/status', (req, res) => {
  const user = authenticateRequest(req);
  res.json({ ok: true, admin_auth: resolveAdminAuth(req), user_id: user.user_id });
});

app.post('/api/admin/auth/setup', (req, res) => {
  const user = authenticateRequest(req);
  if (ADMIN_PASSCODE || store.adminPassHash) {
    return res.status(409).json({
      ok: false,
      error: { code: 'already_configured', message: 'Admin parol allaqachon o‘rnatilgan. Parol bilan kiring.' },
    });
  }
  const passcode = String(req.body?.passcode ?? req.body?.password ?? '').trim();
  if (passcode.length < 4 || passcode.length > 128) {
    return res.status(400).json({
      ok: false,
      error: { code: 'weak_passcode', message: 'Parol kamida 4 ta belgidan iborat bo‘lishi kerak.' },
    });
  }
  store.adminPassHash = hashAdminPasscode(passcode);
  persistStore();
  const adminToken = createAdminSession(user.user_id);
  res.json({
    ok: true,
    admin_token: adminToken,
    admin_auth: { authorized: true, method: 'password', password_configured: true, env_managed: Boolean(ADMIN_PASSCODE) },
  });
});

app.post('/api/admin/auth/login', (req, res) => {
  const ip = req.ip || req.socket?.remoteAddress || 'unknown';
  const rate = checkLoginRateLimit(ip);
  if (!rate.allowed) {
    return res.status(429).json({
      ok: false,
      error: { code: 'rate_limited', message: `Juda ko‘p urinish. ${rate.waitSeconds} soniyadan keyin urining.` },
    });
  }
  const user = authenticateRequest(req);
  if (!isAdminPassConfigured()) {
    return res.status(400).json({
      ok: false,
      error: { code: 'setup_required', message: 'Avval birinchi admin parolini o‘rnating.' },
    });
  }
  const passcode = String(req.body?.passcode ?? req.body?.password ?? '');
  if (!verifyAdminPassword(passcode)) {
    recordFailedLogin(ip);
    return res.status(403).json({
      ok: false,
      error: { code: 'invalid_passcode', message: 'Admin parol noto‘g‘ri! Ruxsat berilmadi.' },
    });
  }
  clearFailedLogins(ip);
  const adminToken = createAdminSession(user.user_id);
  res.json({
    ok: true,
    admin_token: adminToken,
    admin_auth: { authorized: true, method: 'password', password_configured: true, env_managed: Boolean(ADMIN_PASSCODE) },
  });
});

app.post('/api/admin/auth/logout', (req, res) => {
  const token = extractAdminToken(req);
  if (token) adminSessions.delete(token);
  res.json({
    ok: true,
    admin_auth: { authorized: false, method: 'none', password_configured: isAdminPassConfigured(), env_managed: Boolean(ADMIN_PASSCODE) },
  });
});

app.post('/api/admin/auth/change-password', requireAdmin, (req, res) => {
  if (ADMIN_PASSCODE) {
    return res.status(400).json({
      ok: false,
      error: { code: 'env_managed', message: 'Parol server muhit sozlamasi (ADMIN_PASSCODE) orqali boshqarilmoqda.' },
    });
  }
  const nextPass = String(req.body?.passcode ?? req.body?.password ?? '').trim();
  if (nextPass.length < 4 || nextPass.length > 128) {
    return res.status(400).json({
      ok: false,
      error: { code: 'weak_passcode', message: 'Yangi parol kamida 4 ta belgidan iborat bo‘lishi kerak.' },
    });
  }
  store.adminPassHash = hashAdminPasscode(nextPass);
  persistStore();
  res.json({
    ok: true,
    message: 'Admin parol muvaffaqiyatli yangilandi.',
    admin_auth: resolveAdminAuth(req),
  });
});

// Protected Admin & API Hub Middleware (ALL routes below require verified Admin ID or Admin Password session)
app.use('/api/admin', requireAdmin);

// Admin endpoints
app.get('/api/admin/overview', (req, res) => {
  const orders = Array.from(store.orders.values());
  const status_counts = {};
  let total_revenue = 0;
  let today_revenue = 0;
  let today_orders = 0;
  const startOfDay = new Date().setHours(0, 0, 0, 0);

  for (const o of orders) {
    status_counts[o.status] = (status_counts[o.status] || 0) + 1;
    if (o.status === 'completed') total_revenue += o.amount_uzs;
    if (o.created_at >= startOfDay) {
      today_orders++;
      if (o.status === 'completed') today_revenue += o.amount_uzs;
    }
  }

  res.json({
    ok: true,
    overview: {
      total_orders: orders.length,
      today_orders,
      total_revenue,
      today_revenue,
      users_count: store.users.size,
      products_active: store.products.filter((p) => p.is_active).length,
      products_total: store.products.length,
      pending_rentals: Array.from(store.rentals.values()).filter((r) => r.status !== 'completed' && r.status !== 'cancelled').length,
      nfts_total: store.nfts.length,
      status_counts,
    },
  });
});

app.get('/api/admin/orders', (req, res) => {
  const status = String(req.query.status || '');
  let orders = Array.from(store.orders.values()).sort((a, b) => b.created_at - a.created_at);
  if (status) orders = orders.filter((o) => o.status === status);
  res.json({ ok: true, orders: orders.map(serializeOrder) });
});

app.post('/api/admin/orders/:uid/:action', async (req, res) => {
  const action = req.params.action;
  let order = null;
  if (action === 'approve' || action === 'complete') {
    order = await approveAndFulfillOrder(req.params.uid);
  } else if (action === 'reject') {
    order = await rejectOrder(req.params.uid);
  } else {
    order = store.orders.get(req.params.uid) || null;
  }
  if (!order) return res.status(404).json({ ok: false, error: { code: 'not_found', message: 'Buyurtma topilmadi.' } });
  res.json({ ok: true, order: serializeOrder(order) });
});

app.get('/api/admin/users', (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  let users = Array.from(store.users.values());
  if (q) {
    users = users.filter(
      (u) =>
        String(u.user_id).includes(q) ||
        (u.username || '').toLowerCase().includes(q) ||
        (u.full_name || '').toLowerCase().includes(q)
    );
  }
  res.json({ ok: true, users });
});

app.get('/api/admin/products', (req, res) => {
  res.json({ ok: true, products: store.products });
});

app.post('/api/admin/products/:id/toggle', (req, res) => {
  const prod = store.products.find((p) => p.id === Number(req.params.id));
  if (prod) {
    prod.is_active = !prod.is_active;
    persistStore();
  }
  res.json({ ok: true, product: prod });
});

app.post('/api/admin/products/:id/price', (req, res) => {
  const prod = store.products.find((p) => p.id === Number(req.params.id));
  if (prod && req.body?.price_uzs) {
    prod.price_uzs = Number(req.body.price_uzs);
    prod.price_locked = true;
    persistStore();
  }
  res.json({ ok: true, product: prod });
});

app.post('/api/admin/products', (req, res) => {
  const { category, title, price_uzs, api_code } = req.body || {};
  const newProd = {
    id: store.products.length + 1,
    category: category || 'stars',
    api_code: api_code || `custom_${Date.now()}`,
    title: title || 'Yangi mahsulot',
    price_uzs: Number(price_uzs || 0),
    is_active: true,
    emoji_key: category || 'stars',
    price_locked: true,
  };
  store.products.push(newProd);
  persistStore();
  res.json({ ok: true, product: newProd });
});

app.get('/api/admin/rentals', (req, res) => {
  const rentals = Array.from(store.rentals.values()).map(serializeRental);
  res.json({ ok: true, rentals });
});

app.post('/api/admin/rentals/:id/:action', async (req, res) => {
  const rental = await applyRentalAction(Number(req.params.id), req.params.action);
  res.json({ ok: true, rental: rental ? serializeRental(rental) : null });
});

app.get('/api/admin/nfts', (req, res) => {
  res.json({ ok: true, nfts: store.nfts.map(serializeNft) });
});

app.post('/api/admin/nfts', (req, res) => {
  const { title, nft_address, daily_price_ton, model, backdrop, pattern } = req.body || {};
  const cleanAddr = String(nft_address || '').trim();
  if (!title || !cleanAddr) {
    return res.status(400).json({ ok: false, error: { code: 'invalid_nft', message: 'NFT nomi va haqiqiy TON manzili majburiy.' } });
  }
  const dailyTon = Number(daily_price_ton || 0.5);
  const MODELS = ['plush_pepe', 'durovs_cap', 'vintage_cigar', 'astral_shard', 'ion_gem', 'heart_locket'];
  const BACKDROPS = ['emerald_forest', 'midnight_sapphire', 'royal_amber', 'crimson_velvet', 'cyber_violet', 'obsidian_gold'];
  const PATTERNS = ['arabesque', 'stars', 'diamonds', 'crescents', 'crowns', 'hexgrid'];
  const idx = store.nfts.length;

  const nft = {
    id: idx + 1,
    title: String(title).trim(),
    nft_address: cleanAddr,
    daily_price_ton: String(dailyTon),
    daily_price_nano: Math.round(dailyTon * 1e9),
    model: model || MODELS[idx % MODELS.length],
    model_label: String(title).trim(),
    backdrop: backdrop || BACKDROPS[idx % BACKDROPS.length],
    backdrop_label: 'Collectible',
    pattern: pattern || PATTERNS[idx % PATTERNS.length],
    pattern_label: 'Naqsh',
    edition: `#${idx + 1}`,
    is_active: true,
    busy: false,
  };
  store.nfts.push(nft);
  persistStore();
  res.json({ ok: true, nft: serializeNft(nft) });
});

app.post('/api/admin/nfts/:id/toggle', (req, res) => {
  const nft = store.nfts.find((n) => n.id === Number(req.params.id));
  if (nft) {
    nft.is_active = !nft.is_active;
    persistStore();
  }
  res.json({ ok: true, nft: nft ? serializeNft(nft) : null });
});

app.post('/api/admin/nfts/:id/price', (req, res) => {
  const nft = store.nfts.find((n) => n.id === Number(req.params.id));
  if (nft && req.body?.daily_price_ton) {
    const dailyTon = Number(req.body.daily_price_ton);
    nft.daily_price_ton = String(dailyTon);
    nft.daily_price_nano = Math.round(dailyTon * 1e9);
    persistStore();
  }
  res.json({ ok: true, nft: nft ? serializeNft(nft) : null });
});

app.get('/api/admin/settings', (req, res) => {
  const safeSettings = { ...store.settings, bot_pricing_key: store.settings.bot_pricing_key ? '••••••••' : '' };
  res.json({ ok: true, settings: safeSettings, price_meta: store.priceMeta, admin_auth: req.adminAuth });
});

app.post('/api/admin/settings', async (req, res) => {
  const values = req.body?.values || req.body || {};
  if (values.bot_pricing_url && String(values.bot_pricing_url).trim()) {
    try {
      validateExternalUrl(values.bot_pricing_url);
    } catch (err) {
      return res.status(400).json({ ok: false, error: { code: 'invalid_url', message: err.message } });
    }
  }
  const allowedKeys = [
    'post_star_price_uzs', 'min_post_stars', 'stars_uzs_rate', 'ton_uzs_rate',
    'price_markup_percent', 'card_number', 'card_holder', 'ton_wallet',
    'rent_ton_wallet', 'support_username', 'ref_bonus_type', 'ref_bonus_amount',
    'ref_enabled', 'auto_price_enabled', 'ton_auto_verify', 'bot_pricing_url',
  ];
  for (const key of allowedKeys) {
    if (values[key] !== undefined) store.settings[key] = String(values[key]);
  }
  recalculateCatalogPrices(store);
  if (values.bot_pricing_url || values.auto_price_enabled === '1') {
    await syncPricesFromBotAndMarket({ force: true });
  } else {
    persistStore();
  }
  res.json({ ok: true, settings: { ...store.settings, bot_pricing_key: store.settings.bot_pricing_key ? '••••••••' : '' }, price_meta: store.priceMeta });
});

app.post('/api/admin/sync-bot-prices', async (req, res) => {
  if (req.body?.bot_pricing_url !== undefined) {
    const urlStr = String(req.body.bot_pricing_url || '').trim();
    if (urlStr) {
      try {
        validateExternalUrl(urlStr);
      } catch (err) {
        return res.status(400).json({ ok: false, error: { code: 'invalid_url', message: err.message } });
      }
    }
    store.settings.bot_pricing_url = urlStr;
  }
  if (req.body?.bot_pricing_key !== undefined) {
    const k = String(req.body.bot_pricing_key || '').trim();
    if (k && !k.includes('••••')) store.settings.bot_pricing_key = k;
  }
  const meta = await syncPricesFromBotAndMarket({ force: true });
  res.json({
    ok: true,
    price_meta: meta,
    rates: {
      post_star_price_uzs: Number(store.settings.post_star_price_uzs),
      stars_uzs_rate: Number(store.settings.stars_uzs_rate),
      ton_uzs_rate: Number(store.settings.ton_uzs_rate),
    },
  });
});

/* ---------- Universal API Providers (Stars, Gifts, NFT Rent, SMM) ---------- */
app.get('/api/admin/providers', (req, res) => {
  const providers = Object.values(store.apiProviders).map(sanitizeProviderForClient);
  res.json({
    ok: true,
    is_admin: true,
    presets: PROVIDER_PRESETS,
    providers,
    inbound_api_key: store.inboundApiKey,
    bot_sync: {
      bot_connected: tgBot.isActive(),
      bot_username: tgBot.getBotUsername() || store.priceMeta.bot_username || '',
      bot_pricing_url: store.settings.bot_pricing_url || '',
      price_meta: store.priceMeta,
    },
  });
});

app.post('/api/admin/providers/:id', (req, res) => {
  const provider = store.apiProviders[req.params.id];
  if (!provider) {
    return res.status(404).json({ ok: false, error: { code: 'not_found', message: 'API provayder topilmadi.' } });
  }
  const b = req.body || {};
  if (b.base_url !== undefined && String(b.base_url).trim()) {
    try {
      validateExternalUrl(b.base_url);
    } catch (err) {
      return res.status(400).json({ ok: false, error: { code: 'invalid_url', message: err.message } });
    }
  }
  if (b.payload_template !== undefined) {
    try {
      JSON.parse(String(b.payload_template || '{}'));
    } catch {
      return res.status(400).json({ ok: false, error: { code: 'invalid_json', message: 'Payload JSON formati noto‘g‘ri.' } });
    }
  }

  if (b.enabled !== undefined) provider.enabled = Boolean(b.enabled);
  if (b.preset !== undefined) provider.preset = String(b.preset);
  if (b.base_url !== undefined) provider.base_url = String(b.base_url).trim();
  if (b.order_path !== undefined) provider.order_path = String(b.order_path).trim();
  if (b.catalog_path !== undefined) provider.catalog_path = String(b.catalog_path).trim();
  if (b.status_path !== undefined) provider.status_path = String(b.status_path).trim();
  if (b.http_method !== undefined) provider.http_method = String(b.http_method).toUpperCase();
  if (b.auth_type !== undefined) provider.auth_type = String(b.auth_type);
  if (b.auth_header !== undefined) provider.auth_header = String(b.auth_header).trim() || 'Authorization';
  if (b.extra_headers !== undefined) provider.extra_headers = String(b.extra_headers || '{}');
  if (b.payload_template !== undefined) provider.payload_template = String(b.payload_template || '{}');
  if (b.response_id_path !== undefined) provider.response_id_path = String(b.response_id_path).trim() || 'id';
  if (b.response_items_path !== undefined) provider.response_items_path = String(b.response_items_path).trim();

  // Only update API key if user supplied a new non-masked secret
  if (typeof b.api_key === 'string') {
    const k = b.api_key.trim();
    if (k && !k.includes('••••')) {
      provider.api_key = k;
    } else if (k === '' && b.clear_api_key) {
      provider.api_key = '';
    }
  }

  persistStore();
  res.json({ ok: true, provider: sanitizeProviderForClient(provider) });
});

app.post('/api/admin/providers/:id/test', async (req, res) => {
  const provider = store.apiProviders[req.params.id];
  if (!provider) {
    return res.status(404).json({ ok: false, error: { code: 'not_found', message: 'Provayder topilmadi.' } });
  }
  try {
    const result = await testProviderConnection(provider);
    provider.last_test = {
      ok: result.ok,
      status_code: result.status_code,
      latency_ms: result.latency_ms,
      tested_at: new Date().toISOString(),
    };
    res.json({ ok: true, result, provider: sanitizeProviderForClient(provider) });
  } catch (err) {
    provider.last_test = {
      ok: false,
      status_code: 0,
      latency_ms: 0,
      error: err.message,
      tested_at: new Date().toISOString(),
    };
    res.status(400).json({ ok: false, error: { code: 'test_failed', message: err.message } });
  }
});

app.post('/api/admin/providers/:id/sync', async (req, res) => {
  const provider = store.apiProviders[req.params.id];
  if (!provider) {
    return res.status(404).json({ ok: false, error: { code: 'not_found', message: 'Provayder topilmadi.' } });
  }
  try {
    const rawItems = await syncProviderCatalog(provider);
    let importedCount = 0;

    if (provider.id === 'nft_rent') {
      const MODELS = ['plush_pepe', 'durovs_cap', 'vintage_cigar', 'astral_shard', 'ion_gem', 'heart_locket'];
      const BACKDROPS = ['emerald_forest', 'midnight_sapphire', 'royal_amber', 'crimson_velvet', 'cyber_violet', 'obsidian_gold'];
      const PATTERNS = ['arabesque', 'stars', 'diamonds', 'crescents', 'crowns', 'hexgrid'];
      for (const item of rawItems.slice(0, 50)) {
        const title = item.title || item.name;
        const addr = item.nft_address || item.address || `EQ_SYNC_${Date.now()}_${importedCount}`;
        if (!title) continue;
        const dailyTon = Number(item.daily_price_ton || item.price_ton || item.price || 0.75);
        const existing = store.nfts.find((n) => n.nft_address === addr || n.title === title);
        if (existing) {
          existing.daily_price_ton = String(dailyTon);
          existing.daily_price_nano = Math.round(dailyTon * 1e9);
        } else {
          const idx = store.nfts.length;
          store.nfts.push({
            id: idx + 1,
            title: String(title),
            nft_address: String(addr),
            daily_price_ton: String(dailyTon),
            daily_price_nano: Math.round(dailyTon * 1e9),
            model: item.model || MODELS[idx % MODELS.length],
            model_label: item.model_label || String(title),
            backdrop: item.backdrop || BACKDROPS[idx % BACKDROPS.length],
            backdrop_label: item.backdrop_label || 'Synced Backdrop',
            pattern: item.pattern || PATTERNS[idx % PATTERNS.length],
            pattern_label: item.pattern_label || 'Synced Naqsh',
            edition: item.edition || `#${100 + idx}`,
            is_active: true,
            busy: false,
          });
        }
        importedCount++;
      }
    } else {
      const fallbackCat = provider.id === 'gifts' ? 'gift' : provider.id === 'stars' ? 'stars' : 'smm';
      for (const item of rawItems.slice(0, 80)) {
        const title = item.title || item.name;
        if (!title) continue;
        const code = String(item.api_code || item.code || item.service || item.id || `sync_${importedCount}`);
        const priceUzs = Math.max(100, Math.round(Number(item.price_uzs || item.rate || item.price || 15000)));
        const existing = store.products.find((p) => p.api_code === code);
        if (existing) {
          existing.price_uzs = priceUzs;
          existing.title = String(title);
        } else {
          store.products.push({
            id: store.products.length + 1,
            category: item.category || fallbackCat,
            api_code: code,
            title: String(title),
            price_uzs: priceUzs,
            is_active: true,
            emoji_key: item.emoji_key || fallbackCat,
          });
        }
        importedCount++;
      }
    }

    persistStore();
    res.json({ ok: true, imported: importedCount, total_received: rawItems.length });
  } catch (err) {
    res.status(400).json({ ok: false, error: { code: 'sync_failed', message: err.message } });
  }
});

app.post('/api/admin/api-key/regenerate', (req, res) => {
  store.inboundApiKey = generateApiKey();
  persistStore();
  res.json({ ok: true, inbound_api_key: store.inboundApiKey });
});

/* ---------- Universal Inbound Gateway (/api/v1/*) for Any External Bot/Site ---------- */
function verifyInboundApiKey(req, res, next) {
  const headerKey = String(req.headers['x-api-key'] || '').trim();
  const bearerKey = String(req.headers.authorization || '').replace(/^bearer\s+/i, '').trim();
  const queryKey = String(req.query.api_key || '').trim();
  const supplied = headerKey || bearerKey || queryKey;

  if (!supplied || supplied !== store.inboundApiKey) {
    return res.status(401).json({
      ok: false,
      error: { code: 'unauthorized', message: 'Noto‘g‘ri yoki kiritilmagan API kalit (X-API-Key / Bearer).' },
    });
  }
  next();
}

app.get('/api/v1/services', verifyInboundApiKey, (req, res) => {
  const category = String(req.query.category || '').trim().toLowerCase();
  const starsRate = Number(store.settings.stars_uzs_rate || 0);
  const tonRate = Number(store.settings.ton_uzs_rate || 0);

  const services = store.products
    .filter((p) => p.is_active && (!category || p.category === category))
    .map((p) => ({
      id: p.id,
      type: p.category,
      api_code: p.api_code,
      title: p.title,
      price_uzs: p.price_uzs,
      price_stars: starsRate > 0 ? Math.max(1, Math.ceil(p.price_uzs / starsRate)) : 0,
      price_ton: tonRate > 0 ? (p.price_uzs / tonRate).toFixed(4) : '0',
    }));

  const rent_nfts = !category || category === 'nft' || category === 'rent'
    ? store.nfts.filter((n) => n.is_active && !n.busy).map(serializeNft)
    : [];

  res.json({
    ok: true,
    rates: {
      post_star_price_uzs: Number(store.settings.post_star_price_uzs || 0),
      stars_uzs_rate: starsRate,
      ton_uzs_rate: tonRate,
    },
    price_meta: store.priceMeta,
    services,
    rent_nfts,
  });
});

app.post('/api/v1/orders', verifyInboundApiKey, async (req, res) => {
  const { type, order_type, product_id, api_code, target, link, quantity } = req.body || {};
  const resolvedType = String(type || order_type || 'stars').toLowerCase();
  const dest = String(target || link || '').trim();
  if (!dest) {
    return res.status(400).json({ ok: false, error: { code: 'missing_target', message: 'target yoki link maydoni majburiy.' } });
  }

  let prod = null;
  if (product_id) prod = store.products.find((p) => p.id === Number(product_id));
  else if (api_code) prod = store.products.find((p) => p.api_code === String(api_code));

  const qty = Math.max(1, Math.floor(Number(quantity || 1)));
  let amountUzs = 0;
  let title = '';

  if (resolvedType === 'post_stars') {
    amountUzs = qty * Number(store.settings.post_star_price_uzs || 0);
    title = `${qty} ta Post Stars`;
  } else if (prod) {
    amountUzs = prod.price_uzs * qty;
    title = prod.title;
  } else if (resolvedType === 'stars') {
    amountUzs = qty * Number(store.settings.stars_uzs_rate || 0);
    title = `${qty} Telegram Stars`;
  } else {
    return res.status(404).json({ ok: false, error: { code: 'product_not_found', message: 'Mos product_id yoki api_code topilmadi.' } });
  }

  const orderUid = 'API-' + Math.floor(100000 + Math.random() * 900000);
  const order = {
    order_uid: orderUid,
    user_id: 12345678,
    username: 'api_client',
    order_type: resolvedType,
    product_id: prod?.id || null,
    api_code: prod?.api_code || api_code || resolvedType,
    item_title: title,
    target: dest,
    amount_uzs: amountUzs,
    quantity: qty,
    payment_method: 'api_v1',
    status: 'completed',
    has_receipt: false,
    created_at: Date.now(),
  };
  store.orders.set(orderUid, order);
  const dispatchResult = await tryDispatchOrderToExternalApi(order);
  persistStore();

  res.json({
    ok: true,
    order: serializeOrder(order),
    external_dispatch: dispatchResult || { dispatched: false, mode: 'local_fulfillment' },
  });
});

app.post('/api/v1/rentals', verifyInboundApiKey, async (req, res) => {
  const { nft_id, nft_address, duration_days, account_link } = req.body || {};
  const nft =
    store.nfts.find((n) => n.id === Number(nft_id)) ||
    (nft_address ? store.nfts.find((n) => n.nft_address === String(nft_address)) : null);
  if (!nft) {
    return res.status(404).json({ ok: false, error: { code: 'nft_not_found', message: 'NFT topilmadi.' } });
  }
  const days = Math.min(365, Math.max(1, Math.floor(Number(duration_days || 7))));
  const totalNano = (nft.daily_price_nano || 500000000) * days;
  const amountTon = (totalNano / 1e9).toFixed(4).replace(/\.?0+$/, '');
  const id = store.rentals.size + 1;
  const rentalUid = 'RENT-' + Math.floor(10000 + Math.random() * 90000);
  const rental = {
    id,
    rental_uid: rentalUid,
    user_id: 12345678,
    nft_id: nft.id,
    nft_title: nft.title,
    model: nft.model,
    model_label: nft.model_label,
    backdrop: nft.backdrop,
    backdrop_label: nft.backdrop_label,
    pattern: nft.pattern,
    pattern_label: nft.pattern_label,
    duration_days: days,
    amount_ton: amountTon,
    amount_nano: totalNano,
    account_link: account_link ? String(account_link) : '',
    has_account_link: Boolean(account_link),
    status: account_link ? 'install_pending' : 'awaiting_account_link',
    created_at: Date.now(),
  };
  store.rentals.set(id, rental);
  const dispatchResult = account_link ? await tryDispatchRentalToExternalApi(rental) : null;
  persistStore();
  res.json({
    ok: true,
    rental: serializeRental(rental),
    external_dispatch: dispatchResult || { dispatched: false, mode: 'local_rental' },
  });
});

app.get('/api/v1/orders/:uid', verifyInboundApiKey, (req, res) => {
  const uid = req.params.uid;
  const order = store.orders.get(uid);
  if (order) return res.json({ ok: true, kind: 'order', data: serializeOrder(order) });
  const rental = Array.from(store.rentals.values()).find((r) => r.rental_uid === uid);
  if (rental) return res.json({ ok: true, kind: 'rental', data: serializeRental(rental) });
  res.status(404).json({ ok: false, error: { code: 'not_found', message: 'Buyurtma yoki ijara topilmadi.' } });
});

// Fallback to index.html for SPA client-side routing
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'webapp', 'static', 'index.html'));
});

app.listen(PORT, '0.0.0.0', async () => {
  console.log(`[FStars Server] Running on http://0.0.0.0:${PORT}`);
  await tgBot.start();
  await syncPricesFromBotAndMarket();
  // Keep live market & connected bot prices synced every 10 minutes
  setInterval(() => {
    syncPricesFromBotAndMarket().catch(() => {});
  }, 10 * 60 * 1000).unref();
});
