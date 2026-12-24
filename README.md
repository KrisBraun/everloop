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
| Top speed, stops | 20 m/s, 25 s | 15 m/s, 30 s |
| Riders an hour | 6,000 | 40,000 |
| Subway, median and P90 | 6 and 10 min | 22 and 37 min |
| Never stopping, P90 | 6 to 7 min | 23 to 24 min |

City size is modelled on real circle lines. A subway lap takes 80 minutes at 33 km/h;
[Beijing's Line 10](https://en.wikipedia.org/wiki/Line_10_(Beijing_Subway)) is 57 km with 45 stations and takes
[about 104 minutes](https://travelchinaguide.com/cityguides/beijing/transportation/subway-line10.htm), the same average speed.
Each size keeps its own line, speeds and train counts.

At city size the loop drawings are summaries: one mark per train, one bar per platform crowd, and a name for every
fourth station. The close-up still shows every person.

## How the model works

- Every rider is an individual. The same people, with the same trips, arrive in all six designs.
- **What stands out:** the never-stopping designs win when trips are spread out, and lose when half of them head to two
  downtown stations, because everyone for one stop has to fit in one car (or enough pods). At city size, only the two
  subways can then carry 40,000 riders an hour without adding trains.
- Vehicles follow exact motion rules (top speed, acceleration). The animation and the charts run the same
  code, and a test checks that they agree.
- Every design runs in both directions, with a platform for each. People who miss a stop cross over and
  come back. If neighbouring stations are too close to reach directly, the page says so.
- **Trip time** runs from entering the platform to stepping out. **Waiting** ends when the vehicle moves off.
- **Capacity** is the highest demand at which the number of people in the system still levels off.
- **Energy** counts getting up to speed (less what braking recovers), rolling and air resistance, and
  lights, air conditioning and stations.

**What makes it fair:** same riders, top speed and comfort limits, and core trains about every three
minutes. That's a choice, and it matters. Change train counts to test another basis.

## More trains, or a sleeve?

This section of the page runs the slip and sleeve trains at eight frequencies, from about one every five minutes
to one every 50 seconds (2 to 12 trains each way on the small line, 10 to 59 at city size), and finds the
cheapest of each that carries the current riders with 10% to spare. Trains get shorter as they get more
frequent, so total seats don't fall. The answer at city size, with trips spread evenly:

- Ten trains each way are enough for both. The slip train costs 8% less a year all in and $1.5B less to build.
- The sleeve has far more room to spare: 105,000 riders an hour with ten trains, against 45,000.
- With half of all trips going downtown, both need more trains: about 29 each way carry 35,000 to 40,000,
  and 59 carry 70,000.

## Where the prices come from

All are round assumptions, editable on the page. City-size values were checked for order of magnitude only:

- The finished city subway comes to about $230M per km. The [Transit Costs Project](https://transitcosts.com/new-data/)
  puts the average of its database near $250M per km, with a very wide spread.
- Rail cars at $3M: recent orders work out at about $2.3M
  ([Los Angeles](https://libraryarchives.metro.net/Press/PressReleases-2017/Red_Purple%20Line%20Rail%20Car%20Signing%20Ceremony%20NTP%20Press%20Release%20Final.pdf))
  to $4M ([New York](https://www.trains.com/?p=241162)) each.
- Moving a metro car takes about 2 to 3.5 kWh per km
  ([Tianjin study](https://aminer.org/pub/654dee76939a5f4082eacb8d/characteristics-and-assessment-of-the-electricity-consumption-of-metro-systems-a-case),
  [IEA/UITP](https://www.iea.org/files/imports/events/186/3.1LaurentDauby.pdf)); the model gives 1.4 at city size, not counting lights and air
  conditioning, as its trains reach only 54 km/h.
- Nobody has built the never-stopping designs, so side track, junction, pod, dock, berth, sleeve and wider-tunnel prices are guesses.
- [Slip coaches](https://en.wikipedia.org/wiki/Slip_coach) were real, in Britain, from 1858 to 1960.

## What it leaves out

Breakdowns and evacuation, walking from street to platform, safety rules for coupling and crossing at
speed, timetables, and how crowding slows people down inside trains.

## Finding your way around

- `src/sim` the simulation; no page code. One file per design in `src/sim/designs`.
- `src/render` canvas drawing. `src/ui` the page. `src/worker.ts` background runs for the charts.
- `src/content` story notes and station names, meant to be edited.
- `docs/superpowers` the design and the plan. Later ideas, such as a one-way loop with a moving sidewalk
  running the other way, are at the end of the design.

## License

[MIT](LICENSE)
