-- Allow externally imported AI meal estimates alongside ENI and manual entries.
-- Does not alter RLS policies, grants, triggers, or existing rows.
alter table public.mahlzeiten
  drop constraint mahlzeiten_quelle_check,
  add constraint mahlzeiten_quelle_check check (quelle in ('eni', 'getippt', 'extern'));
