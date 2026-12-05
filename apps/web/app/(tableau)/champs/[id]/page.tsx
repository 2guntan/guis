import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import NdviChart from '@/components/dashboard/NdviChart';
import { SatellitePasses } from '@/components/dashboard/SatellitePasses';
import { TopBar } from '@/components/dashboard/TopBar';
import { ParcelsMap } from '@/components/map/ParcelsMap';
import { StatusPill } from '@/components/StatusBadge';
import { requireDashboard } from '@/lib/auth';
import { STATUS_FILL } from '@/lib/design';
import { fmtDateTime, fmtDay, fmtGap, fmtHa, fmtNum, fmtPhone } from '@/lib/format';
import { SEXES } from '@/lib/labels';
import { maskCni } from '@/lib/cni';
import { getField, getProducer, getProducerSeeds, ndviSeries, neighbours } from '@/lib/queries';
import { can } from '@/lib/rights';
import { probableStage } from '@/lib/stages';
import { PlanVisitForm, ProofTag, visitSentence, visitWhen } from '@/components/dashboard/VisitBits';
import { fieldPlanned, fieldVisits, visitAgents } from '@/lib/visit-queries';
import { REASON_LABELS } from '@/lib/visits';

/** « Chute de NDVI : -0,16 en 10 jours » → titre « NDVI en baisse » et phrase « -0,16 en 10 jours. » */
function alertParts(message: string): [string, string] {
  const [title, ...rest] = message.split(' : ');
  const body = rest.join(' : ');
  return [title.replace(/^Chute de NDVI/, 'NDVI en baisse'), body ? `${body.charAt(0).toUpperCase()}${body.slice(1)}.` : ''];
}

const VIGOUR: Record<number, string> = { 1: 'Faible', 2: 'Moyenne', 3: 'Forte' };

