/**
 * Stade probable d'un champ de pomme de terre et conseil du stade (spec 2guntan/guis#52).
 * Texte fixe tiré de docs/connaissances/pomme-de-terre-stades.md (§2 et §3.4), choisi selon le statut
 * calculé par le worker et les jours depuis le semis. Repère pour la coopérative, pas un diagnostic.
 */
export type Stage = { key: string; from: number; to: number; label: string; short: string; bbch: string; tip: string };

/** Périodes de la courbe attendue (§3.4), sans chevauchement, pour les bandes de fond de la courbe NDVI. */
export const STAGES: Stage[] = [
  {
    key: 'germination', from: 0, to: 20, label: 'Germination', short: 'Germination', bbch: '00–09',
    tip: 'Germination sous terre : ne pas trop arroser, l’excès d’eau abîme les germes.',
  },
  {
    key: 'leaves', from: 20, to: 30, label: 'Levée et premières feuilles', short: 'Levée', bbch: '09–19',
    tip: 'Garder le sol humide sans le détremper, et désherber : le couvert n’est pas encore fermé.',
  },
  {
    key: 'cover', from: 30, to: 45, label: 'Couverture du sol', short: 'Couverture', bbch: '20–39',
    tip: 'Le feuillage double chaque semaine : augmenter l’arrosage d’une semaine à l’autre (sol à 70–80 % de sa capacité en eau). Butter les plants.',
  },
  {
    key: 'tubers', from: 45, to: 70, label: 'Tubérisation et floraison', short: 'Tubérisation', bbch: '40–69',
    tip: 'Besoin en eau maximal (sol à 80–90 % de sa capacité en eau) : aucun tour d’eau ne doit sauter. Une chute de NDVI est suspecte.',
  },
  {
    key: 'bulking', from: 70, to: 90, label: 'Grossissement des tubercules', short: 'Fin de cycle', bbch: '70–89',
    tip: 'Le feuillage perd sa vigueur, c’est normal. Surveiller les taches sur les feuilles (alternariose, mildiou).',
  },
  {
    key: 'maturity', from: 90, to: 999, label: 'Maturité', short: 'Récolte', bbch: '90–99',
    tip: 'Réduire l’arrosage avant la récolte. Récolter tôt le matin et mettre les tubercules à l’ombre ; la récolte doit être déclarée à l’agent.',
  },
];

const byKey = (k: string) => STAGES.find((s) => s.key === k)!;
const byDay = (d: number) => STAGES.find((s) => d >= s.from && d < s.to) ?? STAGES[0];

export type ProbableStage = { label: string; bbch: string; tip: string };

/** Stade probable, ou null sans date de semis ou sans image (statut « sans contour » ou « en attente »). */
export function probableStage(status: string, days: number | null): ProbableStage | null {
  if (days == null || days < 0 || status === 'none' || status === 'waiting') return null;
  const st = (s: Stage) => ({ label: s.label, bbch: s.bbch, tip: s.tip });
  switch (status) {
    case 'bare':
      return days < 20
        ? st(byKey('germination'))
        : { label: 'Pas encore levé', bbch: '00–09', tip: 'Levée attendue entre J+20 et J+30. Au-delà de J+35, vérifier sur le terrain : semis non fait, échec ou contour faux.' };
    case 'emergence':
      return st(byKey('leaves'));
    case 'growth':
      return st(days < 45 ? byKey('cover') : byKey('tubers'));
    case 'peak':
      return st(days < 70 ? byKey('tubers') : byKey('bulking'));
    case 'senescence':
      return st(days < 90 ? byKey('bulking') : byKey('maturity'));
    case 'ready':
      return { label: 'Prêt à récolter', bbch: '80–93', tip: 'Le feuillage a jauni : prévoir la visite de récolte pour peser la récolte. Réduire l’arrosage.' };
    case 'harvested':
      return { label: 'Récolté', bbch: '99', tip: 'Le champ est redevenu nu : vérifier que la récolte a bien été déclarée et pesée.' };
    default:
      return st(byDay(days));
  }
}
