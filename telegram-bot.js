import crypto from 'crypto';

const TG_API_BASE = 'https://api.telegram.org';

/**
 * Verify Telegram WebApp initData using HMAC-SHA256 per official Telegram spec.
 */
export function verifyTelegramInitData(initData, botToken, maxAgeSeconds = 86400) {
  if (!initData || typeof initData !== 'string') {
    throw new Error('Missing initData');
  }
  if (!botToken) {
    throw new Error('BOT_TOKEN is not configured');
  }

  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash) {
    throw new Error('Missing hash in initData');
  }

  const authDate = Number(params.get('auth_date') || 0);
  if (authDate > 0 && Math.floor(Date.now() / 1000) - authDate > maxAgeSeconds) {
    throw new Error('initData expired');
  }

  const pairs = [];
  for (const [key, value] of params.entries()) {
    if (key !== 'hash') {
      pairs.push(`${key}=${value}`);
    }
  }
  pairs.sort();
  const dataCheckString = pairs.join('\n');

  const secretKey = crypto
    .createHmac('sha256', 'WebAppData')
    .update(botToken)
    .digest();

  const expectedHash = crypto
    .createHmac('sha256', secretKey)
    .update(dataCheckString)
    .digest('hex');

  const hashBuf = Buffer.from(hash, 'hex');
  const expectedBuf = Buffer.from(expectedHash, 'hex');
  if (hashBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(hashBuf, expectedBuf)) {
    throw new Error('Invalid Telegram initData signature');
  }

  let userObj = {};
  try {
    userObj = JSON.parse(params.get('user') || '{}');
  } catch {
    throw new Error('Invalid user JSON in initData');
  }

  if (!userObj.id) {
    throw new Error('Missing user.id in initData');
  }

  const fullName = [userObj.first_name, userObj.last_name].filter(Boolean).join(' ').trim() || userObj.username || `User ${userObj.id}`;
  return {
    user_id: Number(userObj.id),
    username: userObj.username || '',
    full_name: fullName,
    photo_url: userObj.photo_url || '',
    is_premium: Boolean(userObj.is_premium),
    start_param: params.get('start_param') || '',
  };
}

function escapeTgHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

