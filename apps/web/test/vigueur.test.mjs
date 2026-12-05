// Vigueur, durée verte et alerte « croissance en retard » côté tableau de bord (spec 2guntan/guis#57).
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, beforeEach, test } from 'node:test';
import { BASE, createUser, db, resetDb } from './helpers.mjs';

let cookie;
async function field(status, peak, { alerts = [], indicative = false } = {}) {
  const producer = randomUUID();
  const id = randomUUID();
  await db.query(`insert into producers (id, last_name, first_name, source) values ($1, 'Diop', 'Awa', 'import')`, [producer]);
  await db.query(
    `insert into fields (id, producer_id, name, geom, sown_on) values ($1, $2, 'Champ',
       st_geomfromtext('POLYGON((-16.95 15.05, -16.949 15.05, -16.949 15.049, -16.95 15.049, -16.95 15.05))', 4326), current_date - 80)`,
    [id, producer],
  );
  await db.query(`insert into field_status (field_id, status, peak_ndvi, green_days, indicative, alerts) values ($1, $2, $3, 40, $4, $5)`, [
    id, status, peak, indicative, JSON.stringify(alerts),
  ]);
  return id;
}

beforeEach(async () => {
  await resetDb();
  await createUser({ phone: '221770000080', role: 'coordinator', password: 'mot-de-passe' });
  const r = await fetch(`${BASE}/connexion`, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ phone: '770000080', password: 'mot-de-passe', suite: '/' }) });
  cookie = r.headers.get('set-cookie').split(';')[0];
});
after(() => db.end());

const page = async (p) => (await fetch(BASE + p, { headers: { cookie } })).text();
const tier = async (id) => (await db.query('select tier, peers from field_vigour($1)', [id])).rows[0] ?? null;

test('vigueur : un tiers chacun parmi les champs qui ont passé leur pic, pas avant 6 champs', async () => {
  const ids = [];
  for (const p of [0.5, 0.55, 0.6, 0.65, 0.7]) ids.push(await field('senescence', p));
  assert.equal(await tier(ids[0]), null, 'moins de 6 champs comparables');
  ids.push(await field('harvested', 0.8));
  const growing = await field('growth', 0.9);
  const small = await field('ready', 0.95, { indicative: true });
  assert.deepEqual(await tier(ids[0]), { tier: 1, peers: 6 });
  assert.deepEqual(await tier(ids[3]), { tier: 2, peers: 6 });
  assert.deepEqual(await tier(ids[5]), { tier: 3, peers: 6 });
  assert.equal(await tier(growing), null, 'pas encore passé le pic');
  assert.equal(await tier(small), null, 'suivi indicatif');
  const html = await page(`/champs/${ids[5]}`);
  assert.match(html, /Vigueur/);
  assert.match(html, /Forte \(pic NDVI 0,8, 6 champs comparés\)/);
});

test('alerte « croissance en retard » : étiquette dans la liste des champs', async () => {
  await field('growth', 0.45, { alerts: [{ code: 'slow_growth', day: 50, message: 'Croissance en retard : NDVI 0,45 à J+50, 0,25 sous la courbe attendue, à vérifier (irrigation, levée, maladie)' }] });
  assert.match(await page('/champs'), /Croissance en retard/);
});
