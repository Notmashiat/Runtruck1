// The miniature world's colours, by day and by night, and the light it is seen in.
//
// Every surface of the world is drawn with one of these materials, named as the world's model names them
// (miniature.ts: Mat and Flat), plus a few of the 3D drawing's own (tyres, metal, foliage...). A surface
// keeps only its material's number; the colours are looked up as it is drawn, so day turns to night by
// changing this table and nothing else (scene.ts). The colours are the brand's: Cyprus teal and mint, sand
// and amber, as the page has them (styles/landing.css), set for a world under real light.

export interface Look {
  albedo: string;            // the colour of the surface, lit white
  glow?: string;             // the light it gives off itself (a lamp, a lit window), if any
  strength?: number;         // and how strong that is
  rough?: number;            // 0 shiny .. 1 matt (default 0.8)
}
export interface Theme {
  looks: Record<string, Look>;
  paper: string;             // the page's colour, round the world
  sky: string; groundLight: string; hemi: number;   // the light from the sky, and back up from the ground
  sun: string; sunStrength: number;                 // the sun (by night, the moon)
  shade: number;                                    // how dark shadows are (0 none .. 1 black)
  ambient: number;                                  // the soft light from all round (the environment)
  bloom: number;                                    // how much what is lit glows (0: none)
  bloomRadius: number;                              // and how far that glow spreads (0 tight .. 1 wide)
  exposure: number;
  contact: number;                                  // how dark the soft shade at the foot of things is (0..1)
  cloudShade: number;                               // how much of the sun a cloud's shadow takes (0: none)
}

// The materials, in a fixed order: a surface stores its material's place in this list.
export const MATERIALS = [
  // the world's own (miniature.ts)
  'ground', 'white', 'roof', 'wine', 'sun', 'dark', 'glass', 'hill', 'pallet', 'pine', 'panel', 'beam', 'lamp',
  'asphalt', 'lane', 'wheat', 'soil', 'pasture', 'plaza', 'rail', 'shadow', 'water', 'foam', 'sand', 'glow',
  // the 3D drawing's own
  'tyre', 'metal', 'leaf', 'leaf2', 'trunk', 'snow', 'window', 'door', 'cloud', 'smoke', 'blade', 'skin', 'hivis',
  'container1', 'container2', 'container3', 'container4', 'rock', 'kerb', 'tarmac2', 'glasscab', 'brand', 'brandlight',
  'concrete', 'steel', 'roofmetal', 'wall2', 'wall3', 'awning', 'hull', 'deck', 'grass', 'bush', 'headlamp', 'taillamp',
  'sign', 'solar', 'dockdoor', 'rubber', 'canvas', 'flower',
  'leaf3', 'leaf4',
] as const;
export type MaterialName = (typeof MATERIALS)[number];
export const M = Object.fromEntries(MATERIALS.map((m, i) => [m, i])) as Record<MaterialName, number>;
export const MATERIAL_COUNT = MATERIALS.length;

const DAY: Theme = {
  paper: '#f0ede5',
  sky: '#cfdfee', groundLight: '#e8e2d6', hemi: 1.25,
  sun: '#fff5e8', sunStrength: 3.4,
  shade: 1, ambient: 0.32, bloom: 0, bloomRadius: 0.5, exposure: 1.0,
  contact: 0.42, cloudShade: 0.34,
  looks: {
    ground: { albedo: '#edece8' }, white: { albedo: '#f6f4ee' }, roof: { albedo: '#d3cfc6' },
    wine: { albedo: '#14625d', rough: 0.55 }, sun: { albedo: '#8fcab0' }, dark: { albedo: '#2a3938' },
    glass: { albedo: '#5f7f80', rough: 0.25 }, hill: { albedo: '#aad3a2' }, pallet: { albedo: '#c9975f' },
    pine: { albedo: '#3f7a65' }, panel: { albedo: '#264a4e', rough: 0.35 }, beam: { albedo: '#000000' },
    lamp: { albedo: '#f6f1e2' },
    asphalt: { albedo: '#b1b2b0', rough: 0.95 }, lane: { albedo: '#ffffff' }, wheat: { albedo: '#e3d6b2' },
    soil: { albedo: '#d2c3ae' }, pasture: { albedo: '#c8e4cd' }, plaza: { albedo: '#e3e2dd' }, rail: { albedo: '#3c4b4a', rough: 0.5 },
    shadow: { albedo: '#000000' }, water: { albedo: '#8fbfcc', rough: 0.15 }, foam: { albedo: '#e4f1f4' }, sand: { albedo: '#efe0c1' },
    glow: { albedo: '#000000' },
    tyre: { albedo: '#1d2424', rough: 0.9 }, metal: { albedo: '#9aa4a4', rough: 0.4 }, leaf: { albedo: '#6fbf98' }, leaf2: { albedo: '#4f9e7e' },
    trunk: { albedo: '#8a6a4c' }, snow: { albedo: '#fbfbfa' }, window: { albedo: '#6b8c8e', rough: 0.2 }, door: { albedo: '#7a8686' },
    cloud: { albedo: '#ffffff' }, smoke: { albedo: '#cfd1cf' }, blade: { albedo: '#fbfaf7' }, skin: { albedo: '#d9a27c' }, hivis: { albedo: '#e9d34a' },
    container1: { albedo: '#14625d' }, container2: { albedo: '#d9774f' }, container3: { albedo: '#e8e4da' }, container4: { albedo: '#7fbca0' },
    rock: { albedo: '#b9b6ad' }, kerb: { albedo: '#f1efea' }, tarmac2: { albedo: '#a5a7a5' }, glasscab: { albedo: '#2f4446', rough: 0.15 },
    brand: { albedo: '#f05a3c', rough: 0.5 }, brandlight: { albedo: '#f6efe2' },
    concrete: { albedo: '#d9d5cc' }, steel: { albedo: '#7d8a8a', rough: 0.45 }, roofmetal: { albedo: '#c9c6bf', rough: 0.6 },
    wall2: { albedo: '#e6e1d6' }, wall3: { albedo: '#cfd8d3' }, awning: { albedo: '#e98a5f' }, hull: { albedo: '#1c3f42', rough: 0.5 },
    deck: { albedo: '#b08a64' }, grass: { albedo: '#c2e2b8' }, bush: { albedo: '#5fa883' }, headlamp: { albedo: '#f4f1e8', rough: 0.2 },
    taillamp: { albedo: '#c2412e', rough: 0.3 }, sign: { albedo: '#f6f3ec' }, solar: { albedo: '#1f3a52', rough: 0.2 },
    dockdoor: { albedo: '#aeb6b3', rough: 0.6 }, rubber: { albedo: '#2a2f2f', rough: 0.95 }, canvas: { albedo: '#f2ede2' }, flower: { albedo: '#e6a0b0' },
    leaf3: { albedo: '#8fcb94' }, leaf4: { albedo: '#3e8a72' },
  },
};

