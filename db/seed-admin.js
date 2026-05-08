// db/seed-admin.js
// Run ONCE on first deployment to create the superadmin account.
// node db/seed-admin.js

require('dotenv').config();
const bcrypt = require('bcryptjs');
const pool   = require('./pool');

async function seedAdmin() {
  const username = process.env.ADMIN_USERNAME || 'admin';
  const password = process.env.ADMIN_PASSWORD || 'Admin@FPDHIS2!';
  const fullName = process.env.ADMIN_FULLNAME || 'Super Administrator';
  const email    = process.env.ADMIN_EMAIL    || '';

  try {
    const existing = await pool.query(
      'SELECT id FROM admins WHERE username=$1', [username]
    );
    if (existing.rows.length > 0) {
      console.log(`ℹ️  Superadmin "${username}" already exists. Skipping.`);
      process.exit(0);
    }

    const hash = await bcrypt.hash(password, 12);
    await pool.query(
      `INSERT INTO admins (username, password_hash, full_name, email, role)
       VALUES ($1,$2,$3,$4,'superadmin')`,
      [username, hash, fullName, email || null]
    );

    console.log('\n✅  Superadmin account created!');
    console.log('─────────────────────────────────');
    console.log(`   Username : ${username}`);
    console.log(`   Password : ${password}`);
    console.log(`   Role     : superadmin`);
    console.log('─────────────────────────────────');
    console.log('⚠️  Change this password immediately after first login!\n');
  } catch (err) {
    console.error('❌  Seed failed:', err.message);
  } finally {
    await pool.end();
  }
}

seedAdmin();
