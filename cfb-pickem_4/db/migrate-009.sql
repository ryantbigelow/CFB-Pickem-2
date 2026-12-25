-- Run after schema.sql (and any earlier migrate-*.sql). Safe to run twice.
--
-- The 26-27 postseason schedule, set December 2026. 2026 had 13 regular-
-- season Saturdays, not 14, so "Wk 14" was skipped and Chmp took
-- championship week -- extended through Army-Navy (Sat Dec 12) at Ryan's
-- call, and changed to 2 picks each. Bowl 1 also went to 2 picks (lots of
-- games); CFB is 1 pick -- just the two semifinals and the title game, 12
-- slots in all, so 2 picks each would have forced every slot. (A later one-week Bowl 1 / Bowl 2 split was planned
-- but never applied, and the family kept Bowl 1's picks as made -- these
-- windows are what actually ran.)
--
-- Every window ends on a MONDAY: the Sunday auto-advance flips a period on
-- the Sunday before its window ends, and holds it otherwise (see
-- periodStillRunning in lib/periods.ts). So these windows ARE the flip
-- schedule:
--   Chmp    Dec  1 - Dec 14   2 picks   conference title games + Army-Navy
--                                       flips Sun Dec 13
--   Bowl 1  Dec 15 - Dec 28   2 picks   early bowls + CFP first round
--                                       flips Sun Dec 27
--   Bowl 2  Dec 29 - Jan  4   2 picks   CFP quarterfinals + New Year's bowls
--                                       flips Sun Jan 3
--   CFB     Jan  5 - Jan 25   1 pick    CFP semifinals + national title
--
-- Bowls that kick off Dec 12-14 also fall in Chmp's window and will show
-- on its Picks tab alongside Army-Navy.
update periods set picks_per_player = 2, window_start = '2026-12-01', window_end = '2026-12-14'
where label = 'Chmp' and season_id = (select id from seasons where label = '26-27');

update periods set picks_per_player = 2, window_start = '2026-12-15', window_end = '2026-12-28'
where label = 'Bowl 1' and season_id = (select id from seasons where label = '26-27');

update periods set window_start = '2026-12-29', window_end = '2027-01-04'
where label = 'Bowl 2' and season_id = (select id from seasons where label = '26-27');

update periods set picks_per_player = 1, window_start = '2027-01-05', window_end = '2027-01-25'
where label = 'CFB' and season_id = (select id from seasons where label = '26-27');
