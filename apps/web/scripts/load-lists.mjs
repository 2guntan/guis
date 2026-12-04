// Charge les villages et les variétés depuis des CSV à une colonne « nom » (fichiers gardés hors de git).
// Les variétés peuvent avoir une colonne « cycle_jours » : jours du semis à la récolte normale (spec #53),
// qui fixe quand une récolte devient « prématurée » ; vide : 90 jours.
//
//   docker compose exec web node scripts/load-lists.mjs --villages /chemin/villages.csv --varietes /chemin/varietes.csv
//   (exemples fictifs : scripts/exemples/)
import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import pg from 'pg';
import { parseCsv } from './csv.mjs';

const { values } = parseArgs({ options: { villages: { type: 'string' }, varietes: { type: 'string' } } });

async function loadVarieties(client, file) {
  const rows = parseCsv(await readFile(file, 'utf8')).filter((r) => r.nom);
  if (!rows.length) throw new Error(`${file} : aucune ligne (colonne « nom » attendue)`);
  for (const r of rows) {
    const cycle = r.cycle_jours ? Number(r.cycle_jours) : null;
    if (cycle !== null && !(Number.isInteger(cycle) && cycle >= 40 && cycle <= 200)) throw new Error(`${r.nom} : cycle_jours entre 40 et 200 attendu`);
    await client.query(
      `insert into varieties (name, cycle_days) values ($1, $2)
       on conflict (name) do update set cycle_days = coalesce(excluded.cycle_days, varieties.cycle_days)`,
      [r.nom, cycle],
    );
  }
  console.log(`varieties : ${rows.length} ligne(s), dont ${rows.filter((r) => r.cycle_jours).length} avec un cycle`);
}

async function load(client, table, file) {
  const rows = parseCsv(await readFile(file, 'utf8'));
  const names = [...new Set(rows.map((r) => r.nom).filter(Boolean))];
  if (!names.length) throw new Error(`${file} : aucune ligne (colonne « nom » attendue)`);
  const r = await client.query(`insert into ${table} (name) select unnest($1::text[]) on conflict do nothing`, [names]);
  console.log(`${table} : ${r.rowCount} ajouté(s), ${names.length - r.rowCount} déjà présent(s)`);
}

async function main() {
  if (!values.villages && !values.varietes) throw new Error('indiquer --villages et/ou --varietes');
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    if (values.villages) await load(client, 'villages', values.villages);
    if (values.varietes) await loadVarieties(client, values.varietes);
  } finally {
    await client.end();
  }
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
