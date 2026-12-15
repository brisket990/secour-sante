const express = require('express');
require('express-async-errors');
const path = require('path');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const nodemailer = require('nodemailer');
const { initialize, get, all, run, reseed } = require('./database');
const { registerPlanningRoutes } = require('./planning');

BigInt.prototype.toJSON = function() { return Number(this); };

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'readirect-secret-change-in-prod';

// Envoi d'e-mail optionnel : actif seulement si SMTP_HOST/USER/PASS sont definis.
// Sans configuration, transporter reste null et /api/contact enregistre le
// message sans tenter d'envoi (au lieu de planter avec "transporter is not defined").
const MAIL_TO = process.env.MAIL_TO || process.env.SMTP_USER || '';
const transporter = (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS)
  ? nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT) || 587,
      secure: process.env.SMTP_SECURE === 'true',
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    })
  : null;

function signToken(payload, expiresIn = '7d') {
  return jwt.sign(payload, JWT_SECRET, { expiresIn });
}

// Un jeton à usage limité (ex. lien de téléchargement) porte un `scope` : il n'est
// accepté que là où ce scope est demandé, jamais comme jeton de connexion.
function verifyToken(token, scope) {
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    return decoded.scope === scope ? decoded : null;
  } catch { return null; }
}

// Jeton de session : toujours lié à un compte (email). Les anciens jetons de
// l'accès admin par mot de passe seul, sans email, ne sont plus acceptés.
function sessionToken(req) {
  const decoded = verifyToken(req.headers.authorization?.replace('Bearer ', ''));
  return decoded && decoded.email ? decoded : null;
}

// Admin = compte dont le rôle est « admin » en base, relu à chaque requête :
// une nomination ou un retrait prend effet sans avoir à se reconnecter.
async function requireAuth(req, res, next) {
  const decoded = sessionToken(req);
  const user = decoded && await get('SELECT role, status FROM users WHERE email = ?', [decoded.email]);
  if (!user || user.role !== 'admin' || user.status !== 'approved') {
    return res.status(401).json({ error: 'Non autorisé' });
  }
  req.auth = { ...decoded, role: 'admin' };
  next();
}

function requireAnyAuth(req, res, next) {
  const decoded = sessionToken(req);
  if (!decoded) return res.status(401).json({ error: 'Connectez-vous' });
  req.auth = decoded;
  next();
}

function hashPw(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.pbkdf2Sync(pw, salt, 1000, 64, 'sha512').toString('hex');
  return salt + ':' + hash;
}

function verifyPw(pw, stored) {
  const [salt, key] = stored.split(':');
  return crypto.pbkdf2Sync(pw, salt, 1000, 64, 'sha512').toString('hex') === key;
}

app.use(express.json());
// Page, scripts et styles : toujours revérifiés auprès du serveur (no-cache), pour
// qu'un navigateur ne mélange jamais une ancienne page avec un nouveau script
// après une mise à jour. Les images et PDF restent en cache normal.
app.use(express.static(path.join(__dirname, 'public'), {
  setHeaders(res, file) {
    if (/\.(html|js|css|webmanifest)$/.test(file)) res.setHeader('Cache-Control', 'no-cache');
  },
}));

app.post('/api/login', async (req, res) => {
  // Connexion uniquement par compte (email + mot de passe). Ne pas interroger
  // la base avec un email undefined (rejeté par Turso).
  if (!req.body.email || !req.body.password) return res.status(403).json({ error: 'Email ou mot de passe incorrect' });
  const user = await get('SELECT * FROM users WHERE email = ?', [req.body.email]);
  if (!user) return res.status(403).json({ error: 'Email ou mot de passe incorrect' });
  if (user.status !== 'approved') return res.status(403).json({ error: 'Compte en attente de validation' });
  if (!verifyPw(req.body.password, user.password)) return res.status(403).json({ error: 'Email ou mot de passe incorrect' });
  const token = signToken({ nom: user.nom, prenom: user.prenom, email: user.email, smur: user.smur, role: user.role });
  res.json({ token, role: user.role, user: { nom: user.nom, prenom: user.prenom, email: user.email, smur: user.smur } });
});

