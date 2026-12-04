import { tx } from '@/lib/db';
import { logEvent } from '@/lib/journal';
import { readPlanForm } from '@/lib/plan-form';
import { fieldIdsMatching, type Filters } from '@/lib/queries';
import { redirectTo } from '@/lib/redirect';
import { planVisits } from '@/lib/visit-queries';

/**
 * « Prévoir une visite pour ces champs » sur la liste des champs (spec 2guntan/guis#54) : tous les champs qui
 * répondent aux filtres en cours (pas seulement la page affichée). Un champ qui a déjà une visite prévue est sauté.
 */
export async function POST(req: Request) {
  const r = await readPlanForm(req);
  if (r instanceof Response) return r;
  const f: Filters = {};
  for (const k of ['q', 'village', 'agent', 'statut', 'alerte'] as const) {
    const v = r.form.get(k);
    if (typeof v === 'string' && v) f[k] = v;
  }
  const ids = await fieldIdsMatching(f);
  const n = await tx(async (c) => {
    const n = await planVisits(c, ids, { due_on: r.due_on, agent_id: r.agent_id, note: r.note, by: r.user.id });
    if (n) await logEvent(c, { actor: r.user, action: 'visit_plan', detail: `${n} champ(s) pour le ${r.due_on}` });
    return n;
  });
  return redirectTo(`/visites?prevues=${n}&sur=${ids.length}`);
}
