require('dotenv').config();
const express = require('express');
const cors = require('cors');
const fetch = (...args) => import('node-fetch').then(({ default: f }) => f(...args));
const path = require('path');
const fs = require('fs');
const { Pool } = require('pg');

const app = express();
app.use(express.json({ limit: '50mb' }));
app.use(cors());

// ── PostgreSQL Connection ─────────────────────────────────────────────────────
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }, // Required for AWS RDS
});
pool.on('error', (err) => console.error('[DB] Pool error:', err.message));

// ── DB Init — create tables if they don't exist ──────────────────────────────
async function initDB() {
  const client = await pool.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS sc_projects (
        id TEXT PRIMARY KEY,
        data JSONB NOT NULL,
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );
      CREATE TABLE IF NOT EXISTS sc_stories (
        id TEXT PRIMARY KEY,
        project_id TEXT,
        data JSONB NOT NULL,
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );
      CREATE TABLE IF NOT EXISTS sc_notifications (
        id TEXT PRIMARY KEY,
        data JSONB NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );
      CREATE TABLE IF NOT EXISTS sc_prefs (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);
    console.log('[DB] Tables ready (sc_projects, sc_stories, sc_notifications, sc_prefs)');
  } catch (err) {
    console.error('[DB] Table creation failed:', err.message);
  } finally {
    client.release();
  }
}

// ── Serve the HTML app ────────────────────────────────────────────────────────
app.use(express.static(path.join(__dirname, 'public')));

// ── Health check (Render uses this to confirm the server is alive) ────────────
app.get('/health', (req, res) => res.json({ status: 'ok' }));

// ── DB Init endpoint (verify tables were created) ────────────────────────────
app.get('/api/db-init', async (req, res) => {
  try { await initDB(); res.json({ status: 'ok' }); }
  catch (err) { res.status(500).json({ error: err.message }); }
});

