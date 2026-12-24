# Everloop

Six ways to run a train in a circle, simulated person by person. Built to explore a story idea about a
train that never stops, so the numbers are meant to be **directional**: which design wins, roughly by
how much, and why. Don't budget a railway with them.

## Run it

```sh
npm install
npm run dev       # open the address it prints
npm test
npm run build     # static site in dist/, works on any web host
npm run save      # rework the saved starting points, after changing the simulation
npm run report    # the main numbers in the terminal; add "sketch" or "city" for one size
```

## The designs

| Design | How it works |
|---|---|
| Subway | Stops everywhere. |
| Skip-stop subway | Each train skips one station in three. |
| Collector cars | The train never stops. A shuttle runs alongside while people step across. |
| Slip train | The rear car drops off to stop, and the station's own car joins behind. People pass through one opening. A switch brings back the original version, where cars join at the front. |
| Sleeve train | As above, but a narrow station car slides inside the last section, between two one-way aisles. Needs a wider tunnel. |
| Pods | Moving carriers pick up and drop off 2- and 4-person pods. |

## The two lines

| | Small line | City size |
|---|---|---|
| Loop | 12 stations, 12 km | 40 stations, 44 km |
| Top speed | 20 m/s (72 km/h) | set for each design, below |
| Stops | 25 s | 30 s |
| Riders an hour | 6,000 | 40,000 |
| Subway, median and P90 | 6 and 10 min | 19 and 32 min |
| Never stopping, P90 | 7 to 8 min | 14 to 20 min |

