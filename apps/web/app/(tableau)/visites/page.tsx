import type { Metadata } from 'next';
import Link from 'next/link';
import { TopBar } from '@/components/dashboard/TopBar';
import { requireDashboard } from '@/lib/auth';
import { fmtDay } from '@/lib/format';
import { agentVisitStats, openPlanned } from '@/lib/visit-queries';
import { REASON_LABELS } from '@/lib/visits';

export const metadata: Metadata = { title: 'Visites' };

/**
 * Visites de suivi (spec 2guntan/guis#54, ADR-0006) : par agent, visites prévues à faire et en retard, visites faites
 * ces 30 derniers jours et leur preuve ; puis la liste des visites prévues encore à faire, les retards d'abord.
 */
export default async function VisitsPage({ searchParams }: { searchParams: Promise<{ agent?: string; prevues?: string; sur?: string }> }) {
  const sp = await searchParams;
  await requireDashboard();
  const [stats, planned] = await Promise.all([agentVisitStats(30), openPlanned(sp.agent)]);
  const late = planned.filter((p) => p.late).length;
  return (
    <div>
      <TopBar title="Visites">
        <span className="text-[14px] text-board-muted">{`${planned.length} visite${planned.length > 1 ? 's' : ''} prévue${planned.length > 1 ? 's' : ''} à faire, dont ${late} en retard`}</span>
      </TopBar>
      <div className="space-y-5 p-6">
        {sp.prevues != null && (
          <p className="card-b px-5 py-3 text-[14px] font-semibold" role="status">
            {`${sp.prevues} visite${Number(sp.prevues) > 1 ? 's' : ''} prévue${Number(sp.prevues) > 1 ? 's' : ''}`}
            {sp.sur && Number(sp.sur) > Number(sp.prevues) ? ` sur ${sp.sur} champs (les autres en avaient déjà une).` : '.'}
          </p>
        )}
        <section className="card-b overflow-x-auto">
          <h2 className="px-5 pt-4 text-[18px] leading-6">Par agent</h2>
          <table className="mt-3 w-full min-w-[760px] text-[14px]">
            <thead className="bg-[#F4F6F2] text-left text-[13px] text-board-muted">
              <tr>
                <th className="px-5 py-2.5 font-semibold">Agent</th>
                <th className="px-3 py-2.5 font-semibold">Prévues à faire</th>
                <th className="px-3 py-2.5 font-semibold">En retard</th>
                <th className="px-3 py-2.5 font-semibold">Faites (30 jours)</th>
                <th className="px-3 py-2.5 font-semibold">Vérifiées</th>
                <th className="px-3 py-2.5 font-semibold">Hors du champ</th>
                <th className="px-5 py-2.5 font-semibold">Sans position</th>
              </tr>
            </thead>
            <tbody>
              {stats.map((s) => (
                <tr key={s.agent_id ?? 'aucun'} className="border-t border-line-soft">
                  <td className="px-5 py-2.5">
                    <Link href={`/visites?agent=${s.agent_id ?? 'aucun'}`} className="font-semibold hover:underline">
                      {s.agent_name}
                    </Link>
                  </td>
                  <td className="tabular px-3 py-2.5">{s.open}</td>
                  <td className={`tabular px-3 py-2.5 ${s.late ? 'font-semibold text-alert-text' : ''}`}>{s.late}</td>
                  <td className="tabular px-3 py-2.5">{s.done}</td>
                  <td className="tabular px-3 py-2.5">{s.verified}</td>
                  <td className={`tabular px-3 py-2.5 ${s.outside ? 'font-semibold text-alert-text' : ''}`}>{s.outside}</td>
                  <td className="tabular px-5 py-2.5">{s.no_position}</td>
                </tr>
              ))}
              {stats.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-5 py-8 text-center text-board-help">
                    Aucune visite pour l’instant. Prévoyez-en depuis la fiche d’un champ ou la liste des champs.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          <p className="px-5 py-3 text-[13px] text-board-muted">
            Vérifiée : l’agent était à 50 m au plus du champ, avec une position GPS précise à 50 m. Hors du champ : plus loin, ou position imprécise.
          </p>
        </section>

        <section className="card-b overflow-x-auto">
          <div className="flex items-baseline justify-between px-5 pt-4">
            <h2 className="text-[18px] leading-6">Visites prévues à faire</h2>
            {sp.agent && (
              <Link href="/visites" className="text-[14px] underline underline-offset-4">
                Tous les agents
              </Link>
            )}
          </div>
          <table className="mt-3 w-full min-w-[760px] text-[14px]">
            <thead className="bg-[#F4F6F2] text-left text-[13px] text-board-muted">
              <tr>
                <th className="px-5 py-2.5 font-semibold">Date prévue</th>
                <th className="px-3 py-2.5 font-semibold">Producteur et champ</th>
                <th className="px-3 py-2.5 font-semibold">Village</th>
                <th className="px-3 py-2.5 font-semibold">Motif</th>
                <th className="px-5 py-2.5 font-semibold">Agent</th>
              </tr>
            </thead>
            <tbody>
              {planned.map((p) => (
                <tr key={p.id} className={`border-t border-line-soft ${p.late ? 'bg-alert-bg/70' : ''}`}>
                  <td className={`tabular px-5 py-2.5 ${p.late ? 'font-semibold text-alert-text' : ''}`}>{`${fmtDay(p.due_on)}${p.late ? ', en retard' : ''}`}</td>
                  <td className="px-3 py-2.5">
                    <Link href={`/champs/${p.field_id}#visites`} className="font-semibold hover:underline">
                      {p.producer_name}
                    </Link>
                    <div className="text-[13px] text-board-muted">{p.field_name ?? 'Champ'}</div>
                  </td>
                  <td className="px-3 py-2.5">{p.village ?? '—'}</td>
                  <td className="px-3 py-2.5">
                    {REASON_LABELS[p.reason]}
                    {p.note && <div className="text-[13px] text-board-muted">{p.note}</div>}
                  </td>
                  <td className="px-5 py-2.5">{p.agent_name ?? 'Sans agent'}</td>
                </tr>
              ))}
              {planned.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-5 py-8 text-center text-board-help">
                    Aucune visite prévue à faire.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </section>
      </div>
    </div>
  );
}

