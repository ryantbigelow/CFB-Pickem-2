-- Run after schema.sql (and any earlier migrate-*.sql). Safe to run twice.
--
-- The 26-27 postseason schedule, set December 2026. 2026 had 13 regular-
-- season Saturdays, not 14, so "Wk 14" was skipped and Chmp took
-- championship week -- extended through Army-Navy (Sat Dec 12) at Ryan's
-- call, and changed to 2 picks each. Bowl 1 also went to 2 picks (lots of
-- games); CFB is 1 pick -- just the two semifinals and the title game, 12
-- slots in all, so 2 picks each would have forced every slot. (A later one-week Bowl 1 / Bowl 2 split was planned
-- but never applied, and the family kept Bowl 1's picks as made.)
--
-- Then, on Fri Dec 25, Bowl 1's picks were all in with seven bowls still
-- unplayed, so Ryan opened Bowl 2 early and stretched it back over them:
-- Bowl 1 was cut to end Dec 24 (its last picked game), Bowl 2 runs Dec 25
-- - Sat Jan 2, and CFB starts Jan 3 so the Jan 3-4 bowls land somewhere.
-- The seven unpicked Bowl 1 games (Dec 26 and Dec 28) were moved to Bowl
-- 2 in the live database by hand -- that's data, not schedule, so it isn't
-- repeated here. These windows are what actually ran.
--
-- The Sunday auto-advance flips a period on the Sunday its window ends by
-- tomorrow, and holds it otherwise (see periodStillRunning in
-- lib/periods.ts). So these windows ARE the flip schedule:
--   Chmp    Dec  1 - Dec 14   2 picks   conference title games + Army-Navy
--                                       flips Sun Dec 13
--   Bowl 1  Dec 15 - Dec 24   2 picks   early bowls + CFP first round
--                                       flipped by hand Dec 24-25
--   Bowl 2  Dec 25 - Jan  2   2 picks   late-December bowls + New Year's
--                                       holds Sun Dec 27, flips Sun Jan 3
--   CFB     Jan  3 - Jan 25   1 pick    Jan 3-4 bowls, CFP semis + title
--
-- Bowls that kick off Dec 12-14 also fall in Chmp's window and will show
-- on its Picks tab alongside Army-Navy.
update periods set picks_per_player = 2, window_start = '2026-12-01', window_end = '2026-12-14'
where label = 'Chmp' and season_id = (select id from seasons where label = '26-27');

update periods set picks_per_player = 2, window_start = '2026-12-15', window_end = '2026-12-24'
where label = 'Bowl 1' and season_id = (select id from seasons where label = '26-27');

update periods set window_start = '2026-12-25', window_end = '2027-01-02'
where label = 'Bowl 2' and season_id = (select id from seasons where label = '26-27');

update periods set picks_per_player = 1, window_start = '2027-01-03', window_end = '2027-01-25'
where label = 'CFB' and season_id = (select id from seasons where label = '26-27');
