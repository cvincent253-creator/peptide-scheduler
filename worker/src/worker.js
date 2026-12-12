// Peptide Scheduler push server (Cloudflare Worker). Free tier is plenty for one person.
// Bindings needed: KV namespace "STORE", secret "VAPID_PRIVATE_KEY", variable "VAPID_PUBLIC_KEY".
// Cron trigger: every minute  ( * * * * * )
import { buildPushPayload } from '@block65/webcrypto-web-push';

const SUBJECT = 'https://cvincent253-creator.github.io/peptide-scheduler/';
const ORIGIN = 'https://cvincent253-creator.github.io';
const MAX_SUBS = 10, MAX_REMINDERS = 300, LATE_MS = 3 * 3600 * 1000;

const cors = (req) => ({
  'Access-Control-Allow-Origin': req.headers.get('Origin') === ORIGIN ? ORIGIN : ORIGIN,
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Vary': 'Origin',
});
const json = (req, obj, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json', ...cors(req) } });

async function sha(s) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(b)].slice(0, 12).map(x => x.toString(16).padStart(2, '0')).join('');
}
async function load(env) { return (await env.STORE.get('db', 'json')) || { subs: {} }; }
async function save(env, db) { await env.STORE.put('db', JSON.stringify(db)); }

function validSub(s) {
  return s && typeof s.endpoint === 'string' && s.endpoint.startsWith('https://') && s.endpoint.length < 1000 &&
    s.keys && typeof s.keys.p256dh === 'string' && typeof s.keys.auth === 'string';
}

async function push(env, sub, data, ttl = 3600) {
  // Phones sometimes turn '-' into a long dash or add spaces when pasting; normalise.
  const clean = (k) => String(k || '').replace(/[\u2010-\u2015\u2212]/g, '-').replace(/[^A-Za-z0-9_-]/g, '');
  const vapid = { subject: SUBJECT, publicKey: clean(env.VAPID_PUBLIC_KEY), privateKey: clean(env.VAPID_PRIVATE_KEY) };
  const payload = await buildPushPayload({ data: JSON.stringify(data), options: { ttl, urgency: 'high' } },
    { endpoint: sub.endpoint, expirationTime: null, keys: sub.keys }, vapid);
  return fetch(sub.endpoint, payload);
}

async function runDue(env, now = Date.now()) {
  const db = await load(env);
  let changed = false, sent = 0;
  for (const [id, rec] of Object.entries(db.subs)) {
    const due = rec.reminders.filter(r => r.ts <= now);
    if (!due.length) continue;
    const keep = rec.reminders.filter(r => r.ts > now);
    rec.reminders = keep; changed = true;
    for (const r of due) {
      if (now - r.ts > LATE_MS) continue; // too late to be useful
      try {
        const res = await push(env, rec.sub, { title: r.title, body: r.body, tag: r.id });
        sent++;
        if (res.status === 404 || res.status === 410) { delete db.subs[id]; break; }
      } catch (e) { /* drop; app re-syncs on next open */ }
    }
  }
  if (changed) await save(env, db);
  return sent;
}

async function handle(req, env) {
    const url = new URL(req.url);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(req) });
    if (url.pathname === '/health') {
      const db = await load(env);
      return json(req, { ok: true, subscribers: Object.keys(db.subs).length, hasKeys: !!(env.VAPID_PRIVATE_KEY && env.VAPID_PUBLIC_KEY), privLen: String(env.VAPID_PRIVATE_KEY||'').length, pubLen: String(env.VAPID_PUBLIC_KEY||'').length });
    }
    if (req.method !== 'POST') return json(req, { error: 'not found' }, 404);
    let body; try { body = await req.json(); } catch { return json(req, { error: 'bad json' }, 400); }

    if (url.pathname === '/sync') {
      if (!validSub(body.subscription)) return json(req, { error: 'bad subscription' }, 400);
      const reminders = (Array.isArray(body.reminders) ? body.reminders : []).slice(0, MAX_REMINDERS)
        .filter(r => r && Number.isFinite(r.ts) && r.ts > Date.now() - 60000 && r.ts < Date.now() + 40 * 86400000)
        .map(r => ({ id: String(r.id || '').slice(0, 60), ts: r.ts, title: String(r.title || '💉 Peptides').slice(0, 80), body: String(r.body || '').slice(0, 300) }));
      const db = await load(env);
      const id = await sha(body.subscription.endpoint);
      if (!db.subs[id] && Object.keys(db.subs).length >= MAX_SUBS) return json(req, { error: 'too many subscribers' }, 429);
      db.subs[id] = { sub: { endpoint: body.subscription.endpoint, keys: body.subscription.keys }, reminders, updated: Date.now() };
      await save(env, db);
      return json(req, { ok: true, queued: reminders.length });
    }
    if (url.pathname === '/unsubscribe') {
      const db = await load(env);
      if (body.endpoint) { delete db.subs[await sha(body.endpoint)]; await save(env, db); }
      return json(req, { ok: true });
    }
    if (url.pathname === '/test') {
      if (!validSub(body.subscription)) return json(req, { error: 'bad subscription' }, 400);
      const res = await push(env, body.subscription, { title: '✅ Server alerts working', body: 'Background push is connected.', tag: 'test' }, 300);
      return json(req, { ok: res.status < 300, status: res.status });
    }
    return json(req, { error: 'not found' }, 404);
}

export default {
  async fetch(req, env) {
    try { return await handle(req, env); }
    catch (e) { return json(req, { ok: false, error: 'server error: ' + (e && e.message || e) }, 500); }
  },
  async scheduled(event, env, ctx) { ctx.waitUntil(runDue(env)); },
  runDue,
};
