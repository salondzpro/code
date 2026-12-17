-- 0084 — Le professionnel peut CHANGER le lien de son salon (17 déc. 2026, demande du propriétaire).
--
-- Un lien est imprimé (étiquettes, QR, flyers) et partagé (WhatsApp, Instagram) : l'ancien ne doit
-- jamais casser ni, pire, mener un jour chez un autre salon. Chaque ancien lien est donc GARDÉ ici,
-- au salon qui l'a porté, pour toujours : la page publique et l'aperçu de partage le résolvent, et
-- aucun nouveau salon ne peut le prendre.

create table if not exists public.salon_slug_aliases (
  slug text primary key,
  salon_id uuid not null references public.salons (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists salon_slug_aliases_salon_idx on public.salon_slug_aliases (salon_id);

-- Lue et écrite par l'API seule (clé secrète).
alter table public.salon_slug_aliases enable row level security;
revoke all on public.salon_slug_aliases from public, anon, authenticated;

-- Slug automatique d'un nouveau salon : évite aussi les anciens liens des autres salons.
create or replace function public.salons_before_insert()
returns trigger language plpgsql as $$
declare
  v_base text;
  v_candidate text;
  v_i int := 0;
begin
  if new.slug is null or new.slug = '' then
    v_base := coalesce(nullif(public.slugify(new.name), ''), 'salon');
    v_base := left(v_base, 50);
    v_candidate := v_base;
    while exists (select 1 from public.salons where slug = v_candidate)
       or exists (select 1 from public.salon_slug_aliases where slug = v_candidate) loop
      v_i := v_i + 1;
      v_candidate := v_base || '-' || v_i;
    end loop;
    new.slug := v_candidate;
  end if;
  return new;
end $$;
