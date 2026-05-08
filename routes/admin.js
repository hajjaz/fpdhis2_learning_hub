// routes/admin.js  – Admin routes (multi-account, role-based)

const express  = require('express');
const router   = express.Router();
const bcrypt   = require('bcryptjs');
const path     = require('path');
const fs       = require('fs');
const { v4: uuidv4 } = require('uuid');
const pool     = require('../db/pool');
const { requireAdmin, requireSuperAdmin } = require('../middleware/auth');

// ── Helper: detect content type ─────────────────────────────
function detectType(mime, name) {
  const ext  = path.extname(name).toLowerCase();
  const m    = (mime || '').toLowerCase();
  if (m.startsWith('video/')  || ['.mp4','.webm','.ogg','.mov','.avi'].includes(ext)) return 'video';
  if (m.startsWith('audio/')  || ['.mp3','.wav','.ogg','.m4a','.aac','.flac'].includes(ext)) return 'audio';
  if (m === 'application/pdf' || ext === '.pdf') return 'pdf';
  if (['.ppt','.pptx'].includes(ext)) return 'ppt';
  return 'text';
}

// ════════════════════════════════════════════
//  AUTH
// ════════════════════════════════════════════

router.get('/login', (req, res) => {
  if (req.session.adminId) return res.redirect('/admin');
  res.sendFile('admin-login.html', { root: './public' });
});

router.post('/login', async (req, res) => {
  const { username, password } = req.body;
  try {
    const result = await pool.query(
      'SELECT * FROM admins WHERE username=$1 AND is_active=TRUE', [username]
    );
    const admin = result.rows[0];
    if (!admin) return res.status(401).json({ error: 'Invalid username or password.' });

    const valid = await bcrypt.compare(password, admin.password_hash);
    if (!valid) return res.status(401).json({ error: 'Invalid username or password.' });

    // Update last login
    await pool.query('UPDATE admins SET last_login=NOW() WHERE id=$1', [admin.id]);

    req.session.adminId   = admin.id;
    req.session.adminName = admin.full_name || admin.username;
    req.session.adminRole = admin.role;
    res.json({ success: true, name: req.session.adminName, role: admin.role });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Login failed. Please try again.' });
  }
});

router.post('/logout', (req, res) => {
  req.session.destroy(() => res.json({ success: true }));
});

router.get('/', requireAdmin, (req, res) => {
  res.sendFile('admin.html', { root: './public' });
});

// ════════════════════════════════════════════
//  CURRENT ADMIN PROFILE
// ════════════════════════════════════════════

router.get('/api/me', requireAdmin, async (req, res) => {
  try {
    const r = await pool.query(
      'SELECT id, username, full_name, email, role, last_login FROM admins WHERE id=$1',
      [req.session.adminId]
    );
    res.json(r.rows[0] || {});
  } catch (err) {
    res.status(500).json({ error: 'Failed.' });
  }
});

router.post('/api/change-password', requireAdmin, async (req, res) => {
  const { current_password, new_password } = req.body;
  try {
    const r    = await pool.query('SELECT * FROM admins WHERE id=$1', [req.session.adminId]);
    const admin = r.rows[0];
    const valid = await bcrypt.compare(current_password, admin.password_hash);
    if (!valid) return res.status(400).json({ error: 'Current password is incorrect.' });
    if (!new_password || new_password.length < 8)
      return res.status(400).json({ error: 'New password must be at least 8 characters.' });
    const hash = await bcrypt.hash(new_password, 12);
    await pool.query('UPDATE admins SET password_hash=$1 WHERE id=$2', [hash, req.session.adminId]);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Password change failed.' });
  }
});

// ════════════════════════════════════════════
//  ADMIN USER MANAGEMENT  (superadmin only)
// ════════════════════════════════════════════

// GET all admins
router.get('/api/admins', requireSuperAdmin, async (req, res) => {
  try {
    const r = await pool.query(`
      SELECT a.id, a.username, a.full_name, a.email, a.role,
             a.is_active, a.last_login, a.created_at,
             c.username AS created_by_name
      FROM admins a
      LEFT JOIN admins c ON c.id = a.created_by
      ORDER BY a.created_at
    `);
    res.json(r.rows);
  } catch (err) {
    res.status(500).json({ error: 'Failed to load admins.' });
  }
});

