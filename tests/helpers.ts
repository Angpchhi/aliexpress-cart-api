import { expect, APIRequestContext } from '@playwright/test';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import Ajv from 'ajv';

export const BASE_URL = process.env.API_URL || 'http://localhost:3000';

export const uniqEmail = (prefix = 'user') =>
  `${prefix}-${crypto.randomBytes(4).toString('hex')}@test.ru`;
export const newSession = () => 'sess-' + crypto.randomBytes(6).toString('hex');
export const sessionHeader = (id?: string) => (id ? { 'X-Session-Id': id } : {});
export const bearerHeader = (token?: string) =>
  token ? { Authorization: `Bearer ${token}` } : {};

const ajv = new Ajv({ allErrors: true });
const cache = new Map<string, Ajv.ValidateFunction>();

export function checkSchema(name: string, data: unknown): void {
  if (!cache.has(name)) {
    const file = path.join(__dirname, 'schemas', `${name}.json`);
    cache.set(name, ajv.compile(JSON.parse(fs.readFileSync(file, 'utf-8'))));
  }
  const validate = cache.get(name)!;
  const ok = validate(data);
  expect(ok, `схема ${name}: ${ajv.errorsText(validate.errors)}`).toBe(true);
}

export async function registerAndLogin(request: APIRequestContext): Promise<string> {
  const email = uniqEmail();
  const password = 'password123';
  const reg = await request.post(`${BASE_URL}/api/auth/register`, { data: { email, password } });
  expect(reg.status(), 'регистрация').toBe(201);
  const login = await request.post(`${BASE_URL}/api/auth/login`, { data: { email, password } });
  expect(login.status(), 'вход').toBe(200);
  return (await login.json()).token as string;
}

export async function addToCart(
  request: APIRequestContext,
  sessionId: string,
  productId: number,
  skuId: string,
  quantity: number,
) {
  return request.post(`${BASE_URL}/api/cart/items`, {
    headers: sessionHeader(sessionId),
    data: { productId, skuId, quantity },
  });
}
