import type { DesignId } from '../sim/types';

export interface Story {
  name: string;
  short: string;
  /** One line, shown under the panel title. */
  hook: string;
  how: string;
  ride: string;
  city: string;
  wrong: string;
  scene: string;
}

export const STORY: Record<DesignId, Story> = {
  subway: {
    name: 'Subway',
    short: 'Subway',
    hook: 'Stops at every station.',
    how: 'The train stops, the doors open, people push past each other, and it sets off again. Everyone aboard waits at every stop, whether or not it is theirs.',
    ride: 'Familiar: a wait on the platform, a crush at the doors, and the same small lurch at every stop. You can read a book without looking up.',
    city: 'The simplest thing to dig: two tracks and a string of stations. Every other design here is this plus something extra.',
    wrong: 'One held door delays every train behind it. But when it fails, it fails standing still, and people can walk out.',
    scene: 'Two people who used to share this ride every morning. One of them has since moved to the other side of the loop, and is now home before the doors close here.',
  },
  skip: {
    name: 'Skip-stop subway',
    short: 'Skip-stop',
    hook: 'Each train skips some stations.',
    how: 'Trains come in a few patterns, each passing a different set of stations. Any two stations share at least one pattern, so nobody changes trains, but you may have to let one or two go by.',
    ride: 'Faster once you are aboard, and maddening before that. The train that roars through your platform is always half empty.',
    city: 'Costs nothing extra to build. It is a timetable, some signs, and a great many apologies.',
    wrong: 'Someone boards the wrong pattern and watches their own station slide past the window.',
    scene: 'A stranger on the platform is always there when your train skips. You have never once been able to board the same one.',
  },
  collector: {
    name: 'Collector cars',
    short: 'Collector',
    hook: 'The train never stops. A shuttle runs alongside and people step across.',
    how: 'A collector car fills at the platform, pulls out as the train approaches, and matches its speed. Doors line up, a bridge closes the gap, and for half a minute or so people cross both ways. Then the collector brakes into the next station.',
    ride: 'Boarding is calm, because the collector has been waiting for you. Crossing is not: a chime, a seam in the floor, and a few moments to be on the correct side of it. Inside the core train there is no sense of stations at all.',
    city: 'A second track beside the first, nearly all the way round. This is the dearest of the big-train designs to dig.',
    wrong: 'You hesitate at the seam. The bridge lifts, the collector falls away with your friend on it, and the next one is a station further on.',
    scene: 'Someone has lived on the core train for months. It has never stopped, so nobody has ever had the authority to put them off it.',
  },
  slip: {
    name: 'Slip train',
    short: 'Slip train',
    hook: 'The rear car drops off to stop. The station adds a new one behind.',
    how: 'The last car lets go before each station and coasts in to the platform. As the train passes, the station’s own car launches, catches up and couples to the back. People then have under half a minute to pass through the one opening: those who just boarded go forward, and those getting off next come back. Going only one stop? Stay where you are. Britain really did drop “slip coaches” from moving trains, from 1858 to 1960.',
    ride: 'You board a parked car, feel one long push, and then a soft knock as you meet the train. A door opens at the front and everybody is suddenly in a hurry, in both directions, through the same gap. Beyond it there are seats, and no sense of stations at all.',
    city: 'Side tracks at each station but not between them, in ordinary tunnels. When it gets busy the answer is more trains, not bigger ones.',
    wrong: 'You are still in the last car when the opening shuts. Nothing dramatic happens. You are simply set down one stop later, and have to wait for the next train.',
    scene: 'Two people meet in the gap every morning, one going forward and one coming back. They have about a second and a half. It has been going on for a year.',
  },
  sleeve: {
    name: 'Sleeve train',
    short: 'Sleeve',
    hook: 'A narrow station car slides inside the last section, between two aisles.',
    how: 'The end of the train is a hollow section on wider rails. The station’s narrow car catches up and slides into it, and doors open down both sides at once. One aisle is only for people getting out into the train and the other only for people getting in, so nobody meets a crowd head-on. People can line up in the aisle before their car arrives.',
    ride: 'You stand in a car barely wider than a lift while a much larger room closes around it. Then one whole wall opens. Everyone moves the same way, left to right, and it is over in seconds.',
    city: 'A wider tunnel the whole way round and a second pair of rails inside the first. After that it can grow a long way without digging again.',
    wrong: 'A door sticks and the car can’t be let go. It stays inside, so the next station’s car has nowhere to go, and a platform full of people watches the train pass.',
    scene: 'A child asks which one is the real train, the one outside or the one inside. The guard has worked here for thirty years and has to think about it.',
  },
  pods: {
    name: 'Pods',
    short: 'Pods',
    hook: 'Moving racks that carry small private pods.',
    how: 'You get into a pod for two or four and name a station. The pod waits for a carrier with a free dock, launches, clips on, and lets go at your stop. The carriers hold no people and never stop. Empty pods ride along too, to wherever they are needed next.',
    ride: 'On a quiet day the fastest, always the most private, and the loneliest. Nobody crosses a gap or walks anywhere. You see other people only as lit windows, one dock over, for as long as your journeys agree.',
    city: 'Narrower tunnels, but large stations full of loading berths, and thousands of small vehicles to clean, charge and mend.',
    wrong: 'The stadium empties and the pods run out. Everyone can see hundreds of them going by, empty, on their way here.',
    scene: 'Two pods ride side by side for six stations each morning. They have never spoken. One day the other pod is there, lit, with nobody in it.',
  },
};

/** The slip train's original version, which can be switched back on. */
export const FRONT: Partial<Story> = {
  hook: 'Stations add a car to the front. The rear car drops off to stop.',
  how: 'Each station keeps one car waiting. It launches ahead of the train and couples to the front as the train catches up, while the rear car lets go and coasts in to the platform. Riders walk back through the train to the car that will drop at their stop, so the train is always being replaced from front to back.',
  ride: 'You board a parked car, feel one long push, and then a soft knock as the train arrives behind you. Then you walk. Some places are always left empty, so that people can get past, and everyone drifts towards the back as their stop comes near.',
  wrong: 'The car you need is full, or you fell asleep in one that has become the last. You wake up slowing down, somewhere else.',
  scene: 'No car stays on the train for more than a few stations. So what does it mean to say it is the same train? Someone has left a message in one, and has to work out which platform it is standing at now.',
};

export const BASIS =
  'All six face the same riders and comfort limits. On the small line they share one top speed; at city size each runs at about the speed that suits it best, weighing cost against riders’ time. Each starts with the cheapest trains that carry everyone with 10% to spare and keep the slowest tenth of trips within the limit at the top of the page. If a design can’t meet the limit, it gets the quickest trains it can. These charts include any extra budget you have given a design, and anything you have set by hand. Choosing by cost favours longer, less frequent trains, so a design that easily meets the limit may start with a long wait; spend a little more on it to see the difference.';
