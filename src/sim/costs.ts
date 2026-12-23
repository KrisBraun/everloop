import type { Params } from './params';
import type { HourResult } from './standardHour';
import type { DesignId } from './types';

/** Capital in $M; yearly costs in $M; energy per person per km in kWh. */
export interface CostResult {
  capital: { mainTrack: number; sideTrack: number; stations: number; junctions: number; vehicles: number; total: number };
  yearly: { energy: number; vehicles: number; track: number; staff: number; total: number };
  perKm: number;
  /** Running costs plus building costs spread over the years, $M. */
  allIn: number;
  perTrip: number;
  kWhPerPersonKm: number;
  gwhPerYear: number;
  sideTrackShare: number;
}

/** A single platform is cheaper than two, but not half the price. */
const ONE_WAY_STATION = 0.75;

export function costs(id: DesignId, p: Params, h: HourResult): CostResult {
  const { fleet, tracks } = h;
  const $ = p.prices;
  const bore = id === 'pods' ? $.podTrack : 1;
  const capital = {
    mainTrack: tracks.main * ($.mainTrack * bore * (1 + ((tracks.wider ?? 0) * $.wider) / 100) + (tracks.innerRails ? $.innerRails : 0)),
    sideTrack: tracks.side * $.sideTrack * bore,
    stations: p.world.stations * $.station * (p.world.twoWay ? 1 : ONE_WAY_STATION) + fleet.berths * $.berth,
    junctions: tracks.junctions * $.junction * bore,
    vehicles: fleet.cars * $.car + (fleet.sleeves ?? 0) * $.sleeve + fleet.pods * $.pod + fleet.docks * $.dock,
    total: 0,
  };
  capital.total = capital.mainTrack + capital.sideTrack + capital.stations + capital.junctions + capital.vehicles;
  const yearly = {
    energy: (h.kWh * $.busyHours * $.energy) / 1e6,
    vehicles: ((h.carKm * $.carKm + h.podKm * $.podKm + h.dockKm * $.dockKm) * $.busyHours) / 1e6,
    track: (tracks.main + tracks.side) * $.trackKm,
    staff: p.world.stations * $.stationYear + fleet.coreTrains * $.trainYear,
    total: 0,
  };
  yearly.total = yearly.energy + yearly.vehicles + yearly.track + yearly.staff;
  const i = $.interest / 100;
  const payback = i > 0 ? i / (1 - (1 + i) ** -$.years) : 1 / $.years;
  const trips = h.tripsPerHour * $.busyHours;
  return {
    capital, yearly,
    perKm: capital.total / ((p.world.stations * p.world.spacing) / 1000),
    allIn: capital.total * payback + yearly.total,
    // With no riders these are NaN, which the page shows as a dash.
    perTrip: trips === 0 ? NaN : ((capital.total * payback + yearly.total) * 1e6) / trips,
    kWhPerPersonKm: h.passengerKm === 0 ? NaN : h.kWh / h.passengerKm,
    gwhPerYear: (h.kWh * $.busyHours) / 1e6,
    sideTrackShare: tracks.main ? tracks.side / tracks.main : 0,
  };
}
