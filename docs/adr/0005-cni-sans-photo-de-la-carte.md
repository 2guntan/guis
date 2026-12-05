---
statut: accepté
---

# Le numéro CNI est saisi par l'agent ; la photo de la carte n'est jamais gardée

Le président de la coopérative veut le numéro de carte nationale d'identité de chaque **producteur**. La collecte est déjà en cours : pour ne pas revisiter les producteurs déjà relevés, l'**agent** les appelle, le producteur envoie une photo de sa carte par WhatsApp, et l'agent saisit le numéro dans la fiche depuis l'app. Guis garde **le numéro seul**, facultatif, unique, de 13 ou 14 caractères (chiffres, ou lettres et chiffres pour les cartes récentes ; espaces et tirets retirés, lettres en majuscules), masqué à l'écran (4 derniers chiffres) sauf en saisie et pour l'**admin**, et absent de l'export Excel. L'agent efface la photo de WhatsApp une fois le numéro saisi.

## Options écartées

- **Garder la photo de la carte comme preuve** : c'est la donnée la plus sensible du projet (photo, date de naissance, adresse). Une fuite du VPS ou d'un téléphone exposerait la carte entière, alors que le numéro suffit pour identifier le producteur et repérer les doublons.
- **Saisie par le coordinateur au tableau de bord** : un nouvel écran et un nouveau circuit, alors que l'agent modifie déjà la fiche depuis l'app.
- **Champ obligatoire** : il bloquerait l'enregistrement des producteurs qui n'ont pas leur carte sur eux.
