import type { Metadata } from 'next';
import Link from 'next/link';
import { PrintButton } from '@/components/dashboard/PrintButton';
import { TopBar } from '@/components/dashboard/TopBar';
import { requireDashboard } from '@/lib/auth';
import { fmtDay, fmtHa, fmtNum } from '@/lib/format';
import { ALERTS, FIELD_STATUS } from '@/lib/labels';
import { reportAlerts, reportByCommune, reportCommunes, reportHarvests, reportStatuses, reportTotals, yieldTha } from '@/lib/report';

export const metadata: Metadata = { title: 'Rapport' };

const t = (kg: number) => `${fmtNum(kg / 1000, 1)} t`;
const tha = (v: number | null) => (v == null ? '—' : `${fmtNum(v, 1)} t/ha`);
const pct = (a: number, b: number) => (b > 0 ? `${fmtNum((a / b) * 100, 0)} %` : '—');

function Figure({ label, value, help }: { label: string; value: string | number; help?: string }) {
  return (
    <div className="border-l-2 border-line pl-3">
      <div className="text-[13px] text-board-muted">{label}</div>
      <div className="display tabular text-[26px] leading-8">{value}</div>
      {help && <div className="text-[12px] text-board-help">{help}</div>}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="card-b break-inside-avoid p-5">
      <h2 className="mb-4 text-[18px] leading-6">{title}</h2>
      {children}
    </section>
  );
}

/**
 * Rapport de campagne (spec 2guntan/guis#56) : toute la campagne ou une commune, calculé à la demande, imprimable
 * en PDF (A4) depuis le navigateur. Le rendement vient des pesées déclarées dans les visites, sur les champs
 * dont la récolte est complète ; jamais d'estimation satellite.
 */
