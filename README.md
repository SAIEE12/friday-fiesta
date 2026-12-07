# Fiesta. — Office Friday Snacks Poll & Fun Friday Manager

Bold, color-block bento web app for automating weekly Friday snacks polls (Veg / Non-Veg / Not coming) and monthly Fun Friday conductor selection.

## Local Development

### 1. Backend (FastAPI + SQLite + APScheduler)
```bash
cd backend
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
PYTHONPATH=. .venv/bin/python -m app.seed
PYTHONPATH=. .venv/bin/uvicorn app.main:app --reload --port 8000
```

### 2. Frontend (React + Vite + Tailwind)
```bash
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173` (user poll) or `http://localhost:5173/admin` (admin PIN, default `1234`).

### 3. Run Tests
```bash
cd backend
PYTHONPATH=. .venv/bin/pytest -v
```

## VM Deployment (Docker Compose)
1. Copy `.env.example` to `.env` and update `ADMIN_PIN`, `JWT_SECRET`, and `PUBLIC_APP_URL`.
2. Run:
   ```bash
   docker compose up -d --build
   ```
3. Seed sample engineers (optional):
   ```bash
   docker compose exec backend python -m app.seed
   ```

## Operations
- **Change Admin PIN**: Log in at `/admin`, open **Settings**, and enter a new 4–6 digit PIN.
- **Back up the Database**:
  ```bash
  docker compose cp backend:/app/data/fiesta.db ./fiesta-backup.db
  ```

## Check the preview
Test the Open Graph tags and preview image with:
```bash
curl -A "WhatsApp/2.23.20" https://fiesta.company.local/
```
> Note: WhatsApp builds the link preview on the sender's phone, so the phone must be able to reach `PUBLIC_APP_URL`. Previews for plain `http://` or raw-IP links are not guaranteed.
- Veg snack photo: Unsplash (free license, optimized to WebP).
- Non-veg snack photo: Unsplash (free license, optimized to WebP).

## Troubleshooting (Mobile / LAN Access)
- **Same Wi-Fi network required**: Your phone and the computer running Fiesta must be on the same Wi-Fi network.
- **Turn off VPN / Private DNS on your phone**: Mobile VPNs or strict Private DNS can block local `192.168.x.x` / `10.x.x.x` traffic.
- **Guest / office Wi-Fi client isolation**: Some office or guest Wi-Fi networks block device-to-device traffic. Use a standard LAN/Wi-Fi or deploy on the company VM.
- **Find your LAN IP**: Run `./scripts/show-lan-url.sh` (or `hostname -I` on Linux, `ipconfig` on Windows) and set `PUBLIC_APP_URL=http://<YOUR_LAN_IP>:5173` in `.env` (or click **Detect my network address** in **Admin → Settings**).
- **Open firewall ports** (if needed):
  - Linux (`ufw`): `sudo ufw allow 5173/tcp && sudo ufw allow 8000/tcp`
  - Windows (Admin PowerShell): `netsh advfirewall firewall add rule name="Fiesta" dir=in action=allow protocol=TCP localport=5173,8000`
