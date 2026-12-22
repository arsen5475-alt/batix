-- Retour arrière : supprime uniquement l'étiquette de source, aucun montant n'est touché.
alter table public.devis_lignes drop column if exists price_source;
