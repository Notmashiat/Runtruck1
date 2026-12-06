// The sky all round the world, which it mirrors (glass, paint, water) and is softly lit by: a gradient from
// straight up to the horizon and below it, the sun (by night the moon) as a soft bright disc where it is, and
// a few soft clouds low over the horizon. Made once per theme, into the blurred map of the sky the surfaces
// look their reflections up in (a PMREM, three.js), when first needed; nothing of it is drawn each frame.
import {
  BackSide, Color, Mesh, PMREMGenerator, Scene, ShaderMaterial, SphereGeometry, Vector3,
  type Texture, type WebGLRenderer,
} from 'three';
import type { Sky } from './palette';

export function skyMap(renderer: WebGLRenderer, sky: Sky, sun: Vector3): Texture {
  const scene = new Scene();
  const material = new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    uniforms: {
      uZenith: { value: new Color(sky.zenith) },
      uHorizon: { value: new Color(sky.horizon) },
      uBelow: { value: new Color(sky.below) },
      uDisc: { value: new Color(sky.disc).multiplyScalar(sky.discStrength) },
      uClouds: { value: new Color(sky.clouds) },
      uSun: { value: sun.clone().normalize() },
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
  scene.add(new Mesh(new SphereGeometry(10, 32, 16), material));
  const pmrem = new PMREMGenerator(renderer);
  const map = pmrem.fromScene(scene, 0, 0.1, 100).texture;
  pmrem.dispose();
  material.dispose();
  (scene.children[0] as Mesh).geometry.dispose();
  return map;
}
