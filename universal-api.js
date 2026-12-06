import crypto from 'crypto';

export const PROVIDER_PRESETS = {
  custom: {
    label: 'Universal Custom REST API',
    http_method: 'POST',
    auth_type: 'bearer',
    auth_header: 'Authorization',
    order_path: '/v1/orders',
    catalog_path: '/v1/catalog',
    status_path: '/v1/orders/{{external_id}}',
    response_id_path: 'id',
    response_items_path: 'items',
  },
  fragment: {
    label: 'Fragment / Split API',
    http_method: 'POST',
    auth_type: 'bearer',
    auth_header: 'Authorization',
    order_path: '/api/v1/stars/buy',
    catalog_path: '/api/v1/gifts',
    status_path: '/api/v1/orders/{{external_id}}',
    response_id_path: 'result.id',
    response_items_path: 'result.items',
  },
  gifter: {
    label: 'Gifter / Telegram Gift API',
    http_method: 'POST',
    auth_type: 'header',
    auth_header: 'X-API-Key',
    order_path: '/v1/gifts/send',
    catalog_path: '/v1/gifts/list',
    status_path: '/v1/orders/{{external_id}}',
    response_id_path: 'order_id',
    response_items_path: 'gifts',
  },
  ton_rent: {
    label: 'TON / Fragment NFT Rent API',
    http_method: 'POST',
    auth_type: 'bearer',
    auth_header: 'Authorization',
    order_path: '/v1/rentals/install',
    catalog_path: '/v1/rentals/inventory',
    status_path: '/v1/rentals/{{external_id}}',
    response_id_path: 'rental_id',
    response_items_path: 'nfts',
  },
  smm_panel: {
    label: 'SMM Panel Standard v2',
    http_method: 'POST',
    auth_type: 'body',
    auth_header: 'key',
    order_path: '/api/v2',
    catalog_path: '/api/v2?action=services',
    status_path: '/api/v2?action=status&order={{external_id}}',
    response_id_path: 'order',
    response_items_path: '',
  },
};

