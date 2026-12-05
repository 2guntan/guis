-- =============================================================================
-- 0018_courriel_alertes.sql — courriel d'alertes quotidien (spec 2guntan/guis#55)
--
-- * `users.email` : adresse facultative ; les comptes admin et coordinateur actifs qui en ont une
--   reçoivent le courriel d'alertes.
-- * `alert_emails` : récoltes non déclarées déjà envoyées (une alerte = un champ et la date de son image) :
--   une alerte envoyée ne l'est jamais deux fois.
-- Le worker envoie au plus un courriel par jour (`worker_state`, clé `email`).
-- =============================================================================

alter table users add column email text check (email is null or email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$');

create table alert_emails (
  field_id    uuid not null references fields(id) on delete cascade,
  code        text not null,
  alert_date  date not null,
  sent_at     timestamptz not null default now(),
  primary key (field_id, code, alert_date)
);
