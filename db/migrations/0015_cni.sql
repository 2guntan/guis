-- =============================================================================
-- 0015_cni.sql — numéro de carte nationale d'identité du producteur (spec 2guntan/guis#51)
--
-- Facultatif, unique, 13 ou 14 caractères (chiffres, ou lettres et chiffres pour les
-- cartes récentes), sans espace ni tiret, lettres en majuscules : l'API normalise avant
-- d'écrire. Seul le numéro est gardé, jamais la photo de la carte (ADR-0005).
-- =============================================================================

alter table producers add column national_id text
  constraint producers_national_id_format check (national_id is null or national_id ~ '^[A-Z0-9]{13,14}$');

create unique index producers_national_id_uq on producers (national_id) where national_id is not null;
