import * as THREE from 'three';
import { Material3D } from '../types';
import { BVH_NODE_TEXELS, BVH_TEX_WIDTH, BVH_TRI_TEXELS, PackedBvhResult } from './cyclesBvh';

const PATH_TRACE_VERT = /* glsl */ `
out vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const PATH_TRACE_FRAG = /* glsl */ `
precision highp float;
precision highp int;
precision highp sampler2D;

in vec2 vUv;
layout(location = 0) out vec4 fragColor;

uniform sampler2D uAccumTex;
uniform sampler2D uBvhTex;
uniform sampler2D uTriTex;

uniform vec2 uResolution;
uniform int uSampleCount;
uniform int uTriCount;
uniform int uMaterialMode; // 0=acrylic, 1=ice, 2=metal, 3=wood
uniform float uShowEdges;

uniform vec3 uCamPos;
uniform vec3 uCamRight;
uniform vec3 uCamUp;
uniform vec3 uCamForward;
uniform float uTanHalfFov;
uniform float uAspect;

uniform mat4 uCrystalInvMatrix;
uniform mat4 uCrystalMatrix;
uniform mat3 uCrystalNormalMatrix;
uniform float uFloorY;

#define PI 3.14159265359
#define INV_PI 0.31830988618
#define MAX_BOUNCES 8
#define MAT_ACRYLIC 0
#define MAT_ICE 1
#define MAT_METAL 2
#define MAT_WOOD 3

// PCG hash RNG
uint pcgHash(inout uint state) {
  state = state * 747796405u + 2891336453u;
  uint word = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u;
  return (word >> 22u) ^ word;
}

float rand(inout uint rng) {
  return float(pcgHash(rng)) / 4294967296.0;
}

ivec2 texCoord(int texelIdx) {
  int y = texelIdx / 1024;
  int x = texelIdx - y * 1024;
  return ivec2(x, y);
}

vec4 fetchBvh(int texelIdx) {
  return texelFetch(uBvhTex, texCoord(texelIdx), 0);
}

vec4 fetchTri(int texelIdx) {
  return texelFetch(uTriTex, texCoord(texelIdx), 0);
}

float intersectAABB(vec3 ro, vec3 invDir, vec3 bmin, vec3 bmax, float tMax) {
  vec3 t0 = (bmin - ro) * invDir;
  vec3 t1 = (bmax - ro) * invDir;
  vec3 tsmall = min(t0, t1);
  vec3 tbig = max(t0, t1);
  float tmin = max(max(tsmall.x, tsmall.y), tsmall.z);
  float tmax = min(min(tbig.x, tbig.y), tbig.z);
  if (tmax >= max(0.0, tmin) && tmin < tMax) {
    return tmin;
  }
  return 1e20;
}

struct HitInfo {
  float t;
  vec3 pos;
  vec3 normal;
  vec3 geomNormal;
  vec2 uv;
  int matSlot;
  int hitType; // 0 = none, 1 = crystal, 2 = floor
  bool frontFace;
};

HitInfo traceCrystalLocal(vec3 roLocal, vec3 rdLocal, float tMaxInit) {
  HitInfo hit;
  hit.t = tMaxInit;
  hit.hitType = 0;
  hit.matSlot = 0;
  hit.frontFace = true;

  if (uTriCount <= 0) return hit;

  vec3 invDir = vec3(
    abs(rdLocal.x) > 1e-8 ? 1.0 / rdLocal.x : 1e8,
    abs(rdLocal.y) > 1e-8 ? 1.0 / rdLocal.y : 1e8,
    abs(rdLocal.z) > 1e-8 ? 1.0 / rdLocal.z : 1e8
  );

  int stack[48];
  int sp = 0;
  vec4 r0 = fetchBvh(0);
  vec4 r1 = fetchBvh(1);
  if (intersectAABB(roLocal, invDir, r0.xyz, r1.xyz, hit.t) < hit.t) {
    stack[sp++] = 0;
  }

  int bestTri = -1;
  float bestU = 0.0;
  float bestV = 0.0;

  while (sp > 0) {
    int nodeIdx = stack[--sp];
    int nBase = nodeIdx * 2;
    vec4 d0 = fetchBvh(nBase);
    vec4 d1 = fetchBvh(nBase + 1);

    int countOrNegRight = int(round(d1.w));
    if (countOrNegRight > 0) {
      int firstTri = int(round(d0.w));
      for (int k = 0; k < countOrNegRight; k++) {
        int triIdx = firstTri + k;
        int tb = triIdx * 8;
        vec3 v0 = fetchTri(tb + 0).xyz;
        vec3 v1 = fetchTri(tb + 1).xyz;
        vec3 v2 = fetchTri(tb + 2).xyz;

        vec3 e1 = v1 - v0;
        vec3 e2 = v2 - v0;
        vec3 pvec = cross(rdLocal, e2);
        float det = dot(e1, pvec);
        if (abs(det) < 1e-8) continue;

        float invDet = 1.0 / det;
        vec3 tvec = roLocal - v0;
        float u = dot(tvec, pvec) * invDet;
        if (u < 0.0 || u > 1.0) continue;

        vec3 qvec = cross(tvec, e1);
        float v = dot(rdLocal, qvec) * invDet;
        if (v < 0.0 || u + v > 1.0) continue;

        float t = dot(e2, qvec) * invDet;
        if (t > 1e-3 && t < hit.t) {
          hit.t = t;
          bestTri = triIdx;
          bestU = u;
          bestV = v;
        }
      }
    } else {
      int leftIdx = nodeIdx + 1;
      int rightIdx = -countOrNegRight;
      vec4 l0 = fetchBvh(leftIdx * 2);
      vec4 l1 = fetchBvh(leftIdx * 2 + 1);
      vec4 rr0 = fetchBvh(rightIdx * 2);
      vec4 rr1 = fetchBvh(rightIdx * 2 + 1);

      float tL = intersectAABB(roLocal, invDir, l0.xyz, l1.xyz, hit.t);
      float tR = intersectAABB(roLocal, invDir, rr0.xyz, rr1.xyz, hit.t);

      bool hitL = tL < hit.t;
      bool hitR = tR < hit.t;
      if (hitL && hitR) {
        if (tL < tR) {
          if (sp < 46) {
            stack[sp++] = rightIdx;
            stack[sp++] = leftIdx;
          }
        } else {
          if (sp < 46) {
            stack[sp++] = leftIdx;
            stack[sp++] = rightIdx;
          }
        }
      } else if (hitL) {
        if (sp < 47) stack[sp++] = leftIdx;
      } else if (hitR) {
        if (sp < 47) stack[sp++] = rightIdx;
      }
    }
  }

  if (bestTri >= 0) {
    int tb = bestTri * 8;
    vec3 v0 = fetchTri(tb + 0).xyz;
    vec3 v1 = fetchTri(tb + 1).xyz;
    vec3 v2 = fetchTri(tb + 2).xyz;
    vec3 n0 = fetchTri(tb + 3).xyz;
    vec3 n1 = fetchTri(tb + 4).xyz;
    vec3 n2 = fetchTri(tb + 5).xyz;
    vec4 uv01 = fetchTri(tb + 6);
    vec4 uv2m = fetchTri(tb + 7);

    float w = 1.0 - bestU - bestV;
    vec3 nSum = n0 * w + n1 * bestU + n2 * bestV;
    vec3 localN = dot(nSum, nSum) > 1e-10 ? normalize(nSum) : vec3(0.0, 1.0, 0.0);
    vec3 rawCross = cross(v1 - v0, v2 - v0);
    vec3 geomN = dot(rawCross, rawCross) > 1e-12 ? normalize(rawCross) : localN;
    if (dot(geomN, localN) < 0.0) geomN = -geomN;

    hit.hitType = 1;
    hit.uv = uv01.xy * w + uv01.zw * bestU + uv2m.xy * bestV;
    hit.matSlot = int(round(uv2m.z));
    hit.normal = localN;
    hit.geomNormal = geomN;
  }

  return hit;
}

