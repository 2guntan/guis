// Rapport de campagne, rendement et export des visites (spec 2guntan/guis#56).
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, beforeEach, test } from 'node:test';
import ExcelJS from 'exceljs';
import { BASE, createUser, db, login, resetDb } from './helpers.mjs';

// Carré d'environ 1,19 ha (voir visites.test.mjs).
const SQUARE = (dx) => `POLYGON((${-16.95 + dx} 15.05, ${-16.949 + dx} 15.05, ${-16.949 + dx} 15.049, ${-16.95 + dx} 15.049, ${-16.95 + dx} 15.05))`;
let cookie, token;

async function field(commune, last, dx, { seedsKg } = {}) {
  const producer = randomUUID();
  const id = randomUUID();
  await db.query(`insert into communes (name) values ($1) on conflict do nothing`, [commune]);
  await db.query(`insert into producers (id, last_name, first_name, commune, village, source) values ($1, $2, 'Awa', $3, 'Mpal', 'import')`, [producer, last, commune]);
  await db.query(`insert into fields (id, producer_id, name, geom) values ($1, $2, 'Champ', st_geomfromtext($3, 4326))`, [id, producer, SQUARE(dx)]);
  if (seedsKg) await db.query(`insert into seed_distributions (id, producer_id, variety, quantity_kg) values ($1, $2, 'Spunta', $3)`, [randomUUID(), producer, seedsKg]);
  return id;
}

async function visit(fieldId, extra) {
  await db.query(
    `insert into visits (id, field_id, visited_at, proof, stage, harvest, bags, bag_kg, harvested_on, cause, photo_id)
     values ($1, $2, now(), $3, 'dry', $4, $5, $6, $7, $8, $9)`,
    [randomUUID(), fieldId, extra.proof ?? 'verified', extra.harvest ?? 'no', extra.bags ?? null, extra.bag_kg ?? null,
      extra.harvest && extra.harvest !== 'no' ? '2027-01-20' : null, extra.cause ?? null, randomUUID()],
  );
}

beforeEach(async () => {
  await resetDb();
  await createUser({ phone: '221770000070', role: 'coordinator', password: 'mot-de-passe' });
  token = await login(await createUser({ phone: '221770000071', role: 'admin', password: 'mot-de-passe' }));
  const r = await fetch(`${BASE}/connexion`, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ phone: '770000070', password: 'mot-de-passe', suite: '/' }) });
  cookie = r.headers.get('set-cookie').split(';')[0];

  const a = await field('Rao', 'Diop', 0, { seedsKg: 100 });
  await visit(a, { harvest: 'partial', bags: 20, bag_kg: 50 });
  await visit(a, { harvest: 'full', bags: 10, bag_kg: 50 });            // 1 500 kg en tout sur ~1,19 ha
  const b = await field('Rao', 'Fall', 0.002);
  await visit(b, { harvest: 'partial', bags: 5, bag_kg: 40, proof: 'outside' });
  const c = await field('Mpal', 'Ndiaye', 0.004);
  await db.query(`insert into field_status (field_id, status, alerts) values ($1, 'harvested', $2)`, [
    c, JSON.stringify([{ code: 'undeclared_harvest', early: true, date: '2027-01-19', message: 'Récolte prématurée non déclarée : à vérifier' }]),
  ]);
  await visit(c, { cause: 'harvest_confirmed' });
  await field('Mpal', 'Sow', 0.006);
});
after(() => db.end());

const page = async (p) => (await fetch(BASE + p, { headers: { cookie } })).text();
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#x27;|\s+/g, ' ');

test('rapport de toute la campagne : surfaces, récoltes, rendement, non déclarées, par commune', async () => {
  const t = text(await page('/rapport'));
  assert.match(t, /Rapport de campagne/);
  assert.match(t, /Producteurs 4/);
  assert.match(t, /Poids récolté déclaré 1,7 t/, '1 500 + 200 kg');
  assert.match(t, /2 champ\(s\), dont 1 récolte\(s\) complète\(s\)/);
  assert.match(t, /Rendement 1,3 t\/ha/, '1,5 t ÷ ~1,19 ha, récoltes complètes seulement');
  assert.match(t, /Récolte par kg de semence 17 kg/, '1 700 kg ÷ 100 kg remis aux producteurs qui ont récolté');
  assert.match(t, /Récoltes non déclarées détectées 1/);
  assert.match(t, /Dont récoltes confirmées non déclarées 1/);
  assert.match(t, /Visites faites 4/);
  assert.match(t, /Par commune/);
  assert.doesNotMatch(t, /\bvol\b/i);
});

test('rapport d’une commune', async () => {
  const t = text(await page('/rapport?commune=Mpal'));
  assert.match(t, /commune de Mpal/);
  assert.match(t, /Producteurs 2/);
  assert.match(t, /Poids récolté déclaré 0 t/);
  assert.doesNotMatch(t, /Par commune/);
  assert.match(t, /Aucune récolte déclarée pour l’instant/);
});

test('export : colonnes de récolte et feuille « Visites »', async () => {
  const res = await fetch(`${BASE}/api/export`, { headers: { authorization: `Bearer ${token}` } });
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await res.arrayBuffer());
  const champs = wb.getWorksheet('Champs');
  const head = champs.getRow(1).values;
  const col = (name) => head.indexOf(name);
  const diop = champs.getSheetValues().slice(2).find((r) => r[1] === 'Awa DIOP');
  assert.equal(diop[col('Récolte déclarée')], 'Complète');
  assert.equal(diop[col('Poids récolté (kg)')], 1500);
  assert.ok(Math.abs(diop[col('Rendement (t/ha)')] - 1.26) < 0.05);
  const v = wb.getWorksheet('Visites');
  assert.equal(v.rowCount, 5);
  assert.ok(v.getSheetValues().slice(2).some((r) => r.includes('Récolte confirmée non déclarée')));
});
