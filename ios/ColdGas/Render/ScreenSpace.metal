// The temporal pipeline and the screen-space light (0410–0419, docs/NATIVE-FREEDRIVE.md §11). Each its own pipeline and pass,
// never a branch of the stage's or the world's uber-shaders (LESSONS: a branch there cost ≈ 40 ms):
//   motion     every pixel's motion from the resolved depth and last frame's lens (the camera, and everything that stands still)
//   objects    what moves on its own drawn again over it (the car, its wheels and parts, the parked row, the debris), with
//              last frame's model matrices; the transparent effects mark the reactive mask (sparks, jets, dust, spray)
//   ao         ground-truth-ish ambient occlusion at half size (horizons in two slices) and the key light's contact shadows
//   ao accum   a depth-aware blur and last frames' AO reprojected and clamped (temporal accumulation)
//   ssr        Free Drive's water and wet ground reflect what's on screen; the sky LUT's reflection stays where a ray misses
//   compose    both into the HDR frame: one pass, two blended draws (a multiply, then an add)
//   taa        the jittered frames resolved: history reprojected, clipped to the neighbourhood (variance), the reactive mask
// Real only for the jitter and TAA (Anime's ink and 8-bit's pixels stay crisp); AO and SSR stylised for Anime; 8-bit none.
// Every input to pow/sqrt/normalize is clamped (LESSONS: one NaN pixel is a flicker storm).
#include <metal_stdlib>
using namespace metal;
#include "../World/WorldShading.h"

struct TemporalU {
    float4x4 curVP;      // this frame's view-projection without the jitter (render space)
    float4x4 prevVP;     // last frame's, without its jitter, moved into this frame's render space (the floating origin)
    float4x4 invVP;      // the inverse of this frame's jittered view-projection (depth → position)
    float4x4 view;       // world → view
    float4 size;         // render w, h, 1/w, 1/h
    float4 jitter;       // xy this frame's jitter (px); z the frame's index; w 1: history is void (a cut, a new size)
    float4 keyView;      // the key light (towards it) in view space; w: contact shadows on
    float4 ao;           // radius (m), strength, max reach (px), the look's code
    float4 ssr;          // x on; y the reach (m); z strength; w the look's code
    float4 eye;          // the eye (render space); w far plane distance (m)
    float4 debug;        // x: `-ss-debug` 1 AO × contact, 2 reflections, 3 motion (render px), 4 the reactive mask
};

struct PostOut { float4 clip [[position]]; float2 uv; };
vertex PostOut cg_post_vertex(uint vid [[vertex_id]]) {
    float2 p = float2((vid << 1) & 2, vid & 2);
    PostOut o; o.clip = float4(p * 2.0 - 1.0, 0.0, 1.0); o.uv = float2(p.x, 1.0 - p.y); return o;
}

// Depth (0 near, 1 far) → view distance (m), through the projection's z terms (Frame.style y, z: P22, P32).
static inline float ss_dist(float d, constant WFrame& f) { return f.style.z / min(d + f.style.y, -1e-7); }
// A full-size pixel (centre) at view distance L → view-space position (camera looks down −z).
static inline float3 ss_view(float2 px, float L, constant WFrame& f) {
    float2 ndc = float2(px.x / f.proj.z * 2.0 - 1.0, 1.0 - px.y / f.proj.w * 2.0);
    return float3(ndc.x / f.proj.x * L, ndc.y / f.proj.y * L, -L);
}
static inline float ss_ign(float2 p) { return fract(52.9829189 * fract(dot(p, float2(0.06711056, 0.00583715)))); }   // interleaved gradient noise

