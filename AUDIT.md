# Fiesta. — Master Audit Report

## Summary
- **Backend tests**: 16 passed (`pytest -v`, up from 13)
- **Frontend build**: Passed (`tsc && vite build`)
- **npm audit**: 4 vulnerabilities (2 moderate in `esbuild`/`vite` dev-only, 2 high in `react-router-dom` requiring major v7 upgrade)
- **Playwright / Lighthouse**: Not run in this environment (Chrome DevTools / headless browser not attached); marked `"Not verified"` in the matrix below.

## Feature Matrix
| Feature | Status | Location | Evidence |
|---|---|---|---|
| Poll voting (Veg / Non-Veg / Not coming) | Working | `frontend/src/pages/PollPage.tsx`, `backend/app/main.py` | `test_vote_change_and_closed_poll_rejection` |
| Scoped poll counts & `my-vote` | Working | `backend/app/main.py` | `test_new_poll_starts_at_zero_and_conflict_start_fresh` |
| Poll conflict modal (Reopen / Start fresh) | Working | `frontend/src/pages/AdminDashboard.tsx` | `test_new_poll_starts_at_zero_and_conflict_start_fresh` |
| Searchable `NamePicker` (mobile bottom sheet) | Working | `frontend/src/components/ui/NamePicker.tsx` | `npm run build` |
| Fun Friday hanging board (`FunFridayBoard`) | Working | `frontend/src/components/FunFridayBoard.tsx` | `test_fun_friday_next_vs_past_history` |
| `/fun-friday` details + `.ics` + past list | Working | `frontend/src/pages/FunFridayPage.tsx` | `test_fun_friday_next_vs_past_history`, `npm run build` |
| Snack Catch game (`/play`) + leaderboard | Working | `frontend/src/pages/SnackCatchPage.tsx`, `frontend/src/game/*` | `test_game_score_validation_and_personal_best`, `test_week_start_monday_boundary` |
| Web Push (VAPID) + audience resolution | Working | `backend/app/push.py`, `backend/app/main.py` | `test_push_subscribe_validation_and_latest_announcement`, `test_push_audience_resolution` |
| On-screen notification overlay + SW | Working | `frontend/src/components/NotificationOverlay.tsx`, `frontend/public/sw.js` | `npm run build` |
| WhatsApp ShareModal + placeholder link | Working | `frontend/src/components/ShareModal.tsx`, `backend/app/services.py` | `test_whatsapp_template_rendering`, `test_message_link_text_placeholder_and_validation` |
| OG preview tags & 1200×630 PNG | Working | `backend/app/main.py`, `frontend/nginx.conf` | `test_og_tags_and_preview_image` |
| Admin PIN auth + 5-attempt lockout + 401 guard | Working | `backend/app/auth.py` | `test_admin_auth_and_lockout`, `test_all_admin_routes_require_auth` |
| Scheduler idempotency & last-Friday | Working | `backend/app/services.py`, `backend/app/scheduler.py` | `test_scheduler_idempotency_and_year_end_last_friday` |
| Caddy + DuckDNS HTTPS | Not verified | `caddy/Dockerfile`, `caddy/Caddyfile`, `docker-compose.yml` | Built cleanly; live cert issuance depends on VM DNS/ports |
| Mobile/Desktop Playwright & Lighthouse | Not verified | — | Requires live browser / Playwright runner |

## Findings Table
| ID | Severity | Area | File:Line | Issue | Fix | Verification |
|---|---|---|---|---|---|---|
| F1 | P1 | Database | `backend/app/database.py:16` | SQLite lacked WAL mode and busy timeout | Enabled `PRAGMA journal_mode=WAL` and `busy_timeout=5000` | `pytest -v` |
| F2 | P1 | Security | `backend/app/main.py:192` | `GET /api/og` interpolated config without escaping | Escaped `app_url` and `close_time` with `html.escape()` | `test_og_tags_and_preview_image` |
| F3 | P1 | Ops | `scripts/backup.sh:10` | `backup.sh` fell back to `cp` | Replaced with Python `sqlite3.Connection.backup()` | `chmod +x` + syntax check |
| F4 | P1 | Ops | `scripts/restore.sh:10` | `restore.sh` did not stop backend or back up current DB | Added `./run.sh --stop` and pre-restore backup | `chmod +x` + syntax check |
| F5 | P2 | Git | `.gitignore:5` | Missing `*.db-wal`, `*.db-shm`, `*.db-journal` | Added all SQLite journal patterns | `.gitignore` |
| F6 | P2 | Docker | `.dockerignore:1` | Missing `.dockerignore` | Added `.dockerignore` excluding `.git`, `.env`, `node_modules`, `.venv` | `.dockerignore` |

## Root Cause of "No Data on Phone"
1. **Docker volume isolation**: `./run.sh` (Docker Compose) mounts a fresh `fiesta_data` volume rather than `backend/data/fiesta.db`, starting with 0 employees until seeded or copied.
2. **LAN IP change**: In local dev (`./run.sh --local`), the host IP changed (`192.168.3.54` → `192.168.1.167`), so phones hitting the old IP could not reach the API.
3. **Ruled out**: Relative `/api` paths work through Vite/nginx proxies, and CORS allows private-network origins with `allow_credentials=True`.

## Security Results
- **Admin routes**: All 17 tested `/api/admin/*` routes return `401` without a valid `fiesta_admin` cookie (`test_all_admin_routes_require_auth`).
- **Secrets hygiene**: `.env` is gitignored; `.env.example` has no real secrets.
- **Dependencies**: `npm audit` reported 2 moderate (`esbuild`/`vite` dev server) and 2 high (`react-router-dom` v6 → v7 breaking upgrade).

## Questions for Me
1. Do you want to upgrade `react-router-dom` from v6 to v7 (breaking change) to clear the 2 `npm audit` high advisories?
2. Should `scripts/backup.sh` be added to root/user `crontab` on the VM (e.g. `0 2 * * * /path/to/web_poll/scripts/backup.sh`)?

## Not Done / Risks
- **Real iPhone Web Push**: Add to Home Screen → open from Home Screen → tap Bell → **TURN ON NOTIFICATIONS** → send test from Admin.
- **Real WhatsApp Share Sheet**: Over `https://`, tap **SHARE ON WHATSAPP** in Admin → confirm QR PNG + text appear together in the native share sheet.
- **VM Push Delivery**: Verify outbound HTTPS (port 443) from the VM to `fcm.googleapis.com` and `*.push.apple.com`.
