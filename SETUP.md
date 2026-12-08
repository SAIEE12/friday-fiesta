# Fiesta. — New Machine Setup & Installation Guide

Complete guide to install, configure, and run **Fiesta.** on a fresh Linux/macOS/Windows machine.

---

## 1. Prerequisites
- **Git**
- **Option A (Local Dev)**:
  - Python **3.10+** (`python3`, `python3-venv`)
  - Node.js **20+** & `npm`
- **Option B (Production VM with HTTPS)**:
  - Docker & Docker Compose (`docker compose version`)

---

## 2. Clone & Configure `.env`
```bash
git clone <your-repo-url> web_poll
cd web_poll
cp .env.example .env
```

Edit `.env`:
- `ADMIN_PIN`: 4–6 digit admin PIN (default `123456`).
- `JWT_SECRET`: generate a random secret:
  ```bash
  openssl rand -hex 32
  ```
- `PUBLIC_APP_URL`:
  - Local dev: `http://<YOUR_LAN_IP>:5173` (find IP with `./scripts/show-lan-url.sh` or `hostname -I`).
  - Production VM: `https://<your-domain>` (e.g. `https://bitsilica-fiesta.duckdns.org`).
- **Optional (Web Push Notifications)**:
  Generate VAPID keys after installing backend dependencies:
  ```bash
  backend/.venv/bin/python scripts/generate_vapid.py
  ```
  Paste `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` into `.env`, and set `VAPID_SUBJECT=mailto:admin@yourcompany.com`.

---

## 3. Option A — Run Locally (Development / Office Wi-Fi)
1. Open firewall ports (Linux `ufw`):
   ```bash
   sudo ufw allow 5173/tcp && sudo ufw allow 8000/tcp
   ```
2. Start both backend & frontend with one command:
   ```bash
   ./run.sh --local
   ```
   This automatically:
   - Creates `backend/.venv` and installs `backend/requirements.txt`
   - Seeds the SQLite database (`backend/data/fiesta.db`)
   - Installs `frontend/node_modules`
   - Starts FastAPI (`0.0.0.0:8000`) and Vite (`0.0.0.0:5173`)
   - Prints your LAN URL for phones.
3. Stop anytime with:
   ```bash
   ./run.sh --stop
   ```

---

## 4. Option B — Run on a Production VM (Docker + Automatic HTTPS)
1. Point your DuckDNS subdomain (`DOMAIN` in `.env`) to your VM's IP and set `DUCKDNS_TOKEN` in `.env`.
2. Open ports `80` and `443`:
   ```bash
   sudo ufw allow 80,443/tcp
   ```
3. Build and start all containers (Backend, Frontend, Caddy):
   ```bash
   ./run.sh
   ```
   *(Or `docker compose up -d --build`)*
4. Seed sample engineers (optional):
   ```bash
   docker compose exec backend python -m app.seed
   ```
5. Check Caddy TLS certificate logs:
   ```bash
   docker compose logs -f caddy
   ```

---

## 5. Run Tests
```bash
cd backend
PYTHONPATH=. .venv/bin/pytest -v
```
