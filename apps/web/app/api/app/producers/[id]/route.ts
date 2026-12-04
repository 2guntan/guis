import { z } from 'zod';
import { ApiError, body, handle, json, uuid } from '@/lib/api';
import { one, tx } from '@/lib/db';
import { normalizePhone } from '@/lib/phone';
import { CNI_FORMAT, CNI_RE, normalizeCni } from '@/lib/cni';
import { assertNotEditedElsewhere, assertOwnPhoto } from '@/lib/conflict';
import { assertCanEdit } from '@/lib/scope';
import { changedFields, logEvent, snapshot } from '@/lib/journal';

// Journal (spec 2guntan/guis#49) : seuls les noms des cases modifiées sont gardés, jamais les valeurs.
const STATE = `select last_name, first_name, phone, member_card, national_id, sex, village, photo_id,
  (select jsonb_agg(jsonb_build_array(s.id, s.variety, s.quantity_kg, s.received_on) order by s.id) from seed_distributions s where s.producer_id = p.id) as seeds
  from producers p where p.id = $1`;
const LABELS = {
  last_name: 'nom', first_name: 'prénom', phone: 'téléphone', member_card: 'carte de membre', national_id: 'numéro CNI', sex: 'sexe', village: 'village',
  photo_id: 'photo', seeds: 'semences',
};

const opt = z.string().trim().max(200).nullish().transform((v) => (v ? v : null));
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish();

const Producer = z.object({
  last_name: z.string().trim().min(1).max(100),
  first_name: z.string().trim().min(1).max(100),
  phone: opt,
  member_card: opt,
  // Facultatif (spec #51) : un champ absent (ancienne version de l'app) laisse le numéro du serveur inchangé.
  national_id: z
    .string()
    .max(40)
    .nullish()
    .transform((v) => (v === undefined ? undefined : normalizeCni(v)))
    .refine((v) => v == null || CNI_RE.test(v), CNI_FORMAT),
  sex: z.enum(['F', 'H']).nullish(),
  village: opt,
  photo_id: uuid.nullish(),
  consent_at: z.string().datetime({ offset: true }),
  seeds: z
    .array(z.object({ id: uuid, variety: z.string().trim().min(1).max(100), quantity_kg: z.number().positive().max(100000), received_on: day }))
    .max(50)
    .default([]),
  deleted_seed_ids: z.array(uuid).max(50).default([]),
  // Dernière modification connue du téléphone (ADR-0004) ; absente : l'envoi remplace la version du serveur.
  base_edited_at: z.string().datetime({ offset: true }).nullable().optional(),
});

/** Enregistre un producteur (création ou mise à jour, par identifiant) et ses semences reçues. */
export const PUT = handle<{ params: Promise<{ id: string }> }>(async (req, user, { params }) => {
  const id = uuid.parse((await params).id);
  const p = await body(req, Producer);
  if (!p.consent_at) throw new ApiError(422, 'Le consentement du producteur est obligatoire.');
  // Producteur fusionné par l'admin (doublon) : l'envoi en retard d'un téléphone est accepté sans effet.
  const merged = await one<{ new_id: string }>('select new_id from producer_merges where old_id = $1', [id]);
  if (merged) return json({ ok: true, merged_into: merged.new_id });
  await tx(async (c) => {
    await assertCanEdit(c, user, id);
    await assertNotEditedElsewhere(c, 'producers', id, user.id, p.base_edited_at, 'Ce producteur');
    await assertOwnPhoto(c, 'producers', id, user, p.photo_id);
    const before = await snapshot(c, STATE, id);
    // Un producteur créé par un agent qui n'a qu'une commune est rattaché à cette commune.
    await c.query(
      `insert into producers (id, last_name, first_name, phone, member_card, sex, village, photo_id, consent_at, consent_by, created_by, commune,
                              edited_at, edited_by, national_id)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $10,
               (select min(commune) from agent_communes where user_id = $10 having count(*) = 1), now(), $10, $11)
       on conflict (id) do update set last_name = excluded.last_name, first_name = excluded.first_name, phone = excluded.phone,
         member_card = excluded.member_card, sex = excluded.sex,
         national_id = case when $12 then excluded.national_id else producers.national_id end, village = excluded.village,
         photo_id = coalesce(excluded.photo_id, producers.photo_id),
         consent_at = coalesce(producers.consent_at, excluded.consent_at),
         consent_by = coalesce(producers.consent_by, excluded.consent_by), updated_at = now(),
         edited_at = now(), edited_by = excluded.edited_by`,
      [id, p.last_name, p.first_name, p.phone ? normalizePhone(p.phone) : null, p.member_card, p.sex ?? null, p.village, p.photo_id ?? null, p.consent_at, user.id,
       p.national_id ?? null, p.national_id !== undefined],
    );
    // Téléphone déjà connu chez un autre producteur : doublon possible, à trancher par l'admin.
    await c.query('select flag_duplicates($1)', [id]);
    if (p.village) await c.query('insert into villages (name) values ($1) on conflict do nothing', [p.village]);
    for (const s of p.seeds) {
      const r = await c.query(
        `insert into seed_distributions (id, producer_id, variety, quantity_kg, received_on) values ($1, $2, $3, $4, $5)
         on conflict (id) do update set variety = excluded.variety, quantity_kg = excluded.quantity_kg, received_on = excluded.received_on, updated_at = now()
         where seed_distributions.producer_id = excluded.producer_id`,
        [s.id, id, s.variety, s.quantity_kg, s.received_on ?? null],
      );
      if (r.rowCount === 0) throw new ApiError(409, 'Cette semence appartient à un autre producteur.');
    }
    if (p.deleted_seed_ids.length) {
      await c.query('delete from seed_distributions where producer_id = $1 and id = any($2::uuid[])', [id, p.deleted_seed_ids]);
    }
    const changed = changedFields(before, (await snapshot(c, STATE, id))!, LABELS);
    if (!before || changed.length) {
      await logEvent(c, {
        actor: user,
        action: before ? 'producer_update' : 'producer_create',
        object: { type: 'producer', id },
        detail: before ? changed.join(', ') : null,
      });
    }
  });
  return json({ ok: true });
}, { can: 'edit_data' });