export default async function ReportPage({ searchParams }: { searchParams: Promise<{ commune?: string }> }) {
  await requireDashboard();
  const communes = await reportCommunes();
  const sp = await searchParams;
  const commune = sp.commune && communes.includes(sp.commune) ? sp.commune : null;
  const [tot, statuses, alerts, byCommune, harvests] = await Promise.all([
    reportTotals(commune),
    reportStatuses(commune),
    reportAlerts(commune),
    commune ? Promise.resolve([]) : reportByCommune(),
    reportHarvests(commune),
  ]);
  const today = new Date().toISOString().slice(0, 10);
  const overallYield = yieldTha(tot.full_kg, tot.full_measured_ha);
  return (
    <div className="report">
      <TopBar title={commune ? `Rapport de campagne, commune de ${commune}` : 'Rapport de campagne'}>
        <span className="text-[14px] text-board-muted">{`Établi le ${fmtDay(today)}`}</span>
      </TopBar>
      <div className="space-y-5 p-6">
        <form method="get" className="no-print flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-[13px] text-board-muted">
            Commune
            <select name="commune" defaultValue={commune ?? ''} className="input-b">
              <option value="">Toute la campagne</option>
              {communes.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
          <button className="btn-b-ghost">Afficher</button>
          <div className="ml-auto">
            <PrintButton />
          </div>
        </form>

        <Section title="Producteurs et champs">
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <Figure label="Producteurs" value={tot.producers} />
            <Figure label="Champs" value={tot.fields} help={`${tot.fields_with_contour} avec contour GPS`} />
            <Figure label="Surface mesurée" value={fmtHa(tot.measured_ha)} />
            <Figure label="Semences remises" value={`${fmtNum(tot.seeds_kg, 0)} kg`} />
            <Figure label="Surface déclarée (champs)" value={fmtHa(tot.declared_ha)} />
            <Figure label="Surface validée (fiches)" value={fmtHa(tot.validated_ha)} />
          </div>
        </Section>

        <Section title="Récoltes et rendement">
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <Figure label="Poids récolté déclaré" value={t(tot.harvest_kg)} help={`${tot.fields_harvest_declared} champ(s), dont ${tot.fields_harvest_full} récolte(s) complète(s)`} />
            <Figure label="Rendement" value={tha(overallYield)} help="récoltes complètes ÷ surface mesurée" />
            <Figure
              label="Récolte par kg de semence"
              value={tot.seeds_kg_harvested > 0 ? `${fmtNum(tot.harvest_kg / tot.seeds_kg_harvested, 1)} kg` : '—'}
              help="producteurs qui ont déclaré une récolte"
            />
            <Figure label="Prêts à récolter, récoltés (satellite)" value={`${tot.fields_ready}, ${tot.fields_harvested_sat}`} />
          </div>
        </Section>

        <Section title="Récoltes déclarées et non déclarées">
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
            <Figure label="Champs avec récolte déclarée" value={tot.fields_harvest_declared} />
            <Figure label="Récoltes non déclarées détectées" value={tot.undeclared_detected} help="vues par le satellite, à vérifier par une visite" />
            <Figure label="Dont récoltes confirmées non déclarées" value={tot.undeclared_confirmed} help="constatées sur le terrain par l’agent" />
          </div>
        </Section>

        <Section title="Visites de suivi">
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <Figure label="Visites faites" value={tot.visits} />
            <Figure label="Vérifiées" value={tot.visits_verified} help={pct(tot.visits_verified, tot.visits)} />
            <Figure label="Hors du champ ou sans position" value={tot.visits_outside + tot.visits_no_position} />
            <Figure label="Prévues à faire" value={tot.planned_open} help={`dont ${tot.planned_late} en retard`} />
          </div>
        </Section>

        <Section title="Cultures vues par le satellite">
          <div className="grid gap-6 md:grid-cols-2">
            <table className="w-full text-[14px]">
              <tbody>
                {statuses.map((s) => (
                  <tr key={s.status} className="border-b border-line-soft last:border-0">
                    <td className="py-1.5">{FIELD_STATUS[s.status] ?? s.status}</td>
                    <td className="tabular whitespace-nowrap py-1.5 text-right">{s.n}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div>
              <h3 className="mb-2 text-[15px] font-semibold">Alertes à vérifier</h3>
              {alerts.length ? (
                <ul className="space-y-1 text-[14px]">
                  {alerts.map((a) => (
                    <li key={a.code}>
                      {`${ALERTS[a.code as keyof typeof ALERTS] ?? a.code} : ${a.n}`}
                      {a.early > 0 && ` (dont ${a.early} prématurée${a.early > 1 ? 's' : ''})`}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-[14px] text-board-muted">Aucune.</p>
              )}
            </div>
          </div>
        </Section>

        {byCommune.length > 0 && (
          <Section title="Par commune">
            <table className="w-full text-[14px]">
              <thead className="text-left text-[13px] text-board-muted">
                <tr>
                  <th className="py-1.5 font-semibold">Commune</th>
                  <th className="py-1.5 text-right font-semibold">Producteurs</th>
                  <th className="py-1.5 text-right font-semibold">Champs</th>
                  <th className="py-1.5 text-right font-semibold">Surface mesurée</th>
                  <th className="py-1.5 text-right font-semibold">Récolté</th>
                  <th className="py-1.5 text-right font-semibold">Rendement</th>
                  <th className="py-1.5 text-right font-semibold">Non déclarées</th>
                  <th className="py-1.5 text-right font-semibold">Confirmées</th>
                </tr>
              </thead>
              <tbody>
                {byCommune.map((c) => (
                  <tr key={c.commune} className="border-t border-line-soft">
                    <td className="py-1.5">
                      <Link href={`/rapport?commune=${encodeURIComponent(c.commune)}`} className="hover:underline">
                        {c.commune}
                      </Link>
                    </td>
                    <td className="tabular whitespace-nowrap py-1.5 text-right">{c.producers}</td>
                    <td className="tabular whitespace-nowrap py-1.5 text-right">{c.fields}</td>
                    <td className="tabular whitespace-nowrap py-1.5 text-right">{fmtHa(c.measured_ha)}</td>
                    <td className="tabular whitespace-nowrap py-1.5 text-right">{t(c.harvest_kg)}</td>
                    <td className="tabular whitespace-nowrap py-1.5 text-right">{tha(yieldTha(c.full_kg, c.full_measured_ha))}</td>
                    <td className="tabular whitespace-nowrap py-1.5 text-right">{c.undeclared_detected}</td>
                    <td className="tabular whitespace-nowrap py-1.5 text-right">{c.undeclared_confirmed}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Section>
        )}

        <Section title="Rendement par champ">
          {harvests.length ? (
            <table className="w-full text-[14px]">
              <thead className="text-left text-[13px] text-board-muted">
                <tr>
                  <th className="py-1.5 font-semibold">Producteur et champ</th>
                  <th className="py-1.5 font-semibold">Village</th>
                  <th className="py-1.5 text-right font-semibold">Surface mesurée</th>
                  <th className="py-1.5 text-right font-semibold">Récolté</th>
                  <th className="py-1.5 text-right font-semibold">Rendement</th>
                  <th className="py-1.5 text-right font-semibold">Par kg de semence</th>
                  <th className="py-1.5 text-right font-semibold">Récolte</th>
                </tr>
              </thead>
              <tbody>
                {harvests.map((h) => (
                  <tr key={h.field_id} className="break-inside-avoid border-t border-line-soft">
                    <td className="py-1.5">
                      <Link href={`/champs/${h.field_id}`} className="font-semibold hover:underline">
                        {h.producer}
                      </Link>
                      <div className="text-[12px] text-board-muted">{h.field_name ?? 'Champ'}</div>
                    </td>
                    <td className="py-1.5">{h.village ?? '—'}</td>
                    <td className="tabular whitespace-nowrap py-1.5 text-right">{fmtHa(h.measured_ha)}</td>
                    <td className="tabular whitespace-nowrap py-1.5 text-right">{`${fmtNum(h.kg, 0)} kg`}</td>
                    <td className="tabular whitespace-nowrap py-1.5 text-right">{h.full ? tha(yieldTha(h.kg, h.measured_ha)) : '—'}</td>
                    <td className="tabular whitespace-nowrap py-1.5 text-right">{h.seeds_kg ? `${fmtNum(h.kg / h.seeds_kg, 1)} kg` : '—'}</td>
                    <td className="py-1.5 text-right">{`${h.full ? 'complète' : 'partielle'}${h.last_on ? `, ${fmtDay(h.last_on)}` : ''}`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="text-[14px] text-board-muted">Aucune récolte déclarée pour l’instant : les agents notent les sacs récoltés pendant leurs visites.</p>
          )}
          <p className="mt-3 text-[12px] text-board-help">
            Rendement : poids récolté déclaré (sacs × poids d’un sac) ÷ surface mesurée au GPS, seulement pour une récolte complète.
          </p>
        </Section>
      </div>
    </div>
  );
}