// --- motion ------------------------------------------------------------------------------------------------------------
// MetalFX's convention: the vector points to where this pixel was last frame, in render pixels (y down); unjittered.
static inline half2 ss_motion(float4 cur, float4 prev, constant TemporalU& t) {
    float2 c = cur.xy / max(cur.w, 1e-6), p = prev.xy / max(prev.w, 1e-6);
    float2 mv = (p - c) * float2(0.5, -0.5) * t.size.xy;
    return half2(clamp(mv, -4096.0, 4096.0));
}
struct MotionOut { half2 v [[color(0)]]; half r [[color(1)]]; };
fragment MotionOut cg_motion_fragment(PostOut in [[stage_in]], depth2d<float> depth [[texture(0)]], constant TemporalU& t [[buffer(3)]]) {
    uint2 p = uint2(in.clip.xy);
    float d = depth.read(p);
    float2 ndc = float2((float(p.x) + 0.5) * t.size.z * 2.0 - 1.0, 1.0 - (float(p.y) + 0.5) * t.size.w * 2.0);
    float4 w = t.invVP * float4(ndc, min(d, 0.999999), 1.0);
    w /= (abs(w.w) > 1e-9 ? w.w : 1e-9);
    MotionOut o; o.v = ss_motion(t.curVP * float4(w.xyz, 1), t.prevVP * float4(w.xyz, 1), t); o.r = 0;
    return o;
}
// What moves on its own: its own model matrix this frame and last.
struct VelObj { float4x4 model, prevModel; };
struct VelIn { float3 pos [[attribute(0)]]; };
struct VelOut { float4 clip [[position]]; float4 cur; float4 prev; };
vertex VelOut cg_velocity_vertex(VelIn in [[stage_in]], constant WFrame& f [[buffer(1)]], constant VelObj& o [[buffer(2)]], constant TemporalU& t [[buffer(3)]]) {
    float4 w = o.model * float4(in.pos, 1), pw = o.prevModel * float4(in.pos, 1);
    VelOut v; v.clip = f.viewProj * w; v.cur = t.curVP * w; v.prev = t.prevVP * pw;
    return v;
}
struct VelFrag { half2 v [[color(0)]]; };
fragment VelFrag cg_velocity_fragment(VelOut in [[stage_in]], constant TemporalU& t [[buffer(3)]]) {
    VelFrag o; o.v = ss_motion(in.cur, in.prev, t); return o;
}
// The reactive mask: a transparent effect's footprint (its own vertex shader, this fragment), how far to trust this frame.
struct ReactFrag { half r [[color(1)]]; };
fragment ReactFrag cg_reactive_fragment(float4 pos [[position]], constant float& k [[buffer(0)]]) { ReactFrag o; o.r = half(k); return o; }

// --- TAA (the simulator's and a fallback where MetalFX's temporal scaler isn't) -----------------------------------------
static inline float3 ss_ycocg(float3 c) { return float3(dot(c, float3(0.25, 0.5, 0.25)), dot(c, float3(0.5, 0.0, -0.5)), dot(c, float3(-0.25, 0.5, -0.25))); }
static inline float3 ss_rgb(float3 c) { return float3(c.x + c.y - c.z, c.x + c.z, c.x - c.y - c.z); }
// History through a 5-tap Catmull-Rom (sharp: a bilinear history blurs a little more every frame).
static float3 ss_catmull(texture2d<float> tex, float2 uv, float2 size) {
    constexpr sampler s(filter::linear, address::clamp_to_edge);
    float2 pos = uv * size, c = floor(pos - 0.5) + 0.5, f = pos - c;
    float2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f), w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f);
    float2 w12 = w1 + w2, t0 = (c - 1.0) / size, t3 = (c + 2.0) / size, t12 = (c + w2 / max(w12, 1e-6)) / size;
    float3 r = tex.sample(s, float2(t12.x, t0.y)).rgb * (w12.x * w0.y)
             + tex.sample(s, float2(t0.x, t12.y)).rgb * (w0.x * w12.y) + tex.sample(s, t12).rgb * (w12.x * w12.y)
             + tex.sample(s, float2(t3.x, t12.y)).rgb * (w3.x * w12.y) + tex.sample(s, float2(t12.x, t3.y)).rgb * (w12.x * w3.y);
    float wsum = w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y;
    return max(r / max(wsum, 1e-4), 0.0);
}
fragment float4 cg_taa_fragment(PostOut in [[stage_in]], texture2d<float> cur [[texture(0)]], texture2d<float> hist [[texture(1)]],
                                texture2d<half> vel [[texture(2)]], texture2d<half> react [[texture(3)]], depth2d<float> depth [[texture(4)]],
                                constant TemporalU& t [[buffer(3)]]) {
    int2 p = int2(in.clip.xy), hi = int2(t.size.xy) - 1;
    float3 m1 = 0, m2 = 0, c0 = 0, mn = 1e9, mx = -1e9;
    float best = 2.0; int2 bp = p;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
        int2 q = clamp(p + int2(x, y), int2(0), hi);
        float3 s = ss_ycocg(cur.read(uint2(q)).rgb);
        m1 += s; m2 += s * s; mn = min(mn, s); mx = max(mx, s);
        if (x == 0 && y == 0) c0 = s;
        float dz = depth.read(uint2(q));
        if (dz < best) { best = dz; bp = q; }   // the nearest surface's motion: edges move with what's in front
    }
    float2 mv = float2(vel.read(uint2(bp)).xy);
    float2 uv = (float2(p) + 0.5 + mv) * t.size.zw;
    if (t.jitter.w > 0.5 || any(uv < 0.0) || any(uv > 1.0)) return float4(ss_rgb(c0), 1);
    float3 h = ss_ycocg(ss_catmull(hist, uv, t.size.xy));
    // Variance clipping (Salvi), inside the min/max box: history that isn't this neighbourhood is pulled to it, not kept (no ghosts).
    float3 mean = m1 / 9.0, sigma = sqrt(max(m2 / 9.0 - mean * mean, 0.0));
    float speed = length(mv);
    float g = mix(1.25, 0.85, saturate(speed / 24.0));
    float3 lo = max(mn, mean - g * sigma), hiB = min(mx, mean + g * sigma);
    float3 ctr = 0.5 * (hiB + lo), ext = max(0.5 * (hiB - lo), 1e-4), off = h - ctr;
    float3 u = abs(off / ext); float k = max(u.x, max(u.y, u.z));
    if (k > 1.0) h = ctr + off / k;
    // This frame's share: a tenth at rest, more while things move fast (less smear), all of it where the mask says so.
    float a = mix(0.1, 0.22, saturate(speed / 40.0));
    a = max(a, float(react.read(uint2(p)).r));
    return float4(ss_rgb(mix(h, c0, a)), 1);
}

