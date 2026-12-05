import 'server-only';
import { headers } from 'next/headers';
import type { PoolClient } from 'pg';
import { pool, query } from '@/lib/db';

/**
 * Journal d'activité (spec 2guntan/guis#49) : qui a fait quoi, sur quel objet, depuis le tableau de
 * bord ou l'app, et depuis quelle adresse IP. Réservé à l'admin (page « Journal »).
 *
 * Règles :
 * - jamais de secret (code, mot de passe, jeton) ni de valeur de fiche : des identifiants, des noms de cases ;
 * - une action qui écrit des données journalise dans sa transaction (`c`) ;
 * - une connexion, une déconnexion ou un export journalise avec `logSafe` : une erreur d'écriture
 *   du journal reste dans les logs du serveur et ne fait pas échouer la requête.
 */
export const ACTIONS = [
  'login', 'login_failed', 'login_blocked', 'logout',
  'producer_create', 'producer_update', 'field_create', 'field_update', 'photo_add', 'photo_remove',
  'attribution_add', 'attribution_remove', 'duplicate_decide', 'alerts_review', 'export',
  'user_create', 'user_update', 'user_role', 'user_reset', 'user_deactivate', 'user_reactivate', 'user_delete',
  'visit_create', 'visit_plan',
] as const;
export type JournalAction = (typeof ACTIONS)[number];
export type ObjectType = 'user' | 'producer' | 'field' | 'photo' | 'duplicate' | 'commune' | 'export' | 'visit';
export type Source = 'web' | 'app';

export type JournalEvent = {
  actor?: { id: string; name: string } | null;
  action: JournalAction;
  object?: { type: ObjectType; id: string | null } | null;
  detail?: string | null;
  /** Par défaut : `app` si la requête porte un jeton `Authorization: Bearer`, sinon `web`. */
  source?: Source;
};

/** Première adresse de `X-Forwarded-For` : celle du client, posée par Caddy (le web n'est joignable que par Caddy). */
export function clientIp(h: Pick<Headers, 'get'>): string | null {
  const first = (h.get('x-forwarded-for') ?? '').split(',')[0].trim();
  // Adresse IPv4 ou IPv6 seulement : la colonne est de type inet.
  return /^[0-9a-f.:]+$/i.test(first) && first.length <= 45 ? first : null;
}

async function requestMeta(): Promise<{ ip: string | null; source: Source }> {
  try {
    const h = await headers();
    return { ip: clientIp(h), source: (h.get('authorization') ?? '').toLowerCase().startsWith('bearer ') ? 'app' : 'web' };
  } catch {
    // Hors d'une requête (script, test) : ni IP ni origine connue.
    return { ip: null, source: 'web' };
  }
}

/** Détail court, sans retour à la ligne : 300 caractères au plus. */
const clip = (v: string | null | undefined) => (v ? v.replace(/\s+/g, ' ').trim().slice(0, 300) || null : null);

export async function logEvent(c: PoolClient | null, e: JournalEvent) {
  const meta = await requestMeta();
  await (c ?? pool).query(
    `insert into activity_events (actor_id, actor_name, action, object_type, object_id, detail, source, ip)
     values ($1, $2, $3, $4, $5, $6, $7, $8::inet)`,
    [e.actor?.id ?? null, e.actor?.name ?? null, e.action, e.object?.type ?? null, e.object?.id ?? null, clip(e.detail), e.source ?? meta.source, meta.ip],
  );
}

/** Comme `logEvent`, hors transaction, sans jamais faire échouer la requête. */
export async function logSafe(e: JournalEvent) {
  try {
    await logEvent(null, e);
  } catch (err) {
    console.error('Journal : écriture impossible', e.action, err);
  }
}

/** Conservation : 12 mois. Appelé à chaque connexion réussie (comme le ménage des sessions expirées). */
export async function purgeOld() {
  try {
    await query(`delete from activity_events where at < now() - interval '12 months'`);
  } catch (err) {
    console.error('Journal : purge impossible', err);
  }
}

/** État d'une fiche pour la comparaison avant/après (une ligne `select … as x`), ou null si elle n'existe pas. */
export async function snapshot(c: PoolClient, sql: string, id: string): Promise<Record<string, unknown> | null> {
  const r = await c.query<{ s: Record<string, unknown> }>(`select to_jsonb(x) as s from (${sql}) x`, [id]);
  return r.rows[0]?.s ?? null;
}

