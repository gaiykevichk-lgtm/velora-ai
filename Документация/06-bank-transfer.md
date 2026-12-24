# Bank transfer (IBAN) — working notes, not legal text

## BRENQ: SEPA and SWIFT (2026-12-24)

- Buyer chooses the recipient in the order form. `finom` is SEPA / SEPA Instant in EUR, with the French FINOM IBAN; `swift` is SWIFT in GBP, with the UK Currency Cloud IBAN. Recipient name is `BRENQ`, and bank address is `3 RUE DU VACCARES, NIMES, 30900, FRANCE`. The legal seller address remains separate.
- The order snapshot fixes recipient, currency, and credit terms. The EUR order price is distinct from the GBP transfer amount: the displayed GBP number is not a live FX quote. The buyer must obtain the exact payable GBP amount and charges from their bank.
- Both flows use invoice reference matching and manual receipt review. Choosing SEPA or SEPA Instant does not submit a SEPA payment, initiate an instant payout, or guarantee same-day confirmation.
- Admin records the received amount in the selected account currency. For SWIFT, the admin also enters the reviewed EUR equivalent before crediting; the original order amount stays unchanged. Prior EUR orders keep their historical terms.
- No payment API or webhook is connected for either recipient. Before offering the order button to customers, confirm with FINOM / The Currency Cloud that the supplied IBANs accept the intended payments, the SWIFT currency is GBP, and the required seller identity matches the bank documents. The recipient name defaults to `BRENQ`; `BANK_SELLER_NAME` can override it. `BANK_TRANSFER_ENABLED=true` is the launch switch.
- Run `npm run db:setup` (idempotent) after deployment to ensure `bank_payments.currency` and the bank tables exist. `BANK_EVIDENCE_DIR` on ephemeral hosting is not permanent storage.

> Для BRENQ AI: отправитель `BRENQ <no-reply@brenqai.com>`, домен `brenqai.com`, `BANK_EVIDENCE_DIR=/home/user/brenq-ai/.bank-evidence`, продавец — `BRENQ SAS` (placeholder в `lib/company.ts`). Ниже — исторический отчёт по Velora; `velora-db` и дата `2026-11-09` относятся к тому инстансу.

## Scope in this version
- Buyer flow: amount €2–€2,500 (merchant minimum €2), buyer type person/company, confirm order, receive IBAN instructions.
- Admin flow: mark paid, mark reviewing, mark cancelled, mark reported, refund bookkeeping, upload signed contract.
- Buyer receipt email exists but may be log-only when SMTP is absent; admin sees delivery state.
- PDF downloads are plain-text PDF documents generated without dependencies; bank files can be attached/uploaded and exported in the dossier.
- Unknown sender/amount/payment goes to manual review; one transfer is tied to one order.
- Final commercial launch needs: real IBAN/BIC, terms text, accrual deadline, accounting numbering/VAT rules, backups, authorized access.

## Environment
BANK_TRANSFER_ENABLED=true enables the buyer route.
BANK_SELLER_NAME holds the recipient name on new orders (`BRENQ`). Recipient accounts and address are defaults in `lib/bank-transfer.ts`; optional bank overrides are `BANK_FINOM_IBAN`, `BANK_FINOM_BIC`, `BANK_FINOM_BANK`, `BANK_SWIFT_IBAN`, `BANK_SWIFT_BIC`, `BANK_SWIFT_BANK`. They are not the seller's legal address, which comes from `lib/company.ts`.
BANK_TERMS_VERSION and BANK_TERMS_TEXT freeze the accepted copy per order.
BANK_TOKEN_VALIDITY_MONTHS and BANK_CREDIT_DAYS_AFTER_RECEIPT are shown everywhere from one source.
Evidence upload dir must be writable by the app.

## 2026-10-22 checkpoint
- Confirmed the €2–€2,500 control in the buyer UI and shared server-side constant; cap is 2,500, not 10,000.
- Updated bank-transfer instructions to show account holder, IBAN, SWIFT/BIC, bank address, currency, exact order amount, and copyable payment reference in the format `Payment under invoice [invoice number]`. The number comes from the persisted invoice document; buyer instructions, email, and order confirmation PDF use it. Tokens remain credited only after an administrator confirms receipt.
- Configured the supplied merchant display and bank details in the ignored local `.env` and documented the same non-secret configuration in `.env.example`. The database URL, SMTP and final terms are still absent; bank transfer remains disabled. Do not enable production ordering until PostgreSQL and required legal/operational settings are supplied.
- Verification: 32 tests, TypeScript and production build pass. The live buyer/admin payment flow cannot be exercised without persistent PostgreSQL and authenticated accounts; public production payments have not been tested.

## Data model
bank_buyers: latest reusable profile per user.
bank_orders: one snapshot per order, immutable buyer/seller payload, public order number, kind/person/company payload, terms version/text, confirmation timestamp, status history via bank_order_events.
bank_payments: 0..n receipts per order; every manual credit stores sender/amount/currency/date/reference/raw reference/reason/match basis; repeat confirmation is rejected by unique bank operation id.
bank_refunds: manual refund records; token correction is only stored when specified.
bank_evidence: attached files with sha256; DB stores only metadata, files live under BANK_EVIDENCE_DIR.
bank_mail_log: rendered order email, send time, provider message id, delivery state.
bank_order_documents: numbered order confirmation/invoice/payment receipt; versioned corrections.
bank_audit_log: who did what to which order and when.

## Guarantees
- Amount/tokens/order number come only from the server.
- Order confirmation is idempotent per client request id.
- Credit is idempotent per bank operation id and per order; concurrent credits race on FOR UPDATE.
- Partial payments accumulate; full amount credits once; overpay does not mint tokens.
- Email failures never change paid state and stay visible to admin.
- Terms/profile edits do not rewrite old orders because orders embed their own snapshot.
- Missing reference, mismatch, partial, and non-EUR findings stay on manual review.

## Админ-действия и доступ к базе (2026-10-26)

Администратор определяется переменной `ADMIN_EMAILS` (список адресов через запятую). Без неё на проде некому подтверждать банковские переводы: заказ остаётся в `awaiting_payment`.

`POST /api/bank-transfer/admin?action=grant` — служебное начисление токенов существующему аккаунту без заказа: `{ email, tokens, verify?, note? }`. Используется для поддержки и тестовых проверок; пишет запись в `token_lots`, `token_transactions` и `bank_audit_log` (`account.granted`), `verify: true` дополнительно подтверждает почту аккаунта. Требует сессию адреса из `ADMIN_EMAILS`.

Прямое подключение к прод-базе извне недоступно: у free-инстанса Render Velora (`velora-db`, `dpg-db586nrrjlhs73cosv70-a`, Frankfurt, PostgreSQL 16; у BRENQ AI должна быть своя БД `brenq-db`) внешние соединения закрыты — TCP и TLS поднимаются, но сервер закрывает соединение сразу после startup-пакета (проверено `pg`, `pg8000` и сырым протоколом). Все изменения данных выполняются через приложение на Render. Тот же free-инстанс имеет `expiresAt = 2026-11-09`: после этой даты база будет приостановлена, поэтому до неё нужен платный план Postgres или перенос данных.