HitInfo intersectScene(vec3 roWorld, vec3 rdWorld) {
  HitInfo best;
  best.t = 1e20;
  best.hitType = 0;

  // 1. Analytic floor plane (y = uFloorY)
  if (rdWorld.y < -1e-5) {
    float tFloor = (uFloorY - roWorld.y) / rdWorld.y;
    if (tFloor > 1e-4 && tFloor < 180.0) {
      vec3 pFloor = roWorld + rdWorld * tFloor;
      if (dot(pFloor.xz, pFloor.xz) < 42.0 * 42.0) {
        best.t = tFloor;
        best.pos = pFloor;
        best.normal = vec3(0.0, 1.0, 0.0);
        best.geomNormal = vec3(0.0, 1.0, 0.0);
        best.uv = pFloor.xz;
        best.matSlot = 0;
        best.hitType = 2;
        best.frontFace = true;
      }
    }
  }

  // 2. Transform ray into crystal local space
  vec3 roLocal = (uCrystalInvMatrix * vec4(roWorld, 1.0)).xyz;
  vec3 rdLocal = (uCrystalInvMatrix * vec4(rdWorld, 0.0)).xyz;
  float rdScale = length(rdLocal);
  vec3 rdLocalNorm = rdLocal / max(rdScale, 1e-8);

  HitInfo cHit = traceCrystalLocal(roLocal, rdLocalNorm, best.t * rdScale);
  if (cHit.hitType == 1) {
    float worldT = cHit.t / max(rdScale, 1e-8);
    if (worldT < best.t) {
      best.t = worldT;
      best.pos = roWorld + rdWorld * worldT;
      vec3 wN = normalize(uCrystalNormalMatrix * cHit.normal);
      vec3 wGeomN = normalize(uCrystalNormalMatrix * cHit.geomNormal);
      best.frontFace = dot(rdWorld, wGeomN) < 0.0;
      best.normal = best.frontFace ? wN : -wN;
      best.geomNormal = best.frontFace ? wGeomN : -wGeomN;
      if (dot(best.normal, best.geomNormal) < 0.0) {
        best.normal = best.geomNormal;
      }
      best.uv = cHit.uv;
      best.matSlot = cHit.matSlot;
      best.hitType = 1;
    }
  }

  return best;
}

// Deep charcoal-gray photography studio cyclorama seen directly by camera rays (Light Path -> Is Camera Ray)
vec3 sampleCameraBackdrop(vec3 dir) {
  vec3 horizon = vec3(0.028, 0.032, 0.039);
  vec3 zenith = vec3(0.011, 0.013, 0.017);
  vec3 nadir = vec3(0.009, 0.010, 0.013);
  return dir.y >= 0.0
    ? mix(horizon, zenith, pow(dir.y, 0.72))
    : mix(horizon * 0.85, nadir, pow(-dir.y, 0.6));
}

// High-contrast Blender Cycles studio HDR lightroom for realistic metallic & refractive reflections
vec3 sampleStudioHdrEnv(vec3 dir) {
  // Deep cool studio baffles create dark/light Fresnel contrast inside glass, acrylic & brushed metal
  vec3 upperDark = vec3(0.055, 0.08, 0.12);
  vec3 horizonGlow = vec3(0.28, 0.34, 0.44);
  vec3 lowerDark = vec3(0.06, 0.08, 0.11);
  vec3 base = dir.y >= 0.0
    ? mix(horizonGlow, upperDark, pow(dir.y, 0.45))
    : mix(horizonGlow * 0.60, lowerDark, pow(-dir.y, 0.48));

  // Studio dark negative-fill flag cards on left & right sides
  float negFlag = smoothstep(0.35, -0.05, abs(dir.y - 0.10)) * smoothstep(0.18, 0.78, abs(dir.x));
  base *= mix(1.0, 0.24, negFlag);

  // Softbox 1: Angled overhead-right warm key light (off-zenith so flat metal caps have tonal depth!)
  vec3 l1 = normalize(vec3(0.56, 0.66, 0.50));
  float s1 = smoothstep(0.84, 0.945, dot(dir, l1));
  base += vec3(6.6, 6.0, 5.3) * s1;

  // Softbox 2: Crisp cool rear rim strip (makes translucent acrylic & ice bevels glow!)
  vec3 l2 = normalize(vec3(-0.30, 0.42, -0.85));
  float s2 = smoothstep(0.86, 0.955, dot(dir, l2));
  base += vec3(5.8, 7.1, 9.0) * s2;

  // Softbox 3: Left cool sky fill strip
  vec3 l3 = normalize(vec3(-0.86, 0.36, 0.36));
  float s3 = smoothstep(0.82, 0.94, dot(dir, l3));
  base += vec3(3.2, 4.1, 5.4) * s3;

  // Softbox 4: Front-right crisp rim accent card
  vec3 l4 = normalize(vec3(0.85, 0.28, -0.44));
  float s4 = smoothstep(0.88, 0.965, dot(dir, l4));
  base += vec3(3.1, 3.0, 2.8) * s4;

  // Gentle overhead soft fill
  base += vec3(0.16, 0.21, 0.28) * smoothstep(0.15, 0.95, dir.y);

  return base;
}

