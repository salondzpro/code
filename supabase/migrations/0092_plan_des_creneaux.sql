-- 0092 — Le plan de requête des créneaux est GARDÉ d'un appel à l'autre (24 déc. 2026).
-- Mesuré : plus de la moitié du temps de `get_available_slots_for` servait à REFAIRE le même plan à chaque
-- appel, et la liste des salons l'appelle une fois par salon. Le bon plan ne dépend pas des valeurs : tout
-- passe par `salon_id`. Le corps, les droits et les résultats de la fonction ne changent pas.
-- Retour arrière : `alter function … reset plan_cache_mode`.
alter function public.get_available_slots_for(uuid, integer, date, uuid, boolean, uuid, uuid[])
  set plan_cache_mode = 'force_generic_plan';
