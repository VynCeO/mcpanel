# ⛏️ MCPanel — Minecraft Hosting Control Panel

Panel kontrol hosting Minecraft berbasis web, terintegrasi langsung dengan **Proxmox VE** via REST API dan SSH.

---

## ✨ Fitur

| Fitur | Keterangan |
|---|---|
| 🎮 Start / Stop / Restart | Kontrol VM Proxmox + proses Minecraft via SSH |
| 📊 Monitor Resource | CPU, RAM, Disk real-time dari Proxmox API |
| 📈 Grafik History | Chart CPU & RAM per jam / hari / minggu |
| 🖥️ Console Live | Log Minecraft streaming via WebSocket + kirim command |
| 📁 File Manager | Browse, edit, upload, hapus file di server |
| 💾 Backup & Restore | Manual + auto backup jam 03:00 WIB, download via browser |
| 👥 Multi-user | Role admin & user, manajemen akses per server |
| 🔒 JWT Auth | Login aman dengan token expire |

---

## 🏗️ Arsitektur

```
Browser (React)
     │
     ├── HTTP REST ──→ Node.js/Express Backend
     └── WebSocket ──→  ├── Proxmox VE API  (start/stop VM, metrics)
                        └── SSH (node-ssh)   (console, files, backup)
                                    │
                              Proxmox Host
                            ┌──────┴──────┐
                          LXC #1       LXC #N
                        (Minecraft A) (Minecraft B)
```

---

## 🚀 Instalasi Cepat

### Metode 1: Script otomatis
```bash
git clone <repo-url> mcpanel
cd mcpanel
bash install.sh
```

### Metode 2: Manual

**Persyaratan:** Node.js 18+, npm

```bash
# 1. Salin dan edit konfigurasi
cp .env.example .env
nano .env   # isi PROXMOX_HOST, PROXMOX_PASSWORD, dll

# 2. Install & jalankan backend
cd backend
cp ../.env .env
npm install
npm start   # berjalan di port 3001

# 3. Install & jalankan frontend (terminal baru)
cd frontend
npm install
npm start   # berjalan di port 3000
```

### Metode 3: Docker Compose
```bash
cp .env.example .env
nano .env
docker-compose up -d
```

---

## ⚙️ Konfigurasi (.env)

| Variabel | Wajib | Keterangan |
|---|---|---|
| `JWT_SECRET` | ✅ | String acak minimal 32 karakter |
| `PROXMOX_HOST` | ✅ | IP server Proxmox (misal: `192.168.1.100`) |
| `PROXMOX_PASSWORD` | ✅ | Password user Proxmox |
| `PROXMOX_USER` | | Default: `root@pam` |
| `PROXMOX_NODE` | | Default: `pve` |
| `PROXMOX_VERIFY_SSL` | | `false` untuk self-signed cert (lab) |
| `ADMIN_USERNAME` | | Default: `admin` |
| `ADMIN_PASSWORD` | | Default: `admin123` (wajib ganti!) |
| `BACKUP_MAX_KEEP` | | Jumlah backup max per server (default: 10) |

---

## 🖥️ Persiapan VM/LXC Minecraft

Setiap VM/LXC Minecraft perlu memenuhi syarat:

### 1. SSH aktif & bisa diakses dari server MCPanel
```bash
# Di dalam LXC/VM Minecraft
apt install openssh-server -y
systemctl enable --now ssh
```

### 2. Java terinstall
```bash
apt install openjdk-21-jre-headless -y
```

### 3. Screen terinstall (untuk console)
```bash
apt install screen -y
```

### 4. Struktur direktori Minecraft
```
/opt/minecraft/
├── server.jar          ← file server utama
├── server.properties
├── eula.txt            ← isi eula=true
├── logs/
│   └── latest.log
└── world/
```

### 5. SSH key (opsional, lebih aman dari password)
```bash
# Di server MCPanel
ssh-keygen -t ed25519 -f ~/.ssh/mcpanel_key -N ""
ssh-copy-id -i ~/.ssh/mcpanel_key.pub root@<IP_LXC>
```
Lalu isi `ssh_key_path` = `/root/.ssh/mcpanel_key` saat tambah server.

---

## 🎮 Cara Tambah Server Minecraft

1. Buka MCPanel → **Servers** → **Tambah Server**
2. Isi form:
   - **VMID**: ID VM/LXC di Proxmox (lihat di Proxmox UI)
   - **Tipe VM**: `LXC` (disarankan) atau `QEMU`
   - **IP Address**: IP internal VM/LXC
   - **SSH Key Path**: path ke private key (jika pakai key)
   - **Direktori Minecraft**: lokasi server.jar (default `/opt/minecraft`)
