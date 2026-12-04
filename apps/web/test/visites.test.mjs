// Visites de suivi, visites prévues et récoltes déclarées (spec 2guntan/guis#54, ADR-0006, ADR-0007).
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, beforeEach, test } from 'node:test';
import { BASE, api, createUser, db, login, resetDb } from './helpers.mjs';

const SQUARE = 'POLYGON((-16.95 15.05, -16.949 15.05, -16.949 15.049, -16.95 15.049, -16.95 15.05))';
const INSIDE = { lat: 15.0495, lng: -16.9495 };
const ALERT = {
  code: 'undeclared_harvest', early: true, bare_pct: 20, day: 65, date: '2027-01-19',
  message: 'Récolte prématurée non déclarée : 20 % du champ dénudé le 19/01/2027 (J+65, cycle de 90 jours), à vérifier sur le terrain',
};
let agent, token, fieldId;

async function photo(by) {
  const id = randomUUID();
  await db.query(`insert into photos (id, path, content_type, size_bytes, uploaded_by) values ($1, 'x.jpg', 'image/jpeg', 10, $2)`, [id, by]);
  return id;
}

async function visit(extra = {}) {
  const id = randomUUID();
  const body = { field_id: fieldId, visited_at: new Date().toISOString(), ...INSIDE, accuracy_m: 8, stage: 'flowering', photo_id: await photo(agent.id), ...extra };
  return { id, r: await api('PUT', `/api/app/visits/${id}`, { token, body }), body };
}

beforeEach(async () => {
  await resetDb();
  await db.query(`insert into communes (name) values ('Mpal')`);
  agent = await createUser({ phone: '221770000090', name: 'Moussa Agent' });
  await db.query(`insert into agent_communes (user_id, commune) values ($1, 'Mpal')`, [agent.id]);
  token = await login(agent);
  const producer = randomUUID();
  fieldId = randomUUID();
  await db.query(`insert into producers (id, last_name, first_name, commune, source) values ($1, 'Diop', 'Awa', 'Mpal', 'import')`, [producer]);
  await db.query(
    `insert into fields (id, producer_id, name, geom, sown_on, created_by) values ($1, $2, 'Champ', st_geomfromtext($3, 4326), current_date - 66, $4)`,
    [fieldId, producer, SQUARE, agent.id],
  );
});
after(() => db.end());

test('preuve : vérifiée dans le champ, hors du champ au-delà de 50 m ou trop imprécise, sans position', async () => {
  const proofs = [];
  for (const extra of [{}, { lat: 15.052, lng: -16.9495 }, { accuracy_m: 80 }, { lat: null, lng: null, accuracy_m: null }]) {
    const { id, r } = await visit(extra);
    assert.equal(r.status, 200, JSON.stringify(r.data));
    proofs.push((await db.query('select proof, round(distance_m) as d from visits where id = $1', [id])).rows[0]);
  }
  assert.deepEqual(proofs.map((p) => p.proof), ['verified', 'outside', 'outside', 'no_position']);
  assert.equal(Number(proofs[0].d), 0);
  assert.ok(Number(proofs[1].d) > 150, 'à environ 170 m du bord');
});

test('un second envoi du même identifiant ne change rien ; une visite ne se modifie pas', async () => {
  const { id, body } = await visit();
  const again = await api('PUT', `/api/app/visits/${id}`, { token, body: { ...body, stage: 'dry' } });
  assert.equal(again.status, 200);
  assert.equal(again.data.existing, true);
  assert.equal((await db.query('select stage from visits where id = $1', [id])).rows[0].stage, 'flowering');
});

test('récolte : sacs, poids d’un sac et date exigés ; poids récolté calculé', async () => {
  const bad = await visit({ harvest: 'partial', bags: 10 });
  assert.equal(bad.r.status, 422);
  assert.match(bad.r.data.error, /Récolte/);
  const { id, r } = await visit({ harvest: 'partial', bags: 12, bag_kg: 50, harvested_on: '2027-01-18' });
  assert.equal(r.status, 200);
  assert.equal((await db.query('select harvest_kg from visits where id = $1', [id])).rows[0].harvest_kg, 600);
  const ev = (await db.query('select kind, to_char(on_date, $2) as d from field_harvest_events($1)', [fieldId, 'YYYY-MM-DD'])).rows;
  assert.deepEqual(ev, [{ kind: 'harvest_partial', d: '2027-01-18' }]);
});

test('défanage : date de récolte prévue exigée, lue par le worker', async () => {
  assert.equal((await visit({ haulm_killed: true })).r.status, 422);
  assert.equal((await visit({ haulm_killed: true, planned_harvest_on: '2027-02-01' })).r.status, 200);
  const ev = (await db.query(`select kind, to_char(planned_on, 'YYYY-MM-DD') as p from field_harvest_events($1)`, [fieldId])).rows;
  assert.deepEqual(ev, [{ kind: 'haulm_killing', p: '2027-02-01' }]);
});

