import 'server-only';
import { one, query } from '@/lib/db';
import type { FieldStatus } from '@/lib/labels';

/**
 * Rapport de campagne (spec 2guntan/guis#56, CONTEXT.md « Rapport de campagne », « Rendement ») : calculé à la
 * demande, pour toute la campagne ou une commune. Rendement = poids récolté déclaré par les visites ÷ surface
 * mesurée, sur les champs dont la récolte est complète. Pas de rendement estimé par satellite.
 */

/** Champs du périmètre ($1 : commune, null = toutes). */
const SCOPE = `select f.*, p.commune, p.village from fields f join producers p on p.id = f.producer_id where ($1::text is null or p.commune = $1)`;

/** Récolte déclarée de chaque champ : poids total, complète ou non, dernière date. */
const HARVEST = `select v.field_id, sum(v.harvest_kg)::float8 as kg, bool_or(v.harvest = 'full') as full, max(v.harvested_on) as last_on
                   from visits v where v.harvest <> 'no' group by v.field_id`;

/** Champs où une récolte non déclarée a été détectée : alerte en cours, envoyée par courriel ou marquée vue. */
const UNDECLARED = `select s.field_id from field_status s where s.alerts @> '[{"code": "undeclared_harvest"}]'
                    union select field_id from alert_emails where code = 'undeclared_harvest'
                    union select field_id from alert_reviews where code = 'undeclared_harvest'`;

export type ReportTotals = {
  producers: number;
  fields: number;
  fields_with_contour: number;
  declared_ha: number;
  validated_ha: number;
  measured_ha: number;
  seeds_kg: number;
  visits: number;
  visits_verified: number;
  visits_outside: number;
  visits_no_position: number;
  planned_open: number;
  planned_late: number;
  fields_ready: number;
  fields_harvested_sat: number;
  fields_harvest_declared: number;
  fields_harvest_full: number;
  harvest_kg: number;
  full_kg: number;
  full_measured_ha: number;
  seeds_kg_harvested: number;
  undeclared_detected: number;
  undeclared_confirmed: number;
};

export async function reportTotals(commune: string | null): Promise<ReportTotals> {
  return (await one<ReportTotals>(
    `with f as (${SCOPE}), h as (${HARVEST}), u as (${UNDECLARED}),
          pr as (select p.* from producers p where ($1::text is null or p.commune = $1))
     select (select count(*)::int from pr) as producers,
            (select count(*)::int from f) as fields,
            (select count(*)::int from f where geom is not null) as fields_with_contour,
            (select coalesce(sum(area_declared_ha), 0)::float8 from f) as declared_ha,
            (select coalesce(sum(area_validated_ha), 0)::float8 from pr) as validated_ha,
            (select coalesce(sum(area_measured_ha), 0)::float8 from f) as measured_ha,
            (select coalesce(sum(s.quantity_kg), 0)::float8 from seed_distributions s join pr on pr.id = s.producer_id) as seeds_kg,
            (select count(*)::int from visits v join f on f.id = v.field_id) as visits,
            (select count(*)::int from visits v join f on f.id = v.field_id where v.proof = 'verified') as visits_verified,
            (select count(*)::int from visits v join f on f.id = v.field_id where v.proof = 'outside') as visits_outside,
            (select count(*)::int from visits v join f on f.id = v.field_id where v.proof = 'no_position') as visits_no_position,
            (select count(*)::int from planned_visits pv join f on f.id = pv.field_id where pv.done_visit_id is null) as planned_open,
            (select count(*)::int from planned_visits pv join f on f.id = pv.field_id where pv.done_visit_id is null and pv.due_on < current_date) as planned_late,
            (select count(*)::int from field_status s join f on f.id = s.field_id where s.status = 'ready') as fields_ready,
            (select count(*)::int from field_status s join f on f.id = s.field_id where s.status = 'harvested') as fields_harvested_sat,
            (select count(*)::int from h join f on f.id = h.field_id) as fields_harvest_declared,
            (select count(*)::int from h join f on f.id = h.field_id where h.full) as fields_harvest_full,
            (select coalesce(sum(h.kg), 0)::float8 from h join f on f.id = h.field_id) as harvest_kg,
            (select coalesce(sum(h.kg), 0)::float8 from h join f on f.id = h.field_id where h.full and f.area_measured_ha > 0) as full_kg,
            (select coalesce(sum(f.area_measured_ha), 0)::float8 from h join f on f.id = h.field_id where h.full and f.area_measured_ha > 0) as full_measured_ha,
            (select coalesce(sum(s.quantity_kg), 0)::float8 from seed_distributions s
              where s.producer_id in (select f.producer_id from h join f on f.id = h.field_id)) as seeds_kg_harvested,
            (select count(*)::int from u join f on f.id = u.field_id) as undeclared_detected,
            (select count(distinct v.field_id)::int from visits v join f on f.id = v.field_id where v.cause = 'harvest_confirmed') as undeclared_confirmed`,
    [commune],
  ))!;
}

