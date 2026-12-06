// Buildings and what stands by the road: warehouses, offices and towers ('building'), houses ('house'), the
// fuel island's canopy ('canopy'), the campsite's tents ('tent') and the street lamps ('lamp'). Each is drawn
// from its tag (where it stands and how it is made: miniature.ts) and its boxes.
import { plainAll, type Drawer } from './common';

export const building: Drawer = plainAll;
export const house: Drawer = plainAll;
export const canopy: Drawer = plainAll;
export const tent: Drawer = plainAll;
export const lamp: Drawer = plainAll;
