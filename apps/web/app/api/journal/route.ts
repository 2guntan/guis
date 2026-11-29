import { handle, json } from '@/lib/api';
import { listJournal } from '@/lib/journal';

export const dynamic = 'force-dynamic';

/** Journal d'activité (admin) : `?personne=&type=&du=&au=&avant=`, 100 lignes, la plus récente d'abord. */
export const GET = handle(async (req) => {
  const sp = new URL(req.url).searchParams;
  const f = Object.fromEntries(['personne', 'type', 'du', 'au', 'avant'].map((k) => [k, sp.get(k) ?? undefined]));
  return json(await listJournal(f));
}, { can: 'view_journal' });
