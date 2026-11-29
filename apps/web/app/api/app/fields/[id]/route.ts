import { z } from 'zod';
import { ApiError, body, handle, json, uuid } from '@/lib/api';
import { tx } from '@/lib/db';
import { assertNotEditedElsewhere, assertOwnPhoto } from '@/lib/conflict';
import { assertCanEdit } from '@/lib/scope';
import { changedFields, logEvent, snapshot } from '@/lib/journal';

// Journal (spec 2guntan/guis#49) : seuls les noms des cases modifiées sont gardés, jamais les valeurs.
const STATE = `select name, contour, area_declared_ha, sown_on, irrigation, water_source, photo_ids from fields where id = $1`;
const LABELS = {
  name: 'nom', contour: 'contour', area_declared_ha: 'surface déclarée', sown_on: 'date de semis', irrigation: 'irrigation',
  water_source: 'source d’eau',
};

const opt = z.string().trim().max(100).nullish().transform((v) => (v ? v : null));

const Point = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  accuracy_m: z.number().nonnegative().nullish(),
  captured_at: z.string().nullish(),
});

const Field = z.object({
  producer_id: uuid,
  name: opt,
  contour: z.array(Point).max(2000).default([]),
  area_declared_ha: z.number().positive().max(1000).nullish(),
  sown_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish(),
  irrigation: opt,
  water_source: opt,
  // Photos du champ (de zéro à cinq) : la liste envoyée remplace celle du serveur.
  photo_ids: z.array(uuid).max(5).nullish(),
  // App d'avant les photos multiples (version 49 et moins) : une seule photo, seulement ajoutée.
  photo_id: uuid.nullish(),
  // Dernière modification connue du téléphone (ADR-0004) ; absente : l'envoi remplace la version du serveur.
  base_edited_at: z.string().datetime({ offset: true }).nullable().optional(),
});

/** Polygone GeoJSON fermé ([lng, lat]) à partir des sommets relevés, ou null sous 3 sommets. */
function polygon(points: { lat: number; lng: number }[]) {
  if (points.length < 3) return null;
  const ring = points.map((p) => [p.lng, p.lat]);
  ring.push([points[0].lng, points[0].lat]);
  return { type: 'Polygon', coordinates: [ring] };
}

/** Enregistre un champ (création ou mise à jour, par identifiant). Un nouveau contour lance le calcul satellite. */
export const PUT = handle<{ params: Promise<{ id: string }> }>(async (req, user, { params }) => {
  const id = uuid.parse((await params).id);
  const f = await body(req, Field);
  const geom = polygon(f.contour);
  await tx(async (c) => {
    // Producteur fusionné par l'admin : le champ rejoint le producteur gardé.
    const m = await c.query<{ new_id: string }>('select new_id from producer_merges where old_id = $1', [f.producer_id]);
    if (m.rows[0]) f.producer_id = m.rows[0].new_id;
    await assertCanEdit(c, user, f.producer_id);
    await assertNotEditedElsewhere(c, 'fields', id, user.id, f.base_edited_at, 'Ce champ');
    const photoIds = f.photo_ids ? [...new Set(f.photo_ids)] : null;
    await assertOwnPhoto(c, 'fields', id, user, photoIds ?? f.photo_id);
    const before = await snapshot(c, STATE, id);
    if (geom) {
      const v = await c.query<{ ok: boolean; reason: string; m2: number }>(
        `select st_isvalid(g) as ok, st_isvalidreason(g) as reason, st_area(g::geography) as m2
           from (select st_setsrid(st_geomfromgeojson($1), 4326) as g) x`,
        [JSON.stringify(geom)],
      );
      if (!v.rows[0].ok) throw new ApiError(422, 'Le contour se croise : reprenez le tour du champ dans l’ordre.');
      if (v.rows[0].m2 < 100) throw new ApiError(422, 'Le contour fait moins de 100 m² : reprenez le tour du champ.');
    }
    const r = await c.query(
      `insert into fields (id, producer_id, name, geom, contour, area_declared_ha, sown_on, irrigation, water_source, photo_ids, created_by,
                           edited_at, edited_by)
       values ($1, $2, $3, case when $4::text is null then null else st_setsrid(st_geomfromgeojson($4), 4326) end, $5, $6, $7, $8, $9,
               coalesce($10::uuid[], array_remove(array[$12::uuid], null)), $11, now(), $11)
       on conflict (id) do update set name = excluded.name, geom = excluded.geom, contour = excluded.contour,
         area_declared_ha = excluded.area_declared_ha, sown_on = excluded.sown_on, irrigation = excluded.irrigation,
         water_source = excluded.water_source,
         -- Liste reçue : elle remplace. Ancienne app : sa photo s'ajoute si elle manque, rien n'est retiré.
         photo_ids = case
           when $10::uuid[] is not null then $10::uuid[]
           when $12::uuid is null or $12::uuid = any(fields.photo_ids) or cardinality(fields.photo_ids) >= 5 then fields.photo_ids
           else fields.photo_ids || $12::uuid
         end,
         updated_at = now(), edited_at = now(), edited_by = excluded.edited_by
       where fields.producer_id = excluded.producer_id`,
      [id, f.producer_id, f.name, geom ? JSON.stringify(geom) : null, JSON.stringify(f.contour), f.area_declared_ha ?? null, f.sown_on ?? null,
       f.irrigation, f.water_source, photoIds, user.id, f.photo_id ?? null],
    );
    if (r.rowCount === 0) throw new ApiError(409, 'Ce champ appartient à un autre producteur.');
    const after = (await snapshot(c, STATE, id))!;
    const changed = changedFields(before, after, LABELS);
    if (!before || changed.length) {
      await logEvent(c, {
        actor: user,
        action: before ? 'field_update' : 'field_create',
        object: { type: 'field', id },
        detail: before ? changed.join(', ') : null,
      });
    }
    const was = new Set((before?.photo_ids as string[] | null) ?? []);
    const now = new Set((after.photo_ids as string[] | null) ?? []);
    for (const ph of now) if (!was.has(ph)) await logEvent(c, { actor: user, action: 'photo_add', object: { type: 'field', id }, detail: `photo ${ph}` });
    for (const ph of was) if (!now.has(ph)) await logEvent(c, { actor: user, action: 'photo_remove', object: { type: 'field', id }, detail: `photo ${ph}` });
  });
  return json({ ok: true });
}, { can: 'edit_data' });
