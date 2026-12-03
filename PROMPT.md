# Self-Prompt pro vývoj aplikace (Úkol Ú6)

Tento prompt byl připraven na základě analytického zadání v `Úkol Ú5 - Semerák, Kauler.docx` a BPMN modelu `OMO files/TO-BE_model_Kauler_Semerak.bpmn` a slouží jako jednotná specifikace pro vygenerování aplikace pomocí orchestrace Antigravity (`run_workflow`).

---

## 1. Cíl a architektura
Vytvoř full-stack webovou aplikaci pro správu procesu **Přidání nového produktu na fashion eshop** rozdělenou do dvou složek pod `app/`:
- `app/backend/` — Node.js (ESM) + Express + Multer + Nodemailer, ukládání dat do JSON souboru (`app/backend/data/db.json`) bez nativních C++ závislostí (snadný deploy na Render).
- `app/frontend/` — Vite + React + TypeScript, vlastní čisté CSS (`src/styles.css`), dev proxy `/api` a `/uploads` na `http://localhost:4000`.
- `app/render.yaml` — Render Blueprint pro nasazení jedné webové služby (build frontendu do `app/frontend/dist`, spuštění backendu na `PORT`, který servíruje API, `/uploads` i statický frontend).

## 2. Aktéři a role
Aplikace má 4 oddělené role přesně podle TO-BE modelu:
1. `Manager` — správa produktů (CRUD), správa uživatelů (CRUD), `test product` (schválení / zamítnutí), `Review page`, `Send approval`, `Request changes` (s povinným komentářem), simulace +24h pro `Automatic reminder`.
2. `Photographer` — seznam produktů čekajících na fotky, nahrání fotek do simulovaného Google Drive (`Upload photos to connected storage`), potvrzení úkolu (`Send completion alert` → `alert: photo ready`).
3. `Graphics team` — seznam produktů čekajících na grafiku, vyplnění `Create size chart` (text + volitelný soubor) a `Write description using brand guidelines`, nahrání na simulovaný Google Drive (`Upload assets to connected storage`), potvrzení úkolu (`Send completion alert` → `alert: assets ready`).
4. `Webmaster` — přehled produktů s viditelným stavem `alert: photo ready` a `alert: assets ready`, automaticky synchronizované soubory z Google Drive (`Sync files directly from connected storage`) bez stahování na PC, příprava/úprava listingu (`Create listing` / `Update product based on feedback`), `Send review request` a finální `Publish product` na simulovaný Shopify (povoleno jen po `Send approval`).

Výchozí účty (heslo pro všechny `1234`):
- `manager@fashion.cz` (`Manager`)
- `fotograf@fashion.cz` (`Photographer`)
- `grafik@fashion.cz` (`Graphics team`)
- `webmaster@fashion.cz` (`Webmaster`)

Přihlášení musí podporovat klasický formulář i 1-click rychlé přihlášení / přepínání rolí v hlavičce pro prezentaci na hodině.

## 3. Stavy produktu a TO-BE pravidla
- `test` → po `test product`:
  - zamítnuto → `canceled` (`cancel product`)
  - schváleno → `waiting_for_assets` (vytvoří se úkoly `photos`, `graphics`, `listing`)
- `waiting_for_assets`:
  - po dokončení úkolu `photos` a `graphics` se automaticky spustí `Sync files directly from connected storage`, nastaví se `assets_synced = true` a stav přejde na `ready_for_listing`
- `ready_for_listing` → po `Create listing` + `Send review request` přejde na `in_review` a založí se `Review` (`decision = "pending"`, `requested_at = now`)
- `in_review`:
  - pokud uplyne >= 24 h od `requested_at` a `reminder_sent == false`, backend automaticky vytvoří upomínku (`Automatic reminder`) pro `Manager`
  - `Request changes` (vyžaduje `feedback_comment`) → stav `changes_requested`
  - `Send approval` → stav `approved`
- `changes_requested` → Webmaster upraví listing a znovu odešle (`Send review request`) → stav `in_review` (nový záznam `Review`)
- `approved` → Webmaster provede `Publish product` → `shopify_published = true`, nastaví se `shopify_url`, stav `published`

## 4. API kontrakt (`app/backend/src/server.js`)
Autentizace probíhá pomocí hlavičky `x-user-id` (vrací ho `POST /api/auth/login`).
- `GET /api/health`
- `POST /api/auth/login` (`{ email, password }`) -> `{ user }`
- `GET /api/users`, `POST /api/users`, `PUT /api/users/:id`, `DELETE /api/users/:id` (pouze `Manager`)
- `GET /api/products`, `GET /api/products/:id`, `POST /api/products`, `PUT /api/products/:id`, `DELETE /api/products/:id`
- `POST /api/products/:id/test` (`{ approved, note }`)
- `POST /api/products/:id/assets` (`multipart/form-data`: `file`, `type`, volitelně `description`, `size_chart_text`)
- `POST /api/products/:id/tasks/:taskType/complete` (`taskType`: `photos` | `graphics`)
- `POST /api/products/:id/listing` (`{ price, description, size_chart_text }`)
- `POST /api/products/:id/review` (`{ decision, feedback_comment }`)
- `POST /api/products/:id/publish`
- `POST /api/reviews/:id/simulate-24h`
- `GET /api/notifications`, `POST /api/notifications/:id/read`, `POST /api/notifications/read-all`
- `POST /api/demo/reset`

## 5. Datové entity (odvozeno z Ú5)
- `User`: `id`, `name`, `email`, `password`, `role`
- `Product`: `id`, `name`, `price`, `dimensions`, `description`, `size_chart`, `test_approved`, `test_note`, `assets_synced`, `shopify_published`, `shopify_url`, `status`, `created_at`
- `Asset`: `id`, `product_id`, `type` (`photo` | `sizechart` | `graphics`), `file_name`, `file_url`, `drive_url`, `synced`, `uploaded_by`, `created_at`
- `Task`: `id`, `product_id`, `role`, `task_type` (`photos` | `graphics` | `listing`), `is_done`, `completed_at`
- `Review`: `id`, `product_id`, `requested_at`, `reminder_sent`, `decision` (`pending` | `approved` | `changes_requested`), `feedback_comment`, `reviewed_at`
- `Notification`: `id`, `recipient_id`, `recipient_role`, `product_id`, `type`, `title`, `message`, `email_simulated`, `read`, `created_at`
