// What happens in the world at the load's steps, and about your truck as it goes.
//
// Paid: the moment the load is paid, the customer's tower celebrates once: a ring of mint light runs out from its
// crown, twice, and a burst of paper in the brand's colours (mint, sand, coral, teal and white) is thrown up from
// its roof and flutters down round it. Each piece is worked out on the GPU from the time since the burst and its
// own seed (no work a frame but one number).
// About the truck: now and then the soft shadow of a plane, high overhead and never seen, slides across the
// ground near it.
//
// Two draws and a shadow's quad; none of it on a phone but the ring.
import {
  AdditiveBlending, BufferGeometry, Color, DoubleSide, Float32BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshBasicMaterial,
  NormalBlending, PlaneGeometry, RingGeometry, ShaderMaterial, Vector3,
} from 'three';
import { OUR_LANE, stopAt } from '../miniature';
import { alongInto, distanceTo, type Place } from './path';
import type { LifeHost } from './life';

// The customer's tower (miniature.ts: downtown): the middle of its crown, and how high its roof is.
const CROWN = { x: 433, y: 275, z: 72 };
const PAPERS = 260;
// (How long the paper is in the air, seconds; the ring's run.)
const BURST = 12, RING = 2.8;
// (A plane's shadow comes over every PLANE_EVERY seconds and takes PLANE_RUN to cross.)
const PLANE_EVERY = 34, PLANE_RUN = 7.5;
const INVOICED = 5, PAID = 6;
// (The headlights' beams: how far ahead of the turning point the lamps are, how far the light reaches, how wide.)
const NOSE = 9.6, BEAM_REACH = 34, BEAM_WIDE = 13;
// (The invoice's flight from your truck to the customer's crown, seconds; the dots of its trail.)
const FLIGHT = 3.6, TRAIL = 28;

export interface Story {
  // The page's moment (units along the journey, miniature.ts) and where your tractor is.
  // (`yaw`: the way your tractor faces there, for its headlights.)
  at(units: number, x: number, y: number, yaw?: number): void;
  build(): void;
  update(seconds: number): void;
  dispose(): void;
}

