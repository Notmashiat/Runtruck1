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
  spec?: number;             // how much of the sky it mirrors, against a plain surface (default 1): glass, paint
  coat?: number;             // on what moves, a clear lacquer over the paint (0..1, default 0): a vehicle's body
}
// The sky all round, which the world mirrors (in glass, paint and water) and is lit by: from straight up to the
// horizon and below it, with the sun (by night the moon) a soft bright disc, and a few clouds low over the
// horizon (sky.ts).
export interface Sky { zenith: string; horizon: string; below: string; disc: string; discStrength: number; clouds: string }
export interface Theme {
  looks: Record<string, Look>;
  paper: string;             // the page's colour, round the world
  skyLight: string; groundLight: string; hemi: number;   // the light from the sky, and back up from the ground
  sun: string; sunStrength: number;                 // the sun (by night, the moon)
  shade: number;                                    // how dark shadows are (0 none .. 1 black)
  ambient: number;                                  // the soft light from all round (the environment)
  bloom: number;                                    // how much what is lit glows (0: none)
  bloomRadius: number;                              // and how far that glow spreads (0 tight .. 1 wide)
  exposure: number;
  contact: number;                                  // how dark the soft shade at the foot of things is (0..1)
  cloudShade: number;                               // how much of the sun a cloud's shadow takes (0: none)
  // A shadow's soft edge (scene.ts: softShadows): its width (world units) right at what casts it, how far off
  // (along the sun's rays) what casts it is looked for, and how much wider the edge grows a unit further off.
  penumbra: [number, number, number];
  ao: number;                                       // how deep the shade baked into corners and creases is (ao.ts)
  bloomFrom: number;                                // how bright (0..1, as shown) something is before it glows
  haze: number;                                     // the haze toward the top of the screen (0..1 of the page's colour)
  grade: { tint: string; lift: number; saturation: number };   // the picture's grade (post.ts)
  sky: Sky;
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
  'barn', 'flood',
  // (An office's room with its lights off: its glass as the rest by day, dark by night. A machine's hi-vis paint
  // that does not shine by night, as a vest's does.)
  'glassoff', 'plant',
  // (The roads' own: a road's wear over its asphalt, the same colour as it; a pavement's slabs; iron covers and
  // grates; road paint in the sand colour; a traffic light's three lamps, for the two ways across a junction
  // (scene.ts lights them in turn), its dark housing, and a marker post's reflector.)
  'wear', 'pave', 'iron', 'paint2',
  'sig1r', 'sig1a', 'sig1g', 'sig2r', 'sig2a', 'sig2g', 'sighead', 'reflector',
  // (A vehicle's bright work, and its lamps that shine by day too: braking, and a turn signal.)
  'chrome', 'stoplamp', 'signal',
  // (Houses: the shadow line between a wall's boards; brick and its joints; roof tiles and the line under each
  // course; slate; and three more paints for their walls.)
  'clap', 'brick', 'brickline', 'tile', 'tileline', 'slate', 'wallmint', 'wallsand', 'wallpeach',
  // (A dock's roller door, dark in its white frame; an office's blind, drawn part way down behind the glass.)
  'shutter', 'blind',
  // (A warehouse's roof: a dark membrane. A house's roof in the brand's teal: matt, as tiles are, where the
  // paint 'wine' would mirror the sun.)
  'roofdeck', 'roofteal',
  // (A room with its lamps on, seen through an office's glass: warm by day, glowing by night.)
  'roomlit',
  // (The town's glass towers: a curtain wall's glass, lit warm by night, and the same glass in a room with its
  // lights off; the dark spandrel between floors and the slim mullions; sand stone; a lobby's or a shop's glass,
  // lit from inside; an aircraft warning lamp; a shop's interior seen through its window.)
  'curtain', 'curtainoff', 'spandrel', 'mullion', 'stone', 'lobby', 'aviation', 'interior', 'curtainsky',
  // (A dock's signal lamp showing go, in the brand's mint: it shines by day too, as a stop lamp does.)
  'golamp',
  // (Nature: a birch's pale bark; a mountain's scree, where its meadow thins over the rock in two steps; and old
  // snow, greyed with grit, round the edge of a snow cap: so meadow, rock and snow grade into one another.)
  'birch', 'scree', 'scree2', 'firn',
  // (A mountain's one smooth surface, its colour worked out for each pixel (scene.ts: MAT_ALP): its meadow, the
  // meadow's deeper green, thin grass over stones, and its rock, a warm light grey; with 'firn' and 'snow'.)
  'alp', 'alp2', 'talus', 'crag',
] as const;
export type MaterialName = (typeof MATERIALS)[number];
export const M = Object.fromEntries(MATERIALS.map((m, i) => [m, i])) as Record<MaterialName, number>;
export const MATERIAL_COUNT = MATERIALS.length;

