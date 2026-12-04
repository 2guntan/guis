-- =============================================================================
-- 0017_visites.sql — visites de suivi, visites prévues et récoltes déclarées
-- (spec 2guntan/guis#54, ADR-0006, ADR-0007)
--
-- * `visits` : visite de suivi saisie dans l'app (identifiant créé par le téléphone), jamais
--   modifiée après envoi. Le serveur calcule la distance au contour et la preuve :
--   `verified` (50 m au plus, précision de 50 m ou mieux), `outside`, `no_position`.
-- * `planned_visits` : visite demandée pour un champ, à la main (admin, coordinateur) ou
--   automatiquement : visite de récolte (champ prêt à récolter), visite de vérification
--   (récolte non déclarée). Faite par la première visite du champ après sa création.
-- * `field_harvest_events` lit maintenant les récoltes et défanages des visites.
-- =============================================================================

create table visits (
  id                  uuid primary key,
  field_id            uuid not null references fields(id) on delete cascade,
  agent_id            uuid references users(id) on delete set null,
  agent_name          text,                                  -- lisible après la suppression du compte
  visited_at          timestamptz not null,                  -- heure du téléphone
  received_at         timestamptz not null default now(),    -- heure de réception par le serveur
  lat                 double precision,
  lng                 double precision,
  accuracy_m          real,
  distance_m          real,                                  -- distance au contour (0 dans le champ)
  proof               text not null check (proof in ('verified', 'outside', 'no_position')),
  stage               text not null check (stage in ('not_emerged', 'leaves', 'cover', 'buds', 'flowering', 'yellowing', 'dry')),
  hilled              boolean,
  leaves_eaten        text check (leaves_eaten in ('none', 'lt10', 'ge10')),
  leaf_spots          boolean,
  irrigation_stopped  boolean,
  harvest             text not null default 'no' check (harvest in ('no', 'partial', 'full')),
  bags                integer check (bags is null or bags between 1 and 100000),
  bag_kg              real check (bag_kg is null or (bag_kg > 0 and bag_kg <= 200)),
  harvest_kg          real generated always as (bags * bag_kg) stored,
  harvested_on        date,
  haulm_killed        boolean not null default false,
  planned_harvest_on  date,
  cause               text check (cause in ('harvest_confirmed', 'haulm_killing', 'crop_dead', 'wrong_contour', 'harvest_forgotten')),
  note                text,
  photo_id            uuid not null,
  planned_visit_id    uuid,
  constraint visits_harvest_complete check (harvest = 'no' or (bags is not null and bag_kg is not null and harvested_on is not null)),
  constraint visits_haulm_complete check (not haulm_killed or planned_harvest_on is not null)
);
create index visits_field_idx on visits (field_id, visited_at desc);
create index visits_agent_idx on visits (agent_id, visited_at desc);

create table planned_visits (
  id             uuid primary key default gen_random_uuid(),
  field_id       uuid not null references fields(id) on delete cascade,
  agent_id       uuid references users(id) on delete set null,   -- agent de suivi ; null : sans agent
  due_on         date not null,
  reason         text not null check (reason in ('manual', 'harvest', 'verification')),
  note           text,
  alert_date     date,                                           -- vérification : date de l'image de l'alerte
  created_by     uuid references users(id) on delete set null,   -- null : automatique
  created_at     timestamptz not null default now(),
  done_visit_id  uuid references visits(id) on delete set null
);
create index planned_visits_open_idx on planned_visits (field_id) where done_visit_id is null;
create index planned_visits_agent_idx on planned_visits (agent_id) where done_visit_id is null;

-- La visite de vérification qui ferme une alerte en garde la trace.
alter table alert_reviews add column visit_id uuid references visits(id) on delete set null;

-- Agent de suivi d'un champ : celui qui l'a relevé s'il a toujours la commune du producteur,
-- sinon un agent de la commune (le premier par nom), sinon null.
create or replace function field_follow_agent(p_field uuid) returns uuid language sql stable as $$
  select coalesce(
    (select f.created_by from fields f join producers p on p.id = f.producer_id
       join agent_communes ac on ac.user_id = f.created_by and ac.commune = p.commune
      where f.id = p_field),
    (select u.id from fields f join producers p on p.id = f.producer_id
       join agent_communes ac on ac.commune = p.commune join users u on u.id = ac.user_id and u.active and u.role = 'agent'
      where f.id = p_field order by u.name, u.id limit 1));
$$;

-- Visites automatiques, appelées par le worker après chaque calcul d'un champ :
-- * une visite de récolte par champ, quand il devient prêt à récolter (ou récolté), pour peser ;
-- * une visite de vérification à 2 jours pour chaque nouvelle récolte non déclarée encore à vérifier.
create or replace function plan_auto_visits(p_field uuid) returns integer language plpgsql as $$
declare
  st record;
  a jsonb;
  n integer := 0;
begin
  select s.status, s.alerts, f.sown_on into st from field_status s join fields f on f.id = s.field_id where s.field_id = p_field;
  if not found then return 0; end if;
  if st.status in ('ready', 'harvested') and not exists (select 1 from planned_visits where field_id = p_field and reason = 'harvest') then
    insert into planned_visits (field_id, agent_id, due_on, reason)
    values (p_field, field_follow_agent(p_field),
            greatest(current_date + 2, coalesce(st.sown_on + field_cycle_days(p_field), current_date + 2)), 'harvest');
    n := n + 1;
  end if;
  for a in select x from jsonb_array_elements(open_alerts(p_field, st.alerts)) x where x->>'code' = 'undeclared_harvest' loop
    if not exists (select 1 from planned_visits where field_id = p_field and reason = 'verification'
                     and alert_date is not distinct from (a->>'date')::date) then
      insert into planned_visits (field_id, agent_id, due_on, reason, alert_date)
      values (p_field, field_follow_agent(p_field), current_date + 2, 'verification', (a->>'date')::date);
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;

-- Une visite reçue : elle fait les visites prévues ouvertes du champ créées avant elle, ferme l'alerte
-- de récolte non déclarée quand la vérification en donne la cause, et relance le calcul du champ
-- (une récolte déclarée ou un défanage change l'alerte).
create or replace function visits_after_insert() returns trigger language plpgsql as $$
begin
  update planned_visits set done_visit_id = new.id
   where field_id = new.field_id and done_visit_id is null and created_at <= new.received_at;
  if new.cause in ('harvest_confirmed', 'crop_dead', 'wrong_contour') then
    insert into alert_reviews (field_id, code, reviewed_by, visit_id) values (new.field_id, 'undeclared_harvest', new.agent_id, new.id)
    on conflict (field_id, code) do update set reviewed_by = excluded.reviewed_by, reviewed_at = now(), visit_id = excluded.visit_id;
  end if;
  perform enqueue_field(new.field_id);
  return new;
end $$;
create trigger visits_after_insert after insert on visits for each row execute function visits_after_insert();

create or replace function field_harvest_events(p_field uuid)
  returns table (kind text, on_date date, planned_on date) language sql stable as $$
  select case v.harvest when 'full' then 'harvest_full' else 'harvest_partial' end, coalesce(v.harvested_on, v.visited_at::date), null::date
    from visits v where v.field_id = p_field and v.harvest in ('partial', 'full')
  union all
  select 'haulm_killing', v.visited_at::date, v.planned_harvest_on
    from visits v where v.field_id = p_field and v.haulm_killed;
$$;

-- Journal d'activité : visites saisies et prévues.
alter table activity_events drop constraint activity_events_action_check;
alter table activity_events add constraint activity_events_action_check check (action in (
  'login', 'login_failed', 'login_blocked', 'logout',
  'producer_create', 'producer_update', 'field_create', 'field_update', 'photo_add', 'photo_remove',
  'attribution_add', 'attribution_remove', 'duplicate_decide', 'alerts_review', 'export',
  'user_create', 'user_update', 'user_role', 'user_reset', 'user_deactivate', 'user_reactivate', 'user_delete',
  'visit_create', 'visit_plan'));
alter table activity_events drop constraint activity_events_object_type_check;
alter table activity_events add constraint activity_events_object_type_check
  check (object_type in ('user', 'producer', 'field', 'photo', 'duplicate', 'commune', 'export', 'visit'));
