import { test, expect } from '@playwright/test';
import { BASE_URL, bearerHeader, registerAndLogin } from './helpers';

test('профиль без токена (401)', async ({ request }) => {
  const res = await request.get(`${BASE_URL}/api/profile`);
  expect(res.status()).toBe(401);
});

test('профиль с поддельным токеном: три вида (401)', async ({ request }) => {
  for (const token of ['fake-token', '0'.repeat(64), 'zz'.repeat(32)]) {
    const res = await request.get(`${BASE_URL}/api/profile`, {
      headers: bearerHeader(token),
    });
    expect(res.status(), `токен: ${token.slice(0, 12)}…`).toBe(401);
  }
});

test('профиль с валидным токеном (200, без поля password)', async ({ request }) => {
  const token = await registerAndLogin(request);
  const res = await request.get(`${BASE_URL}/api/profile`, { headers: bearerHeader(token) });
  expect(res.status()).toBe(200);
  const body = await res.json();
  expect(body).toHaveProperty('email');
  expect(body).not.toHaveProperty('password');
});

test('выход: отзыв токена (204)', async ({ request }) => {
  const token = await registerAndLogin(request);
  const res = await request.post(`${BASE_URL}/api/auth/logout`, { headers: bearerHeader(token) });
  expect(res.status()).toBe(204);
});

test('профиль после выхода со старым токеном (401)', async ({ request }) => {
  const token = await registerAndLogin(request);
  await request.post(`${BASE_URL}/api/auth/logout`, { headers: bearerHeader(token) });
  const res = await request.get(`${BASE_URL}/api/profile`, { headers: bearerHeader(token) });
  expect(res.status()).toBe(401);
});

test('просроченный токен (401)', async ({ request }) => {
  // отдельный экземпляр сервера с временем жизни токена 150 мс
  const { spawn } = await import('node:child_process');
  const server = spawn(process.execPath, ['server.js'], {
    env: { ...process.env, PORT: '3999', TOKEN_TTL_MS: '150' },
    stdio: 'ignore',
  });
  try {
    const base = 'http://localhost:3999';
    let ready = false;
    for (let i = 0; i < 50 && !ready; i++) {
      try {
        const r = await fetch(`${base}/api/health`);
        ready = r.ok;
      } catch {
        await new Promise((r) => setTimeout(r, 100));
      }
    }
    expect(ready).toBe(true);
    const email = `expired-${Date.now()}@test.ru`;
    await request.post(`${base}/api/auth/register`, { data: { email, password: 'password123' } });
    const login = await request.post(`${base}/api/auth/login`, {
      data: { email, password: 'password123' },
    });
    const { token } = await login.json();
    await new Promise((r) => setTimeout(r, 250));
    const res = await request.get(`${base}/api/profile`, {
      headers: bearerHeader(token),
    });
    expect(res.status()).toBe(401);
  } finally {
    server.kill();
  }
});
