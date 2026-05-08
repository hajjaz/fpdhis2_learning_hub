// routes/public.js
// All public routes – no authentication required

const express = require('express');
const router  = express.Router();
const pool    = require('../db/pool');

// ─── GET / – Public learning hub page ───────────────────────
router.get('/', (req, res) => {
  res.sendFile('index.html', { root: './public' });
});

// ─── GET /api/resources – List published resources ───────────
router.get('/api/resources', async (req, res) => {
  try {
    const { type, category, search, limit = 100, offset = 0 } = req.query;

    let where = ['r.is_published = TRUE'];
    const params = [];
    let p = 1;

    if (type && type !== 'all') {
      where.push(`r.type = $${p++}`);
      params.push(type);
    }
    if (category && category !== 'all') {
      where.push(`c.slug = $${p++}`);
      params.push(category);
    }
    if (search) {
      where.push(`(r.title ILIKE $${p} OR r.description ILIKE $${p})`);
      params.push(`%${search}%`);
      p++;
    }

    const whereClause = where.length ? 'WHERE ' + where.join(' AND ') : '';

    const sql = `
      SELECT
        r.id, r.title, r.description, r.type,
        r.original_name, r.mime_type, r.file_size,
        r.view_count, r.created_at,
        c.name  AS category_name,
        c.slug  AS category_slug,
        c.icon  AS category_icon
      FROM resources r
      LEFT JOIN categories c ON c.id = r.category_id
      ${whereClause}
      ORDER BY r.created_at DESC
      LIMIT $${p} OFFSET $${p+1}
    `;
    params.push(parseInt(limit), parseInt(offset));

    const result = await pool.query(sql, params);

    // Count
    const countSql = `
      SELECT COUNT(*) FROM resources r
      LEFT JOIN categories c ON c.id = r.category_id
      ${whereClause}
    `;
    const countResult = await pool.query(countSql, params.slice(0, -2));

    res.json({
      total:     parseInt(countResult.rows[0].count),
      resources: result.rows,
    });
  } catch (err) {
    console.error('GET /api/resources error:', err);
    res.status(500).json({ error: 'Failed to load resources.' });
  }
});

// ─── GET /api/categories – List categories ───────────────────
router.get('/api/categories', async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT c.id, c.name, c.slug, c.icon,
             COUNT(r.id) FILTER (WHERE r.is_published) AS resource_count
      FROM categories c
      LEFT JOIN resources r ON r.category_id = c.id
      GROUP BY c.id
      ORDER BY c.sort_order, c.name
    `);
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: 'Failed to load categories.' });
  }
});

// ─── GET /api/resources/:id/stream – Stream/serve a file ─────
router.get('/api/resources/:id/stream', async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT * FROM resources WHERE id=$1 AND is_published=TRUE',
      [req.params.id]
    );
    if (!result.rows.length) return res.status(404).send('Not found');

    const r = result.rows[0];

    // Increment view count (fire and forget)
    pool.query('UPDATE resources SET view_count = view_count + 1 WHERE id=$1', [r.id]);

    const path = require('path');
    const fs   = require('fs');
    const filePath = path.join(process.env.UPLOAD_DIR || './public/uploads', r.stored_name);

    if (!fs.existsSync(filePath)) return res.status(404).send('File not found on disk');

    const stat = fs.statSync(filePath);
    const fileSize = stat.size;
    const range    = req.headers.range;

    // Range support for video/audio streaming
    if (range && (r.type === 'video' || r.type === 'audio')) {
      const parts = range.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10);
      const end   = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
      const chunkSize = end - start + 1;
      const stream = fs.createReadStream(filePath, { start, end });
      res.writeHead(206, {
        'Content-Range':  `bytes ${start}-${end}/${fileSize}`,
        'Accept-Ranges':  'bytes',
        'Content-Length': chunkSize,
        'Content-Type':   r.mime_type || 'application/octet-stream',
      });
      stream.pipe(res);
    } else {
      res.writeHead(200, {
        'Content-Length':      fileSize,
        'Content-Type':        r.mime_type || 'application/octet-stream',
        'Content-Disposition': `inline; filename="${encodeURIComponent(r.original_name)}"`,
        'Accept-Ranges':       'bytes',
      });
      fs.createReadStream(filePath).pipe(res);
    }
  } catch (err) {
    console.error('Stream error:', err);
    res.status(500).send('Stream error');
  }
});

// ─── GET /api/resources/:id/download – Force download ────────
router.get('/api/resources/:id/download', async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT * FROM resources WHERE id=$1 AND is_published=TRUE',
      [req.params.id]
    );
    if (!result.rows.length) return res.status(404).send('Not found');

    const r        = result.rows[0];
    const path     = require('path');
    const filePath = path.join(process.env.UPLOAD_DIR || './public/uploads', r.stored_name);

    pool.query('UPDATE resources SET view_count = view_count + 1 WHERE id=$1', [r.id]);
    res.download(filePath, r.original_name);
  } catch (err) {
    res.status(500).send('Download error');
  }
});

module.exports = router;
