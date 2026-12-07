// Which drawer draws each kind of thing (anything without one is drawn from its boxes as they are).
import type { TagKind } from '../../miniature';
import { building, canopy, tent } from './buildings';
import { house } from './houses';
import type { Drawer } from './common';
import { massif, orchard, pine, tree } from './nature';
import { buoy, container, crane, duck, hut, lighthouse, liner, parasol, pier, plane, sailboat, ship, tug, turbine, wheel } from './port';
import {
  balloon, barn, bench, bigtop, cabin, campfire, carousel, cow, crusher, dock, elevator, floodlight, islet, jetty, kiosk, marquee, quarry,
  rowboat, screen, pump, shed, silo, solar, stall, stand, swan, watertower,
} from './landmarks';
import { crates, hangar, mast, observatory, plant, porch, roofsign, tower } from './extras';
import { railway } from './rail';
import { parkedBoxTruck, parkedCar, parkedVan, rig } from './vehicles';
import { bin, bollard, delineator, guardrail, pavement, roadsign, seat, shelter, signal, streetLamp } from './street';

export const DRAWERS: Partial<Record<TagKind, Drawer>> = {
  tree, pine, orchard, massif,
  building, house, canopy, tent,
  crane, container, sailboat, plane, turbine, ship, tug, lighthouse, pier, wheel, buoy, liner, duck, hut, parasol,
  rig, car: parkedCar, van: parkedVan, boxtruck: parkedBoxTruck,
  solar, railway, dock, barn, silo, elevator, watertower, cow, quarry, crusher, bigtop, carousel, marquee, stall, balloon, stand,
  screen, floodlight, kiosk, swan, rowboat, campfire, shed, pump, bench, jetty, cabin, islet,
  roofsign, porch, crates, plant, observatory, tower, hangar, mast,
  // (What stands along the roads: street.ts. Its street lamp is the one drawn.)
  lamp: streetLamp, signal, guardrail, delineator, roadsign, bollard, shelter, bin, seat, pavement,
};
