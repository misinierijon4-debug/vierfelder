-- Was jemand gegessen hat, grob geschaetzt: eine Zeile je Mahlzeit, mit Namen,
-- Kalorien und, wo es sich schaetzen laesst, Protein. Die Zahlen kommen meist
-- von ENI, die ein Foto ansieht und schaetzt; geschrieben wird erst, wenn die
-- Person auf der Karte tippt (src/lib/eniAktion.ts), oder von Hand im
-- Essensbereich der App.
--
-- Anders als gewicht und einheiten sieht jede Person nur ihre eigenen
-- Mahlzeiten. Essen ist kein Duellfeld und zaehlt nicht in die Wochenwertung.
-- Die Edge Function `eni` liest die Tabelle mit dem Token der Person, RLS
-- reicht ihr also nur die eigenen Zeilen.
--
-- Die id kommt vom Client, bei ENI fest aus Nachricht und Stelle: ein zweiter
-- Tipp auf dieselbe Karte legt nichts doppelt an. `erstellt` setzt die
-- Datenbank. Aenderung ohne Datenbestand: die Tabelle ist neu.
create table public.mahlzeiten (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  tag date not null,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  kcal integer not null check (kcal between 0 and 5000),
  protein integer check (protein is null or protein between 0 and 500),
  quelle text not null default 'getippt' check (quelle in ('eni', 'getippt')),
  erstellt timestamptz not null default now()
);

create index mahlzeiten_nutzer_tag_idx on public.mahlzeiten (user_id, tag desc);

alter table public.mahlzeiten enable row level security;
revoke all on public.mahlzeiten from anon, authenticated;
grant select, insert, update, delete on public.mahlzeiten to authenticated;

create policy "mahlzeiten lesen" on public.mahlzeiten
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "mahlzeiten anlegen" on public.mahlzeiten
  for insert to authenticated with check (
    (select auth.uid()) = user_id and exists (
      select 1 from public.profile where id = (select auth.uid()) and person in ('erijon','koray')
    )
  );
create policy "mahlzeiten aendern" on public.mahlzeiten
  for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "mahlzeiten loeschen" on public.mahlzeiten
  for delete to authenticated using ((select auth.uid()) = user_id);

-- der zeitpunkt der eintragung gehoert der datenbank: ein client kann ihn
-- weder beim anlegen setzen noch spaeter verschieben
create function public.mahlzeiten_erstellt_fest() returns trigger
  language plpgsql security invoker set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.erstellt = now();
  else
    new.erstellt = old.erstellt;
  end if;
  return new;
end;
$$;
create trigger mahlzeiten_erstellt before insert or update on public.mahlzeiten
  for each row execute function public.mahlzeiten_erstellt_fest();
