/**
 * Numéro de carte nationale d'identité (CNI) d'un producteur (spec 2guntan/guis#51, ADR-0005).
 * 13 ou 14 caractères, chiffres ou lettres et chiffres ; espaces, tirets et points retirés, lettres en majuscules.
 * Masqué partout sauf pour l'admin : seuls les 4 derniers caractères restent lisibles.
 */
export const CNI_RE = /^[A-Z0-9]{13,14}$/;
export const CNI_FORMAT = 'Le numéro CNI doit avoir 13 ou 14 caractères (chiffres, ou lettres et chiffres).';

export function normalizeCni(v: string | null | undefined): string | null {
  const s = (v ?? '').replace(/[\s.\-_/]/g, '').toUpperCase();
  return s ? s : null;
}

export function maskCni(v: string | null | undefined, full = false): string | null {
  if (!v) return null;
  return full ? v : `•••• ${v.slice(-4)}`;
}
