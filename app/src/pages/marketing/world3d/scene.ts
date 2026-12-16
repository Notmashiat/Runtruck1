// The miniature world in 3D (three.js): the same world as miniature.ts models, built once into a few meshes and
// drawn under real light, with soft shadows, a little shade where things meet the ground, and by night lit
// windows and lamps that glow.
//
// The camera looks down at the world exactly as the page's isometric drawing does (miniature.ts: iso), so
// everything laid over it on the page (the place names, the truck's label, the light on the roads) is where
// it always was: the scene is told where the page has it (`render`, with the board's place and scale) and
// frames itself to match, pixel for pixel.
//
// What moves (your truck, the traffic, the forklifts, the train...) is a Mover: the page puts it where it is
// each frame. Day and night are the palette's two themes (palette.ts); changing theme changes the colours the
// graphics card looks up and the light, and nothing has to be built again.
//
// What it costs. Almost all of the look is made once, as the world is built: the soft shade on the ground round
// everything that stands on it (a texture, baked from the boxes' footprints, see bakeGround), the shade in the
// corners and creases of what stands (baked into its corners, ao.ts), the ground's gentle unevenness (a small
// texture of noise), the kerbs along the roads (a few hundred plain boxes), the sky the world mirrors (sky.ts).
// Each frame the graphics card draws the world once for the sun's shadow and once into the picture (post.ts),
// which one more pass puts on the screen; every surface looks up its colours in the palette and takes a grid of
// shadow samples (16, after a search of 10 for how far off what shades it is, so that a shadow is sharp at its
// foot and soft further off; 9 on a phone), and the ground two more texture samples for its shade and
// unevenness. A cloud is no geometry at all, only its shadow, worked out where it falls (one sample of a small
// texture per cloud). How much of this a frame asks for is the quality governor's (quality.ts).
import {
  AdditiveBlending, BackSide, BufferAttribute, BufferGeometry, Color, DataTexture, DepthFormat, DepthTexture, DirectionalLight, DoubleSide, FrontSide, Frustum, Group, InstancedMesh,
  HemisphereLight, LessEqualCompare, LinearFilter, NearestFilter, UnsignedIntType, LinearSRGBColorSpace, Matrix4, Mesh, MeshBasicMaterial, MeshDepthMaterial, MeshStandardMaterial,
  NoToneMapping, Object3D, OrthographicCamera, PCFShadowMap, RedFormat, RepeatWrapping,
  RGBAFormat, RGFormat, Scene, ShaderChunk, ShapeUtils, Sphere, UnsignedByteType, Vector2, Vector3, Vector4, WebGLRenderer, WebGLRenderTarget,
  type Material, type Side, type Texture,
} from 'three';
import { DECK, LOOP, RAIL_Y, SIGNAL_JUNCTIONS, thinnedOnLean, type Box, type Heading, type Patch, type Tag, type World } from '../miniature';
import { bakeCorners, heights } from './ao';
import { measured } from '../../../lib/marks';
import type { Slices } from '../../../lib/slices';
import { dress, dressFlat, openEdges, type Stamp } from './dressing';
import { Shapes, THIN } from './geometry';
import { farTrees } from './models/nature';
import { createLife, type Life } from './life';
import { DRAWERS } from './models';
import { plain } from './models/common';
import { MATERIAL_COUNT, M, MATERIALS, THEMES, type Theme } from './palette';
import { Post } from './post';
import { Governor, pixelRatio, samplesAt, type Tier, type TierName } from './quality';
import { skyMaker } from './sky';
import { makeSmoke, type Smoke } from './smoke';
import { waterMaterial, waterTime } from './water';
import { SUN_DIR } from './sun';
import { SIGNAL_STOP } from './traffic';

// Where the page has the scene (the same numbers it places its own layers by): the board's offset on the
// stage (tx, ty, px), its scale (z), the stage's size (w, h), the drawing's origin (ox, oy: the world's iso
// coordinates are moved by these to start at 0), and the screen's pixels to the page's.
// `seconds`: the scene's own clock (what the water moves by), if the page keeps one.
// (`covered`: the page has the picture all but hidden this frame, a moment to change what can be seen;
// `moving`: the camera is travelling, another such moment.)
// The picture is drawn `w` by `h` CSS pixels at the drawing's own pixel ratio (World3D.ratio): the page shows the
// canvas exactly that many of its pixels large (see canvasPixels), and moves the camera by whole pixels of it.
// (`every`: how many of the screen's refreshes the page draws one frame in, for the quality governor: 2 while it
// draws every other one, which is not a slow frame.)
export interface View3D { tx: number; ty: number; z: number; w: number; h: number; ox: number; oy: number; dpr: number; seconds?: number; covered?: boolean; moving?: boolean; every?: number }

// The canvas's own pixels for `css` CSS pixels at the drawing's ratio (the page sizes the canvas on the screen by
// the same rule, so that each pixel drawn is a whole block of the screen's).
export const canvasPixels = (css: number, ratio: number) => Math.max(1, Math.round(css * ratio));

export interface Mover {
  // Where it is: on the ground at (x, y), facing `heading` (or `yaw`, radians, 0 facing +x and turning toward
  // +y), lifted by `lift`, its nose pitched up by `pitch` and rolled by `roll` (radians, toward its right side).
  // (Its shade on the ground stays on the ground.)
  place(x: number, y: number, heading: Heading | number, lift?: number, pitch?: number, roll?: number): void;
  fade(opacity: number): void;
  show(on: boolean): void;
  part(name: string, on: boolean): void;
  scale(s: number): void;
  spin(angle: number): void;          // a rotor's turn, about its own facing
}
export interface MoverSpec {
  // Its model, drawn about its own centre facing +x; and parts that come and go (a forklift's load).
  draw: (out: Shapes) => void;
  parts?: Record<string, (out: Shapes) => void>;
  rotor?: { at: [number, number, number]; draw: (out: Shapes) => void };
  see?: boolean;                      // it can be seen through (smoke): drawn after the rest, soft at its edges
  shadow?: boolean;                   // it casts a shadow (default yes)
  // A cloud, `size` across as the world's model has it, `height` above the ground: it is seen only by the
  // soft shadow it casts on the world (a cloud drawn between the viewer and the world hides what matters).
  cloud?: { size: number; height: number };
}

export interface World3D {
  theme(dark: boolean): void;
  nature(k: number): void;            // how much of nature is there (0: none, behind the page's opening)
  mover(spec: MoverSpec): Mover;
  // The world's own life (life.ts): its forklifts for the page to place, and what it moves by itself.
  life: Life;
  render(view: View3D): void;
  dispose(): void;
  // Whether the world is far off the screen: its picture's layers and the shadow map are let go meanwhile, and
  // made again when it is near (and at the latest when it is next drawn).
  away(far: boolean): void;
  // Where the screen is in focus (0 its top, 1 its bottom; 0.5 by default): the miniature's depth of field.
  focus(y01: number): void;
  // Puffs of smoke (smoke.ts), placed by the page each frame.
  smoke: Smoke;
  // The drawing's own pixels to a CSS pixel for the next frame (quality.ts: pixelRatio): asked once a frame,
  // before the page places its camera on whole pixels of it; a change of tier waiting for a moment it is not
  // seen is made here (when the view is covered, resized or moving).
  ratio(view: View3D): number;
  // The quality tier drawn at now (quality.ts), and a promise kept once every program the world can need, by
  // day and by night, is compiled (so nothing compiles in the middle of the animation or of a change of theme).
  readonly quality: TierName;
  ready: Promise<void>;
  // (And one kept once every program the world needs as it is first shown is compiled: the rest follow.)
  firstReady: Promise<void>;
  // Makes the rest of the world, beyond what was on the screen as it was first shown (opts.first), a little
  // between frames, each part put in as it is ready. Asked once, after the world is shown.
  more(): Promise<void>;
}