export function createStory(host: LifeHost, lean: boolean): Story {
  const { scene } = host;
  const owned: { dispose(): void }[] = [];
  let now = 0, stop = -1, paidAt = -1e9, truckX = NaN, truckY = 0, truckYaw = NaN;
  const burstT = { value: 99 };
  let sentAt = -1e9;
  const flightT = { value: 99 }, from = { value: new Vector3() }, dimU = { value: 1 };

  // — the paper —
  let paper: Mesh | null = null;
  const paperMat = new ShaderMaterial({
    side: DoubleSide,
    uniforms: { uT: burstT, uDim: { value: 1 } },
    vertexShader: /* glsl */`
      uniform float uT;
      attribute vec4 iSeed;
      attribute vec3 iColour;
      varying vec3 vColour;
      varying float vShine;
      float h( float n ) { return fract( sin( n ) * 43758.5453 ); }
      void main() {
        float s = iSeed.x;
        // (Thrown in waves: each piece leaves a little after the one before.)
        float t = uT - iSeed.w * 0.9;
        if ( t <= 0.0 || t > ${BURST.toFixed(1)} ) { gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 ); return; }
        // Out and up from the crown, slowed by the air at once (drag), then falling slowly at the speed a slip of
        // paper falls at, swinging from side to side as it goes and drifting down the wind.
        float a = h( s ) * 6.2832, reach = 10.0 + 26.0 * sqrt( h( s + 1.0 ) ), up = 16.0 + 20.0 * h( s + 2.0 );
        float drag = 1.9, k = ( 1.0 - exp( -drag * t ) ) / drag;
        vec3 v0 = vec3( cos( a ) * reach, up, sin( a ) * reach );
        float fall = 2.6 + 1.4 * h( s + 3.0 );
        vec3 p = v0 * k - vec3( 0.0, fall * max( 0.0, t - k ), 0.0 );
        float sway = sin( t * ( 2.2 + 1.6 * h( s + 4.0 ) ) + s ) * ( 1.2 + 1.2 * h( s + 5.0 ) ) * smoothstep( 0.3, 1.4, t );
        p += vec3( sway + t * 1.2, 0.0, -sway * 0.6 + t * 0.7 );
        p += vec3( ${CROWN.x.toFixed(1)}, ${CROWN.z.toFixed(1)}, ${CROWN.y.toFixed(1)} );
        // (Never below the ground: there it lies, and fades.)
        float landed = step( p.y, 0.25 );
        p.y = max( p.y, 0.25 );
        // Tumbling: turned about two axes at its own rates (stopped once it lies on the ground).
        float r1 = ( t * ( 5.0 + 7.0 * h( s + 6.0 ) ) + s ) * ( 1.0 - landed ), r2 = t * ( 3.0 + 4.0 * h( s + 7.0 ) ) * ( 1.0 - landed );
        vec3 q = position * ( 1.0 + 0.5 * h( s + 8.0 ) );
        q.xz *= mat2( cos( r2 ), -sin( r2 ), sin( r2 ), cos( r2 ) );
        q.xy *= mat2( cos( r1 ), -sin( r1 ), sin( r1 ), cos( r1 ) );
        q *= 1.0 - smoothstep( ${(BURST - 1.5).toFixed(1)}, ${BURST.toFixed(1)}, t );
        vShine = 0.62 + 0.38 * abs( cos( r1 ) );
        vColour = iColour;
        gl_Position = projectionMatrix * viewMatrix * vec4( p + q, 1.0 );
      }`,
    fragmentShader: /* glsl */`
      uniform float uDim;
      varying vec3 vColour;
      varying float vShine;
      void main() { gl_FragColor = vec4( vColour * vShine * uDim, 1.0 ); }`,
  });
  owned.push(paperMat);
  const makePaper = () => {
    const g = new InstancedBufferGeometry();
    // (A slip of paper: a small square, a little longer than wide.)
    g.setAttribute('position', new Float32BufferAttribute([-0.5, 0, -0.32, 0.5, 0, -0.32, 0.5, 0, 0.32, -0.5, 0, -0.32, 0.5, 0, 0.32, -0.5, 0, 0.32], 3));
    const seeds = new Float32Array(PAPERS * 4), colours = new Float32Array(PAPERS * 3);
    const paints = ['#7fdcb4', '#5fcf9f', '#ee5c3e', '#f3e6c8', '#1f5c5e', '#ffffff', '#f2b84b'].map((c) => new Color(c));
    for (let i = 0; i < PAPERS; i++) {
      seeds.set([i * 1.618 + 0.37, 0, 0, Math.floor(i / (PAPERS / 3))], i * 4);
      const c = paints[(i * 7 + (i >> 2)) % paints.length];
      colours.set([c.r, c.g, c.b], i * 3);
    }
    g.setAttribute('iSeed', new InstancedBufferAttribute(seeds, 4));
    g.setAttribute('iColour', new InstancedBufferAttribute(colours, 3));
    g.instanceCount = PAPERS;
    owned.push(g);
    const m = new Mesh(g, paperMat);
    m.frustumCulled = false;
    m.visible = false;
    return m;
  };


  // — Invoiced: the invoice, folded as a paper plane, flies from your truck up to the customer's crown —
  // (Its path: up from the cab in a rising curve, swinging out and round, and in at the crown's top; worked out
  // the same for the plane and the dots of its trail, behind it on the same path.)
  const PATH = /* glsl */`
    uniform float uF;
    uniform vec3 uFrom;
    vec3 flightAt( float k ) {
      k = clamp( k, 0.0, 1.0 );
      vec3 a = uFrom + vec3( 0.0, 6.0, 0.0 ), c = vec3( ${CROWN.x.toFixed(1)}, ${(CROWN.z + 2).toFixed(1)}, ${CROWN.y.toFixed(1)} );
      vec3 m = mix( a, c, 0.5 ) + vec3( 18.0, 34.0, 10.0 );
      vec3 p = mix( mix( a, m, k ), mix( m, c, k ), k );
      // (A wide easy swing out to the side and back, as a paper plane flies.)
      vec3 side = normalize( cross( c - a, vec3( 0.0, 1.0, 0.0 ) ) );
      return p + side * sin( k * 3.14159 ) * 12.0 + vec3( 0.0, sin( k * 9.42 ) * 1.2 * ( 1.0 - k ), 0.0 );
    }`;
  const flightK = /* glsl */`float ease( float t ) { return t < 0.5 ? 2.0 * t * t : 1.0 - pow( -2.0 * t + 2.0, 2.0 ) / 2.0; }`;
  const planeKMat = new ShaderMaterial({
    side: DoubleSide,
    uniforms: { uF: flightT, uFrom: from, uDim: dimU },
    vertexShader: /* glsl */`
      ${PATH}
      ${flightK}
      attribute float aShade;
      varying float vShade;
      void main() {
        float k = ease( uF / ${FLIGHT.toFixed(1)} );
        vec3 p = flightAt( k ), q = flightAt( k + 0.01 );
        vec3 f = normalize( q - p + vec3( 0.0001, 0.0, 0.0 ) );
        vec3 r = normalize( cross( f, vec3( 0.0, 1.0, 0.0 ) ) );
        float bank = 0.5 * sin( k * 6.2832 );
        vec3 u = cross( r, f );
        vec3 r2 = r * cos( bank ) + u * sin( bank ), u2 = u * cos( bank ) - r * sin( bank );
        // (Grown from nothing as it leaves the cab; gone into the crown as it arrives.)
        float size = 3.4 * smoothstep( 0.0, 0.08, k ) * ( 1.0 - smoothstep( 0.93, 1.0, k ) );
        vec3 w = p + ( f * position.x + r2 * position.z + u2 * position.y ) * size;
        vShade = aShade;
        gl_Position = projectionMatrix * viewMatrix * vec4( w, 1.0 );
      }`,
    fragmentShader: /* glsl */`
      uniform float uDim;
      varying float vShade;
      void main() { gl_FragColor = vec4( mix( vec3( 0.5, 0.86, 0.72 ), vec3( 1.0, 0.99, 0.96 ), vShade ) * uDim, 1.0 ); }`,
  });
  owned.push(planeKMat);
  const makeInvoice = () => {
    const g = new BufferGeometry();
    // (A dart: two wings folded up from a keel, nose forward (+x).)
    const P = [1, 0, 0], L = [-0.9, 0.18, -0.75], R = [-0.9, 0.18, 0.75], K = [-0.9, -0.28, 0], C = [-0.9, 0.05, 0];
    const tri = [P, L, C, P, C, R, P, K, C];
    g.setAttribute('position', new Float32BufferAttribute(tri.flat(), 3));
    g.setAttribute('aShade', new Float32BufferAttribute([1, 1, 0.8, 1, 0.8, 1, 0, 0, 0], 1));
    owned.push(g);
    const m = new Mesh(g, planeKMat);
    m.frustumCulled = false;
    m.visible = false;
    return m;
  };
  const trailMat = new ShaderMaterial({
    transparent: true, depthWrite: false, blending: NormalBlending,
    uniforms: { uF: flightT, uFrom: from, uDim: dimU },
    vertexShader: /* glsl */`
      ${PATH}
      ${flightK}
      attribute float aI;
      varying vec2 vXy;
      varying float vA;
      void main() {
        float t = uF - aI * 0.045;
        float k = ease( clamp( t / ${FLIGHT.toFixed(1)}, 0.0, 1.0 ) );
        vXy = position.xy;
        vA = ( 1.0 - aI / ${TRAIL.toFixed(1)} ) * step( 0.0, t ) * ( 1.0 - smoothstep( ${FLIGHT.toFixed(1)}, ${(FLIGHT + 0.8).toFixed(1)}, uF ) ) * smoothstep( 0.0, 0.05, k );
        vec4 p = viewMatrix * vec4( flightAt( k ), 1.0 );
        p.xy += position.xy * ( 0.75 - 0.018 * aI );
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: /* glsl */`
      uniform float uDim;
      varying vec2 vXy;
      varying float vA;
      void main() {
        float r = length( vXy );
        if ( r >= 1.0 ) discard;
        gl_FragColor = vec4( mix( vec3( 0.36, 0.8, 0.62 ), vec3( 0.55, 1.0, 0.8 ), 1.0 - uDim ), ( 1.0 - r * r ) * vA * 0.85 );
      }`,
  });
  owned.push(trailMat);
  const makeTrail = () => {
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setAttribute('aI', new InstancedBufferAttribute(new Float32Array(Array.from({ length: TRAIL }, (_, i) => i)), 1));
    g.instanceCount = TRAIL;
    owned.push(g);
    const m = new Mesh(g, trailMat);
    m.frustumCulled = false;
    m.visible = false;
    m.renderOrder = 4;
    return m;
  };
  let invoice: Mesh | null = null, trail: Mesh | null = null;


  // — by night, your truck's headlights: two soft beams on the road ahead of its cab, swinging with it as it
  // turns; bright while it drives, dipped while it stands —
  const beamMat = new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
    uniforms: { uK: { value: 0 } },
    vertexShader: /* glsl */`
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }`,
    fragmentShader: /* glsl */`
      uniform float uK;
      varying vec2 vUv;
      void main() {
        // (u: along the beam, 0 at the lamps; v: across it.) Two lamps' beams, widening and merging ahead.
        float u = vUv.x, v = vUv.y * 2.0 - 1.0;
        float w = 0.12 + 0.88 * u;
        float lamps = exp( -pow( ( v - 0.42 * ( 1.0 - u ) ) / w, 2.0 ) * 5.0 ) + exp( -pow( ( v + 0.42 * ( 1.0 - u ) ) / w, 2.0 ) * 5.0 );
        float along = smoothstep( 0.0, 0.06, u ) * pow( 1.0 - u, 1.6 );
        gl_FragColor = vec4( vec3( 1.0, 0.9, 0.7 ) * lamps * along * uK, 1.0 );
      }`,
  });
  owned.push(beamMat);
  const beamGeo = new PlaneGeometry(1, 1);
  // (Laid on the ground, its near end at the origin, reaching along +x.)
  beamGeo.rotateX(-Math.PI / 2);
  beamGeo.translate(0.5, 0, 0);
  owned.push(beamGeo);
  const beam = new Mesh(beamGeo, beamMat);
  beam.frustumCulled = false;
  beam.renderOrder = 3;
  beam.userData.glow = true;
  beam.scale.set(BEAM_REACH, 1, BEAM_WIDE);
  let lastX = NaN, lastY = 0, yaw = 0, beamK = 0, lastSeconds = 0;
  const lanePlace: Place = { x: 0, y: 0, yaw: 0 };

  // — the crown's ring of light —
  const ringMat = new MeshBasicMaterial({ color: '#7fe6bd', transparent: true, depthWrite: false, side: DoubleSide, blending: NormalBlending, toneMapped: false });
  owned.push(ringMat);
  const rings: Mesh[] = [];
  const ringGeo = new RingGeometry(0.93, 1, 96, 1);
  ringGeo.rotateX(-Math.PI / 2);
  owned.push(ringGeo);

  // — a plane's shadow —
  // (Its outline worked out at each pixel: a body, swept wings and a tail, as soft as a shadow from that high.)
  const planeMat = new ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uK: { value: 0 } },
    vertexShader: /* glsl */`
      varying vec2 vUv;
      void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }`,
    fragmentShader: /* glsl */`
      uniform float uK;
      varying vec2 vUv;
      float box( vec2 p, vec2 b ) { vec2 d = abs( p ) - b; return length( max( d, 0.0 ) ) + min( max( d.x, d.y ), 0.0 ); }
      void main() {
        vec2 p = vUv;
        float body = box( p, vec2( 0.9, 0.075 ) ) - 0.04;
        // (The wings swept back: the further out, the further back.)
        vec2 w = vec2( p.x + 0.05 + abs( p.y ) * 0.45, p.y );
        float wing = box( w, vec2( 0.11, 0.78 ) ) - 0.02;
        vec2 tl = vec2( p.x + 0.78 + abs( p.y ) * 0.4, p.y );
        float tail = box( tl, vec2( 0.06, 0.28 ) ) - 0.02;
        float d = min( body, min( wing, tail ) );
        float a = 1.0 - smoothstep( -0.05, 0.09, d );
        gl_FragColor = vec4( 0.0, 0.05, 0.06, a * uK );
      }`,
  });
  owned.push(planeMat);
  const planeGeo = new PlaneGeometry(1, 1);
  planeGeo.rotateX(-Math.PI / 2);
  owned.push(planeGeo);
  const plane = new Mesh(planeGeo, planeMat);
  plane.frustumCulled = false;
  plane.renderOrder = 1;
  plane.scale.set(30, 1, 30);
  plane.visible = false;
  let planeFrom = -1e9, px = 0, py = 0;

  return {
    at(units, x, y, facing) {
      const s = stopAt(units);
      // (The moment it is paid: once each time the journey comes to it from before.)
      if (s === PAID && stop !== PAID && stop >= 0) paidAt = now;
      // (Sent the moment it is invoiced, from where your truck is then.)
      if (s === INVOICED && stop !== INVOICED && stop >= 0 && Number.isFinite(x)) { sentAt = now; from.value.set(x, 0, y); }
      stop = s;
      truckX = x; truckY = y; truckYaw = facing ?? NaN;
    },
    build() {
      if (!lean) { paper = makePaper(); scene.add(paper); }
      invoice = makeInvoice(); trail = makeTrail();
      scene.add(invoice, trail, beam);
      for (let i = 0; i < 2; i++) {
        // each ring its own material: they fade on their own clocks
        const mat = ringMat.clone();
        owned.push(mat);
        const r = new Mesh(ringGeo, mat);
        r.position.set(CROWN.x, CROWN.z - 3.5, CROWN.y);
        r.visible = false;
        r.renderOrder = 3;
        rings.push(r);
        scene.add(r);
      }
      if (!lean) scene.add(plane);
    },
    update(seconds) {
      now = seconds;
      const dark = scene.userData.dark === true;
      // — the headlights —
      const dt = Math.min(0.1, Math.max(0, seconds - lastSeconds));
      lastSeconds = seconds;
      if (Number.isFinite(truckX)) {
        const dx = truckX - lastX, dy = truckY - lastY, moved = Math.hypot(dx, dy);
        // (Its heading from how it moved, when it moved enough to say; eased, so a turn swings the light.)
        // (Backing, it moves against its heading: then the heading stays. First seen, or jumped to another
        // place by the page, its heading is its lane's there.)
        // (Told which way the tractor faces, the light is simply there: forwards, backing or turning on the spot,
        // it points where the cab does. The guess from its movement is only for a caller that does not say.)
        if (Number.isFinite(truckYaw)) yaw = truckYaw;
        else if (!Number.isFinite(lastX) || moved >= 20) yaw = alongInto(OUR_LANE, distanceTo(OUR_LANE, { x: truckX, y: truckY }), lanePlace).yaw;
        else if (moved > 0.02) {
          let to = Math.atan2(dy, dx) - yaw;
          to -= Math.round(to / (Math.PI * 2)) * Math.PI * 2;
          if (Math.abs(to) < 2) yaw += to * Math.min(1, moved * 0.6);
        }
        const driving = moved > 0.01 && moved < 20 ? 1 : 0.6;
        beamK = Number.isFinite(lastX) ? beamK + (driving - beamK) * Math.min(1, dt * 2.5) : driving;
        lastX = truckX; lastY = truckY;
        beam.position.set(truckX + Math.cos(yaw) * NOSE, 0.5, truckY + Math.sin(yaw) * NOSE);
        beam.rotation.y = -yaw;
        beamMat.uniforms.uK.value = 0.75 * beamK;
      }
      // — Invoiced —
      const f = seconds - sentAt;
      flightT.value = f;
      dimU.value = dark ? 0.6 : 1;
      if (invoice && trail) { invoice.visible = f >= 0 && f < FLIGHT; trail.visible = !lean && f >= 0 && f < FLIGHT + 0.8; }
      // — Paid —
      const t = seconds - paidAt;
      burstT.value = t;
      if (paper) {
        paper.visible = t >= 0 && t < BURST + 2;
        paperMat.uniforms.uDim.value = dark ? 0.55 : 1;
      }
      rings.forEach((r, i) => {
        const k = (t - i * 0.7) / RING;
        r.visible = k > 0 && k < 1;
        if (!r.visible) return;
        const e = 1 - (1 - k) ** 3;
        r.scale.setScalar(16 + 46 * e);
        r.position.y = CROWN.z - 3.5 - 6 * e;
        (r.material as MeshBasicMaterial).opacity = (dark ? 0.9 : 0.7) * (1 - k) ** 1.5;
      });
      // — a plane's shadow, crossing near your truck —
      if (Number.isFinite(truckX) && !lean) {
        const run = seconds - planeFrom;
        if (run > PLANE_EVERY) { planeFrom = seconds; px = truckX - 90; py = truckY - 40; }
        const k = run / PLANE_RUN;
        plane.visible = k >= 0 && k <= 1;
        if (plane.visible) {
          // (Flying a little south of east, at a plane's ground speed seen from so high: a steady glide.)
          const dx = 0.92, dy = 0.4, len = 190 * k;
          plane.position.set(px + dx * len, 0.3, py + dy * len);
          plane.rotation.y = -Math.atan2(dy, dx);
          planeMat.uniforms.uK.value = (dark ? 0.1 : 0.2) * Math.min(1, k * 6, (1 - k) * 6);
        }
      }
    },
    dispose() { for (const o of owned) o.dispose(); },
  };
}
