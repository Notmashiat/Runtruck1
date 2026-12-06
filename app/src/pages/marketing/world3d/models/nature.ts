// Trees, pines and the orchard: crowns of foliage on trunks, as a model maker shapes them.
import { plainAll, type Drawer } from './common';

// A broad-leaved tree: a trunk, and a crown of two faceted lobes.
export const tree: Drawer = (tag, _boxes, out) => {
  const { x, y } = tag, s = tag.s ?? 1;
  out.cylinder(x, y, 0, 0.55 * s, 3.2 * s, 'trunk', 0.42 * s, 6);
  out.blob(x, y, 5.6 * s, 3.1 * s, 3.1 * s, 3.3 * s, 'leaf', 1);
  out.blob(x + 0.9 * s, y - 0.6 * s, 7.4 * s, 2.1 * s, 2.1 * s, 2.2 * s, 'leaf', 0);
};
// A pine: a trunk and three cones, each narrower than the one below.
export const pine: Drawer = (tag, _boxes, out) => {
  const { x, y } = tag, s = tag.s ?? 1, z = tag.z ?? 0;
  out.cylinder(x, y, z, 0.4 * s, 1.8 * s, 'trunk', 0.32 * s, 6);
  out.cylinder(x, y, z + 1.4 * s, 3 * s, 3.6 * s, 'pine', 1.2 * s, 8);
  out.cylinder(x, y, z + 3.9 * s, 2.3 * s, 3.2 * s, 'pine', 0.8 * s, 8);
  out.cylinder(x, y, z + 6.2 * s, 1.5 * s, 3.4 * s, 'pine', 0.05 * s, 8);
};
// An orchard tree: low, round, in rows.
export const orchard: Drawer = (tag, _boxes, out) => {
  const { x, y } = tag;
  out.cylinder(x, y, 0, 0.45, 1.8, 'trunk', 0.35, 6);
  out.blob(x, y, 3.3, 2.5, 2.5, 2.0, 'leaf2', 1);
};

// A mountain: tiers of rock and snow (its tag is the lowest tier's corner; its boxes are the tiers).
export const massif: Drawer = plainAll;