// --- AO and contact shadows (half size) ---------------------------------------------------------------------------------
fragment float2 cg_ao_fragment(PostOut in [[stage_in]], depth2d<float> depth [[texture(0)]], constant WFrame& f [[buffer(1)]], constant TemporalU& t [[buffer(3)]]) {
    int2 hp = int2(in.clip.xy);
    int2 hi = int2(depth.get_width(), depth.get_height()) - 1;
    int2 p = min(hp * 2, hi);
    float d = depth.read(uint2(p));
    if (d >= 0.99999) return float2(1);
    float L = ss_dist(d, f);
    if (L > 220.0) return float2(1);
    float2 pc = float2(p) + 0.5;
    float3 P = ss_view(pc, L, f);
    // The normal from the nearer side of each axis (no smearing across an edge).
    float Lx0 = ss_dist(depth.read(uint2(clamp(p - int2(1, 0), int2(0), hi))), f), Lx1 = ss_dist(depth.read(uint2(clamp(p + int2(1, 0), int2(0), hi))), f);
    float Ly0 = ss_dist(depth.read(uint2(clamp(p - int2(0, 1), int2(0), hi))), f), Ly1 = ss_dist(depth.read(uint2(clamp(p + int2(0, 1), int2(0), hi))), f);
    float3 dx = abs(Lx1 - L) < abs(L - Lx0) ? ss_view(pc + float2(1, 0), Lx1, f) - P : P - ss_view(pc - float2(1, 0), Lx0, f);
    float3 dy = abs(Ly1 - L) < abs(L - Ly0) ? ss_view(pc + float2(0, 1), Ly1, f) - P : P - ss_view(pc - float2(0, 1), Ly0, f);
    float3 N = cross(dy, dx); N *= rsqrt(max(dot(N, N), 1e-20));
    if (dot(N, -P) < 0) N = -N;
    float R = t.ao.x;
    float rpx = min(R * f.proj.y * 0.5 * f.proj.w / L, t.ao.z);
    float noise = ss_ign(float2(hp) + t.jitter.z * 5.588238);
    float occ = 0;
    if (rpx > 1.5) {
        // Two slices, both sides, four steps each: the highest horizon (sin) under a falloff, as GTAO's integral reads it.
        for (int s = 0; s < 2; s++) {
            float ang = (noise + float(s) * 0.5) * M_PI_F;
            float2 dir = float2(cos(ang), sin(ang));
            for (int side = -1; side <= 1; side += 2) {
                float hmax = 0;
                for (int k = 1; k <= 4; k++) {
                    float2 q = pc + dir * float(side) * rpx * ((float(k) - 0.5 + fract(noise * 7.0)) / 4.0);
                    int2 qi = clamp(int2(q), int2(0), hi);
                    float Lq = ss_dist(depth.read(uint2(qi)), f);
                    float3 v = ss_view(float2(qi) + 0.5, Lq, f) - P;
                    float dist2 = dot(v, v);
                    float h = dot(v, N) * rsqrt(max(dist2, 1e-8));
                    float fall = saturate(1.0 - dist2 / (R * R));
                    hmax = max(hmax, (h - 0.1) * fall);
                }
                occ += hmax;
            }
        }
        occ = saturate(occ / 4.0 * 2.0);
    }
    float ao = 1.0 - occ;
    ao = mix(ao, 1.0, smoothstep(120.0, 220.0, L));
    // Contact shadows: a short march toward the key light; what stands in the way within a hand's breadth darkens it, less the
    // further along the march it's met (a contact shadow is the shadow map's last centimetres, never a shadow of its own).
    float cs = 1.0;
    if (t.keyView.w > 0.5 && L < 45.0 && dot(N, t.keyView.xyz) > 0.05) {
        float3 Lv = t.keyView.xyz;
        float reach = 0.18 + L * 0.006;
        float3 Pb = P + N * (0.02 + L * 0.0015);   // lift off the surface a hair (its own depth's quantisation)
        for (int k = 1; k <= 10; k++) {
            float3 r = Pb + Lv * reach * ((float(k) - 1.0 + noise) / 10.0);
            float rz = -r.z;
            if (rz < 0.05) break;
            float2 px = float2((r.x * f.proj.x / rz * 0.5 + 0.5) * f.proj.z, (0.5 - r.y * f.proj.y / rz * 0.5) * f.proj.w);
            if (any(px < 0.0) || px.x > f.proj.z || px.y > f.proj.w) break;
            float Ls = ss_dist(depth.read(uint2(clamp(int2(px), int2(0), hi))), f);
            float gap = rz - Ls;
            if (gap > 0.01 && gap < 0.12 + rz * 0.006) { cs = (float(k) - 1.0) / 10.0; break; }
        }
        cs = mix(cs, 1.0, smoothstep(25.0, 45.0, L));
    }
    return float2(ao, cs);
}
// A depth-aware 3 × 3 blur of this frame's AO, and last frames' reprojected into it, held to this neighbourhood's range.
fragment float2 cg_ao_accum_fragment(PostOut in [[stage_in]], texture2d<float> raw [[texture(0)]], texture2d<float> hist [[texture(1)]],
                                     texture2d<half> vel [[texture(2)]], depth2d<float> depth [[texture(3)]],
                                     constant WFrame& f [[buffer(1)]], constant TemporalU& t [[buffer(3)]]) {
    int2 hp = int2(in.clip.xy), hhi = int2(raw.get_width(), raw.get_height()) - 1, fhi = int2(depth.get_width(), depth.get_height()) - 1;
    float Lc = ss_dist(depth.read(uint2(min(hp * 2, fhi))), f);
    float2 sum = 0, mn = 1, mx = 0; float wsum = 0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
        int2 q = clamp(hp + int2(x, y), int2(0), hhi);
        float2 a = raw.read(uint2(q)).rg;
        float Lq = ss_dist(depth.read(uint2(min(q * 2, fhi))), f);
        float w = exp(-abs(Lq - Lc) / max(0.03 * Lc, 0.02));
        sum += a * w; wsum += w; mn = min(mn, a); mx = max(mx, a);
    }
    float2 cur = sum / max(wsum, 1e-4);
    float2 mv = float2(vel.read(uint2(min(hp * 2, fhi))).xy);
    float2 uv = (float2(hp) + 0.5) / float2(hhi + 1) + mv * t.size.zw;
    if (t.jitter.w > 0.5 || any(uv < 0.0) || any(uv > 1.0)) return cur;
    constexpr sampler s(filter::linear, address::clamp_to_edge);
    float2 h = clamp(hist.sample(s, uv).rg, mn - 0.05, mx + 0.05);
    return mix(h, cur, 0.2);
}

