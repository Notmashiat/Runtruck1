// Which drawer draws each kind of thing (anything without one is drawn from its boxes as they are).
import type { TagKind } from '../../miniature';
import { building, canopy, house, lamp, tent } from './buildings';
import type { Drawer } from './common';
import { massif, orchard, pine, tree } from './nature';
import { buoy, container, crane, duck, hut, lighthouse, liner, parasol, pier, plane, sailboat, ship, tug, turbine, wheel } from './port';
import { parkedBoxTruck, parkedCar, parkedVan, rig } from './vehicles';

export const DRAWERS: Partial<Record<TagKind, Drawer>> = {
  tree, pine, orchard, massif,
  building, house, canopy, tent, lamp,
  crane, container, sailboat, plane, turbine, ship, tug, lighthouse, pier, wheel, buoy, liner, duck, hut, parasol,
  rig, car: parkedCar, van: parkedVan, boxtruck: parkedBoxTruck,
};
