// The light on the roads, on a thread of its own (roadLights.ts): the page hands over the canvas and from then
// on only says where the scene is and how strong the lights are. They are drawn here, straight to the screen,
// whatever the page itself is busy with.
import { lightsEngine, type LightState } from './roadLights';

interface Scope {
  onmessage: ((e: MessageEvent) => void) | null;
  requestAnimationFrame?: (run: (now: number) => void) => number;
  cancelAnimationFrame?: (id: number) => void;
}
const scope = self as unknown as Scope;
// (A worker without frames of its own is called sixty times a second instead.)
const eachFrame = scope.requestAnimationFrame
  ? (run: (now: number) => void) => scope.requestAnimationFrame!(run)
  : (run: (now: number) => void) => setTimeout(() => run(performance.now()), 16) as unknown as number;
const cancelFrame = scope.cancelAnimationFrame ? (id: number) => scope.cancelAnimationFrame!(id) : (id: number) => clearTimeout(id);

let engine: ReturnType<typeof lightsEngine> | null = null;
scope.onmessage = (e) => {
  const m = e.data as { type: 'canvas'; canvas: OffscreenCanvas; occluders?: Float32Array } | { type: 'set'; state: LightState } | { type: 'on'; still: boolean } | { type: 'pace'; to: number; over: number };
  if (m.type === 'canvas') engine = lightsEngine(m.canvas, eachFrame, cancelFrame, m.occluders);
  else if (m.type === 'set') engine?.set(m.state);
  else if (m.type === 'on') engine?.switchOn(m.still);
  else if (m.type === 'pace') engine?.pace(m.to, m.over);
};