3. Klik **Tambah**

---

## 📡 API Endpoints

| Method | Endpoint | Keterangan |
|---|---|---|
| POST | `/api/auth/login` | Login |
| GET | `/api/auth/me` | Info user saat ini |
| GET | `/api/servers` | List semua server |
| POST | `/api/servers/:id/start` | Start VM + Minecraft |
| POST | `/api/servers/:id/stop` | Stop Minecraft + VM |
| POST | `/api/servers/:id/restart` | Restart Minecraft |
| GET | `/api/servers/:id/status` | Status VM & Minecraft |
| GET | `/api/servers/:id/metrics` | Data resource (RRD) |
| GET | `/api/servers/:id/logs` | Log terbaru |
| POST | `/api/servers/:id/command` | Kirim command ke console |
| GET | `/api/files/:id/list` | List file di server |
| GET | `/api/files/:id/read` | Baca isi file |
| PUT | `/api/files/:id/write` | Simpan file |
| POST | `/api/files/:id/upload` | Upload file |
| GET | `/api/backups/:id` | List backup |
| POST | `/api/backups/:id` | Buat backup manual |
| GET | `/api/proxmox/status` | Status node Proxmox |

---

## 🔌 WebSocket Events

Koneksi: `ws://host:3001/ws`

| Event (kirim) | Payload | Keterangan |
|---|---|---|
| `auth` | `{ token }` | Autentikasi WS |
| `subscribe_console` | `{ serverId }` | Mulai terima log live |
| `subscribe_resources` | `{ serverId }` | Terima update resource |
| `console_command` | `{ serverId, command }` | Kirim command MC |
| `unsubscribe` | `{ channel }` | Berhenti subscribe |

| Event (terima) | Keterangan |
|---|---|
| `console_history` | Log 50 baris terakhir |
| `console_line` | Baris log baru (live) |
| `resource_update` | Update CPU/RAM/Disk |

---

## 🗓️ Jadwal Otomatis

| Job | Waktu | Keterangan |
|---|---|---|
| Auto Backup | Setiap hari 03:00 WIB | Backup semua server aktif |
| Cleanup Backup | Setiap Minggu 04:00 WIB | Hapus backup > BACKUP_MAX_KEEP |

---

## 🔧 Troubleshooting

**Q: Tidak bisa connect ke Proxmox**
- Pastikan `PROXMOX_HOST` bisa diakses dari server MCPanel
- Cek `PROXMOX_VERIFY_SSL=false` jika pakai self-signed cert
- Coba akses `https://PROXMOX_HOST:8006` dari browser

**Q: SSH gagal ke VM**
- Pastikan SSH server aktif di VM: `systemctl status ssh`
- Cek firewall: `ufw allow 22`
- Test manual: `ssh root@<IP_VM>`

**Q: Console tidak menampilkan log**
- Pastikan `screen` terinstall di VM
- Pastikan Minecraft dijalankan dengan nama screen `minecraft`
- Cek path log: `/opt/minecraft/logs/latest.log`

**Q: Backup gagal**
- Pastikan ada space disk di server MCPanel
- Cek direktori backup: `ls -la backups/`
- Lihat log backend untuk detail error

---

## 📁 Struktur Project

```
mcpanel/
├── backend/
│   ├── src/
│   │   ├── index.js          ← Entry point
│   │   ├── routes/           ← Auth, servers, backups, files, proxmox
│   │   ├── services/         ← ProxmoxService, SSHManager, WebSocketManager, CronManager
│   │   ├── middleware/        ← Auth JWT, logging
│   │   └── utils/            ← Database (SQLite), setup
│   ├── data/                 ← SQLite database
│   ├── uploads/              ← File upload sementara
│   └── backups/              ← File backup
├── frontend/
│   └── src/
│       ├── components/
│       │   ├── dashboard/    ← Login, Dashboard
│       │   ├── servers/      ← ServersPage, ServerDetail
│       │   ├── console/      ← ConsolePage (live log)
│       │   ├── files/        ← FilesPage (file manager)
│       │   ├── backup/       ← BackupsPage
│       │   └── layout/       ← Layout, Sidebar
│       ├── contexts/         ← AuthContext
│       ├── hooks/            ← useWebSocket
│       └── utils/            ← api.js (axios)
├── docker-compose.yml
├── install.sh
└── .env.example
```

---

## 📜 Lisensi

MIT License — bebas digunakan dan dimodifikasi.

---

*Dibuat dengan ⛏️ untuk komunitas Minecraft Indonesia*
