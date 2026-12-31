# Running Contract Manager as a Windows LAN Server (Native Node.js + PostgreSQL)

This setup runs the entire web application as a **single native Windows server** (no Docker, no Nginx) backed by **PostgreSQL 18**, so every computer, tablet, or phone on your office network can open it in a browser.

---

## Easiest Method: Single-File Offline Installer (`ContractManagerServer_Setup.exe`)

Copy **`ContractManagerServer_Setup.exe`** (in the project root) onto any Windows 10/11 (64-bit) PC on your network and double-click it — **no Node.js, no PostgreSQL installer, and no internet connection required!**

### What It Installs & Includes
- **Bundled Node.js 22** + **Portable PostgreSQL 18** (runs cleanly on local port `5433` with zero conflicts), **plus** an option during setup or in Settings to connect to an **existing/external PostgreSQL** server.
- **Server Control Panel (`ContractManagerServerControl.exe`)** with Desktop & Start Menu shortcuts and **English / Kurdish Sorani (`کوردی`)** switcher:
  - **Turn Server ON / OFF / Restart** with live PostgreSQL & API health badges.
  - **LAN Status & QR Code:** Live clickable LAN URL(s), Copy/Open buttons, and scannable QR code for office Wi-Fi phones/tablets.
  - **One-Click Server Guardrails:** Checks Windows Firewall, Public vs. Private network profile, Windows Sleep timeout (with 1-click Fix buttons), and Static vs. DHCP IP indicator.
  - **System Tray Protection:** Closing (`X`) minimizes to the tray near the clock so staff are never disconnected by mistake.
  - **Auto-Start on Windows Boot:** Runs in the background even before anyone logs in.
  - **One-Click Backup & Restore:** Dumps PostgreSQL (`pg_dump`) + templates/fonts/assets/archive to any folder or USB drive.
  - **Live Logs Viewer:** Inspect `server.log` and `postgres.log` directly from the UI.
- **Clean Uninstaller** registered in Windows Add/Remove Programs (preserves your database and uploaded files unless you explicitly choose to delete them).

### Rebuilding the Installer After Code Changes
```powershell
powershell -ExecutionPolicy Bypass -File "web-app\lan-installer\build_server_installer.ps1"
```

---

## Alternative: PowerShell Setup Script (When Using Already-Installed Node & PostgreSQL)

If you prefer running directly from the source folder without the `.exe` installer:

1. Open **PowerShell as Administrator**.
2. Run:
   ```powershell
   cd "C:\Users\Aura Store\Desktop\Contract\web-app\lan-server"
   powershell -ExecutionPolicy Bypass -File .\setup-lan-server.ps1
   ```
   *(Optional: pass `-Port 80` if you want staff to open `http://192.168.x.x` without typing `:8000`.)*

3. The script automatically:
   - Creates the PostgreSQL user (`contracts_user`) and database (`contracts`) and grants `public` schema permissions.
   - Generates a secure `JWT_SECRET` and writes `web-app\backend\.env`.
   - Builds both the React frontend and Express backend.
   - Adds the Windows Firewall rule for your local network (`Private,Domain`).
   - Optionally registers a **Windows Startup Task** (`ContractManagerLANServer`) so the server starts automatically whenever the PC boots (even before anyone logs in) and logs to `web-app\backend\data\server.log`.

---

## Make the Server IP Permanent (Static IP)

So staff can bookmark one address that never changes after a router reboot:
- **Best method:** In your office router's admin page, add a **DHCP Reservation** tying this PC's MAC address to a fixed IP (for example `192.168.1.50`).
- **Or on Windows:** **Settings → Network & internet → Ethernet / Wi-Fi → IP assignment → Edit → Manual (IPv4)**.
- Prefer **Ethernet** over Wi-Fi on the server PC if possible, and disable Windows Sleep (**Settings → System → Power → Put my device to sleep = Never**).

---

## Accessing from Other PCs on the Network

Open Chrome or Edge on any PC connected to the same office network and visit:
- `http://<SERVER-IP>:8000` (e.g. `http://192.168.1.50:8000`)
- Or `http://<SERVER-PC-NAME>:8000`

### First-Time Setup / Importing Existing Data
1. Create your first Admin account (save the one-time Recovery Code).
2. *(Optional)* Go to **Settings → General, Migration & Backup** to upload your desktop backup `.zip` or `contracts.db` to import existing employees, templates, contracts, and users into PostgreSQL.

---

## Daily Management Commands

- **Run manually (foreground window):** Double-click `web-app\lan-server\start-lan-server.bat`
- **Check background server status / logs:**
  ```powershell
  Get-ScheduledTask -TaskName ContractManagerLANServer | Select-Object TaskName,State
  Get-Content "web-app\backend\data\server.log" -Tail 50
  Invoke-RestMethod http://localhost:8000/api/health
  ```
- **Restart background server (Admin PowerShell):**
  ```powershell
  Stop-ScheduledTask -TaskName ContractManagerLANServer
  Start-ScheduledTask -TaskName ContractManagerLANServer
  ```
- **Backup PostgreSQL + uploaded files:**
  ```powershell
  powershell -ExecutionPolicy Bypass -File "web-app\lan-server\backup-postgres.ps1"
  ```
  *(You can also download a full portable `.zip` backup anytime from **Settings → Backup** inside the web app.)*
- **Remove startup task & firewall rule (Admin PowerShell):**
  ```powershell
  powershell -ExecutionPolicy Bypass -File "web-app\lan-server\uninstall-lan-server.ps1"
  ```
