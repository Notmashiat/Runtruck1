// The sky all round the world, which it mirrors (glass, paint, water) and is softly lit by: a gradient from
// straight up to the horizon and below it, the sun (by night the moon) as a soft bright disc where it is, and
// a few soft clouds low over the horizon. Made once per theme, into the blurred map of the sky the surfaces
// look their reflections up in (a PMREM, three.js), both while the world is built; nothing of it is drawn each frame.
import {
  BackSide, Color, Mesh, PMREMGenerator, Scene, ShaderMaterial, SphereGeometry, Vector3,
  type Texture, type WebGLRenderer,
} from 'three';
import type { Sky } from './palette';

// Both skies are made with one generator and one material, so their programs are made once: made apart, each
// threw its programs away and the next made them again, a long moment on some computers (Chrome on Windows)
// where it was the one thing the page did.
export function skyMaker(renderer: WebGLRenderer): { make(sky: Sky, sun: Vector3): Texture; dispose(): void } {
  const scene = new Scene();
  const material = new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    uniforms: {
      uZenith: { value: new Color() },
      uHorizon: { value: new Color() },
      uBelow: { value: new Color() },
      uDisc: { value: new Color() },
      uClouds: { value: new Color() },
      uSun: { value: new Vector3(0, 1, 0) },
    },
    vertexShader: /* glsl */`
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uZenith, uHorizon, uBelow, uDisc, uClouds, uSun;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize( vDir );
        float up = d.y;
        // Up from the horizon the sky deepens; below it, the land's own pale colour.
        vec3 c = up > 0.0 ? mix( uHorizon, uZenith, pow( up, 0.6 ) ) : mix( uHorizon, uBelow, smoothstep( 0.0, 0.25, -up ) );
        // A few soft clouds over the horizon, all round (a sum of soft lumps by direction).
        float a = atan( d.z, d.x );
        float lumps = 0.0;
        for ( int i = 0; i < 6; i ++ ) {
          float fi = float( i );
          float at = fi * 1.047 + 0.4 * sin( fi * 2.3 );
          float da = abs( mod( a - at + 3.14159, 6.28318 ) - 3.14159 );
          lumps += exp( -da * da * 9.0 ) * exp( -pow( ( up - 0.09 - 0.05 * sin( fi * 1.7 ) ) * 12.0, 2.0 ) );
        }
        c = mix( c, uClouds, clamp( lumps, 0.0, 1.0 ) * 0.8 );
        // The sun: a soft disc with a glow round it.
        float s = max( dot( d, uSun ), 0.0 );
        c += uDisc * ( smoothstep( 0.9985, 0.9995, s ) + 0.04 * pow( s, 32.0 ) );
        gl_FragColor = vec4( c, 1.0 );
      }`,
  });
  const ball = new Mesh(new SphereGeometry(10, 32, 16), material);
  scene.add(ball);
  const pmrem = new PMREMGenerator(renderer);
  const u = material.uniforms;
  return {
    make(sky: Sky, sun: Vector3) {
      (u.uZenith.value as Color).set(sky.zenith);
      (u.uHorizon.value as Color).set(sky.horizon);
      (u.uBelow.value as Color).set(sky.below);
      (u.uDisc.value as Color).set(sky.disc).multiplyScalar(sky.discStrength);
      (u.uClouds.value as Color).set(sky.clouds);
      (u.uSun.value as Vector3).copy(sun).normalize();
      return pmrem.fromScene(scene, 0, 0.1, 100).texture;
    },
    dispose() {
      pmrem.dispose();
      material.dispose();
      ball.geometry.dispose();
    },
  };
}
