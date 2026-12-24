# BRENQ AI

Automated AI video & image generation. Prepaid tokens, no monthly subscription. BRENQ AI — независимый форк Velora AI (клон исходного репозитория) с собственным брендом, доменом `https://brenqai.com`, отдельной базой данных, платёжными реквизитами и API-ключами. Подробности ребрендинга — в `Документация/11-brenq-brand.md` и `Документация/12-parallel-plan.md`.

Product brief and architecture: `Документация/01-brief-architecture.md`.

Run with `npm install` and `npm run dev`. For persistent accounts and generation, configure `.env.local` from `.env.example`, run `npm run db:setup`, then add provider endpoints and keys. Without these services the public site loads, while account creation and generation intentionally return a configuration error rather than a mock response.

Tests: `npm test`. Build: `npm run build`.
