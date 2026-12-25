# Folio — pont ChatGPT / atelier

## Identification et sécurité
- Chercher le numéro en tête du nom de discussion, puis vérifier le nom complet contre `public.folio_items.name`. Le numéro seul n'est pas suffisant en cas de doublon : demander confirmation.
- N’utiliser que des constats, gestes effectivement réalisés et mesures explicitement donnés par Bruno. Ne jamais inventer un résultat ou interpréter une intention/une suggestion comme une réparation effectuée.
- Lire les suivis existants avant insertion et ne pas répéter le même constat. Ne jamais écraser une étude, une photo, un prix ou une ancienne mesure. Si une correction est nécessaire, ajouter un suivi rectificatif.
- Ne pas changer directement le dossier ni le statut de vente au titre du carnet : le déclencheur SQL déplace automatiquement une montre non vendue de « À réparer » vers « À vendre » lorsque le dernier statut devient `ready`. Elle revient dans « À réparer » si le dernier statut devient `to_check`, `to_repair` ou `in_progress`. Les autres dossiers, dont « En vente », « Vendus » et « Collection », restent intacts. Le statut technique `ready` ne doit être écrit que quand Bruno indique que la montre est vraiment prête pour la vente ou valide clairement les contrôles finaux.
- Si aucune fiche unique ne correspond, demander à Bruno : ne pas créer de doublon. Une discussion seule ne prouve pas l'existence de la fiche Folio.

## Données
Table `public.folio_workshop_events` : une ligne par observation, append-only.
- `item_id` et `user_id` : copier ceux de la fiche exacte.
- `phase` : `reception`, `intervention`, `final` ou `status`.
- `status` : NULL (pas de changement), `to_check`, `to_repair`, `in_progress`, `ready`.
- `source` : `chatgpt` pour une mise à jour depuis une discussion, `manual` pour la saisie dans Folio.
- `notes` : constat/diagnostic/travaux factuels, en français.
- `occurred_at` : date de la mesure ou de l’intervention si connue ; sinon date de saisie.
- `measurements` JSONB : seules les valeurs connues ; exemple fictif de format : `{"positions":{"CH":{"rate":2,"amplitude":245,"beat_error":0.2},"CB":{"rate":-1,"amplitude":240}},"lift_angle":53,"rdm_hours":46}`. Unités s/j, degrés, ms, heures ; ne pas convertir une mesure approximative en valeur exacte, la noter en texte.
- La dernière entrée datée contenant un statut détermine l'indicateur. Les événements sont ajoutés sans mise à jour des prix ni des frais. Seuls le dossier, l’ordre et la date de modification changent dans les deux étapes atelier si nécessaire. Vérifier la fiche après insertion. Si les dossiers sont ambigus ou configurés différemment pour les totaux, ne pas déplacer automatiquement et signaler le cas. Le journal est récupéré par la synchronisation Folio.

## Photos
`public.folio_photos.photo_kind` : `purchase` (achat), `sale` (vente), `unknown` (ancienne photo non classée). Les anciennes photos restent intactes et sont à classer manuellement si besoin. Dans « À réparer », la photo d’achat prend la priorité ; dans les autres dossiers, une photo de vente prend la priorité.

L'accès aux discussions ChatGPT en temps réel n'est pas un déclencheur du site : effectuer les écritures depuis la conversation où la mise à jour est demandée et où l'accès Supabase est disponible. Confirmer à Bruno ce qui a réellement été enregistré.


## Cycle commercial
- « À vendre » signifie prête à vendre ; « En vente » signifie annonce effectivement publiée. Bruno confirme publication et vente (montant réel). Ne pas confondre prix demandé et recette de vente. Ne jamais publier ni déclarer vendue sans confirmation explicite.

## Centrage non destructif (6.39)
Chaque photo conserve son point focal normalisé dans `folio_photos.focus_x` et `focus_y` (0 à 1, centre 0,5). Le point guide le cadrage d’affichage sans toucher au fichier original. Le centrage seul met à jour les deux colonnes de la photo identifiée, jamais son fichier, son type, sa montre ou les prix.