// POST create new admin
router.post('/api/admins', requireSuperAdmin, async (req, res) => {
  const { username, password, full_name, email, role } = req.body;
  if (!username || !password)
    return res.status(400).json({ error: 'Username and password are required.' });
  if (password.length < 8)
    return res.status(400).json({ error: 'Password must be at least 8 characters.' });
  const allowedRoles = ['superadmin', 'editor'];
  const safeRole = allowedRoles.includes(role) ? role : 'editor';
  try {
    const exists = await pool.query('SELECT id FROM admins WHERE username=$1', [username]);
    if (exists.rows.length) return res.status(400).json({ error: 'Username already taken.' });
    const hash = await bcrypt.hash(password, 12);
    const r = await pool.query(
      `INSERT INTO admins (username, password_hash, full_name, email, role, created_by)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING id, username, full_name, email, role, created_at`,
      [username, hash, full_name||null, email||null, safeRole, req.session.adminId]
    );
    res.json({ success: true, admin: r.rows[0] });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to create admin.' });
  }
});

// PATCH update admin (role, active status, name, email)
router.patch('/api/admins/:id', requireSuperAdmin, async (req, res) => {
  const targetId = parseInt(req.params.id);
  // Prevent superadmin from deactivating themselves
  if (targetId === req.session.adminId && req.body.is_active === false)
    return res.status(400).json({ error: 'You cannot deactivate your own account.' });
  const { full_name, email, role, is_active } = req.body;
  try {
    await pool.query(`
      UPDATE admins SET
        full_name = COALESCE($1, full_name),
        email     = COALESCE($2, email),
        role      = COALESCE($3, role),
        is_active = COALESCE($4, is_active)
      WHERE id=$5`,
      [full_name||null, email||null, role||null,
       is_active != null ? is_active : null, targetId]
    );
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Update failed.' });
  }
});

// POST reset password for another admin
router.post('/api/admins/:id/reset-password', requireSuperAdmin, async (req, res) => {
  const { new_password } = req.body;
  if (!new_password || new_password.length < 8)
    return res.status(400).json({ error: 'Password must be at least 8 characters.' });
  try {
    const hash = await bcrypt.hash(new_password, 12);
    await pool.query('UPDATE admins SET password_hash=$1 WHERE id=$2',
      [hash, parseInt(req.params.id)]);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Reset failed.' });
  }
});

// DELETE admin account
router.delete('/api/admins/:id', requireSuperAdmin, async (req, res) => {
  const targetId = parseInt(req.params.id);
  if (targetId === req.session.adminId)
    return res.status(400).json({ error: 'You cannot delete your own account.' });
  try {
    await pool.query('DELETE FROM admins WHERE id=$1', [targetId]);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Delete failed.' });
  }
});

// ════════════════════════════════════════════
//  RESOURCES API
// ════════════════════════════════════════════

router.get('/api/resources', requireAdmin, async (req, res) => {
  try {
    const r = await pool.query(`
      SELECT r.id, r.title, r.description, r.type,
             r.original_name, r.file_size, r.is_published,
             r.view_count, r.created_at,
             c.name AS category_name, c.slug AS category_slug,
             a.username AS uploaded_by_name
      FROM resources r
      LEFT JOIN categories c ON c.id = r.category_id
      LEFT JOIN admins a ON a.id = r.uploaded_by
      ORDER BY r.created_at DESC`);
    res.json(r.rows);
  } catch (err) {
    res.status(500).json({ error: 'Failed.' });
  }
});

