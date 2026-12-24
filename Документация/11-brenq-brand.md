# BRENQ AI — бренд-гайд (утверждено агентом, 2026-12-24)

## Идентичность
- Название: **BRENQ AI** (слово BRENQ — всегда заглавными, AI — акцентным цветом).
- Домен: `https://brenqai.com`. Локальный фолбэк, если `APP_BASE_URL` пуст: `https://brenqai.com`.
- Позиционирование: «Automated AI video & image generation. Prepaid tokens. No monthly subscription.»
- Язык интерфейса: английский (как у Velora). Компания и юр. реквизиты — placeholder-блок в `lib/company.ts`, все места берут данные оттуда.

## Цветовая гамма (deep orchid / ultraviolet)
Тёмная база с фиолетовым оттенком вместо тёплого коричневого.

| Роль | HEX | Где |
|---|---|---|
| Фон (background) | `#0c0818` | page bg, body, `.v-site`, `.landing`, `.shell` |
| Фон карт (card) | `#160f2b` | `.v-card`, `.v-estimator-card`, `.v-cookie`, `.v-prompt` |
| Фон сайдбара | `#090614` | `.sidebar` |
| Фон футера | `#080512` | `.v-footer` |
| Секция/числа | `#1c1336` | `.v-footer` внутренние, `.v-number`-фон нет |
| Граница | `#2a1f4d` | `--border`, все `#3a2a1a` |
| Граница светлая | `#3d2e6b` | `--border-light`, все `#523c27`/`#5a402c`/`#624931`/`#755032` |
| Основной текст | `#ffffff` | foreground |
| Вторичный текст | `#b9aee0` | `--muted-foreground`, `--text-body`, все `#b8ac90`/`#c4b5a3` |
| Приглушённый текст | `#8a80b0` | `--text-grey`, все `#8a7e6f` |
| Акцент 1 (bright) | `#a78bfa` | `--accent-bright`, все `#f3913e` |
| Акцент 2 (primary accent) | `#7c3aed` | `--accent`, все `#f54900` |
| Акцент 3 (deep) | `#e0457b` | `--accent-deep`, все `#e93e3a` |
| Светлый акцент / primary | `#f0e6ff` | `--primary`, `--accent-soft`, `--gold`, все `#ffe4a6` |
| Тёмный текст на акценте | `#0c0818` | `--primary-foreground` |
| Оранжево-золотистые акценты статуса | `#c4a1ff` | все `#d9b680`, `#d5c3a9`, `#c6ad8b`, `#ddae7b`, `#bba797` |
| Декоративная подложка | `#1a1233` | все `#21150c`/`#23160c`/`#24160c`/`#120a05`/`#100700` |

Градиент: `linear-gradient(104.5deg, #a78bfa 2.86%, #7c3aed 54.24%, #e0457b 95.32%)`.
Градиент карты: `linear-gradient(180deg, #1b1236 0%, #0c0818 100%)`.
Hero-подсветка: `radial-gradient(ellipse at 50% 15%, #6d3fd755, transparent 65%)`.
Акцентный `accent-color` в `input[type=range]`: `#7c3aed`.
Пульс-точка: `#7c3aed` и тень `#7c3aed`.

## Логотип
`app/logo.tsx` — компонент `BrenqLogo`, SVG-знак 40×40: скруглённый квадрат `#1a1236` с обводкой `#3d2e6b`; внутри стилизованная буква «B» / знак-искра из двух дуг и круга с радиальным градиентом от `#f0e6ff` к `#a78bfa` → `#7c3aed`. Текст: `BRENQ` (белый, font-black, tracking-tight) + `AI` (`#a78bfa`). Экспорт по умолчанию держать именованным `BrenqLogo`; старые импорты `VeloraLogo` удалить во всех файлах.

## Контакты / юр. данные (placeholder, заменить на реальные BRENQ)
В `lib/company.ts`:
- `name: "BRENQ SAS"` (placeholder)
- `registration: "RCS Paris — number to be confirmed"` (placeholder)
- `country: "France"`
- `address: "Paris, France — registered address to be confirmed"` (placeholder)
- `email: "contact@brenqai.com"`
- `phone: "+33 1 00 00 00 00"` (placeholder), `phoneHref: "tel:+33100000000"`
- `supportHours: "Monday–Friday, 09:00–18:00 (Paris time)"`
- `platformName: "BRENQ AI"`, `platformUrl: "https://brenqai.com"`

В юр. текстах (`app/site-content.tsx`) заменить зашитые «Velora AI», «veloraai.pro», «Omnix21» на `${COMPANY.platformName}` / `${COMPANY.platformUrl}` / `${COMPANY.name}`, а там, где стоит конкретный адрес/телефон — на поля `COMPANY`. Тексты остаются на английском, юридический смысл не менять.

## Технические переименования
- Cookie сессии: `brenq_session` (было `velora_session`) в `lib/auth.ts` и упоминание в privacy-тексте.
- Имя глобальной memory-DB: `__brenqMemDb` в `lib/db.ts`, комментарии/строки `EHLO brenq`, boundary `brenq-...` в `lib/verify-email.ts`.
- Email-шаблоны: `lib/purchase-receipt.mjs`, `lib/verify-email.ts`, `lib/bank-transfer.ts` (`FINAL_BANK_TERMS_TEXT`, описание платежа) — BRENQ AI, `contact@brenqai.com`, продавец `COMPANY.name`.
- PDF: `doc.setTitle("BRENQ AI Invoice …")` в `lib/invoice-pdf.mjs`; цвета PDF-текста перекрасить в фиолетово-тёмные (`rgb(0.098, 0.063, 0.188)` ink, `rgb(0.38, 0.33, 0.51)` muted).
- `app/layout.tsx`: title/description BRENQ AI, `body` background `#0c0818`.
- `app/sitemap.ts`, `app/robots.ts`: fallback `https://brenqai.com`.
- `.env.example`: `SMTP_FROM=BRENQ <no-reply@brenqai.com>`, `BANK_MAIL_FROM=BRENQ <no-reply@brenqai.com>`, `APP_BASE_URL=https://brenqai.com`, `BANK_EVIDENCE_DIR=/home/user/brenq-ai/.bank-evidence`, `BANK_SELLER_NAME=BRENQ SAS` (placeholder).
- `render.yaml`: сервис `brenq-ai`, база `brenq-db`, database `brenq`, user `brenq`, `APP_BASE_URL` не зашивать на velora.
- `package.json`: `"name": "brenq-ai"`.
- `next.config.ts`: `VELORA_DIST_DIR` → `BRENQ_DIST_DIR` (или оставить обратную совместимость).

## Чего НЕ трогать
- Логику платежей, инфраструктуру, схему БД, API-контракты, права доступа.
- Тесты с проверкой бизнес-логики — править только ассерты с брендом/доменом.