export function createTelegramBot({
  botToken,
  webAppUrl,
  adminIds = [],
  store,
  getOrCreateUser,
  onOrderApproved,
  onOrderRejected,
  onRentalAction,
  onSyncPrices,
  onStoreMutate,
}) {
  let active = Boolean(botToken);
  let botUsername = '';
  let pollingStopped = false;
  let offset = 0;

  const resolvedWebAppUrl = (webAppUrl || '').replace(/\/+$/, '');
  const adminSet = new Set(adminIds.map((id) => Number(id)).filter((n) => Number.isFinite(n) && n > 0));

  async function tgCall(method, payload = {}) {
    if (!active) return null;
    try {
      const resp = await fetch(`${TG_API_BASE}/bot${botToken}/${method}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await resp.json();
      if (!data.ok) {
        console.warn(`[TelegramBot] ${method} failed:`, data.description || data);
        return null;
      }
      return data.result;
    } catch (err) {
      console.warn(`[TelegramBot] ${method} error:`, err.message);
      return null;
    }
  }

  async function tgSendFile(method, fieldName, buffer, filename, contentType, fields = {}) {
    if (!active) return null;
    try {
      const form = new FormData();
      for (const [k, v] of Object.entries(fields)) {
        if (v !== undefined && v !== null) form.append(k, String(v));
      }
      const blob = new Blob([buffer], { type: contentType || 'application/octet-stream' });
      form.append(fieldName, blob, filename || 'receipt');

      const resp = await fetch(`${TG_API_BASE}/bot${botToken}/${method}`, {
        method: 'POST',
        body: form,
      });
      const data = await resp.json();
      if (!data.ok) {
        console.warn(`[TelegramBot] ${method} upload failed:`, data.description);
        return null;
      }
      return data.result;
    } catch (err) {
      console.warn(`[TelegramBot] ${method} upload error:`, err.message);
      return null;
    }
  }

  function buildWebAppUrl(view = '') {
    if (!resolvedWebAppUrl) return '';
    if (!view) return resolvedWebAppUrl;
    const sep = resolvedWebAppUrl.includes('?') ? '&' : '?';
    return `${resolvedWebAppUrl}${sep}view=${encodeURIComponent(view)}`;
  }

  function buildMainMenuKeyboard(isAdmin = false) {
    const shopUrl = buildWebAppUrl('shop');
    const rentUrl = buildWebAppUrl('rent');
    const ordersUrl = buildWebAppUrl('orders');
    const cabinetUrl = buildWebAppUrl('cabinet');
    const adminUrl = buildWebAppUrl('admin');

    const rows = [];
    if (shopUrl) {
      rows.push([{ text: '🛍 FStars WebApp — Do‘konni ochish', web_app: { url: shopUrl } }]);
      rows.push([
        { text: '💎 NFT Ijara', web_app: { url: rentUrl } },
        { text: '📦 Buyurtmalar', web_app: { url: ordersUrl } },
      ]);
      rows.push([
        { text: '👤 Kabinet & Balans', web_app: { url: cabinetUrl } },
        { text: '💰 Balansni ko‘rish', callback_data: 'check_balance' },
      ]);
      if (isAdmin) {
        rows.push([{ text: '🛡 Admin Panel (WebApp)', web_app: { url: adminUrl } }]);
      }
    } else {
      rows.push([{ text: '💰 Balansni ko‘rish', callback_data: 'check_balance' }]);
    }
    return { inline_keyboard: rows };
  }

  async function handleStartCommand(msg, arg = '') {
    const from = msg.from || {};
    const chatId = msg.chat?.id;
    if (!chatId || !from.id) return;

    const fullName = [from.first_name, from.last_name].filter(Boolean).join(' ').trim() || from.username || 'Foydalanuvchi';
    const isNew = !store.users.has(Number(from.id));
    const user = getOrCreateUser({
      user_id: Number(from.id),
      username: from.username || '',
      full_name: fullName,
    });

    // Referral handling: /start ref_12345
    if (isNew && arg.startsWith('ref_')) {
      const refId = Number(arg.slice(4));
      if (Number.isFinite(refId) && refId > 0 && refId !== user.user_id) {
        user.referred_by = refId;
        const referrer = store.users.get(refId);
        if (referrer) {
          referrer.referrals_count = (referrer.referrals_count || 0) + 1;
          const bonus = Number(store.settings.ref_bonus_amount || 0);
          if (store.settings.ref_enabled === '1' && store.settings.ref_bonus_type === 'register' && bonus > 0) {
            referrer.balance += bonus;
            await tgCall('sendMessage', {
              chat_id: refId,
              text: `🎉 Yangi referal qo‘shildi! Hisobingizga <b>${bonus.toLocaleString('ru-RU')} so‘m</b> bonus qo‘shildi.`,
              parse_mode: 'HTML',
            });
          }
        }
      }
      onStoreMutate?.();
    }

    const isAdmin = user.is_admin || adminSet.has(user.user_id);
    const welcomeText =
      `✨ <b>Assalomu alaykum, ${escapeTgHtml(user.full_name)}!</b>\n\n` +
      `🌟 <b>FStars</b> — Telegram Stars, Premium, SMM xizmatlari va Fragment NFT ijarasi uchun tezkor platforma.\n\n` +
      `💳 <b>Balansingiz:</b> <code>${Math.round(user.balance).toLocaleString('ru-RU')} so‘m</code>\n` +
      `⭐ <b>1 Post Star:</b> <code>${store.settings.post_star_price_uzs} so‘m</code>\n` +
      `💎 <b>TON kursi:</b> <code>${Number(store.settings.ton_uzs_rate).toLocaleString('ru-RU')} so‘m</code>\n\n` +
      `Quyidagi tugma orqali Web Ilovani oching:`;

    await tgCall('sendMessage', {
      chat_id: chatId,
      text: welcomeText,
      parse_mode: 'HTML',
      reply_markup: buildMainMenuKeyboard(isAdmin),
    });
  }

  async function handleMessage(msg) {
    if (!msg) return;

    // Successful Telegram Stars payment
    if (msg.successful_payment) {
      const sp = msg.successful_payment;
      const payload = sp.invoice_payload || '';
      const orderUid = payload.startsWith('order:') ? payload.slice(6) : payload;
      const order = store.orders.get(orderUid);
      if (order && order.status === 'pending') {
        await onOrderApproved?.(orderUid, 'telegram_stars');
        await tgCall('sendMessage', {
          chat_id: msg.chat.id,
          text: `✅ <b>To‘lov muvaffaqiyatli qabul qilindi!</b>\nBuyurtma: <code>${escapeTgHtml(orderUid)}</code>\nXizmat: ${escapeTgHtml(order.item_title)}`,
          parse_mode: 'HTML',
        });
      }
      return;
    }

    const text = (msg.text || '').trim();
    if (!text.startsWith('/')) {
      if (msg.chat?.type === 'private' && text.length > 0) {
        const url = buildWebAppUrl('shop');
        await tgCall('sendMessage', {
          chat_id: msg.chat.id,
          text: '🛍 Barcha xizmatlardan foydalanish uchun /start bosing yoki Web Ilovani oching:',
          reply_markup: url
            ? { inline_keyboard: [[{ text: '🛍 FStars WebApp', web_app: { url } }]] }
            : undefined,
        });
      }
      return;
    }

    const [cmdRaw, ...rest] = text.split(/\s+/);
    const cmd = cmdRaw.split('@')[0].toLowerCase();
    const arg = rest.join(' ');
    const chatId = msg.chat?.id;
    const fromId = Number(msg.from?.id || 0);
    const user = getOrCreateUser({
      user_id: fromId,
      username: msg.from?.username || '',
      full_name: [msg.from?.first_name, msg.from?.last_name].filter(Boolean).join(' ').trim() || 'Foydalanuvchi',
    });
    const isAdmin = user.is_admin || adminSet.has(fromId);

    if (cmd === '/start') {
      return handleStartCommand(msg, arg);
    }

    if (cmd === '/shop' || cmd === '/app') {
      const url = buildWebAppUrl('shop');
      return tgCall('sendMessage', {
        chat_id: chatId,
        text: '🛍 Do‘konni ochish uchun tugmani bosing:',
        reply_markup: url
          ? { inline_keyboard: [[{ text: '🛍 Do‘konni ochish', web_app: { url } }]] }
          : undefined,
      });
    }

    if (cmd === '/rent') {
      const url = buildWebAppUrl('rent');
      return tgCall('sendMessage', {
        chat_id: chatId,
        text: '💎 NFT Ijara va Fragment katalogini ochish:',
        reply_markup: url
          ? { inline_keyboard: [[{ text: '💎 NFT Ijara', web_app: { url } }]] }
          : undefined,
      });
    }

    if (cmd === '/orders') {
      const userOrders = Array.from(store.orders.values())
        .filter((o) => o.user_id === fromId)
        .slice(-5)
        .reverse();
      const summary = userOrders.length
        ? userOrders.map((o) => `• <code>${escapeTgHtml(o.order_uid)}</code> — ${escapeTgHtml(o.item_title)} (${escapeTgHtml(o.status)})`).join('\n')
        : 'Hozircha buyurtmalar yo‘q.';
      const url = buildWebAppUrl('orders');
      return tgCall('sendMessage', {
        chat_id: chatId,
        text: `📦 <b>Oxirgi buyurtmalaringiz:</b>\n\n${summary}`,
        parse_mode: 'HTML',
        reply_markup: url
          ? { inline_keyboard: [[{ text: '📦 Barcha buyurtmalar', web_app: { url } }]] }
          : undefined,
      });
    }

    if (cmd === '/balance') {
      const url = buildWebAppUrl('cabinet');
      return tgCall('sendMessage', {
        chat_id: chatId,
        text: `💳 <b>Balansingiz:</b> <code>${Math.round(user.balance).toLocaleString('ru-RU')} so‘m</code>\n📊 <b>Jami xarajat:</b> <code>${Math.round(user.total_spent).toLocaleString('ru-RU')} so‘m</code>`,
        parse_mode: 'HTML',
        reply_markup: url
          ? { inline_keyboard: [[{ text: '➕ Hisob to‘ldirish', web_app: { url } }]] }
          : undefined,
      });
    }

    if (cmd === '/api') {
      const url = buildWebAppUrl('api');
      return tgCall('sendMessage', {
        chat_id: chatId,
        text: '🔌 Universal API Markazini ochish (Stars, Gifts va NFT Rent API):',
        reply_markup: url
          ? { inline_keyboard: [[{ text: '🔌 Universal API', web_app: { url } }]] }
          : undefined,
      });
    }

    if (cmd === '/prices' || cmd === '/narxlar') {
      const starsRate = Number(store.settings.stars_uzs_rate || 0);
      const postRate = Number(store.settings.post_star_price_uzs || 0);
      const tonRate = Number(store.settings.ton_uzs_rate || 0);
      const activeProds = (store.products || []).filter((p) => p.is_active).slice(0, 12);
      const prodLines = activeProds.length
        ? activeProds.map((p) => `• ${escapeTgHtml(p.title)} — <b>${Math.round(p.price_uzs).toLocaleString('ru-RU')} so‘m</b>`).join('\n')
        : 'Mahsulotlar hali kiritilmagan.';
      const sourceLabel = store.priceMeta?.source_label || 'Bot & Jonli bozor';
      const url = buildWebAppUrl('shop');
      return tgCall('sendMessage', {
        chat_id: chatId,
        text:
          `💱 <b>Joriy real narxlar</b> (${escapeTgHtml(sourceLabel)})\n\n` +
          `⭐ 1 Telegram Star: <code>${Math.round(starsRate).toLocaleString('ru-RU')} so‘m</code>\n` +
          `✨ 1 Post Star: <code>${Math.round(postRate).toLocaleString('ru-RU')} so‘m</code>\n` +
          `💎 1 TON: <code>${Math.round(tonRate).toLocaleString('ru-RU')} so‘m</code>\n\n` +
          `<b>Asosiy tariflar:</b>\n${prodLines}`,
        parse_mode: 'HTML',
        reply_markup: url
          ? { inline_keyboard: [[{ text: '🛍 Web Ilovada buyurtma berish', web_app: { url } }]] }
          : undefined,
      });
    }

    if (cmd === '/setprice') {
      if (!isAdmin) {
        return tgCall('sendMessage', { chat_id: chatId, text: '⛔ Faqat adminlar narxlarni o‘zgartira oladi.' });
      }
      const [keyRaw, valRaw] = rest;
      const val = Number(valRaw);
      if (!keyRaw || !Number.isFinite(val) || val <= 0) {
        return tgCall('sendMessage', {
          chat_id: chatId,
          text:
            'ℹ️ Foydalanish:\n' +
            '<code>/setprice stars_rate 210</code>\n' +
            '<code>/setprice post_star 220</code>\n' +
            '<code>/setprice ton_rate 10500</code>\n' +
            '<code>/setprice prem_1m 65000</code>',
          parse_mode: 'HTML',
        });
      }
      const k = keyRaw.toLowerCase();
      let updatedLabel = '';
      if (k === 'stars_rate' || k === 'stars_uzs_rate' || k === 'star') {
        store.settings.stars_uzs_rate = String(Math.round(val));
        store.settings.auto_price_enabled = '0';
        updatedLabel = `1 Star = ${Math.round(val).toLocaleString('ru-RU')} so‘m`;
      } else if (k === 'post_star' || k === 'post_star_price_uzs') {
        store.settings.post_star_price_uzs = String(Math.round(val));
        updatedLabel = `1 Post Star = ${Math.round(val).toLocaleString('ru-RU')} so‘m`;
      } else if (k === 'ton_rate' || k === 'ton_uzs_rate' || k === 'ton') {
        store.settings.ton_uzs_rate = String(Math.round(val));
        store.settings.auto_price_enabled = '0';
        updatedLabel = `1 TON = ${Math.round(val).toLocaleString('ru-RU')} so‘m`;
      } else if (k === 'markup' || k === 'price_markup_percent') {
        store.settings.price_markup_percent = String(val);
        updatedLabel = `Ustama = ${val}%`;
      } else {
        const prod = store.products.find((p) => String(p.api_code).toLowerCase() === k || String(p.id) === k);
        if (!prod) {
          return tgCall('sendMessage', { chat_id: chatId, text: `❓ "${escapeTgHtml(keyRaw)}" kaliti yoki mahsulot topilmadi.`, parse_mode: 'HTML' });
        }
        prod.price_uzs = Math.round(val);
        prod.price_locked = true;
        updatedLabel = `${prod.title} = ${prod.price_uzs.toLocaleString('ru-RU')} so‘m`;
      }
      if (store.priceMeta) {
        store.priceMeta.source = 'telegram_bot';
        store.priceMeta.source_label = botUsername ? `@${botUsername} (Admin)` : 'Telegram Bot';
        store.priceMeta.synced_at = new Date().toISOString();
      }
      onStoreMutate?.({ recalculate: true });
      return tgCall('sendMessage', {
        chat_id: chatId,
        text: `✅ <b>Narx yangilandi va Web Ilovaga sinxronlandi!</b>\n${escapeTgHtml(updatedLabel)}`,
        parse_mode: 'HTML',
      });
    }

    if (cmd === '/syncprices') {
      if (!isAdmin) {
        return tgCall('sendMessage', { chat_id: chatId, text: '⛔ Ruxsat yo‘q.' });
      }
      const meta = await onSyncPrices?.({ force: true });
      return tgCall('sendMessage', {
        chat_id: chatId,
        text:
          `🔄 <b>Narxlar sinxronlandi!</b>\n` +
          `Manba: <b>${escapeTgHtml(meta?.source_label || 'Bozor & Bot')}</b>\n` +
          `⭐ 1 Star: <code>${Math.round(Number(store.settings.stars_uzs_rate || 0)).toLocaleString('ru-RU')} so‘m</code>\n` +
          `💎 1 TON: <code>${Math.round(Number(store.settings.ton_uzs_rate || 0)).toLocaleString('ru-RU')} so‘m</code>`,
        parse_mode: 'HTML',
      });
    }

    if (cmd === '/admin') {
      if (!isAdmin) {
        return tgCall('sendMessage', {
          chat_id: chatId,
          text: '⛔ Sizda admin panelga kirish huquqi yo‘q.',
        });
      }
      const url = buildWebAppUrl('admin');
      return tgCall('sendMessage', {
        chat_id: chatId,
        text: '🛡 Admin boshqaruv panelini oching:',
        reply_markup: url
          ? { inline_keyboard: [[{ text: '🛡 Admin Panel', web_app: { url } }]] }
          : undefined,
      });
    }

    if (cmd === '/help') {
      const supportText = store.settings.support_username ? `\nQo‘llab-quvvatlash: ${escapeTgHtml(store.settings.support_username)}` : '';
      return tgCall('sendMessage', {
        chat_id: chatId,
        text:
          `ℹ️ <b>Buyruqlar ro‘yxati:</b>\n` +
          `/start — Asosiy menyu va WebApp\n` +
          `/shop — Do‘konni ochish\n` +
          `/prices — Joriy narxlar\n` +
          `/rent — NFT Ijara bo‘limi\n` +
          `/orders — Buyurtmalar holati\n` +
          `/balance — Balans va hisob to‘ldirish\n` +
          `/api — Universal API Markazi` +
          supportText,
        parse_mode: 'HTML',
      });
    }

    if (msg.chat?.type === 'private') {
      const url = buildWebAppUrl('shop');
      return tgCall('sendMessage', {
        chat_id: chatId,
        text: '❓ Noma’lum buyruq. /help yoki quyidagi Web Ilova tugmasidan foydalaning:',
        reply_markup: url
          ? { inline_keyboard: [[{ text: '🛍 FStars WebApp', web_app: { url } }]] }
          : undefined,
      });
    }
  }

  async function handleCallbackQuery(cb) {
    const data = cb.data || '';
    const fromId = Number(cb.from?.id || 0);
    const user = store.users.get(fromId);

    if (data === 'check_balance') {
      const bal = user ? Math.round(user.balance).toLocaleString('ru-RU') : '0';
      await tgCall('answerCallbackQuery', {
        callback_query_id: cb.id,
        text: `Balansingiz: ${bal} so‘m`,
        show_alert: true,
      });
      return;
    }

    if (data.startsWith('admin_order:')) {
      if (!adminSet.has(fromId) && !user?.is_admin) {
        await tgCall('answerCallbackQuery', { callback_query_id: cb.id, text: 'Ruxsat yo‘q.', show_alert: true });
        return;
      }
      const [, action, orderUid] = data.split(':');
      if (action === 'approve') {
        const updated = await onOrderApproved?.(orderUid, 'p2p_admin');
        await tgCall('answerCallbackQuery', { callback_query_id: cb.id, text: updated ? 'Tasdiqlandi!' : 'Topilmadi' });
        if (updated && cb.message) {
          await tgCall('editMessageReplyMarkup', { chat_id: cb.message.chat.id, message_id: cb.message.message_id, reply_markup: { inline_keyboard: [] } });
          await tgCall('sendMessage', { chat_id: cb.message.chat.id, text: `✅ Buyurtma <code>${escapeTgHtml(orderUid)}</code> tasdiqlandi.`, parse_mode: 'HTML' });
        }
      } else if (action === 'reject') {
        const updated = await onOrderRejected?.(orderUid);
        await tgCall('answerCallbackQuery', { callback_query_id: cb.id, text: updated ? 'Rad etildi.' : 'Topilmadi' });
        if (updated && cb.message) {
          await tgCall('editMessageReplyMarkup', { chat_id: cb.message.chat.id, message_id: cb.message.message_id, reply_markup: { inline_keyboard: [] } });
          await tgCall('sendMessage', { chat_id: cb.message.chat.id, text: `❌ Buyurtma <code>${escapeTgHtml(orderUid)}</code> rad etildi.`, parse_mode: 'HTML' });
        }
      }
      return;
    }

    if (data.startsWith('admin_rental:')) {
      if (!adminSet.has(fromId) && !user?.is_admin) {
        await tgCall('answerCallbackQuery', { callback_query_id: cb.id, text: 'Ruxsat yo‘q.', show_alert: true });
        return;
      }
      const [, action, rentalId] = data.split(':');
      const updated = await onRentalAction?.(Number(rentalId), action);
      await tgCall('answerCallbackQuery', { callback_query_id: cb.id, text: updated ? 'Bajarildi!' : 'Topilmadi' });
      if (updated && cb.message) {
        await tgCall('editMessageReplyMarkup', { chat_id: cb.message.chat.id, message_id: cb.message.message_id, reply_markup: { inline_keyboard: [] } });
        await tgCall('sendMessage', {
          chat_id: cb.message.chat.id,
          text: `💎 Ijara <code>${escapeTgHtml(updated.rental_uid)}</code> holati: <b>${escapeTgHtml(updated.status)}</b>`,
          parse_mode: 'HTML',
        });
      }
      return;
    }

    await tgCall('answerCallbackQuery', { callback_query_id: cb.id });
  }

  async function processUpdate(update) {
    if (!update) return;
    if (update.pre_checkout_query) {
      await tgCall('answerPreCheckoutQuery', {
        pre_checkout_query_id: update.pre_checkout_query.id,
        ok: true,
      });
      return;
    }
    if (update.callback_query) {
      await handleCallbackQuery(update.callback_query);
      return;
    }
    if (update.message) {
      await handleMessage(update.message);
    }
  }

  async function pollLoop() {
    let backoffMs = 1500;
    while (active && !pollingStopped) {
      try {
        const resp = await fetch(`${TG_API_BASE}/bot${botToken}/getUpdates`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            offset,
            timeout: 25,
            allowed_updates: ['message', 'callback_query', 'pre_checkout_query'],
          }),
        });
        const data = await resp.json();
        if (data.ok && Array.isArray(data.result)) {
          backoffMs = 1500;
          for (const upd of data.result) {
            offset = Math.max(offset, upd.update_id + 1);
            await processUpdate(upd);
          }
        } else {
          if (data.error_code === 401 || data.error_code === 404) {
            console.warn('[TelegramBot] Invalid BOT_TOKEN — stopping polling.');
            active = false;
            return;
          }
          await new Promise((r) => setTimeout(r, backoffMs));
          backoffMs = Math.min(15000, backoffMs * 1.5);
        }
      } catch {
        await new Promise((r) => setTimeout(r, backoffMs));
        backoffMs = Math.min(15000, backoffMs * 1.5);
      }
    }
  }

  async function start() {
    if (!active) {
      console.log('[TelegramBot] BOT_TOKEN not set — running in WebApp standalone mode.');
      return;
    }
    const me = await tgCall('getMe');
    if (!me) {
      console.warn('[TelegramBot] Could not reach Telegram API; bot polling skipped.');
      active = false;
      return;
    }
    botUsername = me.username || '';
    console.log(`[TelegramBot] Connected as @${botUsername}`);

    await tgCall('setMyCommands', {
      commands: [
        { command: 'start', description: 'Asosiy menyu va WebApp' },
        { command: 'shop', description: 'Do‘konni ochish' },
        { command: 'prices', description: 'Joriy real narxlar' },
        { command: 'rent', description: 'NFT Ijara va Fragment' },
        { command: 'orders', description: 'Buyurtmalarim' },
        { command: 'balance', description: 'Balans va to‘ldirish' },
        { command: 'api', description: 'Universal API Markazi' },
        { command: 'help', description: 'Yordam' },
      ],
    });

    if (resolvedWebAppUrl) {
      await tgCall('setChatMenuButton', {
        menu_button: {
          type: 'web_app',
          text: 'Do‘kon',
          web_app: { url: resolvedWebAppUrl },
        },
      });
    }

    // Clear any stale webhook before starting getUpdates long-polling (prevents 409 Conflict)
    await tgCall('deleteWebhook', { drop_pending_updates: false });
    pollLoop();
  }

  async function createStarsInvoiceLink(order, starsAmount) {
    if (!active) return null;
    const result = await tgCall('createInvoiceLink', {
      title: order.item_title || 'FStars Buyurtma',
      description: `Buyurtma ${order.order_uid} · ${order.target}`,
      payload: `order:${order.order_uid}`,
      provider_token: '',
      currency: 'XTR',
      prices: [{ label: order.item_title || 'Stars', amount: Math.max(1, Math.round(starsAmount)) }],
    });
    return typeof result === 'string' ? result : null;
  }

  async function notifyUser(userId, text) {
    if (!active || !userId) return;
    await tgCall('sendMessage', {
      chat_id: userId,
      text,
      parse_mode: 'HTML',
    });
  }

  async function notifyAdminsReceipt(order, fileBuffer, filename, contentType) {
    if (!active || adminSet.size === 0) return;
    const caption =
      `🧾 <b>Yangi to‘lov cheki!</b>\n` +
      `🆔 Buyurtma: <code>${escapeTgHtml(order.order_uid)}</code>\n` +
      `👤 Foydalanuvchi: <code>${order.user_id}</code> ${order.username ? `(@${escapeTgHtml(order.username)})` : ''}\n` +
      `📦 Xizmat: ${escapeTgHtml(order.item_title)}\n` +
      `💰 Summa: <b>${Math.round(order.amount_uzs).toLocaleString('ru-RU')} so‘m</b>`;

    const markup = JSON.stringify({
      inline_keyboard: [
        [
          { text: '✅ Tasdiqlash', callback_data: `admin_order:approve:${order.order_uid}` },
          { text: '❌ Rad etish', callback_data: `admin_order:reject:${order.order_uid}` },
        ],
      ],
    });

    for (const adminId of adminSet) {
      if (fileBuffer && fileBuffer.length > 0) {
        const isPdf = (contentType || '').includes('pdf') || (filename || '').toLowerCase().endsWith('.pdf');
        await tgSendFile(
          isPdf ? 'sendDocument' : 'sendPhoto',
          isPdf ? 'document' : 'photo',
          fileBuffer,
          filename,
          contentType,
          {
            chat_id: adminId,
            caption,
            parse_mode: 'HTML',
            reply_markup: markup,
          }
        );
      } else {
        await tgCall('sendMessage', {
          chat_id: adminId,
          text: caption,
          parse_mode: 'HTML',
          reply_markup: JSON.parse(markup),
        });
      }
    }
  }

  async function notifyAdminsRental(rental, stageLabel = 'Yangi ijara yangilanishi') {
    if (!active || adminSet.size === 0 || !rental) return;
    const text =
      `💎 <b>${escapeTgHtml(stageLabel)}</b>\n` +
      `🆔 Kod: <code>${escapeTgHtml(rental.rental_uid)}</code>\n` +
      `🖼 NFT: ${escapeTgHtml(rental.nft_title)} (${rental.duration_days} kun)\n` +
      `👤 User ID: <code>${rental.user_id}</code>\n` +
      `💰 Summa: <b>${escapeTgHtml(rental.amount_ton)} TON</b>` +
      (rental.payment_tx ? `\n🔗 TX: <code>${escapeTgHtml(rental.payment_tx)}</code>` : '') +
      (rental.account_link ? `\n⚡ Link: <code>${escapeTgHtml(rental.account_link)}</code>` : '');

    const buttons = [];
    if (rental.status === 'awaiting_review') {
      buttons.push([{ text: '✅ To‘lovni tasdiqlash', callback_data: `admin_rental:approve:${rental.id}` }]);
    } else if (rental.status === 'install_pending') {
      buttons.push([{ text: '🚀 Ijarani faollashtirish', callback_data: `admin_rental:activate:${rental.id}` }]);
    }

    for (const adminId of adminSet) {
      await tgCall('sendMessage', {
        chat_id: adminId,
        text,
        parse_mode: 'HTML',
        reply_markup: buttons.length ? { inline_keyboard: buttons } : undefined,
      });
    }
  }

  return {
    start,
    stop: () => {
      pollingStopped = true;
    },
    isActive: () => active,
    getBotUsername: () => botUsername,
    processUpdate,
    createStarsInvoiceLink,
    notifyUser,
    notifyAdminsReceipt,
    notifyAdminsRental,
  };
}
