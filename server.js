// Локальный стенд «Корзина маркетплейса» — модель API корзины AliExpress
// (правила из ЛР1–ЛР2: лимит 999 шт., купоны по таблице решений, состояния заказа).
// Зависимостей нет: чистый Node.js. Порт 3000 (переопределяется PORT).
const http = require('http');
const crypto = require('crypto');
const { scryptSync, timingSafeEqual } = crypto;

const PORT = Number(process.env.PORT || 3000);
const TOKEN_TTL_MS = Number(process.env.TOKEN_TTL_MS || 3600_000);

// ---------- данные ----------
const products = [
  { id: 1, title: 'Беспроводные наушники SoundPods', price: 2990, stock: 15, seller: 'platform', variants: [{ skuId: 'p1-black', name: 'Чёрный' }, { skuId: 'p1-white', name: 'Белый' }] },
  { id: 2, title: 'Механическая клавиатура KeyPro 87', price: 3490, stock: 8, seller: 'platform', variants: [{ skuId: 'p2-red', name: 'Красные переключатели' }, { skuId: 'p2-blue', name: 'Синие переключатели' }] },
  { id: 3, title: 'Игровая мышь AeroClick', price: 1490, stock: 0, seller: 'platform', variants: [{ skuId: 'p3-std', name: 'Стандартная' }] },
  { id: 4, title: 'Коврик для мыши DeskMat XL', price: 790, stock: 1000, seller: 'seller1', variants: [{ skuId: 'p4-std', name: '90×40 см' }] },
];

const coupons = {
  SALE10: { code: 'SALE10', type: 'platform', rate: 0.10, min: 1000, validUntil: '2099-01-01T00:00:00Z' },
  EXPIRED: { code: 'EXPIRED', type: 'platform', rate: 0.10, min: 1000, validUntil: '2020-01-01T00:00:00Z' },
  SELLER5: { code: 'SELLER5', type: 'seller', seller: 'seller1', rate: 0.05, min: 500, validUntil: '2099-01-01T00:00:00Z' },
  BLACKFRI: { code: 'BLACKFRI', type: 'platform', rate: 0.15, min: 5000, validUntil: '2099-01-01T00:00:00Z' },
};

// ---------- состояние (в памяти) ----------
const sessions = new Map(); // sessionId -> { cart: Map(productId+skuId -> item), coupon: code|null }
const users = new Map();    // emailLower -> { id, email, passHash, salt, createdAt }
const tokens = new Map();   // token -> { userId, exp }
const ordersByUser = new Map(); // userId -> [order]
let orderCounter = 0;

function newSession(id) {
  const s = { id, cart: new Map(), coupon: null };
  sessions.set(id, s);
  return s;
}
function getSession(req) {
  const id = req.headers['x-session-id'];
  if (!id) return null;
  return sessions.get(id) || newSession(id);
}

function cartView(s) {
  const items = [...s.cart.values()].map((it) => ({
    productId: it.product.id,
    skuId: it.skuId,
    title: it.product.title,
    price: it.product.price,
    quantity: it.quantity,
    sum: it.product.price * it.quantity,
  }));
  const subtotal = items.reduce((a, b) => a + b.sum, 0);
  let discount = 0;
  const c = s.coupon ? coupons[s.coupon] : null;
  if (c && subtotal >= c.min) discount = Math.round(subtotal * c.rate * 100) / 100;
  return { items, subtotal, coupon: s.coupon, discount, total: Math.round((subtotal - discount) * 100) / 100 };
}

// ---------- helpers ----------
function send(res, code, body, headers = {}) {
  const data = body === undefined ? '' : JSON.stringify(body);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', ...headers });
  res.end(data);
}
const err = (res, code, message, headers) => send(res, code, { error: message }, headers);

function readBody(req) {
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); } catch { resolve({ __badJson: true }); }
    });
  });
}

function getUser(req) {
  const h = req.headers.authorization || '';
  const m = h.match(/^Bearer\s+(.+)$/i);
  if (!m) return null;
  const t = tokens.get(m[1].trim());
  if (!t) return null;
  if (t.exp < Date.now()) return null;
  return users.get(t.userId) || null;
}

function validEmail(e) {
  if (typeof e !== 'string' || e.length > 254 || /\s/.test(e)) return false;
  const parts = e.split('@');
  if (parts.length !== 2) return false;
  const [local, domain] = parts;
  if (!local || !domain) return false;
  const d = domain.split('.');
  if (d.length < 2) return false;
  return d.every((p) => p.length > 0) && d[d.length - 1].length >= 2;
}

