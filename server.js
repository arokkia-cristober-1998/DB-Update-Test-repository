require('dotenv').config();
const express = require('express');
const cors    = require('cors');
const fetch   = (...args) => import('node-fetch').then(({default: f}) => f(...args));
const path    = require('path');
const fs      = require('fs');

const app = express();
app.use(express.json({ limit: '50mb' }));
app.use(cors());

// ── Serve the HTML app ────────────────────────────────────────────────────────
app.use(express.static(path.join(__dirname, 'public')));

// ── Health check (Render uses this to confirm the server is alive) ────────────
app.get('/health', (req, res) => res.json({ status: 'ok' }));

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
        'Content-Type':      'application/json',
        'x-api-key':         apiKey,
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
        'Content-Type':  'application/json',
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
app.listen(PORT, () => console.log(`PO Pilot server running on port ${PORT}`));
