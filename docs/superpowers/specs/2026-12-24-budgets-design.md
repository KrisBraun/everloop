# A sensible starting point and a budget for every design

**Why.** Designs are hard to compare after changing stations or riders, for two reasons Kris named: costs
aren't on the overview cards, and fixing a design's problems by hand is fiddly. Each design should start
from a good setup for the current scenario, and it should be easy to spend more on one and see what it buys.

**It fails if** a change of scenario leaves a design looking bad only because its train count is out of date,
or if pressing a button does nothing visible.

## What it does

1. **P90 limit.** One limit per line: the slowest 10% of trips should take no longer than this.
2. **Starting point.** For each design, the cheapest setup that carries the riders with 10% to spare and
   meets the limit. It is found again whenever the line, the riders or the prices change.
3. **Cost on the card.** All-in cost per year, cost to build, cost per trip.
4. **Budget buttons.** + and - move to the next setup that makes a real difference.

```
Collector cars
[loop drawing]
median trip   slowest 10%   waiting
$886M a year · $14.1B to build · $6.14 a trip
Budget [-] starting point [+]
8 trains each way, 4 cars     P90 25.6 of 38 min
```

## Approaches

1. **Budget in steps (picked).** Every press changes something.
2. Dollar slider. More literal, but trains come in whole numbers, so much of it would do nothing.
3. One fixed cost per rider. Most cost is track and stations, so any target is out of reach at low
   ridership and no limit at all at high ridership.
4. A price on riders' time. Works everywhere, but needs a judgement about what an hour is worth.

## What the simulation says

City size, 40,000 riders an hour, trips spread evenly. Cost is per year, all in.

| Design | Cheapest that copes | Fastest tried | Extra cost | P90 saved |
|---|---|---|---|---|
| Subway | $664M, 38.9 min | $745M, 36.6 min | 12% | 2.3 min |
| Skip-stop | $662M, 39.5 min | $738M, 33.7 min | 11% | 5.8 min |
| Collector | $886M, 25.6 min | $1,056M, 22.9 min | 19% | 2.6 min |
| Slip | $803M, 24.6 min | $953M, 22.9 min | 19% | 1.6 min |
| Sleeve | $855M, 25.5 min | $1,091M, 22.9 min | 28% | 2.6 min |
| Pods | $1,059M, 23.1 min | the same | | no step worth 1% |

On the long line, most of a trip is riding, so more trains save only about two minutes (six for skip-stop). The gap between
designs is far bigger than anything the budget changes. That is a real result, and the page should let
people see it. (Figures are from the finished search.)

## Later change: city speeds

Kris asked for each design's default speed to be about optimal, as 15 m/s everywhere held back the designs that
never stop. City defaults are now 25 m/s (subway, skip-stop), 22 (collector, sleeve), 18 (slip) and 26 (pods),
which makes the default city limit 33 minutes. The figures above and the 38 minutes below are from before.
The README has the reasons and the current figures. The small line stays at 20 m/s, within about 4% of best.

## Rules

**The limit** follows the line until someone sets it: 90% of the longest trip on an ordinary subway, plus
2 minutes of waiting, to the nearest minute. That gives 10 minutes on the small line and 38 at city size.
It uses the subway's speed, stop time and acceleration. A slider overrides it, separately for each size.

**What is chosen:** trains and cars per train. For pods: carriers, berths and fleet. Everything else, such
as speed, car size and widths, stays as set.

**Setups tried:** about six frequencies, from one train every 6 minutes to one a minute, skipping any that
don't fit. Skip-stop counts are multiples of its skip number. For each frequency, cars per train start from
an estimate of the busiest load and go up until the design copes. In tests the estimate was right first time
for every setup that could cope at all. For pods, berths and fleet follow the riders and the line's length.

**Real difference:** a step must cut P90 by at least 1%. Setups that cost more and don't are left out.

**Changing scenario:** each design keeps its extra as a percentage. One at +9% gets the lowest P90 within
9% above its new starting cost, and the same goes for a cut. If nothing copes that cheaply, it gets the
cheapest that does.

**When the rules can't be met**
- Copes but misses the limit: use its fastest setup, and the card says by how much it misses.
- Can't carry the riders at all: use its biggest setup, and the card says so.
- No better setup: + is disabled and says more money won't help. Likewise - at the cheapest that copes.

**Tuning by hand.** Moving a slider for something the search chooses puts that design on manual. The
starting point no longer changes it, and a button returns it to automatic. Moving any other slider for a
design, such as speed, searches again for that design.

**Links** carry the limit, each design's percentage and any manual settings. Older links that set train
counts, cars or pod numbers open with those designs on manual, so they look as they did.

## Speed

Trying every city setup took about 190 seconds of computing, so it can't all happen before the page responds.

- **Starting point first.** Try setups in order of estimated cost and stop at the first that passes. The
  other steps follow in the background; + and - wait for the step they need.
- The loops restart once, when all six starting points are ready. Until then the cards say "Choosing trains".
- The size being watched goes first, and the other size after it.
- A shared, limited pool of workers, so the animation stays smooth. Results are remembered, so going back
  to an earlier scenario is instant. Price changes reuse the simulated hours.
- Both sizes have their answers saved with the page, for trips spread out and mostly downtown. Tests check them
  against the search.

## Changes elsewhere

- The charts and table compare the setups on the cards, and state the new basis: cheapest that meets the
  limit, plus any extra budget. This replaces "about every three minutes".
- "More trains, or a sleeve?" keeps its own train counts and starts from the default number of seats, so
  budget presses don't rerun it.
- README: the fairness basis, and figures that change with it.

## Tests

- The chosen setup copes at 110% of riders, meets the limit, and no cheaper setup tried does both.
- Each step up costs more and lowers P90 by at least 1%.
- Percentages carry over to a new ridership; a manual design is left alone.
- Limits are 10 and 38 minutes on the default lines.
- Missed limits and overloads give the messages above.
- Links round-trip, and older links open on manual.
- The simulation itself is untouched: existing results stay identical.

## Not included

Choosing speed, car size or widths; giving every design the same dollar amount; the stadium crowd, which
the search ignores.
