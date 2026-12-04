import 'server-only';
import { userFromRequest, type User } from '@/lib/auth';
import { redirectTo } from '@/lib/redirect';
import { can } from '@/lib/rights';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID.test(v);

/** Formulaire « Prévoir une visite » (fiche champ, liste des champs) : date, agent (facultatif), note. */
export async function readPlanForm(req: Request): Promise<{ user: User; form: FormData; due_on: string; agent_id: string | null; note: string | null } | Response> {
  const user = await userFromRequest(req);
  if (!user) return redirectTo('/login');
  if (!can(user, 'use_dashboard')) return redirectTo('/login?refus=1');
  if (!can(user, 'plan_visits')) return new Response('Votre compte ne peut pas prévoir de visites.', { status: 403 });
  const form = await req.formData();
  const due_on = String(form.get('due_on') ?? '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(due_on) || Number.isNaN(Date.parse(due_on))) return new Response('Date prévue invalide.', { status: 400 });
  const agent = form.get('agent_id');
  const note = String(form.get('note') ?? '').trim().slice(0, 500);
  return { user, form, due_on, agent_id: isUuid(agent) ? agent : null, note: note || null };
}
