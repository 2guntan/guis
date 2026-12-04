import 'server-only';
import bcrypt from 'bcryptjs';
import type { PoolClient } from 'pg';
import { ApiError } from '@/lib/api';
import type { User } from '@/lib/auth';
import { query, tx } from '@/lib/db';
import { logEvent as journal } from '@/lib/journal';
import { normalizePhone } from '@/lib/phone';
import type { Role } from '@/lib/rights';
import { generateSecret } from '@/lib/secrets';

/**
 * Comptes (spec 2guntan/guis#24) : création, modification et réinitialisation par l'admin ;
 * réinitialisation du code d'un agent par le coordinateur (page « Attribution »).
 * Un secret généré n'est renvoyé qu'une fois, à l'appelant ; seule son empreinte est gardée.
 */
export type Account = {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  role: Role;
  active: boolean;
  last_sync_at: string | null;
  created_at: string;
  last_reset_at: string | null;
  last_reset_by: string | null;
  communes: string[];
  deletable: boolean;
};

export type EventAction = 'create' | 'update' | 'role' | 'reset' | 'deactivate' | 'reactivate' | 'delete';

/** Téléphone de connexion : numéro sénégalais mobile, normalisé avec l'indicatif 221. */
export function loginPhone(raw: string): string {
  const phone = normalizePhone(raw);
  if (!/^221[37]\d{8}$/.test(phone)) throw new ApiError(422, `Téléphone « ${raw} » invalide : 9 chiffres attendus (ex. 77 123 45 67).`);
  return phone;
}

/** Adresse courriel facultative (courriel d'alertes, spec #55) : vide = aucune. */
export function accountEmail(raw: string | null | undefined): string | null {
  const v = (raw ?? '').trim().toLowerCase();
  if (!v) return null;
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v) || v.length > 200) throw new ApiError(422, `Adresse courriel « ${raw} » invalide.`);
  return v;
}

/** Action sur un compte : dans le journal d'activité (lib/journal.ts), action `user_<action>`. */
export async function logEvent(c: PoolClient, actor: User, targetId: string | null, action: EventAction, detail?: string) {
  await journal(c, { actor, action: `user_${action}`, object: { type: 'user', id: targetId }, detail, source: 'web' });
}

/** Un compte est supprimable seulement si aucun enregistrement ne le référence. */
const DELETABLE = `not exists (select 1 from producers x where x.created_by = u.id or x.consent_by = u.id)
  and not exists (select 1 from fields x where x.created_by = u.id)
  and not exists (select 1 from photos x where x.uploaded_by = u.id)
  and not exists (select 1 from producer_distinct x where x.decided_by = u.id)
  and not exists (select 1 from producer_merges x where x.merged_by = u.id)`;

export async function listAccounts(): Promise<Account[]> {
  return query<Account>(
    `select u.id, u.name, u.phone, u.email, u.role, u.active, u.last_sync_at, u.created_at,
            r.at as last_reset_at, r.actor_name as last_reset_by,
            coalesce((select array_agg(ac.commune order by ac.commune) from agent_communes ac where ac.user_id = u.id), '{}') as communes,
            ${DELETABLE} as deletable
       from users u
       left join lateral (select e.at, e.actor_name from activity_events e
                          where e.object_type = 'user' and e.object_id = u.id::text and e.action = 'user_reset' order by e.at desc limit 1) r on true
      order by u.active desc, case u.role when 'admin' then 0 when 'coordinator' then 1 else 2 end, u.name`,
  );
}

export async function listEvents(limit = 30) {
  return query<{ at: string; action: EventAction; detail: string | null; actor: string | null; target: string | null }>(
    `select e.at, substr(e.action, 6) as action, e.detail, e.actor_name as actor, t.name as target
       from activity_events e left join users t on t.id::text = e.object_id
      where e.object_type = 'user'
      order by e.id desc limit $1`,
    [limit],
  );
}

function duplicatePhone(e: unknown): never {
  const pg = e as { code?: string; constraint?: string };
  if (pg?.code === '23505') throw new ApiError(409, 'Ce téléphone est déjà utilisé par un autre compte.');
  throw e;
}

async function setSecret(c: PoolClient, id: string, role: Role, phone: string) {
  const secret = generateSecret(role, phone);
  await c.query('update users set password_hash = $2 where id = $1', [id, await bcrypt.hash(secret, 10)]);
  await c.query('delete from sessions where user_id = $1', [id]);
  await c.query('delete from login_attempts where phone = $1', [phone]);
  return secret;
}

export async function createAccount(actor: User, input: { name: string; phone: string; role: Role; email?: string | null }) {
  const phone = loginPhone(input.phone);
  const email = accountEmail(input.email);
  const name = input.name.trim();
  if (!name) throw new ApiError(422, 'Le nom est obligatoire.');
  return tx(async (c) => {
    const secret = generateSecret(input.role, phone);
    const r = await c
      .query<{ id: string }>('insert into users (phone, name, role, password_hash, email) values ($1, $2, $3, $4, $5) returning id', [
        phone,
        name,
        input.role,
        await bcrypt.hash(secret, 10),
        email,
      ])
      .catch(duplicatePhone);
    const id = r.rows[0].id;
    await c.query('delete from login_attempts where phone = $1', [phone]);
    await logEvent(c, actor, id, 'create', input.role);
    return { id, name, phone, role: input.role, secret };
  });
}

