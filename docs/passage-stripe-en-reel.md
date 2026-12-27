# FIXAR Devis — passage de Stripe du mode test au mode réel

À faire le jour où le Kbis de FIXAR est reçu et le compte Stripe activé. Compter une heure.
Les clés secrètes ne se collent jamais dans une conversation ni dans le code : uniquement dans les secrets Supabase.

## Avant
- [ ] Compte Stripe « Fixar » activé (Kbis, IBAN professionnel, identité du dirigeant).
- [ ] Dans Stripe › Paramètres › Informations publiques : nom « FIXAR Devis », adresse, e-mail contact@fixar-pro.fr.
- [ ] Dans Stripe › Paramètres › Facturation › Factures : numéro de TVA de FIXAR renseigné (il apparaît sur les factures).
- [ ] Textes légaux validés et complétés (passages surlignés), bandeau « Projet » retiré.

## Bascule (dans cet ordre)
1. Supabase › Edge Functions › Secrets : remplacer `STRIPE_SECRET_KEY` par la clé **réelle** (`sk_live_…`).
2. Stripe (mode réel) › Développeurs › Webhooks : créer le point de terminaison
   `https://llakesuqcugmdniaqdjr.supabase.co/functions/v1/stripe-webhook`
   avec les 4 mêmes événements qu'en test, puis copier son secret de signature dans le secret Supabase `STRIPE_WEBHOOK_SECRET`.
3. Supprimer le secret Supabase mal nommé (celui dont le *nom* commence par `sk_test_`).
4. Déployer la version 4 de `stripe-checkout` (fichier `supabase/functions/stripe-checkout/index.ts`) :
   prix 29,90 € HT + TVA 20 %, adresse de facturation et n° de TVA du client.
5. Dans `index.html`, remplacer la clé publique `STRIPE_PK` (`pk_test_…`) par la clé publique réelle (`pk_live_…`) et publier.
6. Remettre à zéro les abonnements créés en test (identifiants de test inutilisables en réel) :
   `update companies set stripe_customer_id=null, stripe_subscription_id=null, subscription_status='none' where stripe_customer_id is not null;`
   (vérifier d'abord le nom exact des colonnes ; l'entreprise M.S.AMULTI GROUP devra réactiver son abonnement ou recevoir un accès offert).

## Vérification
- [ ] Créer un compte neuf, activer l'essai avec une vraie carte : la page Stripe affiche « 29,90 € HT + TVA 5,98 € = 35,88 € » et « 30 jours gratuits ».
- [ ] Retour dans FIXAR Devis : l'accès s'ouvre (statut `trialing`).
- [ ] « Mon entreprise » › « Gérer mon abonnement » : le portail s'ouvre, l'annulation fonctionne.
- [ ] Annuler cet abonnement d'essai pour ne pas être prélevé.

## Après
- [ ] Renouveler (« roll ») les anciennes clés de test `sk_test_…` et `whsec_…`, qui sont passées dans une conversation.
- [ ] Décider de l'accès des testeurs (voir ci-dessous).

## Accès des testeurs avant le lancement
Depuis l'activation du paiement, un compte sans abonnement est bloqué par l'écran d'activation.
En mode test, un testeur peut activer l'essai avec la carte de test `4242 4242 4242 4242` (date future, code quelconque).
Autre solution : lui offrir l'accès en base (`subscription_status='active'` pour son entreprise).
