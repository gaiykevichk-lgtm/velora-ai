# План параллельной работы над BRENQ AI

Клон Velora AI (`main`, коммит 253fda4) лежит в `/home/user/brenq-ai`, ветка `brenq-rebrand`.
Бренд-гайд: `Документация/11-brenq-brand.md`. Его обязаны соблюдать все сабгенты.

## Параллельные зоны (непересекающиеся файлы)

| Сабгент | Зона файлов | Задача |
|---|---|---|
| S1 `identity` | `app/logo.tsx`, `lib/company.ts`, `app/layout.tsx`, `app/site-content.tsx`, `app/page.tsx`, `app/robots.ts`, `app/sitemap.ts`, `app/[slug]/page.tsx`, `app/examples/page.tsx`, `app/example-gallery.tsx` | Бренд-тексты, логотип BRENQ, метаданные, контакты, юр. тексты через COMPANY, ссылки на brenqai.com |
| S2 `theme` | `app/globals.css`, `app/landing.css`, `app/studio.css`, `app/editorial.css`, `app/reference.css`, `app/workspace.tsx`, `app/public-controls.tsx`, `app/admin/*` | Перекраска всей палитры в фиолетовую (замена hex + CSS-переменных), заголовки, цвета inline-стилей в workspace/admin/controls, никаких остатков Velora/Omnix |
| S3 `backend` | `lib/*.ts`, `lib/*.mjs`, `app/api/**`, `next.config.ts`, `.env.example`, `render.yaml`, `package.json`, `Dockerfile`, `instrumentation*.ts`, `scripts/*` | Технический ребренд: cookie `brenq_session`, имя memory-DB, письма/PDF/термины, env, деплой-конфиг, package name |
| S4 `tests` | `tests/**` | Привести тесты к новой идентичности, запустить `npm test` и отчёт об упавших |
| S5 `docs` | `README.md`, `Документация/*` (кроме 11 и 12) | Обновить документацию/чек-листы под BRENQ AI, не трогая бренд-гайд |

## После слияния (родитель)
1. `npm test` — все тесты зелёные.
2. `npx tsc --noEmit` и `npm run build` (с `NODE_OPTIONS=--max-old-space-size=1024`).
3. Запуск dev-сервера и визуальная проверка landing + studio + admin.
4. Проверка: `grep -ri "velora\|omnix"` по `app lib scripts .env.example render.yaml package.json` — пусто (кроме истории/документации-сравнения).
