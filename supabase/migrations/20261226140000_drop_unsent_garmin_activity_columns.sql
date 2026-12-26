-- Garmin does not send a training load or a training effect label for the owner's
-- activities under any key, so both columns were null on every row. What was
-- checked is in docs/integrations/GARMIN.md ("Fields checked against Garmin", #174).
--
-- Push this only after the worker and the app that stopped using the columns are
-- live: the earlier worker's upsert names them and fails without them.
alter table public.fitness_activities
  drop column if exists training_load,
  drop column if exists training_effect_label;
