/**
 * Visites de suivi (spec 2guntan/guis#54, ADR-0006) : libellés partagés par l'API, le tableau de bord et l'app.
 */
/** Une visite est « vérifiée » à 50 m au plus du contour, avec une précision GPS de 50 m ou mieux. */
export const VISIT_PROOF_M = 50;

/** Stade observé : 7 choix pour l'agent, code BBCH pour l'analyse (docs/connaissances/pomme-de-terre-stades.md §4.1). */
export const OBSERVED_STAGES = {
  not_emerged: { label: 'Pas encore levé', bbch: '00–08' },
  leaves: { label: 'Levée, premières feuilles', bbch: '09–19' },
  cover: { label: 'Plantes qui se touchent', bbch: '20–39' },
  buds: { label: 'Boutons floraux', bbch: '50–59' },
  flowering: { label: 'Floraison', bbch: '60–69' },
  yellowing: { label: 'Feuillage qui jaunit', bbch: '80–93' },
  dry: { label: 'Fanes sèches ou récolté', bbch: '95–99' },
} as const;

export const PROOF_LABELS = { verified: 'Vérifiée', outside: 'Hors du champ', no_position: 'Sans position' } as const;

export const REASON_LABELS = { manual: 'Visite prévue', harvest: 'Visite de récolte', verification: 'Visite de vérification' } as const;

export const CAUSE_LABELS = {
  harvest_confirmed: 'Récolte confirmée non déclarée',
  haulm_killing: 'Défanage',
  crop_dead: 'Culture morte',
  wrong_contour: 'Contour faux',
  harvest_forgotten: 'Récolte oubliée dans l’app',
} as const;

export const LEAVES_EATEN_LABELS = { none: 'aucune', lt10: 'moins de 10 %', ge10: '10 % ou plus' } as const;