router.get('/api/stats', requireAdmin, async (req, res) => {
  try {
    const s = await pool.query(`
      SELECT
        COUNT(*) FILTER (WHERE is_published)     AS published,
        COUNT(*) FILTER (WHERE NOT is_published) AS drafts,
        SUM(view_count)                           AS total_views,
        SUM(file_size)                            AS total_size,
        COUNT(*) FILTER (WHERE type='video')      AS videos,
        COUNT(*) FILTER (WHERE type='audio')      AS audios,
        COUNT(*) FILTER (WHERE type='pdf')        AS pdfs,
        COUNT(*) FILTER (WHERE type='ppt')        AS ppts,
        COUNT(*) FILTER (WHERE type='text')       AS texts
      FROM resources`);
    res.json(s.rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Failed.' });
  }
});

router.post('/api/upload', requireAdmin, async (req, res) => {
  try {
    if (!req.files?.file)
      return res.status(400).json({ error: 'No file uploaded.' });

    const file        = req.files.file;
    const title       = (req.body.title || '').trim();
    const description = (req.body.description || '').trim();
    const categoryId  = req.body.category_id || null;

    if (!title) return res.status(400).json({ error: 'Title is required.' });

    const maxMB = parseInt(process.env.MAX_FILE_SIZE_MB || '500');
    if (file.size > maxMB * 1024 * 1024)
      return res.status(400).json({ error: `File exceeds ${maxMB} MB limit.` });

    const ext        = path.extname(file.name).toLowerCase();
    const storedName = uuidv4() + ext;
    const uploadDir  = process.env.UPLOAD_DIR || './public/uploads';
    if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });
    await file.mv(path.join(uploadDir, storedName));

    const type = detectType(file.mimetype, file.name);
    const r = await pool.query(`
      INSERT INTO resources
        (title, description, category_id, type, original_name,
         stored_name, mime_type, file_size, uploaded_by)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
      RETURNING id, title, type, created_at`,
      [title, description||null,
       categoryId ? parseInt(categoryId) : null,
       type, file.name, storedName,
       file.mimetype, file.size, req.session.adminId]);

    res.json({ success: true, resource: r.rows[0] });
  } catch (err) {
    console.error('Upload error:', err);
    res.status(500).json({ error: 'Upload failed: ' + err.message });
  }
});

router.patch('/api/resources/:id', requireAdmin, async (req, res) => {
  const { title, description, category_id, is_published } = req.body;
  try {
    await pool.query(`
      UPDATE resources SET
        title        = COALESCE($1, title),
        description  = COALESCE($2, description),
        category_id  = COALESCE($3, category_id),
        is_published = COALESCE($4, is_published)
      WHERE id=$5`,
      [title||null, description||null,
       category_id ? parseInt(category_id) : null,
       is_published != null ? is_published : null,
       req.params.id]);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Update failed.' });
  }
});

router.delete('/api/resources/:id', requireAdmin, async (req, res) => {
  try {
    const r = await pool.query('SELECT stored_name FROM resources WHERE id=$1', [req.params.id]);
    if (!r.rows.length) return res.status(404).json({ error: 'Not found.' });
    const filePath = path.join(process.env.UPLOAD_DIR || './public/uploads', r.rows[0].stored_name);
    await pool.query('DELETE FROM resources WHERE id=$1', [req.params.id]);
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Delete failed.' });
  }
});

// ════════════════════════════════════════════
//  CATEGORIES API
// ════════════════════════════════════════════

router.get('/api/categories', requireAdmin, async (req, res) => {
  try {
    const r = await pool.query('SELECT * FROM categories ORDER BY sort_order, name');
    res.json(r.rows);
  } catch (err) {
    res.status(500).json({ error: 'Failed.' });
  }
});

router.post('/api/categories', requireAdmin, async (req, res) => {
  const { name, icon } = req.body;
  if (!name) return res.status(400).json({ error: 'Name required.' });
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  try {
    const r = await pool.query(
      'INSERT INTO categories (name, slug, icon) VALUES ($1,$2,$3) RETURNING *',
      [name, slug, icon || '📁']);
    res.json(r.rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Failed to create category.' });
  }
});

router.delete('/api/categories/:id', requireSuperAdmin, async (req, res) => {
  try {
    await pool.query('DELETE FROM categories WHERE id=$1', [req.params.id]);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed.' });
  }
});

module.exports = router;