vec3 sampleEnvForBounce(vec3 dir, int bounce, bool clampPeak) {
  if (bounce == 0) {
    return sampleCameraBackdrop(dir);
  }
  vec3 env = sampleStudioHdrEnv(dir);
  if (clampPeak) {
    float m = max(env.r, max(env.g, env.b));
    if (m > 2.2) env *= 2.2 / m;
  }
  return env;
}

// Orthonormal basis from normal
void buildBasis(vec3 N, out vec3 T, out vec3 B) {
  vec3 up = abs(N.z) < 0.999 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0);
  T = normalize(cross(up, N));
  B = cross(N, T);
}

vec3 sampleCosineHemisphere(vec3 N, float r1, float r2) {
  float phi = 2.0 * PI * r1;
  float cosTheta = sqrt(r2);
  float sinTheta = sqrt(max(0.0, 1.0 - r2));
  vec3 T, B;
  buildBasis(N, T, B);
  return normalize(T * (cos(phi) * sinTheta) + B * (sin(phi) * sinTheta) + N * cosTheta);
}

vec3 sampleGGX(vec3 N, float roughness, float r1, float r2) {
  float a = max(0.008, roughness * roughness);
  float phi = 2.0 * PI * r1;
  float cosTheta = sqrt((1.0 - r2) / (1.0 + (a * a - 1.0) * r2));
  float sinTheta = sqrt(max(0.0, 1.0 - cosTheta * cosTheta));
  vec3 T, B;
  buildBasis(N, T, B);
  return normalize(T * (cos(phi) * sinTheta) + B * (sin(phi) * sinTheta) + N * cosTheta);
}

float fresnelDielectric(float cosThetaI, float eta) {
  cosThetaI = clamp(cosThetaI, 0.0, 1.0);
  float sinThetaTSq = eta * eta * (1.0 - cosThetaI * cosThetaI);
  if (sinThetaTSq >= 1.0) return 1.0; // Total Internal Reflection
  float cosThetaT = sqrt(1.0 - sinThetaTSq);
  float rs = (eta * cosThetaI - cosThetaT) / max(1e-5, eta * cosThetaI + cosThetaT);
  float rp = (cosThetaI - eta * cosThetaT) / max(1e-5, cosThetaI + eta * cosThetaT);
  return 0.5 * (rs * rs + rp * rp);
}

vec3 fresnelSchlickConductor(float cosTheta, vec3 F0) {
  float m = clamp(1.0 - cosTheta, 0.0, 1.0);
  float m2 = m * m;
  return F0 + (1.0 - F0) * (m2 * m2 * m);
}

// Procedural seamless Baltic Birch wood grain in 3D/UV space
void evalWoodMaterial(vec3 worldPos, vec2 uv, int matSlot, out vec3 albedo, out float roughness) {
  if (matSlot == 1) {
    // Laser-toasted dark caramel side bevel
    float charNoise = sin(worldPos.x * 19.0 + worldPos.z * 23.0) * 0.5 + 0.5;
    albedo = mix(vec3(0.18, 0.09, 0.035), vec3(0.28, 0.14, 0.06), charNoise);
    roughness = 0.85;
    return;
  }
  vec2 p = worldPos.xz * 0.36;
  float warp = sin(p.x * 2.2 + sin(p.y * 1.3) * 0.65) * 0.38 + sin(p.x * 5.4 + p.y * 2.1) * 0.12;
  float ring = 0.5 + 0.5 * sin((p.y * 7.5 + warp * 2.4) * PI);
  float sharpRing = pow(ring, 2.2);
  float pore = 0.5 + 0.5 * sin(p.y * 42.0 + sin(p.x * 3.5) * 1.5);
  float darkness = clamp(sharpRing * 0.58 + pore * 0.18, 0.0, 1.0);
  albedo = mix(vec3(0.76, 0.56, 0.35), vec3(0.46, 0.27, 0.13), darkness);
  roughness = mix(0.56, 0.84, darkness);
}

// Procedural brushed aluminum streak roughness
float evalMetalBrush(vec3 worldPos, int matSlot) {
  float streak = sin(worldPos.x * 48.0 + sin(worldPos.z * 6.0) * 2.2) * 0.5 + 0.5;
  float fine = sin(worldPos.x * 190.0 + worldPos.z * 14.0) * 0.5 + 0.5;
  float base = matSlot == 1 ? 0.16 : 0.23;
  return base + streak * 0.08 + fine * 0.04;
}

