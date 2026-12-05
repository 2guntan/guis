-- =============================================================================
-- 0019_vigueur.sql — vigueur et données pour le rendement (spec 2guntan/guis#57)
--
-- * `field_status.green_days` : durée verte (jours entre la première et la dernière image claire à NDVI ≥ 0,45),
--   gardée avec le pic pour estimer le rendement à la campagne suivante, à partir des poids récoltés.
-- * `field_vigour(p_field)` : pic NDVI du champ classé contre les champs de la campagne qui ont passé leur pic
--   (1 faible, 2 moyenne, 3 forte : un tiers chacun). Null avant le pic, en suivi indicatif, ou avec moins de
--   6 champs comparables. Ce n'est pas un rendement.
-- =============================================================================

alter table field_status add column green_days integer;

create or replace function field_vigour(p_field uuid) returns table (tier integer, peers integer) language sql stable as $$
  with past as (
    select s.field_id, s.peak_ndvi from field_status s
     where s.status in ('senescence', 'ready', 'harvested') and s.peak_ndvi is not null and not s.indicative),
  ranked as (select field_id, ntile(3) over (order by peak_ndvi, field_id) as tier, count(*) over () as peers from past)
  select tier::int, peers::int from ranked where field_id = p_field and peers >= 6;
$$;
