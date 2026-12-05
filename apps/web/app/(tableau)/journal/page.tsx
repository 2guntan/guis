import type { Metadata } from 'next';
import Link from 'next/link';
import { ChevronDown } from 'lucide-react';
import { TopBar } from '@/components/dashboard/TopBar';
import { requireDashboard } from '@/lib/auth';
import { fmtDateTime } from '@/lib/format';
import { GROUPS, journalPeople, listJournal, type JournalAction, type JournalFilters, type JournalRow } from '@/lib/journal';

export const metadata: Metadata = { title: 'Journal' };

// Page « Journal » (spec 2guntan/guis#49) : réservée à l'admin. Filtres dans l'URL, sans JavaScript.
const LABELS: Record<JournalAction, string> = {
  login: 'Connexion',
  login_failed: 'Connexion refusée',
  login_blocked: 'Connexion bloquée (trop d’essais)',
  logout: 'Déconnexion',
  producer_create: 'Producteur créé',
  producer_update: 'Producteur modifié',
  field_create: 'Champ créé',
  field_update: 'Champ modifié',
  visit_create: 'Visite saisie',
  visit_plan: 'Visite prévue',
  photo_add: 'Photo ajoutée',
  photo_remove: 'Photo retirée',
  attribution_add: 'Commune donnée',
  attribution_remove: 'Commune retirée',
  duplicate_decide: 'Doublon tranché',
  alerts_review: 'Alertes marquées comme vues',
  export: 'Export Excel',
  user_create: 'Compte créé',
  user_update: 'Compte modifié',
  user_role: 'Profil changé',
  user_reset: 'Nouveau code ou mot de passe',
  user_deactivate: 'Compte désactivé',
  user_reactivate: 'Compte réactivé',
  user_delete: 'Compte supprimé',
};

const ROLES: Record<string, string> = { admin: 'admin', coordinator: 'coordinateur', agent: 'agent' };

function detail(e: JournalRow) {
  if (!e.detail) return null;
  if (e.action === 'user_role' || e.action === 'user_create') return e.detail.replace(/\b(admin|coordinator|agent)\b/g, (r) => ROLES[r]);
  if (e.action === 'attribution_add' || e.action === 'attribution_remove') return `agent : ${e.detail}`;
  if (e.action === 'producer_update' || e.action === 'field_update') return `cases : ${e.detail}`;
  if (e.action === 'photo_add' || e.action === 'photo_remove') return null;
  if (e.action === 'duplicate_decide') return e.detail.startsWith('fusionné') ? 'fusionné avec un autre producteur' : e.detail;
  return e.detail;
}

function ObjectCell({ e }: { e: JournalRow }) {
  if (!e.object_type || e.object_type === 'export') return <span className="text-board-help">—</span>;
  const label = e.object_label ?? (e.object_type === 'user' ? 'Compte supprimé' : 'Fiche supprimée ou fusionnée');
  if (!e.object_label || !e.object_id) return <span className="text-board-muted">{label}</span>;
  const href =
    e.object_type === 'field'
      ? `/champs/${e.object_id}`
      : e.object_type === 'producer' || e.object_type === 'duplicate'
        ? `/producteurs?q=${encodeURIComponent(e.object_label)}`
        : e.object_type === 'commune'
          ? '/attribution'
          : '/utilisateurs';
  return (
    <Link href={href} className="font-medium underline underline-offset-4">
      {label}
    </Link>
  );
}

function Select({ name, label, value, options }: { name: string; label: string; value?: string; options: { value: string; label: string }[] }) {
  return (
    <label className="relative">
      <span className="sr-only">{label}</span>
      <select name={name} aria-label={label} defaultValue={value ?? ''} className="input-b appearance-none pr-9">
        <option value="">{label}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-board-text" />
    </label>
  );
}

export default async function JournalPage({ searchParams }: { searchParams: Promise<JournalFilters> }) {
  await requireDashboard('view_journal');
  const sp = await searchParams;
  const [{ rows, more }, people] = await Promise.all([listJournal(sp), journalPeople()]);
  const older = new URLSearchParams(Object.entries({ ...sp, avant: rows.at(-1)?.id ?? '' }).filter(([, v]) => v) as [string, string][]);
  const filtered = Boolean(sp.personne || sp.type || sp.du || sp.au);
  return (
    <div>
      <TopBar title="Journal" />
      <form method="get" className="flex flex-wrap items-center gap-2.5 px-6 py-3.5">
        <Select name="personne" label="Toutes les personnes" value={sp.personne} options={people.map((p) => ({ value: p.id, label: p.name }))} />
        <Select name="type" label="Toutes les actions" value={sp.type} options={Object.entries(GROUPS).map(([k, g]) => ({ value: k, label: g.label }))} />
        <label className="flex items-center gap-2 text-[14px] text-board-muted">
          du
          <input type="date" name="du" defaultValue={sp.du} className="input-b" />
        </label>
        <label className="flex items-center gap-2 text-[14px] text-board-muted">
          au
          <input type="date" name="au" defaultValue={sp.au} className="input-b" />
        </label>
        <button className="btn-b">Filtrer</button>
        {filtered && (
          <Link href="/journal" className="text-[14px] underline underline-offset-4">
            Tout afficher
          </Link>
        )}
        <span className="ml-auto text-[14px] text-board-muted">Gardé 12 mois</span>
      </form>
      <div className="overflow-x-auto border-t border-line">
        <table className="w-full min-w-[1000px] text-[14px]">
          <thead className="bg-[#F4F6F2] text-left text-[13px] text-board-muted">
            <tr>
              <th className="px-6 py-3 font-semibold">Date</th>
              <th className="px-3 py-3 font-semibold">Personne</th>
              <th className="px-3 py-3 font-semibold">Action</th>
              <th className="px-3 py-3 font-semibold">Objet</th>
              <th className="px-3 py-3 font-semibold">Origine</th>
              <th className="px-6 py-3 font-semibold">Adresse IP</th>
            </tr>
          </thead>
          <tbody className="bg-white">
            {rows.map((e) => {
              const d = detail(e);
              return (
                <tr key={e.id} className="border-b border-line-soft align-top">
                  <td className="tabular whitespace-nowrap px-6 py-3">{fmtDateTime(e.at)}</td>
                  <td className="px-3 py-3">{e.actor_name ?? <span className="text-board-muted">Inconnu</span>}</td>
                  <td className="px-3 py-3">
                    <div className="font-medium">{LABELS[e.action] ?? e.action}</div>
                    {d && <div className="text-[13px] text-board-muted">{d}</div>}
                  </td>
                  <td className="px-3 py-3">
                    <ObjectCell e={e} />
                  </td>
                  <td className="px-3 py-3">{e.source === 'app' ? 'App' : 'Tableau de bord'}</td>
                  <td className="tabular px-6 py-3 text-board-muted">{e.ip ?? '—'}</td>
                </tr>
              );
            })}
            {rows.length === 0 && (
              <tr>
                <td colSpan={6} className="px-6 py-8 text-center text-board-help">
                  Aucune action enregistrée{filtered ? ' pour ces filtres' : ''}.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {more && (
        <div className="px-6 py-4">
          <Link href={`/journal?${older.toString()}`} className="btn-b-ghost">
            Plus ancien
          </Link>
        </div>
      )}
    </div>
  );
}
