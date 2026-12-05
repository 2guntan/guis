// Numéro CNI du producteur (spec 2guntan/guis#51, ADR-0005) : facultatif, normalisé, unique, masqué sauf pour l'admin.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, beforeEach, test } from 'node:test';
import { api, BASE, createUser, db, login, resetDb } from './helpers.mjs';

// Numéros inventés : aucune vraie carte dans les tests.
const CNI = '1751199900123';
let token;
beforeEach(async () => {
  await resetDb();
  token = await login(await createUser({ phone: '221770000001', role: 'agent', password: 'motdepasse' }));
});
after(() => db.end());

const producer = (over = {}) => ({
  last_name: 'Diop',
  first_name: 'Awa',
  phone: '77 123 45 67',
  village: 'Village A',
  consent_at: '2026-11-23T10:00:00Z',
  seeds: [],
  ...over,
});
const put = (id, over) => api('PUT', `/api/app/producers/${id}`, { token, body: producer(over) });
const cniOf = async (id) => (await db.query('select national_id from producers where id = $1', [id])).rows[0].national_id;

test('facultatif ; normalisé (espaces, tirets, majuscules) ; renvoyé au chargement', async () => {
  const a = randomUUID();
  assert.equal((await put(a)).status, 200);
  assert.equal(await cniOf(a), null);
  assert.equal((await put(a, { national_id: '1 751-1999 00123' })).status, 200);
  assert.equal(await cniOf(a), CNI);
  const b = randomUUID();
  assert.equal((await put(b, { phone: '77 999 99 99', national_id: 'ab12 cd34 ef567' })).status, 200);
  assert.equal(await cniOf(b), 'AB12CD34EF567', 'format alphanumérique des cartes récentes');
  const { data } = await api('GET', '/api/app/bootstrap', { token });
  assert.equal(data.producers.find((p) => p.id === a).national_id, CNI);
});

test('format refusé : longueur ou caractère', async () => {
  for (const bad of ['123456789012', '123456789012345', '17511999001@3']) {
    const r = await put(randomUUID(), { national_id: bad });
    assert.equal(r.status, 422, bad);
    assert.match(r.data.error, /Numéro CNI/);
  }
});

test('absent de l’envoi (ancienne app) : le numéro du serveur est gardé ; vide : effacé', async () => {
  const a = randomUUID();
  await put(a, { national_id: CNI });
  assert.equal((await put(a, { first_name: 'Awa Marie' })).status, 200);
  assert.equal(await cniOf(a), CNI);
  assert.equal((await put(a, { national_id: '' })).status, 200);
  assert.equal(await cniOf(a), null);
});

test('numéro déjà pris par un autre producteur : 409 avec un message clair', async () => {
  await put(randomUUID(), { national_id: CNI });
  const r = await put(randomUUID(), { first_name: 'Fatou', phone: '77 222 22 22', national_id: CNI });
  assert.equal(r.status, 409);
  assert.match(r.data.error, /déjà enregistré pour un autre producteur/);
});

test('journal : la case est nommée, la valeur n’est jamais copiée', async () => {
  const a = randomUUID();
  await put(a);
  await put(a, { national_id: CNI });
  const { rows } = await db.query(`select detail from activity_events where action = 'producer_update'`);
  assert.equal(rows.length, 1);
  assert.match(rows[0].detail, /numéro CNI/);
  const all = await db.query('select coalesce(string_agg(coalesce(detail, \'\') || coalesce(object_id, \'\'), \' \'), \'\') as t from activity_events');
  assert.ok(!all.rows[0].t.includes(CNI));
});

async function cookieFor(role, phone) {
  await createUser({ phone: `22177${phone}`, role, password: 'mot-de-passe' });
  const r = await fetch(`${BASE}/connexion`, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ phone: `77${phone}`, password: 'mot-de-passe', suite: '/' }) });
  return r.headers.get('set-cookie').split(';')[0];
}

test('tableau de bord : numéro entier pour l’admin, masqué pour le coordinateur', async () => {
  await put(randomUUID(), { national_id: CNI });
  const admin = await (await fetch(`${BASE}/producteurs`, { headers: { cookie: await cookieFor('admin', '0000060') } })).text();
  assert.ok(admin.includes(CNI));
  const coord = await (await fetch(`${BASE}/producteurs`, { headers: { cookie: await cookieFor('coordinator', '0000061') } })).text();
  assert.ok(!coord.includes(CNI), 'numéro entier absent pour le coordinateur');
  assert.ok(coord.includes('•••• 0123'));
});