// L'application n'est distribuée qu'au SMUR Beaujon : la colonne smur (NOT NULL)
// reçoit cette valeur par défaut quand le formulaire ne la demande plus.
const DEFAULT_SMUR = 'SMUR Beaujon';

function validAph(aph) {
  return aph.length <= 20 && /^[0-9A-Za-z]*$/.test(aph);
}

app.post('/api/register', async (req, res) => {
  const { nom, prenom, email, password } = req.body;
  const smur = req.body.smur || DEFAULT_SMUR;
  const aph = String(req.body.aph ?? '').trim();
  if (!nom || !prenom || !email || !aph || !password) return res.status(400).json({ error: 'Tous les champs sont requis' });
  if (!validAph(aph)) return res.status(400).json({ error: 'Numéro APH invalide (lettres et chiffres, 20 caractères max)' });
  if (!email.endsWith('@aphp.fr') && !email.endsWith('@ghu-paris.fr')) return res.status(400).json({ error: 'Email @aphp.fr requis' });
  const existing = await get('SELECT id FROM users WHERE email = ?', [email]);
  if (existing) return res.status(400).json({ error: 'Cet email est déjà enregistré' });
  const hashed = hashPw(password);
  const result = await run('INSERT INTO users (nom, prenom, email, smur, password, aph) VALUES (?, ?, ?, ?, ?, ?)',
    [nom, prenom, email, smur, hashed, aph]);
  res.status(201).json({ message: 'Compte créé, en attente de validation par un administrateur' });
});

app.get('/api/pending-users', requireAuth, async (req, res) => {
  res.json(await all("SELECT id, nom, prenom, email, aph, created_at FROM users WHERE status = 'pending' ORDER BY created_at DESC"));
});

app.get('/api/users', requireAuth, async (req, res) => {
  res.json(await all("SELECT id, nom, prenom, email, aph, role, status, hidden_menus, planner, created_at FROM users ORDER BY created_at DESC"));
});

app.put('/api/users/:id/status', requireAuth, async (req, res) => {
  const { status } = req.body;
  if (!['pending', 'approved', 'rejected'].includes(status)) {
    return res.status(400).json({ error: 'Statut invalide' });
  }
  await run('UPDATE users SET status = ? WHERE id = ?', [status, req.params.id]);
  res.json({ success: true });
});

app.put('/api/users/:id/role', requireAuth, async (req, res) => {
  const { role } = req.body;
  if (!['user', 'admin'].includes(role)) {
    return res.status(400).json({ error: 'Rôle invalide' });
  }
  await run("UPDATE users SET role = ?, status = 'approved' WHERE id = ?", [role, req.params.id]);
  res.json({ success: true, message: 'L\'utilisateur doit se reconnecter pour que le changement prenne effet' });
});

app.put('/api/users/:id/approve', requireAuth, async (req, res) => {
  await run('UPDATE users SET status = ? WHERE id = ?', ['approved', req.params.id]);
  res.json({ success: true });
});

app.put('/api/users/:id/promote', requireAuth, async (req, res) => {
  await run("UPDATE users SET role = 'admin', status = 'approved' WHERE id = ?", [req.params.id]);
  res.json({ success: true, message: 'L\'utilisateur doit se reconnecter pour que le changement prenne effet' });
});

app.delete('/api/users/:id/reject', requireAuth, async (req, res) => {
  await run('DELETE FROM desiderata WHERE user_id = ?', [req.params.id]);
  await run('DELETE FROM users WHERE id = ?', [req.params.id]);
  res.json({ success: true });
});

app.delete('/api/users/:id', requireAuth, async (req, res) => {
  await run('DELETE FROM desiderata WHERE user_id = ?', [req.params.id]);
  await run('DELETE FROM users WHERE id = ?', [req.params.id]);
  res.json({ success: true });
});

app.get('/api/me', async (req, res) => {
  const decoded = sessionToken(req);
  if (!decoded) return res.json({ authed: false });
  const user = await get('SELECT nom, prenom, email, smur, role, status FROM users WHERE email = ?', [decoded.email]);
  if (!user || user.status !== 'approved') return res.json({ authed: false });
  res.json({ authed: true, role: user.role, user: { nom: user.nom, prenom: user.prenom, email: user.email, smur: user.smur } });
});

