// Stade probable sur la fiche d'un champ et champs à problème en premier (spec 2guntan/guis#52).
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, beforeEach, test } from 'node:test';
import { BASE, createUser, db, resetDb } from './helpers.mjs';

const SQUARE = 'POLYGON((-16.95 15.05, -16.949 15.05, -16.949 15.049, -16.95 15.049, -16.95 15.05))';
let cookie;

async function field(lastName, { days = 50, status = 'growth', alerts = [] } = {}) {
  const producer = randomUUID();
  const id = randomUUID();
  await db.query(`insert into producers (id, last_name, first_name, source) values ($1, $2, 'Awa', 'import')`, [producer, lastName]);
  await db.query(`insert into fields (id, producer_id, name, geom, sown_on) values ($1, $2, 'Champ', st_geomfromtext($3, 4326), current_date - $4::int)`, [
    id, producer, SQUARE, days,
  ]);
  await db.query(`insert into field_status (field_id, status, days_since_sowing, alerts) values ($1, $2, $3, $4)`, [id, status, days, JSON.stringify(alerts)]);
  return id;
}

beforeEach(async () => {
  await resetDb();
  await createUser({ phone: '221770000070', role: 'coordinator', password: 'mot-de-passe' });
  const r = await fetch(`${BASE}/connexion`, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ phone: '770000070', password: 'mot-de-passe', suite: '/' }) });
  cookie = r.headers.get('set-cookie').split(';')[0];
});
after(() => db.end());

const page = async (path) => (await fetch(BASE + path, { headers: { cookie } })).text();

test('fiche : stade probable et conseil selon le statut et le jour', async () => {
  const html = await page(`/champs/${await field('Diop', { days: 50, status: 'growth' })}`);
  assert.match(html, /Tubérisation et floraison probable \(J\+50\)/);
  assert.match(html, /Besoin en eau maximal/);
  assert.match(await page(`/champs/${await field('Fall', { days: 25, status: 'bare' })}`), /Pas encore levé probable/);
});

test('fiche : pas de stade sans image', async () => {
  const html = await page(`/champs/${await field('Sarr', { days: 10, status: 'waiting' })}`);
  assert.doesNotMatch(html, /probable \(J\+/);
});

test('liste : récolte prématurée, récolte non déclarée, pas de levée, chute en tubérisation, puis le reste', async () => {
  await field('Aaa', {});
  await field('Bbb', { alerts: [{ code: 'ndvi_drop', day: 20, message: 'Chute de NDVI : -0,20' }] }); // hors tubérisation : rang normal
  await field('Ccc', { alerts: [{ code: 'ndvi_drop', day: 50, message: 'Chute de NDVI : -0,20' }] });
  await field('Ddd', { days: 40, status: 'bare', alerts: [{ code: 'no_emergence', message: 'Pas de levée à J+40' }] });
  await field('Eee', { alerts: [{ code: 'undeclared_harvest', message: 'Récolte non déclarée : 30 %' }] });
  await field('Fff', { alerts: [{ code: 'undeclared_harvest', early: true, message: 'Récolte prématurée non déclarée : 30 %' }] });
  const html = await page('/champs');
  const order = ['FFF', 'EEE', 'DDD', 'CCC', 'AAA', 'BBB'].map((n) => html.indexOf(`Awa ${n}`));
  assert.ok(order.every((i) => i >= 0), 'tous les champs affichés');
  assert.deepEqual([...order].sort((a, b) => a - b), order);
});

test('liste : une alerte marquée vue ne remonte plus le champ', async () => {
  await field('Aaa', {});
  const z = await field('Zzz', { days: 40, status: 'bare', alerts: [{ code: 'no_emergence', message: 'Pas de levée à J+40' }] });
  let html = await page('/champs');
  assert.ok(html.indexOf('Awa ZZZ') < html.indexOf('Awa AAA'));
  await db.query(`insert into alert_reviews (field_id, code) values ($1, 'no_emergence')`, [z]);
  html = await page('/champs');
  assert.ok(html.indexOf('Awa AAA') < html.indexOf('Awa ZZZ'));
});