// --- SSR (Free Drive's water and wet ground; half size) -----------------------------------------------------------------
fragment float4 cg_ssr_fragment(PostOut in [[stage_in]], depth2d<float> depth [[texture(0)]], texture2d<float> hdr [[texture(1)]],
                                constant WFrame& f [[buffer(1)]], constant TemporalU& t [[buffer(3)]], constant WorldGPU& g [[buffer(6)]],
                                texture2d_array<float> surface [[texture(11)]], texture2d<int> leafIndex [[texture(13)]]) {
    int2 hp = int2(in.clip.xy), hi = int2(depth.get_width(), depth.get_height()) - 1;
    int2 p = min(hp * 2, hi);
    float d = depth.read(uint2(p));
    if (d >= 0.99999) return 0;
    float2 ndc = float2((float(p.x) + 0.5) * t.size.z * 2.0 - 1.0, 1.0 - (float(p.y) + 0.5) * t.size.w * 2.0);
    float4 w4 = t.invVP * float4(ndc, d, 1); float3 P = w4.xyz / w4.w;
    float4 land = world_landAt(P.xz, g, leafIndex, surface);
    bool water = land.a > 0.002;
    float wet = water ? 1.0 : saturate((land.b - 0.3) / 0.5) * 0.55;
    if (wet < 0.02) return 0;
    float3 V = P - t.eye.xyz; float Lv = length(V); V /= max(Lv, 1e-4);
    // Ground: the depth's normal; water: mostly up (its ripples are its own shader's; the depth would alias them).
    float2 ndx = ndc + float2(4.0 * t.size.z, 0), ndy = ndc - float2(0, 4.0 * t.size.w);
    float4 ax = t.invVP * float4(ndx, depth.read(uint2(min(p + int2(2, 0), hi))), 1), ay = t.invVP * float4(ndy, depth.read(uint2(min(p + int2(0, 2), hi))), 1);
    float3 Nd = cross(ay.xyz / ay.w - P, ax.xyz / ax.w - P); Nd *= rsqrt(max(dot(Nd, Nd), 1e-20)); if (Nd.y < 0) Nd = -Nd;
    float3 N = water ? normalize(mix(float3(0, 1, 0), Nd, 0.15)) : (Nd.y > 0.75 ? Nd : float3(0, 1, 0));
    float3 R = reflect(V, N);
    if (R.y < 0.0) return 0;
    float ndv = saturate(dot(-V, N));
    float F = 0.02 + 0.98 * pow(1.0 - ndv, 5.0);
        float stepT = 0.4 + Lv * 0.01, tPrev = 0, tCur = stepT;
    float hitT = -1; float2 hitUV = 0;
    for (int i = 0; i < 22 && tCur < t.ssr.y; i++) {
        float3 Q = P + R * tCur;
        float4 c = f.viewProj * float4(Q, 1);
        if (c.w <= 0.05) break;
        float2 uv = float2(c.x / c.w * 0.5 + 0.5, 0.5 - c.y / c.w * 0.5);
        if (any(uv < 0.0) || any(uv > 1.0)) break;
        float Ls = ss_dist(depth.read(uint2(clamp(int2(uv * t.size.xy), int2(0), hi))), f);
        float gap = c.w - Ls;
        if (gap > 0.0 && gap < max(0.6, tCur * 0.25)) {
            // Refine between the last step in front and this one behind.
            float a = tPrev, b = tCur;
            for (int r = 0; r < 4; r++) {
                float m = 0.5 * (a + b); float4 cm = f.viewProj * float4(P + R * m, 1);
                float2 um = float2(cm.x / cm.w * 0.5 + 0.5, 0.5 - cm.y / cm.w * 0.5);
                float Lm = ss_dist(depth.read(uint2(clamp(int2(um * t.size.xy), int2(0), hi))), f);
                if (cm.w > Lm) b = m; else a = m;
            }
            float4 cb = f.viewProj * float4(P + R * b, 1);
            hitUV = float2(cb.x / cb.w * 0.5 + 0.5, 0.5 - cb.y / cb.w * 0.5); hitT = b;
            break;
        }
        tPrev = tCur; tCur = tCur * 1.32 + stepT;
    }
    if (hitT < 0) return 0;   // a miss: the water's own reflection (the sky LUT, the mirrored skyline) stays
    constexpr sampler s(filter::linear, address::clamp_to_edge);
    float3 col = max(hdr.sample(s, hitUV).rgb, 0.0);
    float2 e = abs(hitUV - 0.5) * 2.0;
    float conf = (1.0 - smoothstep(0.75, 1.0, max(e.x, e.y))) * (1.0 - smoothstep(0.6, 1.0, hitT / t.ssr.y));
    float k = F * wet * conf * t.ssr.z;
    if (t.ssr.w > 0.5) {   // Anime: the reflection as a painted shape: two flat bands of its colour, a hard edge, no falloff
        float y = dot(col, float3(0.2126, 0.7152, 0.0722));
        col *= (y > 0.35 ? 0.9 : 0.55) / max(y, 1e-3) * min(y, 1.0);
        k = step(0.18, k) * 0.32 * wet;
    }
    return float4(col, saturate(k));
}

