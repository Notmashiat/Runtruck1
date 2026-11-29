// The geometry of the landing page's 3D flythrough (Flythrough.tsx).
//
// The page is laid out as one long sheet on the ground in front of the
// camera. Near the camera it lies flat. Further ahead it bends up, like the
// far side of a valley, until it stands facing the camera, so the next
// sections can already be seen in the distance. Scrolling moves the camera
// forward along the sheet.
//
// Everything is measured along the sheet, in CSS pixels:
// - `d` is a distance along the sheet from its start.
// - `r` is a distance ahead of the camera (`d` minus how far the camera has
//   travelled). It is negative for what is already behind.
//
// The sheet is cut into rows (one block of the page each). A row is drawn as
// a flat panel from the point on the bend where it starts to the point where
// it ends. Neighbouring rows share those points, so the sheet has no gaps.

export interface Bend {
  // How far ahead the sheet stays flat.
  flat: number;
  // The radius of the bend.
  radius: number;
  // How far it bends up, in radians. Bending up by the camera's tilt leaves
  // the far part of the sheet facing the camera.
  angle: number;
}

// A point on the sheet: how far it is ahead of the camera along the ground,
// and how high it is above the ground.
export interface SheetPoint {
  ahead: number;
  up: number;
}

// The point on the sheet `r` pixels ahead of the camera.
export function pointAt(r: number, bend: Bend): SheetPoint {
  const { flat, radius, angle } = bend;
  if (r <= flat) return { ahead: r, up: 0 };
  const arc = radius * angle;
  if (r <= flat + arc) {
    const t = (r - flat) / radius;
    return { ahead: flat + radius * Math.sin(t), up: radius * (1 - Math.cos(t)) };
  }
  // Past the bend the sheet carries on straight, at the bend's last angle.
  const s = r - flat - arc;
  return {
    ahead: flat + radius * Math.sin(angle) + s * Math.cos(angle),
    up: radius * (1 - Math.cos(angle)) + s * Math.sin(angle),
  };
}

// Where a row is drawn: its near edge, how steeply it rises from the ground
// (radians, 0 = lying flat) and its length as drawn. The length is a little
// shorter than the row where it crosses the bend, because it is drawn as a
// straight chord of the curve.
export interface RowPlacement {
  near: SheetPoint;
  tilt: number;
  length: number;
}

export function placeRow(start: number, end: number, travelled: number, bend: Bend): RowPlacement {
  const near = pointAt(start - travelled, bend);
  const far = pointAt(end - travelled, bend);
  const dx = far.ahead - near.ahead;
  const dy = far.up - near.up;
  return { near, tilt: Math.atan2(dy, dx), length: Math.hypot(dx, dy) };
}

// Where each row starts along the sheet: the rows follow one another with no
// gaps. Returns one more entry than there are rows: the last is where the
// sheet ends.
export function rowStarts(heights: number[]): number[] {
  const starts = [0];
  heights.forEach((h, i) => {
    starts[i + 1] = starts[i] + h;
  });
  return starts;
}

// Whether a row can be on screen: not too far behind the camera and not past
// the point where the sheet leaves the top of the screen.
export const rowVisible = (start: number, end: number, travelled: number, behind: number, ahead: number): boolean =>
  end - travelled > -behind && start - travelled < ahead;

// Which section the reader is in: the last section that starts at or before
// the reading point (`focus` pixels ahead of the camera).
export function sectionAt(sectionStarts: number[], travelled: number, focus: number): number {
  const at = travelled + focus;
  let found = 0;
  sectionStarts.forEach((s, i) => {
    if (s <= at) found = i;
  });
  return found;
}
