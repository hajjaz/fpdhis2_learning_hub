// db/pool.js – PostgreSQL connection pool
const { Pool } = require('pg');
require('dotenv').config();

const pool = new Pool({
  host:     process.env.DB_HOST     || 'localhost',
  port:     parseInt(process.env.DB_PORT || '5432'),
  database: process.env.DB_NAME     || 'fpdhis2_learning',
  user:     process.env.DB_USER     || 'postgres',
  password: process.env.DB_PASSWORD || '',
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
});

pool.on('error', (err) => {
  console.error('Unexpected DB pool error:', err);
});

// Test connection on startup
pool.query('SELECT NOW()', (err, res) => {
  if (err) console.error('❌  DB connection failed:', err.message);
  else     console.log('✅  DB connected:', res.rows[0].now);
});

module.exports = pool;
