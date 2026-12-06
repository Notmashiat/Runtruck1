// Everything in the world that moves, made once for the scene (scene.ts: Mover), for the page to put where it
// is each frame (JourneyWorld.tsx). Vehicles are drawn by their kind's drawer where there is one
// (models/vehicles.ts), and otherwise from the world's own boxes for them (miniature.ts).
import {
  CLOUDS, FERRIES, FERRY, FORKLIFTS, FREIGHT, STACK, TRACTOR, TRAFFIC,
  TRAFFIC_MODELS, TRAILER, TRAIN, WALKERS, CLOUD_HEIGHT, type Box, type World,
} from '../miniature';
import type { Shapes } from './geometry';
import { plain } from './models/common';
import { VEHICLES } from './models/vehicles';
import type { Mover, World3D } from './scene';

const boxes = (list: Box[]) => (out: Shapes) => list.forEach((b) => { if (b.mat !== 'beam') plain(b, out); });

export interface Movers {
  trailer: Mover; tractor: Mover;
  // The forklifts that load and unload your trailer.
  loaders: { pickup: Mover; drop: Mover };
  freight: { pickup: Mover[]; drop: Mover[] };
  cars: Mover[]; lifts: Mover[]; people: Mover[]; boats: Mover[];
  // (The yard forklifts' loads, each on its own: taken up and set down over a moment, never in a frame.)
  liftLoads: Mover[];
  train: Mover;
  rotors: Mover[];
  clouds: Mover[];
}

export function makeMovers(w3: World3D, world: World): Movers {
  const vehicle = (kind: string, list: Box[]) => w3.mover({ draw: VEHICLES[kind] ?? boxes(list) });
  // (The forklifts and the people are the world's own life now: world3d/life.ts draws and moves them. Those
  // that load your trailer are still placed by the page; the yards' own and the walkers go by themselves.)
  const life = w3.life;
  return {
    trailer: vehicle('trailer', TRAILER),
    tractor: vehicle('tractor', TRACTOR),
    loaders: { pickup: life.forklift('pickup'), drop: life.forklift('drop') },
    freight: {
      pickup: FREIGHT.pickup.map(() => w3.mover({ draw: VEHICLES.stack ?? boxes(STACK) })),
      drop: FREIGHT.drop.map(() => w3.mover({ draw: VEHICLES.stack ?? boxes(STACK) })),
    },
    cars: TRAFFIC.map((v) => vehicle(`traffic${v.model}`, TRAFFIC_MODELS[v.model])),
    lifts: FORKLIFTS.map(() => life.idle),
    liftLoads: FORKLIFTS.map(() => life.idle),
    people: WALKERS.map(() => life.idle),
    boats: FERRIES.map(() => vehicle('ferry', FERRY)),
    train: vehicle('train', TRAIN),
    // A turbine's rotor: three blades about the hub, turning to face the viewer's way.
    rotors: world.turbines.map(() => w3.mover({
      draw: () => {},
      rotor: {
        at: [0, 0, 27.2],
        draw: VEHICLES.rotor ?? ((out) => {
          out.blob(0.6, 0, 0, 1.6, 1.6, 1.6, 'blade', 1);
          for (let i = 0; i < 3; i++) {
            const a = (i / 3) * Math.PI * 2;
            out.rod([0.6, 0, 0], [0.6, Math.cos(a) * 31, Math.sin(a) * 31], 0.75, 'blade', 6);
          }
        }),
      },
    })),
    // Clouds: seen only by their shadows, soft and faint, drifting over the world (a cloud drawn between the
    // viewer and the world would hide what matters; scene.ts: MoverSpec.cloud).
    clouds: CLOUDS.map((cl) => w3.mover({ see: true, shadow: false, cloud: { size: cl.size, height: CLOUD_HEIGHT }, draw: () => {} })),
  };
}
