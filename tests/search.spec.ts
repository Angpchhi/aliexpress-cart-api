import { test, expect } from '@playwright/test';
import { BASE_URL, checkSchema } from './helpers';

test('проверка доступности API (health)', async ({ request }) => {
  const res = await request.get(`${BASE_URL}/api/health`);
  expect(res.status()).toBe(200);
  expect(await res.json()).toEqual({ status: 'ok' });
});

test('поиск: валидный запрос (V1)', async ({ request }) => {
  const res = await request.get(`${BASE_URL}/api/search?query=${encodeURIComponent('беспроводные наушники')}`);
  expect(res.status()).toBe(200);
  const body = await res.json();
  checkSchema('search', body);
  expect(body.items.length).toBeGreaterThan(0);
  for (const item of body.items) {
    expect(item.title.toLowerCase()).toContain('наушник');
  }
});

test('поиск: пустой запрос (N1)', async ({ request }) => {
  const res = await request.get(`${BASE_URL}/api/search?query=`);
  expect(res.status()).toBe(400);
  checkSchema('error', await res.json());
});

test('поиск: запрос из пробелов (N2)', async ({ request }) => {
  const res = await request.get(`${BASE_URL}/api/search?query=${encodeURIComponent('   ')}`);
  expect(res.status()).toBe(400);
});

test('поиск: несуществующий товар (N3)', async ({ request }) => {
  const res = await request.get(`${BASE_URL}/api/search?query=xyzqwerty123`);
  expect(res.status()).toBe(200);
  expect((await res.json()).items).toEqual([]);
});

test('поиск: только спецсимволы (N4)', async ({ request }) => {
  const res = await request.get(`${BASE_URL}/api/search?query=${encodeURIComponent('!@#$%')}`);
  expect(res.status()).toBe(200);
  expect((await res.json()).items).toEqual([]);
});