// Traces shadow/caustic transmittance toward an HDR studio light
vec3 traceLightTransmittance(vec3 origin, vec3 dirToLight, float maxDist) {
  vec3 roLocal = (uCrystalInvMatrix * vec4(origin, 1.0)).xyz;
  vec3 rdLocal = (uCrystalInvMatrix * vec4(dirToLight, 0.0)).xyz;
  float rdScale = length(rdLocal);
  vec3 rdNorm = rdLocal / max(rdScale, 1e-8);

  HitInfo h1 = traceCrystalLocal(roLocal, rdNorm, maxDist * rdScale);
  if (h1.hitType == 0) {
    return vec3(1.0);
  }

  // Opaque materials cast soft physical area shadows
  if (uMaterialMode == MAT_METAL || uMaterialMode == MAT_WOOD) {
    return vec3(0.0);
  }

  // Dielectric translucent shadow + luminous refractive caustic focusing onto dark studio table
  vec3 sigma = uMaterialMode == MAT_ACRYLIC
    ? vec3(0.42, 0.11, 0.012) * 1.15
    : vec3(0.36, 0.10, 0.014) * 1.35;
  float ior = uMaterialMode == MAT_ACRYLIC ? 1.49 : 1.31;

  vec3 n1 = normalize(uCrystalNormalMatrix * h1.normal);
  float cos1 = abs(dot(dirToLight, n1));
  float f1 = fresnelDielectric(cos1, 1.0 / ior);

  // March one exit segment to estimate slab thickness along shadow ray
  vec3 pEnter = roLocal + rdNorm * (h1.t + 1e-3);
  HitInfo h2 = traceCrystalLocal(pEnter, rdNorm, maxDist * rdScale);
  float thickWorld = (h2.hitType == 1 ? h2.t : 0.42) / max(rdScale, 1e-8);

  // Beer-Lambert tinted shadow + vivid caustic focusing boost where crystal bevels bend light
  vec3 beer = exp(-sigma * thickWorld);
  float bevelFocus = h1.matSlot == 1 ? 2.1 : 1.15;
  float causticBoost = mix(0.72, 2.75 * bevelFocus, pow(1.0 - cos1, 1.35));
  float trans = (1.0 - f1) * (1.0 - f1 * 0.45);

  vec3 tint = uMaterialMode == MAT_ACRYLIC
    ? vec3(0.74, 0.94, 1.0)
    : vec3(0.78, 0.96, 1.0);

  return clamp(beer * trans * causticBoost * tint, 0.0, 2.85);
}

// Next-Event Estimation toward primary studio softboxes (stochastic 1-light sampling)
vec3 evalDirectSoftboxes(vec3 pos, vec3 N, vec3 albedo, inout uint rng) {
  bool pickKey = rand(rng) < 0.7;
  vec3 lightCenter = pickKey ? vec3(7.5, 14.5, 9.2) : vec3(-7.0, 8.5, -11.5);
  vec3 lightPower = pickKey ? vec3(2.45, 2.25, 2.02) / 0.7 : vec3(0.92, 1.15, 1.48) / 0.3;
  float lightRadius = pickKey ? 2.8 : 2.4;

  vec3 toLight = lightCenter - pos;
  vec3 lightDir = normalize(toLight);
  vec3 T, B;
  buildBasis(lightDir, T, B);
  float ang = 2.0 * PI * rand(rng);
  float rad = sqrt(rand(rng)) * lightRadius;
  vec3 samplePos = lightCenter + (T * cos(ang) + B * sin(ang)) * rad;
  vec3 L = normalize(samplePos - pos);
  float ndl = max(0.0, dot(N, L));
  if (ndl <= 0.0) return vec3(0.0);

  vec3 tr = traceLightTransmittance(pos + N * 0.004, L, length(samplePos - pos));
  return albedo * INV_PI * lightPower * ndl * tr;
}

// Analytical GGX specular highlight from primary studio softbox for crisp bevel & metal catchlights
vec3 evalDirectSpecular(vec3 pos, vec3 N, vec3 V, vec3 F0, float roughness, inout uint rng) {
  vec3 lightCenter = vec3(7.5, 14.5, 9.2);
  vec3 toLight = lightCenter - pos;
  vec3 lightDir = normalize(toLight);
  vec3 T, B;
  buildBasis(lightDir, T, B);
  float ang = 2.0 * PI * rand(rng);
  float rad = sqrt(rand(rng)) * 2.2;
  vec3 samplePos = lightCenter + (T * cos(ang) + B * sin(ang)) * rad;
  vec3 L = normalize(samplePos - pos);
  float ndl = max(0.0, dot(N, L));
  float ndv = max(1e-4, dot(N, V));
  if (ndl <= 0.0) return vec3(0.0);

  vec3 H = normalize(V + L);
  float ndh = max(0.0, dot(N, H));
  float vdh = max(0.0, dot(V, H));

  float a = max(0.02, roughness * roughness);
  float a2 = a * a;
  float denom = ndh * ndh * (a2 - 1.0) + 1.0;
  float D = a2 / (PI * denom * denom + 1e-5);
  float k = (roughness + 1.0);
  float k2 = (k * k) / 8.0;
  float G = (ndv / (ndv * (1.0 - k2) + k2)) * (ndl / (ndl * (1.0 - k2) + k2));
  vec3 F = fresnelSchlickConductor(vdh, F0);
  vec3 spec = (D * G * F) / max(1e-4, 4.0 * ndv * ndl);
  return clamp(spec, 0.0, 8.0) * vec3(1.6, 1.5, 1.38) * ndl;
}

