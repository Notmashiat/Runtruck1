// How a frame is put on the screen: one way, by day and by night, on a computer and on a phone.
//
// The world is drawn into one picture of its own, anti-aliased (several samples a pixel, the number set by the
// quality governor, quality.ts), already in its final tones (every surface tone-maps as it is drawn, scene.ts),
// stored as the screen stores colour (sRGB, 8 bits, no banding in the dark). One pass then puts it on the
// screen, and on the way:
// - the miniature's depth of field: the top and the bottom of the screen a little out of focus, the middle
//   sharp (the camera is a model-maker's, tilted down at a table: what is out of focus depends only on how far
//   up or down the screen it is). From two blurred copies of the picture, at a half and a quarter of its size.
// - by night, the glow round what is lit (bloom): the bright parts of the picture, blurred wide at falling
//   sizes and added back.
// - a faint haze toward the top, in the page's own colour, and a gentle grade (warm by day, cool by night),
//   which leaves the page's own colour as it is, so the world still meets the page without a seam.
// - a dither too fine to see, so that the haze and the night sky's gradients never show bands.
//
// What it costs: the picture (drawn once, its samples resolved once), then the final pass, one read of each
// layer a pixel; the blurs are at a half to a sixteenth of the screen, a few reads a pixel each.
//
// The picture is drawn a little larger than the screen, its corner kept on a grid of 16 of its pixels that stays
// put on the world (scene.ts: render, `place`), and every smaller copy is an exact half of the one before: each
// pixel of every blurred copy covers the same piece of the world from one frame to the next while the camera
// glides by whole pixels, so the blurs and the glow keep their shape and never shimmer. The final pass reads the
// picture back at the screen's pixel plus that whole-pixel offset.
import {
  Color, HalfFloatType, LinearFilter, Mesh, OrthographicCamera, BufferGeometry, Float32BufferAttribute,
  ShaderMaterial, SRGBColorSpace, UnsignedByteType, Vector2, Vector4, WebGLRenderTarget,
  type Camera, type Scene, type Texture, type WebGLRenderer,
} from 'three';

const FULL = /* glsl */`
  varying vec2 vUv;
  void main() {
    vUv = position.xy * 0.5 + 0.5;
    gl_Position = vec4( position.xy, 0.0, 1.0 );
  }`;

// Down to half the size: four reads round the pixel's corners and one in its middle (the "dual filter"), keeping
// only what is bright enough to glow when `uFrom` >= 0.
const DOWN = /* glsl */`
  uniform sampler2D tSrc;
  uniform vec2 uTexel;
  uniform float uFrom;
  varying vec2 vUv;
  vec3 keep( vec3 c ) {
    if ( uFrom < 0.0 ) return c;
    // By brightness: a lit window's warm light glows a little, a lamp's near-white one far more (the picture
    // is already in its final tones, so what was far brighter than white, a lamp, is told by being near it).
    float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
    return c * smoothstep( uFrom, uFrom + 0.2, l ) * ( 1.0 + 6.0 * smoothstep( 0.72, 0.86, l ) );
  }
  void main() {
    vec3 c = keep( texture2D( tSrc, vUv ).rgb ) * 4.0;
    c += keep( texture2D( tSrc, vUv + vec2( -1.0, -1.0 ) * uTexel ).rgb );
    c += keep( texture2D( tSrc, vUv + vec2( 1.0, -1.0 ) * uTexel ).rgb );
    c += keep( texture2D( tSrc, vUv + vec2( -1.0, 1.0 ) * uTexel ).rgb );
    c += keep( texture2D( tSrc, vUv + vec2( 1.0, 1.0 ) * uTexel ).rgb );
    gl_FragColor = vec4( c / 8.0, 1.0 );
  }`;

