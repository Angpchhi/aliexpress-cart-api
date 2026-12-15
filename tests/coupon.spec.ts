import { test, expect } from '@playwright/test';
import { BASE_URL, newSession, sessionHeader, addToCart } from './helpers';

async function applyCoupon(request: any, sessionId: string, code: string) {
  return request.post(`${BASE_URL}/api/coupons/apply`, {
    headers: sessionHeader(sessionId),
    data: { code },
  });
}

test('R1: купон SALE10 применяется, итог 2691', async ({ request }) => {
  const s = newSession();
  await addToCart(request, s, 1, 'p1-black', 1); // 2990
  const res = await applyCoupon(request, s, 'SALE10');
  expect(res.status()).toBe(200);
  const body = await res.json();
  expect(body.discount).toBe(299);
  expect(body.total).toBe(2691);
});

test('R2: второй купон платформы не применяется (409)', async ({ request }) => {
  const s = newSession();
  await addToCart(request, s, 1, 'p1-black', 2); // 5980 ≥ минимума BLACKFRI
  await applyCoupon(request, s, 'SALE10');
  const res = await applyCoupon(request, s, 'BLACKFRI');
  expect(res.status()).toBe(409);
});

test('R3: сумма ниже минимальной для купона (400)', async ({ request }) => {
  const s = newSession();
  await addToCart(request, s, 1, 'p1-black', 1); // 2990 < 5000 для BLACKFRI
  const res = await applyCoupon(request, s, 'BLACKFRI');
  expect(res.status()).toBe(400);
  expect((await res.json()).error).toContain('Минимальная сумма');
});

test('R4: истёкший купон (400)', async ({ request }) => {
  const s = newSession();
  await addToCart(request, s, 1, 'p1-black', 1);
  const res = await applyCoupon(request, s, 'EXPIRED');
  expect(res.status()).toBe(400);
  expect((await res.json()).error).toContain('истек');
});

test('R5: купон продавца без его товаров (400)', async ({ request }) => {
  const s = newSession();
  await addToCart(request, s, 1, 'p1-black', 1); // товар платформы, не seller1
  const res = await applyCoupon(request, s, 'SELLER5');
  expect(res.status()).toBe(400);
  expect((await res.json()).error).toContain('не применим');
});

test('несуществующий купон (404)', async ({ request }) => {
  const s = newSession();
  await addToCart(request, s, 1, 'p1-black', 1);
  const res = await applyCoupon(request, s, 'UNKNOWN42');
  expect(res.status()).toBe(404);
});

test('отмена купона восстанавливает итоговую сумму', async ({ request }) => {
  const s = newSession();
  await addToCart(request, s, 1, 'p1-black', 1);
  await applyCoupon(request, s, 'SALE10');
  const res = await request.delete(`${BASE_URL}/api/coupons/apply`, { headers: sessionHeader(s) });
  expect(res.status()).toBe(200);
  const body = await res.json();
  expect(body.discount).toBe(0);
  expect(body.total).toBe(2990);
});
