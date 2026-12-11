'use strict';
const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const { q, DATA_DIR, setting, setSetting, audit } = require('./src/db');
const A = require('./src/auth');
const L = require('./src/logic');
const { importCourse } = require('./src/importer');
const R = require('./src/render');

const app = express();
app.disable('x-powered-by');
const tp = String(process.env.TRUST_PROXY || '').trim();
if (tp && tp !== 'false' && tp !== '0') app.set('trust proxy', tp === 'true' ? 1 : /^\d+$/.test(tp) ? Number(tp) : tp);

app.use((req, res, next) => {
  res.setHeader('Content-Security-Policy', [
    "default-src 'self'", "img-src 'self' data:", "media-src 'self'", "style-src 'self'", "script-src 'self'",
    'frame-src https://www.youtube-nocookie.com https://player.vimeo.com', "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'",
  ].join('; '));
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  next();
});
app.get('/static/vendor/:name', (req, res, next) => {
  const file = R.vendorPath(req.params.name);
  if (!file) return next();
  res.sendFile(file, { maxAge: req.query.v ? '30d' : '1h', immutable: !!req.query.v });
});
app.use('/static', express.static(path.join(__dirname, 'public'), { maxAge: '1h' }));
app.get('/healthz', (req, res) => res.json({ ok: true }));
app.use(express.urlencoded({ extended: false, limit: '5mb', parameterLimit: 5000 }));
app.use(A.loadSession);
app.use(A.verifyCsrf);

// Uploaded media: signed-in users only. sendFile handles Range requests, so video seeking works.
app.get('/media/:id/:name?', A.requireLogin, (req, res) => {
  const m = q.get('SELECT * FROM media WHERE id = ?', req.params.id);
  if (!m) return res.status(404).send('Not found');
  res.setHeader('Content-Type', m.mime);
  if (m.mime === 'image/svg+xml') res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'");
  res.sendFile(path.join(DATA_DIR, 'uploads', path.basename(m.stored_name)), { maxAge: '1d', headers: { 'Content-Type': m.mime } });
});

app.use('/admin', require('./src/routes/admin'));
app.use('/admin', require('./src/routes/content').router);
app.use('/', require('./src/routes/learn'));
app.use((req, res) => res.status(404).send('Not found'));
app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  console.error(err);
  res.status(500).send('Something went wrong. The error was logged.');
});

// ---------- Startup tasks ----------
function bootstrap() {
  const users = q.get('SELECT COUNT(*) n FROM users').n;
  if (!users && process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD) {
    const prob = A.passwordProblem(process.env.ADMIN_PASSWORD);
    if (prob) console.warn(`ADMIN_PASSWORD rejected: ${prob}`);
    else {
      q.run("INSERT INTO users (email, name, password_hash, role, must_change_pw) VALUES (?, ?, ?, 'admin', 1)",
        process.env.ADMIN_EMAIL, process.env.ADMIN_NAME || 'Administrator', A.hashPassword(process.env.ADMIN_PASSWORD));
      console.log(`Created admin ${process.env.ADMIN_EMAIL} (must change password at first sign-in).`);
    }
  }
  if (process.env.SITE_NAME && !setting('site_name')) setSetting('site_name', process.env.SITE_NAME);
  if (String(process.env.SEED_CONTENT || 'true') !== 'false' && !setting('seeded')) {
    const dir = path.join(__dirname, 'seed');
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json')).sort()) {
      try {
        const id = importCourse(JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
        console.log(`Seeded course ${f} as id ${id}`);
        audit(null, 'seeded', f);
      } catch (e) { console.error(`Seeding ${f} failed: ${e.message}`); }
    }
    setSetting('seeded', new Date().toISOString());
  }
}

if (require.main === module) {
  bootstrap();
  L.purgeLabStates();
  setInterval(() => { L.expireOverdue(); A.pruneSessions(); L.purgeLabStates(); }, 60e3).unref();
  const port = Number(process.env.PORT || 3000);
  app.listen(port, () => {
    console.log(`TrainHub listening on http://0.0.0.0:${port}`);
    if (!q.get('SELECT COUNT(*) n FROM users').n) console.log('No accounts yet: open the site and complete /setup to create the admin.');
  });
}

module.exports = { app, bootstrap };