app.post('/api/logout', (req, res) => {
  res.json({ success: true });
});

// Sonde Coolify/Docker — doit rester avant le requireAnyAuth global ci-dessous
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', db: process.env.TURSO_DATABASE_URL ? 'turso' : 'local' });
});

// ===== Mot de passe oublié =====
// Lien de réinitialisation : jeton signé valable 24 h, à usage unique. Il porte une
// empreinte du mot de passe actuel, il ne marche donc plus une fois celui-ci changé.
// Adresse des liens envoyés par e-mail : fixe (jamais l'en-tête Host de la requête,
// qu'un tiers pourrait falsifier pour détourner le lien).
const PUBLIC_URL = (process.env.PUBLIC_URL || 'https://readirect.xothiques.duckdns.org').replace(/\/$/, '');
const MIN_PASSWORD = 6;
const pwStamp = user => crypto.createHash('sha256').update(String(user.password)).digest('hex').slice(0, 16);
const resetToken = user => signToken({ scope: 'pw-reset', id: user.id, pw: pwStamp(user) }, '24h');
const lastForgot = new Map(); // email -> heure de la dernière demande (anti-répétition)

// Toujours la même réponse, que le compte existe ou non.
app.post('/api/password/forgot', async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  if (!email) return res.status(400).json({ error: 'Indiquez votre email' });
  const answer = { success: true };
  const now = Date.now();
  if (now - (lastForgot.get(email) || 0) < 10 * 60 * 1000) return res.json(answer);
  lastForgot.set(email, now);
  const user = await get('SELECT id, nom, prenom, email, password, status FROM users WHERE lower(email) = ?', [email]);
  if (!user || user.status !== 'approved') return res.json(answer);
  let mailed = false;
  if (transporter) {
    try {
      await transporter.sendMail({
        from: `"SMUR Beaujon" <${process.env.SMTP_USER || 'noreply@readirect.app'}>`,
        to: user.email,
        subject: '[SMUR Beaujon] Nouveau mot de passe',
        text: `Bonjour ${user.prenom},\n\nPour choisir un nouveau mot de passe, ouvrez ce lien (valable 24 heures) :\n${PUBLIC_URL}/#reset=${resetToken(user)}\n\nSi vous n'avez rien demandé, ignorez ce message : votre mot de passe ne change pas.`,
      });
      mailed = true;
    } catch { /* l'admin est prévenu ci-dessous */ }
  }
  await run('INSERT INTO messages (name, email, subject, message) VALUES (?, ?, ?, ?)', [
    `${user.prenom} ${user.nom}`, user.email, 'Mot de passe oublié',
    mailed
      ? 'A demandé un nouveau mot de passe. Un lien lui a été envoyé par e-mail. S\'il ne le reçoit pas : Utilisateurs, puis « Mot de passe » sur sa fiche.'
      : 'A demandé un nouveau mot de passe. Pour lui envoyer un lien : Utilisateurs, puis « Mot de passe » sur sa fiche.',
  ]);
  res.json(answer);
});

app.post('/api/password/reset', async (req, res) => {
  const t = verifyToken(String(req.body?.token || ''), 'pw-reset');
  const password = String(req.body?.password || '');
  if (!t) return res.status(400).json({ error: 'Lien expiré ou invalide : demandez-en un nouveau.' });
  if (password.length < MIN_PASSWORD) return res.status(400).json({ error: `${MIN_PASSWORD} caractères minimum` });
  const user = await get('SELECT id, email, password FROM users WHERE id = ?', [t.id]);
  if (!user || pwStamp(user) !== t.pw) return res.status(400).json({ error: 'Ce lien a déjà servi : demandez-en un nouveau.' });
  await run('UPDATE users SET password = ? WHERE id = ?', [hashPw(password), user.id]);
  res.json({ success: true, email: user.email });
});

