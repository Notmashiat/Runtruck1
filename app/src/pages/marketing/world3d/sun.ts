// The sun, for everything that is lit or casts a shadow by it (scene.ts, ambient.ts): from the left and behind,
// a little under 40 degrees high. As the 3D drawing has it: x, up, y (not yet of length one).
export const SUN_DIR = [-0.66, 0.62, 0.46] as const;
// (The same, of length one, for a shader: a GLSL vec3.)
const len = Math.hypot(...SUN_DIR);
export const SUN_GLSL = `vec3( ${SUN_DIR.map((v) => (v / len).toFixed(4)).join(', ')} )`;