// Up to twice the size, softly (eight reads), added to what was there at that size on the way down.
const UP = /* glsl */`
  uniform sampler2D tSrc;
  uniform sampler2D tAdd;
  uniform vec2 uTexel;
  uniform float uSpread;
  varying vec2 vUv;
  void main() {
    vec3 c = texture2D( tSrc, vUv + vec2( -2.0, 0.0 ) * uTexel ).rgb + texture2D( tSrc, vUv + vec2( 2.0, 0.0 ) * uTexel ).rgb
      + texture2D( tSrc, vUv + vec2( 0.0, -2.0 ) * uTexel ).rgb + texture2D( tSrc, vUv + vec2( 0.0, 2.0 ) * uTexel ).rgb;
    c += 2.0 * ( texture2D( tSrc, vUv + vec2( -1.0, -1.0 ) * uTexel ).rgb + texture2D( tSrc, vUv + vec2( 1.0, -1.0 ) * uTexel ).rgb
      + texture2D( tSrc, vUv + vec2( -1.0, 1.0 ) * uTexel ).rgb + texture2D( tSrc, vUv + vec2( 1.0, 1.0 ) * uTexel ).rgb );
    gl_FragColor = vec4( texture2D( tAdd, vUv ).rgb + c / 12.0 * uSpread, 1.0 );
  }`;

const FINAL = /* glsl */`
  uniform sampler2D tMain;
  uniform vec4 uPlace;      // where the screen's pixels are in the picture (offset, x and y from the bottom) and the screen's size
  uniform sampler2D tNear;
  uniform sampler2D tFar;
  uniform sampler2D tBloom;
  uniform vec2 uFarTexel;
  uniform vec4 uDof;        // on, the focus (0 the top of the screen, 1 the bottom), how blurred the top and the bottom are (0..1)
  uniform vec2 uBloom;      // on, how strong
  uniform vec3 uPaper;
  uniform vec3 uTint;
  uniform vec4 uGrade;      // the lift of the darks, the saturation, the haze
  varying vec2 vUv;
  vec3 toScreen( vec3 c ) {
    c = clamp( c, 0.0, 1.0 );
    return mix( c * 12.92, 1.055 * pow( c, vec3( 1.0 / 2.4 ) ) - 0.055, step( 0.0031308, c ) );
  }
  // The grade, as the screen shows colour: a tint, the darks lifted a little toward it, a touch more colour;
  // the less, the nearer a colour is to the page's own (so the page's colour stays exactly as it is).
  vec3 grade( vec3 d, vec3 p ) {
    float l = dot( d, vec3( 0.2126, 0.7152, 0.0722 ) );
    float k = clamp( abs( l - dot( p, vec3( 0.2126, 0.7152, 0.0722 ) ) ) * 5.0 + length( d - p ) * 2.0, 0.0, 1.0 );
    vec3 g = d * uTint;
    g = uGrade.x * uTint + g * ( 1.0 - uGrade.x );
    g = mix( vec3( dot( g, vec3( 0.2126, 0.7152, 0.0722 ) ) ), g, uGrade.y );
    return mix( d, g, k );
  }
  uniform vec2 uSize;       // the picture's size
  void main() {
    vec2 uv = ( gl_FragCoord.xy + uPlace.xy ) / uSize;
    vec3 c = texture2D( tMain, uv ).rgb;
    float y = 1.0 - gl_FragCoord.y / uPlace.w;
    if ( uDof.x > 0.5 ) {
      // Sharp in a wide band about the focus, out of focus toward the top and the bottom.
      float f = uDof.y;
      float b = ( 1.0 - smoothstep( 0.02, max( 0.03, f - 0.3 ), y ) ) * uDof.z + smoothstep( min( 0.97, f + 0.3 ), 0.98, y ) * uDof.w;
      if ( b > 0.004 ) {
        vec3 near = texture2D( tNear, uv ).rgb;
        vec3 far = 0.25 * ( texture2D( tFar, uv + vec2( -0.5, -0.5 ) * uFarTexel ).rgb + texture2D( tFar, uv + vec2( 0.5, -0.5 ) * uFarTexel ).rgb
          + texture2D( tFar, uv + vec2( -0.5, 0.5 ) * uFarTexel ).rgb + texture2D( tFar, uv + vec2( 0.5, 0.5 ) * uFarTexel ).rgb );
        c = b < 0.5 ? mix( c, near, b * 2.0 ) : mix( near, far, b * 2.0 - 1.0 );
      }
    }
    if ( uBloom.x > 0.5 ) c += texture2D( tBloom, uv ).rgb * uBloom.y;
    c = mix( c, uPaper, uGrade.z * ( 1.0 - smoothstep( 0.0, 0.32, y ) ) );
    vec3 d = grade( toScreen( c ), toScreen( uPaper ) );
    // (A dither of under half a step, the same each frame, so no gradient shows bands.)
    float n = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
    gl_FragColor = vec4( d + ( n - 0.5 ) / 255.0, 1.0 );
  }`;

