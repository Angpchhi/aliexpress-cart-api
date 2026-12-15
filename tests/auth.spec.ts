import { test, expect } from '@playwright/test';
import { BASE_URL, uniqEmail, checkSchema } from './helpers';

const PASSWORD = 'password123';

test('регистрация: успешная (201, без пароля в ответе)', async ({ request }) => {
  const res = await request.post(`${BASE_URL}/api/auth/register`, {
    data: { email: uniqEmail(), password: PASSWORD },
  });
  expect(res.status()).toBe(201);
  const body = await res.json();
  checkSchema('profile', body);
  expect(body).not.toHaveProperty('password');
});

test('регистрация: дубликат email в другом регистре (409)', async ({ request }) => {
  const email = uniqEmail('dup');
  await request.post(`${BASE_URL}/api/auth/register`, { data: { email, password: PASSWORD } });
  const res = await request.post(`${BASE_URL}/api/auth/register`, {
    data: { email: email.toUpperCase(), password: PASSWORD },
  });
  expect(res.status()).toBe(409);
});

test('регистрация: пять невалидных вариантов email (400)', async ({ request }) => {
  const invalid = ['without-at-sign.ru', 'no-domain@test', '@no-local.ru', 'no-zone@ru', 'with space@test.ru'];
  for (const email of invalid) {
    const res = await request.post(`${BASE_URL}/api/auth/register`, {
      data: { email, password: PASSWORD },
    });
    expect(res.status(), `email: ${email}`).toBe(400);
  }
});

test('регистрация: пароль 7 символов (min-1)', async ({ request }) => {
  const res = await request.post(`${BASE_URL}/api/auth/register`, {
    data: { email: uniqEmail('pw7'), password: '1234567' },
  });
  expect(res.status()).toBe(400);
});

test('регистрация: пароли 8 и 9 символов (min, min+1)', async ({ request }) => {
  for (const password of ['12345678', '123456789']) {
    const res = await request.post(`${BASE_URL}/api/auth/register`, {
      data: { email: uniqEmail('pw'), password },
    });
    expect(res.status(), `длина ${password.length}`).toBe(201);
  }
});

test('регистрация: границы 63/64/65 символов', async ({ request }) => {
  for (const [len, expected] of [[63, 201], [64, 201], [65, 400]] as const) {
    const res = await request.post(`${BASE_URL}/api/auth/register`, {
      data: { email: uniqEmail('pwmax'), password: 'a'.repeat(len) },
    });
    expect(res.status(), `длина ${len}`).toBe(expected);
  }
});

test('вход: успешный, токен по схеме', async ({ request }) => {
  const email = uniqEmail('login');
  await request.post(`${BASE_URL}/api/auth/register`, { data: { email, password: PASSWORD } });
  const res = await request.post(`${BASE_URL}/api/auth/login`, {
    data: { email, password: PASSWORD },
  });
  expect(res.status()).toBe(200);
  checkSchema('login', await res.json());
});

test('вход: неверный пароль (401)', async ({ request }) => {
  const email = uniqEmail('login');
  await request.post(`${BASE_URL}/api/auth/register`, { data: { email, password: PASSWORD } });
  const res = await request.post(`${BASE_URL}/api/auth/login`, {
    data: { email, password: 'wrong-password' },
  });
  expect(res.status()).toBe(401);
});

test('вход: несуществующий email, тот же ответ (401)', async ({ request }) => {
  const res = await request.post(`${BASE_URL}/api/auth/login`, {
    data: { email: 'nobody@test.ru', password: 'whatever1' },
  });
  expect(res.status()).toBe(401);
  expect((await res.json()).error).toContain('Неверный email или пароль');
});