export function createDefaultProviders() {
  return {
    stars: {
      id: 'stars',
      title: 'Stars API',
      description: 'Telegram hisoblar va postlar uchun Stars yetkazib beruvchi har qanday API.',
      enabled: false,
      preset: 'fragment',
      base_url: process.env.STARS_API_URL || process.env.GIFTER_API_URL || '',
      order_path: '/v1/stars/send',
      catalog_path: '/v1/stars/packages',
      status_path: '/v1/orders/{{external_id}}',
      http_method: 'POST',
      auth_type: 'bearer',
      auth_header: 'Authorization',
      api_key: process.env.STARS_API_KEY || process.env.GIFTER_API_KEY || '',
      extra_headers: '{}',
      payload_template: JSON.stringify(
        {
          recipient: '{{target}}',
          quantity: '{{quantity}}',
          product_code: '{{api_code}}',
          order_uid: '{{order_uid}}',
          type: '{{order_type}}',
        },
        null,
        2
      ),
      response_id_path: 'id',
      response_items_path: 'items',
      last_test: null,
    },
    gifts: {
      id: 'gifts',
      title: 'Gifts API',
      description: 'Telegram Gift va kolleksiya sovg‘alarini yuboruvchi universal API.',
      enabled: false,
      preset: 'gifter',
      base_url: process.env.GIFTER_API_URL || '',
      order_path: '/v1/gifts/send',
      catalog_path: '/v1/gifts',
      status_path: '/v1/orders/{{external_id}}',
      http_method: 'POST',
      auth_type: 'header',
      auth_header: 'X-API-Key',
      api_key: process.env.GIFTER_API_KEY || '',
      extra_headers: '{}',
      payload_template: JSON.stringify(
        {
          username: '{{target}}',
          gift_code: '{{api_code}}',
          quantity: '{{quantity}}',
          order_uid: '{{order_uid}}',
        },
        null,
        2
      ),
      response_id_path: 'order_id',
      response_items_path: 'gifts',
      last_test: null,
    },
    nft_rent: {
      id: 'nft_rent',
      title: 'NFT Rent API',
      description: 'Fragment, TonAPI, Getgems yoki maxsus NFT ijara va o‘rnatish API.',
      enabled: false,
      preset: 'ton_rent',
      base_url: process.env.TON_API_URL || '',
      order_path: '/v1/rentals/install',
      catalog_path: '/v1/rentals/nfts',
      status_path: '/v1/rentals/{{external_id}}',
      http_method: 'POST',
      auth_type: 'bearer',
      auth_header: 'Authorization',
      api_key: process.env.TON_API_KEY || '',
      extra_headers: '{}',
      payload_template: JSON.stringify(
        {
          nft_address: '{{nft_address}}',
          duration_days: '{{duration_days}}',
          account_link: '{{account_link}}',
          tx_hash: '{{payment_tx}}',
          rental_uid: '{{rental_uid}}',
        },
        null,
        2
      ),
      response_id_path: 'rental_id',
      response_items_path: 'nfts',
      last_test: null,
    },
    smm: {
      id: 'smm',
      title: 'SMM & Premium API',
      description: 'SMM panel (v2) yoki Telegram Premium provayder API.',
      enabled: false,
      preset: 'smm_panel',
      base_url: process.env.SMM_API_URL || '',
      order_path: '/api/v2',
      catalog_path: '/api/v2?action=services',
      status_path: '/api/v2?action=status&order={{external_id}}',
      http_method: 'POST',
      auth_type: 'body',
      auth_header: 'key',
      api_key: process.env.SMM_API_KEY || '',
      extra_headers: '{}',
      payload_template: JSON.stringify(
        {
          key: '{{api_key}}',
          action: 'add',
          service: '{{api_code}}',
          link: '{{target}}',
          quantity: '{{quantity}}',
        },
        null,
        2
      ),
      response_id_path: 'order',
      response_items_path: 'services',
      last_test: null,
    },
  };
}

export function maskSecret(secret) {
  const s = String(secret || '').trim();
  if (!s) return '';
  if (s.length <= 6) return '••••••';
  return `${s.slice(0, 3)}••••${s.slice(-3)}`;
}

export function sanitizeProviderForClient(p) {
  return {
    id: p.id,
    title: p.title,
    description: p.description,
    enabled: Boolean(p.enabled),
    preset: p.preset || 'custom',
    base_url: p.base_url || '',
    order_path: p.order_path || '',
    catalog_path: p.catalog_path || '',
    status_path: p.status_path || '',
    http_method: p.http_method || 'POST',
    auth_type: p.auth_type || 'bearer',
    auth_header: p.auth_header || 'Authorization',
    has_api_key: Boolean(p.api_key),
    api_key_masked: maskSecret(p.api_key),
    extra_headers: p.extra_headers || '{}',
    payload_template: p.payload_template || '{}',
    response_id_path: p.response_id_path || 'id',
    response_items_path: p.response_items_path ?? 'items',
    last_test: p.last_test || null,
  };
}

/**
 * Validate outbound URL to prevent non-HTTP schemes or obvious internal metadata/loopback abuse.
 */
export function validateExternalUrl(rawUrl) {
  const urlStr = String(rawUrl || '').trim();
  if (!urlStr) throw new Error('API URL manzili kiritilmagan.');
  let parsed;
  try {
    parsed = new URL(urlStr);
  } catch {
    throw new Error('Noto‘g‘ri API URL formati (https://... bo‘lishi kerak).');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Faqat HTTP yoki HTTPS URL qo‘llab-quvvatlanadi.');
  }
  const host = parsed.hostname.toLowerCase();
  const blockedHosts = new Set(['169.254.169.254', 'metadata.google.internal']);
  if (blockedHosts.has(host)) {
    throw new Error('Ushbu ichki manzilga ulanish taqiqlangan.');
  }
  return parsed.toString();
}