/** Noms des cases qui diffèrent entre deux états d'une fiche (valeurs jamais recopiées). */
export function changedFields(before: Record<string, unknown> | null, after: Record<string, unknown>, labels: Record<string, string>): string[] {
  if (!before) return [];
  return Object.keys(labels).filter((k) => JSON.stringify(before[k] ?? null) !== JSON.stringify(after[k] ?? null)).map((k) => labels[k]);
}

// ---------------------------------------------------------------------------------------------
// Lecture (page « Journal », page « Utilisateurs »)

export const PAGE = 100;

/** Familles d'actions du filtre de la page « Journal ». */
export const GROUPS: Record<string, { label: string; actions: readonly JournalAction[] }> = {
  connexions: { label: 'Connexions', actions: ['login', 'login_failed', 'login_blocked', 'logout'] },
  fiches: { label: 'Producteurs et champs', actions: ['producer_create', 'producer_update', 'field_create', 'field_update'] },
  photos: { label: 'Photos', actions: ['photo_add', 'photo_remove'] },
  attribution: { label: 'Attribution', actions: ['attribution_add', 'attribution_remove'] },
  verifications: { label: 'Doublons et alertes', actions: ['duplicate_decide', 'alerts_review'] },
  visites: { label: 'Visites', actions: ['visit_create', 'visit_plan'] },
  exports: { label: 'Exports', actions: ['export'] },
  comptes: { label: 'Comptes', actions: ['user_create', 'user_update', 'user_role', 'user_reset', 'user_deactivate', 'user_reactivate', 'user_delete'] },
};

export type JournalRow = {
  id: string;
  at: string;
  actor_id: string | null;
  actor_name: string | null;
  action: JournalAction;
  object_type: ObjectType | null;
  object_id: string | null;
  /** Nom lisible de l'objet quand il existe encore (compte, producteur, champ). */
  object_label: string | null;
  detail: string | null;
  source: Source;
  ip: string | null;
};

export type JournalFilters = { personne?: string; type?: string; du?: string; au?: string; avant?: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** 100 lignes, de la plus récente à la plus ancienne ; `avant` : id de la dernière ligne affichée. */
export async function listJournal(f: JournalFilters, limit = PAGE): Promise<{ rows: JournalRow[]; more: boolean }> {
  const where: string[] = [];
  const params: unknown[] = [];
  const p = (v: unknown) => {
    params.push(v);
    return `$${params.length}`;
  };
  if (f.personne && UUID.test(f.personne)) where.push(`e.actor_id = ${p(f.personne)}`);
  if (f.type && GROUPS[f.type]) where.push(`e.action = any(${p(GROUPS[f.type].actions)}::text[])`);
  // Jours entiers, à l'heure de Dakar (UTC).
  if (f.du && DAY.test(f.du)) where.push(`e.at >= ${p(f.du)}::date`);
  if (f.au && DAY.test(f.au)) where.push(`e.at < ${p(f.au)}::date + 1`);
  if (f.avant && /^\d{1,18}$/.test(f.avant)) where.push(`e.id < ${p(f.avant)}::bigint`);
  const rows = await query<JournalRow>(
    `select e.id::text, e.at, e.actor_id, e.actor_name, e.action, e.object_type, e.object_id, e.detail, e.source, host(e.ip) as ip,
            case e.object_type
              when 'user' then (select u.name from users u where u.id::text = e.object_id)
              when 'producer' then (select p.first_name || ' ' || p.last_name from producers p where p.id::text = e.object_id)
              when 'duplicate' then (select p.first_name || ' ' || p.last_name from producers p where p.id::text = e.object_id)
              when 'field' then (select coalesce(fl.name, 'Champ') || ' · ' || p.first_name || ' ' || p.last_name
                                   from fields fl join producers p on p.id = fl.producer_id where fl.id::text = e.object_id)
              when 'commune' then e.object_id
            end as object_label
       from activity_events e
      ${where.length ? 'where ' + where.join(' and ') : ''}
      order by e.id desc
      limit ${p(limit + 1)}`,
    params,
  );
  return { rows: rows.slice(0, limit), more: rows.length > limit };
}

/** Personnes qui apparaissent dans le journal (filtre « Personne »). */
export async function journalPeople() {
  return query<{ id: string; name: string }>(
    `select u.id, u.name from users u where exists (select 1 from activity_events e where e.actor_id = u.id) order by u.name`,
  );
}
