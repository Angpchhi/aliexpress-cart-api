import { test, expect } from '@playwright/test';
import { BASE_URL, newSession, sessionHeader, addToCart, checkSchema } from './helpers';

test('контракт: каталог товаров по схеме', async ({ request }) => {
  const res = await request.get(`${BASE_URL}/api/products`);
  checkSchema('products', await res.json());
});

test('контракт: корзина по схеме', async ({ request }) => {
  const s = newSession();
  await addToCart(request, s, 1, 'p1-black', 1);
  const res = await request.get(`${BASE_URL}/api/cart`, { headers: sessionHeader(s) });
  checkSchema('cart', await res.json());
});

test('контракт: заказ по схеме', async ({ request }) => {
  const s = newSession();
  await addToCart(request, s, 4, 'p4-std', 1);
  const res = await request.post(`${BASE_URL}/api/checkout`, {
    headers: sessionHeader(s),
    data: {},
  });
  checkSchema('order', await res.json());
});

test('неподдерживаемый метод: 405 и заголовок Allow на четырёх эндпоинтах', async ({ request }) => {
  const cases: Array<[string, string, string]> = [
    ['DELETE', '/api/products', 'GET'],
    ['PUT', '/api/cart', 'GET'],
    ['PATCH', '/api/orders', 'GET'],
    ['POST', '/api/profile', 'GET'],
  ];
  for (const [method, path, allow] of cases) {
    const res = await request.fetch(`${BASE_URL}${path}`, { method });
    expect(res.status(), `${method} ${path}`).toBe(405);
    expect(res.headers()['allow'], `${method} ${path}`).toContain(allow);
  }
});
