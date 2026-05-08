// middleware/auth.js

function requireAdmin(req, res, next) {
  if (req.session?.adminId) return next();
  if (req.xhr || req.headers.accept?.includes('application/json'))
    return res.status(401).json({ error: 'Unauthorized. Please log in.' });
  req.session.returnTo = req.originalUrl;
  return res.redirect('/admin/login');
}

function requireSuperAdmin(req, res, next) {
  if (req.session?.adminId && req.session?.adminRole === 'superadmin') return next();
  if (req.xhr || req.headers.accept?.includes('application/json'))
    return res.status(403).json({ error: 'Forbidden. Superadmin access required.' });
  return res.redirect('/admin');
}

module.exports = { requireAdmin, requireSuperAdmin };
