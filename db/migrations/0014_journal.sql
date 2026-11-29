-- =============================================================================
-- 0014_journal.sql — journal d'activité pour l'admin (spec 2guntan/guis#49)
--
-- Une ligne par action réussie (et par connexion refusée) : qui, quoi, sur quel objet, d'où.
-- Aucun secret, aucune valeur de fiche : seulement des identifiants et le nom des cases modifiées.
-- Remplace account_events (0010), dont les lignes sont reprises avec le préfixe « user_ ».
-- Les lignes de plus de 12 mois sont effacées par le serveur web (lib/journal.ts).
-- =============================================================================

create table activity_events (
  id           bigint generated always as identity primary key,
  at           timestamptz not null default now(),
  actor_id     uuid references users(id) on delete set null,
  -- Nom au moment de l'action : la ligne reste lisible après la suppression du compte.
  actor_name   text,
  action       text not null check (action in (
                 'login', 'login_failed', 'login_blocked', 'logout',
                 'producer_create', 'producer_update', 'field_create', 'field_update', 'photo_add', 'photo_remove',
                 'attribution_add', 'attribution_remove', 'duplicate_decide', 'alerts_review', 'export',
                 'user_create', 'user_update', 'user_role', 'user_reset', 'user_deactivate', 'user_reactivate', 'user_delete')),
  object_type  text check (object_type in ('user', 'producer', 'field', 'photo', 'duplicate', 'commune', 'export')),
  object_id    text,
  detail       text,
  source       text not null default 'web' check (source in ('web', 'app')),
  ip           inet
);
create index activity_events_at_idx on activity_events (at desc);
create index activity_events_actor_idx on activity_events (actor_id, at desc);
create index activity_events_object_idx on activity_events (object_type, object_id, at desc);

insert into activity_events (at, actor_id, actor_name, action, object_type, object_id, detail, source)
select e.at, e.actor_id, a.name, 'user_' || e.action, 'user', e.target_id::text, e.detail, 'web'
  from account_events e left join users a on a.id = e.actor_id
 order by e.id;

drop table account_events;
