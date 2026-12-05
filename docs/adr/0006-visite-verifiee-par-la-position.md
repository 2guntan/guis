---
statut: accepté
---

# Une visite est « vérifiée » si la position du téléphone est dans le champ

Le président veut s'assurer que les **visites prévues** ont bien été faites. L'app enregistre, avec chaque **visite de suivi**, la position du téléphone, sa précision, l'heure du téléphone, une photo géolocalisée, et le serveur note l'heure de réception. Le serveur marque la visite **vérifiée** si la position est dans le contour du **champ** ou à moins de 50 m, avec une précision de 50 m ou mieux. Sinon elle est « hors du champ » ou « sans position ». Une visite envoyée ne se modifie plus : elle ne peut donc pas entrer en conflit (ADR-0004).

C'est une bonne preuve, pas une preuve absolue : une position simulée ou une heure de téléphone modifiée ne sont pas détectées. On l'accepte pour rester simple.

## Options écartées

- **Signature ou code du producteur** : demande un échange de plus avec le producteur et se contourne aussi.
- **Photo seule** : une photo peut être prise ailleurs ou réutilisée.