void main() {
  uint rng = uint(gl_FragCoord.x) * 1973u
           + uint(gl_FragCoord.y) * 9277u
           + uint(uSampleCount + 1) * 26699u
           + 911u;
  pcgHash(rng);

  // Subpixel tent jitter for crisp anti-aliasing
  vec2 jitter = vec2(rand(rng) - 0.5, rand(rng) - 0.5);
  vec2 ndc = ((gl_FragCoord.xy + jitter) / uResolution) * 2.0 - 1.0;

  vec3 ro = uCamPos;
  vec3 rd = normalize(
    uCamForward +
    ndc.x * uAspect * uTanHalfFov * uCamRight +
    ndc.y * uTanHalfFov * uCamUp
  );

  // Pastel energy-conserving dispersion tint (clean crystal look even at sample 1)
  int heroChannel = int(rand(rng) * 3.0);
  vec3 channelWeight = vec3(1.0);
  float iorOffset = 0.0;
  if (uMaterialMode == MAT_ACRYLIC) {
    if (heroChannel == 0) {
      channelWeight = mix(vec3(1.0), vec3(3.0, 0.0, 0.0), 0.25);
      iorOffset = -0.005;
    } else if (heroChannel == 1) {
      channelWeight = mix(vec3(1.0), vec3(0.0, 3.0, 0.0), 0.25);
      iorOffset = 0.0;
    } else {
      channelWeight = mix(vec3(1.0), vec3(0.0, 0.0, 3.0), 0.25);
      iorOffset = 0.006;
    }
  }

  vec3 radiance = vec3(0.0);
  vec3 throughput = vec3(1.0);
  bool dispersedPrimary = false;
  bool escaped = false;
  bool clampEnvPeak = false;

  for (int bounce = 0; bounce < MAX_BOUNCES; bounce++) {
    HitInfo hit = intersectScene(ro, rd);

    if (hit.hitType == 0) {
      radiance += throughput * sampleEnvForBounce(rd, bounce, clampEnvPeak);
      escaped = true;
      break;
    }

    // Apply Beer-Lambert volume absorption when a ray exits a dielectric body
    if (hit.hitType == 1 && !hit.frontFace && (uMaterialMode == MAT_ACRYLIC || uMaterialMode == MAT_ICE)) {
      vec3 sigma = uMaterialMode == MAT_ACRYLIC
        ? vec3(0.50, 0.14, 0.014) * 1.15
        : vec3(0.44, 0.12, 0.015) * 1.35;
      throughput *= exp(-sigma * hit.t);
    }

    // Optional crisp bevel edge highlight
    if (hit.hitType == 1 && uShowEdges > 0.5 && bounce == 0) {
      float edgeFresnel = pow(1.0 - abs(dot(-rd, hit.normal)), 3.0);
      if (hit.matSlot == 1 && edgeFresnel > 0.36) {
        radiance += throughput * vec3(0.32, 0.55, 0.92) * 0.34;
      }
    }

    // ---------------- FLOOR HIT ----------------
    if (hit.hitType == 2) {
      float distR = length(hit.uv);
      float vignette = smoothstep(12.5, 32.0, distR);

      vec3 floorCol = vec3(0.022, 0.025, 0.031);
      // Subtle studio diameter calibration ring at r = 6.45
      if (distR >= 6.41 && distR <= 6.49) {
        floorCol = vec3(0.055, 0.062, 0.076);
      }

      // Smooth dark studio fill + direct softbox caustic highlights + clean satin sheen
      vec3 ambientFill = floorCol * vec3(0.45, 0.50, 0.58);
      vec3 direct = evalDirectSoftboxes(hit.pos, hit.normal, floorCol, rng);
      vec3 floorSheen = evalDirectSpecular(hit.pos, hit.normal, -rd, vec3(0.018), 0.34, rng) * 0.16;
      vec3 floorLighting = (ambientFill + direct * 1.18 + floorSheen) * (1.0 - vignette * 0.55);

      // Blend smoothly into dark cyclorama horizon
      if (vignette > 0.02) {
        vec3 skyHorizon = sampleCameraBackdrop(vec3(rd.x, max(0.05, -rd.y * 0.25 + 0.06), rd.z));
        floorLighting = mix(floorLighting, skyHorizon, vignette * 0.92);
      }

      radiance += throughput * floorLighting;
      escaped = true;
      break;
    }

    // ---------------- SNOWFLAKE CRYSTAL HIT ----------------
    vec3 N = hit.normal;
    vec3 gN = hit.geomNormal;

    if (uMaterialMode == MAT_ACRYLIC || uMaterialMode == MAT_ICE) {
      bool isAcrylic = uMaterialMode == MAT_ACRYLIC;
      float baseIor = isAcrylic ? (1.49 + (dispersedPrimary ? 0.0 : iorOffset)) : 1.31;
      float roughness = isAcrylic
        ? (hit.matSlot == 1 ? 0.095 : 0.014)
        : (hit.matSlot == 1 ? 0.20 : 0.08);

      // Crisp specular highlight on outer entry faces + icy edge transmission sheen against dark backdrop
      if (hit.frontFace) {
        radiance += throughput * evalDirectSpecular(hit.pos, N, -rd, vec3(0.052), roughness + 0.02, rng) * 0.95;
        float rimGlow = pow(1.0 - abs(dot(-rd, N)), 2.6);
        radiance += throughput * (isAcrylic ? vec3(0.30, 0.54, 0.85) : vec3(0.45, 0.72, 0.96)) * rimGlow * 0.32;
      }

      // Subtle milky subsurface glow for glacial ice & optical edge scattering for acrylic on exit
      if (!isAcrylic && !hit.frontFace && rand(rng) < 0.32) {
        vec3 frostTint = vec3(0.76, 0.92, 1.0);
        vec3 frostScatter = evalDirectSoftboxes(hit.pos, gN, frostTint, rng) * 0.75 + frostTint * 0.42;
        radiance += throughput * frostScatter * 0.58;
        throughput *= frostTint * 0.76;
        rd = sampleCosineHemisphere(-rd, rand(rng), rand(rng));
        ro = hit.pos + rd * 0.006;
        continue;
      }

      vec3 H = roughness < 0.025
        ? N
        : sampleGGX(N, roughness, rand(rng), rand(rng));
      if (dot(H, gN) < 0.0) H = N;

      float cosThetaI = abs(dot(-rd, H));
      float eta = hit.frontFace ? (1.0 / baseIor) : baseIor;
      float F = fresnelDielectric(cosThetaI, eta);

      if (rand(rng) < F) {
        vec3 reflDir = reflect(rd, H);
        if (dot(reflDir, gN) <= 0.0) reflDir = reflect(rd, gN);
        rd = normalize(reflDir);
        ro = hit.pos + gN * 0.006;
      } else {
        vec3 refrDir = refract(rd, H, eta);
        if (dot(refrDir, refrDir) < 1e-6) {
          rd = normalize(reflect(rd, H));
          ro = hit.pos + gN * 0.006;
        } else {
          if (isAcrylic && !dispersedPrimary) {
            throughput *= channelWeight;
            dispersedPrimary = true;
          }
          throughput *= isAcrylic ? vec3(0.92, 0.978, 1.0) : vec3(0.86, 0.955, 1.0);
          rd = normalize(refrDir);
          ro = hit.pos - gN * 0.006;
        }
      }
    } else if (uMaterialMode == MAT_METAL) {
      float rough = evalMetalBrush(hit.pos, hit.matSlot);
      vec3 F0 = hit.matSlot == 1 ? vec3(0.76, 0.80, 0.86) : vec3(0.88, 0.91, 0.95);

      // Direct GGX highlight from studio softbox + high-contrast HDR reflection bounce
      radiance += throughput * evalDirectSpecular(hit.pos, N, -rd, F0, rough, rng) * 0.65;

      vec3 H = sampleGGX(N, rough, rand(rng), rand(rng));
      if (dot(H, gN) < 0.0) H = N;
      vec3 L = reflect(rd, H);
      if (dot(L, gN) <= 0.0) L = reflect(rd, gN);
      float ndoth = max(0.0, dot(-rd, H));
      vec3 F = fresnelSchlickConductor(ndoth, F0);
      throughput *= F;
      rd = normalize(L);
      ro = hit.pos + gN * 0.006;
    } else {
      // MAT_WOOD — clean Baltic birch + laser-toasted edges without clearcoat firefly noise
      vec3 albedo;
      float rough;
      evalWoodMaterial(hit.pos, hit.uv, hit.matSlot, albedo, rough);
      vec3 directWood = evalDirectSoftboxes(hit.pos, N, albedo, rng);
      vec3 ambientWood = albedo * vec3(0.32, 0.36, 0.42);
      vec3 woodSheen = evalDirectSpecular(hit.pos, N, -rd, vec3(0.032), rough * 0.52, rng) * 0.28;
      radiance += throughput * (ambientWood + directWood * 0.82 + woodSheen);
      escaped = true;
      break;
    }

    // Russian Roulette termination after 4 bounces
    if (bounce >= 4) {
      float p = clamp(max(throughput.r, max(throughput.g, throughput.b)), 0.12, 0.96);
      if (rand(rng) > p) {
        radiance += throughput * sampleEnvForBounce(rd, bounce, clampEnvPeak) * 0.45;
        escaped = true;
        break;
      }
      throughput /= p;
    }
  }

  // Residual sky energy if max bounces reached inside dielectric TIR or metal crevice
  if (!escaped) {
    radiance += throughput * sampleEnvForBounce(rd, 1, clampEnvPeak) * 0.62;
  }

  // Sanitize NaN/Inf before accumulation so isolated micro-bevels never produce black pixels
  if (any(isnan(radiance)) || any(isinf(radiance))) {
    radiance = sampleCameraBackdrop(rd);
  }

  // Firefly clamp for clean Cycles convergence
  float maxComp = max(radiance.r, max(radiance.g, radiance.b));
  if (maxComp > 8.5) {
    radiance *= 8.5 / maxComp;
  }
  radiance = max(radiance, vec3(0.0));

  vec3 prev = uSampleCount > 0
    ? texelFetch(uAccumTex, ivec2(gl_FragCoord.xy), 0).rgb
    : vec3(0.0);

  float weight = 1.0 / float(uSampleCount + 1);
  vec3 accumulated = mix(prev, radiance, weight);
  fragColor = vec4(accumulated, 1.0);
}
`;

const DISPLAY_VERT = /* glsl */ `
out vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const DISPLAY_FRAG = /* glsl */ `
precision highp float;

in vec2 vUv;
layout(location = 0) out vec4 fragColor;

uniform sampler2D uAccumTex;
uniform vec2 uResolution;
uniform int uSampleCount;
uniform float uExposure;

// Blender AgX Filmic Tone Mapping (Troy Sobotka / Blender 4.0 AgX)
vec3 agxDefaultContrastApprox(vec3 x) {
  vec3 x2 = x * x;
  vec3 x4 = x2 * x2;
  return + 15.5     * x4 * x2
         - 40.14    * x4 * x
         + 31.96    * x4
         - 6.868    * x2 * x
         + 0.4298   * x2
         + 0.1191   * x
         - 0.00232;
}

vec3 blenderAgx(vec3 val) {
  const mat3 agxMat = mat3(
    0.842479062253094,  0.0423282422610123, 0.0423756549057051,
    0.0784335999999992, 0.878468636469772,  0.0784336,
    0.0792237451477643, 0.0791661274605434, 0.879142973793104
  );
  const mat3 agxMatInv = mat3(
     1.19687900512017,  -0.0528968517574562, -0.0529716355144438,
    -0.0980208811401368, 1.15190312990417,   -0.0980434501171241,
    -0.0990297440797205,-0.0989611768448433,  1.15107367264116
  );

  const float minEv = -12.47393;
  const float maxEv = 4.026069;

  val = max(val, vec3(1e-6));
  val = agxMat * val;
  val = max(val, vec3(1e-6));
  val = log2(val);
  val = (val - minEv) / (maxEv - minEv);
  val = clamp(val, 0.0, 1.0);
  val = agxDefaultContrastApprox(val);
  val = agxMatInv * val;
  val = clamp(val, 0.0, 1.0);
  return val;
}

vec3 linearToSrgb(vec3 c) {
  vec3 lo = c * 12.92;
  vec3 hi = 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055;
  return mix(lo, hi, step(vec3(0.0031308), c));
}

vec3 fetchBilinearHdr(vec2 uv) {
  vec2 maxCoord = uResolution - 1.0;
  vec2 texPos = clamp(uv * uResolution - 0.5, vec2(0.0), maxCoord);
  ivec2 i0 = ivec2(floor(texPos));
  ivec2 i1 = min(i0 + ivec2(1), ivec2(maxCoord));
  vec2 f = fract(texPos);
  vec3 c00 = texelFetch(uAccumTex, i0, 0).rgb;
  vec3 c10 = texelFetch(uAccumTex, ivec2(i1.x, i0.y), 0).rgb;
  vec3 c01 = texelFetch(uAccumTex, ivec2(i0.x, i1.y), 0).rgb;
  vec3 c11 = texelFetch(uAccumTex, i1, 0).rgb;
  return mix(mix(c00, c10, f.x), mix(c01, c11, f.x), f.y);
}

void main() {
  vec2 texPos = clamp(vUv * uResolution - 0.5, vec2(0.0), uResolution - 1.0);
  ivec2 px = ivec2(floor(texPos + 0.5));
  vec3 hdr = fetchBilinearHdr(vUv);

  // Lightweight edge-preserving bilateral denoise for early samples (fades out by 18 spp)
  float denoiseStrength = clamp(1.0 - float(max(0, uSampleCount - 2)) / 16.0, 0.0, 0.80);
  if (denoiseStrength > 0.01) {
    vec3 sum = hdr;
    float wSum = 1.0;
    float centerLum = dot(hdr, vec3(0.2126, 0.7152, 0.0722));
    for (int dy = -1; dy <= 1; dy++) {
      for (int dx = -1; dx <= 1; dx++) {
        if (dx == 0 && dy == 0) continue;
        ivec2 np = clamp(px + ivec2(dx, dy), ivec2(0), ivec2(uResolution) - 1);
        vec3 nCol = texelFetch(uAccumTex, np, 0).rgb;
        float nLum = dot(nCol, vec3(0.2126, 0.7152, 0.0722));
        float lumDiff = abs(nLum - centerLum) / max(0.15, centerLum + 0.15);
        float w = exp(-lumDiff * lumDiff * 6.5) * 0.55;
        sum += nCol * w;
        wSum += w;
      }
    }
    hdr = mix(hdr, sum / wSum, denoiseStrength);
  }

  vec3 mapped = blenderAgx(hdr * uExposure);
  fragColor = vec4(linearToSrgb(mapped), 1.0);
}
`;

