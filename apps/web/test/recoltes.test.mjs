// Surveillance des récoltes non déclarées, côté tableau de bord (spec 2guntan/guis#53, ADR-0007).
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, beforeEach, test } from 'node:test';
import { BASE, createUser, db, resetDb } from './helpers.mjs';

const SQUARE = 'POLYGON((-16.95 15.05, -16.949 15.05, -16.949 15.049, -16.95 15.049, -16.95 15.05))';
const EARLY = {
  code: 'undeclared_harvest', early: true, bare_pct: 20, day: 65, date: '2027-01-19',
  message: 'Récolte prématurée non déclarée : 20 % du champ dénudé le 19/01/2027 (J+65, cycle de 90 jours), à vérifier sur le terrain',
};
let cookie;

async function field(status, alerts, bare) {
  const producer = randomUUID();
  const id = randomUUID();
  await db.query(`insert into producers (id, last_name, first_name, source) values ($1, 'Diop', 'Awa', 'import')`, [producer]);
  await db.query(`insert into fields (id, producer_id, name, geom, sown_on) values ($1, $2, 'Champ', st_geomfromtext($3, 4326), current_date - 66)`, [id, producer, SQUARE]);
  await db.query(`insert into field_status (field_id, status, days_since_sowing, alerts, bare_pct) values ($1, $2, 66, $3, $4)`, [id, status, JSON.stringify(alerts), bare]);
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

test('fiche : alerte de récolte prématurée non déclarée, surface dénudée, jamais « vol »', async () => {
  const html = await page(`/champs/${await field('peak', [EARLY], 20)}`);
  assert.match(html, /Récolte prématurée non déclarée/);
  assert.match(html, /20 % du champ dénudé le 19\/01\/2027/);
  assert.match(html, /Surface dénudée/);
  assert.doesNotMatch(html, /\bvol\b/i);
});

test('statuts « Prêt à récolter » et « Récolté » ; étiquette de l’alerte dans la liste', async () => {
  await field('ready', [], 0);
  await field('harvested', [EARLY], 100);
  const html = await page('/champs');
  assert.match(html, /Prêt à récolter/);
  assert.match(html, /Récolté/);
  assert.match(html, /Récolte prématurée non déclarée 20 %/);
  assert.match(await page('/champs?statut=harvested'), /Récolté/);
});

test('variétés : colonne cycle_jours facultative', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'guis-var-'));
  const f = path.join(dir, 'v.csv');
  writeFileSync(f, 'nom,cycle_jours\nSpunta,90\nSahel,\n');
  const script = path.resolve(import.meta.dirname, '../scripts/load-lists.mjs');
  assert.equal(spawnSync('node', [script, '--varietes', f], { env: process.env }).status, 0);
  const rows = (await db.query('select name, cycle_days from varieties order by name')).rows;
  assert.deepEqual(rows, [{ name: 'Sahel', cycle_days: null }, { name: 'Spunta', cycle_days: 90 }]);
  writeFileSync(f, 'nom,cycle_jours\nSahel,20\n');
  assert.notEqual(spawnSync('node', [script, '--varietes', f], { env: process.env }).status, 0, 'cycle hors bornes refusé');
});