// L'admin crée un lien à transmettre lui-même (SMS, WhatsApp...) : l'adresse du
// site est ajoutée par la page, qui la connaît.
app.post('/api/users/:id/reset-link', requireAuth, async (req, res) => {
  const user = await get('SELECT id, password FROM users WHERE id = ?', [req.params.id]);
  if (!user) return res.status(404).json({ error: 'Utilisateur introuvable' });
  res.json({ token: resetToken(user) });
});

// L'admin choisit lui-même le nouveau mot de passe d'un compte
app.put('/api/users/:id/password', requireAuth, async (req, res) => {
  const password = String(req.body?.password || '');
  if (password.length < MIN_PASSWORD) return res.status(400).json({ error: `${MIN_PASSWORD} caractères minimum` });
  const user = await get('SELECT id FROM users WHERE id = ?', [req.params.id]);
  if (!user) return res.status(404).json({ error: 'Utilisateur introuvable' });
  await run('UPDATE users SET password = ? WHERE id = ?', [hashPw(password), user.id]);
  res.json({ success: true });
});

// Protect all /api/ routes below (user must be logged in)
app.use('/api', requireAnyAuth);

// Changement de mot de passe par l'utilisateur connecté
app.put('/api/password', async (req, res) => {
  const current = String(req.body?.current || '');
  const password = String(req.body?.password || '');
  const user = await get('SELECT id, password FROM users WHERE email = ?', [req.auth.email]);
  if (!user) return res.status(404).json({ error: 'Utilisateur introuvable' });
  if (!verifyPw(current, user.password)) return res.status(400).json({ error: 'Mot de passe actuel incorrect' });
  if (password.length < MIN_PASSWORD) return res.status(400).json({ error: `Nouveau mot de passe : ${MIN_PASSWORD} caractères minimum` });
  await run('UPDATE users SET password = ? WHERE id = ?', [hashPw(password), user.id]);
  res.json({ success: true });
});

// Profil de l'utilisateur connecte (le compte admin par mot de passe n'en a pas)
app.get('/api/profile', async (req, res) => {
  if (!req.auth.email) return res.status(404).json({ error: 'Aucun profil pour ce compte' });
  const user = await get('SELECT nom, prenom, email, smur, aph, hidden_menus, planner FROM users WHERE email = ?', [req.auth.email]);
  if (!user) return res.status(404).json({ error: 'Utilisateur introuvable' });
  res.json(user);
});

app.put('/api/profile', async (req, res) => {
  if (!req.auth.email) return res.status(404).json({ error: 'Aucun profil pour ce compte' });
  const aph = String(req.body.aph ?? '').trim();
  if (!validAph(aph)) {
    return res.status(400).json({ error: 'Numéro APH invalide (lettres et chiffres, 20 caractères max)' });
  }
  await run('UPDATE users SET aph = ? WHERE email = ?', [aph, req.auth.email]);
  res.json({ success: true, aph });
});

registerPlanningRoutes(app, { get, all, run, requireAuth, signToken, verifyToken });

app.get('/api/hospitals', requireAnyAuth, async (req, res) => {
  let { search } = req.query;
  let hospitals;
  if (search) {
    hospitals = await all(
      `SELECT DISTINCT h.* FROM hospitals h
       LEFT JOIN services s ON s.hospital_id = h.id
       WHERE h.name LIKE ? OR h.address LIKE ? OR s.name LIKE ? OR s.description LIKE ?
       ORDER BY h.name`,
      [`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`]
    );
    if (hospitals.length === 0) {
      const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
      const q = norm(search);
      const allH = await all(`SELECT DISTINCT h.id, h.name, h.address, h.phone, h.lat, h.lng, GROUP_CONCAT(s.name, '||') AS svc_names, GROUP_CONCAT(s.description, '||') AS svc_descs FROM hospitals h LEFT JOIN services s ON s.hospital_id = h.id GROUP BY h.id ORDER BY h.name`);
      hospitals = allH.filter(h =>
        norm(h.name).includes(q) || norm(h.address || '').includes(q) ||
        norm(h.phone || '').includes(q) ||
        norm(h.svc_names || '').includes(q) || norm(h.svc_descs || '').includes(q)
      );
      hospitals = hospitals.map(({ svc_names, svc_descs, ...rest }) => rest);
    }
  } else {
    hospitals = await all('SELECT * FROM hospitals ORDER BY name');
  }
  res.json(hospitals);
});

