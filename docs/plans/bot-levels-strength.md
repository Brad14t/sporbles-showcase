# Bot levels: strength (`bots:arena`, spec §6.2)

Blake runs the arena (it plays full games); Claude never runs it.

## Run 1 (Blake, before 2026-12-11)

`npm run bots:arena`, 200 seeded games per pairing, FFA at 5 seats (1 v 4, R-3.1 allows no 4-seat FFA), 15.9 min.
Bars then: FFA ≥ 40%, 2v2 ≥ 65%, 95% interval above the fair share.

| Pairing | Win % | 95% interval | Fair | Bar | Unfinished | Result |
|---|---|---|---|---|---|---|
| Medium v Easy FFA-5 | 97% | 94–99% | 20% | 40% | 0 | PASS |
| Hard v Medium FFA-5 | 30% | 24–36% | 20% | 40% | 0 | FAIL |
| Impossible v Hard FFA-5 | 16% | 12–22% | 20% | 40% | 0 | FAIL |
| Medium v Easy 2v2 | 100% | 98–100% | 50% | 65% | 0 | PASS |
| Hard v Medium 2v2 | 63% | 56–69% | 50% | 65% | 0 | FAIL |
| Impossible v Hard 2v2 | 93% | 89–96% | 50% | 65% | 0 | PASS |

## Changes approved 2026-12-11 (spec §2.2, §2.3, §6.2, Q11)

- **FFA bar:** 1.6 × fair share for the seat count (32% at 5 seats). Under it, Hard v Medium FFA-5 (30%) still fails, narrowly. 2v2 bar stays 65%.
- **Hard:** counted its own danger twice (shared score's 0.4 × worth plus the threat model's expected loss). Now the threat model alone prices its own marbles. Targets Hard v Medium in both modes. Stored-position check (one move, judged by the real hands of the seats before Hard's next turn): 21 picks change, 9 better, 9 worse, 3 equal. That check ignores follow-ups, so the arena decides.
- **Impossible FFA:** opponents play only their single best reply, so the search reaches Impossible's own next turn; at leaves an exact kill check with the real hands of unsearched opponents replaces its own danger term; Hard's top pick is always among the searched moves. Targets Impossible v Hard FFA.

## Run 2

Blake, 2026-12-11: `npm run bots:arena -- --only hard,impossible`, 200 seeded games per pairing, FFA at 5 seats, 16.0 min.
Bars: FFA ≥ 1.6 × fair share (32% at 5 seats), 2v2 ≥ 65%, 95% interval above the fair share.

| Pairing | Win % | 95% interval | Fair | Bar | Unfinished | Result |
|---|---|---|---|---|---|---|
| Hard v Medium FFA-5 | 33% | 26–39% | 20% | 32% | 0 | PASS |
| Impossible v Hard FFA-5 | 32% | 26–39% | 20% | 32% | 0 | PASS |
| Hard v Medium 2v2 | 68% | 61–74% | 50% | 65% | 0 | PASS |
| Impossible v Hard 2v2 | 95% | 90–97% | 50% | 65% | 0 | PASS |

Every level now meets its bar (Medium v Easy passed in run 1 and didn't change). **⛔ C6 passed.** The Impossible cap of 2,000 is confirmed (spec §2.3, §4). Impossible v Hard FFA clears the bar only just (32%, 1.6 × fair share): a strength upgrade candidate after launch (`later.md`).

## Run 3

Blake, 2026-12-11: `npm run bots:arena -- --only impossible`, 200 seeded games per pairing, FFA at 5 seats, 13.3 min. Same bars as run 2.

| Pairing | Win % | 95% interval | Fair | Bar | Result |
|---|---|---|---|---|---|
| Impossible v Hard FFA-5 | 37% | 30–43% | 20% | 32% | PASS |
| Impossible v Hard 2v2 | 95% | 90–97% | 50% | 65% | PASS |

Impossible v Hard FFA is now 1.85 × fair share, clear of the bar (run 2: 32%, only just).