function materialToInt(mat: Material3D): number {
  switch (mat) {
    case 'acrylic':
      return 0;
    case 'ice':
      return 1;
    case 'metal':
      return 2;
    case 'wood':
      return 3;
  }
}

export class CyclesPathTracer {
  readonly supported: boolean;
  private renderer: THREE.WebGLRenderer;
  private rtType: THREE.TextureDataType;
  private targetA: THREE.WebGLRenderTarget | null = null;
  private targetB: THREE.WebGLRenderTarget | null = null;
  private bvhTex: THREE.DataTexture | null = null;
  private triTex: THREE.DataTexture | null = null;

  private quadGeo: THREE.PlaneGeometry | null = null;
  private traceScene: THREE.Scene | null = null;
  private traceMat: THREE.ShaderMaterial | null = null;
  private displayScene: THREE.Scene | null = null;
  private displayMat: THREE.ShaderMaterial | null = null;
  private orthoCam: THREE.OrthographicCamera | null = null;

  private width = 1;
  private height = 1;
  private sampleCount = 0;
  private readFromA = true;

  private camRight = new THREE.Vector3();
  private camUp = new THREE.Vector3();
  private camForward = new THREE.Vector3();
  private invCrystalMatrix = new THREE.Matrix4();
  private crystalNormalMatrix = new THREE.Matrix3();