test('champ inconnu, photo absente ou d’un autre compte : refus', async () => {
  assert.equal((await visit({ field_id: randomUUID() })).r.status, 409);
  assert.equal((await visit({ photo_id: randomUUID() })).r.status, 409);
  const other = await createUser({ phone: '221770000091' });
  assert.equal((await visit({ photo_id: await photo(other.id) })).r.status, 403);
});

test('visites automatiques : une de récolte quand le champ est prêt, une de vérification par alerte', async () => {
  await db.query(`insert into field_status (field_id, status, days_since_sowing, alerts) values ($1, 'ready', 66, $2)`, [fieldId, JSON.stringify([ALERT])]);
  assert.equal((await db.query('select plan_auto_visits($1) as n', [fieldId])).rows[0].n, 2);
  assert.equal((await db.query('select plan_auto_visits($1) as n', [fieldId])).rows[0].n, 0, 'pas de doublon');
  const rows = (await db.query('select reason, agent_id, due_on - current_date as d from planned_visits order by reason')).rows;
  assert.deepEqual(rows.map((r) => r.reason), ['harvest', 'verification']);
  assert.ok(rows.every((r) => r.agent_id === agent.id), 'agent de suivi : celui qui a relevé le champ');
  assert.equal(rows[1].d, 2);

  // L'app reçoit les visites prévues ; la visite de vérification les fait et ferme l'alerte.
  const boot = await api('GET', '/api/app/bootstrap', { token });
  assert.equal(boot.data.planned_visits.length, 2);
  const { id } = await visit({ cause: 'harvest_confirmed', planned_visit_id: boot.data.planned_visits[1].id });
  assert.equal((await db.query('select count(*)::int as n from planned_visits where done_visit_id = $1', [id])).rows[0].n, 2);
  const review = (await db.query(`select visit_id from alert_reviews where field_id = $1 and code = 'undeclared_harvest'`, [fieldId])).rows[0];
  assert.equal(review.visit_id, id);
  assert.equal((await api('GET', '/api/app/bootstrap', { token })).data.planned_visits.length, 0);
  assert.equal((await db.query(`select count(*)::int as n from activity_events where action = 'visit_create'`)).rows[0].n, 1);
});

test('tableau de bord : prévoir une visite, la page Visites, la fiche du champ', async () => {
  await createUser({ phone: '221770000092', role: 'coordinator', password: 'mot-de-passe' });
  const r = await fetch(`${BASE}/connexion`, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ phone: '770000092', password: 'mot-de-passe', suite: '/' }) });
  const cookie = r.headers.get('set-cookie').split(';')[0];
  const post = (path, form) => fetch(BASE + path, { method: 'POST', redirect: 'manual', headers: { cookie }, body: new URLSearchParams(form) });

  const one = await post(`/api/champs/${fieldId}/visites`, { due_on: '2020-01-01', agent_id: '', note: 'Peser la récolte' });
  assert.equal(one.status, 303);
  assert.match(one.headers.get('location'), /prevue=1/);
  const pv = (await db.query('select agent_id, reason, created_by is not null as manual from planned_visits')).rows;
  assert.deepEqual(pv, [{ agent_id: agent.id, reason: 'manual', manual: true }]);

  // En lot : le champ en a déjà une, il est sauté.
  const bulk = await post('/api/visites', { due_on: '2030-01-01', village: '' });
  assert.match(bulk.headers.get('location'), /prevues=0&sur=1/);

  const page = await (await fetch(`${BASE}/visites`, { headers: { cookie } })).text();
  assert.match(page, /Moussa Agent/);
  assert.match(page, /en retard/);
  assert.match(page, /Peser la récolte/);

  await visit({ harvest: 'full', bags: 20, bag_kg: 50, harvested_on: '2027-01-20' });
  const fiche = await (await fetch(`${BASE}/champs/${fieldId}`, { headers: { cookie } })).text();
  assert.match(fiche, /Visites de suivi/);
  assert.match(fiche, /Poids récolté : 1[\s  ]000 kg/);
  assert.match(fiche, /Vérifiée/);
  assert.match(fiche, /récolte complète le 20\/01\/2027 : 20 sacs de 50 kg/);

  // L'agent ne peut pas prévoir de visite.
  const ag = await fetch(`${BASE}/api/visites`, { method: 'POST', redirect: 'manual', headers: { authorization: `Bearer ${token}` }, body: new URLSearchParams({ due_on: '2030-01-01' }) });
  assert.match(ag.headers.get('location') ?? '', /refus/);
});