export async function reportStatuses(commune: string | null) {
  return query<{ status: FieldStatus; n: number }>(
    `with f as (${SCOPE})
     select case when f.geom is null then 'none' else coalesce(s.status, 'waiting') end as status, count(*)::int as n
       from f left join field_status s on s.field_id = f.id group by 1 order by 2 desc`,
    [commune],
  );
}

export async function reportAlerts(commune: string | null) {
  return query<{ code: string; n: number; early: number }>(
    `with f as (${SCOPE})
     select a->>'code' as code, count(*)::int as n, count(*) filter (where coalesce((a->>'early')::boolean, false))::int as early
       from f join field_status s on s.field_id = f.id cross join lateral jsonb_array_elements(open_alerts(f.id, s.alerts)) a
      group by 1 order by 2 desc`,
    [commune],
  );
}

export type CommuneLine = {
  commune: string;
  producers: number;
  fields: number;
  measured_ha: number;
  harvest_kg: number;
  full_kg: number;
  full_measured_ha: number;
  undeclared_detected: number;
  undeclared_confirmed: number;
};

/** Une ligne par commune (rapport de toute la campagne). */
export async function reportByCommune() {
  return query<CommuneLine>(
    `with f as (${SCOPE}), h as (${HARVEST}), u as (${UNDECLARED})
     select coalesce(f.commune, 'Sans commune') as commune, count(distinct f.producer_id)::int as producers, count(*)::int as fields,
            coalesce(sum(f.area_measured_ha), 0)::float8 as measured_ha, coalesce(sum(h.kg), 0)::float8 as harvest_kg,
            coalesce(sum(h.kg) filter (where h.full and f.area_measured_ha > 0), 0)::float8 as full_kg,
            coalesce(sum(f.area_measured_ha) filter (where h.full and f.area_measured_ha > 0), 0)::float8 as full_measured_ha,
            count(u.field_id)::int as undeclared_detected,
            count(*) filter (where exists (select 1 from visits v where v.field_id = f.id and v.cause = 'harvest_confirmed'))::int as undeclared_confirmed
       from f left join h on h.field_id = f.id left join u on u.field_id = f.id
      group by 1 order by 1`,
    [null],
  );
}

export type HarvestLine = {
  field_id: string;
  producer: string;
  village: string | null;
  commune: string | null;
  field_name: string | null;
  measured_ha: number | null;
  kg: number;
  full: boolean;
  last_on: string | null;
  seeds_kg: number | null;
};

/** Champs avec une récolte déclarée, du meilleur rendement au moins bon. */
export async function reportHarvests(commune: string | null) {
  return query<HarvestLine>(
    `with f as (${SCOPE}), h as (${HARVEST})
     select f.id as field_id, p.first_name || ' ' || upper(p.last_name) as producer, f.village, f.commune, f.name as field_name,
            f.area_measured_ha::float8 as measured_ha, h.kg, h.full, to_char(h.last_on, 'YYYY-MM-DD') as last_on,
            (select sum(s.quantity_kg)::float8 from seed_distributions s where s.producer_id = f.producer_id) as seeds_kg
       from f join h on h.field_id = f.id join producers p on p.id = f.producer_id
      order by h.full desc, case when f.area_measured_ha > 0 then h.kg / f.area_measured_ha end desc nulls last, p.last_name`,
    [commune],
  );
}

export async function reportCommunes() {
  return (await query<{ name: string }>(`select distinct commune as name from producers where commune is not null order by 1`)).map((r) => r.name);
}

/** Rendement en t/ha, ou null sans surface. */
export const yieldTha = (kg: number, ha: number | null | undefined) => (ha && ha > 0 ? kg / 1000 / ha : null);
