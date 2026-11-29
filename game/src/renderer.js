// The renderer: sky, voxel terrain with baked AO, a living water plane, particles and overlay.
import { SX, SZ, SY, PALETTE, SUN_DIR } from './config.js';

const SKY_VS = `#version 300 es
in vec2 aPos;
out vec2 vUv;
void main() { vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }`;

const SKY_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform mat4 uInvViewProj;
uniform vec3 uCam;
uniform vec3 uSunDir;
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uSunColor;
uniform vec3 uFogColor;
uniform float uTime;
uniform float uUnderwater;
out vec4 outColor;

float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
float noise(vec2 p){
  vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  float a=hash(i), b=hash(i+vec2(1,0)), c=hash(i+vec2(0,1)), d=hash(i+vec2(1,1));
  return mix(mix(a,b,f.x), mix(c,d,f.x), f.y);
}
float fbm(vec2 p){
  float s=0.0, a=0.5;
  for(int i=0;i<5;i++){ s+=a*noise(p); p*=2.03; a*=0.5; }
  return s;
}
void main(){
  vec2 ndc = vUv * 2.0 - 1.0;
  vec4 far = uInvViewProj * vec4(ndc, 1.0, 1.0);
  vec3 dir = normalize(far.xyz / far.w - uCam);
  float h = clamp(dir.y, 0.0, 1.0);
  vec3 low = uHorizon;
  vec3 mid = mix(uHorizon, uZenith, 0.55) * vec3(0.94, 0.99, 1.02);
  vec3 col = mix(low, mid, smoothstep(0.0, 0.22, h));
  col = mix(col, uZenith, smoothstep(0.22, 0.85, h));

  float sunDot = max(dot(dir, uSunDir), 0.0);
  col += uSunColor * pow(sunDot, 1400.0) * 5.0;
  col += uSunColor * pow(sunDot, 42.0) * 0.55;
  col += uSunColor * pow(sunDot, 6.0) * 0.18;
  col += uHorizon * pow(1.0 - abs(dir.y - 0.02), 12.0) * 0.30;

  // thin, high cloud bands
  float cl = fbm(vec2(atan(dir.z, dir.x) * 2.1, dir.y * 9.0) + vec2(uTime*0.006, 0.0));
  float band = smoothstep(0.56, 0.80, cl) * smoothstep(0.02, 0.18, dir.y) * (1.0 - smoothstep(0.50, 0.85, dir.y));
  col = mix(col, mix(uHorizon, vec3(1.0,0.96,0.90), 0.6), band * 0.20);

  // below the true horizon: haze that meets the sea, never a dark band
  vec3 belowSea = uFogColor * vec3(0.97, 0.99, 1.0);
  col = mix(col, belowSea, smoothstep(0.012, -0.06, dir.y));
  // underwater: the sky becomes a bright, moving ceiling
  col = mix(col, vec3(0.06,0.38,0.42) * (0.5 + h*0.85), uUnderwater * 0.92);
  outColor = vec4(col, 1.0);
}`;

const TERRAIN_VS = `#version 300 es
in vec3 aPos;
in vec3 aColor;
in float aNormal;
in float aAO;
in float aGlow;
in float aSky;
uniform mat4 uViewProj;
out vec3 vColor; out vec3 vNormal; out vec3 vWorld;
out float vAO; out float vGlow; out float vSky;
const vec3 N[6] = vec3[6](vec3(1,0,0), vec3(-1,0,0), vec3(0,1,0), vec3(0,-1,0), vec3(0,0,1), vec3(0,0,-1));
void main(){
  vWorld = aPos;
  vColor = aColor;
  vNormal = N[int(aNormal)];
  vAO = aAO; vGlow = aGlow; vSky = aSky;
  gl_Position = uViewProj * vec4(aPos, 1.0);
}`;

const TERRAIN_FS = `#version 300 es
precision highp float;
in vec3 vColor; in vec3 vNormal; in vec3 vWorld;
in float vAO; in float vGlow; in float vSky;
uniform vec3 uCam;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uFogColor;
  uniform float uWaterLevel;
uniform float uHighTide;
uniform float uTime;
uniform vec3 uDeepWater;
uniform highp sampler2DShadow uShadow;
uniform mat4 uLightVP;
uniform float uShadowOn;

