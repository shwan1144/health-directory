# Deploying Contract Manager on Dokploy (Docker Compose)

This web app is designed for **zero-server-PDF-load** multi-user operation using:
- **PostgreSQL 16** (atomic yearly sequence numbers, multi-user safe)
- **Node.js 22 + Express (TypeScript)** API + lightweight `.docx` XML engine
- **React + Tailwind CSS RTL (Calibri / Carlito / Noto Sans Arabic)** served via Nginx

---

## 1. Local Testing on Windows (No Docker Required)

1. Start the backend (uses built-in Node 22 SQLite automatically when `DATABASE_URL` is unset):
   ```powershell
   cd web-app\backend
   npm run dev
   ```
2. Start the frontend in a second terminal:
   ```powershell
   cd web-app\frontend
   npm run dev
   ```
3. Open **http://localhost:5173** in Chrome or Edge.
4. Create your first Admin account (save the one-time Recovery Code!).
5. *(Optional)* Go to **Settings → General, Migration & Backup** and upload your desktop `contracts.db` (or desktop Backup `.zip`) to import all employees, variables, templates, contracts, and user accounts immediately!

---

## 2. Deploy to Your Server with Dokploy

1. Push the `web-app/` folder to a Git repository (GitHub / GitLab / Gitea), **or** upload it in Dokploy.
2. In **Dokploy**, create a new **Compose** service:
   - **Source:** Your Git repo, with Compose Path set to `docker-compose.yml` (or `web-app/docker-compose.yml` if pushing the whole repo).
3. Open the **Environment** tab in Dokploy and paste (replace with strong random secrets):
   ```env
   POSTGRES_DB=contracts
   POSTGRES_USER=contracts_user
   POSTGRES_PASSWORD=YOUR_STRONG_DB_PASSWORD
   JWT_SECRET=YOUR_LONG_RANDOM_JWT_SECRET
   COOKIE_SECURE=true
   CORS_ORIGIN=https://contracts.yourdomain.com
   ```
4. Open the **Domains** tab in Dokploy:
   - **Service Name:** `frontend`
   - **Container Port:** `80`
   - **Host:** `contracts.yourdomain.com`
   - **HTTPS:** Enabled (Let's Encrypt)
5. Click **Deploy**.
6. Visit `https://contracts.yourdomain.com`:
   - Create your Admin account.
   - Go to **Settings → General, Migration & Backup** → upload your desktop Backup ZIP (or `contracts.db`) to migrate all existing data into PostgreSQL.
   - Go to **Settings → Templates (Hybrid)** → upload your `.docx` template if not already inside the backup ZIP, adjust spacing in the Visual A4 Editor if needed, and click **Test A4 Preview**.

---

## 3. Fonts (Calibri)
- On Windows staff PCs, **Calibri** renders natively.
- On Mac/Linux/mobile browsers, **Carlito** (Google's exact metric-compatible Calibri replacement) + **Noto Sans Arabic** load automatically.
- You can also upload any custom `.ttf` font (e.g., `calibri.ttf`, `Rudaw.ttf`, `Unikurd.ttf`) in **Settings → General → Upload Custom Font**.
