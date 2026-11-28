/*! Adapted from mesh-avatar-studio 6f6d362.
MIT License

Copyright (c) 2026 Yuki Shindo

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
import { LID_LINE } from "./geometry";
export const VS = `#version 300 es
in vec2 aPos; in vec2 aUv;
uniform vec2 uScale; uniform vec2 uOffset;
out vec2 vUv;
void main() { vUv = aUv; gl_Position = vec4(aPos * uScale + uOffset, 0.0, 1.0); }`;
export const FS = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 outColor;
uniform sampler2D uTex;
uniform sampler2D uTex2;
uniform float uMix;
uniform vec4 uRect;
uniform int uFace;
uniform float uAlpha;
uniform vec4 uEyeBox[2];
uniform float uEyeTop[48];
uniform float uEyeBot[48];
uniform vec4 uEyeState[2];
uniform vec4 uSclera[2];
uniform vec4 uIris[2];
uniform vec4 uMouth;
uniform vec4 uMouthState;
uniform vec4 uCheeks;
uniform vec4 uCheekSize;
uniform float uCheek;

const int EYE_N = 24;
const vec2 LID_SHADE = vec2(0.02, 0.14);
const int IRIS_CLOSE_STEPS = 4;
const float IRIS_CLOSE_STEP = 2.0;
const float IRIS_RING = 0.85;
const float LID_FILL = 0.35;
const vec2 LID_LINE = vec2(${LID_LINE[0]}, ${LID_LINE[1]});
const float LID_LINE_WIDTH = 0.06;
float crv(int e, bool top, float u) {
  float f = clamp(u, 0.0, 1.0) * float(EYE_N - 1);
  int i = min(int(floor(f)), EYE_N - 2);
  float t = f - float(i);
  int k = e * EYE_N + i;
  return top ? mix(uEyeTop[k], uEyeTop[k + 1], t) : mix(uEyeBot[k], uEyeBot[k + 1], t);
}




vec2 eyeLidsRaw(int e, float u) {
  u = clamp(u, 0.0, 1.0);
  vec4 st = uEyeState[e];
  float top = crv(e, true, u), bot = crv(e, false, u);
  float b = 1.0 - st.x, smile = st.y, hump = 4.0 * u * (1.0 - u);
  float H = crv(e, false, 0.5) - crv(e, true, 0.5);
  float arc = mix(uEyeTop[e * EYE_N], uEyeTop[e * EYE_N + EYE_N - 1], u) - 0.3 * H * hump;
  float closed = max(top, bot + 1.0 + (arc - bot - 1.0) * smile);
  return vec2((closed - top) * max(b, -0.07), b > 0.0 ? (closed - bot) * b * smile : 0.0);
}

vec2 eyeLids(int e, float u, float top, float bot) {
  vec4 box = uEyeBox[e];
  float du = 5.0 / (box.y - box.x);
  vec2 raw = eyeLidsRaw(e, u);
  vec2 d = (eyeLidsRaw(e, u - 2.0 * du) + 2.0 * eyeLidsRaw(e, u - du) + 3.0 * raw
          + 2.0 * eyeLidsRaw(e, u + du) + eyeLidsRaw(e, u + 2.0 * du)) / 9.0;


  return vec2(top + max(d.x, raw.x), bot + min(d.y, raw.y));
}

vec4 texAt(vec2 p) {
  vec2 uv = (p - uRect.xy) / uRect.zw;
  vec4 c = texture(uTex, uv);
  return uMix > 0.0 ? mix(c, texture(uTex2, uv), uMix) : c;
}



float irisWeight(vec4 c, vec3 tone) {
  if (c.a < 0.004) return 0.0;
  return smoothstep(0.1, 0.26, distance(c.rgb / c.a, tone)) * smoothstep(0.25, 0.75, c.a);
}

float interior(float y, float top, float bot) { return smoothstep(0.5, 2.5, y - top) * smoothstep(0.5, 2.5, bot - y); }

float trust(vec2 q, float top, float bot, vec3 tone) {
  float inside = interior(q.y, top, bot);
  if (inside >= 1.0) return 1.0;
  float inward = q.y + (q.y - top < bot - q.y ? 2.5 : -2.5);
  return max(inside, irisWeight(texAt(vec2(q.x, inward)), tone) * interior(inward, top, bot));
}

float spanWeight(int e, float x) {
  vec4 s = uIris[e];
  if (s.z < 0.5) return 1.0;
  return 1.0 - smoothstep(s.y + 1.0, s.y + 2.5, abs(x - s.x));
}

float openAt(int e, float x) {
  vec4 box = uEyeBox[e];
  float u = clamp((x - box.x) / (box.y - box.x), 0.0, 1.0);
  return crv(e, false, u) - crv(e, true, u);
}

vec3 bandFill(int e, vec2 p, float top, float bot, vec3 tone, float share) {
  vec4 s = uIris[e]; vec4 box = uEyeBox[e];
  if (s.z < 0.5 || (interior(p.y, top, bot) >= 1.0 && p.y - top > share * max(bot - top, 1.0))) return tone;
  float near = p.x < s.x ? -1.0 : 1.0;
  float xn = s.x + near * (s.y + 3.0), xf = s.x - near * (s.y + 3.0);
  float xe = openAt(e, xf) > openAt(e, xn) ? xf : xn;
  float ue = clamp((xe - box.x) / (box.y - box.x), 0.0, 1.0);
  vec4 edge = texAt(vec2(xe, p.y - top < bot - p.y ? crv(e, true, ue) + (p.y - top) : crv(e, false, ue) - (bot - p.y)));
  return edge.a < 0.5 ? tone : edge.rgb / edge.a;
}

float irisAt(int e, vec2 p, vec3 tone) {
  vec4 c = texAt(p), s = uIris[e];
  float w = irisWeight(c, tone);
  if (w >= 1.0 || s.z < 0.5 || abs(p.x - s.x) > s.y) return w;
  float l = 0.0, r = 0.0;
  for (int k = 1; k <= IRIS_CLOSE_STEPS; k++) {
    vec2 d = vec2(float(k) * IRIS_CLOSE_STEP, 0.0);
    l = max(l, irisWeight(texAt(p - d), tone));
    r = max(r, irisWeight(texAt(p + d), tone));
  }
  return max(w, min(l, r) * smoothstep(0.25, 0.75, c.a));
}

float irisLeaving(int e, vec2 p, vec3 tone) {
  float ring = 0.0;
  for (int k = 0; k < 4; k++) ring = max(ring, irisWeight(texAt(p + vec2(k == 0 ? 1.0 : k == 1 ? -1.0 : 0.0, k == 2 ? 1.0 : k == 3 ? -1.0 : 0.0)), tone));
  return max(irisAt(e, p, tone), ring * IRIS_RING);
}

vec4 slideBall(vec4 here, vec4 moved, float away, float toward, vec3 fill) {
  vec3 h = here.rgb / max(here.a, 1e-4), m = moved.rgb / max(moved.a, 1e-4);
  vec3 rgb = h - away * (h - fill) + toward * (m - fill);
  return vec4(clamp(rgb, 0.0, 1.0) * here.a, here.a);
}

vec4 lidLine(int e, vec2 p, float u, float top, float bot, float edge, vec4 c) {
  float shown = smoothstep(LID_LINE.x, LID_LINE.y, 1.0 - uEyeState[e].x);
  if (shown <= 0.0) return c;
  float H = max(crv(e, false, 0.5) - crv(e, true, 0.5), 1.0);
  float taper = pow(clamp(4.0 * u * (1.0 - u), 0.0, 1.0), 0.7);
  float half_ = max(0.3, LID_LINE_WIDTH * H * (0.25 + 0.75 * taper));
  float d = abs(p.y - edge + half_);
  float a = (1.0 - smoothstep(half_ - 0.4, half_ + 0.5, d)) * smoothstep(0.0, 0.1, u) * smoothstep(1.0, 0.9, u) * shown;
  if (a <= 0.0) return c;
  vec4 hi = texAt(vec2(p.x, top - 1.0));
  vec3 ink = min(hi.a > 0.5 ? hi.rgb / hi.a : vec3(1.0), vec3(0.24, 0.15, 0.13));
  return vec4(ink, 1.0) * a + c * (1.0 - a);
}

vec4 eyeBall(int e, vec2 p) {
  vec4 box = uEyeBox[e]; vec4 st = uEyeState[e];
  float u = clamp((p.x - box.x) / (box.y - box.x), 0.0, 1.0);
  float top = crv(e, true, u), bot = crv(e, false, u);
  vec2 lids = eyeLids(e, u, top, bot);
  float v = clamp((p.y - top) / max(bot - top, 1.0), 0.0, 1.0);
  float w = sqrt(4.0 * u * (1.0 - u)) * sqrt(4.0 * v * (1.0 - v));
  vec2 off = vec2(st.z, st.w);
  vec4 tone = uSclera[e];
  vec4 c;
  if (tone.w < 0.5 || (off.x == 0.0 && off.y == 0.0)) c = texAt(p - off * w);
  else {
    vec2 q = p - off;
    float uq = clamp((q.x - box.x) / (box.y - box.x), 0.0, 1.0);
    vec4 here = texAt(p);
    float held = spanWeight(e, p.x);
    vec3 fill = mix(tone.rgb, bandFill(e, p, top, bot, tone.rgb, 0.0), held);
    vec3 deep = mix(tone.rgb, bandFill(e, p, top, bot, tone.rgb, LID_FILL), held);
    float kept = min(1.0, (1.0 - held) * irisWeight(here, tone.rgb) + held * irisWeight(vec4(fill, 1.0), tone.rgb));
    float inMoved = trust(q, crv(e, true, uq), crv(e, false, uq), tone.rgb) * spanWeight(e, q.x) * (1.0 - kept);
    vec4 lidEdge = texAt(vec2(p.x, top + 1.0));
    vec3 shaded = lidEdge.a > 0.5 ? mix(lidEdge.rgb / lidEdge.a, deep, smoothstep(top + 1.0, top + LID_FILL * max(bot - top, 1.0), p.y)) : deep;
    float away = irisLeaving(e, p, tone.rgb) * trust(p, top, bot, tone.rgb) * held;
    c = slideBall(here, texAt(q), away, irisAt(e, q, tone.rgb) * inMoved, mix(here.rgb / max(here.a, 1e-4), shaded, min(away, 1.0)));
    float lidShade = max(bot - top, 1.0);
    c = mix(here, c, smoothstep(top + LID_SHADE.x * lidShade, top + LID_SHADE.y * lidShade, p.y));
  }

  float shut = 2.0 * smoothstep(LID_LINE.x, LID_LINE.y, 1.0 - st.x);
  c *= smoothstep(lids.x - 2.0 + shut, lids.x - 0.5 + shut, p.y) * (1.0 - smoothstep(lids.y - 0.9, lids.y + 0.6, p.y));
  return lidLine(e, p, u, top, bot, lids.x, c);
}

vec4 mouth(vec2 p, vec4 base) {
  float open = uMouthState.x;
  if (open < 0.01) return base;
  vec2 d = vec2(cos(uMouth.z), sin(uMouth.z)), n = vec2(-d.y, d.x);
  vec2 r = p - uMouth.xy;
  float s = dot(r, d) / uMouth.w, t = dot(r, n);
  float form = uMouthState.y;
  float wf = mix(0.78, 0.46, clamp(form * 0.5 + 0.5, 0.0, 1.0));
  float k = 1.0 - (s / wf) * (s / wf);
  if (k <= 0.0) return base;
  float line = uMouthState.z * (1.0 - s * s);
  float hk = pow(k, mix(0.55, 0.85, clamp(form, 0.0, 1.0)));
  float H = mix(0.7692, 1.0, clamp(form, 0.0, 1.0)) * uMouthState.w;
  float up = line - 0.6 - open * 2.5 * hk;
  float lo = line + open * H * hk;
  float cov = smoothstep(-0.7, 0.7, t - up) * smoothstep(-0.7, 0.7, lo - t);
  if (cov <= 0.0) return base;
  float tv = clamp((t - up) / max(lo - up, 1.0), 0.0, 1.0);
  vec3 col = mix(vec3(0.24, 0.05, 0.08), vec3(0.48, 0.15, 0.19), tv);
  float tongue = smoothstep(0.5, 0.78, tv) * (1.0 - smoothstep(0.45, 0.8, abs(s) / wf));
  col = mix(col, vec3(0.86, 0.44, 0.47), tongue * 0.9);
  float teeth = (1.0 - smoothstep(0.12, 0.22, tv)) * smoothstep(0.25, 0.45, open) * (1.0 - smoothstep(0.55, 0.85, abs(s) / wf));
  col = mix(col, vec3(0.99, 0.96, 0.94), teeth);
  float rim = 1.0 - smoothstep(0.6, 1.8, lo - t);
  col = mix(col, vec3(0.36, 0.09, 0.11), rim * 0.85);
  return vec4(mix(base.rgb, col, cov), 1.0);
}

void main() {
  vec2 p = uRect.xy + vUv * uRect.zw;
  vec4 c;
  if (uFace == 1) {
    c = mouth(p, texAt(p));
    float blush = exp(-dot((p - uCheeks.xy) / uCheekSize.xy, (p - uCheeks.xy) / uCheekSize.xy))
                + exp(-dot((p - uCheeks.zw) / uCheekSize.zw, (p - uCheeks.zw) / uCheekSize.zw));
    c.rgb = mix(c.rgb, c.rgb * vec3(1.0, 0.62, 0.64) , clamp(blush * uCheek * 0.55, 0.0, 1.0) * c.a);
  } else if (uFace >= 2) {
    c = eyeBall(uFace - 2, p);
  } else {
    c = texAt(p);
  }
  outColor = c * uAlpha;
}`;
