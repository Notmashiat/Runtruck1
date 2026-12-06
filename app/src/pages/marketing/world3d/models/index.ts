// Which drawer draws each kind of thing (anything without one is drawn from its boxes as they are).
import type { TagKind } from '../../miniature';
import type { Drawer } from './common';
import { orchard, pine, tree } from './nature';

export const DRAWERS: Partial<Record<TagKind, Drawer>> = { tree, pine, orchard };