export function resolveEndpointUrl(baseUrl, pathOrUrl, vars = {}) {
  const interpolatedPath = interpolateString(String(pathOrUrl || ''), vars).trim();
  if (/^https?:\/\//i.test(interpolatedPath)) {
    return validateExternalUrl(interpolatedPath);
  }
  const cleanBase = String(baseUrl || '').trim().replace(/\/+$/, '');
  if (!cleanBase) throw new Error('Base URL sozlanmagan.');
  validateExternalUrl(cleanBase);
  if (!interpolatedPath) return cleanBase;
  const rel = interpolatedPath.startsWith('/') ? interpolatedPath : `/${interpolatedPath}`;
  return validateExternalUrl(`${cleanBase}${rel}`);
}

export function interpolateString(str, vars = {}) {
  return String(str).replace(/\{\{([a-zA-Z0-9_]+)\}\}/g, (_, key) => {
    const val = vars[key];
    return val === undefined || val === null ? '' : String(val);
  });
}

function interpolateValue(val, vars) {
  if (typeof val === 'string') {
    const exactMatch = val.match(/^\{\{([a-zA-Z0-9_]+)\}\}$/);
    if (exactMatch) {
      const raw = vars[exactMatch[1]];
      if (typeof raw === 'number' || typeof raw === 'boolean') return raw;
      return raw === undefined || raw === null ? '' : String(raw);
    }
    return interpolateString(val, vars);
  }
  if (Array.isArray(val)) return val.map((item) => interpolateValue(item, vars));
  if (val && typeof val === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(val)) {
      out[k] = interpolateValue(v, vars);
    }
    return out;
  }
  return val;
}

export function buildPayloadFromTemplate(templateStr, vars = {}) {
  try {
    const parsed = JSON.parse(templateStr || '{}');
    return interpolateValue(parsed, vars);
  } catch {
    return { ...vars };
  }
}

export function readDotPath(obj, dotPath) {
  if (obj === undefined || obj === null) return undefined;
  const clean = String(dotPath || '').trim();
  if (!clean) return obj;
  return clean.split('.').reduce((acc, part) => (acc && typeof acc === 'object' ? acc[part] : undefined), obj);
}

function buildRequestOptions(provider, url, payloadObj = null) {
  const headers = {
    Accept: 'application/json',
  };
  try {
    const extra = JSON.parse(provider.extra_headers || '{}');
    if (extra && typeof extra === 'object') {
      for (const [k, v] of Object.entries(extra)) {
        if (k && v !== undefined && v !== null) headers[k] = String(v);
      }
    }
  } catch {
    // ignore malformed extra headers
  }

  let finalUrl = url;
  const key = String(provider.api_key || '').trim();
  const authType = provider.auth_type || 'bearer';
  const authHeader = provider.auth_header || 'Authorization';

  if (key) {
    if (authType === 'bearer') {
      headers[authHeader] = key.toLowerCase().startsWith('bearer ') ? key : `Bearer ${key}`;
    } else if (authType === 'header') {
      headers[authHeader] = key;
    } else if (authType === 'query') {
      const u = new URL(finalUrl);
      u.searchParams.set(authHeader || 'api_key', key);
      finalUrl = u.toString();
    } else if (authType === 'body' && payloadObj && typeof payloadObj === 'object') {
      const fieldName = authHeader || 'key';
      if (!payloadObj[fieldName]) payloadObj[fieldName] = key;
    }
  }

  const method = String(provider.http_method || 'POST').toUpperCase();
  const fetchOpts = {
    method,
    headers,
    signal: AbortSignal.timeout(12000),
  };

  if (method !== 'GET' && method !== 'HEAD' && payloadObj !== null) {
    headers['Content-Type'] = 'application/json';
    fetchOpts.body = JSON.stringify(payloadObj);
  }

  return { url: finalUrl, fetchOpts };
}

