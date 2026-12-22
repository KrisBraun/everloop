/** Adds up energy and distance. All energy in joules. */
export class Meter {
  starting = 0; // getting up to speed, less what braking gives back
  rolling = 0; // rolling and air resistance
  hotel = 0; // lights, air conditioning, stations
  carKm = 0;
  podKm = 0;
  dockKm = 0;

  private static drive = 0.85;
  private static recovered = 0.5;

  /** One start and the matching stop. */
  private start(kg: number, v: number) {
    const kinetic = 0.5 * kg * 1.08 * v * v;
    this.starting += kinetic * (1 / Meter.drive - Meter.recovered);
  }
  /** One trip from standstill to standstill. Air resistance on the ramps averages half the full amount. */
  hop(kg: number, drag: number, v: number, a: number, metres: number) {
    const peak = Math.min(v, Math.sqrt(metres * a));
    const ramp = (peak * peak) / (2 * a);
    this.start(kg, peak);
    this.rolling += (0.0025 * 9.81 * kg * metres + 0.6 * drag * peak * peak * (metres - ramp)) / Meter.drive;
  }
  /** Steady running. `drag` is effective frontal area in m²; tunnels make it larger than in open air. */
  run(kg: number, drag: number, v: number, metres: number) {
    this.rolling += ((0.0025 * 9.81 * kg + 0.6 * drag * v * v) * metres) / Meter.drive;
  }
  power(kW: number, seconds: number) {
    this.hotel += kW * 1000 * seconds;
  }
  get kWh() {
    return (this.starting + this.rolling + this.hotel) / 3.6e6;
  }
}

/** Effective drag area of a train of `cars` cars: a nose and tail, plus skin friction. */
export const trainDrag = (cars: number, carLen: number) => 12 + 0.12 * cars * carLen;
