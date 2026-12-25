-- Run after schema.sql (and any earlier migrate-*.sql). Safe to run twice.
-- NOTE: CFP 2 was removed again the same day -- see db/migrate-013.sql.
-- ALREADY APPLIED to the live database on Dec 25, 2026 (by Claude, via the
-- Supabase connection) -- this file is the record of exactly what ran.
--
-- The rest of the 26-27 postseason, as Ryan set it on Christmas:
--
--   Bowl 2  Dec 25 - Jan  2   2 picks   the non-playoff bowls only (20 games)
--   CFP 1   Dec 30 - Jan  1   1 pick    the 4 playoff quarterfinals
--   CFP 2   Jan  3 - Feb  1   1 pick    the 2 semifinals + the title game
--
-- "CFB" (seq 18) becomes "CFP 2" at seq 19, and the new "CFP 1" takes seq
-- 18. Pick order rotates by seq, so CFP 1 inherits the order CFB would have
-- had and CFP 2 continues the rotation one step on.
--
-- CFP 1's dates overlap Bowl 2's -- the quarterfinals are played the same
-- days as other bowls -- so dates can't sort the games. The 4
-- quarterfinals are moved into CFP 1 by hand below, and lib/lines.ts never
-- imports a game that already belongs to another period, so they stay put.
--
-- CFP 2 runs to Feb 1 only so the title game falls inside it whatever
-- its exact date. It's the season's last period, so the Sunday cron never
-- closes it (there's nothing after it to open).
--
-- How the periods change hands: Ryan presses Change week to open CFP 1 once
-- Bowl 2's 12 picks are in -- it must be open before Miami @ Utah kicks off
-- (Wed Dec 30, 6:30 PM Central) or that game can't be picked. The Sunday
-- cron opens CFP 2 on Sun Jan 3 (from either Bowl 2 or CFP 1:
-- nextPeriodAfter() in lib/periods.ts skips a period whose dates are over).

-- 1. CFB -> CFP 2, moved to seq 19 (frees 18).
update periods
set seq = 19, label = 'CFP 2', picks_per_player = 1,
    window_start = '2027-01-03', window_end = '2027-02-01'
where season_id = (select id from seasons where label = '26-27')
  and label in ('CFB', 'CFP 2');

-- 2. The new CFP 1 at seq 18.
insert into periods (season_id, seq, label, picks_per_player, status, window_start, window_end)
select id, 18, 'CFP 1', 1, 'upcoming', '2026-12-30', '2027-01-01'
from seasons where label = '26-27'
on conflict (season_id, seq) do update
set label = 'CFP 1', picks_per_player = 1,
    window_start = '2026-12-30', window_end = '2027-01-01';

-- 3. Bowl 2 stays 2 picks, Dec 25 - Jan 2 (unchanged; restated for the record).
update periods set picks_per_player = 2, window_start = '2026-12-25', window_end = '2027-01-02'
where season_id = (select id from seasons where label = '26-27') and label = 'Bowl 2';

-- 4. Move the 4 quarterfinals from Bowl 2 to CFP 1. Only unpicked ones --
--    a quarterfinal already picked under Bowl 2 would stay there (none
--    were: Bowl 2 had no picks when this ran).
update games g
set period_id = (select pe.id from periods pe join seasons s on s.id = pe.season_id
                 where s.label = '26-27' and pe.label = 'CFP 1')
where g.period_id = (select pe.id from periods pe join seasons s on s.id = pe.season_id
                     where s.label = '26-27' and pe.label = 'Bowl 2')
  and (g.away_team, g.home_team) in (
        ('Miami Hurricanes', 'Utah Utes'),
        ('Iowa Hawkeyes',    'Notre Dame Fighting Irish'),
        ('BYU Cougars',      'Georgia Bulldogs'),
        ('Texas Longhorns',  'Wake Forest Demon Deacons'))
  and not exists (select 1 from picks k where k.game_id = g.id);
