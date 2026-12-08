// What every drawer of a thing has to hand: the thing's boxes as the world's model has them, and a way to draw
// a box as itself (softened edges, its top in its own material if it has one).
import type { Box, Tag } from '../../miniature';
import type { Shapes } from '../geometry';
import type { MaterialName } from '../palette';

// Draws one thing of the world: its tag says what it is and where, its boxes how the world's model made it.
// (A drawer with a great deal to do may do it in steps, a generator that yields between them: the world is built
// a little at a time, scene.ts. Whoever calls one goes through all its steps.)
export type Drawer = (tag: Tag, boxes: Box[], out: Shapes) => void | Generator<void, void, void>;

// How round a box's edges are: a little, more on bigger things, never so much that it looks soft.
export const roundFor = (b: Box, k = 0.1, most = 0.45) => Math.min(most, k * Math.min(b.w, b.d, b.h));

// A box of the world's model, as it is.
export function plain(b: Box, out: Shapes, round = roundFor(b)) {
  out.box(b.x, b.y, b.z, b.w, b.d, b.h, { top: (b.top ?? b.mat) as MaterialName, side: b.mat as MaterialName }, round);
}
export const plainAll: Drawer = (_tag, boxes, out) => boxes.forEach((b) => plain(b, out));
