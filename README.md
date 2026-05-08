# 📡 FPDHIS2 Learning Hub
**DHIS2 Bangladesh Family Planning — Online Learning Platform**
Supported by UNFPA · Ministry of Health & Family Welfare

---

## 🏗 Architecture

```
Browser ──► Node.js/Express (port 3000)
                  │
                  ├── Public Routes  (no auth)  → index.html
                  ├── Admin Routes   (session)  → admin.html
                  ├── File Uploads               → /public/uploads/
                  └── PostgreSQL DB             → resources, categories, sessions
```

---

## 🚀 Deployment on Your Tomcat Server

### 1. Prerequisites

```bash
# Install Node.js (if not already installed)
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo bash -
sudo apt-get install -y nodejs

# Verify
node --version   # should be v18+
npm --version
```

### 2. Copy Files to Server

```bash
# Upload the learning-hub folder to your server, e.g.:
scp -r learning-hub/ user@114.130.119.138:/opt/learning-hub

# OR clone from your repo:
cd /opt
git clone <your-repo> learning-hub
```

### 3. Install Dependencies

```bash
cd /opt/learning-hub
npm install
```

### 4. Configure Environment

```bash
cp .env.example .env
nano .env
```

Edit `.env` with your actual values:

```env
PORT=3000
DB_HOST=localhost
DB_PORT=5432
DB_NAME=fpdhis2_learning      # your new DB name (or existing)
DB_USER=postgres
DB_PASSWORD=YOUR_REAL_PASSWORD
SESSION_SECRET=a_very_long_random_string_here
ADMIN_USERNAME=admin
ADMIN_PASSWORD=YourSecurePassword123!
UPLOAD_DIR=/opt/learning-hub/public/uploads
MAX_FILE_SIZE_MB=500
APP_URL=http://114.130.119.138:3000
```

### 5. Create PostgreSQL Database

```bash
# Connect to PostgreSQL
sudo -u postgres psql

# Create database
CREATE DATABASE fpdhis2_learning;
\q

# Run the schema
psql -U postgres -d fpdhis2_learning -f /opt/learning-hub/db/schema.sql
```

### 6. Create Admin Account

```bash
cd /opt/learning-hub
node db/seed-admin.js
```

Output:
```
✅  Admin "admin" created successfully.
    Username: admin
    Password: YourSecurePassword123!
    ⚠️  Change this password after first login!
```

### 7. Start the Server

```bash
# Test run
node server.js

# You should see:
# ✅  DB connected: 2026-01-01T...
# 🚀  FPDHIS2 Learning Hub running at http://localhost:3000
```

### 8. Run as a Service (systemd) — Recommended for Production

```bash
sudo nano /etc/systemd/system/learning-hub.service
```

Paste:
```ini
[Unit]
Description=FPDHIS2 Learning Hub
After=network.target postgresql.service

[Service]
Type=simple
User=www-data
WorkingDirectory=/opt/learning-hub
ExecStart=/usr/bin/node server.js
Restart=always
RestartSec=10
Environment=NODE_ENV=production

[Install]
WantedBy=multi-user.target
```

Then:
```bash
sudo systemctl daemon-reload
sudo systemctl enable learning-hub
sudo systemctl start learning-hub
sudo systemctl status learning-hub
```

### 9. Proxy Through Tomcat (Optional)

If you want the Learning Hub accessible at `http://114.130.119.138:8080/learning`
alongside your DHIS2 instance, add to Tomcat's `conf/server.xml` or use
Apache HTTPD as a reverse proxy:

**Apache HTTPD reverse proxy (add to httpd.conf or a virtual host):**

```apache
ProxyPass        /learning  http://localhost:3000
ProxyPassReverse /learning  http://localhost:3000
```

**OR — keep it on its own port (simplest):**

Just access it at: `http://114.130.119.138:3000`

Make sure port 3000 is open in your firewall:
```bash
sudo ufw allow 3000/tcp
```

---

## 🔐 Access Points

| URL | Description |
|-----|-------------|
| `http://114.130.119.138:3000/` | 🌍 Public learning hub (no login) |
| `http://114.130.119.138:3000/admin` | 🔐 Admin dashboard |
| `http://114.130.119.138:3000/admin/login` | Admin login page |

---

## 📁 Project Structure

```
learning-hub/
├── server.js                  # Main Express server
├── package.json
├── .env.example               # Config template
├── db/
│   ├── pool.js                # PostgreSQL connection
│   ├── schema.sql             # Database schema (run once)
│   └── seed-admin.js          # Create first admin account
├── middleware/
│   └── auth.js                # Session authentication
├── routes/
│   ├── public.js              # Public API (no auth)
│   └── admin.js               # Admin API (auth required)
└── public/
    ├── index.html             # 🌍 Public viewer page
    ├── admin-login.html       # 🔐 Login page
    ├── admin.html             # 🔐 Admin dashboard
    └── uploads/               # Uploaded files stored here
```

---

## 🎯 Features

### Public (Anyone)
- ✅ Browse all published resources
- ✅ Filter by type (Video / Slides / Audio / PDF / Text)
- ✅ Filter by module/category
- ✅ Full-text search
- ✅ Stream videos & audio in browser
- ✅ View PDFs inline
- ✅ Read text files
- ✅ Download any file

### Admin Only
- ✅ Secure session login
- ✅ Upload files up to 500 MB
- ✅ Set title, description, module
- ✅ Publish or save as draft
- ✅ Manage (publish/unpublish/delete) all resources
- ✅ Dashboard with stats (views, storage, counts)
- ✅ Change admin password

---

## 🔧 Troubleshooting

**DB connection fails:**
```bash
# Check PostgreSQL is running
sudo systemctl status postgresql

# Check DB credentials in .env
psql -U postgres -d fpdhis2_learning -c "SELECT 1"
```

**Port already in use:**
```bash
# Change PORT in .env or kill the process
sudo lsof -i :3000
sudo kill -9 <PID>
```

**Uploads failing:**
```bash
# Check upload directory permissions
sudo chown -R www-data:www-data /opt/learning-hub/public/uploads
sudo chmod -R 755 /opt/learning-hub/public/uploads
```

**Large file uploads failing:**
- Increase `MAX_FILE_SIZE_MB` in `.env`
- Also check nginx/Apache proxy buffer settings if proxied

---

## 📞 Support

Platform built for UNFPA Bangladesh Family Planning Programme.
For technical issues, contact your system administrator.