// --- compose into the HDR frame -------------------------------------------------------------------------------------------
// Two full-screen draws in one pass with fixed-function blending (the simulator refuses programmable blending): first the
// multiply (dst × AO × contact × (1 − the reflection's weight)), then the add (the reflection × its weight). The debug views
// zero the frame in the first and draw themselves in the second.
static float3 ss_occlusion(uint2 p, float d, texture2d<float> ao, depth2d<float> depth, constant WFrame& f, constant TemporalU& t) {
    if (t.ao.y <= 0 || d >= 0.99999) return float3(1);
    // Joint-bilateral upsample: the four half-size texels round this pixel, weighted by how near their depth is to its own.
    float L = ss_dist(d, f);
    int2 hhi = int2(ao.get_width(), ao.get_height()) - 1, fhi = int2(depth.get_width(), depth.get_height()) - 1;
    float2 hpos = (float2(p) + 0.5) * 0.5 - 0.5, b = floor(hpos), fr = hpos - b;
    float2 sum = 0; float ws = 0;
    for (int y = 0; y <= 1; y++) for (int x = 0; x <= 1; x++) {
        int2 q = clamp(int2(b) + int2(x, y), int2(0), hhi);
        float Lq = ss_dist(depth.read(uint2(min(q * 2, fhi))), f);
        float w = (x ? fr.x : 1.0 - fr.x) * (y ? fr.y : 1.0 - fr.y) * exp(-abs(Lq - L) / max(0.03 * L, 0.02)) + 1e-5;
        sum += ao.read(uint2(q)).rg * w; ws += w;
    }
    float2 a = sum / ws;
    float occ = mix(1.0, a.x, t.ao.y), cs = mix(1.0, a.y, t.keyView.w > 0.5 ? 0.55 : 0.0);
    if (t.ao.w > 0.5) return mix(float3(0.72, 0.76, 0.92), float3(1.0), 1.0 - step(occ * cs, 0.8));   // Anime: one more cel band, cool and flat
    return float3(occ * cs);
}
fragment float4 cg_screenlight_mul_fragment(PostOut in [[stage_in]], texture2d<float> ao [[texture(0)]], texture2d<float> ssr [[texture(1)]],
                                            depth2d<float> depth [[texture(2)]], constant WFrame& f [[buffer(1)]], constant TemporalU& t [[buffer(3)]]) {
    if (t.debug.x > 0.5) return float4(0);
    uint2 p = uint2(in.clip.xy);
    float3 k = ss_occlusion(p, depth.read(p), ao, depth, f, t);
    if (t.ssr.x > 0.5) { constexpr sampler s(filter::linear, address::clamp_to_edge); k *= 1.0 - ssr.sample(s, in.uv).a; }
    return float4(k, 1);
}
fragment float4 cg_screenlight_add_fragment(PostOut in [[stage_in]], texture2d<float> ao [[texture(0)]], texture2d<float> ssr [[texture(1)]],
                                            depth2d<float> depth [[texture(2)]], texture2d<half> vel [[texture(3)]], texture2d<half> react [[texture(4)]],
                                            constant WFrame& f [[buffer(1)]], constant TemporalU& t [[buffer(3)]]) {
    uint2 p = uint2(in.clip.xy);
    constexpr sampler s(filter::linear, address::clamp_to_edge);
    float k = 0.5 / max(f.fogRange.z, 1e-3);   // the debug views: mid-grey through the exposure
    if (t.debug.x > 3.5) return float4(float3(float(react.read(p).r)) * k, 0);
    if (t.debug.x > 2.5) { float2 m = float2(vel.read(p).xy); return float4(float3(saturate(abs(m.x) / 8.0), saturate(abs(m.y) / 8.0), 0.0) * k, 0); }
    if (t.debug.x > 1.5) { float4 r = ssr.sample(s, in.uv); return float4(mix(float3(0.02, 0.02, 0.05), r.rgb, saturate(r.a * 4.0)), 0); }
    if (t.debug.x > 0.5) return float4(ss_occlusion(p, depth.read(p), ao, depth, f, t) * k, 0);
    if (t.ssr.x < 0.5) discard_fragment();
    float4 r = ssr.sample(s, in.uv);
    if (r.a <= 0.001) discard_fragment();
    return float4(r.rgb * r.a, 0);
}
