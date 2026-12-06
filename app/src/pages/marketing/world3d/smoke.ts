// Puffs of smoke (a truck's exhaust): soft round sprites that always face the camera, all in one draw. The page
// says where each is, how big and how thick, frame by frame (World3D.smoke); one with no thickness is not drawn.
// They are seen through, soft to their edge, hidden behind what stands in front of them, and never hide what is
// behind them from the depth (they write none). Their colour is the palette's smoke, by theme.
import {
  Color, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Float32BufferAttribute, Mesh,
  ShaderMaterial,
} from 'three';

// (Enough for a plume of overlapping puffs at any speed the truck lets one out: rig.ts, Exhaust.)
export const SMOKE = 320;

export interface Smoke {
  count: number;
  // Puff i: its middle at (x, y) on the ground and z up (world units), `size` across, `alpha` how thick (0..1).
  set(i: number, x: number, y: number, z: number, size: number, alpha: number): void;
}

export function makeSmoke(): { mesh: Mesh; smoke: Smoke; colour: Color; dispose(): void } {
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
  const at = new InstancedBufferAttribute(new Float32Array(SMOKE * 3), 3).setUsage(DynamicDrawUsage);
  const look = new InstancedBufferAttribute(new Float32Array(SMOKE * 2), 2).setUsage(DynamicDrawUsage);
  g.setAttribute('iAt', at);
  g.setAttribute('iLook', look);
  g.instanceCount = SMOKE;
  const colour = new Color();
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    uniforms: { uColour: { value: colour } },
    vertexShader: /* glsl */`
      attribute vec3 iAt;
      attribute vec2 iLook;
      varying vec2 vXy;
      varying float vAlpha;
      void main() {
        vXy = position.xy * 2.0;
        vAlpha = iLook.y;
        if ( iLook.x <= 0.0 || iLook.y <= 0.0 ) { gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 ); return; }
        vec4 p = viewMatrix * vec4( iAt, 1.0 );
        p.xy += position.xy * iLook.x;
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uColour;
      varying vec2 vXy;
      varying float vAlpha;
      void main() {
        float r2 = dot( vXy, vXy );
        if ( r2 >= 1.0 ) discard;
        // Soft all the way to its edge, broad and flat in the middle (so overlapping puffs run together into one
        // wisp, not a row of beads), a little lighter on top where the sky lights it.
        float a = vAlpha * ( 1.0 - smoothstep( 0.2, 1.0, sqrt( r2 ) ) );
        gl_FragColor = vec4( uColour * ( 0.92 + 0.12 * vXy.y ), a );
      }`,
  });
  const mesh = new Mesh(g, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  const aa = at.array as Float32Array, la = look.array as Float32Array;
  const smoke: Smoke = {
    count: SMOKE,
    set(i, x, y, z, size, alpha) {
      if (i < 0 || i >= SMOKE) return;
      // (The 3D drawing has y up.)
      aa[i * 3] = x; aa[i * 3 + 1] = z; aa[i * 3 + 2] = y;
      la[i * 2] = size; la[i * 2 + 1] = Math.min(1, alpha);
      at.needsUpdate = true;
      look.needsUpdate = true;
    },
  };
  return { mesh, smoke, colour, dispose() { g.dispose(); material.dispose(); } };
}