app.get('/api/hospitals/:id', requireAnyAuth, async (req, res) => {
  const hospital = await get('SELECT * FROM hospitals WHERE id = ?', [req.params.id]);
  if (!hospital) return res.status(404).json({ error: 'Hôpital non trouvé' });
  hospital.services = await all('SELECT * FROM services WHERE hospital_id = ? ORDER by name', [req.params.id]);
  res.json(hospital);
});

// Recherche d'un lieu pour remplir la fiche hôpital (admin). Passe par le
// serveur pour s'identifier auprès de Nominatim (OpenStreetMap), comme le
// demande sa politique d'usage, et limiter les requêtes aux admins.
const GEOCODE_UA = 'SMUR-Beaujon/2.1 (https://github.com/brisket990/secour-sante)';
app.get('/api/geocode', requireAuth, async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (q.length < 3) return res.json([]);
  const url = 'https://nominatim.openstreetmap.org/search?' + new URLSearchParams({
    format: 'jsonv2', addressdetails: '1', limit: '6', countrycodes: 'fr', 'accept-language': 'fr', q,
  });
  const r = await fetch(url, { headers: { 'User-Agent': GEOCODE_UA }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) return res.status(502).json({ error: 'Recherche indisponible pour le moment' });
  const places = await r.json();
  res.json(places.map(p => {
    const a = p.address || {};
    const street = [a.house_number, a.road].filter(Boolean).join(' ');
    const city = [a.postcode, a.city || a.town || a.village || a.municipality].filter(Boolean).join(' ');
    return {
      name: p.name || '',
      address: [street, city].filter(Boolean).join(', ') || p.display_name,
      detail: p.display_name,
      lat: Number(p.lat),
      lng: Number(p.lon),
    };
  }));
});

app.post('/api/hospitals', requireAuth, async (req, res) => {
  const { name, address, phone, lat, lng } = req.body;
  if (!name || !address) return res.status(400).json({ error: 'Nom et adresse requis' });
  const result = await run(
    'INSERT INTO hospitals (name, address, phone, lat, lng) VALUES (?, ?, ?, ?, ?)',
    [name, address, phone || '', lat || 0, lng || 0]
  );
  res.status(201).json({ id: result.lastInsertRowid });
});

app.put('/api/hospitals/:id', requireAuth, async (req, res) => {
  const { name, address, phone, lat, lng } = req.body;
  if (!name || !address) return res.status(400).json({ error: 'Nom et adresse requis' });
  await run(
    'UPDATE hospitals SET name=?, address=?, phone=?, lat=?, lng=? WHERE id=?',
    [name, address, phone || '', lat || 0, lng || 0, req.params.id]
  );
  res.json({ success: true });
});

app.delete('/api/hospitals/:id', requireAuth, async (req, res) => {
  await run('DELETE FROM services WHERE hospital_id = ?', [req.params.id]);
  await run('DELETE FROM hospitals WHERE id = ?', [req.params.id]);
  res.json({ success: true });
});

// Entrée propre au service : les deux coordonnées ou aucune (null = entrée de l'hôpital)
function serviceEntrance(body) {
  const num = v => (v === '' || v == null || !Number.isFinite(Number(v)) ? null : Number(v));
  const lat = num(body.lat), lng = num(body.lng);
  if (lat == null || lng == null) return { lat: null, lng: null };
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return { error: 'Position de l\'entrée invalide' };
  return { lat, lng };
}

app.post('/api/services', requireAuth, async (req, res) => {
  const { hospital_id, name, floor, building, door_codes, description, phone } = req.body;
  if (!hospital_id || !name) return res.status(400).json({ error: 'ID hôpital et nom requis' });
  const entrance = serviceEntrance(req.body);
  if (entrance.error) return res.status(400).json({ error: entrance.error });
  const result = await run(
    'INSERT INTO services (hospital_id, name, floor, building, door_codes, description, phone, lat, lng) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [hospital_id, name, floor || '', building || '', door_codes || '', description || '', phone || '', entrance.lat, entrance.lng]
  );
  res.status(201).json({ id: result.lastInsertRowid });
});