export async function updateAccount(actor: User, id: string, input: { name?: string; phone?: string; role?: Role; email?: string | null }) {
  return tx(async (c) => {
    const cur = (
      await c.query<{ name: string; phone: string; role: Role; email: string | null }>('select name, phone, role, email from users where id = $1 for update', [id])
    ).rows[0];
    if (!cur) throw new ApiError(404, 'Compte introuvable.');
    const name = input.name === undefined ? cur.name : input.name.trim();
    if (!name) throw new ApiError(422, 'Le nom est obligatoire.');
    const phone = input.phone === undefined ? cur.phone : loginPhone(input.phone);
    const role = input.role ?? cur.role;
    const email = input.email === undefined ? cur.email : accountEmail(input.email);
    if (id === actor.id && role !== cur.role) throw new ApiError(409, 'Vous ne pouvez pas changer votre propre profil.');
    await c.query('update users set name = $2, phone = $3, role = $4, email = $5 where id = $1', [id, name, phone, role, email]).catch(duplicatePhone);
    if (role !== cur.role) {
      if (cur.role === 'agent') await c.query('delete from agent_communes where user_id = $1', [id]);
      await logEvent(c, actor, id, 'role', `${cur.role} → ${role}`);
    }
    if (name !== cur.name || phone !== cur.phone || email !== cur.email) await logEvent(c, actor, id, 'update');
    return { id, name, phone, role, email };
  });
}

/** Nouveau secret selon le profil, sessions fermées, blocage levé. `onlyAgents` : réinitialisation par le coordinateur. */
export async function resetSecret(actor: User, id: string, { onlyAgents = false } = {}) {
  return tx(async (c) => {
    const u = (await c.query<{ name: string; phone: string; role: Role }>('select name, phone, role from users where id = $1 for update', [id])).rows[0];
    if (!u) throw new ApiError(404, 'Compte introuvable.');
    if (onlyAgents && u.role !== 'agent') throw new ApiError(403, 'Seul le code d’un agent peut être réinitialisé ici.');
    const secret = await setSecret(c, id, u.role, u.phone);
    await logEvent(c, actor, id, 'reset');
    return { id, name: u.name, phone: u.phone, role: u.role, secret };
  });
}

async function assertNotLastAdmin(c: PoolClient, id: string) {
  const r = await c.query<{ n: number }>(`select count(*)::int as n from users where role = 'admin' and active and id <> $1`, [id]);
  if (r.rows[0].n === 0) throw new ApiError(409, 'Il doit rester au moins un admin actif.');
}

/** Désactiver : plus de connexion, sessions fermées, attributions retirées ; l'historique reste. */
export async function deactivateAccount(actor: User, id: string) {
  if (id === actor.id) throw new ApiError(409, 'Vous ne pouvez pas désactiver votre propre compte.');
  return tx(async (c) => {
    const u = (await c.query<{ role: Role; active: boolean }>('select role, active from users where id = $1 for update', [id])).rows[0];
    if (!u) throw new ApiError(404, 'Compte introuvable.');
    if (u.role === 'admin') await assertNotLastAdmin(c, id);
    await c.query('update users set active = false where id = $1', [id]);
    await c.query('delete from sessions where user_id = $1', [id]);
    await c.query('delete from agent_communes where user_id = $1', [id]);
    if (u.active) await logEvent(c, actor, id, 'deactivate');
    return { id, active: false };
  });
}

/** Réactiver : la connexion redevient possible avec le secret actuel ; les attributions ne reviennent pas seules. */
export async function reactivateAccount(actor: User, id: string) {
  return tx(async (c) => {
    const u = (await c.query<{ active: boolean }>('select active from users where id = $1 for update', [id])).rows[0];
    if (!u) throw new ApiError(404, 'Compte introuvable.');
    await c.query('update users set active = true where id = $1', [id]);
    if (!u.active) await logEvent(c, actor, id, 'reactivate');
    return { id, active: true };
  });
}

/** Supprimer : seulement un compte qui n'a jamais rien fait. */
export async function deleteAccount(actor: User, id: string) {
  if (id === actor.id) throw new ApiError(409, 'Vous ne pouvez pas supprimer votre propre compte.');
  return tx(async (c) => {
    const u = (await c.query<{ role: Role; name: string; deletable: boolean }>(
      `select u.role, u.name, ${DELETABLE} as deletable from users u where u.id = $1 for update`,
      [id],
    )).rows[0];
    if (!u) throw new ApiError(404, 'Compte introuvable.');
    if (!u.deletable) throw new ApiError(409, 'Ce compte a déjà travaillé : désactivez-le.');
    if (u.role === 'admin') await assertNotLastAdmin(c, id);
    await logEvent(c, actor, id, 'delete', u.name);
    await c.query('delete from users where id = $1', [id]);
    return { id, deleted: true };
  });
}
