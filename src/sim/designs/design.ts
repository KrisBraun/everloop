import type { Siding } from '../siding';
import type { Link, Notice, VehicleView } from '../types';

export interface Fleet { cars: number; pods: number; docks: number; berths: number; coreTrains: number; sleeves?: number }
/** Kilometres and counts for the whole system, both directions. `wider`: metres beyond an ordinary tunnel. */
export interface Tracks { main: number; side: number; junctions: number; wider?: number; innerRails?: boolean }

export interface Design {
  /** Seconds to run before anyone arrives, so vehicles are spread out normally at t = 0. */
  warmup: number;
  /** Lights and air conditioning for the whole fleet, kW. */
  power: number;
  notices: Notice[];
  fleet: Fleet;
  tracks: Tracks;
  /** The side track at each station, for designs whose vehicles switch between it and the main track. */
  siding?: Siding;
  frequency: number;
  links(): Link[];
  step(t: number): void;
  vehicles(t: number): VehicleView[];
}
