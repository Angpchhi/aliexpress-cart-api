# Корзина маркетплейса — API-стенд для ЛР4 (модель корзины AliExpress)

Локальный стенд, повторяющий контракт корзины маркетплейса: поиск, каталог,
корзина с лимитом 1–999 шт., купоны по таблице решений (R1–R5), оформление
заказа, регистрация/вход по токену.

## Запуск

```bash
npm install
npm start          # стенд на http://localhost:3000
```

## Прогоны

```bash
npm run test:api     # 54 API-теста Playwright (сервер поднимается автоматически)
npm run test:postman # Postman-коллекция через Newman
```

## Структура

- `server.js` — стенд API (чистый Node.js, без зависимостей)
- `postman/aliexpress-cart.postman_collection.json` — коллекция ручных запросов (42 запроса, 67 проверок)
- `tests/` — API-автотесты Playwright + JSON-схемы ответов (`tests/schemas/`, 8 схем, ajv)
- `.github/workflows/ci.yml` — CI-пайплайн GitHub Actions
