// Journal d'activité pour l'admin (spec 2guntan/guis#49).
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, beforeEach, test } from 'node:test';
import { BASE, api, createUser, db, login, resetDb } from './helpers.mjs';

beforeEach(resetDb);
after(() => db.end());

const ADMIN = { phone: '221770000090', name: 'Admin Journal', role: 'admin', password: 'admin-pass-123' };
const COORD = { phone: '221770000091', name: 'Coord Journal', role: 'coordinator', password: 'coord-pass-123' };
const AGENT = { phone: '221770000092', name: 'Agent Journal', role: 'agent', password: '4827' };
const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xd9]);

const events = async (where = 'true', params = []) =>
  (await db.query(`select action, actor_id, actor_name, object_type, object_id, detail, source, host(ip) as ip from activity_events where ${where} order by id`, params)).rows;

async function cookieOf(u, headers = {}) {
  const r = await fetch(`${BASE}/connexion`, {
    method: 'POST',
    redirect: 'manual',
    headers,
    body: new URLSearchParams({ phone: u.phone, password: u.password, suite: '/' }),
  });
  return (r.headers.get('set-cookie') ?? '').split(';')[0];
}
const call = async (cookie, method, p, body) => {
  const res = await fetch(BASE + p, { method, redirect: 'manual', headers: { cookie, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, data: await res.json().catch(() => null), res };
};

test('connexions : réussie (web et app), refusée, bloquée, déconnexion ; ni secret ni jeton dans le journal', async () => {
  const admin = await createUser(ADMIN);
  const agent = await createUser(AGENT);
  const cookie = await cookieOf(ADMIN, { 'x-forwarded-for': '41.82.10.20, 172.18.0.5' });
  assert.ok(cookie);
  const token = await login(AGENT);
  for (let i = 0; i < 5; i++) await api('POST', '/api/auth/login', { body: { phone: AGENT.phone, password: '9361' } });
  await api('POST', '/api/auth/login', { body: { phone: '221770000099', password: '7315' } });
  await api('POST', '/api/auth/logout', { token });

  const ev = await events();
  const login1 = ev.find((e) => e.action === 'login' && e.actor_id === admin.id);
  assert.deepEqual({ source: login1.source, ip: login1.ip, name: login1.actor_name }, { source: 'web', ip: '41.82.10.20', name: 'Admin Journal' });
  assert.ok(ev.some((e) => e.action === 'login' && e.actor_id === agent.id && e.source === 'app'));
  const failed = ev.filter((e) => e.action === 'login_failed' && e.actor_id === agent.id);
  assert.equal(failed.length, 5);
  assert.equal(failed[0].detail, AGENT.phone);
  assert.ok(ev.some((e) => e.action === 'login_blocked' && e.actor_id === agent.id), 'blocage après 5 essais');
  const unknown = ev.find((e) => e.action === 'login_failed' && e.actor_id === null);
  assert.equal(unknown.detail, '221770000099', 'téléphone sans compte : seulement le numéro');
  assert.ok(ev.some((e) => e.action === 'logout' && e.actor_id === agent.id && e.source === 'app'));
  const all = JSON.stringify(ev);
  for (const secret of [ADMIN.password, AGENT.password, '9361', '7315', token]) assert.equal(all.includes(secret), false, `pas de « ${secret} »`);
});

test('coordinateur sur l’app : connexion refusée journalisée, pas de connexion réussie', async () => {
  const coord = await createUser(COORD);
  assert.equal((await api('POST', '/api/auth/login', { body: { phone: COORD.phone, password: COORD.password } })).status, 403);
  const ev = await events('actor_id = $1', [coord.id]);
  assert.deepEqual(ev.map((e) => e.action), ['login_failed']);
  assert.match(ev[0].detail, /tableau de bord/);
});

test('fiches : création, modification avec les noms des cases (sans valeurs), renvoi identique non journalisé, photos', async () => {
  const agent = await createUser(AGENT);
  const token = await login(AGENT);
  const pid = randomUUID();
  const producer = (over = {}) => ({ last_name: 'Diop', first_name: 'Awa', village: 'Keur Massar', consent_at: '2026-11-23T10:00:00Z', ...over });
  assert.equal((await api('PUT', `/api/app/producers/${pid}`, { token, body: producer() })).status, 200);
  assert.equal((await api('PUT', `/api/app/producers/${pid}`, { token, body: producer() })).status, 200, 'renvoi identique');
  assert.equal((await api('PUT', `/api/app/producers/${pid}`, { token, body: producer({ first_name: 'Aminata', village: 'Sangalkam' }) })).status, 200);

  const fid = randomUUID();
  const photo = randomUUID();
  assert.equal((await api('PUT', `/api/photos/${photo}`, { token, body: jpeg, headers: { 'content-type': 'image/jpeg' } })).status, 200);
  const field = (over = {}) => ({ producer_id: pid, name: 'Champ 1', area_declared_ha: 1.2, sown_on: '2026-11-15', ...over });
  assert.equal((await api('PUT', `/api/app/fields/${fid}`, { token, body: field() })).status, 200);
  assert.equal((await api('PUT', `/api/app/fields/${fid}`, { token, body: field({ area_declared_ha: 1.5, photo_ids: [photo] }) })).status, 200);
  assert.equal((await api('PUT', `/api/app/fields/${fid}`, { token, body: field({ area_declared_ha: 1.5, photo_ids: [] }) })).status, 200);

  const ev = await events(`action not in ('login')`);
  assert.deepEqual(
    ev.map((e) => [e.action, e.object_type, e.detail]),
    [
      ['producer_create', 'producer', null],
      ['producer_update', 'producer', 'prénom, village'],
      ['field_create', 'field', null],
      ['field_update', 'field', 'surface déclarée'],
      ['photo_add', 'field', `photo ${photo}`],
      ['photo_remove', 'field', `photo ${photo}`],
    ],
  );
  assert.ok(ev.every((e) => e.actor_id === agent.id && e.source === 'app'));
  assert.equal(JSON.stringify(ev).includes('Aminata'), false, 'aucune valeur de fiche');
});

test('modification refusée (conflit) : rien dans le journal', async () => {
  await createUser(AGENT);
  const other = { ...AGENT, phone: '221770000093', name: 'Autre Agent' };
  await createUser(other);
  const t1 = await login(AGENT);
  const t2 = await login(other);
  const pid = randomUUID();
  const body = { last_name: 'Ka', first_name: 'Awa', consent_at: '2026-11-23T10:00:00Z' };
  await api('PUT', `/api/app/producers/${pid}`, { token: t1, body });
  const seen = (await db.query('select edited_at from producers where id = $1', [pid])).rows[0].edited_at.toISOString();
  await db.query(`update producers set edited_at = now() + interval '1 minute' where id = $1`, [pid]);
  const r = await api('PUT', `/api/app/producers/${pid}`, { token: t2, body: { ...body, first_name: 'Binta', base_edited_at: seen } });
  assert.notEqual(r.status, 200);
  assert.equal((await events(`action like 'producer_%'`)).length, 1, 'seule la création');
});

test('attribution, comptes et export journalisés ; page et route réservées à l’admin', async () => {
  const admin = await createUser(ADMIN);
  const agent = await createUser(AGENT);
  await createUser(COORD);
  const a = await cookieOf(ADMIN);
  const c = await cookieOf(COORD);
  assert.equal((await call(a, 'PUT', '/api/attribution', { commune: 'NOTTO', user_id: agent.id, assigned: true })).status, 200);
  assert.equal((await call(a, 'PUT', '/api/attribution', { commune: 'NOTTO', user_id: agent.id, assigned: true })).status, 200, 'déjà cochée');
  assert.equal((await call(a, 'PUT', '/api/attribution', { commune: 'NOTTO', user_id: agent.id, assigned: false })).status, 200);
  assert.equal((await call(a, 'POST', `/api/users/${agent.id}/secret`)).status, 200);
  assert.equal((await fetch(`${BASE}/api/export?village=Notto`, { headers: { cookie: a } })).status, 200);

  const ev = await events(`actor_id = $1 and action <> 'login'`, [admin.id]);
  assert.deepEqual(
    ev.map((e) => [e.action, e.object_type, e.object_id]),
    [
      ['attribution_add', 'commune', 'NOTTO'],
      ['attribution_remove', 'commune', 'NOTTO'],
      ['user_reset', 'user', agent.id],
      ['export', 'export', null],
    ],
  );
  assert.match(ev[3].detail, /^village=Notto · 0 producteurs, 0 champs$/);

  const j = await call(a, 'GET', '/api/journal?type=attribution');
  assert.equal(j.status, 200);
  assert.deepEqual(j.data.rows.map((r) => r.action), ['attribution_remove', 'attribution_add']);
  assert.equal(j.data.rows[0].object_label, 'NOTTO');
  assert.equal((await call(c, 'GET', '/api/journal')).status, 403);
  const other = { ...AGENT, phone: '221770000094', name: 'Agent Deux' };
  await createUser(other);
  assert.equal((await api('GET', '/api/journal', { token: await login(other) })).status, 403);
  const page = await fetch(`${BASE}/journal`, { headers: { cookie: a } });
  assert.equal(page.status, 200);
  assert.match(await page.text(), /Commune retirée/);
  const refused = await fetch(`${BASE}/journal`, { headers: { cookie: c }, redirect: 'manual' });
  assert.notEqual(refused.status, 200, 'le coordinateur est renvoyé');
});

test('pagination par « avant » et filtre par personne ; purge après 12 mois', async () => {
  const admin = await createUser(ADMIN);
  await db.query(
    `insert into activity_events (actor_id, actor_name, action, at) select $1, 'Admin Journal', 'logout', now() - make_interval(mins => g) from generate_series(1, 105) g`,
    [admin.id],
  );
  await db.query(`insert into activity_events (action, at) values ('logout', now() - interval '13 months')`);
  const a = await cookieOf(ADMIN); // connexion réussie : purge
  assert.equal((await db.query(`select count(*)::int as n from activity_events where at < now() - interval '12 months'`)).rows[0].n, 0);
  const p1 = await call(a, 'GET', `/api/journal?personne=${admin.id}`);
  assert.equal(p1.data.rows.length, 100);
  assert.equal(p1.data.more, true);
  const p2 = await call(a, 'GET', `/api/journal?personne=${admin.id}&avant=${p1.data.rows.at(-1).id}`);
  assert.equal(p2.data.rows.length, 6, '105 déconnexions + 1 connexion');
  assert.equal(p2.data.more, false);
});
