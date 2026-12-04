import { Tag } from '@/components/StatusBadge';
import { fmtDateTime, fmtDay, fmtNum } from '@/lib/format';
import { CAUSE_LABELS, LEAVES_EATEN_LABELS, OBSERVED_STAGES, PROOF_LABELS } from '@/lib/visits';
import type { VisitRow } from '@/lib/visit-queries';

/** Date du jour + n jours, en AAAA-MM-JJ (valeur par défaut des formulaires). */
export const dayPlus = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

/** Formulaire « Prévoir une visite » : date, agent (par défaut l'agent de suivi), note. `hidden` : filtres de la liste. */
export function PlanVisitForm({
  action,
  agents,
  hidden = {},
  label,
}: {
  action: string;
  agents: { id: string; name: string }[];
  hidden?: Record<string, string>;
  label: string;
}) {
  return (
    <form action={action} method="post" className="flex flex-wrap items-end gap-3">
      {Object.entries(hidden).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <label className="flex flex-col gap-1 text-[13px] text-board-muted">
        Date prévue
        <input type="date" name="due_on" required defaultValue={dayPlus(2)} className="input-b" />
      </label>
      <label className="flex flex-col gap-1 text-[13px] text-board-muted">
        Agent
        <select name="agent_id" className="input-b" defaultValue="">
          <option value="">Agent de suivi du champ</option>
          {agents.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </label>
      <label className="flex min-w-[200px] flex-1 flex-col gap-1 text-[13px] text-board-muted">
        Note pour l’agent
        <input type="text" name="note" maxLength={500} placeholder="Facultatif" className="input-b" />
      </label>
      <button className="btn-b">{label}</button>
    </form>
  );
}

export function ProofTag({ proof, distance }: { proof: VisitRow['proof']; distance?: number | null }) {
  const tone = proof === 'verified' ? 'neutral' : proof === 'outside' ? 'alert' : 'ochre';
  const extra = proof === 'outside' && distance != null ? ` (${fmtNum(distance, 0)} m)` : '';
  return <Tag tone={tone}>{`${PROOF_LABELS[proof]}${extra}`}</Tag>;
}

/** Une visite en une phrase : stade, buttage, feuilles, taches, irrigation, récolte, défanage, cause, note. */
export function visitSentence(v: VisitRow): string {
  const bits: string[] = [OBSERVED_STAGES[v.stage as keyof typeof OBSERVED_STAGES]?.label ?? v.stage];
  if (v.hilled != null) bits.push(v.hilled ? 'butté' : 'pas butté');
  if (v.leaves_eaten && v.leaves_eaten !== 'none') bits.push(`feuilles mangées ${LEAVES_EATEN_LABELS[v.leaves_eaten]}`);
  if (v.leaf_spots) bits.push('taches sur les feuilles');
  if (v.irrigation_stopped) bits.push('irrigation arrêtée');
  if (v.harvest !== 'no')
    bits.push(
      `récolte ${v.harvest === 'full' ? 'complète' : 'partielle'} le ${fmtDay(v.harvested_on)} : ${v.bags} sacs de ${fmtNum(v.bag_kg, 0)} kg, ${fmtNum(v.harvest_kg, 0)} kg`,
    );
  if (v.haulm_killed) bits.push(`défané, récolte prévue le ${fmtDay(v.planned_harvest_on)}`);
  if (v.cause) bits.push(`cause : ${CAUSE_LABELS[v.cause as keyof typeof CAUSE_LABELS]?.toLowerCase() ?? v.cause}`);
  const s = bits.join(', ');
  return `${s.charAt(0).toUpperCase()}${s.slice(1)}.${v.note ? ` « ${v.note} »` : ''}`;
}

export const visitWhen = (v: VisitRow) => `${fmtDateTime(v.visited_at)}${v.agent_name ? `, ${v.agent_name}` : ''}`;
