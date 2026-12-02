-- Run after db/migrate-009.sql. Safe to run twice.
--
-- Re-cuts the bowl periods (Ryan, December 2026): Bowl 1 and Bowl 2 are
-- one week each, and CFB covers everything after that through the title
-- game. Pick counts: Bowl 1: 2, Bowl 2: 2, CFB: 2 (was 1 -- it covers far
-- more games now). Windows
-- still end on Mondays, so the Sunday auto-advance flips:
--   Chmp    Dec  1 - Dec 14   flips Sun Dec 13
--   Bowl 1  Dec 15 - Dec 21   flips Sun Dec 20   (incl. CFP first round)
--   Bowl 2  Dec 22 - Dec 28   flips Sun Dec 27
--   CFB     Dec 29 - Jan 25   season over         (quarterfinals, New
--                                                  Year's bowls, semis, title)
update periods set window_start = '2026-12-15', window_end = '2026-12-21'
where label = 'Bowl 1' and season_id = (select id from seasons where label = '26-27');

update periods set window_start = '2026-12-22', window_end = '2026-12-28'
where label = 'Bowl 2' and season_id = (select id from seasons where label = '26-27');

update periods set picks_per_player = 2, window_start = '2026-12-29', window_end = '2027-01-25'
where label = 'CFB' and season_id = (select id from seasons where label = '26-27');