float sunShadow(vec4 lightPos, float ndl){
  vec3 p = lightPos.xyz / lightPos.w * 0.5 + 0.5;
  if (p.x < 0.001 || p.x > 0.999 || p.y < 0.001 || p.y > 0.999 || p.z > 0.999) return 1.0;
  float bias = max(0.0009 * (1.0 - ndl), 0.0004);
  if (uShadowOn < 0.5) return 1.0;
  float s = 0.0;
  for (int x = -1; x <= 1; x++) {
    for (int y = -1; y <= 1; y++) {
      s += texture(uShadow, vec3(p.xy + vec2(float(x), float(y)) * 0.00075, p.z - bias));
    }
  }
  return s / 9.0;
}
out vec4 outColor;

float hash(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719)))*43758.5453); }

void main(){
  vec3 n = normalize(vNormal);
  float sun = max(dot(n, uSunDir), 0.0);
  float sky = 0.22 + vSky * 0.78;
  vec3 warmSun = vec3(1.14, 1.02, 0.86);
  vec3 coolShadow = vec3(0.60, 0.76, 1.02);
  vec4 lightPos = uLightVP * vec4(vWorld + n * 0.05, 1.0);
  float shadow = sunShadow(lightPos, sun);
  vec3 ambient = vColor * (0.30 + sky * 0.18) * coolShadow;
  vec3 direct = vColor * warmSun * sun * (0.74 + vSky * 0.58) * shadow;
  vec3 col = ambient + direct;
  col *= 0.56 + 0.44 * vAO;

  // a touch of saturation, so limestone, coral and moss keep their identities
  float luma = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(vec3(luma), col, 1.30);

  // per-block stone variation, then a soft bevel so every block reads as a block
  vec3 cell = floor(vWorld);
  float blockTone = hash(cell) * 0.08 - 0.04;
  vec3 fine = floor(vWorld * 8.0);
  float grain = hash(fine) * 0.07 - 0.035;
  col *= 1.0 + blockTone + grain;
  vec3 an = abs(n);
  vec2 uv = an.x > 0.5 ? vWorld.zy : (an.y > 0.5 ? vWorld.xz : vWorld.xy);
  vec2 f = fract(uv);
  float edge = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y));
  col *= mix(0.58, 1.0, smoothstep(0.0, 0.075, edge));

  // the wrack line: every stone carries the mark of the last high tide
  float wrack = smoothstep(0.62, 0.06, abs(vWorld.y - uHighTide)) * (1.0 - an.y) * smoothstep(0.35, 0.8, vSky);
  col *= 1.0 - 0.20 * wrack;

  // soft highlight shoulder, so sunlit limestone keeps its detail
  col = col / (1.0 + max(col - 0.88, 0.0) * 0.65);

  // horizontal strata, strongest on the vertical faces of pale stone
  float strata = sin(vWorld.y * 2.4 + blockTone * 9.0) * 0.045;
  col *= 1.0 + strata * (1.0 - an.y) * smoothstep(0.3, 0.9, vSky);

  col += vColor * vGlow * (0.55 + 0.25 * sin(uTime * 1.6 + vWorld.x * 0.7 + vWorld.z * 0.9));

  // under the waterline: depth tint and moving caustic light
  if (vWorld.y < uWaterLevel) {
    float depth = clamp((uWaterLevel - vWorld.y) / 9.0, 0.0, 1.0);
    col = mix(col, uDeepWater, 0.20 + depth * 0.42);
    float c = sin(vWorld.x * 0.9 + uTime * 0.9) * sin(vWorld.z * 1.1 - uTime * 0.7);
    col += vec3(0.35,0.62,0.60) * max(c, 0.0) * 0.09 * (1.0 - depth * 0.5);
  }

  float dist = length(vWorld - uCam);
  float fog = 1.0 - exp(-dist * 0.0031);
  fog = pow(fog, 1.8);
  vec3 fogCol = uFogColor * mix(vec3(1.02,0.98,0.93), vec3(1.0), smoothstep(20.0, 55.0, vWorld.y));
  col = mix(col, fogCol, clamp(fog, 0.0, 0.80));
  col = col / (1.0 + max(col - 0.90, 0.0) * 0.55);
  outColor = vec4(col, 1.0);
}`;

const WATER_VS = `#version 300 es
in vec2 aXZ;
uniform mat4 uViewProj;
uniform float uLevel;
uniform float uTime;
out vec3 vWorld;
void main(){
  float x = aXZ.x, z = aXZ.y;
  float w = sin(x * 0.31 + uTime * 0.9) * 0.045 + sin(z * 0.27 - uTime * 0.7) * 0.045
          + sin((x + z) * 0.13 + uTime * 0.4) * 0.06;
  vWorld = vec3(x, uLevel + w, z);
  gl_Position = uViewProj * vec4(vWorld, 1.0);
}`;

const WATER_FS = `#version 300 es
precision highp float;
in vec3 vWorld;
uniform vec3 uCam;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uShallow;
uniform vec3 uDeep;
uniform vec3 uFogColor;
uniform float uTime;
uniform float uLevel;
uniform sampler2D uHeights;
out vec4 outColor;
void main(){
  vec2 q = vWorld.xz / vec2(${SX}.0, ${SZ}.0);
  float inside = step(0.0, q.x) * step(q.x, 1.0) * step(0.0, q.y) * step(q.y, 1.0);
  // outside the atoll the sea floor is the open ocean, never a hole in the world
  float terrain = mix(-6.0, texture(uHeights, clamp(q, 0.0, 1.0)).r * 72.0, inside);
  if (terrain > uLevel - 0.15) discard;

  vec3 view = normalize(uCam - vWorld);
  float fres = pow(1.0 - clamp(view.y, 0.0, 1.0), 2.4);
  vec3 n = normalize(vec3(
    sin(vWorld.x * 0.55 + uTime * 1.1) * 0.12 + sin(vWorld.z * 0.9 + uTime * 0.6) * 0.05,
    1.0,
    cos(vWorld.z * 0.48 - uTime * 0.9) * 0.12 + cos(vWorld.x * 0.8 - uTime * 0.5) * 0.05));

  float depth = clamp((uLevel - terrain) / 7.0, 0.0, 1.0);
  vec3 col = mix(uShallow, uDeep, depth * 0.95);
  col = mix(col, uFogColor * 0.98, fres * 0.32);

  vec3 h = normalize(view + uSunDir);
  float spec = pow(max(dot(n, h), 0.0), 220.0);
  col += uSunColor * spec * 1.15;

  // shoreline foam and lace
  float shore = 1.0 - smoothstep(0.0, 1.4, uLevel - terrain);
  float lace = sin(vWorld.x * 3.2 + uTime * 1.4) * sin(vWorld.z * 3.0 - uTime * 1.1);
  col = mix(col, vec3(0.94,0.99,0.97), shore * (0.45 + 0.25 * lace));
  float sparkle = pow(max(0.0, sin(vWorld.x * 2.7 + uTime) * sin(vWorld.z * 2.3 - uTime * 1.3)), 18.0);
  col += vec3(1.0,0.98,0.9) * sparkle * 0.07;

  float dist = length(vWorld - uCam);
  col = mix(col, uFogColor, clamp(1.0 - exp(-dist * 0.0055), 0.0, 0.94));
  outColor = vec4(col, mix(0.66, 0.93, depth) * (1.0 - fres * 0.12) + shore * 0.1);
}`;

const PART_VS = `#version 300 es
in vec3 aPos;
in vec3 aColor;
in float aSize;
uniform mat4 uViewProj;
uniform vec3 uCam;
out vec3 vColor;
out float vFade;
void main(){
  vec4 clip = uViewProj * vec4(aPos, 1.0);
  gl_Position = clip;
  gl_PointSize = clamp(aSize * 380.0 / max(1.0, length(aPos - uCam)), 1.0, 42.0);
  vColor = aColor;
  vFade = 1.0;
}`;

const PART_FS = `#version 300 es
precision highp float;
in vec3 vColor;
out vec4 outColor;
void main(){
  vec2 d = gl_PointCoord - 0.5;
  float r = length(d);
  if (r > 0.5) discard;
  float a = smoothstep(0.5, 0.05, r);
  outColor = vec4(vColor, a * 0.9);
}`;

const DOME_VS = `#version 300 es
in vec3 aPos;
uniform mat4 uViewProj;
uniform vec3 uCenter;
uniform float uRadius;
out vec3 vWorld;
out vec3 vN;
void main(){
  vN = aPos;
  vWorld = uCenter + aPos * uRadius;
  gl_Position = uViewProj * vec4(vWorld, 1.0);
}`;

const DOME_FS = `#version 300 es
precision highp float;
in vec3 vWorld;
in vec3 vN;
uniform vec3 uCam;
uniform float uTime;
out vec4 outColor;
void main(){
  vec3 v = normalize(uCam - vWorld);
  float fres = pow(1.0 - abs(dot(normalize(vN), v)), 2.2);
  float shimmer = 0.75 + 0.25 * sin(uTime * 1.7 + vWorld.y * 1.3);
  vec3 col = mix(vec3(0.35, 0.86, 0.95), vec3(0.86, 1.0, 1.0), fres);
  float a = (0.045 + fres * 0.42) * shimmer;
  outColor = vec4(col * a, a);
}`;

const DEPTH_VS = `#version 300 es
in vec3 aPos;
uniform mat4 uLightVP;
void main(){ gl_Position = uLightVP * vec4(aPos, 1.0); }`;

const DEPTH_FS = `#version 300 es
precision mediump float;
void main(){}`;

const LINE_VS = `#version 300 es
in vec3 aPos;
uniform mat4 uViewProj;
void main(){ gl_Position = uViewProj * vec4(aPos, 1.0); }`;

const LINE_FS = `#version 300 es
precision highp float;
uniform vec4 uColor;
out vec4 outColor;
void main(){ outColor = uColor; }`;

const OVERLAY_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform float uTime;
uniform float uOxygen;
uniform vec3 uTint;
out vec4 outColor;
void main(){
  vec2 p = vUv - 0.5;
  float vig = smoothstep(0.30, 0.86, length(p) * 1.35);
  float caust = sin(vUv.x * 34.0 + uTime * 0.9) * sin(vUv.y * 27.0 - uTime * 0.7);
  vec3 col = uTint * (0.20 + 0.10 * caust);
  float a = 0.30 + vig * 0.45;
  if (uOxygen < 30.0) a += (1.0 - uOxygen / 30.0) * 0.16 * (0.6 + 0.4 * sin(uTime * 3.0));
  outColor = vec4(col, clamp(a, 0.0, 0.85));
}`;

