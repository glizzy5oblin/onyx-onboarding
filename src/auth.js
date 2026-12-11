'use strict';
const crypto = require('node:crypto');
const { q, audit } = require('./db');

const SESSION_DAYS = Number(process.env.SESSION_DAYS || 14);
const COOKIE = 'th_session';
const SECURE = String(process.env.COOKIE_SECURE || 'false') === 'true';

function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(pw, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}
function verifyPassword(pw, stored) {
  const [alg, saltB64, hashB64] = String(stored).split('$');
  if (alg !== 'scrypt') return false;
  const expected = Buffer.from(hashB64, 'base64');
  const got = crypto.scryptSync(pw, Buffer.from(saltB64, 'base64'), expected.length, { N: 16384, r: 8, p: 1 });
  return crypto.timingSafeEqual(expected, got);
}
function passwordProblem(pw) {
  if (typeof pw !== 'string' || pw.length < 10) return 'Password must be at least 10 characters.';
  if (pw.length > 200) return 'Password is too long.';
  return null;
}
function tempPassword() {
  // Readable, 14 chars, no ambiguous characters.
  const alphabet = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(14);
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
}

function parseCookies(header) {
  const out = {};
  String(header || '').split(';').forEach((part) => {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  });
  return out;
}

function createSession(res, userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const csrf = crypto.randomBytes(24).toString('hex');
  const expires = new Date(Date.now() + SESSION_DAYS * 864e5);
  q.run('INSERT INTO sessions (token, user_id, csrf, expires_at) VALUES (?, ?, ?, ?)', token, userId, csrf, expires.toISOString());
  q.run("UPDATE users SET last_login_at = datetime('now') WHERE id = ?", userId);
  res.setHeader('Set-Cookie', `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Expires=${expires.toUTCString()}${SECURE ? '; Secure' : ''}`);
}
function destroySession(req, res) {
  const token = parseCookies(req.headers.cookie)[COOKIE];
  if (token) q.run('DELETE FROM sessions WHERE token = ?', token);
  res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${SECURE ? '; Secure' : ''}`);
}

// Attaches req.user and req.csrf when a valid session cookie is present.
function loadSession(req, res, next) {
  const token = parseCookies(req.headers.cookie)[COOKIE];
  req.user = null;
  if (token) {
    const row = q.get(
      `SELECT s.csrf, s.expires_at, u.id, u.email, u.name, u.role, u.active, u.must_change_pw
       FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?`, token);
    if (row && row.active && new Date(row.expires_at) > new Date()) {
      req.user = { id: row.id, email: row.email, name: row.name, role: row.role, must_change_pw: !!row.must_change_pw };
      req.csrf = row.csrf;
    } else if (row) {
      q.run('DELETE FROM sessions WHERE token = ?', token);
    }
  }
  res.locals.user = req.user;
  res.locals.csrf = req.csrf || '';
  next();
}

function verifyCsrf(req, res, next) {
  if (req.method !== 'POST') return next();
  if (!req.user) return next(); // login/setup forms are handled by their own checks
  const sent = (req.body && req.body._csrf) || req.headers['x-csrf-token'] || (req.query && req.query._csrf);
  if (!sent || sent !== req.csrf) return res.status(403).send('Form expired or invalid. Go back, reload the page and try again.');
  next();
}

function requireLogin(req, res, next) {
  if (!req.user) return res.redirect('/login?next=' + encodeURIComponent(req.originalUrl));
  if (req.user.must_change_pw && !req.path.startsWith('/account') && req.path !== '/logout') return res.redirect('/account/password');
  next();
}
const isStaff = (u) => u && (u.role === 'admin' || u.role === 'mentor');
function requireStaff(req, res, next) {
  if (!isStaff(req.user)) return res.status(403).send('Mentors and admins only.');
  next();
}
function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') return res.status(403).send('Admins only.');
  next();
}

// Simple in-memory login throttle: 8 failures per 15 minutes per IP+email.
const failures = new Map();
function throttled(key) {
  const now = Date.now();
  const list = (failures.get(key) || []).filter((t) => now - t < 15 * 60e3);
  failures.set(key, list);
  return list.length >= 8;
}
function noteFailure(key) {
  const list = failures.get(key) || [];
  list.push(Date.now());
  failures.set(key, list);
}
function clearFailures(key) { failures.delete(key); }

function login(email, password, ip) {
  const key = `${ip}|${String(email).toLowerCase()}`;
  if (throttled(key)) return { error: 'Too many attempts. Wait 15 minutes and try again.' };
  const u = q.get('SELECT * FROM users WHERE email = ?', String(email).trim());
  if (!u || !u.active || !verifyPassword(password, u.password_hash)) {
    noteFailure(key);
    audit(u && u.id, 'login_failed', email);
    return { error: 'Email or password is wrong.' };
  }
  clearFailures(key);
  audit(u.id, 'login');
  return { user: u };
}

function pruneSessions() { q.run("DELETE FROM sessions WHERE expires_at < ?", new Date().toISOString()); }

module.exports = {
  hashPassword, verifyPassword, passwordProblem, tempPassword, createSession, destroySession,
  loadSession, verifyCsrf, requireLogin, requireStaff, requireAdmin, isStaff, login, pruneSessions,
};