// The isometric drawing: screen pixels per world unit along any axis, at a zoom of 1 (miniature.ts: UNIT is 5
// px a unit along x on the screen, which is √(2/3) of a unit's true length seen from (1, 1, 1)).
const PX = 5 / Math.sqrt(2 / 3);
const RIGHT = new Vector3(1, 0, -1).normalize();
const UPC = new Vector3(-1, 2, -1).normalize();
const TOWARD = new Vector3(1, 1, 1).normalize();   // from the world toward the eye
const DIST = 2400;
const DEPTH = 1800;
// The sun comes from the left and behind, a little under 40 degrees high: shadows fall to the right and toward
// the viewer, as the page's drawing always had them, about one and a third times as long as what casts them is
// tall. (World coordinates: x, y on the ground, z up.)
const SUN = new Vector3(...SUN_DIR).normalize();   // (as the 3D drawing has it: x, up, y; sun.ts)
// The sun's own view (as its shadow camera has it): looking down SUN, with the world's up as near its up as can be.
const SUN_Z = SUN.clone();
const SUN_X = new Vector3(0, 1, 0).cross(SUN_Z).normalize();
const SUN_Y = SUN_Z.clone().cross(SUN_X).normalize();
const TILE = 128;
const HEADING_YAW: Record<Heading, number> = { x: 0, y: Math.PI / 2, '-x': Math.PI, '-y': -Math.PI / 2 };
// How many clouds' shadows the surfaces can show at once.
const CLOUD_SLOTS = 6;
// (A flat thing that is not a road's wear: see PAVED_GLSL.)
const NO_ROAD: [number, number, number, number] = [0, 0, 0, 0];
// What is paved, as it is seen close to: none of it one flat colour. All of it is worked out from where a point
// is in the world (so it stays put under the moving camera), and each detail fades out before it is finer than
// the pixels (kySeen), so nothing shimmers.
//
// Asphalt (kyAsphalt): a fine grain of aggregate with pale chips of stone in it, broad soft patches of tone,
// and wandering cracks sealed with tar. Where traffic runs (a road's wear, which knows how its road runs:
// `road`, miniature.ts: Patch.road), each lane has its two wheel tracks, rubbed dark and smooth, and a line of
// oil drips between them; stretches resurfaced at different times, with a joint across; cracks across, sealed;
// patches of newer asphalt with sealed edges where the road was dug up; and at its edges, outside the lines,
// pale dust, and a dark damp gutter at the kerb's foot.
// Concrete (kyConcrete): slabs six units square, each its own pour, dirt gathered along the joints, stains, and
// the curved marks tyres leave in turning. A pavement (kyPavers): small slabs. Iron (kyIron): a cover's studs.
// Paint (kyPaint): worn through in places to what is under it, its edges crisp (they are its geometry's).
const PAVED_GLSL = /* glsl */ `
#if defined( GROUND ) || defined( STATIC )
float kyHash( vec2 p ) {
  vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
  p3 += dot( p3, p3.yzx + 33.33 );
  return fract( ( p3.x + p3.y ) * p3.z );
}
float kyNoise( vec2 p ) {
  vec2 i = floor( p ), f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( kyHash( i ), kyHash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( kyHash( i + vec2( 0.0, 1.0 ) ), kyHash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}
// How much of a detail 'size' across is left where a pixel is 'gw' across.
float kySeen( float size, float gw ) { return 1.0 - smoothstep( size * 0.55, size * 1.3, gw ); }
// (And a detail weighed that way, not worked out at all where none of it would be left: the camera is the same
// distance from all of the ground, so the whole screen takes the same branch.)
#define KY_SEEN( size, gw, detail ) ( ( gw ) < ( size ) * 1.3 ? ( detail ) * kySeen( size, gw ) : 0.0 )
// (A thin line's strength: all of it while it is a pixel wide or more, less as it gets thinner than one.)
float kyThin( float width, float gw ) { return clamp( width / gw, 0.3, 1.0 ); }
vec3 kyPavers( vec3 base, vec2 gp, float gw ) {
  vec2 c = gp / 1.5, ci = floor( c ), cf = fract( c );
  float tone = 1.0 + KY_SEEN( 1.0, gw, ( kyHash( ci ) - 0.5 ) * 0.1 ) + ( texture2D( uNoise, gp / 31.0 ).g - 0.5 ) * 0.08;
  vec2 jd = ( 0.5 - abs( cf - 0.5 ) ) * 1.5;
  float joint = ( 1.0 - smoothstep( 0.035, 0.035 + gw, min( jd.x, jd.y ) ) ) * kyThin( 0.13, gw ) * kySeen( 0.7, gw );
  return base * tone * ( 1.0 - 0.24 * joint ) * ( 1.0 + KY_SEEN( 0.2, gw, ( kyNoise( gp * 5.0 ) - 0.5 ) * 0.06 ) );
}
#endif
#ifdef GROUND
vec3 kyAsphalt( vec3 base, vec2 gp, float gw, vec4 road, vec3 dust ) {
  float big = texture2D( uNoise, gp / 190.0 ).r - 0.5, mid = texture2D( uNoise, gp / 47.0 + 0.37 ).g - 0.5;
  float tone = 1.0 + big * 0.22 + mid * 0.13;
  float grain = KY_SEEN( 0.42, gw, ( kyNoise( gp * 2.4 ) - 0.5 ) * 0.2 );
  float chips = 0.0;
  #ifndef LEAN
  grain += KY_SEEN( 0.14, gw, ( kyNoise( gp * 7.1 + 11.0 ) - 0.5 ) * 0.17 );
  // (Pale chips of stone in it, and dark pits where one has come out.)
  chips = ( smoothstep( 0.78, 0.95, kyNoise( gp * 5.3 + 5.0 ) ) * 0.3 - smoothstep( 0.8, 0.96, kyNoise( gp * 4.1 + 19.0 ) ) * 0.2 ) * kySeen( 0.2, gw );
  #endif
  // (Old stains: oil dropped where something stood, in a few broad places.)
  tone *= 1.0 - smoothstep( 0.66, 0.9, texture2D( uNoise, gp / 29.0 + 0.71 ).g ) * smoothstep( 0.45, 0.7, texture2D( uNoise, gp / 140.0 + 0.3 ).r ) * 0.16;
  float cn = texture2D( uNoise, gp / 61.0 + 0.11 ).r, cm = texture2D( uNoise, gp / 230.0 + 0.5 ).g;
  float cd = abs( cn - 0.5 ) / max( fwidth( cn ), 1e-6 ) * gw;
  // (A crack runs a while and stops: never a long line wandering all over.)
  float seal = ( 1.0 - smoothstep( 0.055, 0.055 + gw, cd ) ) * smoothstep( 0.52, 0.62, cm ) * smoothstep( 0.42, 0.56, texture2D( uNoise, gp / 43.0 + 0.83 ).g ) * kyThin( 0.2, gw ) * 0.8;
  float rubbed = 0.0, dusty = 0.0;
  if ( road.x > 0.5 ) {
    float across, along;
    bool bendy = road.x > 2.5;
    if ( road.x < 1.5 ) { across = gp.y - road.y; along = gp.x; }
    else if ( ! bendy ) { across = gp.x - road.y; along = gp.y; }
    else { vec2 r = gp - road.yz; across = length( r ) - 6.0; along = atan( r.y, r.x ) * 6.0; }
    float fade = bendy ? 1.0 : smoothstep( road.z, road.z + 7.0, along ) * ( 1.0 - smoothstep( road.w - 7.0, road.w, along ) );
    // (How near the stretch's end at another road: where everything brakes, and waits, and pulls away.)
    float braking = bendy ? 0.0 : max( 1.0 - smoothstep( 4.0, 34.0, along - road.z ), 1.0 - smoothstep( 4.0, 34.0, road.w - along ) );
    float e = abs( across ), seed = road.y * 0.37 + road.x * 5.1;
    float inLanes = 1.0 - smoothstep( 5.0, 5.2, e );
    // Each lane: its two wheel tracks, rubbed dark, and the oil between them, in drips.
    float la = abs( e - 3.0 );
    float streak = texture2D( uNoise, vec2( along / 53.0, across / 11.0 + seed ) ).g;
    float wheel = exp( - ( la - 1.08 ) * ( la - 1.08 ) / 0.26 ) * inLanes;
    float drips = smoothstep( 0.3, 0.62, texture2D( uNoise, vec2( along / 31.0 + 0.5, seed ) ).r ) * ( 0.55 + 0.45 * kyNoise( vec2( along * 0.9, across * 2.3 ) ) );
    float oil = exp( - la * la / 0.12 ) * ( drips + braking * 0.8 );
    tone *= 1.0 - fade * ( wheel * ( 0.17 + 0.13 * streak + 0.1 * braking ) + oil * 0.2 );
    // (The lane's middle and the road's crown, where no wheel runs: paler, the stone showing.)
    tone *= 1.0 + fade * inLanes * 0.05 * ( 1.0 - wheel );
    rubbed = fade * wheel * 0.8;
    // Stretches laid at different times, a joint across where one meets the next.
    float lay = along / 97.0 + seed, layAt = ( 0.5 - abs( fract( lay ) - 0.5 ) ) * 97.0;
    tone *= 1.0 + fade * ( kyHash( vec2( floor( lay ), seed ) ) - 0.5 ) * 0.17;
    seal = max( seal, ( 1.0 - smoothstep( 0.07, 0.07 + gw, layAt ) ) * fade * 0.8 * kyThin( 0.2, gw ) );
    // (And the joint along the road's middle, where the two lanes were laid.)
    seal = max( seal, ( 1.0 - smoothstep( 0.05, 0.05 + gw, e ) ) * fade * 0.6 * kyThin( 0.14, gw ) * step( road.x, 2.5 ) );
    // Cracks across, sealed: right across, or one lane's only.
    float seg = along / 23.0 + seed * 3.0, si = floor( seg ), sh = kyHash( vec2( si, seed + 1.0 ) );
    float wander = ( texture2D( uNoise, vec2( across / 14.0, si * 0.173 ) ).g - 0.5 ) * 1.6;
    float jd = abs( ( fract( seg ) - 0.25 - 0.5 * sh ) * 23.0 + wander );
    float lanes = fract( sh * 7.3 ) < 0.5 ? 1.0 : step( 0.0, across * ( fract( sh * 3.1 ) - 0.5 ) );
    float cross = ( 1.0 - smoothstep( 0.08, 0.08 + gw, jd ) ) * step( 0.35, fract( sh * 13.7 ) ) * lanes * inLanes * kyThin( 0.24, gw );
    seal = max( seal, cross * fade );
    if ( ! bendy ) {
      // A patch of newer, darker asphalt in one lane, its edges sealed.
      float pc = along / 59.0 + seed * 1.7, pk = floor( pc ), ph = kyHash( vec2( pk, seed + 7.0 ) );
      if ( ph < 0.7 ) {
        float ph2 = fract( ph * 91.7 ), ph3 = fract( ph * 37.3 );
        float side = ph2 < 0.5 ? -1.0 : 1.0;
        vec2 hs = vec2( 2.4 + 5.0 * ph3, 1.25 + 0.5 * fract( ph2 * 13.3 ) );
        vec2 d = abs( vec2( ( fract( pc ) - 0.5 ) * 59.0 - ( ph3 - 0.5 ) * 30.0, across - side * ( 2.85 + 0.3 * ph2 ) ) ) - hs;
        float sd = max( d.x, d.y );
        float inside = ( 1.0 - smoothstep( - gw * 0.5, gw * 0.5, sd ) ) * fade;
        float edge = ( 1.0 - smoothstep( 0.1, 0.1 + gw, abs( sd ) ) ) * fade * kyThin( 0.26, gw );
        tone = mix( tone, ( 1.0 + big * 0.14 ) * ( 0.7 + 0.2 * ph2 ), inside );
        rubbed = mix( rubbed, 0.45, inside );
        seal = max( seal * ( 1.0 - inside ), edge );
      }
      // A trench cut right across for a pipe, and filled: a dark band from kerb to kerb, a little on the slant.
      float tcx = along / 173.0 + seed * 2.3, th = kyHash( vec2( floor( tcx ), seed + 3.0 ) );
      if ( th < 0.8 ) {
        float td = abs( ( fract( tcx ) - 0.3 - 0.4 * th ) * 173.0 + across * ( th - 0.4 ) * 0.5 ) - ( 0.75 + 0.5 * fract( th * 17.0 ) );
        float within = fade * ( 1.0 - smoothstep( 5.55, 5.65, e ) );
        float inside = ( 1.0 - smoothstep( - gw * 0.5, gw * 0.5, td ) ) * within;
        float edge = ( 1.0 - smoothstep( 0.09, 0.09 + gw, abs( td ) ) ) * within * kyThin( 0.24, gw );
        tone = mix( tone, ( 1.0 + big * 0.14 ) * ( 0.74 + 0.12 * fract( th * 29.0 ) ), inside );
        rubbed = mix( rubbed, 0.45, inside );
        seal = max( seal * ( 1.0 - inside ), edge );
      }
    }
    // Outside the lines: pale dust, and the dark gutter at the kerb's foot (round a bend, on its outside only).
    float outer = bendy ? step( 0.0, across ) : 1.0;
    float wobble = ( texture2D( uNoise, vec2( along / 9.0, seed ) ).g - 0.5 ) * 0.7;
    float gutter = smoothstep( 5.58, 5.66, e ) * outer * fade;
    dusty = smoothstep( 4.75, 5.6, e + wobble ) * 0.55 * outer * fade * ( 1.0 - gutter );
    tone *= 1.0 - 0.3 * gutter;
  }
  vec3 c = base * tone * ( 1.0 + grain * ( 1.0 - 0.6 * rubbed ) + chips * ( 1.0 - rubbed ) );
  c *= 1.0 - 0.5 * seal;
  return mix( c, dust * 0.84, dusty );
}
vec3 kyConcrete( vec3 base, vec2 gp, float gw ) {
  vec2 c = gp / 6.0, ci = floor( c ), cf = fract( c );
  float sh = kyHash( ci );
  // (Each slab its own pour; one in a dozen newer and paler.)
  float tone = 1.0 + ( sh - 0.5 ) * 0.13 + step( 0.92, fract( sh * 17.3 ) ) * 0.07 + ( texture2D( uNoise, gp / 170.0 + 0.21 ).r - 0.5 ) * 0.12;
  vec2 jd2 = ( 0.5 - abs( cf - 0.5 ) ) * 6.0;
  float jd = min( jd2.x, jd2.y );
  // (Each joint a thin soft line a touch darker than the slab, some fainter than others: each run of it between
  // two crossings its own strength.)
  vec2 jl = floor( c + 0.5 );
  float sx = 0.45 + 0.55 * kyHash( vec2( jl.x, ci.y ) + 41.0 ), sy = 0.45 + 0.55 * kyHash( vec2( ci.x, jl.y ) + 77.0 );
  float joint = max( ( 1.0 - smoothstep( 0.03, 0.1 + gw, jd2.x ) ) * sx, ( 1.0 - smoothstep( 0.03, 0.1 + gw, jd2.y ) ) * sy ) * kyThin( 0.2, gw );
  float grime = exp( - jd / 0.45 ) * 0.045;
  float stain = smoothstep( 0.55, 0.9, texture2D( uNoise, gp / 37.0 + 0.63 ).g ) * 0.17 + smoothstep( 0.7, 0.95, texture2D( uNoise, gp / 11.0 ).r ) * 0.05;
  // (A crack across one slab in fourteen, from edge to edge, wandering.)
  float ck = fract( sh * 53.7 );
  vec2 cdir = normalize( vec2( fract( sh * 91.3 ) * 1.8 - 0.9, 1.0 ) );
  float crack = ( 1.0 - smoothstep( 0.05, 0.05 + gw, abs( dot( ( cf - 0.5 ) * 6.0, cdir ) + ( texture2D( uNoise, gp / 13.0 + sh ).g - 0.5 ) * 1.2 ) ) ) * step( ck, 0.07 ) * kyThin( 0.18, gw );
  // Tyre marks: two tracks round part of a circle, three to every sixty-four units square.
  float marks = 0.0;
  vec2 tc = floor( gp / 64.0 );
  for ( int i = 0; i < 3; i ++ ) {
    vec2 h = vec2( kyHash( tc + float( i ) * 7.3 + 1.0 ), kyHash( tc + float( i ) * 3.1 + 9.0 ) );
    vec2 r = gp - ( tc + 0.2 + 0.6 * h ) * 64.0;
    float R = 6.0 + 6.4 * fract( h.x * 13.7 );
    float part = smoothstep( 0.1, 0.6, sin( atan( r.y, r.x ) + 6.2832 * h.y ) );
    float d = abs( abs( length( r ) - R ) - 0.95 );
    marks = max( marks, ( 1.0 - smoothstep( 0.16, 0.34 + gw, d ) ) * part * ( 0.5 + 0.5 * kyNoise( gp * 0.9 ) ) );
  }
  float grain = KY_SEEN( 0.27, gw, ( kyNoise( gp * 3.7 ) - 0.5 ) * 0.1 );
  #ifndef LEAN
  grain += KY_SEEN( 0.09, gw, ( kyNoise( gp * 11.0 ) - 0.5 ) * 0.07 );
  #endif
  return base * tone * ( 1.0 + grain ) * ( 1.0 - grime ) * ( 1.0 - stain ) * ( 1.0 - 0.2 * joint ) * ( 1.0 - 0.3 * crack ) * ( 1.0 - 0.3 * marks );
}
// The open ground: never one flat colour, nor paper. Broad soft swells of tone; patches a little greener and
// others drier, warmer; a fine grain of soil and small stones (each fading out before it is finer than the
// pixels); faint paths worn where people walk. And where something has changed it (dressing.ts: worn, lush,
// baked with the shade at the foot of things): gravel and dust, trodden earth, weeds and grass tufts, beds of
// bushes and flowers. Each of those is thresholded against noise, so its edge is ragged, never a stamp's line.
vec3 kyEarth( vec2 gp, float gw, float worn, float lush ) {
  vec3 g = uAlbedo[ MAT_GROUND ];
  float n1 = texture2D( uNoise, gp / 260.0 ).r, n2 = texture2D( uNoise, gp / 70.0 ).g, n3 = texture2D( uNoise, gp / 23.0 + 0.41 ).r;
  float n = n1 * 0.62 + n2 * 0.38 - 0.5;
  g *= 1.0 + n * 0.12 + ( n3 - 0.5 ) * 0.045;
  // (Greener in broad patches, drier and warmer in others.)
  float green = smoothstep( 0.42, 0.78, texture2D( uNoise, gp / 150.0 + 0.17 ).g ) * ( 0.7 + 0.3 * n3 );
  float dry = smoothstep( 0.5, 0.82, texture2D( uNoise, gp / 110.0 + 0.63 ).r ) * ( 1.0 - green );
  g = mix( g, g * mix( vec3( 1.0 ), uAlbedo[ MAT_GRASS ] / max( uAlbedo[ MAT_GROUND ], vec3( 1e-4 ) ), 0.7 ), green * 0.28 );
  g = mix( g, uAlbedo[ MAT_SAND ] * ( 0.98 + 0.04 * n3 ), dry * 0.3 );
  // (A fine grain: soil and small stones.)
  float grain = KY_SEEN( 0.8, gw, ( kyNoise( gp * 1.3 ) - 0.5 ) * 0.05 ) + KY_SEEN( 0.24, gw, ( kyNoise( gp * 4.3 + 7.0 ) - 0.5 ) * 0.05 );
  #ifndef LEAN
  grain += KY_SEEN( 0.08, gw, ( kyNoise( gp * 12.0 + 3.0 ) - 0.5 ) * 0.04 );
  #endif
  g *= 1.0 + grain;
  // Faint paths where people walk: a thread of trodden ground winding across the open land, here and there.
  #ifndef LEAN
  float pn = texture2D( uNoise, gp / 97.0 + vec2( 0.53, 0.29 ) ).g;
  float pd = abs( pn - 0.5 ) / max( fwidth( pn ), 1e-6 ) * gw;
  float path = ( 1.0 - smoothstep( 0.2, 1.5 + gw, pd + ( kyNoise( gp * 0.6 ) - 0.5 ) * 0.6 ) ) * smoothstep( 0.56, 0.7, texture2D( uNoise, gp / 420.0 + 0.71 ).r ) * ( 1.0 - lush );
  path *= 0.6 + 0.4 * kyNoise( gp * 0.35 + 2.0 );
  g = mix( g, mix( g, uAlbedo[ MAT_SAND ], 0.6 ) * ( 1.0 + grain ), path * 0.3 );
  #endif
  // Worn ground: gravel and dust, its edge ragged; at its strongest, trodden earth (a cart's tracks).
  float wv = worn + ( texture2D( uNoise, gp / 9.0 + 0.3 ).g - 0.5 ) * 0.42 + ( kyNoise( gp * 0.6 ) - 0.5 ) * 0.22;
  float gravel = smoothstep( 0.22, 0.56, wv );
  float pebbles = KY_SEEN( 0.2, gw, ( kyNoise( gp * 5.7 + 2.0 ) - 0.5 ) * 0.16 ) + KY_SEEN( 0.5, gw, ( kyNoise( gp * 2.1 + 9.0 ) - 0.5 ) * 0.08 );
  // (Gravel and trodden earth never come out lighter than the ground they lie on: by day they are darker
  // anyway, and at night the palette's plaza and sand are lighter than its earth, which made worn patches glow.)
  const vec3 LUM = vec3( 0.2126, 0.7152, 0.0722 );
  float gl = dot( g, LUM );
  vec3 grit = mix( uAlbedo[ MAT_PLAZA ], uAlbedo[ MAT_SAND ], 0.08 + 0.14 * n3 );
  grit *= min( 1.0, gl * 0.97 / max( dot( grit, LUM ), 1e-4 ) ) * ( 1.02 + pebbles );
  g = mix( g, grit, gravel * 0.8 );
  float earth = smoothstep( 0.8, 0.97, worn + ( kyNoise( gp * 1.1 + 6.0 ) - 0.5 ) * 0.12 );
  vec3 soil = uAlbedo[ MAT_SOIL ] * min( 1.0, gl * 0.94 / max( dot( uAlbedo[ MAT_SOIL ], LUM ), 1e-4 ) );
  g = mix( g, soil * ( 0.94 + 0.1 * n3 + pebbles * 0.6 ), earth * 0.55 );
  // Grown over: grass tufts and weeds, and at their thickest, a bed of bushes with a few flowers in it.
  float lv = lush + ( texture2D( uNoise, gp / 7.0 + 0.77 ).r - 0.5 ) * 0.5 + ( kyNoise( gp * 0.9 + 5.0 ) - 0.5 ) * 0.3;
  float tufts = smoothstep( 0.3, 0.6, lv );
  float clump = kyNoise( gp * 1.6 + 1.0 );
  vec3 grass = mix( g, uAlbedo[ MAT_GRASS ], 0.75 ) * ( 0.9 + 0.16 * clump * kySeen( 0.5, gw ) + 0.08 * n3 );
  g = mix( g, grass, tufts * ( 0.5 + 0.4 * clump ) );
  float bed = smoothstep( 0.66, 0.84, lv );
  vec3 bush = mix( uAlbedo[ MAT_BUSH ], uAlbedo[ MAT_GRASS ], 0.35 + 0.4 * clump ) * ( 0.9 + 0.2 * kyNoise( gp * 1.4 + 3.0 ) );
  #ifndef LEAN
  float flower = KY_SEEN( 0.5, gw, smoothstep( 0.76, 0.9, kyNoise( gp * 2.6 + 11.0 ) ) );
  bush = mix( bush, uAlbedo[ MAT_FLOWER ], flower * 0.7 );
  #endif
  g = mix( g, bush, bed * 0.85 );
  return g;
}
vec3 kyIron( vec3 base, vec2 gp, float gw ) {
  vec2 f = abs( fract( gp * 2.5 ) - 0.5 );
  return base * mix( 1.0, 0.7 + 0.6 * step( 0.25, f.x ) * step( 0.25, f.y ), kySeen( 0.3, gw ) );
}
vec3 kyPaint( vec3 base, vec2 gp, float gw, vec3 under ) {
  float a = kyNoise( gp * 1.3 ), b = kyNoise( gp * 4.7 + 3.0 );
  float worn = smoothstep( 0.5, 0.8, a * 0.65 + b * 0.35 ) * kySeen( 0.3, gw );
  return mix( base, under * 1.25, worn * 0.4 ) * ( 0.95 + 0.07 * b * kySeen( 0.2, gw ) );
}
#endif
`;
// (A curved kerb's pieces, made as it is built: see kerbs.)
const kerbStrip: number[] = [];
const IDENTITY = new Matrix4();
const KERB_HALF = 0.35, KERB_TOP = 0.32;

interface Palette { albedo: Color[]; glow: Color[]; rough: number[]; spec: number[]; coat: number[] }
const paletteOf = (t: Theme): Palette => ({
  albedo: MATERIALS.map((m) => new Color(t.looks[m]?.albedo ?? '#ff00ff')),
  glow: MATERIALS.map((m) => { const l = t.looks[m]; return l?.glow ? new Color(l.glow).multiplyScalar(l.strength ?? 1) : new Color(0, 0, 0); }),
  rough: MATERIALS.map((m) => t.looks[m]?.rough ?? 0.8),
  spec: MATERIALS.map((m) => t.looks[m]?.spec ?? 1),
  coat: MATERIALS.map((m) => t.looks[m]?.coat ?? 0),
});

// A number from 0 to 1 that is always the same for the same seed and call (the world looks the same each visit).
function seeded(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

// A soft, lumpy cloud's shape (1 inside, fading to 0 at its edge), seen from above: a small texture, made once.
function cloudShape(): DataTexture {
  const n = 96, rand = seeded(7101), data = new Uint8Array(n * n);
  const lumps = Array.from({ length: 9 }, () => {
    const a = rand() * Math.PI * 2, d = rand() * 0.45;
    return { x: 0.5 + Math.cos(a) * d * 0.9, y: 0.5 + Math.sin(a) * d * 0.6, r: 0.13 + rand() * 0.12 };
  });
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = (i + 0.5) / n, y = (j + 0.5) / n;
    let v = 0;
    for (const l of lumps) v += Math.exp(-((x - l.x) ** 2 + (y - l.y) ** 2) / (l.r * l.r));
    // (Nothing at the texture's own edge, so a cloud never shows a square.)
    const edge = Math.min(x, 1 - x, y, 1 - y);
    v = Math.min(1, Math.max(0, (v - 0.35) / 0.9)) * Math.min(1, edge * 8);
    data[j * n + i] = Math.round(v * v * (3 - 2 * v) * 255);
  }
  const t = new DataTexture(data, n, n, RedFormat, UnsignedByteType);
  t.magFilter = t.minFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
}

// Gentle unevenness for the ground: two layers of smooth noise that tile, in a small texture made once.
function groundNoise(): DataTexture {
  const n = 128, data = new Uint8Array(n * n * 2);
  const layer = (cells: number, seed: number, channel: number) => {
    const rand = seeded(seed), g = Array.from({ length: cells * cells }, rand);
    const at = (i: number, j: number) => g[((j + cells) % cells) * cells + ((i + cells) % cells)];
    const s = (t: number) => t * t * (3 - 2 * t);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = (i / n) * cells, y = (j / n) * cells, x0 = Math.floor(x), y0 = Math.floor(y), fx = s(x - x0), fy = s(y - y0);
      const v = (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy;
      data[(j * n + i) * 2 + channel] = Math.round(v * 255);
    }
  };
  layer(6, 311, 0);
  layer(12, 977, 1);
  const t = new DataTexture(data, n, n, RGFormat, UnsignedByteType);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = t.minFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
}

// The soft shade on the ground round the foot of everything that stands on it, as a texture laid over the whole
// ground, made once: red for what is built, green for what grows (which the page's opening hides, its shade with
// it). Each footprint is stamped already soft, its shade fading out with the distance from its edge, the wider
// the taller it is; where two meet, the deeper wins. (Only the cells near something are touched, so it costs
// little however big the texture.) `rect` maps the world's (x, y) to the texture: (x0, y0, 1/span, 1/span).
// (A step at a time: a generator, yielding between them. See createWorld3D.)
// What stands still is kept by the graphics card, not twice over. A shape's numbers are needed only until the card
// has them; then they are let go, and the page does not hold a second copy of the whole world in its own memory
// (some 60 MB). Nothing reads them again: if the card loses the drawing, the world is built afresh
// (JourneyWorld.tsx). Its normals are kept as 16-bit numbers and its materials as bytes (the shaders read them as
// before, to within a hundred-thousandth: the picture is the same), which takes a fifth off what the card holds.
function letGo(this: { array: unknown }) { this.array = null; }
export function keptByCard(g: BufferGeometry): BufferGeometry {
  const n = g.getAttribute('normal') as BufferAttribute | undefined;
  if (n && n.array instanceof Float32Array) {
    const a = n.array, out = new Int16Array(a.length);
    for (let i = 0; i < a.length; i++) out[i] = Math.round(Math.max(-1, Math.min(1, a[i])) * 32767);
    g.setAttribute('normal', new BufferAttribute(out, 3, true));
  }
  const m = g.getAttribute('mat') as BufferAttribute | undefined;
  if (m && m.array instanceof Float32Array) {
    const a = m.array;
    let whole = true;
    for (let i = 0; i < a.length && whole; i++) whole = a[i] >= 0 && a[i] < 256 && a[i] === Math.round(a[i]);
    if (whole) g.setAttribute('mat', new BufferAttribute(Uint8Array.from(a), 1));
  }
  // (Its bounds, which three.js works out from the numbers when it first needs them, are worked out now.)
  if (!g.boundingSphere) g.computeBoundingSphere();
  if (!g.boundingBox) g.computeBoundingBox();
  for (const attr of Object.values(g.attributes)) (attr as BufferAttribute).onUpload(letGo);
  g.index?.onUpload(letGo);
  return g;
}

