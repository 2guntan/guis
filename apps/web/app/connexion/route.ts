import { SESSION_COOKIE, attemptLogin, logRefused, openSession } from '@/lib/auth';
import { redirectTo, safeNext } from '@/lib/redirect';
import { can } from '@/lib/rights';

/** Connexion au tableau de bord (formulaire de /login) : session dans un cookie HTTP-only. */
export async function POST(req: Request) {
  const form = await req.formData();
  const r = await attemptLogin(String(form.get('phone') ?? ''), String(form.get('password') ?? ''), 'web');
  if (r && 'blocked' in r) return redirectTo('/login?erreur=bloque');
  if (!r) return redirectTo('/login?erreur=identifiants');
  const user = r.user;
  if (!can(user, 'use_dashboard')) {
    await logRefused('login_failed', user.phone, 'web', 'compte de l’app');
    return redirectTo('/login?erreur=role');
  }
  const res = redirectTo(safeNext(String(form.get('suite') ?? '')));
  const secure = new URL(req.url).protocol === 'https:' || req.headers.get('x-forwarded-proto') === 'https';
  res.headers.append(
    'Set-Cookie',
    `${SESSION_COOKIE}=${await openSession(user, 'web')}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${60 * 60 * 24 * 30}${secure ? '; Secure' : ''}`,
  );
  return res;
}