// The roads' asphalt, by day and by night (a road's wear, laid over it, is the same).
const DAY_ROAD = '#8e9292', NIGHT_ROAD = '#212e30';

const DAY: Theme = {
  paper: '#f0ede5',
  skyLight: '#b4cdea', groundLight: '#e2ddd2', hemi: 0.72,
  sun: '#ffedd2', sunStrength: 3.7,
  shade: 0.86, ambient: 0.26, bloom: 0, bloomRadius: 0.5, exposure: 1.12,
  contact: 0.75, cloudShade: 0.34,
  penumbra: [0.22, 7, 0.12], ao: 0.8, bloomFrom: 0.9, haze: 0.05,
  grade: { tint: '#fdfdfb', lift: 0.0, saturation: 1.2 },
  sky: { zenith: '#edf2f4', horizon: '#d9dad6', below: '#999a95', disc: '#fff4dc', discStrength: 5, clouds: '#f2f1ec' },
  looks: {
    ground: { albedo: '#e2e4dd' }, white: { albedo: '#f6f4ee', coat: 0.7 }, roof: { albedo: '#d3cfc6' },
    wine: { albedo: '#14625d', rough: 0.55, coat: 0.9 }, sun: { albedo: '#8fcab0', coat: 0.8 }, dark: { albedo: '#2a3938' },
    glass: { albedo: '#5f7f80', rough: 0.25, spec: 1.5 }, hill: { albedo: '#aad3a2' }, pallet: { albedo: '#c9975f' },
    pine: { albedo: '#3f7a65' }, panel: { albedo: '#264a4e', rough: 0.35, spec: 1.5 }, beam: { albedo: '#000000' },
    lamp: { albedo: '#f6f1e2' },
    asphalt: { albedo: DAY_ROAD, rough: 0.95 }, lane: { albedo: '#fbfaf5' }, wheat: { albedo: '#e3d6b2' },
    soil: { albedo: '#d2c3ae' }, pasture: { albedo: '#c8e4cd' }, plaza: { albedo: '#d6d5ce' }, rail: { albedo: '#3c4b4a', rough: 0.5 },
    shadow: { albedo: '#000000' }, water: { albedo: '#78b3bf', rough: 0.15 }, foam: { albedo: '#f2f8f8' }, sand: { albedo: '#ede2c8' },
    glow: { albedo: '#000000' },
    tyre: { albedo: '#1d2424', rough: 0.9 }, metal: { albedo: '#9aa4a4', rough: 0.4, spec: 1.3 }, leaf: { albedo: '#6fbf98' }, leaf2: { albedo: '#4f9e7e' },
    trunk: { albedo: '#8a6a4c' }, snow: { albedo: '#fbfbfa' }, window: { albedo: '#6b8c8e', rough: 0.2, spec: 1.4 }, door: { albedo: '#7a8686' },
    cloud: { albedo: '#ffffff' }, smoke: { albedo: '#9ea4a2' }, blade: { albedo: '#fbfaf7' }, skin: { albedo: '#d9a27c' }, hivis: { albedo: '#e9d34a' },
    container1: { albedo: '#14625d', coat: 0.35 }, container2: { albedo: '#d9774f', coat: 0.35 }, container3: { albedo: '#e8e4da', coat: 0.35 }, container4: { albedo: '#7fbca0', coat: 0.35 },
    rock: { albedo: '#b9b6ad' }, kerb: { albedo: '#f1efea' }, tarmac2: { albedo: '#a5a7a5' }, glasscab: { albedo: '#2f4446', rough: 0.15, spec: 1.7 },
    brand: { albedo: '#f05a3c', rough: 0.4, coat: 0.6 }, brandlight: { albedo: '#f6efe2' },
    concrete: { albedo: '#d9d5cc' }, steel: { albedo: '#7d8a8a', rough: 0.45, spec: 1.2 }, roofmetal: { albedo: '#c9c6bf', rough: 0.6 },
    wall2: { albedo: '#e6e1d6' }, wall3: { albedo: '#cfd8d3' }, awning: { albedo: '#e98a5f' }, hull: { albedo: '#1c3f42', rough: 0.5, coat: 0.5 },
    deck: { albedo: '#b08a64' }, grass: { albedo: '#c2e2b8' }, bush: { albedo: '#5fa883' }, headlamp: { albedo: '#f4f1e8', rough: 0.2 },
    taillamp: { albedo: '#c2412e', rough: 0.3 }, sign: { albedo: '#f6f3ec', coat: 0.6 }, solar: { albedo: '#1f3a52', rough: 0.2, spec: 1.8 },
    dockdoor: { albedo: '#aeb6b3', rough: 0.6 }, rubber: { albedo: '#2a2f2f', rough: 0.95 }, canvas: { albedo: '#f2ede2' }, flower: { albedo: '#e6a0b0' },
    leaf3: { albedo: '#8fcb94' }, leaf4: { albedo: '#3e8a72' },
    barn: { albedo: '#9d4e3e', rough: 0.9 }, flood: { albedo: '#000000' },
    glassoff: { albedo: '#5f7f80', rough: 0.25, spec: 1.5 }, plant: { albedo: '#e9d34a' },
    wear: { albedo: DAY_ROAD, rough: 0.95 }, pave: { albedo: '#cfccc3', rough: 0.9 }, iron: { albedo: '#4a5453', rough: 0.6 },
    paint2: { albedo: '#e9c873' },
    sig1r: { albedo: '#f05a3c', glow: '#ff5a3c', strength: 1.7 }, sig1a: { albedo: '#f2b84b', glow: '#ffbf4a', strength: 1.7 }, sig1g: { albedo: '#5fd6a4', glow: '#5fe6ae', strength: 1.7 },
    sig2r: { albedo: '#f05a3c', glow: '#ff5a3c', strength: 1.7 }, sig2a: { albedo: '#f2b84b', glow: '#ffbf4a', strength: 1.7 }, sig2g: { albedo: '#5fd6a4', glow: '#5fe6ae', strength: 1.7 },
    sighead: { albedo: '#263231', rough: 0.6 }, reflector: { albedo: '#f05a3c', rough: 0.3 },
    chrome: { albedo: '#c9d2d3', rough: 0.14, spec: 2.4, coat: 1 },
    stoplamp: { albedo: '#ff3b24', glow: '#ff2a14', strength: 1.1, rough: 0.3 }, signal: { albedo: '#ffab2e', glow: '#ff9a14', strength: 1.1, rough: 0.3 },
    clap: { albedo: '#cdc8bc' }, brick: { albedo: '#d9ae8c', rough: 0.9 }, brickline: { albedo: '#bd8f6e', rough: 0.9 },
    tile: { albedo: '#d68f6c', rough: 0.85 }, tileline: { albedo: '#aa6649', rough: 0.9 }, slate: { albedo: '#3c5c60', rough: 0.95, spec: 0.5 },
    wallmint: { albedo: '#cde6d6' }, wallsand: { albedo: '#f0dcb6' }, wallpeach: { albedo: '#f4ccb4' },
    shutter: { albedo: '#465655', rough: 0.6 }, blind: { albedo: '#e9e2d0', rough: 0.9, spec: 0.4 },
    roofdeck: { albedo: '#7b8886', rough: 0.9 }, roofteal: { albedo: '#1a6862', rough: 0.95, spec: 0.5 },
    roomlit: { albedo: '#c9b98c', glow: '#ffd9a0', strength: 0.22, rough: 0.3, spec: 1.3 },
    curtain: { albedo: '#3f7f7a', rough: 0.06, spec: 2.3 }, curtainoff: { albedo: '#4a8a88', rough: 0.06, spec: 2.3 },
    spandrel: { albedo: '#1d3637', rough: 0.3, spec: 1.3 }, mullion: { albedo: '#26302f', rough: 0.4, spec: 1.1 },
    stone: { albedo: '#e6d8b8', rough: 0.85 }, lobby: { albedo: '#8fb3ab', glow: '#ffe6b8', strength: 0.18, rough: 0.12, spec: 1.6 },
    aviation: { albedo: '#d2412e', glow: '#ff3a22', strength: 0.5, rough: 0.3 }, interior: { albedo: '#d8c79e', glow: '#ffdca0', strength: 0.12 },
    curtainsky: { albedo: '#86b4ae', rough: 0.05, spec: 2.4 },
    golamp: { albedo: '#5dffb4', glow: '#3dffa2', strength: 1.2, rough: 0.3 },
    birch: { albedo: '#e6e2d8', rough: 0.85 }, scree: { albedo: '#b9cfac' }, scree2: { albedo: '#b9c1ac' }, firn: { albedo: '#dcdbd5' },
    alp: { albedo: '#c3e1bb', rough: 1, spec: 0.25 }, alp2: { albedo: '#a8d0a3' }, talus: { albedo: '#c9cfb6' }, crag: { albedo: '#d0c9bc' },
  },
};