  constructor(renderer: THREE.WebGLRenderer) {
    this.renderer = renderer;
    const gl = renderer.getContext() as WebGL2RenderingContext;
    const isWebGL2 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
    const hasFloat = Boolean(gl.getExtension('EXT_color_buffer_float'));
    const hasHalfFloat = Boolean(gl.getExtension('EXT_color_buffer_half_float'));

    if (!isWebGL2 || (!hasFloat && !hasHalfFloat)) {
      this.supported = false;
      this.rtType = THREE.HalfFloatType;
      return;
    }

    this.supported = true;
    this.rtType = hasFloat ? THREE.FloatType : THREE.HalfFloatType;

    this.orthoCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quadGeo = new THREE.PlaneGeometry(2, 2);

    this.traceMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: PATH_TRACE_VERT,
      fragmentShader: PATH_TRACE_FRAG,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uAccumTex: { value: null },
        uBvhTex: { value: null },
        uTriTex: { value: null },
        uResolution: { value: new THREE.Vector2(1, 1) },
        uSampleCount: { value: 0 },
        uTriCount: { value: 0 },
        uMaterialMode: { value: 0 },
        uShowEdges: { value: 0 },
        uCamPos: { value: new THREE.Vector3() },
        uCamRight: { value: new THREE.Vector3(1, 0, 0) },
        uCamUp: { value: new THREE.Vector3(0, 1, 0) },
        uCamForward: { value: new THREE.Vector3(0, 0, -1) },
        uTanHalfFov: { value: Math.tan((38 * Math.PI) / 360) },
        uAspect: { value: 1 },
        uCrystalInvMatrix: { value: new THREE.Matrix4() },
        uCrystalMatrix: { value: new THREE.Matrix4() },
        uCrystalNormalMatrix: { value: new THREE.Matrix3() },
        uFloorY: { value: -0.5 },
      },
    });

    this.displayMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: DISPLAY_VERT,
      fragmentShader: DISPLAY_FRAG,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uAccumTex: { value: null },
        uResolution: { value: new THREE.Vector2(1, 1) },
        uSampleCount: { value: 1 },
        uExposure: { value: 0.92 },
      },
    });

    this.traceScene = new THREE.Scene();
    this.traceScene.add(new THREE.Mesh(this.quadGeo, this.traceMat));

    this.displayScene = new THREE.Scene();
    this.displayScene.add(new THREE.Mesh(this.quadGeo, this.displayMat));

    this.allocateTargets(2, 2);
  }

  private allocateTargets(w: number, h: number): void {
    const rw = Math.max(2, Math.floor(w));
    const rh = Math.max(2, Math.floor(h));
    if (this.targetA && this.width === rw && this.height === rh) return;

    this.targetA?.dispose();
    this.targetB?.dispose();

    const opts: THREE.RenderTargetOptions = {
      type: this.rtType,
      format: THREE.RGBAFormat,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      depthBuffer: false,
      stencilBuffer: false,
    };

    this.targetA = new THREE.WebGLRenderTarget(rw, rh, opts);
    this.targetB = new THREE.WebGLRenderTarget(rw, rh, opts);
    this.width = rw;
    this.height = rh;
    this.resetAccumulation();
  }

  setSize(cssWidth: number, cssHeight: number, scale: number): void {
    if (!this.supported) return;
    const rw = Math.max(2, Math.floor(cssWidth * scale));
    const rh = Math.max(2, Math.floor(cssHeight * scale));
    this.allocateTargets(rw, rh);
  }

  uploadBvh(bvh: PackedBvhResult): void {
    if (!this.supported || !this.traceMat) return;

    this.bvhTex?.dispose();
    this.triTex?.dispose();

    const bvhTex = new THREE.DataTexture(
      bvh.bvhData,
      BVH_TEX_WIDTH,
      bvh.bvhTexHeight,
      THREE.RGBAFormat,
      THREE.FloatType,
    );
    bvhTex.minFilter = THREE.NearestFilter;
    bvhTex.magFilter = THREE.NearestFilter;
    bvhTex.generateMipmaps = false;
    bvhTex.unpackAlignment = 1;
    bvhTex.needsUpdate = true;

    const triTex = new THREE.DataTexture(
      bvh.triData,
      BVH_TEX_WIDTH,
      bvh.triTexHeight,
      THREE.RGBAFormat,
      THREE.FloatType,
    );
    triTex.minFilter = THREE.NearestFilter;
    triTex.magFilter = THREE.NearestFilter;
    triTex.generateMipmaps = false;
    triTex.unpackAlignment = 1;
    triTex.needsUpdate = true;

    this.bvhTex = bvhTex;
    this.triTex = triTex;

    this.traceMat.uniforms.uBvhTex.value = bvhTex;
    this.traceMat.uniforms.uTriTex.value = triTex;
    this.traceMat.uniforms.uTriCount.value = bvh.triangleCount;
    this.resetAccumulation();
  }

  resetAccumulation(): void {
    this.sampleCount = 0;
    this.readFromA = true;
  }

  getSampleCount(): number {
    return this.sampleCount;
  }

  renderSample(
    camera: THREE.PerspectiveCamera,
    crystalMatrixWorld: THREE.Matrix4,
    floorY: number,
    material: Material3D,
    showEdges: boolean,
  ): number {
    if (
      !this.supported ||
      !this.traceMat ||
      !this.displayMat ||
      !this.traceScene ||
      !this.displayScene ||
      !this.orthoCam ||
      !this.targetA ||
      !this.targetB ||
      !this.bvhTex ||
      !this.triTex
    ) {
      return 0;
    }

    camera.updateMatrixWorld();
    camera.matrixWorld.extractBasis(this.camRight, this.camUp, this.camForward);
    this.camForward.negate(); // Camera looks down -Z in local camera space

    this.invCrystalMatrix.copy(crystalMatrixWorld).invert();
    this.crystalNormalMatrix.getNormalMatrix(crystalMatrixWorld);

    const u = this.traceMat.uniforms;
    u.uResolution.value.set(this.width, this.height);
    u.uSampleCount.value = this.sampleCount;
    u.uMaterialMode.value = materialToInt(material);
    u.uShowEdges.value = showEdges ? 1.0 : 0.0;
    u.uCamPos.value.copy(camera.position);
    u.uCamRight.value.copy(this.camRight);
    u.uCamUp.value.copy(this.camUp);
    u.uCamForward.value.copy(this.camForward);
    u.uTanHalfFov.value = Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5));
    u.uAspect.value = camera.aspect;
    u.uCrystalMatrix.value.copy(crystalMatrixWorld);
    u.uCrystalInvMatrix.value.copy(this.invCrystalMatrix);
    u.uCrystalNormalMatrix.value.copy(this.crystalNormalMatrix);
    u.uFloorY.value = floorY;

    const readTarget = this.readFromA ? this.targetA : this.targetB;
    const writeTarget = this.readFromA ? this.targetB : this.targetA;

    u.uAccumTex.value = readTarget.texture;

    const prevTarget = this.renderer.getRenderTarget();
    const prevToneMapping = this.renderer.toneMapping;

    // Accumulate in linear HDR without double tone-mapping
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.setRenderTarget(writeTarget);
    this.renderer.render(this.traceScene, this.orthoCam);

    // Blit accumulated buffer to screen with Blender AgX tone mapping + sRGB
    const nextSampleCount = this.sampleCount + 1;
    this.displayMat.uniforms.uAccumTex.value = writeTarget.texture;
    this.displayMat.uniforms.uResolution.value.set(this.width, this.height);
    this.displayMat.uniforms.uSampleCount.value = nextSampleCount;

    this.renderer.setRenderTarget(null);
    this.renderer.render(this.displayScene, this.orthoCam);

    this.renderer.setRenderTarget(prevTarget);
    this.renderer.toneMapping = prevToneMapping;

    this.sampleCount = nextSampleCount;
    this.readFromA = !this.readFromA;
    return nextSampleCount;
  }

  /**
   * Re-displays the latest converged accumulation buffer cleanly (e.g. on canvas resize).
   */
  presentCurrent(): void {
    if (!this.supported || !this.displayMat || !this.displayScene || !this.orthoCam || !this.targetA || !this.targetB) {
      return;
    }
    const latestTarget = this.readFromA ? this.targetA : this.targetB;
    const prevTarget = this.renderer.getRenderTarget();
    const prevToneMapping = this.renderer.toneMapping;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.displayMat.uniforms.uAccumTex.value = latestTarget.texture;
    this.displayMat.uniforms.uResolution.value.set(this.width, this.height);
    this.displayMat.uniforms.uSampleCount.value = Math.max(1, this.sampleCount);
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.displayScene, this.orthoCam);
    this.renderer.setRenderTarget(prevTarget);
    this.renderer.toneMapping = prevToneMapping;
  }

  dispose(): void {
    this.targetA?.dispose();
    this.targetB?.dispose();
    this.bvhTex?.dispose();
    this.triTex?.dispose();
    this.quadGeo?.dispose();
    this.traceMat?.dispose();
    this.displayMat?.dispose();
    this.targetA = null;
    this.targetB = null;
    this.bvhTex = null;
    this.triTex = null;
    this.quadGeo = null;
    this.traceMat = null;
    this.displayMat = null;
  }
}

export { BVH_NODE_TEXELS, BVH_TRI_TEXELS };
