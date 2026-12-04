-- =============================================================================
-- 0016_recoltes.sql — surveillance des récoltes non déclarées (spec 2guntan/guis#53, ADR-0007)
--
-- * NDVI pixel par pixel : `ndvi_points.px` garde, pour chaque image claire, le NDVI de
--   chaque pixel du champ ({"<epsg>:<colonne>:<ligne>": ndvi}, grille de 10 m de la zone UTM).
--   Null : image mesurée avant cette migration ; le worker la relit une fois.
-- * Deux statuts de plus, découpés dans la fin de cycle : « Prêt à récolter », « Récolté ».
-- * Cycle de chaque variété (jours du semis à la récolte normale), 90 par défaut.
-- * `field_harvest_events` : récoltes déclarées et défanages d'un champ, lus par le worker.
--   Vide ici ; les visites de suivi (spec #54) la remplacent.
-- =============================================================================

alter table ndvi_points add column px jsonb;

alter table field_status drop constraint field_status_status_check;
alter table field_status add constraint field_status_status_check
  check (status in ('waiting', 'bare', 'emergence', 'growth', 'peak', 'senescence', 'ready', 'harvested'));
alter table field_status add column bare_pct real;   -- surface dénudée à la dernière image claire, en %

alter table varieties add column cycle_days integer check (cycle_days is null or cycle_days between 40 and 200);

-- Cycle d'un champ : le plus court parmi les variétés des remises de son producteur (un champ ne porte pas
-- de variété), 90 jours si aucune n'est connue. Le plus court donne le moins de fausses alertes « prématurée ».
create or replace function field_cycle_days(p_field uuid) returns integer language sql stable as $$
  select coalesce(min(v.cycle_days), 90)
    from fields f
    join seed_distributions s on s.producer_id = f.producer_id
    join varieties v on v.name = s.variety
   where f.id = p_field;
$$;

-- Récoltes déclarées et défanages d'un champ : kind = 'harvest_partial' | 'harvest_full' | 'haulm_killing',
-- `on_date` = date de la récolte ou du défanage, `planned_on` = date de récolte prévue (défanage).
create or replace function field_harvest_events(p_field uuid)
  returns table (kind text, on_date date, planned_on date) language sql stable as $$
  select null::text, null::date, null::date where false;
$$;
