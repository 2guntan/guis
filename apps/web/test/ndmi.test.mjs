// NDMI (humidité de la végétation) sur la courbe d'un champ (spec 2guntan/guis#58).
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, beforeEach, test } from 'node:test';
import { BASE, createUser, db, resetDb } from './helpers.mjs';

let cookie;
async function field(points) {
  const producer = randomUUID();
  const id = randomUUID();
  await db.query(`insert into producers (id, last_name, first_name, source) values ($1, 'Diop', 'Awa', 'import')`, [producer]);
  await db.query(
    `insert into fields (id, producer_id, name, geom, sown_on) values ($1, $2, 'Champ',
       st_geomfromtext('POLYGON((-16.95 15.05, -16.949 15.05, -16.949 15.049, -16.95 15.049, -16.95 15.05))', 4326), current_date - 40)`,
    [id, producer],
  );
  await db.query(`insert into field_status (field_id, status) values ($1, 'growth')`, [id]);
  for (const [days, ndvi, ndmi] of points) {
    await db.query(`insert into ndvi_points (field_id, scene_date, ndvi, ndmi, ndmi_read) values ($1, current_date - $2::int, $3, $4, true)`, [
      id, days, ndvi, ndmi,
    ]);
  }
  return id;
}

beforeEach(async () => {
  await resetDb();
  await createUser({ phone: '221770000081', role: 'admin', password: 'mot-de-passe' });
  const r = await fetch(`${BASE}/connexion`, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ phone: '770000081', password: 'mot-de-passe', suite: '/' }) });
  cookie = r.headers.get('set-cookie').split(';')[0];
});
after(() => db.end());

const page = async (p) => (await fetch(BASE + p, { headers: { cookie } })).text();

test('la courbe du champ montre le NDMI quand il est mesuré', async () => {
  const id = await field([[30, 0.15, -0.12], [10, 0.45, 0.18]]);
  assert.match(await page(`/champs/${id}`), /NDMI : humidité de la végétation/);
});

test('sans NDMI (images lues avant la spec #58), pas de légende NDMI', async () => {
  const id = await field([[30, 0.15, null], [10, 0.45, null]]);
  const html = await page(`/champs/${id}`);
  assert.match(html, /NDVI mesuré sur le champ/);
  assert.doesNotMatch(html, /NDMI/);
});