// ---------- маршруты ----------
const routes = {
  'GET /api/health': async (req, res) => send(res, 200, { status: 'ok' }),

  'GET /api/search': async (req, res, q) => {
    const query = (q.get('query') ?? '').trim();
    if (!query) return err(res, 400, 'Пустой поисковый запрос');
    const items = products.filter((p) => p.title.toLowerCase().includes(query.toLowerCase()));
    send(res, 200, { query, count: items.length, items });
  },

  'GET /api/products': async (req, res) => send(res, 200, { count: products.length, items: products }),

  'GET /api/products/{id}': async (req, res, q, m) => {
    const p = products.find((x) => x.id === Number(m[1]));
    if (!p) return err(res, 404, 'Товар не найден');
    send(res, 200, p);
  },

  'POST /api/auth/register': async (req, res) => {
    const b = await readBody(req);
    if (b.__badJson) return err(res, 400, 'Некорректный JSON');
    if (!validEmail(b.email)) return err(res, 400, 'Некорректный email');
    if (typeof b.password !== 'string' || b.password.length < 8 || b.password.length > 64) {
      return err(res, 400, 'Пароль должен быть от 8 до 64 символов');
    }
    const key = String(b.email).toLowerCase();
    if (users.has(key)) return err(res, 409, 'Email уже используется');
    const salt = crypto.randomBytes(8).toString('hex');
    users.set(key, {
      id: key, email: String(b.email), salt,
      passHash: scryptSync(b.password, salt, 32).toString('hex'),
      createdAt: new Date().toISOString(),
    });
    const { passHash, salt: s, ...pub } = users.get(key);
    send(res, 201, pub);
  },

  'POST /api/auth/login': async (req, res) => {
    const b = await readBody(req);
    if (b.__badJson) return err(res, 400, 'Некорректный JSON');
    const u = users.get(String(b.email || '').toLowerCase());
    const ok = u && timingSafeEqual(scryptSync(String(b.password || ''), u.salt, 32), Buffer.from(u.passHash, 'hex'));
    if (!ok) return err(res, 401, 'Неверный email или пароль');
    const token = crypto.randomBytes(32).toString('hex');
    tokens.set(token, { userId: u.id, exp: Date.now() + TOKEN_TTL_MS });
    send(res, 200, { token, tokenType: 'Bearer', expiresIn: TOKEN_TTL_MS / 1000 });
  },

  'POST /api/auth/logout': async (req, res) => {
    const h = req.headers.authorization || '';
    const m = h.match(/^Bearer\s+(.+)$/i);
    if (m) tokens.delete(m[1].trim());
    send(res, 204);
  },

  'GET /api/profile': async (req, res) => {
    const u = getUser(req);
    if (!u) return err(res, 401, 'Требуется авторизация');
    const { passHash, salt, ...pub } = u;
    send(res, 200, pub);
  },

  'GET /api/cart': async (req, res) => {
    const s = getSession(req);
    if (!s) return err(res, 401, 'Требуется сессия (заголовок X-Session-Id)');
    send(res, 200, cartView(s));
  },

  'POST /api/cart/items': async (req, res) => {
    const s = getSession(req);
    if (!s) return err(res, 401, 'Требуется сессия (заголовок X-Session-Id)');
    const b = await readBody(req);
    if (b.__badJson) return err(res, 400, 'Некорректный JSON');
    const p = products.find((x) => x.id === Number(b.productId));
    if (!p) return err(res, 404, 'Товар не найден');
    if (!b.skuId || !p.variants.some((v) => v.skuId === b.skuId)) return err(res, 400, 'Выберите размер');
    const qty = b.quantity;
    if (!Number.isInteger(qty)) return err(res, 400, 'Количество должно быть целым числом');
    if (qty < 1) return err(res, 400, 'Минимальное количество — 1');
    if (qty > 999) return err(res, 400, 'Максимум 999 шт.');
    if (qty > p.stock) return err(res, 400, `Доступно только ${p.stock} шт.`);
    const key = `${p.id}:${b.skuId}`;
    const cur = s.cart.get(key);
    const next = (cur ? cur.quantity : 0) + qty;
    if (next > 999) return err(res, 400, 'Максимум 999 шт.');
    if (next > p.stock) return err(res, 400, `Доступно только ${p.stock} шт.`);
    s.cart.set(key, { product: p, skuId: b.skuId, quantity: next });
    send(res, 200, cartView(s));
  },

  'PATCH /api/cart/items/{id}': async (req, res, q, m) => {
    const s = getSession(req);
    if (!s) return err(res, 401, 'Требуется сессия (заголовок X-Session-Id)');
    const b = await readBody(req);
    if (b.__badJson) return err(res, 400, 'Некорректный JSON');
    const key = decodeURIComponent(m[1]);
    const cur = s.cart.get(key);
    if (!cur) return err(res, 404, 'Позиция не найдена в корзине');
    const qty = b.quantity;
    if (!Number.isInteger(qty)) return err(res, 400, 'Количество должно быть целым числом');
    if (qty < 0) return err(res, 400, 'Минимальное количество — 0');
    if (qty > 999) return err(res, 400, 'Максимум 999 шт.');
    if (qty > cur.product.stock) return err(res, 400, `Доступно только ${cur.product.stock} шт.`);
    if (qty === 0) s.cart.delete(key);
    else s.cart.set(key, { ...cur, quantity: qty });
    send(res, 200, cartView(s));
  },

  'POST /api/coupons/apply': async (req, res) => {
    const s = getSession(req);
    if (!s) return err(res, 401, 'Требуется сессия (заголовок X-Session-Id)');
    const b = await readBody(req);
    if (b.__badJson) return err(res, 400, 'Некорректный JSON');
    const c = coupons[String(b.code || '').toUpperCase()];
    if (!c) return err(res, 404, 'Купон не найден');
    if (new Date(c.validUntil) < new Date()) return err(res, 400, 'Срок действия купона истек');
    const view = cartView(s);
    if (view.subtotal < c.min) return err(res, 400, `Минимальная сумма заказа для купона — ${c.min}`);
    const applied = s.coupon ? coupons[s.coupon] : null;
    if (applied && applied.type === c.type) return err(res, 409, 'Купон этого типа уже применен');
    if (c.type === 'seller' && ![...s.cart.values()].some((it) => it.product.seller === c.seller)) {
      return err(res, 400, 'Купон не применим к товарам корзины');
    }
    s.coupon = c.code;
    send(res, 200, cartView(s));
  },

  'DELETE /api/coupons/apply': async (req, res) => {
    const s = getSession(req);
    if (!s) return err(res, 401, 'Требуется сессия (заголовок X-Session-Id)');
    s.coupon = null;
    send(res, 200, cartView(s));
  },

  'POST /api/checkout': async (req, res) => {
    const s = getSession(req);
    if (!s) return err(res, 401, 'Требуется сессия (заголовок X-Session-Id)');
    const b = await readBody(req);
    if (b.__badJson) return err(res, 400, 'Некорректный JSON');
    const view = cartView(s);
    if (view.items.length === 0) return err(res, 400, 'Корзина пуста');
    if (b.expectedTotal !== undefined && b.expectedTotal !== view.total) {
      return err(res, 400, `Неверная сумма заказа: итоговая сумма ${view.total}`);
    }
    orderCounter += 1;
    const order = {
      number: `ORD-${String(orderCounter).padStart(4, '0')}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
      status: 'Ожидает отправки',
      trackingNumber: null,
      items: view.items,
      total: view.total,
      createdAt: new Date().toISOString(),
    };
    const u = getUser(req);
    if (u) {
      if (!ordersByUser.has(u.id)) ordersByUser.set(u.id, []);
      ordersByUser.get(u.id).push(order);
    }
    s.cart.clear();
    s.coupon = null;
    send(res, 201, { order });
  },

  'GET /api/orders': async (req, res) => {
    const u = getUser(req);
    if (!u) return err(res, 401, 'Требуется авторизация');
    send(res, 200, { orders: ordersByUser.get(u.id) || [] });
  },
};

// методы, разрешённые для известных путей (для 405 и заголовка Allow)
const pathMethods = {};
for (const key of Object.keys(routes)) {
  const [method, path] = key.split(' ');
  pathMethods[path] = pathMethods[path] || [];
  pathMethods[path].push(method);
}

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, `http://localhost:${PORT}`);
  const pathname = u.pathname.replace(/\/+$/, '') || '/';
  const q = u.searchParams;

  // 1) точное совпадение метода и пути
  for (const [key, handler] of Object.entries(routes)) {
    const [method, pattern] = key.split(' ');
    if (method !== req.method) continue;
    const rx = new RegExp('^' + pattern.replace(/\{[^}]+\}/g, '([^/]+)') + '$');
    const m = pathname.match(rx);
    if (!m) continue;
    try {
      return await handler(req, res, q, m);
    } catch (e) {
      return err(res, 500, 'Внутренняя ошибка сервера');
    }
  }

  // 2) путь известен, но метод не поддерживается → 405 + Allow
  for (const [path, methods] of Object.entries(pathMethods)) {
    const rx = new RegExp('^' + path.replace(/\{[^}]+\}/g, '[^/]+') + '$');
    if (rx.test(pathname)) {
      return err(res, 405, `Метод ${req.method} не поддерживается`, { Allow: methods.join(', ') });
    }
  }
  err(res, 404, 'Ресурс не найден');
});

server.listen(PORT, () => {
  console.log(`Cart API stand listening on http://localhost:${PORT}`);
});
