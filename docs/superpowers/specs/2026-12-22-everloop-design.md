# Everloop: design

An interactive comparison of five ways to run a loop line: the ordinary subway and four
alternatives, built to support a story.

## Why

The author has a story idea about a train that never stops. They want to understand whether
it could plausibly work, what it would be better at, and how it would physically operate, and
to have a live visualization to show other people. Numbers must be **directional, not
rigorous**: right about which design wins, roughly by how much, and why.

## Goals

1. Show, at a glance, individual people getting somewhere faster or slower in each design,
   and crowds building up when a design is overloaded.
2. Compare capital cost, operating cost (especially energy), capacity and, most importantly,
   trip time (average, median, P10, P90).
3. Let people tune each design and see the effect at once.
4. Explain each design's mechanics well enough to write scenes about it.

**Non-goals:** engineering-grade costs, real cities or maps, branching networks, timetables,
breakdown simulation (covered in story notes only), accounts, a server, phone-first layout
(it should still be readable on a phone).

**Anti-goals:** an animation that disagrees with the numbers beside it; a dashboard so dense
that a newcomer can't tell what they are looking at; rigging the result for the
exotic designs. If the plain subway wins on something, the page says so.

Items marked **(my call)** were settled by Claude, not the author.

## Decided by the author

- Designs 1 to 3 below, plus the slip train and skip-stop subway.
- Real crowd simulation, using deliberately small numbers for vehicles and crowds so that
  individuals can be drawn. Some individuals carry a unique shape so they can be followed.
- A new repo in a subfolder, with code, a web frontend and tunable parameters per design.

## Approaches considered

1. **Shared motion rules with timed random trips.** Instant, but crowds are only estimated.
2. **Full crowd simulation at real city scale.** Rich, but slow and too dense to draw.
3. **Formulas plus an illustrative animation.** Quick, but picture and numbers can disagree.

**Picked:** the author wanted visible crowds, so a blend of 1 and 2. Vehicles follow
predictable motion rules; every rider is simulated individually at small scale. The same
engine, settings and random seed drive both the animation and the statistics.

## The world