export async function testProviderConnection(provider) {
  const startedAt = Date.now();
  const targetPath = provider.catalog_path || provider.order_path || '';
  const url = resolveEndpointUrl(provider.base_url, targetPath, {
    api_key: provider.api_key || '',
    external_id: 'test',
  });

  const testProvider = {
    ...provider,
    http_method: provider.catalog_path ? 'GET' : provider.http_method || 'POST',
  };
  const payload = testProvider.http_method === 'GET' ? null : buildPayloadFromTemplate(provider.payload_template, {
    target: '@test_check',
    quantity: 1,
    api_code: 'test',
    order_uid: 'TEST-000',
    api_key: provider.api_key || '',
    dry_run: true,
  });

  const { url: reqUrl, fetchOpts } = buildRequestOptions(testProvider, url, payload);
  const resp = await fetch(reqUrl, fetchOpts);
  const latencyMs = Date.now() - startedAt;
  const rawText = await resp.text();
  let parsedJson = null;
  try {
    parsedJson = JSON.parse(rawText);
  } catch {
    // non-json response
  }

  return {
    ok: resp.ok,
    status_code: resp.status,
    latency_ms: latencyMs,
    url: reqUrl.replace(provider.api_key || '__none__', '***'),
    preview: parsedJson ?? rawText.slice(0, 400),
  };
}

export async function dispatchProviderOrder(provider, contextVars = {}) {
  if (!provider || !provider.enabled || !provider.base_url) {
    return { dispatched: false, reason: 'provider_disabled' };
  }
  const vars = {
    ...contextVars,
    api_key: provider.api_key || '',
  };
  const url = resolveEndpointUrl(provider.base_url, provider.order_path, vars);
  const payload = buildPayloadFromTemplate(provider.payload_template, vars);
  const { url: reqUrl, fetchOpts } = buildRequestOptions(provider, url, payload);

  const resp = await fetch(reqUrl, fetchOpts);
  const rawText = await resp.text();
  let data = null;
  try {
    data = JSON.parse(rawText);
  } catch {
    data = { raw: rawText.slice(0, 300) };
  }

  if (!resp.ok) {
    return {
      dispatched: true,
      ok: false,
      status_code: resp.status,
      error: data?.error?.message || data?.message || data?.error || `HTTP ${resp.status}`,
      data,
    };
  }

  const extId = readDotPath(data, provider.response_id_path || 'id') || data?.order || data?.id || null;
  return {
    dispatched: true,
    ok: true,
    status_code: resp.status,
    external_id: extId ? String(extId) : null,
    data,
  };
}

export async function syncProviderCatalog(provider) {
  if (!provider?.base_url) throw new Error('Base URL kiritilmagan.');
  const path = provider.catalog_path || '';
  if (!path) throw new Error('Katalog / Ro‘yxat endpoint manzili kiritilmagan.');

  const url = resolveEndpointUrl(provider.base_url, path, {
    api_key: provider.api_key || '',
  });
  const syncProvider = { ...provider, http_method: 'GET' };
  const { url: reqUrl, fetchOpts } = buildRequestOptions(syncProvider, url, null);

  const resp = await fetch(reqUrl, fetchOpts);
  const raw = await resp.json().catch(() => null);
  if (!resp.ok || !raw) {
    throw new Error(`API xatoligi (${resp.status}): katalog JSON o‘qib bo‘lmadi.`);
  }

  let items = readDotPath(raw, provider.response_items_path ?? 'items');
  if (!Array.isArray(items)) {
    items = Array.isArray(raw) ? raw : Array.isArray(raw.data) ? raw.data : Array.isArray(raw.items) ? raw.items : [];
  }
  return items;
}

export function generateApiKey() {
  return `fs_live_${crypto.randomBytes(18).toString('hex')}`;
}
