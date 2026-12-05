'use client';

import { Printer } from 'lucide-react';

/** « Imprimer ou enregistrer en PDF » : la boîte d'impression du navigateur (rapport de campagne, spec #56). */
export function PrintButton() {
  return (
    <button type="button" className="btn-b no-print" onClick={() => window.print()}>
      <Printer className="h-4 w-4" /> Imprimer ou enregistrer en PDF
    </button>
  );
}