// (How long a change of tier takes to fade the depth of field or the glow in or out, seconds.)
const FADE = 0.45;
export interface PostSettings { samples: number; dof: boolean; bloomMips: number }

export class Post {
  main: WebGLRenderTarget;
  // The depth of field's focus (0 the top of the screen, 1 the bottom) and how blurred the top and the bottom are,
  // in CSS pixels; the bloom's strength (0: none) and spread (0..1); the look.
  focus = 0.5;
  blurTop = 2.6;
  blurBottom = 1.6;
  bloom = 0;
  bloomSpread = 0.5;
  bloomFrom = 0.7;
  readonly paper = new Color();
  readonly tint = new Color(1, 1, 1);
  lift = 0;
  saturation = 1;
  haze = 0;

  private settings: PostSettings = { samples: 4, dof: false, bloomMips: 0 };
  // How far the depth of field and the glow are faded in (0 to 1): a change of tier fades them over FADE seconds
  // rather than switching them from one frame to the next. (And the glow's sizes while it fades out.)
  private dofK = -1;
  private glowK = -1;
  private glowMips = 0;
  private fadedAt = 0;
  private size = new Vector2(1, 1);        // the picture's (larger than the screen)
  private screen = new Vector2(1, 1);      // the screen's
  private dpr = 1;
  private near: WebGLRenderTarget | null = null;
  private far: WebGLRenderTarget | null = null;
  private downs: WebGLRenderTarget[] = [];
  private ups: WebGLRenderTarget[] = [];
  private readonly quad: Mesh;
  private readonly cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly down: ShaderMaterial;
  private readonly up: ShaderMaterial;
  private readonly last: ShaderMaterial;
  private readonly glowType: typeof HalfFloatType | typeof UnsignedByteType;

  private readonly renderer: WebGLRenderer;

  constructor(renderer: WebGLRenderer) {
    this.renderer = renderer;
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.down = new ShaderMaterial({ vertexShader: FULL, fragmentShader: DOWN, depthTest: false, depthWrite: false, uniforms: { tSrc: { value: null }, uTexel: { value: new Vector2() }, uFrom: { value: -1 } } });
    this.up = new ShaderMaterial({ vertexShader: FULL, fragmentShader: UP, depthTest: false, depthWrite: false, uniforms: { tSrc: { value: null }, tAdd: { value: null }, uTexel: { value: new Vector2() }, uSpread: { value: 1 } } });
    this.last = new ShaderMaterial({
      vertexShader: FULL, fragmentShader: FINAL, depthTest: false, depthWrite: false,
      uniforms: {
        tMain: { value: null }, tNear: { value: null }, tFar: { value: null }, tBloom: { value: null },
        uPlace: { value: new Vector4() }, uSize: { value: new Vector2(1, 1) },
        uFarTexel: { value: new Vector2() }, uDof: { value: new Vector4() }, uBloom: { value: new Vector2() },
        uPaper: { value: this.paper }, uTint: { value: this.tint }, uGrade: { value: new Vector4() },
      },
    });
    this.quad = new Mesh(g, this.last);
    this.quad.frustumCulled = false;
    // (The glow adds up over its sizes past 1: kept in half floats where the graphics card can draw them.)
    this.glowType = renderer.extensions.has('EXT_color_buffer_float') ? HalfFloatType : UnsignedByteType;
    this.main = this.target(1, 1, this.settings.samples);
  }

  private target(w: number, h: number, samples = -1, type: typeof HalfFloatType | typeof UnsignedByteType = UnsignedByteType) {
    // (samples -1: a layer of the post's own, with no depth.)
    const t = new WebGLRenderTarget(w, h, {
      samples: Math.max(0, Math.min(samples, this.renderer.capabilities.maxSamples)),
      type, minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false,
      depthBuffer: samples >= 0, stencilBuffer: false,
      // (Only its colour is wanted once its samples are resolved: see slim.)
      resolveDepthBuffer: false,
    });
    if (type === UnsignedByteType) t.texture.colorSpace = SRGBColorSpace;
    return t;
  }

