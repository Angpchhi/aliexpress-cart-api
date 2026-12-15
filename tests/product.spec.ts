import { test, expect } from '@playwright/test';
import { BASE_URL, checkSchema } from './helpers';

test('каталог: 4 товара, каждый по схеме', async ({ request }) => {
  const res = await request.get(`${BASE_URL}/api/products`);
  expect(res.status()).toBe(200);
  const body = await res.json();
  checkSchema('products', body);
  expect(body.items.length).toBe(4);
  for (const item of body.items) checkSchema('product', item);
});

test('карточка товара: цена и варианты', async ({ request }) => {
  const res = await request.get(`${BASE_URL}/api/products/1`);
  expect(res.status()).toBe(200);
  const body = await res.json();
  checkSchema('product', body);
  expect(body.price).toBe(2990);
  expect(body.variants.length).toBe(2);
});

test('карточка: несуществующий товар', async ({ request }) => {
  const res = await request.get(`${BASE_URL}/api/products/999999`);
  expect(res.status()).toBe(404);
  checkSchema('error', await res.json());
});
