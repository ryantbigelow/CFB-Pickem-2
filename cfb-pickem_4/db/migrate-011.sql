-- Run after schema.sql (and any earlier migrate-*.sql). Safe to run twice.
-- (There is no migrate-010.sql: it was written once and never run -- see
-- migrate-009.sql's header.)
--
-- One side per bet (Ryan, Dec 2026). If someone has the under, nobody can
-- take the over; if someone has one team against the spread, nobody can
-- take the other team. Each game becomes two claimable bets (spread,
-- total) instead of four slots.
--
-- Enforced by the database like every other slot rule, so the app can't
-- get it wrong: a second pick on the same game + bet type in the same
-- period fails with one_side_per_market, and the Picks page greys out the
-- opposite slot, naming who holds the other side (slot_board.blocked_by).
-- Checked before adding: no pick in the database had ever taken both
-- sides of one bet, so nothing existing conflicts.

alter table picks drop constraint if exists one_side_per_market;
alter table picks add constraint one_side_per_market unique (period_id, game_id, market);

create or replace view slot_board as
select g.period_id, g.id as game_id, g.external_id,
       g.away_team, g.home_team, g.kickoff, g.status,
       s.market, s.side,
       case when s.market = 'spread' and s.side = 'home' then g.current_spread
            when s.market = 'spread' and s.side = 'away' then -g.current_spread
            else g.current_total end as current_line,
       pk.id as pick_id, pl.name as owner, pk.line as locked_line, pk.result,
       (pk.id is null and op.id is null
        and g.kickoff > now() and g.status = 'scheduled') as available,
       g.espn_id,
       opl.name as blocked_by   -- who holds the OTHER side of this bet, so
                                -- this slot can't be taken (one_side_per_market)
from games g
cross join (values ('spread','home'),('spread','away'),
                   ('total','over'),('total','under')) as s(market,side)
left join picks pk on pk.game_id = g.id
                  and pk.market = s.market and pk.side = s.side
left join players pl on pl.id = pk.player_id
left join picks op on op.game_id = g.id
                  and op.market = s.market and op.side <> s.side
left join players opl on opl.id = op.player_id;