const NIGHT: Theme = {
  paper: '#070e0e',
  sky: '#4f8199', groundLight: '#0e1a1b', hemi: 0.95,
  sun: '#a3cbe4', sunStrength: 1.15,
  shade: 0.85, ambient: 0.18, bloom: 0.5, bloomRadius: 0.2, exposure: 1.05,
  contact: 0.55, cloudShade: 0,
  looks: {
    ground: { albedo: '#1d2e30' }, white: { albedo: '#6e8383' }, roof: { albedo: '#3b4a4b' },
    wine: { albedo: '#2b8a80', rough: 0.55 }, sun: { albedo: '#6fae93' }, dark: { albedo: '#121b1b' },
    glass: { albedo: '#1b2a2c', glow: '#ffc874', strength: 1.3, rough: 0.3 }, hill: { albedo: '#25443a' }, pallet: { albedo: '#9b7145' },
    pine: { albedo: '#22594a' }, panel: { albedo: '#183a44', rough: 0.3 }, beam: { albedo: '#000000', glow: '#ffe8a8', strength: 0.5 },
    lamp: { albedo: '#fff0c0', glow: '#ffdf8a', strength: 3.2 },
    asphalt: { albedo: '#172022', rough: 0.95 }, lane: { albedo: '#cfc5a8' }, wheat: { albedo: '#4c4430' },
    soil: { albedo: '#3a3026' }, pasture: { albedo: '#2a3d2e' }, plaza: { albedo: '#243233' }, rail: { albedo: '#5c6d6c', rough: 0.5 },
    shadow: { albedo: '#000000' }, water: { albedo: '#0b3442', rough: 0.12 }, foam: { albedo: '#2a5561' }, sand: { albedo: '#5e5240' },
    glow: { albedo: '#000000', glow: '#ffd98a', strength: 0.55 },
    tyre: { albedo: '#0d1212', rough: 0.9 }, metal: { albedo: '#5d6868', rough: 0.4 }, leaf: { albedo: '#3a7d60' }, leaf2: { albedo: '#2c6450' },
    trunk: { albedo: '#4d3a2a' }, snow: { albedo: '#a9b6bd' }, window: { albedo: '#1b2a2c', glow: '#ffc874', strength: 1.3, rough: 0.2 },
    door: { albedo: '#2e3838' }, cloud: { albedo: '#5a6868' }, smoke: { albedo: '#56605f' }, blade: { albedo: '#c3cbcb' },
    skin: { albedo: '#8f6a52' }, hivis: { albedo: '#c9b53d', glow: '#e8d24a', strength: 0.15 },
    container1: { albedo: '#2b8a80' }, container2: { albedo: '#b5603f' }, container3: { albedo: '#7d8585' }, container4: { albedo: '#5e9a80' },
    rock: { albedo: '#465050' }, kerb: { albedo: '#3e4c4c' }, tarmac2: { albedo: '#262c2c' }, glasscab: { albedo: '#22302f', glow: '#9fd4ff', strength: 0.08, rough: 0.15 },
    brand: { albedo: '#e8583b', rough: 0.5 }, brandlight: { albedo: '#fff4dc', glow: '#fff1cf', strength: 1.0 },
    concrete: { albedo: '#3d4646' }, steel: { albedo: '#4a5656', rough: 0.45 }, roofmetal: { albedo: '#3a4444', rough: 0.6 },
    wall2: { albedo: '#5e6a6a' }, wall3: { albedo: '#4c5a56' }, awning: { albedo: '#9a5a3e' }, hull: { albedo: '#16353a', rough: 0.5 },
    deck: { albedo: '#6a5440' }, grass: { albedo: '#2c4b40' }, bush: { albedo: '#2c5a45' },
    headlamp: { albedo: '#fff6dc', glow: '#fff1c8', strength: 2.4, rough: 0.2 }, taillamp: { albedo: '#b8402c', glow: '#ff5a3c', strength: 1.4, rough: 0.3 },
    sign: { albedo: '#cfd6d6', glow: '#e8f1ee', strength: 0.35 }, solar: { albedo: '#152a3a', rough: 0.2 },
    dockdoor: { albedo: '#4d5858', rough: 0.6 }, rubber: { albedo: '#141a1a', rough: 0.95 }, canvas: { albedo: '#7c8282' }, flower: { albedo: '#8a5a66' },
    leaf3: { albedo: '#4a8560' }, leaf4: { albedo: '#245a4b' },
  },
};

export const THEMES = { day: DAY, night: NIGHT };