City size is modelled on real circle lines. A subway lap takes 68 minutes;
[Beijing's Line 10](https://en.wikipedia.org/wiki/Line_10_(Beijing_Subway)) is 57 km with 45 stations and takes
[about 104 minutes](https://travelchinaguide.com/cityguides/beijing/transportation/subway-line10.htm), an average of 33 km/h.
Our subway averages 39 km/h, because it keeps no slack in its timetable. That flatters it a little.

**Speeds at city size.** Each design runs at about its best speed, counting an hour of a rider's time as $15 on top
of the yearly cost. At $30 an hour the choices barely change, except that the slip train gives up about 6% instead of 3%. Tunnels cost the same at any speed here, which favours
fast designs.

| Design | Speed | Why not faster |
|---|---|---|
| Subway, skip-stop | 25 m/s (90 km/h) | Stops are too close to gain more than about 2% |
| Collector cars | 22 m/s (79 km/h) | Would need a second side track, about $230M a year |
| Slip train | 18 m/s (65 km/h) | Its opening gets too short for a downtown crowd. With trips spread out, 22 m/s is about 3% better |
| Sleeve train | 22 m/s (79 km/h) | The car can't dock and drop off between stations |
| Pods | 26 m/s (94 km/h) | Side tracks of neighbouring stations would run into each other |

These suit the standard city line. They don't change by themselves if you move the stations.

Each size keeps its own line, speeds, P90 limit and budgets.

At city size the loop drawings are summaries: one mark per train, one bar per platform crowd, and a name for every
fourth station. The close-up still shows every person.

## How the model works

- Every rider is an individual. The same people, with the same trips, arrive in all six designs.
- **What stands out:** the never-stopping designs are much quicker, but struggle when half of all trips head to two
  downtown stations, because everyone for one stop has to fit in one car (or enough pods). At city size, 40,000
  riders an hour then need three to six times as many trains that never stop.
- Vehicles follow exact motion rules (top speed, acceleration). The animation and the charts run the same
  code, and a test checks that they agree.
- Every design runs in both directions, with a platform for each. People who miss a stop cross over and
  come back. If neighbouring stations are too close to reach directly, the page says so.
- **Trip time** runs from entering the platform to stepping out. **Waiting** ends when the vehicle moves off.
- **Capacity** is the highest demand at which the number of people in the system still levels off.
- **Energy** counts getting up to speed (less what braking recovers), rolling and air resistance, and
  lights, air conditioning and stations.

**What makes it fair:** same riders and comfort limits, and the same promise: the slowest 10% of
trips (P90) take no longer than a set limit. Each design starts with the cheapest trains that keep it, with room
for 10% more riders. That's a choice, and it matters. Designs that beat the limit easily start with few, long
trains.

## Starting points and budgets

- The page chooses trains and cars (for pods: carriers, berths and pods) again whenever the line, riders or prices
  change. Speed, car size and widths stay as you set them.
- **The limit** suits the line until you set it: 90% of the longest trip on an ordinary subway, plus two minutes.
  That is 10 minutes on the small line and 33 at city size.
- **+ and −** on a card move to the next setup that changes P90 by at least 1%. The extra is kept as a percentage
  when the scenario changes.
- Moving a train slider puts that design on manual. "Back to automatic" undoes it.
- About six frequencies are tried for each design, from one train every six minutes to one a minute, so "cheapest"
  means the cheapest of those.
- At city size extra trains buy little, because most of a long trip is riding: going from the cheapest setup to the
  quickest adds 5 to 21% to the yearly cost and saves one to three minutes of P90, or seven for skip-stop.
- A new city scenario can take half a minute to work out. Answers for the standard lines are saved in
  `src/sim/saved.json`; a test checks them.

## More trains, or a sleeve?

This section of the page runs the slip and sleeve trains at eight frequencies, from about one every five minutes
to one every 50 seconds (2 to 12 trains each way on the small line, 7 to 49 at city size), and finds the
cheapest of each that carries the current riders with 10% to spare. Trains get shorter as they get more
frequent, so total seats don't fall. The answer at city size, with trips spread evenly:

- The slip train needs 12 trains each way and the sleeve 7. The slip train costs 9% less a year all in and $2.0B less
  to build.
- The sleeve has more room to spare: 65,000 riders an hour with those 7 trains, against 45,000 for the slip train's 12.
- With half of all trips going downtown, 40,000 riders an hour need 41 slip trains each way or 33 sleeve trains, and
  the slip train costs 12% less. Neither goes much further: 55,000 and 45,000 at the most trains that fit. The sleeve
  is held back by its higher speed, which leaves it docked for only 9 seconds.

## Where the prices come from

All are round assumptions, editable on the page. City-size values were checked for order of magnitude only:

- The finished city subway comes to about $230M per km. The [Transit Costs Project](https://transitcosts.com/new-data/)
  puts the average of its database near $250M per km, with a very wide spread.
- Rail cars at $3M: recent orders work out at about $2.3M
  ([Los Angeles](https://libraryarchives.metro.net/Press/PressReleases-2017/Red_Purple%20Line%20Rail%20Car%20Signing%20Ceremony%20NTP%20Press%20Release%20Final.pdf))
  to $4M ([New York](https://www.trains.com/?p=241162)) each.
- Moving a metro car takes about 2 to 3.5 kWh per km
  ([Tianjin study](https://aminer.org/pub/654dee76939a5f4082eacb8d/characteristics-and-assessment-of-the-electricity-consumption-of-metro-systems-a-case),
  [IEA/UITP](https://www.iea.org/files/imports/events/186/3.1LaurentDauby.pdf)); the model gives 3.5 for the city subway, not counting lights and air
  conditioning.
- Nobody has built the never-stopping designs, so side track, junction, pod, dock, berth, sleeve and wider-tunnel prices are guesses.
- [Slip coaches](https://en.wikipedia.org/wiki/Slip_coach) were real, in Britain, from 1858 to 1960.

## What it leaves out

Breakdowns and evacuation, walking from street to platform, safety rules for coupling and crossing at
speed, timetables, and how crowding slows people down inside trains.

## Finding your way around

- `src/sim` the simulation; no page code. One file per design in `src/sim/designs`. `search.ts` chooses the trains.
- `src/render` canvas drawing. `src/ui` the page. `src/worker.ts` background runs for the charts.
- `src/content` story notes and station names, meant to be edited.
- `docs/superpowers` the design and the plan. Later ideas, such as a one-way loop with a moving sidewalk
  running the other way, are at the end of the design.

## License

[MIT](LICENSE)
