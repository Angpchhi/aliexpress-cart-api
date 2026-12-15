import { test, expect } from '@playwright/test';
import { BASE_URL, newSession, sessionHeader, addToCart, checkSchema } from './helpers';

test('корзина без сессии (401)', async ({ request }) => {
  const res = await request.post(`${BASE_URL}/api/cart/items`, {
    data: { productId: 1, skuId: 'p1-black', quantity: 1 },
  });
  expect(res.status()).toBe(401);
});

test('добавление: 1 шт., сумма равна цене', async ({ request }) => {
  const s = newSession();
  const res = await addToCart(request, s, 1, 'p1-black', 1);
  expect(res.status()).toBe(200);
  const body = await res.json();
  checkSchema('cart', body);
  expect(body.total).toBe(2990);
});

test('добавление без выбора варианта (400 «Выберите размер»)', async ({ request }) => {
  const s = newSession();
  const res = await request.post(`${BASE_URL}/api/cart/items`, {
    headers: sessionHeader(s),
    data: { productId: 1, quantity: 1 },
  });
  expect(res.status()).toBe(400);
  expect((await res.json()).error).toContain('Выберите размер');
});

test('добавление товара без остатка (400)', async ({ request }) => {
  const s = newSession();
  const res = await addToCart(request, s, 3, 'p3-std', 1);
  expect(res.status()).toBe(400);
});

test('количество 0 (min-1) отклоняется', async ({ request }) => {
  const s = newSession();
  const res = await addToCart(request, s, 4, 'p4-std', 0);
  expect(res.status()).toBe(400);
});

test('количество 1 (min) принимается', async ({ request }) => {
  const s = newSession();
  const res = await addToCart(request, s, 4, 'p4-std', 1);
  expect(res.status()).toBe(200);
});

test('количество 999 (max) принимается', async ({ request }) => {
  const s = newSession();
  const res = await addToCart(request, s, 4, 'p4-std', 999);
  expect(res.status()).toBe(200);
  expect((await res.json()).total).toBe(999 * 790);
});

test('количество 1000 (max+1) отклоняется с сообщением', async ({ request }) => {
  const s = newSession();
  const res = await addToCart(request, s, 4, 'p4-std', 1000);
  expect(res.status()).toBe(400);
  expect((await res.json()).error).toContain('Максимум 999');
});

test('дробное количество 1.5 отклоняется', async ({ request }) => {
  const s = newSession();
  const res = await addToCart(request, s, 4, 'p4-std', 1.5);
  expect(res.status()).toBe(400);
});

test('отрицательное количество -3 отклоняется', async ({ request }) => {
  const s = newSession();
  const res = await addToCart(request, s, 4, 'p4-std', -3);
  expect(res.status()).toBe(400);
});

test('повторное добавление: дубликат не создаётся, количество +1', async ({ request }) => {
  const s = newSession();
  await addToCart(request, s, 1, 'p1-black', 1);
  const res = await addToCart(request, s, 1, 'p1-black', 1);
  const body = await res.json();
  expect(body.items.length).toBe(1);
  expect(body.items[0].quantity).toBe(2);
  expect(body.total).toBe(5980);
});

test('сумма корзины = Σ(цена × количество) для двух товаров', async ({ request }) => {
  const s = newSession();
  await addToCart(request, s, 1, 'p1-black', 1);
  await addToCart(request, s, 4, 'p4-std', 2);
  const res = await request.get(`${BASE_URL}/api/cart`, { headers: sessionHeader(s) });
  const body = await res.json();
  expect(body.subtotal).toBe(2990 + 2 * 790);
  expect(body.total).toBe(2990 + 2 * 790);
});

test('PATCH: изменение количества пересчитывает сумму', async ({ request }) => {
  const s = newSession();
  await addToCart(request, s, 1, 'p1-black', 1);
  const res = await request.patch(`${BASE_URL}/api/cart/items/${encodeURIComponent('1:p1-black')}`, {
    headers: sessionHeader(s),
    data: { quantity: 3 },
  });
  expect(res.status()).toBe(200);
  expect((await res.json()).total).toBe(3 * 2990);
});

test('PATCH: количество 0 удаляет позицию', async ({ request }) => {
  const s = newSession();
  await addToCart(request, s, 1, 'p1-black', 1);
  await addToCart(request, s, 4, 'p4-std', 1);
  const res = await request.patch(`${BASE_URL}/api/cart/items/${encodeURIComponent('1:p1-black')}`, {
    headers: sessionHeader(s),
    data: { quantity: 0 },
  });
  const body = await res.json();
  expect(body.items.length).toBe(1);
  expect(body.items[0].productId).toBe(4);
});
