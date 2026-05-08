// server.js – FPDHIS2 Learning Hub main server
require('dotenv').config();

const express      = require('express');
const session      = require('express-session');
const pgSession    = require('connect-pg-simple')(session);
const fileUpload   = require('express-fileupload');
const path         = require('path');
const fs           = require('fs');
const pool         = require('./db/pool');

const publicRoutes = require('./routes/public');
const adminRoutes  = require('./routes/admin');

const app  = express();
const PORT = process.env.PORT || 3000;

// ─── Ensure upload directory exists ──────────────────────────
const uploadDir = process.env.UPLOAD_DIR || './public/uploads';
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

// ─── Middleware ───────────────────────────────────────────────
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// File upload
app.use(fileUpload({
  limits:       { fileSize: parseInt(process.env.MAX_FILE_SIZE_MB || '500') * 1024 * 1024 },
  abortOnLimit: true,
  useTempFiles: true,
  tempFileDir:  '/tmp/',
}));

// Sessions stored in PostgreSQL
app.use(session({
  store: new pgSession({
    pool,
    tableName: 'session',
    createTableIfMissing: true,
  }),
  secret:            process.env.SESSION_SECRET || 'change_this_secret',
  resave:            false,
  saveUninitialized: false,
  cookie: {
    maxAge:   8 * 60 * 60 * 1000, // 8 hours
    httpOnly: true,
    secure:   process.env.NODE_ENV === 'production' && process.env.HTTPS === 'true',
    sameSite: 'lax',
  },
}));

// Static files (uploads are served publicly)
app.use(express.static(path.join(__dirname, 'public')));

// ─── Routes ──────────────────────────────────────────────────
app.use('/admin', adminRoutes);
app.use('/',      publicRoutes);

// ─── 404 fallback ────────────────────────────────────────────
app.use((req, res) => {
  res.status(404).send(`
    <html><body style="background:#08131e;color:#fff;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;flex-direction:column;gap:12px">
      <div style="font-size:60px">📭</div>
      <h2>Page not found</h2>
      <a href="/" style="color:#00b4a6">← Back to Learning Hub</a>
    </body></html>
  `);
});

// ─── Error handler ────────────────────────────────────────────
app.use((err, req, res, next) => {
  console.error('Server error:', err);
  res.status(500).json({ error: 'Internal server error.' });
});

// ─── Start ────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`\n🚀  FPDHIS2 Learning Hub running at http://localhost:${PORT}`);
  console.log(`📚  Public view : http://localhost:${PORT}/`);
  console.log(`🔐  Admin panel : http://localhost:${PORT}/admin`);
  console.log(`\n    Server IP   : ${process.env.APP_URL || 'http://114.130.119.138:' + PORT}\n`);
});

module.exports = app;
