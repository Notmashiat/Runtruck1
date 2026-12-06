// Vehicles that move (scene.ts: Mover): your tractor and trailer, the traffic, the forklifts, the train, the
// ferry and the people. Each is drawn about its own centre, facing +x, in the world's coordinates. A kind left
// out here is drawn from the world's boxes for it (miniature.ts).
//
// Keys: 'tractor', 'trailer', 'coupled' (the two as one), 'traffic0' .. 'traffic5' (the traffic, by model: see
// TRAFFIC_MODELS and TRAFFIC_KINDS in miniature.ts),
// 'forklift', 'forkload', 'stack', 'person', 'ferry', 'train', 'rotor'.
import type { Shapes } from '../geometry';

export const VEHICLES: Record<string, (out: Shapes) => void> = {};
