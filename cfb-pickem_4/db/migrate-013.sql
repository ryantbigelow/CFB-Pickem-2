-- Run after migrate-012.sql. Safe to run twice.
-- ALREADY APPLIED to the live database on Dec 25, 2026 (by Claude, via the
-- Supabase connection) -- this file is the record of exactly what ran.
--
-- No CFP 2. Ryan dropped the semis + title period the same day it was
-- made: with one side per bet (migrate-011.sql), three games are only six
-- bets for six players, so the last pickers would have had no real choice.
-- CFP 1 (the quarterfinals) is now the season's last period:
--
--   Bowl 2  Dec 25 - Jan  2   2 picks   20 non-playoff bowls
--   CFP 1   Dec 30 - Jan  1   1 pick    the 4 quarterfinals -- season ends
--
-- Nothing else needed changing: the Sunday cron finds no period after
-- CFP 1 and leaves it open; CFP 1's window ends Jan 1, so the semis and
-- title are never imported. Deleted only if nothing is attached to it.

delete from periods p
using seasons s
where s.id = p.season_id and s.label = '26-27' and p.label = 'CFP 2'
  and not exists (select 1 from games g where g.period_id = p.id)
  and not exists (select 1 from picks k where k.period_id = p.id)
  and not exists (select 1 from weekend_previews w where w.period_id = p.id);