  // A picture drawn with several samples a pixel is kept twice by three.js: the samples, colour and depth, and the
  // resolved picture, which it gives a full-size depth buffer of its own as well. Nothing reads that depth (the
  // passes read the colour alone), so once three.js has set the picture up its depth buffer is let go: a fifth
  // of what the picture takes (22 MB on a 13-inch laptop's screen).
  private slimmed = new WeakSet<WebGLRenderTarget>();
  private slim(t: WebGLRenderTarget) {
    if (this.slimmed.has(t) || t.samples <= 0) return;
    const p = this.renderer.properties.get(t) as { __webglFramebuffer?: WebGLFramebuffer; __webglDepthbuffer?: WebGLRenderbuffer | null };
    if (!p.__webglFramebuffer) return;
    this.slimmed.add(t);
    if (!p.__webglDepthbuffer) return;
    const gl = this.renderer.getContext(), state = this.renderer.state;
    state.bindFramebuffer(gl.FRAMEBUFFER, p.__webglFramebuffer);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, null);
    gl.deleteRenderbuffer(p.__webglDepthbuffer);
    p.__webglDepthbuffer = null;
    state.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  // While the world is far off the screen (the page read on past it), its layers are let go, and made again before
  // it comes back: they are most of what it holds on the graphics card. (`main` is kept as a pixel, so that
  // nothing that reads it ever finds none.)
  private freed = false;
  free() {
    if (this.freed) return;
    this.freed = true;
    this.main.dispose();
    this.main = this.target(1, 1, this.settings.samples);
    for (const t of [this.near, this.far, ...this.downs, ...this.ups]) t?.dispose();
    this.near = this.far = null;
    this.downs = []; this.ups = [];
  }
  get isFree() { return this.freed; }
  restore() {
    if (!this.freed) return;
    this.freed = false;
    const w = this.size.x, h = this.size.y;
    this.size.set(0, 0);
    this.configure(this.screen.x, this.screen.y, w, h, this.dpr, this.settings);
  }

  // The size of the screen (the canvas) and of the picture drawn round it (a multiple of 16 each way, at least),
  // in the drawing's own pixels, and those to a CSS pixel; and what it takes (the governor's: samples, depth of
  // field, bloom). Reallocates only what changed.
  configure(cw: number, ch: number, w: number, h: number, dpr: number, s: PostSettings) {
    w = Math.max(16, Math.round(w)); h = Math.max(16, Math.round(h));
    const resized = w !== this.size.x || h !== this.size.y;
    this.size.set(w, h);
    this.screen.set(Math.max(1, Math.round(cw)), Math.max(1, Math.round(ch)));
    this.dpr = dpr;
    if (resized || s.samples !== this.settings.samples) {
      this.main.dispose();
      this.main = this.target(w, h, s.samples);
    }
    this.settings = { ...s };
    // (Exact divisions, so that each smaller copy's pixel is a whole block of the picture's.)
    const half = (k: number) => [Math.max(1, Math.floor(w / k)), Math.max(1, Math.floor(h / k))] as const;
    // (The first time, as they are; after, faded.)
    if (this.dofK < 0) this.dofK = s.dof ? 1 : 0;
    if (this.glowK < 0) this.glowK = s.bloomMips > 0 ? 1 : 0;
    if (s.bloomMips > 0) this.glowMips = s.bloomMips;
    if (s.dof || (this.dofK > 0 && resized)) {
      if (!this.near || resized) { this.near?.dispose(); this.near = this.target(...half(2)); }
      if (!this.far || resized) { this.far?.dispose(); this.far = this.target(...half(4)); }
    }
    if (this.glowMips > 0 && (resized || this.downs.length < this.glowMips)) {
      for (const t of [...this.downs, ...this.ups]) t.dispose();
      this.downs = []; this.ups = [];
      for (let i = 0; i < Math.max(this.glowMips, 4); i++) {
        this.downs.push(this.target(...half(2 << i), -1, this.glowType));
        this.ups.push(this.target(...half(2 << i), -1, this.glowType));
      }
    }
  }

  // Where the screen's corner is in the picture, in its pixels from the picture's top left (whole pixels).
  place(x: number, y: number) {
    const u = this.last.uniforms;
    (u.uPlace.value as Vector4).set(x, this.size.y - y - this.screen.y, this.screen.x, this.screen.y);
    (u.uSize.value as Vector2).copy(this.size);
  }

  private pass(m: ShaderMaterial, to: WebGLRenderTarget | null) {
    this.quad.material = m;
    this.renderer.setRenderTarget(to);
    this.renderer.render(this.quad, this.cam);
  }

