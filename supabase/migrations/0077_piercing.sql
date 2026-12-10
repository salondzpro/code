-- MÉTIER « PERCEUSE » (10 déc. 2026, demande du propriétaire) : spécialité Piercing, côté femmes,
-- filtrable sur la place de marché et trouvable par la recherche (fr / ar / darija).
insert into public.categories (id, label_fr, label_ar, icon, sort_order, market) values
  ('piercing', 'Piercing', 'ثقب الأذن والجسم', 'gem', 28, 'women')
on conflict (id) do nothing;

insert into public.search_synonyms (term, category_ids) values
  ('piercing', '{piercing}'),
  ('piercings', '{piercing}'),
  ('perceuse', '{piercing}'),
  ('perceur', '{piercing}'),
  ('percage', '{piercing}'),
  ('percer', '{piercing}'),
  ('boucle', '{piercing}'),
  ('بيرسينغ', '{piercing}'),
  ('ثقب', '{piercing}'),
  ('تثقيب', '{piercing}')
on conflict (term) do nothing;