// W4 « Fiche champ » (docs/design/web/w4-fiche-champ.png).
export default async function FieldPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ vu?: string; prevue?: string }> }) {
  const { id } = await params;
  const { vu, prevue } = await searchParams;
  const user = await requireDashboard();
  const f = await getField(id);
  if (!f) notFound();
  const [producer, seeds, series, around, visits, planned, agents] = await Promise.all([
    getProducer(f.producer_id),
    getProducerSeeds(f.producer_id),
    ndviSeries(f.id),
    neighbours(f.id),
    fieldVisits(f.id),
    fieldPlanned(f.id),
    can(user, 'plan_visits') ? visitAgents() : Promise.resolve([]),
  ]);
  const harvestedKg = visits.reduce((t, v) => t + (v.harvest_kg ?? 0), 0);
  const gap = fmtGap(f.area_measured_ha, f.area_declared_ha);
  const title = `${f.producer_name}${f.name ? `, ${f.name.charAt(0).toLowerCase()}${f.name.slice(1)}` : ''}`;
  const today = new Date().toISOString().slice(0, 10);
  const last = series.filter((p) => p.ndvi !== null).at(-1);
  const stage = probableStage(f.status, f.days_since_sowing ?? null);
  const rows: [string, React.ReactNode][] = [
    ['Surface mesurée', <strong key="m">{fmtHa(f.area_measured_ha)}</strong>],
    ['Surface déclarée', fmtHa(f.area_declared_ha)],
    ['Écart', gap?.text ?? '—'],
    ['Semis', f.sown_on ? `${fmtDay(f.sown_on)}${f.days_since_sowing != null && f.days_since_sowing >= 0 ? `, J+${f.days_since_sowing}` : ''}` : '—'],
    ...(f.bare_pct != null && f.bare_pct > 0
      ? ([['Surface dénudée', `${fmtNum(f.bare_pct, 0)} % (dernière image)`]] as [string, React.ReactNode][])
      : []),
    // Vigueur (spec #57) : pic NDVI classé contre les champs de la campagne qui ont passé leur pic. Pas un rendement.
    ...(f.vigour_tier != null
      ? ([[
          'Vigueur',
          `${VIGOUR[f.vigour_tier]} (pic NDVI ${fmtNum(f.peak_ndvi, 2)}, ${f.vigour_peers} champs comparés)`,
        ]] as [string, React.ReactNode][])
      : []),
    ['Irrigation', f.irrigation ?? '—'],
    ['Source d’eau', f.water_source ?? '—'],
    ['Contour', f.contour?.length ? `${f.contour.length} sommets, ${fmtNum(f.perimeter_m, 0)} m de tour` : 'À relever'],
  ];
  // Semences reçues : « Spunta 60 kg et Sahel 20 kg reçues le 24/10/2026 ».
  const seedText = seeds.length
    ? `${seeds.map((s) => `${s.variety} ${fmtNum(s.quantity_kg, 1)} kg`).join(', ').replace(/, ([^,]*)$/, ' et $1')} ${seeds.length > 1 ? 'reçues' : 'reçue'}${
        new Set(seeds.map((s) => s.received_on)).size === 1 && seeds[0].received_on ? ` le ${fmtDay(seeds[0].received_on)}` : ''
      }`
    : 'Aucune semence notée';
  return (
    <div>
      <TopBar
        title={title}
        before={
          <Link href="/champs" aria-label="Retour aux champs" className="flex h-10 w-10 items-center justify-center rounded-md border border-line bg-white hover:bg-chalk">
            <ArrowLeft className="h-4 w-4" />
          </Link>
        }
        after={<StatusPill status={f.status} />}
      >
        <span className="text-[14px] text-board-muted">
          {[f.village, f.agent_name && `relevé par ${f.agent_name} le ${fmtDay(f.created_at)}`].filter(Boolean).join(', ')}
        </span>
      </TopBar>
      <div className="grid gap-5 p-6 xl:grid-cols-[380px_1fr]">
        <div className="space-y-5">
          <section className="card-b overflow-hidden">
            <div className="relative">
              {f.geometry ? (
                <>
                  <ParcelsMap
                    className="h-[250px] w-full"
                    interactive={false}
                    parcels={[
                      ...around.map((n) => ({ id: n.id, geometry: n.geometry, fill: STATUS_FILL[n.status], href: `/champs/${n.id}` })),
                      { id: f.id, geometry: f.geometry, fill: STATUS_FILL[f.status] ?? '#D5D8D0', focus: true, inner: f.inner },
                    ]}
                  />
                  <span className="absolute bottom-3 left-3 z-[450] rounded bg-[#163A2C]/85 px-2 py-1 text-[12px] text-white">Pointillés : marge de 5 m retirée</span>
                </>
              ) : (
                <div className="flex h-[250px] items-center justify-center bg-[#E4E5E0] p-6 text-center text-board-muted">
                  Pas encore de contour GPS : l’agent doit faire le tour du champ.
                </div>
              )}
            </div>
            <dl className="px-5 py-1">
              {rows.map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4 border-b border-line-soft py-2.5 text-[14px] last:border-0">
                  <dt className="text-board-muted">{k}</dt>
                  <dd className="tabular text-right">{v}</dd>
                </div>
              ))}
            </dl>
          </section>

          <section className="card-b p-5">
            <h2 className="text-[18px] leading-6">{producer?.name ?? f.producer_name}</h2>
            <p className="mt-2 text-[14px] text-board-muted">
              {[producer?.sex ? SEXES[producer.sex as keyof typeof SEXES] : null, producer?.member_card && `carte ${producer.member_card}`, producer?.national_id && `CNI ${maskCni(producer.national_id, user.role === 'admin')}`, fmtPhone(producer?.phone)]
                .filter(Boolean)
                .join(', ') || '—'}
            </p>
            {producer?.commune && <p className="mt-1 text-[14px] text-board-muted">Commune : {producer.commune}</p>}
            <p className="mt-2 text-[14px]">{producer?.consent_at ? `Consentement donné le ${fmtDay(producer.consent_at)}` : 'Consentement à recueillir'}</p>
            {producer && (producer.area_declared_ha != null || producer.area_validated_ha != null) && (
              <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-[14px]">
                <dt className="text-board-help">Déclarée (fiche)</dt>
                <dd className="tabular">{fmtHa(producer.area_declared_ha)}</dd>
                <dt className="text-board-help">Validée (fiche)</dt>
                <dd className="tabular">{fmtHa(producer.area_validated_ha)}</dd>
                <dt className="text-board-help">Mesurée{producer.fields > 1 ? ` (${producer.fields} champs)` : ''}</dt>
                <dd className="tabular">
                  {fmtHa(producer.area_measured_ha)}
                  {fmtGap(producer.area_measured_ha, producer.area_validated_ha) && (
                    <span className="text-board-help"> · écart avec la validée : {fmtGap(producer.area_measured_ha, producer.area_validated_ha)!.text}</span>
                  )}
                </dd>
              </dl>
            )}
            <p className="mt-2 text-[14px]">{seedText}</p>
            <Link href={`/producteurs?q=${encodeURIComponent(producer?.name ?? f.producer_name)}`} className="mt-3 inline-block text-[14px] font-semibold underline underline-offset-4">
              Voir ses champs
            </Link>
            {producer?.photo_id && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={`/api/photos/${producer.photo_id}`} alt="Photo du producteur" className="mt-4 h-20 w-20 rounded-md object-cover" />
            )}
          </section>

          {f.photos.length > 0 && (
            <section className="card-b p-5">
              <h2 className="text-[18px] leading-6">{f.photos.length > 1 ? `Photos du champ (${f.photos.length})` : 'Photo du champ'}</h2>
              <ul className={`mt-3 grid gap-3 ${f.photos.length > 1 ? 'grid-cols-2' : ''}`}>
                {f.photos.map((ph, i) => (
                  <li key={ph.id}>
                    <a href={`/api/photos/${ph.id}`} target="_blank" rel="noreferrer" className="block">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={`/api/photos/${ph.id}`}
                        alt={`Photo du champ ${i + 1}`}
                        className={`w-full rounded-md object-cover ${f.photos.length > 1 ? 'aspect-[4/3]' : 'max-h-72'}`}
                      />
                    </a>
                    {ph.taken_at && <p className="mt-1 text-[13px] text-board-help">{fmtDateTime(ph.taken_at)}</p>}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <div className="space-y-5">
          {f.alerts.length > 0 && (
            <section id="alertes" className="border-l-4 border-alert bg-alert-bg px-5 py-4" role="alert">
              <ul className="space-y-3">
                {f.alerts.map((a) => {
                  const [title, body] = alertParts(a.message);
                  return (
                    <li key={a.code}>
                      <p className="text-[15px] font-semibold">{title}</p>
                      {body && <p className="mt-1 text-[14px]">{body}</p>}
                    </li>
                  );
                })}
              </ul>
              {can(user, 'review_alerts') && (
                <form action={`/api/champs/${f.id}/alertes`} method="post" className="mt-4">
                  <button className="btn-b-ghost">{f.alerts.length > 1 ? 'Marquer ces alertes comme vues' : 'Marquer comme vue'}</button>
                  <p className="mt-2 text-[13px] text-board-muted">Le champ sort de la liste « à vérifier ». Si une alerte revient plus tard, il y retourne.</p>
                </form>
              )}
            </section>
          )}
          {f.reviewed_alerts.length > 0 && (
            <section id={f.alerts.length ? undefined : 'alertes'} className="card-b px-5 py-4" role="status">
              {vu === '1' && f.alerts.length === 0 && <p className="mb-2 text-[15px] font-semibold">{f.reviewed_alerts.length > 1 ? 'Alertes marquées comme vues.' : 'Alerte marquée comme vue.'}</p>}
              <ul className="space-y-1 text-[14px] text-board-muted">
                {f.reviewed_alerts.map((a) => (
                  <li key={a.code}>{`${alertParts(a.message)[0]} : vue${a.reviewed_by ? ` par ${a.reviewed_by}` : ''} le ${fmtDay(String(a.reviewed_at))}.`}</li>
                ))}
              </ul>
            </section>
          )}

          {stage && (
            <section className="card-b px-5 py-4" id="stade">
              <p className="text-[15px] font-semibold">
                {`${stage.label} probable${f.days_since_sowing != null ? ` (J+${f.days_since_sowing})` : ''}`}
                <span className="ml-2 text-[13px] font-normal text-board-help">BBCH {stage.bbch}</span>
              </p>
              <p className="mt-1 text-[14px]">{stage.tip}</p>
            </section>
          )}
          <section className="card-b p-5" id="visites">
            <div className="flex items-baseline justify-between gap-4">
              <h2 className="text-[18px] leading-6">Visites de suivi</h2>
              {harvestedKg > 0 && <span className="text-[14px] text-board-muted">{`Poids récolté : ${fmtNum(harvestedKg, 0)} kg`}</span>}
            </div>
            {prevue === '1' && <p className="mt-2 text-[14px] font-semibold">Visite prévue : elle apparaît dans l’app de l’agent à sa prochaine synchronisation.</p>}
            {prevue === '0' && <p className="mt-2 text-[14px] font-semibold">Ce champ a déjà une visite prévue.</p>}
            {planned.length > 0 && (
              <ul className="mt-3 space-y-1 text-[14px]">
                {planned.map((pv) => (
                  <li key={pv.id} className={pv.late ? 'font-semibold text-alert-text' : ''}>
                    {`${REASON_LABELS[pv.reason]} le ${fmtDay(pv.due_on)}${pv.late ? ' (en retard)' : ''}, ${pv.agent_name ?? 'sans agent'}${pv.note ? ` : ${pv.note}` : ''}`}
                  </li>
                ))}
              </ul>
            )}
            {visits.length ? (
              <ul className="mt-3 divide-y divide-line-soft">
                {visits.map((v) => (
                  <li key={v.id} className="flex gap-3 py-3">
                    <a href={`/api/photos/${v.photo_id}`} target="_blank" rel="noreferrer" className="shrink-0">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={`/api/photos/${v.photo_id}`} alt="Photo de la visite" className="h-16 w-16 rounded-md object-cover" />
                    </a>
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2 text-[14px] text-board-muted">
                        {visitWhen(v)} <ProofTag proof={v.proof} distance={v.distance_m} />
                      </p>
                      <p className="mt-1 text-[14px]">{visitSentence(v)}</p>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-[14px] text-board-muted">Aucune visite pour l’instant.</p>
            )}
            {can(user, 'plan_visits') && planned.length === 0 && (
              <div className="mt-4 border-t border-line-soft pt-4">
                <PlanVisitForm action={`/api/champs/${f.id}/visites`} agents={agents} label="Prévoir une visite" />
              </div>
            )}
          </section>

          <section className="card-b p-5" id="satellite">
            <div className="flex items-baseline justify-between gap-4">
              <h2 className="text-[18px] leading-6">NDVI depuis le semis</h2>
              {last && (
                <span className="text-[14px] text-board-muted">
                  Dernier relevé <span className="display ml-1 text-[32px] text-board-text">{last.ndvi!.toFixed(2).replace('.', ',')}</span>
                </span>
              )}
            </div>
            {series.some((p) => p.ndvi !== null) ? (
              <>
                <div className="mt-3">
                  <NdviChart series={series} sownOn={f.sown_on} today={today} dropAlert={f.alerts.some((a) => a.code === 'ndvi_drop')} />
                </div>
                <div className="mt-2 flex flex-wrap gap-5 text-[13px] text-board-muted">
                  <span className="inline-flex items-center gap-2">
                    <span className="h-0.5 w-5 bg-board-text" /> NDVI mesuré sur le champ
                  </span>
                  {f.sown_on && (
                    <span className="inline-flex items-center gap-2">
                      <span className="h-3 w-5 bg-[#A9C47F]/50" /> Plage attendue pour la pomme de terre
                    </span>
                  )}
                  {series.some((p) => p.ndvi !== null && p.ndmi !== null) && (
                    <span className="inline-flex items-center gap-2" title="Humidité de la végétation (bandes B08 et B11). Indicatif, sans alerte.">
                      <span className="w-5 border-t-2 border-dashed border-[#2F6FA3]" /> NDMI : humidité de la végétation
                    </span>
                  )}
                  {f.indicative && <span>Suivi indicatif : champ trop petit pour Sentinel-2.</span>}
                </div>
              </>
            ) : (
              <p className="mt-3 text-[14px] text-board-muted">
                {f.status === 'none' ? 'Le suivi commence dès que le contour du champ est relevé.' : 'En attente des premières images Sentinel-2.'}
              </p>
            )}
          </section>

          {series.length > 0 && f.geometry != null && (
            <section className="card-b p-5">
              <h2 className="mb-4 text-[18px] leading-6">Le champ à chaque passage du satellite</h2>
              <SatellitePasses geometry={f.geometry} series={series} />
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