// ---- small matrix helpers ----
export function perspective(fovy, aspect, near, far) {
  const f = 1 / Math.tan(fovy / 2);
  const nf = 1 / (near - far);
  return new Float32Array([
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, (far + near) * nf, -1,
    0, 0, 2 * far * near * nf, 0,
  ]);
}

export function lookAt(eye, center, up) {
  let zx = eye[0] - center[0], zy = eye[1] - center[1], zz = eye[2] - center[2];
  let l = Math.hypot(zx, zy, zz) || 1;
  zx /= l; zy /= l; zz /= l;
  let xx = up[1] * zz - up[2] * zy;
  let xy = up[2] * zx - up[0] * zz;
  let xz = up[0] * zy - up[1] * zx;
  l = Math.hypot(xx, xy, xz) || 1;
  xx /= l; xy /= l; xz /= l;
  const yx = zy * xz - zz * xy;
  const yy = zz * xx - zx * xz;
  const yz = zx * xy - zy * xx;
  return new Float32Array([
    xx, yx, zx, 0,
    xy, yy, zy, 0,
    xz, yz, zz, 0,
    -(xx * eye[0] + xy * eye[1] + xz * eye[2]),
    -(yx * eye[0] + yy * eye[1] + yz * eye[2]),
    -(zx * eye[0] + zy * eye[1] + zz * eye[2]),
    1,
  ]);
}