  private halve(src: Texture, w: number, h: number, to: WebGLRenderTarget, from: number) {
    this.down.uniforms.tSrc.value = src;
    (this.down.uniforms.uTexel.value as Vector2).set(1 / w, 1 / h);
    this.down.uniforms.uFrom.value = from;
    this.pass(this.down, to);
  }

  // How blurred a blur of `css` CSS pixels is, as a share of the two copies: the half-size one is about 2 of the
  // screen's pixels across its blur, the quarter-size about 5.5.
  private blurShare(css: number) {
    const px = css * this.dpr;
    return px <= 2 ? (px / 2) * 0.5 : 0.5 + Math.min(1, (px - 2) / 3.5) * 0.5;
  }

  render(scene: Scene, camera: Camera) {
    const r = this.renderer, s = this.settings;
    const now = performance.now(), step = this.fadedAt ? Math.min(0.1, (now - this.fadedAt) / 1000) / FADE : 1;
    this.fadedAt = now;
    this.dofK = s.dof ? Math.min(1, this.dofK + step) : Math.max(0, this.dofK - step);
    this.glowK = s.bloomMips > 0 ? Math.min(1, this.glowK + step) : Math.max(0, this.glowK - step);
    const dofK = this.dofK * this.dofK * (3 - 2 * this.dofK), glowK = this.glowK * this.glowK * (3 - 2 * this.glowK);
    if (this.freed) this.restore();
    r.setRenderTarget(this.main);
    r.render(scene, camera);
    this.slim(this.main);
    const w = this.size.x, h = this.size.y;
    const u = this.last.uniforms;
    u.tMain.value = this.main.texture;
    const dof = dofK > 0 && !!this.near && !!this.far;
    if (dof && this.near && this.far) {
      this.halve(this.main.texture, w, h, this.near, -1);
      this.halve(this.near.texture, this.near.width, this.near.height, this.far, -1);
      u.tNear.value = this.near.texture;
      u.tFar.value = this.far.texture;
      (u.uFarTexel.value as Vector2).set(1 / this.far.width, 1 / this.far.height);
      (u.uDof.value as Vector4).set(1, this.focus, this.blurShare(this.blurTop) * dofK, this.blurShare(this.blurBottom) * dofK);
    } else (u.uDof.value as Vector4).set(0, 0.5, 0, 0);
    const mips = glowK > 0 ? Math.min(this.glowMips, this.downs.length) : 0;
    if (this.bloom > 0 && mips > 0) {
      this.halve(this.main.texture, w, h, this.downs[0], this.bloomFrom);
      for (let i = 1; i < mips; i++) this.halve(this.downs[i - 1].texture, this.downs[i - 1].width, this.downs[i - 1].height, this.downs[i], -1);
      let top = this.downs[mips - 1];
      for (let i = mips - 2; i >= 0; i--) {
        this.up.uniforms.tSrc.value = top.texture;
        this.up.uniforms.tAdd.value = this.downs[i].texture;
        (this.up.uniforms.uTexel.value as Vector2).set(0.5 / top.width, 0.5 / top.height);
        this.up.uniforms.uSpread.value = 0.55 + this.bloomSpread * 0.7;
        this.pass(this.up, this.ups[i]);
        top = this.ups[i];
      }
      u.tBloom.value = top.texture;
      (u.uBloom.value as Vector2).set(1, (this.bloom / Math.max(1, mips * 0.3)) * glowK);
    } else (u.uBloom.value as Vector2).set(0, 0);
    (u.uGrade.value as Vector4).set(this.lift, this.saturation, this.haze, 0);
    // (Unused layers are read from the picture itself, which is always there.)
    if (!dof) { u.tNear.value = this.main.texture; u.tFar.value = this.main.texture; }
    if (!(this.bloom > 0 && mips > 0)) u.tBloom.value = this.main.texture;
    this.pass(this.last, null);
  }

  // Every pass's program, made up front (so none is made in the middle of the animation).
  compile() {
    const r = this.renderer;
    for (const [m, to] of [[this.down, this.main], [this.up, this.main], [this.last, null]] as const) {
      this.quad.material = m;
      r.setRenderTarget(to);
      r.compile(this.quad, this.cam);
    }
    r.setRenderTarget(null);
  }

  dispose() {
    for (const t of [this.main, this.near, this.far, ...this.downs, ...this.ups]) t?.dispose();
    for (const m of [this.down, this.up, this.last]) m.dispose();
    this.quad.geometry.dispose();
  }
}