function* bakeGround(world: World, things: Map<Tag, Box[]>, loose: Box[], n: number): Generator<void, { tex: DataTexture; rect: Vector4 }, void> {
  const xs = world.ground.map((p) => p[0]), ys = world.ground.map((p) => p[1]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys);
  const span = Math.max(Math.max(...xs) - x0, Math.max(...ys) - y0);
  const cell = span / n;
  const data = new Uint8Array(n * n * 4);
  // A rectangle from (ax, ay) to (bx, by) (or, if `round`, a disc within it: 2 a circle, more a rounded square, a
  // superellipse of that power), its shade `v` (0..1) inside, fading to nothing `soft` units beyond its edge,
  // into `channel` (0 built, 1 grown; 2 and 3 how the ground is worn or grown over: dressing.ts). How it fades:
  // `fall` 0, as the square of the distance left; 1, smoothly (dressing); 2, as a contact shade does: deep right
  // at the foot, then a long soft tail.
  const stamp = (channel: number, ax: number, ay: number, bx: number, by: number, v: number, soft: number, round = 0, fall = 0) => {
    const cx = (ax + bx) / 2, cy = (ay + by) / 2, rr = (bx - ax) / 2;
    // (Never in the texture's outermost texels: past its edge, where the ground goes on, they are what is seen.)
    const i0 = Math.max(1, Math.floor((ax - soft - x0) / cell)), i1 = Math.min(n - 2, Math.ceil((bx + soft - x0) / cell));
    const j0 = Math.max(1, Math.floor((ay - soft - y0) / cell)), j1 = Math.min(n - 2, Math.ceil((by + soft - y0) / cell));
    const top = v * 255;
    for (let j = j0; j <= j1; j++) {
      const py = y0 + (j + 0.5) * cell;
      for (let i = i0; i <= i1; i++) {
        const px = x0 + (i + 0.5) * cell;
        let d: number;
        if (round) {
          const dx = Math.abs(px - cx), dy = Math.abs(py - cy);
          d = Math.max(0, (round === 2 ? Math.hypot(dx, dy) : (dx ** round + dy ** round) ** (1 / round)) - rr);
        }
        else { const dx = Math.max(ax - px, 0, px - bx), dy = Math.max(ay - py, 0, py - by); d = Math.sqrt(dx * dx + dy * dy); }
        if (d >= soft) continue;
        const t = 1 - d / soft;
        const k = (j * n + i) * 4 + channel;
        const val = top * (fall === 1 ? t * t * (3 - 2 * t) : fall === 2 ? 0.45 * t ** 6 + 0.55 * t ** 1.6 : t * t);
        if (data[k] < val) data[k] = val;
      }
    }
  };
  // What stands on the ground (not on a roof or a hill): the taller, the deeper and wider the shade at its foot.
  // And under what is held up over the ground, low (a canopy, an awning, a parked trailer): the shade of the
  // sky it takes, the deeper the lower it is.
  const foot = (b: Box) => {
    if (b.mat === 'beam') return;
    if (b.z > 0.3) {
      if (b.z < 8 && b.w * b.d > 6 && Math.min(b.w, b.d) > 1.5) stamp(b.nature ? 1 : 0, b.x + 0.4, b.y + 0.4, b.x + b.w - 0.4, b.y + b.d - 0.4, 0.34 * (1 - b.z / 8), 0.8 + b.z * 0.15);
      return;
    }
    // (Deep right at the wall's foot, then a long soft tail: the shade of the sky the wall takes.)
    const v = Math.min(1, 0.45 + b.h / 9), soft = Math.min(7, 2 + b.h * 0.18);
    stamp(b.nature ? 1 : 0, b.x, b.y, b.x + b.w, b.y + b.d, v, b.nature ? soft * 0.75 : soft, 0, b.nature ? 0 : 2);
  };
  const dressing: Stamp = (channel, ax, ay, bx, by, v, soft, round = 0) => stamp(channel, ax, ay, bx, by, v, soft, round, 1);
  for (const p of world.flats) dressFlat(p, dressing);
  yield;
  let made = 0;
  for (const [tag, boxes] of things) {
    if (++made % 64 === 0) yield;
    dress(tag, boxes, dressing);
    if (tag.kind === 'tree' || tag.kind === 'pine' || tag.kind === 'orchard') {
      // (Under a tree, the shade of its crown, soft and round.)
      if ((tag.z ?? 0) > 0.3) continue;
      const r = Math.max(...boxes.map((b) => Math.max(b.w, b.d))) * 0.5;
      stamp(1, tag.x - r * 0.45, tag.y - r * 0.45, tag.x + r * 0.45, tag.y + r * 0.45, 0.55, r * 0.75, 2);
    } else if (ROUND_FOOT[tag.kind]) {
      // (What is round in plan, round at its foot too: the world's model has it as square boxes.)
      for (const [cx, cy, r, v, soft, power] of ROUND_FOOT[tag.kind]!(tag, boxes)) stamp(boxes[0].nature ? 1 : 0, cx - r, cy - r, cx + r, cy + r, v, soft, power, boxes[0].nature ? 0 : 2);
    } else if (tag.kind === 'massif' || tag.kind === 'quarry') {
      // (A mountain rises out of the plain on its own rounded line, well inside its square ground, and is
      // grounded by its own slopes' shading and the sun's shadow: no stamp of its square footprint. Nor a pit's.)
      continue;
    } else boxes.forEach(foot);
  }
  yield;
  loose.forEach(foot);
  const tex = new DataTexture(data, n, n, RGBAFormat, UnsignedByteType);
  tex.magFilter = tex.minFilter = LinearFilter;
  tex.needsUpdate = true;
  // (Once the card has it, the page lets its own copy go.)
  tex.onUpdate = () => { (tex.image as { data: unknown }).data = null; };
  return { tex, rect: new Vector4(x0, y0, 1 / span, 1 / span) };
}

// The shade at the foot of what is round (its drawer draws it round, the world's model has it as boxes): discs,
// as (x, y, radius, shade, how soft, the shape's power: 2 a circle, more a rounded square). The balloon is up in
// the air, and has none.
const ROUND_FOOT: Partial<Record<Tag['kind'], (tag: Tag, boxes: Box[]) => [number, number, number, number, number, number][]>> = {
  // (models/landmarks.ts: bigtop, a rounded square of power 3.2, R = w / 2 - 1.6; its eave a little further out.)
  bigtop: (t) => { const w = t.w ?? 44; return [[t.x + w / 2, t.y + w / 2, w / 2 - 1.6, 0.95, 3.2, 3.2], [t.x + w / 2, t.y + w / 2, w / 2 - 0.9, 0.3, 2.4, 3.2]]; },
  // (Its platform, R 8.2, and under the canopy's rim, a unit further out, a lighter shade.)
  carousel: (t) => [[t.x, t.y, 8.2, 0.55, 2.2, 2], [t.x, t.y, 9.2, 0.25, 2.4, 2]],
  // (An island's mound, a rounded square of power 2.6 about its middle: models/landmarks.ts, islet.)
  islet: (t, b) => [[t.x, t.y, ((t.w ?? b[0].w) + (t.d ?? b[0].d)) / 4 + 0.6, 0.5, 2.2, 2.6]],
  silo: (_t, b) => b.slice(0, 1).map((s): [number, number, number, number, number, number] => [s.x + s.w / 2, s.y + s.d / 2, s.w / 2 + 0.75, 1, Math.min(7, 2 + s.h * 0.18), 2]),
  // (Four splayed legs on round feet, 5.4 out from the middle, and the tank's wide shade from overhead.)
  watertower: (t) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]): [number, number, number, number, number, number] => [t.x + sx * 5.4, t.y + sy * 5.4, 0.8, 0.7, 1.6, 2])
    .concat([[t.x, t.y, 6.0, 0.22, 4.5, 2]]),
};

// The kerbs along the roads: a low edge of pale stone just outside every edge of the asphalt, left open where
// another road or a yard meets it. (Roads are rectangles along x or y; an edge's kerb is what is left of it
// once every stretch with asphalt or a yard beyond it is taken out.) Round a curved piece of road (a bend's
// outside, a junction's corner) the kerb follows its curve (`kerb`), and the straight kerbs stop where it begins
// (`cut`); a curved kerb is laid in short straight pieces, `along`, from (ax, ay) to (bx, by).
function kerbs(flats: Patch[], rails: [number, number, number, number][], out: (x: number, y: number, w: number, d: number) => void, along: (line: [number, number][]) => void) {
  type R = [number, number, number, number];
  const bounds = (p: Patch): R => {
    const xs = p.points.map((q) => q[0]), ys = p.points.map((q) => q[1]);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  };
  const roads = flats.filter((p) => p.kind === 'asphalt' && p.points.length === 4 && !p.cut).map(bounds);
  const yards = flats.filter((p) => p.kind === 'plaza').map(bounds);
  const curved = flats.filter((p) => p.kind === 'asphalt' && p.cut);
  const cuts = curved.map((p) => p.cut!);
  // (Where a road crosses the railway, its kerbs stop either side of the line: the level crossing's deck is open.)
  const open = [...roads, ...yards, ...cuts, ...rails];
  const K = 0.7;
  roads.forEach((r, ri) => {
    // Each edge: the line it lies on, which way is out, and its run along the other axis.
    for (const [alongX, at, out1] of [[true, r[1], -1], [true, r[3], 1], [false, r[0], -1], [false, r[2], 1]] as const) {
      const lo = alongX ? r[0] : r[1], hi = alongX ? r[2] : r[3];
      let runs: [number, number][] = [[lo, hi]];
      // (What lies just beyond the edge, across its whole kerb.)
      const beyond = at + out1 * K * 0.5;
      open.forEach((o, oi) => {
        if (oi === ri) return;
        const [a0, b0, a1, b1] = alongX ? [o[1], o[0], o[3], o[2]] : [o[0], o[1], o[2], o[3]];
        if (!(beyond > a0 - 0.6 && beyond < a1 + 0.6)) return;
        runs = runs.flatMap(([s, e]): [number, number][] => (b1 <= s || b0 >= e ? [[s, e]] : [...(b0 > s ? [[s, b0] as [number, number]] : []), ...(b1 < e ? [[b1, e] as [number, number]] : [])]));
      });
      // (An end that meets a curved kerb is not carried round a corner.)
      const meets = (v: number) => cuts.some((c) => {
        const [a0, b0, a1, b1] = alongX ? [c[1], c[0], c[3], c[2]] : [c[0], c[1], c[2], c[3]];
        return beyond > a0 - 0.6 && beyond < a1 + 0.6 && v >= b0 - 0.01 && v <= b1 + 0.01;
      });
      for (const [s0, e0] of runs) {
        // (Round an outer corner, the kerb goes on to meet the other edge's.)
        const s = s0 === lo && !meets(s0) ? s0 - K : s0, e = e0 === hi && !meets(e0) ? e0 + K : e0;
        if (e - s < 1.2) continue;
        const across = out1 > 0 ? at : at - K;
        // (In pieces, so that each sits in its own tile of the world.)
        for (let p = s; p < e; p += 60) {
          const q = Math.min(e, p + 60);
          if (alongX) out(p, across, q - p, K); else out(across, p, K, q - p);
        }
      }
    }
  });
  // The curved kerbs, but not across a yard (where the yard meets the road, there is no kerb).
  // (Each unbroken run of it as one.)
  for (const p of curved) {
    const line = p.kerb ?? [];
    let run: [number, number][] = [];
    for (let i = 1; i < line.length; i++) {
      const [ax, ay] = line[i - 1], [bx, by] = line[i];
      const mx = (ax + bx) / 2, my = (ay + by) / 2;
      if (yards.some(([x0, y0, x1, y1]) => mx > x0 && mx < x1 && my > y0 && my < y1)) {
        if (run.length > 1) along(run);
        run = [];
        continue;
      }
      if (!run.length) run.push([ax, ay]);
      run.push([bx, by]);
    }
    if (run.length > 1) along(run);
  }
}

// three.js's own neutral tone mapping (as NeutralToneMapping), done by every surface as it is drawn, so the
// picture is stored in its final tones (post.ts) and one tone mapping serves day and night alike.
const TONE = /* glsl */`
vec3 kyTone( vec3 color ) {
  const float StartCompression = 0.8 - 0.04;
  const float Desaturation = 0.15;
  float x = min( color.r, min( color.g, color.b ) );
  float offset = x < 0.08 ? x - 6.25 * x * x : 0.04;
  color -= offset;
  float peak = max( color.r, max( color.g, color.b ) );
  if ( peak < StartCompression ) return color;
  float d = 1. - StartCompression;
  float newPeak = 1. - d * d / ( peak + d - StartCompression );
  color *= newPeak / peak;
  float g = 1. - 1. / ( Desaturation * ( peak - newPeak ) + 1. );
  return mix( color, vec3( newPeak ), g );
}`;

// (Decoding a thin shape's radius from its corner's second byte: geometry.ts.)
const THIN_GLSL = /* glsl */`
float thinRadius( float code, out bool rod ) {
  float c = code * 255.0;
  rod = c > 0.5 && c < 127.5;
  if ( c < 0.5 ) return 0.0;
  return ( c < 127.5 ? ( c - 1.0 ) / 126.0 : ( c - 128.0 ) / 127.0 ) * ${THIN.toFixed(3)};
}`;

