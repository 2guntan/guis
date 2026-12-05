import 'server-only';
import { query } from '@/lib/db';
import type { PoolClient } from 'pg';

/** Requêtes des visites de suivi pour le tableau de bord (spec 2guntan/guis#54). */

export type VisitRow = {
  id: string;
  field_id: string;
  agent_name: string | null;
  visited_at: string;
  proof: 'verified' | 'outside' | 'no_position';
  distance_m: number | null;
  accuracy_m: number | null;
  stage: string;
  hilled: boolean | null;
  leaves_eaten: 'none' | 'lt10' | 'ge10' | null;
  leaf_spots: boolean | null;
  irrigation_stopped: boolean | null;
  harvest: 'no' | 'partial' | 'full';
  bags: number | null;
  bag_kg: number | null;
  harvest_kg: number | null;
  harvested_on: string | null;
  haulm_killed: boolean;
  planned_harvest_on: string | null;
  cause: string | null;
  note: string | null;
  photo_id: string;
};

export type PlannedRow = {
  id: string;
  field_id: string;
  producer_name: string;
  field_name: string | null;
  village: string | null;
  agent_id: string | null;
  agent_name: string | null;
  due_on: string;
  reason: 'manual' | 'harvest' | 'verification';
  note: string | null;
  late: boolean;
  done_at: string | null;
  done_proof: VisitRow['proof'] | null;
};

const VISIT_COLS = `v.id, v.field_id, coalesce(u.name, v.agent_name) as agent_name, v.visited_at, v.proof, v.distance_m, v.accuracy_m, v.stage,
  v.hilled, v.leaves_eaten, v.leaf_spots, v.irrigation_stopped, v.harvest, v.bags, v.bag_kg, v.harvest_kg,
  to_char(v.harvested_on, 'YYYY-MM-DD') as harvested_on, v.haulm_killed, to_char(v.planned_harvest_on, 'YYYY-MM-DD') as planned_harvest_on,
  v.cause, v.note, v.photo_id`;

const PLANNED_COLS = `pv.id, pv.field_id, p.first_name || ' ' || upper(p.last_name) as producer_name, f.name as field_name, p.village,
  pv.agent_id, u.name as agent_name, to_char(pv.due_on, 'YYYY-MM-DD') as due_on, pv.reason, pv.note,
  (pv.done_visit_id is null and pv.due_on < current_date) as late, dv.visited_at as done_at, dv.proof as done_proof`;

const PLANNED_FROM = `from planned_visits pv join fields f on f.id = pv.field_id join producers p on p.id = f.producer_id
  left join users u on u.id = pv.agent_id left join visits dv on dv.id = pv.done_visit_id`;

/** Visites d'un champ, la plus récente d'abord. */
export async function fieldVisits(fieldId: string) {
  return query<VisitRow>(`select ${VISIT_COLS} from visits v left join users u on u.id = v.agent_id where v.field_id = $1 order by v.visited_at desc`, [fieldId]);
}

/** Visites prévues encore ouvertes d'un champ. */
export async function fieldPlanned(fieldId: string) {
  return query<PlannedRow>(`select ${PLANNED_COLS} ${PLANNED_FROM} where pv.field_id = $1 and pv.done_visit_id is null order by pv.due_on`, [fieldId]);
}

/** Visites prévues ouvertes de tous les champs, les retards d'abord. */
export async function openPlanned(agent?: string) {
  const params: unknown[] = [];
  let cond = 'pv.done_visit_id is null';
  if (agent === 'aucun') cond += ' and pv.agent_id is null';
  else if (agent && /^[0-9a-f-]{36}$/i.test(agent)) {
    params.push(agent);
    cond += ' and pv.agent_id = $1::uuid';
  }
  return query<PlannedRow>(`select ${PLANNED_COLS} ${PLANNED_FROM} where ${cond} order by pv.due_on, p.last_name limit 500`, params);
}

export type AgentVisitStats = { agent_id: string | null; agent_name: string; open: number; late: number; done: number; verified: number; outside: number; no_position: number };

/**
 * Par agent : visites prévues ouvertes (dont en retard) et visites faites ces `days` derniers jours, par preuve.
 * La ligne « Sans agent » regroupe les visites prévues sans agent de suivi.
 */
export async function agentVisitStats(days = 30) {
  return query<AgentVisitStats>(
    `with planned as (
       select agent_id, count(*)::int as open, count(*) filter (where due_on < current_date)::int as late
         from planned_visits where done_visit_id is null group by agent_id),
     done as (
       select agent_id, count(*)::int as done, count(*) filter (where proof = 'verified')::int as verified,
              count(*) filter (where proof = 'outside')::int as outside, count(*) filter (where proof = 'no_position')::int as no_position
         from visits where visited_at >= now() - make_interval(days => $1) group by agent_id),
     agents as (select agent_id from planned union select agent_id from done)
     select a.agent_id, coalesce(u.name, 'Sans agent') as agent_name,
            coalesce(p.open, 0) as open, coalesce(p.late, 0) as late, coalesce(d.done, 0) as done,
            coalesce(d.verified, 0) as verified, coalesce(d.outside, 0) as outside, coalesce(d.no_position, 0) as no_position
       from agents a
       left join planned p on p.agent_id is not distinct from a.agent_id
       left join done d on d.agent_id is not distinct from a.agent_id
       left join users u on u.id = a.agent_id
      order by (a.agent_id is null), u.name`,
    [days],
  );
}

/** Agents qui peuvent recevoir une visite prévue. */
export async function visitAgents() {
  return query<{ id: string; name: string }>(`select id, name from users where role = 'agent' and active order by name`);
}

/**
 * Prévoit une visite pour chaque champ : l'agent choisi, sinon l'agent de suivi du champ.
 * Un champ qui a déjà une visite prévue ouverte n'en reçoit pas une seconde. Rend le nombre créé.
 */
export async function planVisits(c: PoolClient, fieldIds: string[], o: { due_on: string; agent_id: string | null; note: string | null; by: string }) {
  if (!fieldIds.length) return 0;
  const r = await c.query(
    `insert into planned_visits (field_id, agent_id, due_on, reason, note, created_by)
     select f.id, coalesce($2::uuid, field_follow_agent(f.id)), $3::date, 'manual', $4, $5
       from fields f where f.id = any($1::uuid[])
        and not exists (select 1 from planned_visits pv where pv.field_id = f.id and pv.done_visit_id is null)`,
    [fieldIds, o.agent_id, o.due_on, o.note, o.by],
  );
  return r.rowCount ?? 0;
}
