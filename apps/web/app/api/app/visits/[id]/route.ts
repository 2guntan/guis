import { z } from 'zod';
import { ApiError, body, handle, json, uuid } from '@/lib/api';
import { tx } from '@/lib/db';
import { assertCanEdit } from '@/lib/scope';
import { logEvent } from '@/lib/journal';
import { VISIT_PROOF_M } from '@/lib/visits';

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const yesNo = z.boolean().nullish();

/** Visite de suivi saisie dans l'app (spec 2guntan/guis#54, ADR-0006). */
const Visit = z
  .object({
    field_id: uuid,
    visited_at: z.string().datetime({ offset: true }),
    lat: z.number().min(-90).max(90).nullish(),
    lng: z.number().min(-180).max(180).nullish(),
    accuracy_m: z.number().nonnegative().max(100000).nullish(),
    stage: z.enum(['not_emerged', 'leaves', 'cover', 'buds', 'flowering', 'yellowing', 'dry']),
    hilled: yesNo,
    leaves_eaten: z.enum(['none', 'lt10', 'ge10']).nullish(),
    leaf_spots: yesNo,
    irrigation_stopped: yesNo,
    harvest: z.enum(['no', 'partial', 'full']).default('no'),
    bags: z.number().int().min(1).max(100000).nullish(),
    bag_kg: z.number().positive().max(200).nullish(),
    harvested_on: day.nullish(),
    haulm_killed: z.boolean().default(false),
    planned_harvest_on: day.nullish(),
    cause: z.enum(['harvest_confirmed', 'haulm_killing', 'crop_dead', 'wrong_contour', 'harvest_forgotten']).nullish(),
    note: z.string().trim().max(500).nullish(),
    photo_id: uuid,
    planned_visit_id: uuid.nullish(),
  })
  .refine((v) => v.harvest === 'no' || (v.bags != null && v.bag_kg != null && v.harvested_on != null), {
    message: 'Récolte : nombre de sacs, poids d’un sac et date à remplir.',
    path: ['harvest'],
  })
  .refine((v) => !v.haulm_killed || v.planned_harvest_on != null, {
    message: 'Défanage : date de récolte prévue à remplir.',
    path: ['planned_harvest_on'],
  });

/**
 * Enregistre une visite de suivi. Une visite envoyée ne se modifie plus : un second envoi du même identifiant
 * (reprise après coupure) est accepté sans rien changer. La preuve est calculée ici, contre le contour du champ.
 */
export const PUT = handle<{ params: Promise<{ id: string }> }>(async (req, user, { params }) => {
  const id = uuid.parse((await params).id);
  const v = await body(req, Visit);
  const created = await tx(async (c) => {
    if ((await c.query('select 1 from visits where id = $1', [id])).rowCount) return false;
    const f = await c.query<{ producer_id: string }>('select producer_id from fields where id = $1', [v.field_id]);
    if (!f.rows[0]) throw new ApiError(409, 'Ce champ est inconnu du serveur : envoyez d’abord la fiche du champ.');
    await assertCanEdit(c, user, f.rows[0].producer_id);
    const photo = await c.query<{ uploaded_by: string | null }>('select uploaded_by from photos where id = $1', [v.photo_id]);
    if (!photo.rows[0]) throw new ApiError(409, 'La photo de la visite n’est pas encore arrivée : réessayez.');
    if (user.role !== 'admin' && photo.rows[0].uploaded_by && photo.rows[0].uploaded_by !== user.id) {
      throw new ApiError(403, 'Cette photo a été déposée par un autre compte.');
    }
    const hasPos = v.lat != null && v.lng != null;
    await c.query(
      `insert into visits (id, field_id, agent_id, agent_name, visited_at, lat, lng, accuracy_m, distance_m, proof, stage, hilled, leaves_eaten,
                           leaf_spots, irrigation_stopped, harvest, bags, bag_kg, harvested_on, haulm_killed, planned_harvest_on, cause, note,
                           photo_id, planned_visit_id)
       select $1, $2, $3, $4, $5, $6::float8, $7::float8, $8::real, d.m,
              case when not $9::boolean or f.geom is null then 'no_position'
                   when d.m <= $10 and coalesce($8::real, 1e9) <= $10 then 'verified' else 'outside' end,
              $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25
         from fields f
         cross join lateral (select case when $9::boolean and f.geom is not null
                                         then st_distance(f.geom::geography, st_setsrid(st_makepoint($7::float8, $6::float8), 4326)::geography)::real end as m) d
        where f.id = $2`,
      [
        id, v.field_id, user.id, user.name, v.visited_at, hasPos ? v.lat : null, hasPos ? v.lng : null, v.accuracy_m ?? null, hasPos,
        VISIT_PROOF_M, v.stage, v.hilled ?? null, v.leaves_eaten ?? null, v.leaf_spots ?? null, v.irrigation_stopped ?? null, v.harvest,
        v.harvest === 'no' ? null : v.bags, v.harvest === 'no' ? null : v.bag_kg, v.harvest === 'no' ? null : v.harvested_on,
        v.haulm_killed, v.haulm_killed ? v.planned_harvest_on : null, v.cause ?? null, v.note || null, v.photo_id, v.planned_visit_id ?? null,
      ],
    );
    await logEvent(c, { actor: user, action: 'visit_create', object: { type: 'field', id: v.field_id }, detail: v.harvest === 'no' ? null : 'récolte' });
    return true;
  });
  return json({ ok: true, existing: !created });
}, { can: 'edit_data' });