const NIGHT: Theme = {
  paper: '#070e0e',
  skyLight: '#5b8fa8', groundLight: '#12201f', hemi: 1.2,
  sun: '#b6d6ee', sunStrength: 2.2,
  shade: 0.9, ambient: 0.8, bloom: 0.36, bloomRadius: 0.3, exposure: 1.42,
  contact: 0.7, cloudShade: 0,
  penumbra: [0.16, 7, 0.09], ao: 0.7, bloomFrom: 0.7, haze: 0.05,
  grade: { tint: '#f4f9ff', lift: 0.004, saturation: 1.18 },
  sky: { zenith: '#8a9ea6', horizon: '#a2b0b2', below: '#475052', disc: '#e4f0ff', discStrength: 3, clouds: '#b4c0c2' },
  looks: {
    ground: { albedo: '#1d2e30' }, white: { albedo: '#6e8383', coat: 0.7 }, roof: { albedo: '#3b4a4b' },
    wine: { albedo: '#2b8a80', rough: 0.55, coat: 0.9 }, sun: { albedo: '#6fae93', coat: 0.8 }, dark: { albedo: '#121b1b' },
    glass: { albedo: '#1b2a2c', glow: '#ffc478', strength: 0.88, rough: 0.3, spec: 1.5 }, hill: { albedo: '#25443a' }, pallet: { albedo: '#9b7145' },
    pine: { albedo: '#22594a' }, panel: { albedo: '#183a44', rough: 0.3, spec: 1.5 }, beam: { albedo: '#000000', glow: '#ffe8a8', strength: 0.7 },
    lamp: { albedo: '#f2dca8', glow: '#ffd98a', strength: 1.2 },
    asphalt: { albedo: NIGHT_ROAD, rough: 0.95 }, lane: { albedo: '#d6ccae', glow: '#d9d2b8', strength: 0.1 }, wheat: { albedo: '#47463a' },
    soil: { albedo: '#3a3832' }, pasture: { albedo: '#2a3d2e' }, plaza: { albedo: '#2d3d3e' }, rail: { albedo: '#5c6d6c', rough: 0.5 },
    shadow: { albedo: '#000000' }, water: { albedo: '#0e3b44', rough: 0.12 }, foam: { albedo: '#3b6a72' }, sand: { albedo: '#4b4a3e' },
    glow: { albedo: '#000000', glow: '#ffd98a', strength: 0.48 },
    tyre: { albedo: '#0d1212', rough: 0.9 }, metal: { albedo: '#5d6868', rough: 0.4, spec: 1.3 }, leaf: { albedo: '#3a7d60' }, leaf2: { albedo: '#2c6450' },
    trunk: { albedo: '#4d3a2a' }, snow: { albedo: '#a9b6bd' }, window: { albedo: '#1b2a2c', glow: '#ffc478', strength: 0.88, rough: 0.2, spec: 1.4 },
    door: { albedo: '#2e3838' }, cloud: { albedo: '#5a6868' }, smoke: { albedo: '#8a9998' }, blade: { albedo: '#c3cbcb' },
    skin: { albedo: '#8f6a52' }, hivis: { albedo: '#c9b53d', glow: '#e8d24a', strength: 0.15 },
    container1: { albedo: '#2b8a80', coat: 0.35 }, container2: { albedo: '#b5603f', coat: 0.35 }, container3: { albedo: '#7d8585', coat: 0.35 }, container4: { albedo: '#5e9a80', coat: 0.35 },
    rock: { albedo: '#465050' }, kerb: { albedo: '#3e4c4c' }, tarmac2: { albedo: '#262c2c' }, glasscab: { albedo: '#22302f', glow: '#9fd4ff', strength: 0.08, rough: 0.15, spec: 1.7 },
    brand: { albedo: '#ee5c3e', glow: '#e8583b', strength: 0.16, rough: 0.4, coat: 0.6 }, brandlight: { albedo: '#f3e6c6', glow: '#ffe9bd', strength: 0.5 },
    concrete: { albedo: '#485454' }, steel: { albedo: '#4a5656', rough: 0.45, spec: 1.2 }, roofmetal: { albedo: '#3a4444', rough: 0.6 },
    wall2: { albedo: '#5e6a6a' }, wall3: { albedo: '#4c5a56' }, awning: { albedo: '#9a5a3e' }, hull: { albedo: '#16353a', rough: 0.5, coat: 0.5 },
    deck: { albedo: '#6a5440' }, grass: { albedo: '#2c4b40' }, bush: { albedo: '#2c5a45' },
    headlamp: { albedo: '#fff6dc', glow: '#fff1c8', strength: 1.4, rough: 0.2 }, taillamp: { albedo: '#b8402c', glow: '#ff5a3c', strength: 1.0, rough: 0.3 },
    sign: { albedo: '#8f9e9d', glow: '#ffe3b4', strength: 0.3, coat: 0.6 }, solar: { albedo: '#152a3a', rough: 0.2, spec: 1.8 },
    dockdoor: { albedo: '#4d5858', rough: 0.6 }, rubber: { albedo: '#141a1a', rough: 0.95 }, canvas: { albedo: '#7c8282' }, flower: { albedo: '#8a5a66' },
    leaf3: { albedo: '#4a8560' }, leaf4: { albedo: '#245a4b' },
    barn: { albedo: '#4c2f2a', rough: 0.9 }, flood: { albedo: '#000000', glow: '#e4efe6', strength: 0.3 },
    glassoff: { albedo: '#22302f', glow: '#9fd4ff', strength: 0.08, rough: 0.15, spec: 1.7 }, plant: { albedo: '#8f8236' },
    wear: { albedo: NIGHT_ROAD, rough: 0.95 }, pave: { albedo: '#354545', rough: 0.9 }, iron: { albedo: '#0e1515', rough: 0.6 },
    paint2: { albedo: '#c2ae78', glow: '#e0c27a', strength: 0.08 },
    sig1r: { albedo: '#f05a3c', glow: '#ff5a3c', strength: 2.6 }, sig1a: { albedo: '#f2b84b', glow: '#ffbf4a', strength: 2.4 }, sig1g: { albedo: '#5fd6a4', glow: '#5fe6ae', strength: 2.2 },
    sig2r: { albedo: '#f05a3c', glow: '#ff5a3c', strength: 2.6 }, sig2a: { albedo: '#f2b84b', glow: '#ffbf4a', strength: 2.4 }, sig2g: { albedo: '#5fd6a4', glow: '#5fe6ae', strength: 2.2 },
    sighead: { albedo: '#0f1717', rough: 0.6 }, reflector: { albedo: '#f05a3c', glow: '#ff6a4a', strength: 0.5, rough: 0.3 },
    chrome: { albedo: '#7f8c8e', rough: 0.14, spec: 2.4, coat: 1 },
    stoplamp: { albedo: '#ff3b24', glow: '#ff3418', strength: 2.0, rough: 0.3 }, signal: { albedo: '#ffab2e', glow: '#ffa21c', strength: 1.8, rough: 0.3 },
    clap: { albedo: '#4a5757' }, brick: { albedo: '#6c5b50', rough: 0.9 }, brickline: { albedo: '#57483f', rough: 0.9 },
    tile: { albedo: '#a85a40', rough: 0.85 }, tileline: { albedo: '#7c4230', rough: 0.9 }, slate: { albedo: '#27474b', rough: 0.95, spec: 0.5 },
    wallmint: { albedo: '#587068' }, wallsand: { albedo: '#6f6c5e' }, wallpeach: { albedo: '#7a655c' },
    shutter: { albedo: '#232e2e', rough: 0.6 }, blind: { albedo: '#3b4444', glow: '#ffcf8a', strength: 0.5, rough: 0.9, spec: 0.4 },
    roofdeck: { albedo: '#263130', rough: 0.9 }, roofteal: { albedo: '#1f635d', rough: 0.95, spec: 0.5 },
    roomlit: { albedo: '#1b2a2c', glow: '#ffd08a', strength: 0.95, rough: 0.3, spec: 1.3 },
    curtain: { albedo: '#14282a', glow: '#ffc372', strength: 0.76, rough: 0.1, spec: 1.8 }, curtainoff: { albedo: '#101f21', glow: '#8fc4e8', strength: 0.05, rough: 0.08, spec: 1.9 },
    spandrel: { albedo: '#0d1819', rough: 0.3, spec: 1.2 }, mullion: { albedo: '#0b1313', rough: 0.4, spec: 1.0 },
    stone: { albedo: '#5f5c50', rough: 0.85 }, lobby: { albedo: '#2a3a36', glow: '#ffd596', strength: 1.1, rough: 0.12, spec: 1.5 },
    aviation: { albedo: '#c8301f', glow: '#ff1e0a', strength: 1.6, rough: 0.3 }, interior: { albedo: '#5a4a34', glow: '#ffcf86', strength: 1.1 },
    curtainsky: { albedo: '#14282a', glow: '#ffc372', strength: 0.76, rough: 0.1, spec: 1.8 },
    golamp: { albedo: '#5dffb4', glow: '#3dffa2', strength: 1.8, rough: 0.3 },
    birch: { albedo: '#7f8784', rough: 0.85 }, scree: { albedo: '#324b43' }, scree2: { albedo: '#3c4e4a' }, firn: { albedo: '#7a8589' },
    alp: { albedo: '#2f5045', rough: 1, spec: 0.25 }, alp2: { albedo: '#26463b' }, talus: { albedo: '#41564f' }, crag: { albedo: '#5d6967' },
  },
};

export const THEMES = { day: DAY, night: NIGHT };
