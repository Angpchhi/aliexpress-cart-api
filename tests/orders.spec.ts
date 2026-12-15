import { test, expect } from '@playwright/test';
import { BASE_URL, newSession, sessionHeader, bearerHeader, addToCart, checkSchema, registerAndLogin } from './helpers';

test('оформление заказа: 201, номер ORD-…, схема ответа', async ({ request }) => {
  const s = newSession();
  await addToCart(request, s, 1, 'p1-black', 1);
  const res = await request.post(`${BASE_URL}/api/checkout`, {
    headers: sessionHeader(s),
    data: {},
  });
  expect(res.status()).toBe(201);
  const body = await res.json();
  checkSchema('order', body);
  expect(body.order.status).toBe('Ожидает отправки');
  expect(body.order.total).toBe(2990);
});

test('после оформления корзина очищена', async ({ request }) => {
  const s = newSession();
  await addToCart(request, s, 1, 'p1-black', 1);
  await request.post(`${BASE_URL}/api/checkout`, { headers: sessionHeader(s), data: {} });
  const res = await request.get(`${BASE_URL}/api/cart`, { headers: sessionHeader(s) });
  expect((await res.json()).items).toEqual([]);
});

test('оформление с подменённой суммой отклоняется, сервер называет точную', async ({ request }) => {
  const s = newSession();
  await addToCart(request, s, 1, 'p1-black', 1);
  const res = await request.post(`${BASE_URL}/api/checkout`, {
    headers: sessionHeader(s),
    data: { expectedTotal: 1 },
  });
  expect(res.status()).toBe(400);
  expect((await res.json()).error).toContain('2990');
});

test('заказ с токеном попадает в историю; без токена — 401', async ({ request }) => {
  const s = newSession();
  const token = await registerAndLogin(request);
  await addToCart(request, s, 1, 'p1-black', 1);
  const checkout = await request.post(`${BASE_URL}/api/checkout`, {
    headers: { ...sessionHeader(s), ...bearerHeader(token) },
    data: {},
  });
  const { order } = await checkout.json();

  const mine = await request.get(`${BASE_URL}/api/orders`, { headers: bearerHeader(token) });
  expect(mine.status()).toBe(200);
  const list = (await mine.json()).orders;
  expect(list.map((o: any) => o.number)).toContain(order.number);

  const anon = await request.get(`${BASE_URL}/api/orders`);
  expect(anon.status()).toBe(401);
});

test('одновременное оформление: номера заказов уникальны', async ({ request }) => {
  const numbers = await Promise.all(
    Array.from({ length: 10 }, async () => {
      const s = newSession();
      await addToCart(request, s, 4, 'p4-std', 1);
      const res = await request.post(`${BASE_URL}/api/checkout`, {
        headers: sessionHeader(s),
        data: {},
      });
      return (await res.json()).order.number;
    }),
  );
  expect(new Set(numbers).size).toBe(numbers.length);
});