app.put('/api/services/:id', requireAuth, async (req, res) => {
  const { name, floor, building, door_codes, description, phone } = req.body;
  if (!name) return res.status(400).json({ error: 'Nom requis' });
  const entrance = serviceEntrance(req.body);
  if (entrance.error) return res.status(400).json({ error: entrance.error });
  await run(
    'UPDATE services SET name=?, floor=?, building=?, door_codes=?, description=?, phone=?, lat=?, lng=? WHERE id=?',
    [name, floor || '', building || '', door_codes || '', description || '', phone || '', entrance.lat, entrance.lng, req.params.id]
  );
  res.json({ success: true });
});

app.get('/api/protocols', async (req, res) => {
  res.json(await all('SELECT * FROM protocols ORDER BY sort_order, name'));
});

app.post('/api/protocols', requireAuth, async (req, res) => {
  const { name, icon, url } = req.body;
  if (!name || !url) return res.status(400).json({ error: 'Nom et URL requis' });
  const result = await run(
    'INSERT INTO protocols (name, icon, url) VALUES (?, ?, ?)',
    [name, icon || '', url]
  );
  res.status(201).json({ id: result.lastInsertRowid });
});

app.put('/api/protocols/:id', requireAuth, async (req, res) => {
  const { name, icon, url } = req.body;
  if (!name || !url) return res.status(400).json({ error: 'Nom et URL requis' });
  await run('UPDATE protocols SET name=?, icon=?, url=? WHERE id=?',
    [name, icon || '', url, req.params.id]);
  res.json({ success: true });
});

app.delete('/api/protocols/:id', requireAuth, async (req, res) => {
  await run('DELETE FROM protocols WHERE id = ?', [req.params.id]);
  res.json({ success: true });
});

app.post('/api/contact', async (req, res) => {
  const { name, email, subject, message } = req.body;
  if (!name || !email || !message) return res.status(400).json({ error: 'Nom, email et message requis' });
  const result = await run(
    'INSERT INTO messages (name, email, subject, message) VALUES (?, ?, ?, ?)',
    [name, email, subject || '', message]
  );
  if (transporter) {
    transporter.sendMail({
      from: `"Formulaire SMUR Beaujon" <${process.env.SMTP_USER || 'noreply@readirect.app'}>`,
      to: MAIL_TO,
      subject: `[SMUR Beaujon] ${subject || 'Nouveau message de ' + name}`,
      text: `De: ${name} (${email})\nSujet: ${subject}\n\n${message}`,
    }).catch(() => {});
  }
  res.status(201).json({ id: result.lastInsertRowid, message: 'Message envoyé' });
});

app.get('/api/messages', requireAuth, async (req, res) => {
  res.json(await all('SELECT * FROM messages ORDER BY created_at DESC'));
});

app.put('/api/messages/:id/read', requireAuth, async (req, res) => {
  await run('UPDATE messages SET read = 1 WHERE id = ?', [req.params.id]);
  res.json({ success: true });
});

app.delete('/api/messages/:id', requireAuth, async (req, res) => {
  await run('DELETE FROM messages WHERE id = ?', [req.params.id]);
  res.json({ success: true });
});

app.post('/api/reseed', requireAuth, async (req, res) => {
  await reseed();
  res.json({ success: true, message: 'Données réinitialisées' });
});

app.delete('/api/services/:id', requireAuth, async (req, res) => {
  await run('DELETE FROM services WHERE id = ?', [req.params.id]);
  res.json({ success: true });
});

// Global error handler (returns JSON)
app.use((err, req, res, next) => {
  console.error('Server error:', err);
  res.status(500).json({ error: err.message || 'Erreur serveur' });
});

console.log('DB mode:', process.env.TURSO_DATABASE_URL ? 'Turso' : 'Local sql.js');

initialize().then(() => {
  app.listen(PORT, () => {
    console.log(`SMUR Beaujon démarré sur http://localhost:${PORT}`);
  });
}).catch(err => {
  console.error('Erreur d\'initialisation:', err);
  process.exit(1);
});