//
// The world is built a little at a time (`slices`, lib/slices.ts: between the screen's frames, so that the page's
// own animation, the logo's intro, goes on smoothly meanwhile), or all at once without. Building takes a while
// either way: the promise is the world once it is built (null where the browser cannot draw in 3D).
export async function createWorld3D(canvas: HTMLCanvasElement, world: World, opts: { dark: boolean; lean: boolean; quality?: string; slices?: Slices; after?: Promise<void>; first?: (x: number, y: number) => boolean }): Promise<World3D | null> {
  const began = performance.now();
  const slices = opts.slices;
  // (Whether the world has been let go; how much of nature is in (setNature); and the rest of the world, made
  // once it is shown (see the tiles).)
  let gone = false, natureNow = 1;
  let rest = async () => {};
  // (A moment for the page, if this one is up.)
  const breathe = () => (slices?.due() ? slices.next() : undefined);
  // (Work done in steps, a generator's: a moment for the page between them, as it is due.)
  const stepped = async <T>(steps: Generator<void, T, void>): Promise<T> => {
    for (let r = steps.next(); ; r = steps.next()) {
      if (r.done) return r.value;
      await breathe();
    }
  };
  let renderer: WebGLRenderer;
  try {
    // (No anti-aliasing of the canvas's own: the picture is drawn, anti-aliased, into a layer of its own, post.ts.)
    renderer = new WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, powerPreference: 'high-performance', stencil: false });
  } catch {
    return null;
  }
  const lean = opts.lean;
  renderer.toneMapping = NoToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.shadowMap.autoUpdate = true;
  let asked: string | null = opts.quality ?? null;
  try { asked ??= new URLSearchParams(window.location.search).get('quality'); } catch { /* (no page) */ }
  const governor = new Governor(renderer.getContext(), { lean, want: asked });
  const post = new Post(renderer);

  const scene = new Scene();
  // (Its depth: no deeper than the world any screen shows, so that the depth buffer tells apart what lies a hair
  // over something else as finely as it can. A screen shows the ground from v = x + y of 0 to 2400 (water.ts:
  // SEEN): along the line of sight, from the world's origin, where the camera looks, 0 to about 1390 toward the
  // eye. DEPTH leaves room either way for what stands tall at the edges, and a wide margin.)
  const camera = new OrthographicCamera(-1, 1, 1, -1, DIST - DEPTH, DIST + DEPTH);
  camera.position.copy(TOWARD).multiplyScalar(DIST);
  camera.up.set(0, 1, 0);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();

  // — the light —
  // The sky the world mirrors, by theme: made when first needed (sky.ts).
  const sunDir = new Vector3(SUN.x, SUN.y, SUN.z);
  const skies: { day: Texture | null; night: Texture | null } = { day: null, night: null };
  let maker: ReturnType<typeof skyMaker> | null = null;
  const skyOf = (dark: boolean) => {
    const k = dark ? 'night' : 'day';
    if (!skies[k]) {
      maker ??= skyMaker(renderer);
      skies[k] = maker.make(THEMES[k].sky, dark ? new Vector3(-0.5, 0.55, 0.65) : sunDir);
      // (Once both are made, what made them is let go.)
      if (skies.day && skies.night) { maker.dispose(); maker = null; }
    }
    return skies[k];
  };
  const hemi = new HemisphereLight('#ffffff', '#e0d8c8', 1);
  scene.add(hemi);
  const sun = new DirectionalLight('#ffffff', 2);
  sun.castShadow = true;
  let MAP = governor.tier.map;
  sun.shadow.mapSize.set(MAP, MAP);
  // The shadow map is a depth map, but three.js gives it a full colour layer as well, as large again and never
  // read: this one has a layer of a single byte a pixel instead (a quarter of the size). Otherwise it is made as
  // three.js makes it (WebGLShadowMap: a depth texture compared as it is read, filtered).
  const shadowTarget = (w: number, h: number) => {
    const t = new WebGLRenderTarget(w, h, { format: RedFormat, type: UnsignedByteType, minFilter: NearestFilter, magFilter: NearestFilter, generateMipmaps: false, stencilBuffer: false });
    t.texture.name = 'sun.shadowMapColour';
    const d = new DepthTexture(w, h, UnsignedIntType);
    d.name = 'sun.shadowMap';
    d.format = DepthFormat;
    d.compareFunction = LessEqualCompare;
    d.minFilter = d.magFilter = LinearFilter;
    t.depthTexture = d;
    return t;
  };
  sun.shadow.map = shadowTarget(MAP, MAP);
  // (The spacing of the shadow's grid of samples, in its own pixels: see softShadows.)
  sun.shadow.radius = governor.tier.radius;
  // (Each point is tested a fiftieth of a unit nearer the sun than it is, over the shadow camera's depth (near 1 to
  // far 1600: see render): no more, or the ground just beside what stands on it would test as in front of its
  // foot and show a lit ring between the two. What keeps a surface from shading itself is the normal bias.)
  sun.shadow.bias = -0.02 / 1599;
  scene.add(sun, sun.target);
  // Programs made while the world is still being built, a part at a time as each is made (the standing world, the
  // ground and water), where the graphics card makes them on threads of its own (KHR_parallel_shader_compile): on
  // some computers (Chrome on Windows) each takes a good while, and by the time the world is built they are made,
  // or nearly. (Without those threads, asking would hold up the page: they are left for getReady.) As the picture
  // is drawn into post.main, which decides how a program writes its colour; and with the sky the world mirrors
  // already set (setTheme sets it again), which a surface's program depends on.
  const parallel = renderer.extensions.has('KHR_parallel_shader_compile');
  if (parallel) scene.environment = skyOf(opts.dark);
  const early = (o: Object3D) => {
    if (!parallel || !post.main) return;
    const was = renderer.getRenderTarget();
    renderer.setRenderTarget(post.main);
    void renderer.compileAsync(o, camera, scene).catch(() => undefined);
    renderer.setRenderTarget(was);
  };

  // — the palette, shared by every surface —
  const day = paletteOf(THEMES.day), night = paletteOf(THEMES.night);
  const clouds = Array.from({ length: CLOUD_SLOTS }, () => new Vector4(0, 0, 0, 0));
  const shared = {
    uAlbedo: { value: day.albedo.map((c) => c.clone()) },
    uGlow: { value: day.glow.map((c) => c.clone()) },
    uRough: { value: [...day.rough] },
    uSpec: { value: [...day.spec] },
    uCoat: { value: [...day.coat] },
    uAo: { value: new Vector2(0.62, 3.2) },
    uAoK: { value: 0.6 },
    uCloud: { value: clouds },
    // (Each junction with traffic lights: where it is, and how far each lamp of its two ways is lit: see signals.)
    uSigAt: { value: SIGNAL_JUNCTIONS.map((j) => new Vector2(j.x, j.y)) },
    uSigOn: { value: SIGNAL_JUNCTIONS.flatMap(() => [new Vector3(0, 0, 1), new Vector3(1, 0, 0)]) },
    uCloudShade: { value: 0 },
    uCloudMap: { value: cloudShape() },
    uExposure: { value: 1 },
    // A mountain's light in its shade (MAT_ALP): the sky's and the sunlit ground's light filling it, and the least
    // share of the sun its own shadow leaves it (so its shaded side keeps its form and colour, never black).
    uAlpFill: { value: new Vector4(0.14, 0.16, 0.19, 0.4) },
    // The shadow's quality (quality.ts): the grid's reads on a side, whether its edge widens with distance, a
    // shadow pixel in world units, and the shadow's depth to a world unit; and the edge's widths (palette.ts).
    uShadowQ: { value: new Vector4(4, 1, 0.2, 1 / 1599) },
    uPenumbra: { value: new Vector3(0.12, 7, 0.075) },
    // How wide a thin rod is drawn at the least (world units): about a pixel and a third.
    uMinRod: { value: 0 },
  };
  // The ground's own: its shade round what stands on it, its unevenness, and how much of nature is shown.
  const groundShared = {
    uAoMap: { value: null as DataTexture | null },
    uAoRect: { value: new Vector4() },
    uNoise: { value: groundNoise() },
    uContact: { value: new Vector2(0.5, 0.4) },
    uNature: { value: 1 },
  };
  // (Material numbers the shaders single out, by name, so that the palette's order can grow.)
  const defines = (['glass', 'window', 'wheat', 'soil', 'pasture', 'grass', 'hill', 'asphalt', 'tarmac2', 'lane', 'ground', 'plaza', 'sand', 'solar', 'wear', 'pave', 'iron', 'paint2', 'kerb', 'sig1r', 'bush', 'flower', 'alp', 'alp2', 'talus', 'crag', 'firn', 'snow'] as const)
    .map((k) => `#define MAT_${k.toUpperCase()} ${M[k]}`).join('\n');
  // The sun's shadow, sampled on a grid (4 by 4, or 3 by 3), each sample filtered by the graphics card: a soft
  // edge with no grain, the same at every pixel. (three.js's own turns its few samples about at random from
  // pixel to pixel, which shows as a fine noise in a wide soft edge.) In the higher tiers the edge widens with
  // how far off what casts it is, as a real shadow's does (sharp at a wall's foot, soft at the far end of a
  // crane's): first a search, five reads at two depths, for whether what shades the point is near it or well
  // above it, then the grid spread to match. Every read is at a fixed place: nothing shimmers or crawls.
  const softShadows = ShaderChunk.shadowmap_pars_fragment.replace(
    /float phi = interleavedGradientNoise\( gl_FragCoord\.xy \) \* PI2;[\s\S]*?\) \* 0\.2;/,
    `int taps = int( uShadowQ.x + 0.5 );
				float spacing = shadowRadius;
				if ( uShadowQ.y > 0.001 ) {
					float far = uShadowQ.w * uPenumbra.y;
					float inShade = 0.0, beyond = 0.0;
					for ( int i = 0; i < 5; i ++ ) {
						vec2 o = i == 0 ? vec2( 0.0 ) : vec2( i < 3 ? -3.5 : 3.5, i == 1 || i == 3 ? -3.5 : 3.5 );
						vec2 at = shadowCoord.xy + o * texelSize;
						inShade += 1.0 - texture( shadowMap, vec3( at, shadowCoord.z ) );
						beyond += 1.0 - texture( shadowMap, vec3( at, shadowCoord.z - far ) );
					}
					// (How far off, along the sun's rays: near if all of it is within reach, far if all is beyond.)
					float off = uPenumbra.y * mix( 0.3, 1.7, inShade > 0.01 ? beyond / inShade : 0.0 );
					float wide = ( uPenumbra.x + off * uPenumbra.z ) / uShadowQ.z;
					// (Faded in and out over a moment as the tier changes: never switched from one frame to the next.)
					spacing = mix( shadowRadius, clamp( wide / float( taps ), shadowRadius, 2.3 ), uShadowQ.y );
				}
				radius = spacing * texelSize;
				shadow = 0.0;
				for ( int i = 0; i < 4; i ++ ) {
					if ( i >= taps ) break;
					for ( int j = 0; j < 4; j ++ ) {
						if ( j >= taps ) break;
						vec2 o = ( vec2( float( i ), float( j ) ) - 0.5 * float( taps - 1 ) ) * radius;
						shadow += texture( shadowMap, vec3( shadowCoord.xy + o, shadowCoord.z ) );
					}
				}
				shadow /= float( taps * taps );`,
  );

  const surfaces: MeshStandardMaterial[] = [];
  const glowMats: MeshBasicMaterial[] = [];
  type Surface = MeshStandardMaterial & { userData: { fade: { value: number } } };
  // Every surface of the world: its colour, roughness and glow looked up in the palette by its material's number.
  // `ground`: the ground and what lies on it (its shade, unevenness, a field's rows); `see`: smoke, soft at its
  // edges; `static`: the standing world, with its corners' baked shade and its thin rods widened to be seen
  // (geometry.ts, ao.ts); `mover`: what moves, its paint under a clear lacquer.
  type Kind = 'solid' | 'ground' | 'see' | 'static' | 'mover';
  const surface = (fade = 1, kind: Kind = 'solid'): Surface => {
    const m = new MeshStandardMaterial({ roughness: 1, metalness: 0 }) as Surface;
    m.userData.fade = { value: fade };
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, shared, { uFade: m.userData.fade }, kind === 'ground' ? groundShared : kind === 'static' ? { uNoise: groundShared.uNoise } : {});
      // (The ground is always drawn with the lean tier's detail, on every tier: its finest grain, worn paths and
      // flowers cost a large part of every pixel of it and are barely seen from the page's distance.)
      const head = `${defines}\n#define CLOUD_SLOTS ${CLOUD_SLOTS}\n${kind === 'ground' ? '#define GROUND\n' : ''}${kind === 'see' ? '#define SEE\n' : ''}${kind === 'static' ? '#define STATIC\n' : ''}${kind === 'mover' ? '#define COAT\n' : ''}${lean || kind === 'ground' ? '#define LEAN\n' : ''}${kind === 'ground' && (sh as unknown as { envMapMaxLod?: number | null }).envMapMaxLod != null ? `#define KY_ENV_LOD ${(sh as unknown as { envMapMaxLod: number }).envMapMaxLod}.0\n` : ''}#define SIGNAL_COUNT ${Math.max(1, SIGNAL_JUNCTIONS.length)}\n`;
      sh.vertexShader = `${head}attribute float mat;\nvarying float vMat;\nvarying vec3 vWorld;\nvarying vec3 vNormalW;\n#ifdef GROUND\nattribute float row;\nvarying float vRow;\nattribute vec4 road;\nvarying vec4 vRoad;\n#ifdef KY_ENV_LOD\nuniform samplerCube envMap;\nuniform mat3 envMapRotation;\nuniform float envMapIntensity;\nuniform float uRough[${MATERIAL_COUNT}];\nvarying vec3 vIblIrr;\nvarying vec3 vIblRad;\n#endif\n#endif\n#ifdef STATIC\nattribute vec2 aothin;\nattribute vec2 meadow;\nvarying vec2 vMeadow;\nvarying float vCorner;\nuniform float uMinRod;\n${THIN_GLSL}\n#endif\n${sh.vertexShader}`.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
  #ifdef STATIC
  {
    // A thin rod is drawn at least about a pixel and a third wide (it is open at its ends: geometry.ts).
    bool rod;
    float r = thinRadius( aothin.y, rod );
    if ( rod ) transformed += objectNormal * max( 0.0, uMinRod - r );
  }
  #endif`,
      ).replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
  vMat = mat;
  vWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
  vNormalW = normalize( ( modelMatrix * vec4( objectNormal, 0.0 ) ).xyz );
  #ifdef GROUND
  vRow = row;
  vRoad = road;
  #ifdef KY_ENV_LOD
  {
    // The light the sky gives the ground (three's image-based lighting, as lights_fragment_maps works it out),
    // worked out at its corners, not at every pixel: the ground is flat, every point of it facing up, and the
    // camera looks at all of it from the same direction, so it is the same everywhere for a material.
    vec3 n = normalize( normalMatrix * objectNormal );
    vec3 v = isOrthographic ? vec3( 0.0, 0.0, 1.0 ) : normalize( - mvPosition.xyz );
    float r = min( max( uRough[ int( mat + 0.5 ) ], 0.0525 ), 1.0 );
    vIblIrr = PI * textureLod( envMap, envMapRotation * transformNormalByInverseViewMatrix( n, viewMatrix ), KY_ENV_LOD ).rgb * envMapIntensity;
    vec3 rv = transformDirectionByInverseViewMatrix( normalize( mix( reflect( - v, n ), n, pow4( r ) ) ), viewMatrix );
    vIblRad = textureLod( envMap, envMapRotation * rv, KY_ENV_LOD * r * ( 2.0 - r ) ).rgb * envMapIntensity;
  }
  #endif
  #endif
  #ifdef STATIC
  vCorner = aothin.x;
  vMeadow = meadow;
  #endif`,
      ).replace(
        '#include <shadowmap_vertex>',
        `#include <shadowmap_vertex>
  #if defined( STATIC ) && defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
  // (A mountain looks up for its shadow from a little off its surface: its long, gentle slopes, nearly along the
  // sun's rays on their far side, would otherwise shade themselves in the shadow's wide soft edge, a grey skirt
  // round a foot the sun in fact reaches. Where its foot fades into the plain it looks as the plain does, so the
  // two take the same shadow where they meet.)
  if ( int( mat + 0.5 ) == MAT_ALP ) {
    vec3 nb = normalize( mix( shadowWorldNormal, vec3( 0.0, 1.0, 0.0 ), meadow.y ) );
    vDirectionalShadowCoord[ 0 ] = directionalShadowMatrix[ 0 ] * ( worldPosition + vec4( nb * ( directionalLightShadows[ 0 ].shadowNormalBias + 0.7 * ( 1.0 - meadow.y ) ), 0.0 ) );
  }
  #endif`,
      );
      sh.fragmentShader = `${head}uniform vec3 uAlbedo[${MATERIAL_COUNT}];
uniform vec3 uGlow[${MATERIAL_COUNT}];
uniform float uRough[${MATERIAL_COUNT}];
uniform float uSpec[${MATERIAL_COUNT}];
uniform float uCoat[${MATERIAL_COUNT}];
uniform vec2 uAo;
uniform float uAoK;
uniform float uFade;
uniform float uExposure;
uniform vec4 uAlpFill;
uniform vec4 uShadowQ;
uniform vec3 uPenumbra;
uniform vec4 uCloud[ CLOUD_SLOTS ];
uniform float uCloudShade;
uniform sampler2D uCloudMap;
varying float vMat;
varying vec3 vWorld;
varying vec3 vNormalW;
#ifdef STATIC
varying float vCorner;
varying vec2 vMeadow;
uniform sampler2D uNoise;
uniform vec2 uSigAt[ SIGNAL_COUNT ];
uniform vec3 uSigOn[ SIGNAL_COUNT * 2 ];
#endif
#ifdef GROUND
#ifdef KY_ENV_LOD
varying vec3 vIblIrr;
varying vec3 vIblRad;
#endif
uniform sampler2D uAoMap;
uniform vec4 uAoRect;
uniform sampler2D uNoise;
uniform vec2 uContact;
uniform float uNature;
varying float vRow;
varying vec4 vRoad;
#endif
${PAVED_GLSL}
${TONE}
// How much of the sun reaches a point for the clouds overhead (1: all of it).
float cloudLight( vec2 p ) {
  float c = 0.0;
  for ( int i = 0; i < CLOUD_SLOTS; i ++ ) {
    vec4 k = uCloud[ i ];
    if ( k.z == 0.0 ) continue;
    vec2 uv = ( p - k.xy ) / k.zw * 0.5 + 0.5;
    if ( uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0 ) c = max( c, texture2D( uCloudMap, uv ).r );
  }
  return 1.0 - uCloudShade * c;
}
${sh.fragmentShader}`
        .replace('#include <shadowmap_pars_fragment>', softShadows)
        .replace('#include <color_fragment>', `#include <color_fragment>
  int mi = int( vMat + 0.5 );
  // (A thing's own little difference from its material's colour rides on the number as a fraction: geometry.ts.)
  diffuseColor.rgb *= uAlbedo[ mi ] * ( 1.0 + ( vMat - float( mi ) ) * 0.1 );
  // (How far a mountain's foot has faded into the plain: there it is lit as the plain is, see below.)
  float plainK = 0.0;
  #ifdef STATIC
  if ( mi == MAT_ALP ) plainK = vMeadow.y;
  #endif
  // (Walls are a little darker near the ground, as where light cannot reach under a wall's foot.)
  float footShade = mix( uAo.x, 1.0, smoothstep( 0.0, uAo.y, vWorld.y ) );
  diffuseColor.rgb *= mix( 1.0, footShade, ( 1.0 - abs( vNormalW.y ) ) * ( 1.0 - plainK ) );
  float groundShade = 1.0;
  // (How far a traffic light's lamp is lit: 1 for everything else.)
  float lit = 1.0;
  #ifdef STATIC
  // A traffic light's lamp: lit as its junction has it, for its way across (the six lamps' materials follow one
  // another: red, amber, green for the roads along x, then for those along y); a dark lens when it is out.
  if ( mi >= MAT_SIG1R && mi < MAT_SIG1R + 6 ) {
    int k = mi - MAT_SIG1R;
    lit = 0.0;
    for ( int j = 0; j < SIGNAL_COUNT; j ++ ) {
      vec2 d = abs( vWorld.xz - uSigAt[ j ] );
      if ( max( d.x, d.y ) < 32.0 ) {
        vec3 on = uSigOn[ j * 2 + ( k < 3 ? 0 : 1 ) ];
        int l = k < 3 ? k : k - 3;
        lit = l == 0 ? on.x : l == 1 ? on.y : on.z;
      }
    }
    diffuseColor.rgb *= 0.1 + 0.9 * lit;
  }
  // The shade baked into the corners and creases (ao.ts).
  groundShade = mix( 1.0 - vCorner * uAoK, 1.0, plainK );
  // (A boulder on a mountain: the world's boxes there are the mountain's tiers, blocks over its slopes; only a
  // little of their shade.)
  if ( mi == MAT_CRAG ) groundShade = 1.0 - 0.25 * vCorner * uAoK;
  // A kerb is laid in stones, a joint between them every three units along it (which way it runs rides on its
  // material's number, as a thing's own tone does: see kerbs), and a pavement in slabs.
  if ( mi == MAT_KERB || mi == MAT_PAVE ) {
    vec2 gp = vWorld.xz;
    float gw = max( fwidth( gp.x ), fwidth( gp.y ) );
    if ( mi == MAT_PAVE ) { if ( vNormalW.y > 0.5 ) diffuseColor.rgb = kyPavers( diffuseColor.rgb, gp, gw ); }
    else {
      float kf = vMat - float( mi );
      diffuseColor.rgb /= 1.0 + kf * 0.1;
      if ( abs( kf ) > 0.1 ) {
        float a = ( kf > 0.0 ? gp.x : gp.y ) / 3.0;
        float d = ( 0.5 - abs( fract( a ) - 0.5 ) ) * 3.0;
        float j = ( 1.0 - smoothstep( 0.03, 0.03 + gw, d ) ) * clamp( 0.12 / gw, 0.25, 1.0 );
        diffuseColor.rgb *= ( 1.0 - 0.3 * j ) * ( 0.965 + 0.07 * kyHash( vec2( floor( a ), kf > 0.0 ? floor( gp.y ) : floor( gp.x ) ) ) );
      }
    }
  }
  // A mountain (models/nature.ts): one smooth surface whose colour is worked out here, for each pixel, from
  // smooth measures: how high it is (vMeadow.x), how steep (its normal), whether it lies in a hollow or on a ridge
  // (its tone: + hollow), broad patterns over it and finer ones that break up every edge (those fading out where
  // they would be finer than the pixels, so nothing shimmers as the camera moves). Meadow in two greens, the
  // deeper one in broad soft patches and up the gullies; where it is steep and high, the grass thins over stones
  // and rock shows, a warm light grey, more of it on the ridges; near the top, snow lies in the hollows and on
  // what is not too steep, old snow round its edge. Every change a soft, broken blend, never a line. And at its
  // foot it fades into the plain's own colour, as the ground has it (the same faint patches), so no rim shows.
  if ( mi == MAT_ALP ) {
    vec2 gp = vWorld.xz;
    float gw = max( fwidth( gp.x ), fwidth( gp.y ) );
    float up = vMeadow.x;
    float cav = clamp( ( vMat - float( mi ) ) / 0.45, -1.0, 1.0 );
    float steep = 1.0 - clamp( normalize( vNormalW ).y, 0.0, 1.0 );
    float b1 = texture2D( uNoise, gp / 190.0 + 0.21 ).r - 0.5;
    float b2 = texture2D( uNoise, gp / 95.0 + 0.57 ).g - 0.5;
    float f1 = ( kyNoise( gp * 0.42 + 1.3 ) - 0.5 ) * kySeen( 2.4, gw );
    float f2 = ( kyNoise( gp * 1.25 + 7.1 ) - 0.5 ) * kySeen( 0.8, gw );
    float brk = b2 * 0.7 + f1 * 0.55 + f2 * 0.3;
    float rk = steep * 2.0 + up * 0.55 - cav * 0.32 + b1 * 0.5 + brk * 0.4 - 1.3;
    float talus = smoothstep( -0.3, -0.02, rk ), rock = smoothstep( -0.1, 0.22, rk );
    float sn = up * 1.3 + cav * 0.35 - steep * 0.75 + b1 * 0.2 + brk * 0.28 - 0.98;
    float firn = smoothstep( -0.1, 0.0, sn ), snow = smoothstep( -0.025, 0.07, sn );
    float deep = smoothstep( -0.2, 0.3, b1 * 1.3 + b2 * 0.5 + up * 0.3 + cav * 0.3 - 0.12 );
    vec3 col = mix( uAlbedo[ MAT_ALP ], uAlbedo[ MAT_ALP2 ], deep ) * ( 1.0 + f1 * 0.07 + f2 * 0.05 );
    col = mix( col, uAlbedo[ MAT_TALUS ] * ( 1.0 + f2 * 0.08 ), talus );
    col = mix( col, uAlbedo[ MAT_CRAG ] * ( 1.0 + brk * 0.16 - cav * 0.05 ), rock );
    col = mix( col, uAlbedo[ MAT_FIRN ], firn );
    col = mix( col, uAlbedo[ MAT_SNOW ], snow );
    float n = texture2D( uNoise, vWorld.xz / 260.0 ).r * 0.62 + texture2D( uNoise, vWorld.xz / 70.0 ).g * 0.38 - 0.5;
    vec3 plain = uAlbedo[ MAT_GROUND ] * ( 1.0 + n * 0.09 ) * mix( vec3( 1.0 ), vec3( 1.012, 1.006, 0.985 ), clamp( n * 2.0 + 0.5, 0.0, 1.0 ) );
    diffuseColor.rgb = mix( col, plain, vMeadow.y );
    // (Its own shade: a little in its hollows, none from the world's boxes, whose blocks its tiers are.)
    groundShade = 1.0 - 0.16 * max( cav, 0.0 ) * ( 1.0 - plainK );
  }
  #endif
  #ifdef GROUND
  {
    // (The shade at the foot of what stands here, and how the ground is worn or grown over round it.)
    vec4 occ = texture2D( uAoMap, ( vWorld.xz - uAoRect.xy ) * uAoRect.zw );
    // The ground is never quite one colour: broad, faint patches, stronger on grass and fields.
    float n = texture2D( uNoise, vWorld.xz / 260.0 ).r * 0.62 + texture2D( uNoise, vWorld.xz / 70.0 ).g * 0.38 - 0.5;
    bool paved = mi == MAT_ASPHALT || mi == MAT_WEAR || mi == MAT_PLAZA || mi == MAT_PAVE || mi == MAT_IRON || mi == MAT_LANE || mi == MAT_PAINT2;
    float vary = mi == MAT_PASTURE || mi == MAT_GRASS ? 0.16 : mi == MAT_WHEAT || mi == MAT_SOIL ? 0.1 : mi == MAT_GROUND ? 0.0 : paved ? 0.0 : 0.05;
    diffuseColor.rgb *= 1.0 + n * vary;
    // (Grass greener in places and drier in others; the open ground, a calm pale stone, barely warmer here and there.)
    if ( mi == MAT_PASTURE || mi == MAT_GRASS ) diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( 1.04, 1.02, 0.9 ), clamp( n * 2.0 + 0.5, 0.0, 1.0 ) );
    else if ( mi == MAT_GROUND ) diffuseColor.rgb = kyEarth( vWorld.xz, max( fwidth( vWorld.x ), fwidth( vWorld.z ) ), occ.b, occ.a );
    // What is paved: a road's asphalt and its wear, a yard's concrete, a pavement, iron covers, paint (PAVED_GLSL).
    if ( paved ) {
      vec2 gp = vWorld.xz;
      float gw = max( fwidth( gp.x ), fwidth( gp.y ) );
      if ( mi == MAT_ASPHALT || mi == MAT_WEAR ) diffuseColor.rgb = kyAsphalt( diffuseColor.rgb, gp, gw, mi == MAT_WEAR ? vRoad : vec4( 0.0 ), uAlbedo[ MAT_SAND ] );
      else if ( mi == MAT_PLAZA ) diffuseColor.rgb = kyConcrete( diffuseColor.rgb, gp, gw );
      else if ( mi == MAT_PAVE ) diffuseColor.rgb = kyPavers( diffuseColor.rgb, gp, gw );
      else if ( mi == MAT_IRON ) diffuseColor.rgb = kyIron( diffuseColor.rgb, gp, gw );
      else diffuseColor.rgb = kyPaint( diffuseColor.rgb, gp, gw, uAlbedo[ MAT_ASPHALT ] );
    }
    // A yard or a lawn feathers into the open ground along its open edges (vRow: 16 and those edges' bits;
    // vRoad: its rectangle): its last slabs broken up into a gravel verge, dust over them, the grass thinning
    // out into tufts, along a ragged line that never runs straight; and at its very edge it is the ground itself,
    // as the ground beyond has it (the same gravel and tufts, dressing.ts), so no edge shows at all.
    if ( vRow > 15.5 ) {
      float bits = vRow - 16.0;
      vec2 gp = vWorld.xz;
      vec4 r = vRoad;
      float d = 1e4;
      if ( mod( bits, 2.0 ) > 0.5 ) d = min( d, gp.x - r.x );
      if ( mod( floor( bits / 2.0 ), 2.0 ) > 0.5 ) d = min( d, r.z - gp.x );
      if ( mod( floor( bits / 4.0 ), 2.0 ) > 0.5 ) d = min( d, gp.y - r.y );
      if ( bits > 7.5 ) d = min( d, r.w - gp.y );
      float margin = clamp( min( r.z - r.x, r.w - r.y ) * 0.2, 0.5, mi == MAT_PLAZA ? 4.5 : 3.5 );
      if ( d < margin * 2.2 ) {
        float gw = max( fwidth( gp.x ), fwidth( gp.y ) );
        float wob = ( texture2D( uNoise, gp / 13.0 + 0.3 ).g - 0.5 ) * margin * 0.9 + ( kyNoise( gp * 0.28 + 4.0 ) - 0.5 ) * margin * 0.5;
        // (A yard's last slabs: some whole, some broken off, each slab its own.)
        if ( mi == MAT_PLAZA ) wob += ( kyHash( floor( gp / 6.0 ) ) - 0.5 ) * margin * 0.25 * ( 1.0 - smoothstep( 0.0, 6.0, d ) );
        float keep = smoothstep( 0.3, 0.75, ( d + wob ) / margin ) * smoothstep( 0.0, margin * 0.35, d );
        vec3 earth = kyEarth( gp, gw, occ.b, occ.a );
        // (Dust over the slabs near the edge; the lawn thinning toward it.)
        float near = 1.0 - smoothstep( 0.0, margin * 2.0, d + wob * 0.6 );
        if ( mi == MAT_PLAZA ) diffuseColor.rgb = mix( diffuseColor.rgb, mix( uAlbedo[ MAT_SAND ], uAlbedo[ MAT_PLAZA ], 0.85 ) * 1.03, near * 0.45 );
        else diffuseColor.rgb = mix( diffuseColor.rgb, earth, near * 0.3 );
        diffuseColor.rgb = mix( earth, diffuseColor.rgb, keep );
      }
    }
    // A field's rows, a furrow every 1.5 units (fading out where they would be finer than the pixels).
    if ( vRow > 0.5 && vRow < 2.5 ) {
      float c = ( vRow < 1.5 ? vWorld.z : vWorld.x ) / 1.5;
      float w = fwidth( c );
      float f = abs( fract( c ) - 0.5 ) * 2.0;
      diffuseColor.rgb *= 1.0 - 0.2 * smoothstep( 0.45 - w, 0.85 + w, f ) * ( 1.0 - smoothstep( 0.25, 0.5, w ) );
    }
    // The soft shade round the foot of what stands here.
    groundShade = 1.0 - min( 0.85, occ.r * uContact.x + occ.g * uContact.y * uNature );
  }
  #endif
  diffuseColor.a *= uFade;`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = uRough[ mi ];')
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  #ifdef STATIC
  if ( plainK > 0.0 ) normal = normalize( mix( normal, normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz ), plainK ) );
  #endif`)
        .replace('#include <emissivemap_fragment>', `vec3 glow = uGlow[ mi ] * lit;
  #ifndef GROUND
  // Lit windows by night, floor by floor: each floor's run of windows lit alike in bays of three or four
  // windows, a bay here and there a little warmer or dimmer, a few dark; a little brighter toward the ceiling.
  if ( ( mi == MAT_GLASS || mi == MAT_WINDOW ) && glow.r + glow.g + glow.b > 0.0 ) {
    vec3 p = vWorld - vNormalW * 0.1;
    float along = abs( vNormalW.x ) > abs( vNormalW.z ) ? p.z : p.x;
    vec2 cell = floor( vec2( along / 7.5, p.y / 3.4 ) );
    float h = fract( sin( dot( cell, vec2( 12.9898, 78.233 ) ) + dot( floor( p.xz / 40.0 ), vec2( 3.1, 7.7 ) ) ) * 43758.5453 );
    float h2 = fract( h * 17.31 + 0.13 );
    float up = fract( p.y / 3.4 );
    glow *= ( h < 0.08 ? 0.1 : 0.86 + 0.24 * h2 ) * ( 0.9 + 0.18 * smoothstep( 0.15, 0.95, up ) ) * ( h2 > 0.9 ? vec3( 0.92, 0.98, 1.08 ) : vec3( 1.0 ) );
  }
  #endif
  totalEmissiveRadiance = glow;
  #ifdef SEE
  // (Smoke thins out toward its edges, as seen.)
  diffuseColor.a *= smoothstep( 0.0, 0.8, abs( normal.z ) );
  #endif`)
        .replace('#include <lights_fragment_maps>', '#ifdef KY_ENV_LOD\n  iblIrradiance += vIblIrr;\n  radiance += vIblRad;\n#else\n  #include <lights_fragment_maps>\n#endif')
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
  // Clouds take some of the sun; the shade at the foot of things takes from the light all round and a little
  // from the sun's.
  float sunLeft = uCloudShade > 0.0 ? cloudLight( vWorld.xz ) : 1.0;
  #if defined( STATIC ) && NUM_DIR_LIGHTS > 0
  if ( mi == MAT_ALP ) {
    // A mountain's shaded side: its own shadow (and a tree's) takes no more than its share of the sun (uAlpFill.w
    // is what is left), and the sky and the sunlit ground fill it with a soft, cool light, more on what faces
    // sideways, so that it keeps its form and colour.
    float nl = max( dot( normal, directionalLights[ 0 ].direction ), 0.0 );
    vec3 open = directionalLights[ 0 ].color * nl * BRDF_Lambert( material.diffuseColor );
    reflectedLight.directDiffuse = max( reflectedLight.directDiffuse, open * uAlpFill.w * ( 1.0 - plainK ) );
    float side = 1.0 - clamp( normalize( vNormalW ).y, 0.0, 1.0 );
    reflectedLight.indirectDiffuse += material.diffuseColor * uAlpFill.rgb * ( 0.7 + 0.6 * side ) * ( 1.0 - plainK );
  }
  #endif
  reflectedLight.directDiffuse *= sunLeft * mix( 1.0, groundShade, 0.6 );
  reflectedLight.directSpecular *= sunLeft * groundShade;
  reflectedLight.indirectDiffuse *= groundShade;
  // (Glass and paint mirror more of the sky than a plain wall.)
  reflectedLight.indirectSpecular *= groundShade * uSpec[ mi ];
  #if NUM_DIR_LIGHTS > 0
  if ( mi == MAT_SOLAR ) {
    // Solar panels glint: the sun off their glass, a broad soft sheen (their glass is never quite flat), stronger
    // in patches that lie across the farm as a sky's bright and dull parts do in a panel's reflection.
    vec3 hv = normalize( directionalLights[ 0 ].direction + geometryViewDir );
    float g = pow( max( dot( geometryNormal, hv ), 0.0 ), 14.0 );
    float patchy = 0.5 + 0.5 * sin( vWorld.x * 0.083 + vWorld.z * 0.047 ) * sin( vWorld.x * 0.029 - vWorld.z * 0.11 + 1.7 );
    reflectedLight.directSpecular += directionalLights[ 0 ].color * ( g * ( 0.1 + 0.9 * patchy * patchy ) * 0.045 * sunLeft );
  }
  #endif
  #ifdef COAT
  {
    // A clear lacquer over a vehicle's paint: the sky mirrored sharply, the more so the flatter it is seen.
    float coat = uCoat[ mi ];
    if ( coat > 0.0 ) {
      float nv = clamp( dot( geometryNormal, geometryViewDir ), 0.0, 1.0 );
      float fresnel = 0.04 + 0.96 * pow( 1.0 - nv, 5.0 );
      reflectedLight.indirectSpecular += coat * fresnel * getIBLRadiance( geometryViewDir, geometryNormal, 0.08 );
    }
  }
  #endif`)
        .replace('#include <tonemapping_fragment>', 'gl_FragColor.rgb = kyTone( gl_FragColor.rgb * uExposure );');
    };
    m.customProgramCacheKey = () => `kyngpyn-${kind}`;
    surfaces.push(m);
    return m;
  };

  // The standing world in the sun's shadow: as it is, but what is too thin to cast a clean shadow at the shadow's
  // own size (a lamp's pole, a rope, a rail) casts none, rather than a broken smudge; and nature, as it comes in,
  // casts its shadow thinly at first, in a fine fixed pattern the shadow's softening smooths out.
  const shadowShared = { uShadowTexel: { value: 0.2 } };
  const depthOf = (dither: { value: number }) => {
    const m = new MeshDepthMaterial();
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, shadowShared, { uDither: dither });
      sh.vertexShader = `attribute vec2 aothin;\nuniform float uShadowTexel;\n${THIN_GLSL}\n${sh.vertexShader}`.replace(
        '#include <project_vertex>',
        `#include <project_vertex>
  {
    bool rod;
    float r = thinRadius( aothin.y, rod );
    if ( r > 0.0 && r * 2.0 < uShadowTexel * 1.4 ) gl_Position = vec4( 0.0, 0.0, -2.0, 1.0 );
  }`,
      );
      sh.fragmentShader = `uniform float uDither;\n${sh.fragmentShader}`.replace(
        'void main() {',
        `void main() {
  if ( uDither < 0.999 ) {
    // (An ordered pattern on the shadow's own pixels, which stay put on the world: the shadow's 4 by 4 grid of
    // reads takes in one whole tile of it, so it softens out into an even, partial shadow.)
    vec2 a = floor( gl_FragCoord.xy );
    vec2 h = floor( a * 0.5 );
    float b2 = fract( dot( h, vec2( 0.5, h.y * 0.75 ) ) ), b1 = fract( dot( a, vec2( 0.5, a.y * 0.75 ) ) );
    if ( b2 * 0.25 + b1 + 0.03125 > uDither ) discard;
  }`,
      );
    };
    m.customProgramCacheKey = () => 'kyngpyn-depth';
    return m;
  };
  const builtDepth = depthOf({ value: 1 }), wildDither = { value: 1 }, wildDepth = depthOf(wildDither);

  measured('3D: setup', began);
  await breathe();
  let step = performance.now();
  // — the world's life (life.ts): made here, so that the wind is in the standing world's surfaces from the first —
  const contacts: { mat: MeshBasicMaterial; fade: number }[] = [];
  const life = await createLife({
    scene, world, lean, breathe,
    surface: () => surface(1, 'mover'),
    shade: (mat) => { contacts.push({ mat, fade: 1 }); },
  });
  for (const m of [builtDepth, wildDepth]) life.wind(m);
  measured('3D: life', step);
  await breathe();

  // — the world, built once —
  const built = surface(1, 'static'), wild = surface(1, 'static');
  // While nature fades in it is drawn see-through, after everything solid; and just before it, its depth alone
  // (wildDepthFirst: the same program, writing no colour), so that where it overlaps itself only its nearest
  // surface is seen, as when it is whole, and never its insides through its outside. (Then the contact shades,
  // the glow and the rest of what is see-through, in their order: 1 and up.)
  const wildDepthFirst = surface(1, 'static');
  wildDepthFirst.userData.fade = wild.userData.fade;
  wildDepthFirst.colorWrite = false;
  wildDepthFirst.transparent = true;
  for (const m of [built, wild, wildDepthFirst]) life.wind(m);
  const natureFirst: Mesh[] = [];
  const statics = new Group();
  scene.add(statics);
  const natureMeshes: Mesh[] = [];
  {
    // Each thing is drawn by its kind's drawer, from all its boxes together; anything else box by box. The world
    // is cut into tiles, so that only what is on screen is drawn.
    const things = new Map<Tag, Box[]>();
    const loose: Box[] = [];
    for (const b of world.boxes) {
      if (b.tag && lean && thinnedOnLean(b.tag)) continue;
      if (b.tag) { const list = things.get(b.tag); if (list) list.push(b); else things.set(b.tag, [b]); } else loose.push(b);
    }
    // Near your truck's road (within NEAR of the loop: the road, what stands beside it, the towns it runs through)
    // the world is drawn as it is; further off, in tiles of its own, it casts no shadow on the sun's map (its ground
    // is still shaded at its foot, the ground map: dressing.ts) and its trees are lighter still (nature.ts:
    // farTrees). Most of what the graphics card drew, twice a frame, was out there.
    const NEAR = 45;
    const fromLoop = (x: number, y: number) => {
      let d = Infinity;
      for (let i = 0; i < LOOP.length; i++) {
        const a = LOOP[i], b = LOOP[(i + 1) % LOOP.length], dx = b.x - a.x, dy = b.y - a.y;
        const u = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)));
        d = Math.min(d, Math.hypot(x - a.x - u * dx, y - a.y - u * dy));
      }
      return d;
    };
    const tiles = new Map<string, { built: Shapes; wild: Shapes; far: boolean }>();
    const tileOf = (x: number, y: number) => {
      const far = fromLoop(x, y) > NEAR;
      const key = `${Math.floor(x / TILE)}|${Math.floor(y / TILE)}|${far ? 'f' : 'n'}`;
      let t = tiles.get(key);
      if (!t) { t = { built: new Shapes(), wild: new Shapes(), far }; tiles.set(key, t); }
      return t;
    };
    const glows = new Shapes();
    // What is on the screen as the world is first shown (opts.first, asked of each tile's middle) is made first,
    // and the world is shown with it, already moving; the rest (beyond the screen's edges, seen only as the page
    // is scrolled on) is made after, a little between each of its frames (rest, below), each tile put in as it
    // is finished. Its light by night (glows: one geometry for the whole world) is taken now, for all of it.
    const firstTile = (x: number, y: number) => !opts.first || opts.first((Math.floor(x / TILE) + 0.5) * TILE, (Math.floor(y / TILE) + 0.5) * TILE);
    // (What is left, by the tile it is in: `${i}|${j}`, as tileOf has it, either way of `far`.)
    const cellOf = (x: number, y: number) => `${Math.floor(x / TILE)}|${Math.floor(y / TILE)}`;
    const later = new Map<string, { things: [Tag, Box[]][]; loose: Box[] }>();
    const leftIn = (cell: string) => {
      let c = later.get(cell);
      if (!c) { c = { things: [], loose: [] }; later.set(cell, c); }
      return c;
    };
    let laterCount = 0;
    const draw1 = async (tag: Tag, boxes: Box[]) => {
      const t = tileOf(tag.x, tag.y);
      const draw = DRAWERS[tag.kind];
      const out = boxes[0].nature ? t.wild : t.built;
      const from = out.size;
      // (A drawer with a great deal to do does it in steps, each a moment of its own.)
      farTrees(t.far);
      let steps;
      try { steps = draw?.(tag, boxes, out); } finally { farTrees(false); }
      if (steps) await stepped(steps);
      if (!draw) boxes.forEach((b) => { if (b.mat !== 'beam') plain(b, out); });
      life.grown(tag, out, from);
    };
    const loose1 = (b: Box) => {
      const t = tileOf(b.x + b.w / 2, b.y + b.d / 2);
      if (b.mat !== 'beam') plain(b, b.nature ? t.wild : t.built);
    };
    for (const [tag, boxes] of things) {
      if (!DRAWERS[tag.kind]) for (const b of boxes) if (b.mat === 'beam') plain(b, glows, 0);
      if (!firstTile(tag.x, tag.y)) { leftIn(cellOf(tag.x, tag.y)).things.push([tag, boxes]); laterCount++; continue; }
      await breathe();
      await draw1(tag, boxes);
    }
    await breathe();
    await breathe();
    life.plant((x, y) => tileOf(x, y).built);
    performance.mark('3D: on the screen first', { detail: { things: things.size - laterCount, later: laterCount } });
    measured('3D: drawers', step);
    await breathe();
    step = performance.now();
    for (const b of loose) {
      if (b.mat === 'beam') { plain(b, glows, 0); continue; }
      if (!firstTile(b.x + b.w / 2, b.y + b.d / 2)) { leftIn(cellOf(b.x + b.w / 2, b.y + b.d / 2)).loose.push(b); continue; }
      await breathe();
      loose1(b);
    }
    // (Open as far as the level crossing's deck reaches either side of the line.)
    const rails = world.boxes.filter((b) => b.tag?.kind === 'railway' && b.tag.s !== 2).map((b): [number, number, number, number] => [b.x, RAIL_Y - DECK.foot - 0.1, b.x + b.w, RAIL_Y + DECK.foot + 0.1]);
    // (Where a kerb is dropped for a crossing, miniature.ts: Patch.drop: it is low along there, all but flush.)
    const drops = world.flats.filter((f) => f.drop).map((f): [number, number, number, number] => {
      const xs = f.points.map((q) => q[0]), ys = f.points.map((q) => q[1]);
      return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    });
    kerbs(world.flats, rails, (x, y, w, d) => {
      const alongX = w > d;
      let pieces: [number, number, boolean][] = [[alongX ? x : y, alongX ? x + w : y + d, false]];
      for (const [x0, y0, x1, y1] of drops) {
        if (alongX ? !(y < y1 && y + d > y0) : !(x < x1 && x + w > x0)) continue;
        const a = alongX ? x0 : y0, b = alongX ? x1 : y1;
        pieces = pieces.flatMap(([s, e, low]): [number, number, boolean][] => (low || b <= s || a >= e ? [[s, e, low]]
          : [...(a > s ? [[s, a, false] as [number, number, boolean]] : []), [Math.max(s, a), Math.min(e, b), true], ...(b < e ? [[b, e, false] as [number, number, boolean]] : [])]));
      }
      for (const [s, e, low] of pieces) {
        // (Which way it runs rides on its material's number, for its stones' joints: a little up along x, down along y.)
        const px = alongX ? s : x, py = alongX ? y : s, pw = alongX ? e - s : w, pd = alongX ? d : e - s;
        const t = tileOf(px + pw / 2, py + pd / 2).built, from = t.size;
        t.box(px, py, 0, pw, pd, low ? 0.07 : 0.32, 'kerb');
        t.tone(from, alongX ? 0.02 : -0.02);
      }
    }, (line) => {
      // A curved kerb: one strip along its line, its pieces mitred where they meet and sharing their corners
      // there (no end of one piece inside the next, which showed as a tick at each joint), each piece in the
      // tile its middle is in.
      // (Its ends run on a little, into the straight kerb it meets: lapped, not butted, so no crack shows there.)
      const n = line.length, side: [number, number][] = [];
      for (const [i, j] of [[0, 1], [n - 1, n - 2]]) {
        const dx = line[i][0] - line[j][0], dy = line[i][1] - line[j][1], l = Math.hypot(dx, dy) || 1;
        line[i] = [line[i][0] + (dx / l) * 0.08, line[i][1] + (dy / l) * 0.08];
      }
      for (let i = 0; i < n; i++) {
        const [px, py] = line[Math.max(0, i - 1)], [qx, qy] = line[Math.min(n - 1, i + 1)];
        const [cx, cy] = line[i];
        // (The mitre: the mean of the two pieces' normals, lengthened to keep the kerb's width.)
        const ax = cx - px, ay = cy - py, bx = qx - cx, by = qy - cy;
        const la = Math.hypot(ax, ay) || 1, lb = Math.hypot(bx, by) || 1;
        const na = i > 0 ? [-ay / la, ax / la] : [-by / lb, bx / lb], nb = i < n - 1 ? [-by / lb, bx / lb] : na;
        let mx = na[0] + nb[0], my = na[1] + nb[1];
        const ml = Math.hypot(mx, my) || 1;
        mx /= ml; my /= ml;
        const k = KERB_HALF / Math.max(0.5, mx * na[0] + my * na[1]);
        side.push([mx * k, my * k]);
      }
      for (let i = 1; i < n; i++) {
        const a = line[i - 1], b = line[i], sa = side[i - 1], sb = side[i];
        kerbStrip.length = 0;
        // (The top, then the two long sides; an end only where the run ends. Each quad's corners as given, turning
        // clockwise seen from outside.)
        const quad = (p: number[]) => {
          kerbStrip.push(p[0], p[1], p[2], p[6], p[7], p[8], p[3], p[4], p[5], p[0], p[1], p[2], p[9], p[10], p[11], p[6], p[7], p[8]);
        };
        const P = (p: [number, number], s: [number, number], k: number, z: number): [number, number, number] => [p[0] + s[0] * k, z, p[1] + s[1] * k];
        const top = KERB_TOP;
        quad([...P(a, sa, 1, top), ...P(a, sa, -1, top), ...P(b, sb, -1, top), ...P(b, sb, 1, top)]);
        quad([...P(a, sa, 1, 0), ...P(a, sa, 1, top), ...P(b, sb, 1, top), ...P(b, sb, 1, 0)]);
        quad([...P(b, sb, -1, 0), ...P(b, sb, -1, top), ...P(a, sa, -1, top), ...P(a, sa, -1, 0)]);
        if (i === 1) quad([...P(a, sa, -1, 0), ...P(a, sa, -1, top), ...P(a, sa, 1, top), ...P(a, sa, 1, 0)]);
        if (i === n - 1) quad([...P(b, sb, 1, 0), ...P(b, sb, 1, top), ...P(b, sb, -1, top), ...P(b, sb, -1, 0)]);
        const g = new BufferGeometry();
        g.setAttribute('position', new BufferAttribute(new Float32Array(kerbStrip), 3));
        g.computeVertexNormals();
        tileOf((a[0] + b[0]) / 2, (a[1] + b[1]) / 2).built.add(g, IDENTITY, 'kerb');
        g.dispose();
      }
    });
    measured('3D: kerbs', step);
    await breathe();
    step = performance.now();
    const hf = heights(world);
    // (A tile's surfaces, made into meshes: `put` puts each in the world.)
    const merge = async (key: string, put: (o: Mesh) => void | Promise<void>) => {
      const t = tiles.get(key);
      if (!t) return;
      tiles.delete(key);
      for (const [shapes, mat, isWild] of [[t.built, built, false], [t.wild, wild, true]] as const) {
        if (!shapes.size) continue;
        await breathe();
        if (gone) return;
        const mesh = new Mesh(shapes.geometry(), mat);
        life.sway(shapes, mesh.geometry);
        mesh.customDepthMaterial = isWild ? wildDepth : builtDepth;
        bakeCorners(mesh.geometry, hf, isWild);
        keptByCard(mesh.geometry);
        mesh.castShadow = !t.far;
        mesh.userData.casts = !t.far;
        mesh.receiveShadow = true;
        if (isWild) {
          mesh.renderOrder = 0.6;
          const first = new Mesh(mesh.geometry, wildDepthFirst);
          first.renderOrder = 0.5;
          first.visible = false;
          // (In as nature is now: see setNature.)
          if (natureNow < 1) { mesh.visible = natureNow > 0.001; mesh.castShadow = !t.far && natureNow > 0.02; first.visible = natureNow > 0.001; }
          await put(first);
          natureFirst.push(first);
          await put(mesh);
          natureMeshes.push(mesh);
        } else await put(mesh);
      }
    };
    let mx = 0, my = 0, mn = 0;
    for (const key of [...tiles.keys()]) {
      const [x, y] = key.split('|').map(Number);
      if (!firstTile((x + 0.5) * TILE, (y + 0.5) * TILE)) continue;
      mx += x; my += y; mn++;
      await merge(key, (o) => { statics.add(o); });
    }
    measured('3D: tiles merged & shaded', step);
    // The rest of the world, made once it is shown: drawn, merged and sent to the graphics card a tile at a time,
    // and put in as each is ready (never drawn before it is on the card: a first drawing sends it then, all at
    // once, holding up that frame).
    rest = async () => {
      const began = performance.now();
      // (A tile at a time, the nearest to what was on the screen first, and out from there: the way the journey
      // goes from where it starts.)
      const cells = new Set(later.keys());
      for (const key of tiles.keys()) cells.add(key.split('|').slice(0, 2).join('|'));
      const cx = mn ? mx / mn : 0, cy = mn ? my / mn : 0;
      const off = (cell: string) => { const [x, y] = cell.split('|').map(Number); return Math.hypot(x - cx, y - cy); };
      for (const cell of [...cells].sort((a, b) => off(a) - off(b))) {
        const left = later.get(cell);
        for (const [tag, boxes] of left?.things ?? []) {
          await breathe();
          if (gone) return;
          await draw1(tag, boxes);
        }
        for (const b of left?.loose ?? []) { await breathe(); if (gone) return; loose1(b); }
        for (const key of [`${cell}|n`, `${cell}|f`]) {
          if (gone) return;
          await merge(key, async (o) => { await sent([o]); if (!gone) statics.add(o); });
        }
      }
      later.clear();
      measured('3D: the rest of the world', began);
    };
    early(statics);
    await breathe();
    step = performance.now();
    const baked = await stepped(bakeGround(world, things, loose, lean ? 1024 : 1536));
    measured('3D: ground map', step);
    await breathe();
    step = performance.now();
    groundShared.uAoMap.value = baked.tex;
    groundShared.uAoRect.value.copy(baked.rect);

    // The ground, and what lies flat on it: one geometry, each corner with its material and, on a field, which
    // way its rows run (`row`: 1 along x, 2 along y, 0 none). Each flat thing lies at its own height, as the
    // world's model has it (miniature.ts: LAYER), never in the plane of anything it overlaps.
    const pos: number[] = [], mats: number[] = [], rows: number[] = [], roads: number[] = [];
    const flat = (p: Patch | { kind: 'ground'; points: [number, number, number][]; holes?: [number, number, number][][]; road?: undefined }, into: { pos: number[]; mats: number[]; rows?: number[]; roads?: number[] }) => {
      const ring = (ps: [number, number, number][]) => {
        const v = ps.map(([x, y]) => new Vector2(x, y));
        // (An outline goes round one way, a hole the other; each corner keeps its own height.)
        return ShapeUtils.isClockWise(v) ? { v: v.reverse(), z: ps.map((q) => q[2]).reverse() } : { v, z: ps.map((q) => q[2]) };
      };
      const outer = ring(p.points);
      const holes = (p.holes ?? []).map((h) => { const r = ring(h); return { v: r.v.reverse(), z: r.z.reverse() }; });
      const tris = ShapeUtils.triangulateShape(outer.v, holes.map((h) => h.v));
      const pts = [outer, ...holes].flatMap((r) => r.v), zs = [outer, ...holes].flatMap((r) => r.z);
      let row = 0;
      if (p.kind === 'wheat' || p.kind === 'soil') {
        const xs = outer.v.map((q) => q.x), ys = outer.v.map((q) => q.y);
        row = Math.max(...xs) - Math.min(...xs) >= Math.max(...ys) - Math.min(...ys) ? 1 : 2;
      }
      const mi = M[p.kind as keyof typeof M] ?? M.ground;
      let rd = p.road ?? NO_ROAD;
      // (A yard or a lawn, a rectangle: where it is (`road`) and which of its edges lie against the open ground
      // (`row`, 16 and those edges' bits: dressing.ts, openEdges), for it to feather into the ground there.)
      if ((p.kind === 'plaza' || p.kind === 'pasture') && p.points.length === 4 && !p.holes?.length) {
        const xs = p.points.map((q) => q[0]), ys = p.points.map((q) => q[1]);
        const b: [number, number, number, number] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
        const bits = openEdges(b[0], b[1], b[2], b[3], (x, y) => covered(x, y, p));
        if (bits) { rd = b; row = 16 + bits; }
      }
      for (const [a, b, c] of tris) for (const k of [a, c, b]) { into.pos.push(pts[k].x, zs[k], pts[k].y); into.mats.push(mi); into.rows?.push(row); into.roads?.push(rd[0], rd[1], rd[2], rd[3]); }
    };
    const groundAt = { pos, mats, rows, roads };
    // (Whether a point is under something other than the open ground: another flat thing, or a building's foot.)
    const under = world.flats.filter((f) => f.kind !== 'glow' && f.kind !== 'flood' && f.kind !== 'shadow').map((f) => {
      const xs = f.points.map((q) => q[0]), ys = f.points.map((q) => q[1]);
      return { f, b: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] };
    });
    const feet = world.boxes.filter((b) => b.z < 0.3 && b.h > 1.5 && !b.nature && b.w * b.d > 4).map((b) => [b.x, b.y, b.x + b.w, b.y + b.d]);
    const inPoly = (poly: [number, number, number][], x: number, y: number) => {
      let c = false;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const [xi, yi] = poly[i], [xj, yj] = poly[j];
        if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
      }
      return c;
    };
    const covered = (x: number, y: number, self: Patch) => under.some(({ f, b }) => f !== self && x > b[0] && x < b[2] && y > b[1] && y < b[3] && (f.points.length === 4 || inPoly(f.points, x, y)))
      || feet.some((b) => x > b[0] && x < b[2] && y > b[1] && y < b[3]);
    // The ground, far bigger than anything a screen shows (so its edge is never seen), a hair under everything
    // that lies on it (by far more than the depth buffer can tell apart, even where its triangles are long and
    // thin), and never under the water, which meets it at the shores, under their sand.
    const level = (ps: [number, number][]) => ps.map(([x, y]): [number, number, number] => [x, y, -0.03]);
    await breathe();
    flat({ kind: 'ground', points: level(world.land.outline), holes: world.land.holes.map(level) }, groundAt);
    await breathe();
    // (A pool of light is brightest at its middle and fades to nothing at its edge, round (or oval, as the patch
    // is wide and deep): drawn as a fan from its middle, each point carrying where it is in the pool (`local`, its
    // middle 0, its edge 1 across), from which the light is worked out at each pixel. So a square patch makes a
    // round pool, with no seams where the fan's triangles meet.)
    const pools: number[] = [], poolLocal: number[] = [], poolMat: number[] = [];
    const water = { pos: [] as number[], mats: [] as number[] };
    for (const p of world.flats) {
      await breathe();
      if (p.kind === 'shadow') continue;
      if (p.kind === 'water') { flat(p, water); continue; }
      if (p.kind !== 'glow' && p.kind !== 'flood') { flat(p, groundAt); continue; }
      const n = p.points.length;
      const cx = p.points.reduce((a, q) => a + q[0], 0) / n, cy = p.points.reduce((a, q) => a + q[1], 0) / n, z = p.points[0][2];
      const hx = Math.max(...p.points.map((q) => Math.abs(q[0] - cx))) || 1, hy = Math.max(...p.points.map((q) => Math.abs(q[1] - cy))) || 1;
      for (let i = 0; i < n; i++) {
        const a = p.points[i], b = p.points[(i + 1) % n];
        pools.push(cx, z, cy, b[0], z, b[1], a[0], z, a[1]);
        poolLocal.push(0, 0, (b[0] - cx) / hx, (b[1] - cy) / hy, (a[0] - cx) / hx, (a[1] - cy) / hy);
        poolMat.push(M[p.kind], M[p.kind], M[p.kind]);
      }
    }
    const flatGeometry = (into: { pos: number[]; mats: number[]; rows?: number[]; roads?: number[] }) => {
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(new Float32Array(into.pos), 3));
      const up = new Float32Array(into.pos.length);
      for (let i = 1; i < up.length; i += 3) up[i] = 1;
      g.setAttribute('normal', new BufferAttribute(up, 3));
      g.setAttribute('mat', new BufferAttribute(new Float32Array(into.mats), 1));
      if (into.rows) g.setAttribute('row', new BufferAttribute(new Float32Array(into.rows), 1));
      if (into.roads) g.setAttribute('road', new BufferAttribute(new Float32Array(into.roads), 4));
      g.computeBoundingSphere();
      return g;
    };
    const lights = new BufferGeometry();
    lights.setAttribute('position', new BufferAttribute(new Float32Array(pools), 3));
    lights.setAttribute('mat', new BufferAttribute(new Float32Array(poolMat), 1));
    lights.setAttribute('local', new BufferAttribute(new Float32Array(poolLocal), 2));
    const groundMesh = new Mesh(keptByCard(flatGeometry(groundAt)), surface(1, 'ground'));
    groundMesh.receiveShadow = true;
    scene.add(groundMesh);
    early(groundMesh);
    // The water: a surface of its own (water.ts), told where its beaches are (where the sand meets it) and what
    // stands in it (a hull, a pile, a buoy: whatever stands on the water's level, its footprint).
    await breathe();
    if (water.pos.length) {
      const inside = (poly: [number, number, number][], x: number, y: number) => {
        let c = false;
        for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
          const [xi, yi] = poly[i], [xj, yj] = poly[j];
          if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
        }
        return c;
      };
      // (Each water's bounds first: the sea's outline is long, and most of what stands is nowhere near it.)
      const wet = world.flats.filter((p) => p.kind === 'water').map((p) => {
        const xs = p.points.map((q) => q[0]), ys = p.points.map((q) => q[1]);
        return { p, x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
      });
      const inWater = (x: number, y: number) => wet.some(({ p, x0, x1, y0, y1 }) => x >= x0 && x <= x1 && y >= y0 && y <= y1 && inside(p.points, x, y) && !(p.holes ?? []).some((h) => inside(h, x, y)));
      const afloat = world.boxes.filter((b) => Math.abs(b.z) < 0.05 && b.h > 0.4 && inWater(b.x + b.w / 2, b.y + b.d / 2))
        .map((b): [number, number, number, number] => [b.x, b.y, b.x + b.w, b.y + b.d]);
      const waterMat = waterMaterial(surface(), { afloat });
      // (And a hair farther from the eye than it is, so that what lies on its edge, a bank's sand, a causeway,
      // always wins where the two meet.)
      waterMat.polygonOffset = true;
      waterMat.polygonOffsetFactor = 1;
      waterMat.polygonOffsetUnits = 2;
      // (Not let go: the water reads its own shape again whenever its map of shores is made, water.ts.)
      const waterMesh = new Mesh(flatGeometry(water), waterMat);
      waterMesh.receiveShadow = true;
      scene.add(waterMesh);
      early(waterMesh);
    }
    // Pools of light under the lamps, and the trucks' headlamps on the road: light laid on, seen only by night.
    const beams = glows.geometry();
    // (A headlamp's beam is even: as a pool's light a quarter of the way out, (1 - 0.25)^2.)
    const even = new Float32Array(glows.size * 2);
    for (let i = 0; i < even.length; i += 2) even[i] = 0.25;
    beams.setAttribute('local', new BufferAttribute(even, 2));
    for (const g of [lights, beams]) {
      if (!g.getAttribute('position').count) continue;
      const m = new Mesh(keptByCard(g), glowMaterial());
      m.renderOrder = 2;
      m.userData.glow = true;
      scene.add(m);
    }
  }

  // Light laid on what is under it (added, not painted over), in the colour of each surface's material's glow.
  function glowMaterial() {
    const m = new MeshBasicMaterial({ color: '#ffffff', transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, toneMapped: false });
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, shared);
      sh.vertexShader = `attribute float mat;\nattribute vec2 local;\nvarying float vMat;\nvarying vec2 vLocal;\n${sh.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vMat = mat;\n  vLocal = local;');
      sh.fragmentShader = `uniform vec3 uGlow[${MATERIAL_COUNT}];\nvarying float vMat;\nvarying vec2 vLocal;\n${sh.fragmentShader}`
        .replace('#include <color_fragment>', '#include <color_fragment>\n  float soft = 1.0 - min( 1.0, length( vLocal ) );\n  diffuseColor.rgb *= uGlow[ int( vMat + 0.5 ) ] * soft * soft;');
    };
    m.customProgramCacheKey = () => 'kyngpyn-glow';
    glowMats.push(m);
    return m;
  }

  // The soft shade right under something that moves (a vehicle, a person, a stack of pallets): a dark rectangle
  // the size of its footprint, fading out round its edge, that goes where it goes.
  const contactOf = (g: BufferGeometry): { mesh: Mesh; mat: MeshBasicMaterial } | null => {
    g.computeBoundingBox();
    const b = g.boundingBox;
    if (!b || b.isEmpty() || b.min.y > 1 || b.max.y - b.min.y < 0.3) return null;
    const w = b.max.x - b.min.x, d = b.max.z - b.min.z;
    const m = Math.min(1.4, 0.25 * Math.min(w, d) + 0.35);
    const xs = [b.min.x - m * 0.6, b.min.x + m * 0.4, b.max.x - m * 0.4, b.max.x + m * 0.6];
    const zs = [b.min.z - m * 0.6, b.min.z + m * 0.4, b.max.z - m * 0.4, b.max.z + m * 0.6];
    const pos: number[] = [], col: number[] = [];
    const corner = (i: number, j: number) => { pos.push(xs[i], 0.16, zs[j]); col.push(0, 0, 0, i > 0 && i < 3 && j > 0 && j < 3 ? 1 : 0); };
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { corner(i, j); corner(i, j + 1); corner(i + 1, j + 1); corner(i, j); corner(i + 1, j + 1); corner(i + 1, j); }
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    geo.setAttribute('color', new BufferAttribute(new Float32Array(col), 4));
    const mat = new MeshBasicMaterial({ color: '#000000', vertexColors: true, transparent: true, depthWrite: false, side: DoubleSide });
    const mesh = new Mesh(geo, mat);
    mesh.renderOrder = 1;
    return { mesh, mat };
  };

  measured('3D: ground & water', step);
  await breathe();
  step = performance.now();
  // — what moves —
  const movers: Group[] = [];
  const traffic: Group[] = [];
  const cloudMovers: { g: Group; size: number; height: number; opacity: () => number }[] = [];
  const sight = new Frustum(), viewOf = new Matrix4(), ball = new Sphere();
  const inSight = (x: number, y: number, z: number, r: number) => { ball.center.set(x, y, z); ball.radius = r; return sight.intersectsSphere(ball); };
  const mover = (spec: MoverSpec): Mover => {
    const g = new Group();
    const mat = surface(1, spec.see ? 'see' : 'mover');
    const meshOf = (draw: (out: Shapes) => void) => {
      const s = new Shapes();
      draw(s);
      const mesh = new Mesh(s.geometry(), mat);
      mesh.castShadow = spec.shadow !== false;
      mesh.receiveShadow = !spec.see;
      return mesh;
    };
    // (A cloud has no body: only its shadow, see placeClouds.)
    const body = spec.cloud ? null : meshOf(spec.draw);
    if (body) g.add(body);
    const contact = body && !spec.see ? contactOf(body.geometry) : null;
    // (Its shape's numbers are let go by the page once the graphics card has them, as the still world's are.)
    if (body) keptByCard(body.geometry);
    const shade = contact ? { mat: contact.mat, fade: 1 } : null;
    if (contact && shade) { g.add(contact.mesh); contacts.push(shade); contact.mat.opacity = theme.contact; }
    const parts: Record<string, Object3D> = {};
    for (const [name, draw] of Object.entries(spec.parts ?? {})) { parts[name] = meshOf(draw); keptByCard((parts[name] as Mesh).geometry); g.add(parts[name]); }
    let rotor: Object3D | null = null;
    if (spec.rotor) {
      const [x, y, z] = spec.rotor.at;
      const hub = new Group();
      hub.position.set(x, z, y);
      rotor = meshOf(spec.rotor.draw);
      keptByCard((rotor as Mesh).geometry);
      hub.add(rotor);
      g.add(hub);
    }
    // (What fades stays solid, covering as much of each pixel as it is there: see uFade.)
    if (spec.see) { mat.transparent = true; mat.depthWrite = false; g.renderOrder = 3; } else mat.alphaToCoverage = true;
    scene.add(g);
    movers.push(g);
    // (What the traffic lights watch for: anything that goes about on the ground.)
    if (!spec.see && !spec.cloud && !spec.rotor) traffic.push(g);
    let shownOpacity = 1;
    if (spec.cloud) cloudMovers.push({ g, ...spec.cloud, opacity: () => shownOpacity });
    // (Turned about its facing first, then pitched about its width, then rolled about its length.)
    g.rotation.order = 'YZX';
    const flat = contact?.mesh;
    if (flat) flat.rotation.order = 'XZY';
    let tilted = false;
    return {
      place(x, y, heading, lift = 0, pitch = 0, roll = 0) {
        g.position.set(x, lift, y);
        g.rotation.set(roll, -(typeof heading === 'number' ? heading : HEADING_YAW[heading]), pitch);
        if (!flat || (!tilted && lift === 0 && pitch === 0 && roll === 0)) return;
        // (The shade undone from the lift and the tilt: flat on the ground under it.)
        flat.rotation.set(-roll, 0, -pitch);
        flat.position.set(0, -lift, 0).applyEuler(flat.rotation);
        tilted = lift !== 0 || pitch !== 0 || roll !== 0;
      },
      fade(o) {
        if (o === shownOpacity) return;
        shownOpacity = o;
        mat.userData.fade.value = o;
        if (shade) { shade.fade = o; shade.mat.opacity = theme.contact * o; }
        g.visible = o > 0.001;
      },
      show(on) { g.visible = on && shownOpacity > 0.001; },
      part(name, on) { if (parts[name]) parts[name].visible = on; },
      scale(s) { g.scale.setScalar(s); },
      spin(angle) { if (rotor) rotor.rotation.x = angle; },
    };
  };

  // Where each cloud's shadow falls (down the sun's rays from the cloud, onto the ground), for the surfaces.
  const placeClouds = () => {
    let k = 0;
    for (const c of cloudMovers) {
      if (k >= CLOUD_SLOTS) break;
      if (!c.g.visible) continue;
      const lift = c.height + c.g.position.y;
      const s = c.size * Math.min(1, c.opacity() / 0.8);
      clouds[k++].set(c.g.position.x - (SUN.x / SUN.y) * lift, c.g.position.z - (SUN.z / SUN.y) * lift, 62 * s, 40 * s);
    }
    for (; k < CLOUD_SLOTS; k++) clouds[k].set(0, 0, 0, 0);
  };

  await breathe();
  // — puffs of smoke —
  const puffs = makeSmoke();
  scene.add(puffs.mesh);

  // — the quality governor's choices —
  // How the shadow, the picture and its passes are set for the tier; `full`: the picture's size and samples and
  // the shadow map's too (which reallocate, so wait for the camera to be at rest: see render).
  // (The shadow's softness, how widely its reads are spread and whether that widens away from what casts it,
  // fades from the old tier's to the new over FADE seconds: see render.)
  const shadowFade = { k: 1, from: { pcss: governor.tier.pcss ? 1 : 0, radius: governor.tier.radius }, to: { pcss: governor.tier.pcss ? 1 : 0, radius: governor.tier.radius } };
  const fadeShadow = (step: number) => {
    const f = shadowFade;
    if (f.k >= 1 && step >= 0) return;
    f.k = step < 0 ? 1 : Math.min(1, f.k + step);
    const e = f.k * f.k * (3 - 2 * f.k);
    shared.uShadowQ.value.y = f.from.pcss + (f.to.pcss - f.from.pcss) * e;
    sun.shadow.radius = f.from.radius + (f.to.radius - f.from.radius) * e;
  };
  const retarget = () => {
    const t = governor.tier, f = shadowFade;
    f.from = { pcss: shared.uShadowQ.value.y, radius: sun.shadow.radius };
    f.to = { pcss: t.pcss ? 1 : 0, radius: t.radius };
    f.k = 0;
  };
  // (The tier the picture shows: the governor's own once it has been applied, at a moment it is not seen.)
  let shown: Tier = governor.tier;
  const applyTier = (full: boolean) => {
    const t = governor.tier;
    if (!full) return;
    // (Its shadow's softness, depth of field and glow fade in from here, with the rest of it: never on a still
    // picture.)
    if (t !== shown) { shown = t; retarget(); }
    shared.uShadowQ.value.x = t.taps;
    // (The map itself is shaped and made again for the new size where the frame is next worked out: fitShadow.)
    MAP = t.map;
  };
  applyTier(true);
  fadeShadow(-1);

  await breathe();
  // — day and night —
  let theme: Theme = THEMES.day;
  const setTheme = (dark: boolean) => {
    theme = dark ? THEMES.night : THEMES.day;
    const p = dark ? night : day;
    shared.uAlbedo.value.forEach((c, i) => c.copy(p.albedo[i]));
    shared.uGlow.value.forEach((c, i) => c.copy(p.glow[i]));
    shared.uRough.value.splice(0, p.rough.length, ...p.rough);
    shared.uSpec.value.splice(0, p.spec.length, ...p.spec);
    shared.uCoat.value.splice(0, p.coat.length, ...p.coat);
    shared.uCloudShade.value = theme.cloudShade;
    shared.uExposure.value = theme.exposure;
    shared.uAoK.value = theme.ao;
    if (dark) shared.uAlpFill.value.set(0.05, 0.08, 0.1, 0.45); else shared.uAlpFill.value.set(0.13, 0.15, 0.18, 0.42);
    shared.uPenumbra.value.set(...theme.penumbra);
    groundShared.uContact.value.set(theme.contact, theme.contact * 0.85);
    for (const c of contacts) c.mat.opacity = theme.contact * c.fade;
    hemi.color.set(theme.skyLight);
    hemi.groundColor.set(theme.groundLight);
    hemi.intensity = theme.hemi;
    sun.color.set(theme.sun);
    sun.intensity = theme.sunStrength;
    sun.shadow.intensity = theme.shade;
    scene.environment = skyOf(dark);
    scene.environmentIntensity = theme.ambient;
    renderer.setClearColor(theme.paper);
    for (const o of scene.children) if (o.userData.glow) o.visible = dark;
    // (For what the world's life draws by day and by night alike, but not the same: life.ts, story.ts.)
    scene.userData.dark = dark;
    // (Smoke is lit as the world is: by night, darker than the ground under it, never as if lit from within.)
    // (By night a pale wisp, a little lighter than the dark ground under it.)
    puffs.colour.set(theme.looks.smoke?.albedo ?? '#cccccc').multiplyScalar(dark ? 0.55 : 1);
    post.paper.set(theme.paper);
    // (The grade works as the screen shows colour: its tint is taken as it is written.)
    post.tint.setHex(parseInt(theme.grade.tint.slice(1), 16), LinearSRGBColorSpace);
    post.lift = theme.grade.lift;
    post.saturation = theme.grade.saturation;
    post.haze = theme.haze;
    post.bloom = theme.bloom;
    post.bloomSpread = theme.bloomRadius;
    post.bloomFrom = theme.bloomFrom;
  };
  setTheme(opts.dark);
  // (And the other theme's sky now, while the world is still being built behind its still picture: made once it
  // is shown, it was a moment's stop just as the world began to move.)
  {
    const sky = performance.now();
    skyOf(!opts.dark);
    measured('3D: the other sky', sky);
  }

  await breathe();
  // — traffic lights —
  // Each junction's lights answer to what comes: the way with a vehicle coming up to it has green, the way across
  // it red (a vehicle is anything that moves along a road toward the junction, your truck too; whatever is on the
  // junction itself holds the lights as they are until it is off it). To change, the green way goes to amber for
  // a moment, then both are red for a moment, then the other way has green. With nothing coming either way they
  // change by the clock. Each lamp goes from a dark lens to lit, and back, over a moment (nothing snaps); the
  // surfaces read how far each is lit for where they are (uSigAt, uSigOn), so the six lamp materials serve every
  // junction (palette.ts: 'sig1r'... 'sig2g', models/street.ts).
  const SIGNAL = { reach: 62, box: 7.5, lane: 5.8, least: 2.2, idle: 8, amber: 1.1, red: 0.45, turn: 0.14, most: 7 };
  // (For each junction: which way has green (0: the roads along x), where in its change it is (0 green, 1 amber,
  // 2 all red), and for how long.)
  const sigState = SIGNAL_JUNCTIONS.map((_, i) => ({ way: i % 2, step: 0, since: i * 1.7 }));
  let sigClock = NaN;
  const signals = (seconds: number) => {
    let dt = seconds - sigClock;
    const first = !(dt >= 0 && dt < 1);
    if (first) dt = 0;
    sigClock = seconds;
    for (let j = 0; j < sigState.length; j++) {
      const st = sigState[j], at = SIGNAL_JUNCTIONS[j];
      // How near something is to arriving, each way (0: nothing coming), and whether anything is on the junction.
      let nearX = 0, nearY = 0, held = false;
      for (const g of traffic) {
        if (!g.visible) continue;
        const dx = g.position.x - at.x, dy = g.position.z - at.y;
        const ax = Math.abs(dx), ay = Math.abs(dy);
        if (ax > SIGNAL.reach || ay > SIGNAL.reach) continue;
        if (ax < SIGNAL.box && ay < SIGNAL.box) { held = true; continue; }
        const yaw = -g.rotation.y;
        if (ay < SIGNAL.lane && -dx * Math.cos(yaw) > 0.5 * ax) nearX = Math.max(nearX, 1 - (ax - SIGNAL.box) / (SIGNAL.reach - SIGNAL.box));
        else if (ax < SIGNAL.lane && -dy * Math.sin(yaw) > 0.5 * ay) nearY = Math.max(nearY, 1 - (ay - SIGNAL.box) / (SIGNAL.reach - SIGNAL.box));
      }
      const own = st.way === 0 ? nearX : nearY, other = st.way === 0 ? nearY : nearX;
      if (first) {
        // (Set out as it would have settled: green for whichever way has something coming.)
        if (other > own) st.way = 1 - st.way;
        st.step = 0;
      } else {
        st.since += dt;
        if (st.step === 0) {
          // (The traffic waits at red now (traffic.ts): a way kept waiting gets its turn within SIGNAL.most even
          // while the green way is still busy.)
          const wanted = other > 0 && (own === 0 || st.since > SIGNAL.most), idle = other === 0 && own === 0 && st.since > SIGNAL.idle;
          if (!held && st.since > SIGNAL.least && (wanted || idle)) { st.step = 1; st.since = 0; }
        } else if (st.step === 1) {
          if (st.since > SIGNAL.amber) { st.step = 2; st.since = 0; }
        } else if (st.since > SIGNAL.red) { st.way = 1 - st.way; st.step = 0; st.since = 0; }
      }
      SIGNAL_STOP[j * 2 + st.way] = st.step === 0 ? 0 : 1;
      SIGNAL_STOP[j * 2 + 1 - st.way] = 1;
      const k = first ? 1 : Math.min(1, dt / SIGNAL.turn);
      for (let w = 0; w < 2; w++) {
        const on = shared.uSigOn.value[j * 2 + w], mine = w === st.way;
        const red = mine && st.step < 2 ? 0 : 1, amber = mine && st.step === 1 ? 1 : 0, green = mine && st.step === 0 ? 1 : 0;
        on.x += (red - on.x) * k; on.y += (amber - on.y) * k; on.z += (green - on.z) * k;
      }
    }
  };

  await breathe();
  // — nature, behind the page's opening —
  // Nature fades in (see-through until whole, its nearest surface only: see wildDepthFirst), and its shadow with
  // it, thinly at first (see depthOf).
  const setNature = (k: number) => {
    if (k === natureNow) return;
    natureNow = k;
    wild.userData.fade.value = k;
    wildDither.value = k;
    groundShared.uNature.value = k;
    const through = k < 0.999;
    if (wild.transparent !== through) { wild.transparent = through; wild.needsUpdate = true; }
    for (const m of natureMeshes) { m.visible = k > 0.001; m.castShadow = m.userData.casts !== false && k > 0.02; }
    for (const m of natureFirst) m.visible = through && k > 0.001;
  };

  // — every program, compiled up front —
  // Once the page has made what moves (just after the world is built), while it is idle: each surface both solid
  // and see-through (what fades is drawn see-through while it does), the night's glow, the sky of the other
  // theme, every pass of the picture's, and the shadow's own (the first frame makes most). So nothing is
  // compiled in the middle of the animation, nor as the theme changes. Where the graphics card compiles on
  // threads of its own (KHR_parallel_shader_compile) none of it holds up the page.
  const idle = () => new Promise<void>((done) => {
    const w = window as Window & { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number };
    if (w.requestIdleCallback) w.requestIdleCallback(() => done(), { timeout: 300 }); else window.setTimeout(done, 30);
  });
  // (The shadow's programs, which compileAsync does not make: each caster's depth material as the shadow's pass
  // draws it (three's WebGLShadowMap: its side turned, under the same lights, no sky), asked for the same way.
  // One round for each side a depth material is drawn with: the same material serves both, in turn.)
  const FLIP: Record<number, Side> = { [FrontSide]: BackSide, [BackSide]: FrontSide, [DoubleSide]: DoubleSide };
  // (Materials made only to have programs made: kept until the world goes, as a program is let go with the last
  // material using it, and the world's own may not have taken theirs up yet.)
  const madeFor: Material[] = [];
  const shadowPrograms = async () => {
    const lit = new Scene();
    lit.add(hemi.clone(), sun.clone());
    const plainDepth = new MeshDepthMaterial();
    const bySide = new Map<Side, Mesh[]>();
    scene.traverseVisible((o) => {
      if (!(o instanceof Mesh) || !o.castShadow || Array.isArray(o.material)) return;
      const m = o.material as Material, depth = (o.customDepthMaterial as Material | undefined) ?? plainDepth;
      const side = m.shadowSide ?? FLIP[m.side];
      const proxy = o instanceof InstancedMesh ? new InstancedMesh(o.geometry, depth, o.count) : new Mesh(o.geometry, depth);
      if (o instanceof InstancedMesh && o.instanceColor) (proxy as InstancedMesh).instanceColor = o.instanceColor;
      const list = bySide.get(side);
      if (list) list.push(proxy); else bySide.set(side, [proxy]);
    });
    // (Each round on copies turned to its side, the world's own depth materials left as they are: this may run
    // while the world is drawn, its programs asked for as it is built.)
    const copies: Material[] = [];
    for (const [side, proxies] of bySide) {
      const round = new Group();
      const turned = new Map<Material, Material>();
      for (const p of proxies) {
        const m = p.material as Material;
        let c = turned.get(m);
        if (!c) {
          c = m.clone();
          c.onBeforeCompile = m.onBeforeCompile;
          c.customProgramCacheKey = m.customProgramCacheKey;
          c.side = side;
          turned.set(m, c);
          copies.push(c);
        }
        p.material = c;
        round.add(p);
      }
      const was = renderer.getRenderTarget();
      renderer.setRenderTarget(post.main);
      const done = renderer.compileAsync(round, camera, lit);
      renderer.setRenderTarget(was);
      await done;
      if (gone) break;
    }
    madeFor.push(...copies, plainDepth);
  };
  // What the first frame needs: every program of the world as it is now, the shadow's, and the picture's passes.
  const precompileFirst = async () => {
    renderer.setRenderTarget(post.main);
    // (Asked for a part of the scene at a time, each in its own moment: asking takes a while too. Then waited
    // for, all together.)
    for (const part of [...scene.children]) {
      renderer.compile(part, camera, scene);
      await breathe();
      if (gone) return;
      renderer.setRenderTarget(post.main);
    }
    await renderer.compileAsync(scene, camera);
    if (gone) return;
    renderer.setRenderTarget(post.main);
    // (And nature's shadow, which is drawn only once nature has begun to come in, maybe well into the page:
    // compileAsync makes no shadow programs, so one frame is drawn here with nature casting, under the same light
    // as every frame after the first, and its program is made now.)
    for (const m of natureMeshes) { m.visible = true; m.castShadow = m.userData.casts !== false; }
    const casting = performance.now();
    await shadowPrograms();
    measured('3D: the shadow\'s programs', casting);
    if (gone) return;
    renderer.setRenderTarget(post.main);
    const shadows = performance.now();
    // (With everything drawn, wherever the camera is: on some computers (Chrome on Windows) a program is
    // finished only when something is first drawn with it, and with each new kind of geometry, so all of the
    // world is drawn once here, in a moment no one sees, and nothing is finished in the middle of the animation.)
    const culled: Object3D[] = [];
    scene.traverse((o) => { if (o.frustumCulled) { o.frustumCulled = false; culled.push(o); } });
    try { renderer.render(scene, camera); } finally { for (const o of culled) o.frustumCulled = true; }
    measured('3D: a frame for the shadows', shadows);
    for (const m of natureMeshes) { m.visible = natureNow > 0.001; m.castShadow = m.userData.casts !== false && natureNow > 0.02; }
    const passes = performance.now();
    post.compile();
    measured('3D: the picture\'s passes', passes);
    renderer.setRenderTarget(null);
  };
  // And, once the world is shown, what it can need later: nature drawn both see-through (while it fades in, its
  // depth alone first) and solid. Made on stand-ins, the world's own surfaces being drawn meanwhile just as they
  // are: a stand-in shares a surface's geometry and its way of being drawn, so the program made for it is the one
  // the surface takes when it changes. (Where the graphics card has no threads of its own to make programs on,
  // asking stops the page while they are made: there they are made before the world is shown, as the rest are.)
  const precompileRest = async () => {
    const stand = new Group();
    const copies: Material[] = [];
    const copyOf = (m: Material, through: boolean) => {
      const c = m.clone();
      c.onBeforeCompile = m.onBeforeCompile;
      c.customProgramCacheKey = m.customProgramCacheKey;
      c.transparent = through;
      copies.push(c);
      return c;
    };
    const standIn = (o: Mesh, mat: Material) => {
      const p = o instanceof InstancedMesh ? new InstancedMesh(o.geometry, mat, o.count) : new Mesh(o.geometry, mat);
      if (o instanceof InstancedMesh && o.instanceColor) (p as InstancedMesh).instanceColor = o.instanceColor;
      p.receiveShadow = o.receiveShadow;
      p.castShadow = o.castShadow;
      p.frustumCulled = false;
      stand.add(p);
    };
    for (const through of [true, false]) {
      const made = new Map<Material, Material>();
      for (const o of natureMeshes) {
        if (Array.isArray(o.material)) continue;
        const m = o.material as Material;
        const c = made.get(m) ?? copyOf(m, through);
        made.set(m, c);
        standIn(o, c);
      }
    }
    for (const o of natureFirst) if (!Array.isArray(o.material)) standIn(o, o.material as Material);
    const was = renderer.getRenderTarget();
    renderer.setRenderTarget(post.main);
    const done = renderer.compileAsync(stand, camera, scene);
    renderer.setRenderTarget(was);
    await done;
    madeFor.push(...copies);
  };
  // (And before that, everything there is to draw sent to the graphics card, a little at a time: each geometry
  // drawn once, by the plainest program, into a pixel nobody sees. Else the first frame sends it all at once.)
  const upload = async () => {
    const plain = new Scene(), target = new WebGLRenderTarget(1, 1, { depthBuffer: false });
    plain.overrideMaterial = new MeshBasicMaterial();
    const sent = new Set<BufferGeometry>();
    const meshes: Mesh[] = [];
    scene.traverse((o) => { if (o instanceof Mesh && !sent.has(o.geometry)) { sent.add(o.geometry); meshes.push(o); } });
    let corners = 0;
    const flush = () => {
      renderer.setRenderTarget(target);
      renderer.render(plain, camera);
      plain.clear();
      corners = 0;
    };
    for (const m of meshes) {
      const proxy = new Mesh(m.geometry);
      proxy.frustumCulled = false;
      plain.add(proxy);
      corners += m.geometry.getAttribute('position')?.count ?? 0;
      if (corners > 40000) {
        flush();
        if (gone) break;
        await (slices?.next() ?? undefined);
      }
    }
    if (!gone && plain.children.length) flush();
    renderer.setRenderTarget(null);
    target.dispose();
    plain.overrideMaterial.dispose();
  };
  // (Some meshes more sent to the graphics card the same way, made after the world is shown: a little at a time.)
  const sent = async (meshes: Mesh[]) => {
    const plain = new Scene(), target = new WebGLRenderTarget(1, 1, { depthBuffer: false });
    plain.overrideMaterial = new MeshBasicMaterial();
    for (const m of meshes) {
      const proxy = new Mesh(m.geometry);
      proxy.frustumCulled = false;
      plain.add(proxy);
    }
    await breathe();
    if (!gone) {
      const was = renderer.getRenderTarget();
      renderer.setRenderTarget(target);
      renderer.render(plain, camera);
      renderer.setRenderTarget(was);
    }
    target.dispose();
    plain.overrideMaterial.dispose();
  };
  // (Kept once the first frame's programs are made, or getting them ready has failed: the page may show the
  // world then. `ready`: once everything is.)
  let firstDone = () => {};
  const firstReady = new Promise<void>((go) => { firstDone = go; });
  const ready = (async () => {
    try {
      await idle();
      if (gone) return;
      const sending = performance.now();
      await upload();
      measured('3D: sent to the card', sending);
      if (gone) return;
      // (The programs, the shadow's frame and the picture's passes are made in long moments the graphics card
      // takes as it will: not while the page's opening is still drawing its logo, which they would hold up. They
      // wait for `after`, kept once it is whole.)
      if (opts.after) await opts.after;
      await idle();
      if (gone) return;
      await precompileFirst();
      if (!parallel && !gone) await precompileRest();
      firstDone();
      if (gone || !parallel) return;
      await idle();
      if (gone) return;
      await precompileRest();
    } catch (err) {
      // (The drawing was lost meanwhile: the page builds the world again when it is given back. Anything else is
      // a fault, said where a developer sees it: the world still shows, but makes its programs as it goes.)
      if (import.meta.env.DEV) console.warn('world3d: getting ready failed', err);
    } finally {
      firstDone();
    }
  })();

  // — framing the page's view —
  // The drawing's pixels: its ratio to a CSS pixel and its samples (quality.ts), chosen once a frame (ratio) before
  // the page places the camera on whole pixels of it. A new tier waits, all of it, for a moment it will not be
  // seen: the picture covered, the page's size changing anyway, or the camera travelling (a change of sharpness is
  // lost in the motion; every drive to the next stop is one: the page says when, JourneyWorld). Then the picture's
  // ratio and samples and the shadow's map and grid of reads change, and its depth of field and glow (post.ts) and
  // its shadow's softness (fadeShadow) fade from the old tier's. At rest it waits: a still picture never changes
  // its pixels under the reader.
  let size = { w: 0, h: 0, dpr: 0, samples: 0, dof: false, bloom: 0 };
  const next = { ratio: 0, samples: 0, decided: false };
  let fadedAt = 0;
  const decide = (view: View3D) => {
    const { w, h } = view;
    if (governor.pending && (governor.urgent || view.covered || view.moving || w !== size.w || h !== size.h || !size.dpr)) {
      governor.pending = null;
      governor.urgent = false;
      applyTier(true);
    }
    const t = governor.tier, area = w * h;
    if (governor.pending) { next.ratio = size.dpr; next.samples = size.samples; }
    else { next.ratio = pixelRatio(view.dpr, t, area); next.samples = samplesAt(next.ratio, t, area); }
    next.decided = true;
    return next.ratio;
  };
  // The shadow's frame for a camera half hw wide and hh high (see render): its extent across the sun's view about
  // the ground under the screen's centre, the map's pixels on each side and their size on the ground.
  const shadowFrame = { hw: 0, hh: 0, map: 0, mw: 0, mh: 0, texel: 1, u0: -1, u1: 1, v0: -1, v1: 1 };
  const corner = new Vector3();
  const fitShadow = (hw: number, hh: number) => {
    const f = shadowFrame;
    f.hw = hw; f.hh = hh; f.map = MAP;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const sx of [-hw, hw]) for (const sy of [-hh, hh]) for (const z of [SHADOW_LOW, SHADOW_HIGH]) {
      // (A corner of the screen, relative to its centre's line of sight, down to height z.)
      corner.copy(RIGHT).multiplyScalar(sx).addScaledVector(UPC, sy);
      corner.addScaledVector(TOWARD, (z - corner.y) / TOWARD.y);
      const u = corner.dot(SUN_X), v = corner.dot(SUN_Y);
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    }
    // (A margin for the shadow's softening at the edge, and for the half pixel the snap moves the frame by.)
    const W = u1 - u0 + 2 * SHADOW_EDGE, H = v1 - v0 + 2 * SHADOW_EDGE;
    // As many pixels as the tier's square map, shaped like the frame (in steps of 64, within what the drawing
    // takes), and square on the ground.
    const most = renderer.capabilities.maxTextureSize, a = Math.sqrt(W / H);
    const mw = Math.min(most, Math.round((MAP * a) / 64) * 64), mh = Math.min(most, Math.round(MAP / a / 64) * 64);
    const texel = Math.max(W / mw, H / mh);
    const um = (u0 + u1) / 2, vm = (v0 + v1) / 2;
    f.u0 = um - (texel * mw) / 2; f.u1 = um + (texel * mw) / 2;
    f.v0 = vm - (texel * mh) / 2; f.v1 = vm + (texel * mh) / 2;
    f.texel = texel;
    if (mw !== f.mw || mh !== f.mh) {
      f.mw = mw; f.mh = mh;
      sun.shadow.mapSize.set(mw, mh);
      sun.shadow.map?.dispose();
      sun.shadow.map = shadowTarget(mw, mh);
    }
  };
  // (Where the camera's picture sits on the grid of its blurred copies: see render.)
  const lock = { x: 0, y: 0, fx: NaN, fy: NaN, key: '' };
  const centre = new Vector3(), light = new Vector3();
  const render = (view: View3D) => {
    const { w, h } = view;
    if (!w || !h) return;
    const now = performance.now();
    governor.climb = !!view.covered;
    governor.frame(now, view.every ?? 1);
    fadeShadow(fadedAt ? Math.min(0.1, (now - fadedAt) / 1000) / SHADOW_FADE : 1);
    fadedAt = now;
    if (!next.decided) decide(view);
    next.decided = false;
    const dpr = next.ratio, samples = next.samples;
    const bloomMips = shown.bloomMips;
    // The canvas, in its own pixels; and the picture drawn round it, a margin wider and on a grid of LOCK pixels
    // that stays put on the world (post.ts: the depth of field's and the glow's smaller copies keep each of their
    // pixels on the same piece of the world as the camera glides by whole pixels, so their blur never changes
    // shape from one frame to the next).
    const cw = canvasPixels(w, dpr), ch = canvasPixels(h, dpr);
    const pw = Math.ceil((cw + 2 * LOCK_MARGIN + LOCK - 1) / LOCK) * LOCK, ph = Math.ceil((ch + 2 * LOCK_MARGIN + LOCK - 1) / LOCK) * LOCK;
    if (w !== size.w || h !== size.h || dpr !== size.dpr || samples !== size.samples || shown.dof !== size.dof || bloomMips !== size.bloom) {
      size = { w, h, dpr, samples, dof: shown.dof, bloom: bloomMips };
      renderer.setPixelRatio(1);
      renderer.setSize(cw, ch, false);
      post.configure(cw, ch, pw, ph, dpr, { samples, dof: shown.dof, bloomMips });
    }
    // Where the world's drawing is in the canvas, in its pixels: whole pixels apart from one frame to the next
    // (the page moves the camera by whole pixels of the drawing's own), plus a part of one that stays the same.
    // The picture's corner is put on the grid so that the world is always the same part of a LOCK pixel into it.
    const shiftX = (view.ox * view.z + view.tx) * dpr, shiftY = (view.oy * view.z + view.ty) * dpr;
    const key = `${view.z}:${dpr}:${cw}:${ch}`;
    if (key !== lock.key) { lock.key = key; lock.fx = shiftX - Math.floor(shiftX); lock.fy = shiftY - Math.floor(shiftY); }
    const nx = Math.round(shiftX - lock.fx), ny = Math.round(shiftY - lock.fy);
    lock.x = LOCK_MARGIN + (((-nx) % LOCK) + LOCK) % LOCK;
    lock.y = LOCK_MARGIN + (((-ny) % LOCK) + LOCK) % LOCK;
    post.place(lock.x, lock.y);
    // The page's pixel (sx, sy) is at camera coordinates ((sx - ox z - tx) / k, (oy z + ty - sy) / k); the picture
    // spans the canvas's pixels from -lock to its own size less the lock.
    const k = PX * view.z;
    const left = -lock.x / dpr, top = -lock.y / dpr;
    camera.left = (left - view.ox * view.z - view.tx) / k;
    camera.right = (left + pw / dpr - view.ox * view.z - view.tx) / k;
    camera.top = (view.oy * view.z + view.ty - top) / k;
    camera.bottom = (view.oy * view.z + view.ty - top - ph / dpr) / k;
    camera.updateProjectionMatrix();
    // (A thin rod is never narrower than about a pixel and a third of the screen's own.)
    shared.uMinRod.value = 0.65 / (k * dpr);

    // The sun's shadows are worked out for what is on screen, on a grid of whole shadow pixels so that they do not
    // shimmer as the camera moves. The shadow's frame holds what the screen shows of every surface that can take a
    // shadow, from the floor of the quarry's pit to the mountains' tops: each corner of the screen, followed down the
    // line of sight to those two heights, seen from the sun. (What casts onto it needs no margin across the sun's
    // view: it lies on the same line from the sun as its shadow; near and far take it in.) On a tall screen that is
    // a long, narrow frame, so the map is too, as many of its pixels as the tier's square one, and its pixels stay
    // square on the ground. The frame's size depends only on the camera's (its centre is snapped to whole pixels).
    const cx = (camera.left + camera.right) / 2, cy = (camera.top + camera.bottom) / 2;
    centre.copy(RIGHT).multiplyScalar(cx).addScaledVector(UPC, cy);
    // (Down the line of sight to the ground.)
    centre.addScaledVector(TOWARD, -centre.y / TOWARD.y);
    const hw = (camera.right - camera.left) / 2, hh = (camera.top - camera.bottom) / 2;
    if (hw !== shadowFrame.hw || hh !== shadowFrame.hh || MAP !== shadowFrame.map) fitShadow(hw, hh);
    const texel = shadowFrame.texel;
    const sc = sun.shadow.camera;
    sc.left = shadowFrame.u0; sc.right = shadowFrame.u1; sc.bottom = shadowFrame.v0; sc.top = shadowFrame.v1;
    sc.near = 1; sc.far = 1600;
    shared.uShadowQ.value.z = texel;
    shared.uShadowQ.value.w = 1 / (sc.far - sc.near);
    shadowShared.uShadowTexel.value = texel;
    // (Each point looks up its shadow from a little above itself, by about the width of the shadow's softening,
    // so that a surface never shades itself in fine stripes.)
    sun.shadow.normalBias = texel * (MAP < 2048 ? 2.2 : 2.6);
    // (Snapped: the centre moved, across the sun's view, onto the shadow's own pixel grid.)
    const lx = centre.dot(SUN_X), ly = centre.dot(SUN_Y);
    light.copy(centre).addScaledVector(SUN_X, Math.round(lx / texel) * texel - lx).addScaledVector(SUN_Y, Math.round(ly / texel) * texel - ly);
    sun.position.copy(light).addScaledVector(SUN, 700);
    sun.target.position.copy(light);
    sun.updateMatrixWorld();
    sun.target.updateMatrixWorld();
    sc.updateProjectionMatrix();

    if (theme.cloudShade > 0) placeClouds();
    // (The water moves on the scene's own clock, when the page gives it: it comes to rest, and goes on, with
    // everything else.)
    waterTime(view.seconds ?? performance.now() / 1000);
    signals(view.seconds ?? performance.now() / 1000);
    // (What the camera sees, for the figures: those out of it are not drawn. The camera only ever turns once, at
    // the start; its frame changes each time.)
    viewOf.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    sight.setFromProjectionMatrix(viewOf);
    life.update(view.seconds ?? performance.now() / 1000, inSight);
    if (!sun.shadow.map) away(false);
    governor.begin();
    post.render(scene, camera);
    governor.end();
  };

  const dispose = () => {
    gone = true;
    scene.traverse((o) => {
      const m = o as Mesh;
      if (m.geometry) m.geometry.dispose();
    });
    for (const m of [...surfaces, ...glowMats, ...contacts.map((c) => c.mat), builtDepth, wildDepth] as Material[]) m.dispose();
    life.dispose();
    shared.uCloudMap.value.dispose();
    groundShared.uNoise.value.dispose();
    groundShared.uAoMap.value?.dispose();
    skies.day?.dispose();
    skies.night?.dispose();
    for (const m of madeFor) m.dispose();
    puffs.dispose();
    post.dispose();
    governor.dispose();
    renderer.dispose();
  };

  // Far off the screen: the picture's layers (post.ts: free) and the sun's shadow map let go; near again, made
  // again, so that the first frame drawn has them ready. (Rendering itself makes them too, should it come first.)
  const away = (far: boolean) => {
    if (far) {
      if (post.isFree) return;
      post.free();
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
      return;
    }
    post.restore();
    if (!sun.shadow.map) sun.shadow.map = shadowTarget(sun.shadow.mapSize.x, sun.shadow.mapSize.y);
  };

  measured('3D: movers & the rest', step);
  // (And all the rest there is so far, and the shadow's own programs, on those threads while the page makes what
  // moves and sends the world to the graphics card.)
  if (parallel) { early(scene); void shadowPrograms().catch(() => undefined); }
  return {
    theme: setTheme, nature: setNature, mover, life, render, dispose, ratio: decide, away,
    focus(y01: number) { post.focus = Math.min(0.85, Math.max(0.15, y01)); },
    smoke: puffs.smoke,
    get quality() { return governor.tier.name; },
    ready,
    firstReady,
    more: () => rest(),
  };
}

// (The grid the picture's corner is kept on, in its pixels: its smallest blurred copy's pixel, a sixteenth of its
// size (post.ts); and the margin drawn round the canvas, so that the blurs see past its edges.)
const LOCK = 16, LOCK_MARGIN = 16;
// (The lowest and highest surfaces a shadow falls on: the quarry's floor; the mountains' tops. And the margin round
// the shadow's frame, world units.)
const SHADOW_LOW = -16, SHADOW_HIGH = 72, SHADOW_EDGE = 5;
// (How long the shadow's softness takes to change with the tier, seconds.)
const SHADOW_FADE = 0.45;

// (So M is used where models refer to materials by number.)
export { M };