One closed loop, evenly spaced stations with invented names, and in **every design two tracks
running in opposite directions with a platform for each** (the author's decision). Both directions
are simulated and drawn. Riders take whichever way is quicker, and someone who misses a stop can
cross over and come back. A one-way option removes the second track to show what it saves in cost
and loses in trip time; total ridership stays the same, so the default subway is overloaded.

| Shared setting | Default |
|---|---|
| Stations / spacing | 12 / 1,000 m |
| Cruise speed (all designs, individually adjustable) | 20 m/s (72 km/h) |
| Comfortable acceleration and braking | 1.1 m/s² |
| Total demand | 6,000 riders/hour across both directions |
| Demand shape | even, or rush hour: a chosen share of trips head to chosen downtown stations |
| Group sizes | 1: 70%, 2: 20%, 3: 6%, 4: 4% |

**Same crowd everywhere.** One seeded stream of riders (time, origin, destination, group) is
fed to every design, so each person has a twin in every panel. Volume, shape and group sizes are all
adjustable. Trips are drawn from an origin-to-destination table, so directional commutes can be
added later without changing the simulation.

**Things you trigger.** Each has its own button and fires in all designs at once:
- **Stadium lets out:** pick a station and a number of people (default 300).
- **Named travellers:** each has a name, shape, start and destination, and their own Send button. A
  "Send all" button is there for races.

**What makes the comparison fair (my call).** Same riders, cruise speed and comfort limits,
and about the same wait between trains: one every ~3 minutes. That takes 6 subway trains but
only 3 never-stopping ones, because their laps are shorter. Pods have no equivalent wait, so
they get enough docks to move about as many people per hour past a point as the subway. The page
states this basis next to the comparison. Fleet sizes stay adjustable, so anyone can test
another basis, such as equal cost.

**Scale presets.** *Sketch* (default) uses small vehicles and one dot per person. *City* has
40,000 riders/hour across both directions. Big trains get cheaper per person with scale and pods
don't, so Sketch costs alone would mislead. Cost and energy charts therefore always show
**both scales, City first**, whichever one is being animated **(my call)**.

| Starting settings, each direction | Sketch | City |
|---|---|---|
| Subway, skip-stop | 6 trains of 2 cars x 40 people | 6 trains of 4 cars x 150 |
| Collector | 3 trains of 2 x 40; collectors hold 40 | 3 trains of 4 x 150; collectors hold 150 |
| Slip train | 3 trains of 4 x 40 | 3 trains of 3 x 150 |
| Pods | 12 carriers of 16 docks | 34 carriers of 40 docks, filling over half the loop |

The slip train can't simply get longer, because neighbouring-stop riders would run out of time to
walk through it. It grows by running more often. The builder may adjust these numbers if testing
shows a design overloaded at default demand, keeping the fairness basis.

## The five designs

Speeds below are defaults. Acceleration from rest to 20 m/s takes 18 s and 182 m.

**1. Subway.** Trains stop everywhere. 2 cars of 40, 25 s stops, 6 trains, so one every
~186 s and a lap takes ~18.6 min. Tunables: trains, cars, car capacity, stop length, speed.

**2. Skip-stop subway.** Each train skips one station in three, by a fixed pattern, and
signs tell riders which train serves their stop. Any pair of stations is always served directly
by at least one of the three train types, so there are no transfers. Train count is rounded to
a multiple of three. Tunables: as above, plus skip one in N (3 or more).

**3. Collector cars.** Core trains never stop. At each station a collector car fills up,
accelerates alongside the train, docks while people cross both ways, then brakes into the next
station. Riders going one stop simply stay in the collector.
- Docked time is `spacing / speed - speed / acceleration`: about 32 s by default.
- If that is below the minimum docking time (default 25 s), the collector runs to a
  later station instead. Running K stations ahead needs K side tracks and gives each collector
  only 1/K of the train's length to dock along.
- Side track runs essentially the whole loop. This is the main cost.
- Tunables: core trains, cars, collector capacity, doorway flow, minimum docking time, speed.

**4. Slip train.** At every station a waiting car launches ahead of the train and couples to
its front, while the rear car uncouples and brakes into the station. The train stays C cars
long and each car rides exactly C stations. Riders walk through the train to the car that
will drop at their stop.
- Side track is needed only near stations: about 364 m of each 1,000 m by default.
- Neighbouring-station trips require walking C-1 cars in the coupled time (about 32 s). Four
  12 m cars at 1.3 m/s needs about 28 s, so it just works. At 25 m/s it doesn't.
- Everyone for a stop must fit in one car.
- Cars board to 90% by default. Added after testing: with completely full cars nobody can get past, and an
  overloaded train seizes up. The share is adjustable.
- Tunables: core trains, cars per train, car capacity, room kept free, walking speed, speed.

**5. Pods.** Carriers with docks circulate without stopping and hold no people. Parties
board 2- or 4-person pods at station berths and choose a destination. The pod accelerates, takes a free
dock, and detaches at the right station. Spare pods ride empty to stations that are short.
- Bottlenecks to show: berths, free docks, and pods in the wrong place.
- Strangers don't share by default; an option lets people with the same destination share.
- Tunables: carriers, docks per carrier, berths per station, fleet size, share of 4-person
  pods, loading time, sharing, speed.

**One rule for missed stops.** If a doorway is too crowded, the next car is full, or there isn't time
to walk there, the rider gets off at the next station they can, joins the front of the right queue
(usually the opposite platform) and continues by the quickest route. In the one-way option that means
another lap. Their trip clock keeps running.

**Too little time for neighbouring stations.** When settings leave too little time to get off at the
next station, the page highlights it clearly on the design's panel and beside the setting that caused it,
saying how many seconds are needed and available. Riders making those trips take the quickest workable
route. The first version only highlights this; dedicated fixes come later.

## What gets measured

**Trip time** runs from entering the platform to stepping out at the destination: average,
median, P10 and P90, split into waiting, riding and missed-stop detours. Ride time between
neighbouring stations is shown separately. After a warm-up, the simulation tracks an hour of arrivals and
lets them finish. Anyone still stuck counts at their time so far and is reported.

**Live numbers and the standard hour (my call).** Numbers inside each loop panel come from the
animation itself: waiting now, and trip times so far. The Compare charts describe a standard hour
run in the background, and are labelled that way. Pressing the stadium button also reruns that
hour with the same burst in it, and the charts are labelled "with stadium crowd". Race travellers take up
real space in the animation but never enter the statistics.

**Capacity** is the highest demand a design carries before platform crowds keep growing,
found by running the simulation at several demand levels. This also gives a "trip time as
it gets busier" chart, with each design's breaking point visible.

**Energy** per vehicle movement: energy to get up to speed minus what braking recovers,
rolling and air resistance, and lights and air conditioning. Shown per passenger-km and per year.

**Capital cost:** main track, side track, stations, junctions and vehicles.
**Operating cost:** energy, vehicle upkeep, track upkeep and staff. Also cost per trip with
capital spread over 40 years. All unit prices are round, visible, editable assumptions, checked
against public sources for order of magnitude only.

## The page

```
+--------------------------------------------------------------------------+
| EVERLOOP   [Play] 1x 10x 30x   Crowd ---o---                      [Share] |
+--------------------------------------------------------------------------+
|  Subway     Skip-stop    Collector    Slip train    Pods                 |
|  (loop)     (loop)       (loop)       (loop)        (loop)               |
|  median, P90, waiting now                         <- click to enlarge    |
+--------------------------------------------------------------------------+
| CLOSE-UP: track unrolled at true scale, people visible inside vehicles   |
|  station ▪▪▪   →[::*:]→   [::::][::::][:◆::][::::] →→→   ▪▪ station      |
+--------------------------------------------------------------------------+
| STADIUM: at [Harbour] number [300]  [Let out]                             |
| ★ Mara [Harbour]>[Museum] [Send]   ◆ Ives [..]>[..] [Send]   [Send all]   |
|  1st Pods 6:10   2nd Slip train 7:02   ...                               |
+--------------------------------------------------------------------------+
| COMPARE: trip-time ranges | crowding curve | capital | running | energy    |
+-------------------------------------+------------------------------------+
| TUNE selected design (sliders)      | STORY NOTES for selected design    |
+-------------------------------------+------------------------------------+
```

- **Loops:** platform crowds pile up as dots outside each station and vehicles visibly fill.
  Vehicles are drawn larger than life on the loop; the close-up is at true scale.
- **Travellers:** each named person has a unique shape and is sent separately, leaving at the same
  moment in all five designs. Finishing order is shown per person. The close-up can follow one.
  They're excluded from the statistics.
- **Compare:** updates within about a second of a slider change; the capacity sweep may
  take a few seconds and shows that it is working.
- **Story notes:** for each design, what riding it feels like, what the city must build, what goes
  wrong, and a scene seed. Written text, editable in one file.
- **Share:** all settings live in the page address, so a link reproduces a scenario,
  including the stadium burst and the race line-up, though not the exact moments they were pressed.

## Later ideas, not in the first version

- **One-way fast loop with a moving sidewalk running the other way.** Cheaper than a second track.
  Rough check: walking on a normal moving sidewalk is about 2 m/s, so one stop back takes ~8 min against
  ~11 min riding 11 stops round. For two or more stops back, the train already wins. A faster
  sidewalk or faster loop shifts this.
- Directional commutes by time of day.
- Design fixes for neighbouring-station trips at high speed.

Rider routing should treat ways of getting between stations as a general list of links, so a
sidewalk can be added as one more link.

## Constraints and builder's calls

- TypeScript, Vite, React for controls, canvas for animation, all in the browser; output is a
  static site. My call, for easy sharing.
- The simulation is plain TypeScript with no page dependencies, runs in a background worker for
  statistics, and is tested on its own.
- Tests must cover: vehicles obey speed and acceleration limits; nobody is lost or duplicated;
  capacities are never exceeded; the same seed gives the same result; lap and docking times match
  the hand calculations above; the display and statistics runs agree when no race
  or burst has been added by hand.
- Left to the builder: file layout, time step, exact visual style, unit prices,
  pod fleet and berth counts, and chart form.
- Publishing online is not part of this work; it's a separate decision.
