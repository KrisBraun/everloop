# A city line the length of a real one

**Why:** at city size the subway's slowest 10% of trips took under 10 minutes, because the line was only
12 km round. Real big-city trips are much longer, and that is where never stopping should matter most.

## What changes

- City size is its own line: 40 stations 1.1 km apart (44 km), 15 m/s, 0.9 m/s², 30 s stops. A subway lap
  takes about 80 minutes at 33 km/h, the same average as Beijing's Line 10 (57 km, 45 stations, 104 min).
- Every design's core trains come about every three minutes: 27 subway trains each way, or 15 that never stop.
  The slip and sleeve trains no longer need extra frequency to carry the default riders, who stay at 40,000 an hour.
- The small line does not change. Line, speed and stop settings are no longer shared between sizes.
- The slip and sleeve comparison tries train counts that suit the length of the line.
- The capacity search needs fewer runs at city size and must agree with the full search.
- The drawings stay readable at 40 stations by naming and grouping fewer of them.

## Approaches

1. **Longer loop (picked).** Every design already assumes a loop.
2. Twenty stations: only reaches a P90 of 18 minutes.
3. A line with two ends, like Toronto's Line 1: longer trips, but all six designs would need rebuilding.

## Not included

Transfers, the walk from the street, and branches.
