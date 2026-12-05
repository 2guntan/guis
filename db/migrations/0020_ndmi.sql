-- NDMI (spec #58) : humidité de la végétation, (B08 − B11) / (B08 + B11), gardé à côté du NDVI de chaque image.
-- Indicatif, affiché sur la courbe d'un champ, sans alerte.
-- `ndmi_read` : l'image a été lue depuis l'ajout du NDMI. Les images claires plus anciennes sont relues une fois
-- par le worker pour remplir le NDMI.
alter table ndvi_points add column ndmi real;
alter table ndvi_points add column ndmi_read boolean not null default false;