export function ortho(l, r, b, t, n, f) {
  return new Float32Array([
    2 / (r - l), 0, 0, 0,
    0, 2 / (t - b), 0, 0,
    0, 0, -2 / (f - n), 0,
    -(r + l) / (r - l), -(t + b) / (t - b), -(f + n) / (f - n), 1,
  ]);
}

export function multiply(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
  }
  return o;
}

function invert(m) {
  const o = new Float32Array(16);
  const a00 = m[0], a01 = m[1], a02 = m[2], a03 = m[3];
  const a10 = m[4], a11 = m[5], a12 = m[6], a13 = m[7];
  const a20 = m[8], a21 = m[9], a22 = m[10], a23 = m[11];
  const a30 = m[12], a31 = m[13], a32 = m[14], a33 = m[15];
  const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10;
  const b02 = a00 * a13 - a03 * a10, b03 = a01 * a12 - a02 * a11;
  const b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12;
  const b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30;
  const b08 = a20 * a33 - a23 * a30, b09 = a21 * a32 - a22 * a31;
  const b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
  let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
  if (!det) return o;
  det = 1 / det;
  o[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det;
  o[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det;
  o[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det;
  o[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det;
  o[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det;
  o[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det;
  o[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det;
  o[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det;
  o[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det;
  o[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det;
  o[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det;
  o[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
  o[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det;
  o[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
  o[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det;
  o[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
  return o;
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
    if (!this.gl) throw new Error('WebGL2 is not available in this browser.');
    const gl = this.gl;
    this.width = canvas.width;
    this.height = canvas.height;

    this.skyProg = this.program(SKY_VS, SKY_FS);
    this.terrainProg = this.program(TERRAIN_VS, TERRAIN_FS, [[0, 'aPos']]);
    this.waterProg = this.program(WATER_VS, WATER_FS);
    this.partProg = this.program(PART_VS, PART_FS);
    this.lineProg = this.program(LINE_VS, LINE_FS);
    this.domeProg = this.program(DOME_VS, DOME_FS);
    this.depthProg = this.program(DEPTH_VS, DEPTH_FS, [[0, 'aPos']]);
    this.buildShadow();
    this.overlayProg = this.program(SKY_VS, OVERLAY_FS);

    // fullscreen triangle
    this.fullVao = gl.createVertexArray();
    gl.bindVertexArray(this.fullVao);
    const fb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, fb);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const fl = gl.getAttribLocation(this.skyProg.p, 'aPos');
    gl.enableVertexAttribArray(fl);
    gl.vertexAttribPointer(fl, 2, gl.FLOAT, false, 0, 0);
    this.overlayVao = gl.createVertexArray();
    gl.bindVertexArray(this.overlayVao);
    const ob = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, ob);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const ol = gl.getAttribLocation(this.overlayProg.p, 'aPos');
    gl.enableVertexAttribArray(ol);
    gl.vertexAttribPointer(ol, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);

    this.chunks = [];
    this.buildWater();
    this.buildParticles(900);
    this.buildHighlight();
    this.buildDome();
    this.heightTexture = gl.createTexture();
    this.uploadHeights(new Uint8Array(SX * SZ));

    this.time = 0;
  }

  program(vsSrc, fsSrc, bindings = []) {
    const gl = this.gl;
    const vs = gl.createShader(gl.VERTEX_SHADER);
    gl.shaderSource(vs, vsSrc);
    gl.compileShader(vs);
    if (!gl.getShaderParameter(vs, gl.COMPILE_STATUS)) throw new Error('vertex shader: ' + gl.getShaderInfoLog(vs));
    const fs = gl.createShader(gl.FRAGMENT_SHADER);
    gl.shaderSource(fs, fsSrc);
    gl.compileShader(fs);
    if (!gl.getShaderParameter(fs, gl.COMPILE_STATUS)) throw new Error('fragment shader: ' + gl.getShaderInfoLog(fs));
    const p = gl.createProgram();
    gl.attachShader(p, vs);
    gl.attachShader(p, fs);
    for (const [loc, name] of bindings) gl.bindAttribLocation(p, loc, name);
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('link: ' + gl.getProgramInfoLog(p));
    const u = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const info = gl.getActiveUniform(p, i);
      u[info.name] = gl.getUniformLocation(p, info.name);
    }
    return { p, u };
  }

  resize(w, h) {
    this.width = w;
    this.height = h;
    if (this.canvas.width !== w) this.canvas.width = w;
    if (this.canvas.height !== h) this.canvas.height = h;
  }

  uploadHeights(bytes) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.heightTexture);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, SX, SZ, 0, gl.RED, gl.UNSIGNED_BYTE, bytes);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  setHeightsFromWorld(world) {
    const bytes = new Uint8Array(SX * SZ);
    for (let z = 0; z < SZ; z++) {
      for (let x = 0; x < SX; x++) bytes[z * SX + x] = this.heightOf(world, x, z);
    }
    this.heightBytes = bytes;
    this.uploadHeights(bytes);
  }

  heightOf(world, x, z) {
    for (let y = SY - 1; y >= 0; y--) {
      if (world.opaqueAt(x, y, z)) return y;
    }
    return 0;
  }

  updateHeightAt(world, x, z) {
    if (!this.heightBytes || x < 0 || z < 0 || x >= SX || z >= SZ) return;
    this.heightBytes[z * SX + x] = this.heightOf(world, x, z);
    this.uploadHeights(this.heightBytes);
  }

  uploadChunk(cx, cz, data, count) {
    const gl = this.gl;
    let c = this.chunks.find((c) => c.cx === cx && c.cz === cz);
    if (!c) {
      c = { cx, cz, vao: gl.createVertexArray(), vbo: gl.createBuffer(), count: 0 };
      this.chunks.push(c);
    }
    gl.bindVertexArray(c.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, c.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
    const stride = 10 * 4;
    const attrs = [
      ['aPos', 3, 0], ['aColor', 3, 12], ['aNormal', 1, 24],
      ['aAO', 1, 28], ['aGlow', 1, 32], ['aSky', 1, 36],
    ];
    const prog = this.terrainProg.p;
    for (const [name, size, off] of attrs) {
      const loc = gl.getAttribLocation(prog, name);
      if (loc < 0) continue;
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, off);
    }
    c.count = count;
    gl.bindVertexArray(null);
  }

  buildShadow() {
    const gl = this.gl;
    const size = 1536;
    this.shadowSize = size;
    this.shadowTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, size, size, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    this.shadowFbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadowTex, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    // an orthographic sun camera over the whole atoll
    const center = [SX / 2, 26, SZ / 2];
    const dist = 150;
    const eye = [center[0] + SUN_DIR[0] * dist, center[1] + SUN_DIR[1] * dist, center[2] + SUN_DIR[2] * dist];
    const view = lookAt(eye, center, [0, 1, 0]);
    const proj = ortho(-84, 84, -84, 84, 1, 320);
    this.lightVP = multiply(proj, view);
  }

  renderShadowPass() {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
    gl.viewport(0, 0, this.shadowSize, this.shadowSize);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.depthProg.p);
    gl.uniformMatrix4fv(this.depthProg.u.uLightVP, false, this.lightVP);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    for (const c of this.chunks) {
      if (!c.count) continue;
      gl.bindVertexArray(c.vao);
      gl.drawArrays(gl.TRIANGLES, 0, c.count);
    }
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  buildWater() {
    const gl = this.gl;
    // Big enough that the sea runs to the horizon, still cheap to tessellate.
    const N = 128;
    const verts = [];
    const idx = [];
    const spanX = 1500;
    const spanZ = 1500;
    const ox = -700;
    const oz = -700;
    for (let z = 0; z <= N; z++) {
      for (let x = 0; x <= N; x++) {
        verts.push(ox + (x / N) * spanX, oz + (z / N) * spanZ);
      }
    }
    for (let z = 0; z < N; z++) {
      for (let x = 0; x < N; x++) {
        const a = z * (N + 1) + x;
        const b = a + 1;
        const c = a + (N + 1);
        const d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
    this.waterVao = gl.createVertexArray();
    gl.bindVertexArray(this.waterVao);
    const vb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vb);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(this.waterProg.p, 'aXZ');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const ib = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(idx), gl.STATIC_DRAW);
    this.waterCount = idx.length;
    gl.bindVertexArray(null);
  }

  buildParticles(max) {
    const gl = this.gl;
    this.maxParticles = max;
    this.particleData = new Float32Array(max * 7);
    this.particleCount = 0;
    this.partVao = gl.createVertexArray();
    gl.bindVertexArray(this.partVao);
    this.partVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.partVbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.particleData.byteLength, gl.DYNAMIC_DRAW);
    const prog = this.partProg.p;
    const stride = 7 * 4;
    for (const [name, size, off] of [['aPos', 3, 0], ['aColor', 3, 12], ['aSize', 1, 24]]) {
      const loc = gl.getAttribLocation(prog, name);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, off);
    }
    gl.bindVertexArray(null);
  }

  buildDome() {
    const gl = this.gl;
    const seg = 24;
    const rings = 14;
    const verts = [];
    const idx = [];
    for (let r = 0; r <= rings; r++) {
      const phi = (r / rings) * Math.PI;
      for (let s = 0; s <= seg; s++) {
        const theta = (s / seg) * Math.PI * 2;
        verts.push(Math.sin(phi) * Math.cos(theta), Math.cos(phi), Math.sin(phi) * Math.sin(theta));
      }
    }
    for (let r = 0; r < rings; r++) {
      for (let s = 0; s < seg; s++) {
        const a = r * (seg + 1) + s;
        const b = a + 1;
        const c = a + (seg + 1);
        const d = c + 1;
        idx.push(a, b, c, b, d, c);
      }
    }
    this.domeVao = gl.createVertexArray();
    gl.bindVertexArray(this.domeVao);
    const vb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vb);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(this.domeProg.p, 'aPos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0);
    const ib = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(idx), gl.STATIC_DRAW);
    this.domeIndexCount = idx.length;
    gl.bindVertexArray(null);
  }

  drawDomes(stones, waterLevel) {
    for (const a of stones) {
      if (waterLevel < a.y + 1.1) continue;
      const gl = this.gl;
      gl.useProgram(this.domeProg.p);
      gl.uniformMatrix4fv(this.domeProg.u.uViewProj, false, this.viewProj);
      gl.uniform3f(this.domeProg.u.uCenter, a.x + 0.5, a.y + 0.5, a.z + 0.5);
      gl.uniform1f(this.domeProg.u.uRadius, 3.4);
      gl.uniform3fv(this.domeProg.u.uCam, this.camPos);
      gl.uniform1f(this.domeProg.u.uTime, this.time);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.depthMask(false);
      gl.bindVertexArray(this.domeVao);
      gl.drawElements(gl.TRIANGLES, this.domeIndexCount, gl.UNSIGNED_INT, 0);
      gl.bindVertexArray(null);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }
  }

  buildHighlight() {
    const gl = this.gl;
    const e = 0.003;
    const v = [];
    const c = [
      [0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1],
      [0, 1, 0], [1, 1, 0], [1, 1, 1], [0, 1, 1],
    ];
    const edges = [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]];
    for (const [a, b] of edges) {
      v.push(c[a][0] - e, c[a][1] - e, c[a][2] - e, c[b][0] - e, c[b][1] - e, c[b][2] - e);
    }
    this.highlightVao = gl.createVertexArray();
    gl.bindVertexArray(this.highlightVao);
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(this.lineProg.p, 'aPos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
  }

  drawParticles(list) {
    const n = Math.min(list.length, this.maxParticles);
    for (let i = 0; i < n; i++) {
      const p = list[i];
      const o = i * 7;
      this.particleData[o] = p.x;
      this.particleData[o + 1] = p.y;
      this.particleData[o + 2] = p.z;
      this.particleData[o + 3] = p.r;
      this.particleData[o + 4] = p.g;
      this.particleData[o + 5] = p.b;
      this.particleData[o + 6] = p.size;
    }
    this.particleCount = n;
    if (n === 0) return;
    const gl = this.gl;
    gl.bindVertexArray(this.partVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.partVbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.particleData.subarray(0, n * 7));
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(this.partProg.p);
    gl.uniformMatrix4fv(this.partProg.u.uViewProj, false, this.viewProj);
    gl.uniform3fv(this.partProg.u.uCam, this.camPos);
    gl.drawArrays(gl.POINTS, 0, n);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  }

  render(state) {
    const gl = this.gl;
    const { camPos, target, waterLevel, particles, highlight, underwater, oxygen } = state;

    const proj = perspective((state.fov || 74) * Math.PI / 180, this.width / this.height, 0.08, 420);
    const view = lookAt(camPos, target, [0, 1, 0]);
    this.viewProj = multiply(proj, view);
    this.invViewProj = invert(this.viewProj);
    this.camPos = camPos;
    this.renderShadowPass();

    gl.viewport(0, 0, this.width, this.height);
    gl.clearColor(0.05, 0.12, 0.16, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.disable(gl.CULL_FACE);

    // sky
    gl.depthMask(false);
    gl.useProgram(this.skyProg.p);
    gl.uniformMatrix4fv(this.skyProg.u.uInvViewProj, false, this.invViewProj);
    gl.uniform3fv(this.skyProg.u.uCam, camPos);
    gl.uniform3fv(this.skyProg.u.uSunDir, SUN_DIR);
    gl.uniform3fv(this.skyProg.u.uZenith, PALETTE.zenith);
    gl.uniform3fv(this.skyProg.u.uHorizon, PALETTE.horizon);
    gl.uniform3fv(this.skyProg.u.uSunColor, PALETTE.sun);
    gl.uniform3fv(this.skyProg.u.uFogColor, PALETTE.fog);
    gl.uniform1f(this.skyProg.u.uTime, this.time);
    gl.uniform1f(this.skyProg.u.uUnderwater, underwater ? 1 : 0);
    gl.bindVertexArray(this.fullVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.depthMask(true);
    gl.bindVertexArray(null);

    // terrain
    gl.useProgram(this.terrainProg.p);
    const t = this.terrainProg.u;
    gl.uniformMatrix4fv(t.uViewProj, false, this.viewProj);
    gl.uniform3fv(t.uCam, camPos);
    gl.uniform3fv(t.uSunDir, SUN_DIR);
    gl.uniform3fv(t.uSunColor, PALETTE.sun);
    gl.uniform3fv(t.uFogColor, underwater ? [0.05, 0.30, 0.34] : PALETTE.fog);
    gl.uniform3fv(t.uDeepWater, PALETTE.deepWater);
    gl.uniform1f(t.uWaterLevel, waterLevel);
    gl.uniform1f(t.uHighTide, 30.4);
    gl.uniform1f(t.uTime, this.time);
    gl.uniformMatrix4fv(t.uLightVP, false, this.lightVP);
    gl.uniform1f(t.uShadowOn, 1);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
    gl.uniform1i(t.uShadow, 1);
    for (const c of this.chunks) {
      if (!c.count) continue;
      gl.bindVertexArray(c.vao);
      gl.drawArrays(gl.TRIANGLES, 0, c.count);
    }
    gl.bindVertexArray(null);

    // water
    if (!underwater) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(this.waterProg.p);
      const w = this.waterProg.u;
      gl.uniformMatrix4fv(w.uViewProj, false, this.viewProj);
      gl.uniform1f(w.uLevel, waterLevel);
      gl.uniform1f(w.uTime, this.time);
      gl.uniform3fv(w.uCam, camPos);
      gl.uniform3fv(w.uSunDir, SUN_DIR);
      gl.uniform3fv(w.uSunColor, PALETTE.sun);
      gl.uniform3fv(w.uShallow, PALETTE.shallowWater);
      gl.uniform3fv(w.uDeep, PALETTE.deepWater);
      gl.uniform3fv(w.uFogColor, PALETTE.fog);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.heightTexture);
      gl.uniform1i(w.uHeights, 0);
      gl.bindVertexArray(this.waterVao);
      gl.drawElements(gl.TRIANGLES, this.waterCount, gl.UNSIGNED_INT, 0);
      gl.bindVertexArray(null);
      gl.disable(gl.BLEND);
    }

    // block highlight
    if (highlight) {
      gl.useProgram(this.lineProg.p);
      gl.uniformMatrix4fv(this.lineProg.u.uViewProj, false, this.viewProj);
      gl.uniform4f(this.lineProg.u.uColor, 1.0, 0.94, 0.78, 0.85);
      gl.bindVertexArray(this.highlightVao);
      gl.uniform3f(this.lineProg.u.uColor, 1, 1, 1);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.uniform4f(this.lineProg.u.uColor, 1.0, 0.95, 0.8, 0.9);
      gl.drawArrays(gl.LINES, 0, 24);
      gl.disable(gl.BLEND);
      gl.bindVertexArray(null);
    }

    // airstone air pockets: a breathing dome of air under the flood
    if (state.airstones && state.airstones.length) this.drawDomes(state.airstones, waterLevel);

    // particles
    if (particles && particles.length) this.drawParticles(particles);

    // underwater overlay
    if (underwater) {
      gl.disable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(this.overlayProg.p);
      gl.uniform1f(this.overlayProg.u.uTime, this.time);
      gl.uniform1f(this.overlayProg.u.uOxygen, oxygen ?? 100);
      gl.uniform3fv(this.overlayProg.u.uTint, PALETTE.shallowWater);
      gl.bindVertexArray(this.overlayVao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindVertexArray(null);
      gl.disable(gl.BLEND);
      gl.enable(gl.DEPTH_TEST);
    }
  }
}
