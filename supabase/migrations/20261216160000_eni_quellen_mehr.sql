-- ENI recherchiert beim Nachdenken mit mehreren Suchen und haengt bis zu
-- zwoelf Quellen an eine Antwort (`eniWebRecherche.ts`). `nr` erlaubte nur 1
-- bis 5; ein Insert mit mehr Quellen scheiterte dann als Ganzes, und ENI
-- wuesste eine Nachricht spaeter nichts mehr von seiner Recherche.
--
-- Nur die Obergrenze steigt. Keine Zeile wird geaendert, RLS, Grants und
-- Policies bleiben, wie sie sind. Erst diese Migration, dann die Function.
alter table public.eni_quellen
  drop constraint eni_quellen_nr_check,
  add constraint eni_quellen_nr_check check (nr between 1 and 20);
