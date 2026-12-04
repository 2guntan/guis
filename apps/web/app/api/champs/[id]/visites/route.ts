import { tx } from '@/lib/db';
import { logEvent } from '@/lib/journal';
import { isUuid, readPlanForm } from '@/lib/plan-form';
import { redirectTo } from '@/lib/redirect';
import { planVisits } from '@/lib/visit-queries';

/** « Prévoir une visite » sur la fiche champ (spec 2guntan/guis#54). */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await readPlanForm(req);
  if (r instanceof Response) return r;
  const id = (await params).id;
  if (!isUuid(id)) return new Response('Champ inconnu.', { status: 404 });
  const n = await tx(async (c) => {
    const n = await planVisits(c, [id], { due_on: r.due_on, agent_id: r.agent_id, note: r.note, by: r.user.id });
    if (n) await logEvent(c, { actor: r.user, action: 'visit_plan', object: { type: 'field', id }, detail: `pour le ${r.due_on}` });
    return n;
  });
  return redirectTo(`/champs/${id}?prevue=${n ? 1 : 0}#visites`);
}