// ── Data: Load all projects + stories ────────────────────────────────────────
app.get('/api/data', async (req, res) => {
  try {
    const [pRes, sRes] = await Promise.all([
      pool.query(`SELECT data FROM sc_projects ORDER BY (data->>'createdAt') ASC`),
      pool.query(`SELECT data FROM sc_stories  ORDER BY (data->>'createdAt') ASC`),
    ]);
    res.json({ projects: pRes.rows.map(r => r.data), stories: sRes.rows.map(r => r.data) });
  } catch (err) {
    console.error('[DB] GET /api/data:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ── Data: Save (upsert) all projects + stories ────────────────────────────────
app.post('/api/data', async (req, res) => {
  const { projects = [], stories = [] } = req.body;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const p of projects) {
      await client.query(
        `INSERT INTO sc_projects (id, data, updated_at) VALUES ($1,$2,NOW())
         ON CONFLICT (id) DO UPDATE SET data=$2, updated_at=NOW()`,
        [p.id, p]
      );
    }
    if (projects.length > 0) {
      await client.query(`DELETE FROM sc_projects WHERE id != ALL($1::text[])`, [projects.map(p => p.id)]);
    } else {
      await client.query('DELETE FROM sc_projects');
    }
    for (const s of stories) {
      await client.query(
        `INSERT INTO sc_stories (id, project_id, data, updated_at) VALUES ($1,$2,$3,NOW())
         ON CONFLICT (id) DO UPDATE SET project_id=$2, data=$3, updated_at=NOW()`,
        [s.id, s.projectId || null, s]
      );
    }
    if (stories.length > 0) {
      await client.query(`DELETE FROM sc_stories WHERE id != ALL($1::text[])`, [stories.map(s => s.id)]);
    } else {
      await client.query('DELETE FROM sc_stories');
    }
    await client.query('COMMIT');
    res.json({ status: 'ok', projects: projects.length, stories: stories.length });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[DB] POST /api/data:', err.message);
    res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
});

// ── Notifications: Load ───────────────────────────────────────────────────────
app.get('/api/notifications', async (req, res) => {
  try {
    const result = await pool.query('SELECT data FROM sc_notifications ORDER BY created_at DESC LIMIT 100');
    res.json(result.rows.map(r => r.data));
  } catch (err) {
    console.error('[DB] GET /api/notifications:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ── Notifications: Save (replace all, keep last 100) ─────────────────────────
app.post('/api/notifications', async (req, res) => {
  const notifications = Array.isArray(req.body) ? req.body : [];
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM sc_notifications');
    for (const n of notifications.slice(0, 100)) {
      await client.query(
        `INSERT INTO sc_notifications (id, data, created_at) VALUES ($1,$2,NOW())
         ON CONFLICT (id) DO UPDATE SET data=$2`,
        [n.id, n]
      );
    }
    await client.query('COMMIT');
    res.json({ status: 'ok', count: notifications.length });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[DB] POST /api/notifications:', err.message);
    res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
});

// ── Preferences: Get a single key ─────────────────────────────────────────────
app.get('/api/prefs/:key', async (req, res) => {
  try {
    const result = await pool.query('SELECT value FROM sc_prefs WHERE key=$1', [req.params.key]);
    res.json({ value: result.rows[0]?.value ?? null });
  } catch (err) {
    console.error('[DB] GET /api/prefs:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ── Preferences: Set a single key ─────────────────────────────────────────────
app.post('/api/prefs/:key', async (req, res) => {
  const { value } = req.body;
  try {
    await pool.query(
      `INSERT INTO sc_prefs (key, value, updated_at) VALUES ($1,$2,NOW())
       ON CONFLICT (key) DO UPDATE SET value=$2, updated_at=NOW()`,
      [req.params.key, String(value)]
    );
    res.json({ status: 'ok' });
  } catch (err) {
    console.error('[DB] POST /api/prefs:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ── Anthropic proxy ───────────────────────────────────────────────────────────
// The browser calls /api/claude  →  server adds the real API key  →  Anthropic
app.post('/api/claude', async (req, res) => {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: { message: 'ANTHROPIC_API_KEY not set on server.' } });
  }
  // Extend server timeout for large generation requests (release notes can take 60–90s)
  req.socket.setTimeout(180000);
  res.setTimeout(180000);
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 175000);
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify(req.body),
      signal: controller.signal,
    });
    clearTimeout(timeout);
    const data = await response.json();
    res.status(response.status).json(data);
  } catch (err) {
    const msg = err.name === 'AbortError' ? 'Request timed out — the release notes are too large. Try fewer projects or a smaller sprint.' : err.message;
    res.status(500).json({ error: { message: msg } });
  }
});

// ── OpenAI proxy ──────────────────────────────────────────────────────────────
app.post('/api/openai', async (req, res) => {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: { message: 'OPENAI_API_KEY not set on server.' } });
  }
  req.socket.setTimeout(180000);
  res.setTimeout(180000);
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 175000);
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`,
      },
      body: JSON.stringify(req.body),
      signal: controller.signal,
    });
    clearTimeout(timeout);
    const data = await response.json();
    res.status(response.status).json(data);
  } catch (err) {
    const msg = err.name === 'AbortError' ? 'Request timed out — try fewer projects or a smaller sprint.' : err.message;
    res.status(500).json({ error: { message: msg } });
  }
});

// ── Release Notes prompt file ─────────────────────────────────────────────────
// Reads prompts/release-notes.txt on every request — edit the file, no restart needed.
app.get('/api/release-notes-prompt', (req, res) => {
  const promptPath = path.join(__dirname, 'prompts', 'release-notes.txt');
  try {
    const prompt = fs.readFileSync(promptPath, 'utf8');
    res.json({ prompt });
  } catch (err) {
    res.status(404).json({ error: `Prompt file not found at prompts/release-notes.txt — ${err.message}` });
  }
});

// ── Azure DevOps config (exposes org name + whether PAT is set) ───────────────
app.get('/api/azure-config', (req, res) => {
  res.json({
    org: process.env.AZURE_ORG || '',
    hasPatConfigured: !!process.env.AZURE_PAT
  });
});

// ── Azure DevOps proxy ────────────────────────────────────────────────────────
// Browser → /api/azure-devops → server adds PAT auth → Azure DevOps
app.post('/api/azure-devops', async (req, res) => {
  const pat = process.env.AZURE_PAT;
  if (!pat) {
    return res.status(500).json({ error: 'AZURE_PAT not set on server.' });
  }

  const { url, method = 'GET', body, contentType } = req.body;

  // Security: only proxy requests to Azure DevOps — prevents SSRF
  if (!url || !url.startsWith('https://dev.azure.com/')) {
    return res.status(400).json({ error: 'Invalid URL. Only Azure DevOps URLs are allowed.' });
  }

  const base64Auth = Buffer.from(':' + pat).toString('base64');
  const resolvedContentType = contentType || 'application/json';
  console.log(`[Azure Proxy] ${method} ${url}`);
  console.log(`[Azure Proxy] contentType received: ${JSON.stringify(contentType)} → sending: ${resolvedContentType}`);

  try {
    const opts = {
      method,
      headers: {
        'Content-Type': resolvedContentType,
        'Authorization': 'Basic ' + base64Auth,
      },
    };
    if (body) opts.body = JSON.stringify(body);
    const response = await fetch(url, opts);
    const data = await response.json();
    res.status(response.status).json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Fallback: serve index.html for any unknown route ─────────────────────────
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, async () => {
  console.log(`PO Pilot server running on port ${PORT}`);
  await initDB(); // Auto-create tables on startup
});
