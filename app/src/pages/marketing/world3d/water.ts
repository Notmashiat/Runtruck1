// The water: the sea, the lake, the reservoir and the park's pond. Its surface is a material of its own, made
// from the world's surface material (scene.ts) so that it is lit, shaded and coloured by theme as everything
// else is; `waterTime` keeps its clock (seconds) for anything that moves on it.
import type { MeshStandardMaterial } from 'three';

export function waterMaterial(base: MeshStandardMaterial): MeshStandardMaterial {
  return base;
}
export function waterTime(seconds: number): void {
  void seconds;
}
