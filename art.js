'use strict';
/* PixelPups — everything visual: voxel models, portraits, scenes, sky and weather. Needs three.js + data.js. */
window.VP_ART = (function () {
  const D = window.VP_DATA;
  const V3 = THREE.Vector3;
  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ===================================================================
  // Building blocks (shared geometry + material caches keep phones happy)
  // ===================================================================
  const geoCache = new Map();
  const matCache = new Map();
  const plainMats = new WeakSet();
  function geo(w, h, d) {
    const k = w + '|' + h + '|' + d;
    let g = geoCache.get(k);
    if (!g) { g = new THREE.BoxGeometry(w, h, d); geoCache.set(k, g); }
    return g;
  }
  function mat(color) {
    let m = matCache.get(color);
    if (!m) { m = new THREE.MeshLambertMaterial({ color }); matCache.set(color, m); plainMats.add(m); }
    return m;
  }
  function box(parent, w, h, d, color, x = 0, y = 0, z = 0) {
    const m = new THREE.Mesh(geo(w, h, d), typeof color === 'string' ? mat(color) : color);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  }
  function pivot(parent, x = 0, y = 0, z = 0) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    parent.add(g);
    return g;
  }

  const shadowGeo = new THREE.CircleGeometry(0.5, 18);
  const shadowMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.16, depthWrite: false });
  function blob(sx, sz) {
    const m = new THREE.Mesh(shadowGeo, shadowMat);
    m.rotation.x = -Math.PI / 2;
    m.position.y = 0.05;
    m.scale.set(sx, sz, 1);
    m.renderOrder = 1;
    return m;
  }

  // ----- emoji + text sprites -----
  const emojiTex = new Map();
  function emojiTexture(e) {
    if (emojiTex.has(e)) return emojiTex.get(e);
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const x = c.getContext('2d');
    x.font = '50px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillText(e, 32, 36);
    const t = new THREE.CanvasTexture(c);
    emojiTex.set(e, t);
    return t;
  }
  function emojiSprite(e, size) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: emojiTexture(e), transparent: true, depthWrite: false }));
    s.scale.set(size, size, 1);
    return s;
  }
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  // the way out of a place is a small round pin that stays the same size on screen, never a big sign
  const PINS = { '🏠 Home': ['home', 'Home'], '🚪 Exit': ['door', 'Exit'] };
  function pinSprite(kind, label) {
    const c = document.createElement('canvas');
    c.width = 160; c.height = 196;
    const x = c.getContext('2d');
    x.fillStyle = 'rgba(30,20,60,0.22)';
    x.beginPath(); x.arc(80, 68, 56, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#ffffff';
    x.beginPath(); x.arc(80, 64, 56, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#ff7a59';
    x.beginPath(); x.arc(80, 64, 47, 0, Math.PI * 2); x.fill();
    x.strokeStyle = '#ffffff'; x.lineWidth = 8; x.lineCap = 'round'; x.lineJoin = 'round';
    x.beginPath();
    if (kind === 'home') { x.moveTo(52, 66); x.lineTo(80, 42); x.lineTo(108, 66); x.moveTo(60, 60); x.lineTo(60, 88); x.lineTo(100, 88); x.lineTo(100, 60); x.moveTo(74, 88); x.lineTo(74, 74); x.lineTo(86, 74); x.lineTo(86, 88); }
    else { x.moveTo(64, 88); x.lineTo(64, 42); x.lineTo(96, 42); x.lineTo(96, 88); x.moveTo(56, 88); x.lineTo(104, 88); x.moveTo(86, 66); x.lineTo(86, 68); }
    x.stroke();
    x.font = 'bold 30px -apple-system, "Segoe UI", sans-serif';
    const w = Math.ceil(x.measureText(label).width) + 30;
    x.fillStyle = 'rgba(255,255,255,0.95)';
    roundRect(x, 80 - w / 2, 136, w, 44, 16);
    x.fill();
    x.fillStyle = '#3a2f45'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(label, 80, 159);
    const tex = new THREE.CanvasTexture(c);
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false, sizeAttenuation: false }));
    s.renderOrder = 40;
    const h = 0.075;
    s.scale.set(h * 160 / 196, h, 1);
    s.userData.text = label;
    s.userData.pin = kind;
    return s;
  }
  function textSprite(text, height = 0.6) {
    if (PINS[text]) return pinSprite(...PINS[text]);
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false }));
    s.userData.h = height;
    setSpriteText(s, text);
    return s;
  }
  function setSpriteText(s, text) {
    if (s.userData.text === text) return;
    s.userData.text = text;
    const c = document.createElement('canvas');
    const ctx = c.getContext('2d');
    const font = 'bold 40px -apple-system, "Segoe UI", sans-serif';
    ctx.font = font;
    const w = Math.ceil(ctx.measureText(text).width) + 44;
    c.width = w; c.height = 72;
    ctx.font = font;
    ctx.fillStyle = 'rgba(255,255,255,0.94)';
    roundRect(ctx, 0, 0, w, 72, 22);
    ctx.fill();
    ctx.fillStyle = '#3a2f45';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, w / 2, 38);
    if (s.material.map) s.material.map.dispose();
    s.material.map = new THREE.CanvasTexture(c);
    s.material.needsUpdate = true;
    s.scale.set((s.userData.h * w) / 72, s.userData.h, 1);
  }

  // ===================================================================
  // Special materials (some change with time of day)
  // ===================================================================
  const M = {
    lamp: new THREE.MeshLambertMaterial({ color: '#fff0c4', emissive: '#ffcf6b', emissiveIntensity: 0.65 }),
    water: new THREE.MeshLambertMaterial({ color: '#7cc8f0', emissive: '#3a8fd0', emissiveIntensity: 0.25 }),
    screen: new THREE.MeshLambertMaterial({ color: '#8fc4ff', emissive: '#4a90e2', emissiveIntensity: 0.6 }),
    fire: new THREE.MeshLambertMaterial({ color: '#ffb347', emissive: '#ff7a1a', emissiveIntensity: 0.9 }),
    fire2: new THREE.MeshLambertMaterial({ color: '#ffe066', emissive: '#ffcc33', emissiveIntensity: 0.9 }),
    glass: new THREE.MeshLambertMaterial({ color: '#bfe6ff', transparent: true, opacity: 0.35, depthWrite: false }),
    gold: new THREE.MeshLambertMaterial({ color: '#ffd34d', emissive: '#c99a00', emissiveIntensity: 0.35 }),
    window: new THREE.MeshLambertMaterial({ color: '#a9d8f5', emissive: '#1d2a55', emissiveIntensity: 0 }),
    mud: new THREE.MeshLambertMaterial({ color: '#6b4a2b' }),
    grass: new THREE.MeshLambertMaterial({ color: '#5e8c3a' }),
    firefly: new THREE.MeshLambertMaterial({ color: '#fff59d', emissive: '#ffee58', emissiveIntensity: 1 }),
    sea: new THREE.MeshLambertMaterial({ color: '#3a95c8', emissive: '#1f6f9a', emissiveIntensity: 0.1 }),
    redOn: new THREE.MeshLambertMaterial({ color: '#ff5252', emissive: '#ff1744', emissiveIntensity: 0.9 }),
    greenOn: new THREE.MeshLambertMaterial({ color: '#69f0ae', emissive: '#00e676', emissiveIntensity: 0.9 }),
    lightOff: new THREE.MeshLambertMaterial({ color: '#3a3a3a' }),
    crystal: new THREE.MeshLambertMaterial({ color: '#b388ff', emissive: '#7c4dff', emissiveIntensity: 0.6 }),
    slime: new THREE.MeshLambertMaterial({ color: '#69f0ae', emissive: '#00e676', emissiveIntensity: 0.7 }),
    orb: new THREE.MeshLambertMaterial({ color: '#e1f5fe', emissive: '#80d8ff', emissiveIntensity: 0.5 }),
    bulbs: ['#ff5252', '#ffeb3b', '#69f0ae', '#40c4ff', '#e040fb'].map((c) => new THREE.MeshLambertMaterial({ color: c, emissive: c, emissiveIntensity: 0.9 })),
  };

  // ===================================================================
  // The look on three.js r186 (the older fallback library keeps the plain look):
  // a real sky, water that looks like what it is, and the block style for places and furniture
  // ===================================================================
  const NEWLOOK = THREE.NeutralToneMapping !== undefined && !!THREE.ShaderMaterial;
  // one set of sky values, shared by the sky dome and everything that reflects it (game.js fills them in every frame)
  const SKY = {
    ppT: { value: 0 }, ppZen: { value: new THREE.Color('#5a9be6') }, ppHor: { value: new THREE.Color('#cfe6f2') }, ppGlow: { value: new THREE.Color('#000000') },
    ppSun: { value: new V3(-0.3, 0.9, 0.2).normalize() }, ppMoon: { value: new V3(0.3, 0.7, -0.5).normalize() },
    ppNight: { value: 0 }, ppClear: { value: 1 }, ppStars: { value: 0 }, ppCloud: { value: 0.3 }, ppCloudCol: { value: new THREE.Color('#ffffff') },
    ppRain: { value: 0 }, ppRefl: { value: 1 }, ppLite: { value: 0 },
  };
  const SKY_GLSL = `
uniform float ppT, ppNight, ppClear, ppStars, ppCloud, ppRain, ppRefl, ppLite;
uniform vec3 ppZen, ppHor, ppGlow, ppSun, ppMoon, ppCloudCol;
float pph(vec2 p) { p = fract(p * vec2(233.34, 851.73)); p += dot(p, p + 23.45); return fract(p.x * p.y); }
float ppn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(pph(i), pph(i + vec2(1.0, 0.0)), f.x), mix(pph(i + vec2(0.0, 1.0)), pph(i + vec2(1.0, 1.0)), f.x), f.y); }
vec3 ppSky(vec3 dir, int q) {
  float y = dir.y;
  vec3 c = mix(ppHor, ppZen, smoothstep(0.0, 0.6, y));
  c = mix(c, ppHor * 0.82, smoothstep(0.0, -0.35, y));
  float toward = max(dot(normalize(vec3(dir.x, 0.0001, dir.z)), normalize(vec3(ppSun.x, 0.0001, ppSun.z))), 0.0);
  float s = max(dot(dir, ppSun), 0.0);
  c += ppGlow * (pow(s, 5.0) * 0.5 + pow(s, 40.0) * 0.6 + smoothstep(0.3, 0.0, abs(y)) * toward * toward * 0.45);
  if (q >= 2) {
    // stars: little square ones, twinkling, high up
    vec2 sp = dir.xz / (max(y, 0.0) + 0.3) * 48.0;
    vec2 sc = floor(sp);
    float st = pph(sc);
    vec2 so = abs(fract(sp) - 0.5 - (vec2(pph(sc + 3.1), pph(sc + 7.7)) - 0.5) * 0.5);
    float sd = max(so.x, so.y);
    float tw = 0.55 + 0.45 * sin(ppT * (0.8 + st * 2.5) + st * 40.0);
    c += vec3(0.92, 0.95, 1.0) * step(0.972, st) * (1.0 - smoothstep(0.08, 0.12, sd)) * smoothstep(0.08, 0.4, y) * tw * ppStars * 1.8;
  }
  // the sun and the moon (only in the sky itself: on water they show as glitter instead)
  if (q >= 2) {
  float sd2 = dot(dir, ppSun);
  c += vec3(1.0, 0.93, 0.78) * smoothstep(0.9986, 0.9991, sd2) * 3.0 * ppClear * smoothstep(-0.02, 0.03, ppSun.y);
  c += vec3(1.0, 0.85, 0.6) * pow(max(sd2, 0.0), 300.0) * 0.8 * ppClear;
  float md = dot(dir, ppMoon);
  float disc = smoothstep(0.99905, 0.9993, md);
  vec3 mside = normalize(cross(ppMoon, vec3(0.0, 1.0, 0.0)));
  float mare = ppn(vec2(dot(dir, mside), dir.y - ppMoon.y) * 70.0 + 3.0) * 0.4;
  c += vec3(0.95, 0.96, 1.0) * (disc * (1.5 - mare) + pow(max(md, 0.0), 220.0) * 0.25 + pow(max(md, 0.0), 10.0) * 0.06) * ppNight * ppClear;
  }
  if (q >= 1 && y > 0.0) {
    // clouds made of blocks, drifting slowly
    vec2 cp = dir.xz / (y + 0.1) * 2.4 + vec2(ppT * 0.010, ppT * 0.004);
    vec2 cq = floor(cp * 5.0) / 5.0;
    float n = ppn(cq) * 0.55 + ppn(cq * 2.03 + 5.2) * 0.3 + ppn(cq * 4.1 + 1.7) * 0.15;
    float cov = smoothstep(1.0 - ppCloud, 1.06 - ppCloud, n) * smoothstep(0.0, 0.16, y);
    float lit = 0.86 + 0.14 * ppn(cq * 3.0 + 9.0);
    vec3 cc = ppCloudCol * lit + ppGlow * 0.6 * pow(s, 3.0);
    c = mix(c, cc, cov * 0.94);
  }
  return c;
}
`;
  // the sky: a dome that travels with the camera, always drawn behind everything (and never outlined)
  function buildSkyDome() {
    if (!NEWLOOK) return null;
    const mtl = new THREE.ShaderMaterial({
      uniforms: SKY,
      vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z = gl_Position.w * 0.99999; }',
      fragmentShader: SKY_GLSL + '\nvarying vec3 vDir; void main() { gl_FragColor = vec4(ppSky(normalize(vDir), 2), 1.0); }',
      side: THREE.BackSide, depthWrite: false, fog: false,
    });
    const m = new THREE.Mesh(new THREE.SphereGeometry(100, 40, 20), mtl);
    m.frustumCulled = false;
    m.renderOrder = 1e6;   // drawn after everything solid, so only the bits of sky you can actually see get coloured
    m.userData.noShadow = true;
    return m;
  }
  // Water by kind: still ponds and fountains, flowing creeks and rivers, the sea (with foam along the shore at the
  // box's +z edge), puddles and the indoor pool. Every kind keeps its own colour and lighting, and adds ripples,
  // the sky mirrored in it, glints and sparkles, rings when it rains.
  const WATER_KIND = {
    still: { refl: 0.6, sc: 1.1, amp: 0.2, sp: 0.45, spark: 0.7, clouds: 1, lightK: 1.3 },
    flow: { refl: 0.4, sc: 1.5, amp: 0.3, sp: 0.9, spark: 0.9, clouds: 0, lightK: 1.5 },
    sea: { refl: 0.6, sc: 0.65, amp: 0.26, sp: 0.6, spark: 0.9, clouds: 1, lightK: 1.2 },
    ocean: { refl: 0.6, sc: 0.65, amp: 0.26, sp: 0.6, spark: 0.9, clouds: 1, lightK: 1.2 },
    puddle: { refl: 0.95, sc: 2.4, amp: 0.05, sp: 0.3, spark: 0.4, clouds: 1, lightK: 0.6 },
    pool: { refl: 0.3, sc: 1.1, amp: 0.14, sp: 0.6, spark: 0.3, clouds: 0, lightK: 1.0 },
  };
  const gf = (v) => (Number.isInteger(v) ? v + '.0' : String(v));
  const WATER_FRAG = (K) => `{
  float pTop = step(0.5, vPN.y);
  vec2 p = vPW.xz;
  float t = ppT * ${gf(K.sp)};
  vec2 fl = ppFlow * ppT;
  float a = ppn(p * ${gf(K.sc)} - fl + vec2(t * 0.35, t * 0.21));
  float b = ppn(p * ${gf(K.sc * 1.9)} - fl * 1.3 - vec2(t * 0.27, -t * 0.33) + 4.0);
  float c3 = ppn(p * ${gf(K.sc * 3.7)} - fl * 1.6 + vec2(-t * 0.5, t * 0.45) + 9.0);
  vec3 N = normalize(vec3((a - 0.5) * ${gf(K.amp)} + (c3 - 0.5) * ${gf(K.amp * 0.4)}, 1.0, (b - 0.5) * ${gf(K.amp)} + (c3 - 0.5) * ${gf(K.amp * 0.4)}));
  // rain: rings spreading on the water
  if (ppRain > 0.01) {
    vec2 rc = floor(p * 1.6), rf = fract(p * 1.6) - 0.5;
    float h = pph(rc);
    vec2 ro = (vec2(pph(rc + 1.3), pph(rc + 2.7)) - 0.5) * 0.5;
    float ph = fract(ppT * 0.9 + h * 7.0);
    float rr = length(rf - ro);
    float ring = (1.0 - smoothstep(0.0, 0.05, abs(rr - ph * 0.45))) * (1.0 - ph) * step(h, ppRain);
    N.xz += (rf - ro) / max(rr, 0.001) * ring * 0.6;
    N = normalize(N);
  }
  vec3 V = normalize(cameraPosition - vPW);
  vec3 R = reflect(-V, N); R.y = abs(R.y) + 0.03; R = normalize(R);
  vec3 sky = ppSky(R, ppLite > 0.5 ? 0 : ${K.clouds ? 1 : 0});
  float fres = ${gf(K.refl)} * (0.3 + 0.7 * pow(1.0 - max(dot(N, V), 0.0), 3.0));
  vec3 wc = outgoingLight;
  // the ripples catch the light
  vec3 Ld = normalize(vec3(ppSun.x, 1.2, ppSun.z));
  wc *= 1.0 + (dot(N, Ld) / Ld.y - 1.0) * ${gf(K.lightK)} * pTop;
  // outdoors at night the water goes properly dark, so the moon and the lamps can shine on it
  wc *= 1.0 - 0.45 * ppNight * step(0.9, ppRefl);
#ifdef PPW_SEA
  #define PPW_DEEP
  float ds = (0.5 - vPL.z) * vPS.z;
  wc = mix(wc, wc * vec3(1.12, 1.22, 1.16) + vec3(0.02, 0.05, 0.04), smoothstep(5.0, 0.0, ds) * 0.7);
#endif
#ifdef PPW_POOL
  vec2 q = p * 1.3;
  q += vec2(sin(q.y * 1.3 + ppT * 0.8), sin(q.x * 1.1 - ppT * 0.7)) * 0.45;
  q += vec2(sin(q.y * 2.1 - ppT * 0.6), sin(q.x * 1.9 + ppT * 0.5)) * 0.25;
  float cs = pow(max(0.0, 1.0 - abs(sin(q.x * 2.2))), 8.0) + pow(max(0.0, 1.0 - abs(sin(q.y * 2.2))), 8.0);
  wc += wc * cs * 0.45 * pTop;
#endif
  wc = mix(wc, sky, clamp(fres * ppRefl, 0.0, 1.0) * pTop);
  // the sun (or the moon) glinting, and little sparkles
  float g1 = pow(max(dot(R, ppSun), 0.0), 300.0) * (1.0 - ppNight) * smoothstep(-0.05, 0.1, ppSun.y) + pow(max(dot(R, ppMoon), 0.0), 900.0) * ppNight * 0.2;
  g1 *= step(0.82, ppn(p * 9.0 + vec2(ppT * 1.7, ppT * 1.1)));
  wc += vec3(1.0, 0.93, 0.8) * g1 * 2.2 * ppClear * ppRefl * pTop;
  float sk = step(0.93, ppn(p * 7.0 + vec2(ppT * 1.3, -ppT * 0.9))) * step(0.6, ppn(p * 1.1 - ppT * 0.15 + fl));
  wc += vec3(1.0, 0.95, 0.85) * sk * ${gf(K.spark)} * (0.5 * (1.0 - ppNight) + 0.06) * ppClear * ppRefl * pTop;
#ifdef PPW_FLOW
  vec2 F = ppFlow / max(length(ppFlow), 0.001);
  float along = dot(p, F), across = dot(p, vec2(-F.y, F.x));
  float streak = smoothstep(0.66, 0.9, ppn(vec2(across * 3.0, along * 0.5 - ppT * length(ppFlow) * 0.9)));
  float dark = smoothstep(0.55, 0.8, ppn(vec2(across * 1.2 + 3.0, along * 0.35 - ppT * length(ppFlow) * 0.5)));
  wc *= 1.0 - dark * 0.12 * pTop;
  wc += vec3(0.9, 0.97, 1.0) * streak * 0.32 * pTop * (1.0 - ppNight * 0.6);
#endif
#ifdef PPW_OCEAN
  #define PPW_DEEP
#endif
#ifdef PPW_SEA
  float wv = sin(ds * 3.2 - ppT * 1.6 + a * 2.5);
  float foam = smoothstep(1.4, 0.0, ds) * (0.55 + 0.45 * wv) + smoothstep(0.3, 0.0, ds) * 0.7;
  foam += (1.0 - smoothstep(0.0, 0.1, abs(ds - (1.8 + sin(ppT * 0.5) * 0.6)))) * 0.55 * smoothstep(0.4, 0.6, b);
  foam *= smoothstep(0.3, 0.6, ppn(p * 2.2 + vec2(ppT * 0.25, 0.0)) + 0.25);
  wc = mix(wc, vec3(0.95, 0.98, 1.0) * mix(1.0, 0.35, ppNight), clamp(foam, 0.0, 1.0) * pTop);
#endif
#ifdef PPW_DEEP
  // far out, the sea melts into the sky
  float far = smoothstep(32.0, 95.0, length(vPW.xz - cameraPosition.xz));
  wc = mix(wc, ppSky(normalize(vec3(-V.x, 0.03, -V.z)), 0), far * 0.85);
#endif
  outgoingLight = wc;
}`;
  function waterize(m, kind = 'still', flow) {
    if (!NEWLOOK || !m || m.userData.water) return m;
    const K = WATER_KIND[kind] || WATER_KIND.still;
    m.userData.water = kind;
    const flowU = { value: new THREE.Vector2(...(flow || [0, 0])) };
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, SKY, { ppFlow: flowU });
      sh.vertexShader = 'varying vec3 vPW; varying vec3 vPL; varying vec3 vPN; varying vec3 vPS;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
  vec4 pwW = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    pwW = instanceMatrix * pwW;
  #endif
  pwW = modelMatrix * pwW;
  vPW = pwW.xyz; vPL = position; vPN = normal;
  vPS = vec3(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz), length(modelMatrix[2].xyz));`);
      sh.fragmentShader = `#define PPW_${kind.toUpperCase()}\nvarying vec3 vPW; varying vec3 vPL; varying vec3 vPN; varying vec3 vPS;\nuniform vec2 ppFlow;\n` + SKY_GLSL
        + sh.fragmentShader.replace('#include <opaque_fragment>', WATER_FRAG(K) + '\n\t#include <opaque_fragment>');
    };
    m.customProgramCacheKey = () => 'ppwater-' + kind;
    m.needsUpdate = true;
    return m;
  }
  waterize(M.water, 'still');
  waterize(M.sea, 'sea');
  const isVox = (m) => !!(m && m.userData && m.userData.vox);
  // the block style: undersides darker, the lower part of every side a little darker, so things sit on the ground
  function voxelize(m) {
    if (!NEWLOOK || !m || m.userData.vox) return m;
    m.userData.vox = true;
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = 'varying float vVox;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvVox = normal.y < -0.5 ? 0.66 : (normal.y > 0.5 ? 1.0 : (position.y < 0.0 ? 0.78 : 1.0));');
      sh.fragmentShader = 'varying float vVox;\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n\tdiffuseColor.rgb *= vVox;');
    };
    m.customProgramCacheKey = () => 'ppvox';
    return m;
  }
  const vlam = () => voxelize(new THREE.MeshLambertMaterial({ color: '#ffffff' }));
  // ...and every block a shade lighter or darker than its neighbour (decided once, so nothing flickers when it moves)
  const JIT = 0.1;
  const hash3 = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 74.7 + z * 311.7) * 43758.5453; return s - Math.floor(s); };
  const jitK = (h) => 1 + (h - 0.5) * JIT;
  const jitMats = new Map();
  function jitterMat(m, h) {
    const b = Math.round((h - 0.5) * 6);
    const key = m.uuid + '|' + b;
    let v = jitMats.get(key);
    if (!v) {
      v = m.clone();
      v.userData = {};
      v.color.multiplyScalar(1 + b * 0.017);
      voxelize(v);
      plainMats.add(v);
      jitMats.set(key, v);
    }
    return v;
  }
  const jitPos = new V3();
  function styleBlocks(root, seed) {
    if (!NEWLOOK) return;
    root.updateMatrixWorld(true);
    let n = 0;
    root.traverse((o) => {
      if (!o.isMesh || o.isInstancedMesh || !plainMats.has(o.material) || o.material.userData.vox) return;
      let h;
      if (seed != null) h = hash3(seed, n++, 7.3);
      else { o.getWorldPosition(jitPos); h = hash3(jitPos.x, jitPos.y, jitPos.z); }
      o.material = jitterMat(o.material, h);
    });
  }
  // the dirt patches on a dog take the color of their main kind of dirt
  const dirtMats = new Map();
  function dirtMaterial(kind) {
    if (kind === 'mud') return M.mud;
    if (kind === 'grass') return M.grass;
    if (!dirtMats.has(kind)) dirtMats.set(kind, new THREE.MeshLambertMaterial({ color: (D.DIRT[kind] || D.DIRT.mud).color }));
    return dirtMats.get(kind);
  }

  // ===================================================================
  // Furniture (each fits one 1x1 tile, front faces +z)
  // ===================================================================
  // your own designs from the workshop (set by the game from your save)
  let CUSTOM = {};
  function setCustom(c) { CUSTOM = c || {}; }
  const BUILDERS = {
    bed(g) {
      box(g, 0.86, 0.1, 0.86, '#7b5ea7', 0, 0.05, 0);
      box(g, 0.64, 0.07, 0.62, '#d7c6ee', 0, 0.12, 0.05);
      box(g, 0.86, 0.26, 0.14, '#6a4f94', 0, 0.18, -0.36);
      box(g, 0.13, 0.2, 0.72, '#6a4f94', -0.365, 0.15, 0.07);
      box(g, 0.13, 0.2, 0.72, '#6a4f94', 0.365, 0.15, 0.07);
    },
    bowl(g) {
      box(g, 0.42, 0.12, 0.42, '#d64545', 0, 0.06, 0);
      box(g, 0.3, 0.02, 0.3, '#7d2323', 0, 0.115, 0);
      const c = pivot(g);
      box(c, 0.3, 0.05, 0.3, '#b0703a', 0, 0.13, 0);
      box(c, 0.08, 0.05, 0.08, '#8f5428', 0.06, 0.165, -0.05);
      box(c, 0.07, 0.05, 0.07, '#c98a4e', -0.07, 0.165, 0.06);
      g.userData.content = c;
    },
    water(g) {
      box(g, 0.42, 0.12, 0.42, '#3d7fd6', 0, 0.06, 0);
      box(g, 0.3, 0.02, 0.3, '#1f4f8f', 0, 0.115, 0);
      box(g, 0.08, 0.06, 0.02, '#ffffff', 0, 0.06, 0.215);
      const c = pivot(g);
      box(c, 0.3, 0.03, 0.3, M.water, 0, 0.125, 0);
      g.userData.content = c;
    },
    cushion(g) {
      box(g, 0.82, 0.12, 0.82, '#e98aa8', 0, 0.06, 0);
      box(g, 0.62, 0.05, 0.62, '#f6b9cc', 0, 0.135, 0);
      for (const [x, z] of [[-0.36, -0.36], [0.36, -0.36], [-0.36, 0.36], [0.36, 0.36]]) box(g, 0.12, 0.08, 0.12, '#d46f90', x, 0.12, z);
    },
    kennel(g) {
      const wall = '#d9a066', roof = '#c0392b';
      box(g, 0.92, 0.06, 0.92, '#8a6440', 0, 0.03, 0);
      box(g, 0.8, 0.6, 0.08, wall, 0, 0.36, -0.36);
      box(g, 0.08, 0.6, 0.72, wall, -0.36, 0.36, 0);
      box(g, 0.08, 0.6, 0.72, wall, 0.36, 0.36, 0);
      box(g, 0.22, 0.6, 0.08, wall, -0.29, 0.36, 0.36);
      box(g, 0.22, 0.6, 0.08, wall, 0.29, 0.36, 0.36);
      box(g, 0.36, 0.16, 0.08, wall, 0, 0.58, 0.36);
      box(g, 0.64, 0.5, 0.02, '#3b2a1e', 0, 0.31, 0.3);
      box(g, 0.98, 0.1, 0.98, roof, 0, 0.71, 0);
      box(g, 0.74, 0.1, 0.98, roof, 0, 0.81, 0);
      box(g, 0.5, 0.1, 0.98, '#a93226', 0, 0.91, 0);
      box(g, 0.26, 0.1, 0.98, roof, 0, 1.01, 0);
      box(g, 0.28, 0.08, 0.02, '#f4efe6', 0, 0.58, 0.405);
    },
    toybox(g) {
      box(g, 0.76, 0.42, 0.52, '#e8b84a', 0, 0.21, 0);
      box(g, 0.78, 0.08, 0.54, '#d0763c', 0, 0.3, 0);
      box(g, 0.18, 0.18, 0.18, '#d64545', -0.17, 0.5, 0);
      box(g, 0.3, 0.07, 0.08, '#f5f0e6', 0.13, 0.46, 0.05);
      box(g, 0.08, 0.12, 0.13, '#f5f0e6', -0.02, 0.46, 0.05);
      box(g, 0.08, 0.12, 0.13, '#f5f0e6', 0.28, 0.46, 0.05);
    },
    hurdle(g) {
      for (const x of [-0.4, 0.4]) {
        box(g, 0.08, 0.62, 0.08, '#f4efe6', x, 0.31, 0);
        box(g, 0.1, 0.04, 0.42, '#3d3a40', x, 0.02, 0);
      }
      for (let k = 0; k < 4; k++) {
        box(g, 0.18, 0.06, 0.06, k % 2 ? '#f4efe6' : '#e2453c', -0.27 + k * 0.18, 0.42, 0);
        box(g, 0.18, 0.05, 0.05, k % 2 ? '#e2453c' : '#f4efe6', -0.27 + k * 0.18, 0.2, 0);
      }
    },
    sofa(g) {
      box(g, 0.94, 0.3, 0.62, '#4f8a8b', 0, 0.2, 0.04);
      box(g, 0.72, 0.08, 0.5, '#6aa6a7', 0, 0.39, 0.08);
      box(g, 0.94, 0.44, 0.16, '#3f7273', 0, 0.53, -0.3);
      box(g, 0.12, 0.24, 0.62, '#3f7273', -0.41, 0.46, 0.04);
      box(g, 0.12, 0.24, 0.62, '#3f7273', 0.41, 0.46, 0.04);
      box(g, 0.22, 0.2, 0.08, '#f2c14e', -0.25, 0.54, -0.18);
    },
    armchair(g) {
      box(g, 0.74, 0.28, 0.66, '#c96f53', 0, 0.2, 0.02);
      box(g, 0.5, 0.08, 0.5, '#e08b6f', 0, 0.38, 0.07);
      box(g, 0.74, 0.5, 0.16, '#a8573f', 0, 0.55, -0.3);
      box(g, 0.12, 0.24, 0.62, '#a8573f', -0.31, 0.46, 0.02);
      box(g, 0.12, 0.24, 0.62, '#a8573f', 0.31, 0.46, 0.02);
      for (const [x, z] of [[-0.3, -0.25], [0.3, -0.25], [-0.3, 0.3], [0.3, 0.3]]) box(g, 0.07, 0.06, 0.07, '#5a3620', x, 0.03, z);
    },
    beanbag(g) {
      box(g, 0.8, 0.24, 0.8, '#f2a541', 0, 0.12, 0);
      box(g, 0.66, 0.16, 0.66, '#f4b55f', 0, 0.3, 0.04);
      box(g, 0.64, 0.34, 0.22, '#e8952b', 0, 0.4, -0.28);
      box(g, 0.4, 0.08, 0.4, '#f6c27a', 0, 0.41, 0.08);
    },
    tv(g) {
      box(g, 0.92, 0.36, 0.42, '#6d4c33', 0, 0.18, -0.2);
      box(g, 0.4, 0.26, 0.02, '#5a3d28', -0.21, 0.18, 0.015);
      box(g, 0.4, 0.26, 0.02, '#5a3d28', 0.21, 0.18, 0.015);
      box(g, 0.12, 0.06, 0.1, '#333333', 0, 0.39, -0.25);
      box(g, 0.84, 0.5, 0.06, '#26242b', 0, 0.67, -0.27);
      const scr = new THREE.MeshLambertMaterial({ color: '#1b1b22', emissive: '#000000', emissiveIntensity: 0 });
      box(g, 0.76, 0.42, 0.02, scr, 0, 0.67, -0.235);
      box(g, 0.12, 0.1, 0.1, '#f2c14e', 0.36, 0.41, -0.1);
      const cols = ['#8fc4ff', '#ffd27a', '#a7f3c0', '#f6a5c0', '#ffffff'];
      g.userData.anim = (t) => {
        if (g.userData.on) {
          if (Math.random() < 0.15) { scr.color.set(cols[Math.floor(Math.random() * cols.length)]); scr.emissive.copy(scr.color); }
          scr.emissiveIntensity = 0.55 + Math.sin(t * 40) * 0.12 + Math.random() * 0.15;
        } else { scr.color.set('#1b1b22'); scr.emissiveIntensity = 0; }
      };
    },
    bathtub(g) {
      box(g, 0.94, 0.12, 0.7, '#e9eff3', 0, 0.12, 0);
      box(g, 0.94, 0.4, 0.08, '#ffffff', 0, 0.36, -0.31);
      box(g, 0.94, 0.4, 0.08, '#ffffff', 0, 0.36, 0.31);
      box(g, 0.08, 0.4, 0.62, '#ffffff', -0.43, 0.36, 0);
      box(g, 0.08, 0.4, 0.62, '#ffffff', 0.43, 0.36, 0);
      box(g, 0.78, 0.04, 0.54, M.water, 0, 0.42, 0);
      for (const [x, z] of [[-0.38, -0.27], [0.38, -0.27], [-0.38, 0.27], [0.38, 0.27]]) box(g, 0.08, 0.08, 0.08, '#c9a227', x, 0.04, z);
      box(g, 0.05, 0.3, 0.05, '#b8c2c9', -0.4, 0.66, -0.3);
      box(g, 0.05, 0.05, 0.16, '#b8c2c9', -0.4, 0.8, -0.24);
      for (const [x, z, s] of [[0.2, 0.05, 0.1], [0.28, -0.1, 0.08], [0.1, -0.12, 0.07]]) box(g, s, s, s, '#ffffff', x, 0.47, z);
      box(g, 0.1, 0.1, 0.08, '#ffd93b', -0.15, 0.48, 0.1);
    },
    giftbox(g) {
      box(g, 0.56, 0.42, 0.56, '#e2453c', 0, 0.21, 0);
      box(g, 0.6, 0.08, 0.6, '#c0392b', 0, 0.44, 0);
      box(g, 0.1, 0.43, 0.58, '#ffd54f', 0, 0.215, 0);
      box(g, 0.58, 0.43, 0.1, '#ffd54f', 0, 0.215, 0);
      box(g, 0.12, 0.1, 0.62, '#ffd54f', 0, 0.48, 0);
      box(g, 0.16, 0.12, 0.08, '#ffca28', -0.09, 0.56, 0);
      box(g, 0.16, 0.12, 0.08, '#ffca28', 0.09, 0.56, 0);
      const spark = emojiSprite('✨', 0.4);
      spark.position.y = 0.95;
      spark.visible = false;
      g.add(spark);
      g.userData.anim = (t) => { spark.visible = !!g.userData.filled; spark.position.y = 0.95 + Math.sin(t * 3) * 0.06; };
    },
    flowerbed(g) {
      box(g, 0.92, 0.18, 0.92, '#8a5f3c', 0, 0.09, 0);
      box(g, 0.82, 0.04, 0.82, '#5b3b25', 0, 0.19, 0);
      const cols = ['#f06292', '#ffd54f', '#ba68c8', '#ff8a65', '#ffffff', '#64b5f6'];
      const r = mulberry32(5);
      for (let k = 0; k < 9; k++) {
        const x = -0.28 + (k % 3) * 0.28, z = -0.28 + Math.floor(k / 3) * 0.28;
        box(g, 0.04, 0.2, 0.04, '#4caf50', x, 0.3, z);
        box(g, 0.12, 0.08, 0.12, cols[Math.floor(r() * cols.length)], x, 0.43, z);
      }
    },
    hedge(g) {
      box(g, 0.96, 0.62, 0.62, '#4f8a3f', 0, 0.31, 0);
      box(g, 0.86, 0.14, 0.52, '#5fa04d', 0, 0.68, 0);
      box(g, 0.1, 0.1, 0.1, '#e94f6a', 0.25, 0.5, 0.31);
    },
    birdbath(g) {
      box(g, 0.3, 0.08, 0.3, '#a7a39c', 0, 0.04, 0);
      box(g, 0.14, 0.5, 0.14, '#b4b0a8', 0, 0.33, 0);
      box(g, 0.56, 0.08, 0.56, '#a7a39c', 0, 0.62, 0);
      box(g, 0.44, 0.03, 0.44, M.water, 0, 0.67, 0);
      const bird = pivot(g, 0.16, 0.72, 0.1);
      box(bird, 0.1, 0.08, 0.14, '#64b5f6');
      box(bird, 0.07, 0.07, 0.07, '#64b5f6', 0, 0.06, 0.06);
      box(bird, 0.03, 0.02, 0.04, '#ffb020', 0, 0.06, 0.11);
      g.userData.anim = (t) => { bird.position.y = 0.72 + Math.abs(Math.sin(t * 2.2)) * 0.03; bird.rotation.y = Math.sin(t * 0.7) * 1.2; };
    },
    gardentree(g) {
      box(g, 0.24, 1.0, 0.24, '#7a5232', 0, 0.5, 0);
      box(g, 0.96, 0.7, 0.96, '#4caf50', 0, 1.25, 0);
      box(g, 0.7, 0.4, 0.7, '#66bb6a', 0, 1.75, 0);
      for (const [x, y, z] of [[0.3, 1.1, 0.49], [-0.25, 1.35, 0.49], [0.49, 1.3, -0.1], [-0.49, 1.15, 0.2]]) box(g, 0.1, 0.1, 0.06, '#e53935', x, y, z);
    },
    gardenpond(g) {
      box(g, 0.96, 0.1, 0.96, '#9a968e', 0, 0.05, 0);
      box(g, 0.8, 0.06, 0.8, M.water, 0, 0.09, 0);
      box(g, 0.2, 0.04, 0.2, '#7fbf5a', -0.18, 0.13, 0.15);
      box(g, 0.08, 0.06, 0.08, '#f48fb1', -0.18, 0.17, 0.15);
      const fish = pivot(g, 0, 0.1, 0);
      box(fish, 0.1, 0.03, 0.05, '#ff8c42', 0.2, 0, 0);
      g.userData.anim = (t) => { fish.rotation.y = t * 0.8; };
    },
    digpit(g) {
      box(g, 0.98, 0.06, 0.98, '#c9a66b', 0, 0.03, 0);
      box(g, 0.8, 0.07, 0.8, '#e8d29a', 0, 0.035, 0);
      for (const [x, z] of [[-0.45, 0], [0.45, 0]]) box(g, 0.08, 0.12, 0.98, '#a0703f', x, 0.06, z);
      for (const [x, z] of [[0, -0.45], [0, 0.45]]) box(g, 0.98, 0.12, 0.08, '#a0703f', x, 0.06, z);
      box(g, 0.14, 0.1, 0.1, '#e53935', 0.2, 0.1, 0.15);
      box(g, 0.05, 0.16, 0.05, '#3d7fd6', 0.2, 0.2, 0.15);
    },
    jukebox(g) {
      box(g, 0.74, 1.0, 0.5, '#7b3f1d', 0, 0.5, -0.2);
      box(g, 0.74, 0.3, 0.5, '#9a5228', 0, 1.15, -0.2);
      box(g, 0.6, 0.26, 0.02, '#ffcf6b', 0, 1.15, 0.055);
      box(g, 0.56, 0.42, 0.02, '#2b2730', 0, 0.62, 0.055);
      const lights = new THREE.MeshLambertMaterial({ color: '#ff7ab6', emissive: '#ff3d8b', emissiveIntensity: 0.3 });
      box(g, 0.06, 0.9, 0.06, lights, -0.34, 0.6, 0.06);
      box(g, 0.06, 0.9, 0.06, lights, 0.34, 0.6, 0.06);
      for (let k = 0; k < 4; k++) box(g, 0.1, 0.04, 0.02, '#c9a227', -0.18 + k * 0.12, 0.35, 0.06);
      g.userData.anim = (t) => { lights.emissiveIntensity = g.userData.on ? 0.6 + Math.sin(t * 8) * 0.35 : 0.15; lights.emissive.setHSL((t * 0.2) % 1, 0.8, 0.55); };
    },
    autofeeder(g) {
      box(g, 0.5, 0.12, 0.42, '#9aa5ad', 0, 0.06, 0.08);
      box(g, 0.3, 0.02, 0.26, '#5d646d', 0, 0.125, 0.1);
      box(g, 0.34, 0.5, 0.26, '#e9eff3', 0, 0.37, -0.18);
      box(g, 0.24, 0.3, 0.02, M.glass, 0, 0.42, -0.045);
      box(g, 0.08, 0.06, 0.02, '#4caf50', 0.1, 0.18, -0.045);
      box(g, 0.3, 0.06, 0.24, '#5d646d', 0, 0.65, -0.18);
      const c = pivot(g);
      box(c, 0.28, 0.04, 0.24, '#b0703a', 0, 0.14, 0.1);
      g.userData.content = c;
    },
    fountain(g) {
      box(g, 0.56, 0.14, 0.56, '#3d7fd6', 0, 0.07, 0);
      box(g, 0.12, 0.34, 0.12, '#e9eff3', 0, 0.3, 0);
      box(g, 0.24, 0.06, 0.24, '#3d7fd6', 0, 0.48, 0);
      const c = pivot(g);
      box(c, 0.44, 0.03, 0.44, M.water, 0, 0.14, 0);
      box(c, 0.04, 0.12, 0.04, M.water, 0, 0.56, 0);
      g.userData.content = c;
    },
    heatedbed(g) {
      box(g, 0.88, 0.12, 0.88, '#c0392b', 0, 0.06, 0);
      box(g, 0.66, 0.08, 0.64, '#ffcc80', 0, 0.14, 0.05);
      box(g, 0.88, 0.3, 0.14, '#a93226', 0, 0.2, -0.37);
      box(g, 0.13, 0.22, 0.72, '#a93226', -0.375, 0.16, 0.07);
      box(g, 0.13, 0.22, 0.72, '#a93226', 0.375, 0.16, 0.07);
      box(g, 0.1, 0.06, 0.03, M.fire2, 0.3, 0.2, -0.29);
    },
    rainbowrug(g) {
      const cols = ['#e53935', '#fb8c00', '#fdd835', '#43a047', '#1e88e5', '#8e24aa'];
      cols.forEach((c, k) => box(g, 0.98 - k * 0.14, 0.02 + k * 0.008, 0.98 - k * 0.14, c, 0, (0.02 + k * 0.008) / 2, 0));
    },
    crystallamp(g) {
      const cr = new THREE.MeshLambertMaterial({ color: '#c6b4ff', emissive: '#8a5cf6', emissiveIntensity: 0.7 });
      box(g, 0.34, 0.08, 0.34, '#6a5d7b', 0, 0.04, 0);
      box(g, 0.2, 0.5, 0.2, cr, 0, 0.33, 0);
      box(g, 0.12, 0.3, 0.12, cr, 0.14, 0.24, 0.06);
      box(g, 0.1, 0.24, 0.1, cr, -0.13, 0.2, -0.05);
      box(g, 0.1, 0.16, 0.1, cr, 0, 0.64, 0);
      g.userData.anim = (t) => { cr.emissiveIntensity = 0.6 + Math.sin(t * 1.5) * 0.2; };
    },
    goldstatue(g) {
      box(g, 0.5, 0.24, 0.5, '#8c877f', 0, 0.12, 0);
      const d = pivot(g, 0, 0.24, 0);
      box(d, 0.22, 0.2, 0.36, M.gold, 0, 0.22, 0);
      box(d, 0.2, 0.2, 0.2, M.gold, 0, 0.4, 0.16);
      box(d, 0.1, 0.07, 0.1, M.gold, 0, 0.36, 0.3);
      for (const [x, z] of [[-0.07, 0.12], [0.07, 0.12], [-0.07, -0.12], [0.07, -0.12]]) box(d, 0.06, 0.14, 0.06, M.gold, x, 0.07, z);
      box(d, 0.05, 0.05, 0.16, M.gold, 0, 0.3, -0.22);
      box(d, 0.05, 0.12, 0.08, M.gold, -0.1, 0.46, 0.14);
      box(d, 0.05, 0.12, 0.08, M.gold, 0.1, 0.46, 0.14);
    },
    cloudbed(g) {
      for (const [x, y, z, s] of [[0, 0.12, 0, 0.8], [-0.25, 0.2, -0.25, 0.4], [0.25, 0.22, -0.22, 0.42], [-0.28, 0.18, 0.25, 0.36], [0.28, 0.16, 0.26, 0.34]]) box(g, s, 0.2, s, '#f5f7ff', x, y, z);
      box(g, 0.56, 0.06, 0.56, '#e3e8ff', 0, 0.23, 0.02);
    },
    shelf(g) {
      const wood = '#7a5232';
      box(g, 0.06, 1.6, 0.36, wood, -0.43, 0.8, -0.27);
      box(g, 0.06, 1.6, 0.36, wood, 0.43, 0.8, -0.27);
      box(g, 0.92, 0.06, 0.36, wood, 0, 1.57, -0.27);
      box(g, 0.92, 0.06, 0.36, wood, 0, 0.03, -0.27);
      box(g, 0.8, 0.05, 0.34, wood, 0, 0.55, -0.27);
      box(g, 0.8, 0.05, 0.34, wood, 0, 1.06, -0.27);
      box(g, 0.8, 1.56, 0.03, '#5e3e25', 0, 0.8, -0.43);
      const r = mulberry32(7);
      const cols = ['#e57373', '#64b5f6', '#81c784', '#ffd54f', '#ba68c8', '#4db6ac', '#ff8a65'];
      for (const base of [0.06, 0.575, 1.085]) {
        let x = -0.38;
        while (x < 0.33) {
          const w = 0.07 + r() * 0.05, h = 0.28 + r() * 0.14;
          if (x + w > 0.39) break;
          box(g, w, h, 0.24, cols[Math.floor(r() * cols.length)], x + w / 2, base + h / 2, -0.28);
          x += w + 0.01;
        }
      }
    },
    lamp(g) {
      box(g, 0.32, 0.06, 0.32, '#3d3a40', 0, 0.03, 0);
      box(g, 0.06, 1.1, 0.06, '#3d3a40', 0, 0.6, 0);
      const shade = M.lamp.clone();
      box(g, 0.42, 0.3, 0.42, shade, 0, 1.25, 0);
      g.userData.anim = () => { shade.emissiveIntensity = g.userData.on === false ? 0 : M.lamp.emissiveIntensity; };
    },
    candles(g) {
      box(g, 0.5, 0.05, 0.36, '#8d6e63', 0, 0.025, 0);
      const flames = [];
      for (const [x, z, h] of [[-0.14, 0.04, 0.22], [0.02, -0.06, 0.32], [0.15, 0.06, 0.16]]) {
        box(g, 0.08, h, 0.08, '#fff3e0', x, 0.05 + h / 2, z);
        flames.push(box(g, 0.04, 0.07, 0.04, M.fire2, x, 0.09 + h, z));
      }
      g.userData.anim = (t) => flames.forEach((f, k) => { f.scale.y = 0.8 + Math.sin(t * 9 + k * 2) * 0.25; });
    },
    lantern(g) {
      const glass = new THREE.MeshLambertMaterial({ color: '#ffe9b0', emissive: '#ffb84d', emissiveIntensity: 0.8 });
      box(g, 0.34, 0.05, 0.34, '#3e3a36', 0, 0.025, 0);
      box(g, 0.26, 0.34, 0.26, glass, 0, 0.23, 0);
      for (const [x, z] of [[-0.13, -0.13], [0.13, -0.13], [-0.13, 0.13], [0.13, 0.13]]) box(g, 0.04, 0.36, 0.04, '#3e3a36', x, 0.23, z);
      box(g, 0.34, 0.06, 0.34, '#3e3a36', 0, 0.43, 0);
      box(g, 0.12, 0.08, 0.12, '#3e3a36', 0, 0.5, 0);
      box(g, 0.04, 0.1, 0.04, '#3e3a36', 0, 0.59, 0);
      g.userData.anim = (t) => { glass.emissiveIntensity = 0.7 + Math.sin(t * 7) * 0.08 + Math.sin(t * 13) * 0.05; };
    },
    fairylights(g) {
      for (const x of [-0.42, 0.42]) box(g, 0.06, 1.1, 0.06, '#6d4c41', x, 0.55, -0.3);
      for (const x of [-0.42, 0.42]) box(g, 0.18, 0.05, 0.18, '#5d4037', x, 0.025, -0.3);
      const bulbs = [], cols = ['#ff6f91', '#ffd54f', '#7fd3ff', '#a7e3a1', '#c9a6ff'];
      for (let k = 0; k <= 8; k++) {
        const u = k / 8, x = -0.42 + u * 0.84, y = 1.06 - Math.sin(u * Math.PI) * 0.22;
        if (k < 8) box(g, 0.105, 0.012, 0.012, '#4e342e', x + 0.0525, y - 0.012, -0.3);
        const m = new THREE.MeshBasicMaterial({ color: cols[k % cols.length] });
        bulbs.push(box(g, 0.06, 0.07, 0.06, m, x, y - 0.06, -0.3));
      }
      g.userData.anim = (t) => bulbs.forEach((b, k) => { b.visible = g.userData.dark === false || Math.sin(t * 2 + k * 1.7) > -0.75; });
    },
    gardenlamp(g) {
      const glass = new THREE.MeshLambertMaterial({ color: '#fff4cf', emissive: '#ffd27a', emissiveIntensity: 0.8 });
      box(g, 0.2, 0.08, 0.2, '#37474f', 0, 0.04, 0);
      box(g, 0.07, 0.7, 0.07, '#37474f', 0, 0.42, 0);
      box(g, 0.22, 0.2, 0.22, glass, 0, 0.88, 0);
      box(g, 0.28, 0.05, 0.28, '#37474f', 0, 1.0, 0);
      box(g, 0.28, 0.04, 0.28, '#37474f', 0, 0.77, 0);
    },
    rug(g) {
      box(g, 0.98, 0.03, 0.98, '#b84a5a', 0, 0.015, 0);
      box(g, 0.74, 0.04, 0.74, '#f0c27b', 0, 0.02, 0);
      box(g, 0.42, 0.05, 0.42, '#b84a5a', 0, 0.025, 0);
    },
    fireplace(g) {
      const stone = '#a29d96';
      box(g, 0.96, 0.86, 0.36, stone, 0, 0.43, -0.3);
      box(g, 0.52, 0.42, 0.06, '#2b2220', 0, 0.27, -0.1);
      box(g, 1.02, 0.08, 0.46, '#7a5232', 0, 0.9, -0.26);
      box(g, 0.56, 0.6, 0.3, stone, 0, 1.24, -0.33);
      box(g, 0.98, 0.06, 0.24, '#8c877f', 0, 0.03, 0.0);
      const fire = pivot(g, 0, 0, -0.04);
      box(fire, 0.36, 0.06, 0.08, '#5a3a22', 0, 0.09, 0);
      box(fire, 0.16, 0.18, 0.05, M.fire, -0.07, 0.2, 0.01);
      box(fire, 0.14, 0.26, 0.05, M.fire, 0.07, 0.24, 0);
      box(fire, 0.08, 0.12, 0.05, M.fire2, 0, 0.18, 0.03);
      g.userData.anim = (t) => {
        fire.visible = g.userData.on !== false;
        fire.scale.y = 1 + Math.sin(t * 11) * 0.08 + Math.sin(t * 17) * 0.05;
      };
    },
    piano(g) {
      const wood = '#2b2730';
      box(g, 0.96, 0.92, 0.36, wood, 0, 0.46, -0.3);
      box(g, 0.96, 0.06, 0.26, wood, 0, 0.62, -0.02);
      box(g, 0.88, 0.04, 0.16, '#f5f5f5', 0, 0.66, 0.0);
      for (const x of [-0.33, -0.21, -0.03, 0.09, 0.21, 0.37]) box(g, 0.05, 0.03, 0.09, '#111111', x, 0.69, -0.03);
      box(g, 0.07, 0.6, 0.07, wood, -0.42, 0.3, 0.06);
      box(g, 0.07, 0.6, 0.07, wood, 0.42, 0.3, 0.06);
      box(g, 0.3, 0.22, 0.02, '#f7f1e3', 0, 0.82, -0.11);
      box(g, 0.08, 0.1, 0.08, '#ffd54f', 0.36, 0.97, -0.3);
    },
    table(g) {
      box(g, 0.88, 0.08, 0.88, '#a67c52', 0, 0.62, 0);
      for (const [x, z] of [[-0.36, -0.36], [0.36, -0.36], [-0.36, 0.36], [0.36, 0.36]]) box(g, 0.08, 0.58, 0.08, '#8a6440', x, 0.29, z);
      box(g, 0.12, 0.2, 0.12, '#5c8fd6', 0.15, 0.76, -0.1);
      box(g, 0.12, 0.1, 0.12, '#f06292', 0.15, 0.91, -0.1);
      box(g, 0.22, 0.05, 0.16, '#e57373', -0.18, 0.685, 0.12);
    },
    chair(g) {
      const w = '#b98a5a', leg = '#9a6f45';
      box(g, 0.5, 0.06, 0.5, w, 0, 0.42, 0.04);
      for (const [x, z] of [[-0.2, -0.17], [0.2, -0.17], [-0.2, 0.25], [0.2, 0.25]]) box(g, 0.06, 0.42, 0.06, leg, x, 0.21, z);
      box(g, 0.06, 0.48, 0.06, leg, -0.2, 0.69, -0.18);
      box(g, 0.06, 0.48, 0.06, leg, 0.2, 0.69, -0.18);
      box(g, 0.46, 0.2, 0.05, w, 0, 0.82, -0.18);
      box(g, 0.4, 0.05, 0.4, '#e57373', 0, 0.47, 0.05);
    },
    fridge(g) {
      box(g, 0.72, 1.56, 0.62, '#e9eff3', 0, 0.78, -0.16);
      box(g, 0.73, 0.02, 0.02, '#b8c2c9', 0, 1.06, 0.155);
      box(g, 0.04, 0.3, 0.04, '#9aa5ad', 0.28, 1.28, 0.17);
      box(g, 0.04, 0.4, 0.04, '#9aa5ad', 0.28, 0.7, 0.17);
      box(g, 0.08, 0.08, 0.02, '#e57373', -0.18, 1.3, 0.155);
      box(g, 0.08, 0.08, 0.02, '#64b5f6', -0.05, 1.22, 0.155);
      box(g, 0.14, 0.18, 0.02, '#fff8e1', -0.12, 0.8, 0.155);
    },
    stove(g) {
      box(g, 0.94, 0.82, 0.6, '#f2efe9', 0, 0.41, -0.18);
      box(g, 0.98, 0.06, 0.64, '#5a5560', 0, 0.85, -0.18);
      for (const [x, z] of [[-0.22, -0.32], [0.22, -0.32], [-0.22, -0.05], [0.22, -0.05]]) box(g, 0.2, 0.02, 0.2, '#222222', x, 0.89, z);
      box(g, 0.6, 0.42, 0.02, '#3d3a40', 0, 0.36, 0.125);
      box(g, 0.4, 0.18, 0.02, '#ffb06b', 0, 0.4, 0.135);
      box(g, 0.5, 0.04, 0.04, '#9aa5ad', 0, 0.62, 0.14);
      for (const x of [-0.3, -0.1, 0.1, 0.3]) box(g, 0.06, 0.06, 0.03, '#333333', x, 0.74, 0.13);
      box(g, 0.24, 0.16, 0.24, '#d64545', 0.22, 0.98, -0.05);
      box(g, 0.26, 0.03, 0.26, '#b83b3b', 0.22, 1.07, -0.05);
    },
    plant(g) {
      box(g, 0.36, 0.32, 0.36, '#c0693f', 0, 0.16, 0);
      box(g, 0.4, 0.06, 0.4, '#a6532f', 0, 0.33, 0);
      box(g, 0.3, 0.03, 0.3, '#5b3b25', 0, 0.36, 0);
      [[0, 0.6, 0, 0.3, 0.42, 0.3, '#4caf50'], [0.14, 0.76, 0.05, 0.22, 0.3, 0.22, '#66bb6a'],
       [-0.13, 0.8, -0.04, 0.2, 0.34, 0.2, '#43a047'], [0.02, 1.0, -0.02, 0.18, 0.22, 0.18, '#81c784'],
       [-0.05, 0.55, 0.15, 0.2, 0.2, 0.2, '#388e3c']]
        .forEach(([x, y, z, w, h, d, c]) => box(g, w, h, d, c, x, y, z));
    },
    cactus(g) {
      const c = '#5c9e4f';
      box(g, 0.32, 0.26, 0.32, '#d9825b', 0, 0.13, 0);
      box(g, 0.26, 0.03, 0.26, '#5b3b25', 0, 0.27, 0);
      box(g, 0.16, 0.62, 0.16, c, 0, 0.58, 0);
      box(g, 0.12, 0.1, 0.1, c, 0.13, 0.52, 0);
      box(g, 0.1, 0.22, 0.1, c, 0.2, 0.62, 0);
      box(g, 0.12, 0.1, 0.1, c, -0.13, 0.66, 0);
      box(g, 0.1, 0.18, 0.1, c, -0.2, 0.74, 0);
      box(g, 0.1, 0.06, 0.1, '#f06292', 0, 0.92, 0);
    },
    sunflower(g) {
      box(g, 0.34, 0.3, 0.34, '#5c8fd6', 0, 0.15, 0);
      box(g, 0.28, 0.03, 0.28, '#5b3b25', 0, 0.31, 0);
      box(g, 0.06, 0.8, 0.06, '#4caf50', 0, 0.72, 0);
      box(g, 0.2, 0.05, 0.1, '#66bb6a', 0.1, 0.6, 0);
      box(g, 0.2, 0.05, 0.1, '#66bb6a', -0.1, 0.8, 0);
      box(g, 0.42, 0.42, 0.06, '#ffcc33', 0, 1.18, 0.05);
      box(g, 0.2, 0.2, 0.08, '#6b4226', 0, 1.18, 0.07);
    },
    aquarium(g) {
      box(g, 0.92, 0.42, 0.5, '#4a3a2c', 0, 0.21, -0.2);
      box(g, 0.84, 0.05, 0.44, '#d9c38f', 0, 0.445, -0.2);
      box(g, 0.05, 0.24, 0.05, '#43a047', -0.28, 0.58, -0.28);
      box(g, 0.05, 0.16, 0.05, '#66bb6a', -0.22, 0.54, -0.3);
      box(g, 0.14, 0.1, 0.12, '#9e9e9e', 0.25, 0.52, -0.3);
      const fish = [['#ff8c42', 0.66, -0.15], ['#ffd54f', 0.76, -0.25], ['#64b5f6', 0.58, -0.1]].map(([c, y, z]) => {
        const f = pivot(g, 0, y, z);
        box(f, 0.11, 0.07, 0.04, c, 0, 0, 0);
        box(f, 0.04, 0.06, 0.03, c, -0.07, 0, 0);
        return f;
      });
      box(g, 0.9, 0.5, 0.48, M.glass, 0, 0.67, -0.2);
      box(g, 0.94, 0.04, 0.5, '#333333', 0, 0.94, -0.2);
      g.userData.anim = (t) => fish.forEach((f, k) => {
        const p = t * (0.5 + k * 0.17) + k * 2;
        f.position.x = Math.sin(p) * 0.3;
        f.rotation.y = Math.cos(p) > 0 ? 0 : Math.PI;
      });
    },
    clock(g) {
      const w = '#6b4226';
      box(g, 0.5, 0.26, 0.36, w, 0, 0.13, -0.28);
      box(g, 0.4, 1.0, 0.3, w, 0, 0.76, -0.28);
      box(g, 0.52, 0.46, 0.38, w, 0, 1.49, -0.28);
      box(g, 0.56, 0.08, 0.4, '#5a3620', 0, 1.75, -0.28);
      box(g, 0.34, 0.34, 0.02, '#f7f1e3', 0, 1.49, -0.08);
      box(g, 0.03, 0.13, 0.01, '#222222', 0, 1.53, -0.065);
      box(g, 0.1, 0.03, 0.01, '#222222', 0.04, 1.49, -0.065);
      box(g, 0.24, 0.6, 0.02, '#3a2a1a', 0, 0.78, -0.125);
      const pend = pivot(g, 0, 1.04, -0.11);
      box(pend, 0.03, 0.4, 0.02, '#c9a227', 0, -0.2, 0);
      box(pend, 0.12, 0.12, 0.03, '#ffd34d', 0, -0.42, 0);
      g.userData.anim = (t) => { pend.rotation.z = Math.sin(t * 3) * 0.28; };
    },
    dresser(g) {
      box(g, 0.92, 0.72, 0.46, '#b07d4f', 0, 0.4, -0.24);
      for (const y of [0.18, 0.4, 0.62]) {
        box(g, 0.84, 0.18, 0.02, '#c48f5e', 0, y, -0.005);
        box(g, 0.1, 0.04, 0.03, '#ffd54f', 0, y, 0.01);
      }
      for (const x of [-0.4, 0.4]) box(g, 0.08, 0.06, 0.08, '#6b4226', x, 0.03, -0.06);
      box(g, 0.22, 0.28, 0.04, '#8a5a3b', -0.22, 0.92, -0.38);
      box(g, 0.17, 0.22, 0.02, '#a7b8f5', -0.22, 0.92, -0.355);
      box(g, 0.14, 0.16, 0.14, '#ba68c8', 0.24, 0.84, -0.26);
      box(g, 0.08, 0.12, 0.08, '#ef6f8e', 0.24, 0.98, -0.26);
    },
    desk(g) {
      box(g, 0.94, 0.06, 0.56, '#c49a6c', 0, 0.72, -0.18);
      box(g, 0.06, 0.69, 0.5, '#a67c52', -0.42, 0.345, -0.18);
      box(g, 0.3, 0.6, 0.5, '#a67c52', 0.29, 0.39, -0.18);
      box(g, 0.24, 0.02, 0.02, '#7a5232', 0.29, 0.55, 0.075);
      box(g, 0.24, 0.02, 0.02, '#7a5232', 0.29, 0.35, 0.075);
      box(g, 0.42, 0.03, 0.28, '#9aa0a8', -0.1, 0.765, -0.12);
      box(g, 0.42, 0.28, 0.03, '#9aa0a8', -0.1, 0.92, -0.27);
      box(g, 0.38, 0.24, 0.01, M.screen, -0.1, 0.92, -0.25);
      box(g, 0.08, 0.1, 0.08, '#ef6f8e', 0.3, 0.8, -0.05);
    },
    // a guitar on its stand, with a little stool to play it from
    guitar(g) {
      box(g, 0.06, 0.5, 0.06, '#5d4037', 0, 0.25, -0.28);
      box(g, 0.4, 0.04, 0.2, '#5d4037', 0, 0.02, -0.26);
      const gt = pivot(g, 0, 0.12, -0.18);
      gt.rotation.x = -0.18;
      gt.userData.gtr = 1;
      box(gt, 0.36, 0.3, 0.1, '#d08a3c', 0, 0.16, 0);
      box(gt, 0.28, 0.22, 0.1, '#d08a3c', 0, 0.4, 0);
      box(gt, 0.1, 0.1, 0.02, '#3e2723', 0, 0.3, 0.055);
      box(gt, 0.07, 0.5, 0.06, '#6d4c41', 0, 0.74, 0);
      box(gt, 0.1, 0.12, 0.06, '#3e2723', 0, 1.02, 0);
      for (const x of [-0.015, 0.015]) box(gt, 0.006, 0.66, 0.006, '#eeeeee', x, 0.6, 0.06);
      box(g, 0.34, 0.06, 0.34, '#a1673f', 0, 0.36, 0.2);
      for (const [x, z] of [[-0.13, 0.07], [0.13, 0.07], [-0.13, 0.33], [0.13, 0.33]]) box(g, 0.05, 0.33, 0.05, '#7a4b2a', x, 0.165, z);
    },
    // agility obstacles: the dog runs through along +z
    tunnel(g) {
      const c = ['#1e88e5', '#fdd835'];
      for (let k = 0; k < 6; k++) {
        const z = -0.42 + k * 0.17, col = c[k % 2];
        box(g, 0.08, 0.5, 0.17, col, -0.3, 0.28, z); box(g, 0.08, 0.5, 0.17, col, 0.3, 0.28, z); box(g, 0.68, 0.08, 0.17, col, 0, 0.55, z);
      }
      box(g, 0.7, 0.03, 1.0, '#455a64', 0, 0.015, 0);
    },
    weave(g) {
      box(g, 0.08, 0.03, 0.96, '#eceff1', 0, 0.015, 0);
      for (let k = 0; k < 6; k++) box(g, 0.05, 0.75, 0.05, k % 2 ? '#e53935' : '#ffffff', 0, 0.38, -0.42 + k * 0.17);
    },
    tirejump(g) {
      for (const x of [-0.42, 0.42]) { box(g, 0.08, 1.1, 0.08, '#eceff1', x, 0.55, 0); box(g, 0.1, 0.04, 0.4, '#3d3a40', x, 0.02, 0); }
      box(g, 0.9, 0.06, 0.06, '#eceff1', 0, 1.08, 0);
      const t = pivot(g, 0, 0.62, 0);
      for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; const b = box(t, 0.16, 0.14, 0.1, k % 2 ? '#212121' : '#ff7043', Math.cos(a) * 0.24, Math.sin(a) * 0.24, 0); b.rotation.z = a; }
      for (const x of [-0.17, 0.17]) box(g, 0.02, 0.36, 0.02, '#9e9e9e', x * 1.5, 0.95, 0);
    },
    aframe(g) {
      for (const s2 of [-1, 1]) { const p = pivot(g, 0, 0.32, s2 * 0.22); p.rotation.x = s2 * 0.95; box(p, 0.6, 0.04, 0.55, '#ffca28', 0, 0, 0); box(p, 0.6, 0.045, 0.16, '#e53935', 0, 0.001, s2 * 0.2); }
      box(g, 0.6, 0.06, 0.06, '#8d6e63', 0, 0.62, 0);
    },
    pausetable(g) {
      box(g, 0.8, 0.08, 0.8, '#26a69a', 0, 0.36, 0);
      for (const [x, z] of [[-0.34, -0.34], [0.34, -0.34], [-0.34, 0.34], [0.34, 0.34]]) box(g, 0.06, 0.34, 0.06, '#eceff1', x, 0.17, z);
    },
    easel(g) {
      for (const x of [-0.25, 0.25]) { const l = pivot(g, x, 0, -0.1); l.rotation.z = x > 0 ? -0.12 : 0.12; box(l, 0.05, 1.3, 0.05, '#a1673f', 0, 0.65, 0); }
      const back = pivot(g, 0, 0, -0.32); back.rotation.x = -0.3; box(back, 0.05, 1.2, 0.05, '#a1673f', 0, 0.6, 0);
      box(g, 0.62, 0.05, 0.12, '#8d5a34', 0, 0.55, -0.06);
      box(g, 0.56, 0.5, 0.03, '#fffdf5', 0, 0.86, -0.1);
      box(g, 0.2, 0.2, 0.02, '#64b5f6', -0.1, 0.9, -0.08); box(g, 0.14, 0.14, 0.02, '#ffb74d', 0.12, 0.8, -0.08);
      box(g, 0.34, 0.04, 0.24, '#d7ccc8', 0.3, 0.02, 0.2);
      for (const [c, x] of [['#e53935', 0.2], ['#fdd835', 0.3], ['#1e88e5', 0.4]]) box(g, 0.06, 0.03, 0.06, c, x, 0.05, 0.2);
    },
    oven(g) {
      box(g, 0.94, 1.0, 0.62, '#c96a3f', 0, 0.5, -0.17);
      box(g, 0.98, 0.08, 0.66, '#8a4527', 0, 1.04, -0.17);
      box(g, 0.66, 0.46, 0.02, '#2d2a2f', 0, 0.46, 0.15);
      const glow = new THREE.MeshLambertMaterial({ color: '#ffb36b', emissive: '#ff8a3d', emissiveIntensity: 0.6 });
      box(g, 0.5, 0.3, 0.02, glow, 0, 0.46, 0.16);
      box(g, 0.56, 0.05, 0.05, '#d9d9d9', 0, 0.76, 0.17);
      for (const x of [-0.3, 0, 0.3]) box(g, 0.08, 0.08, 0.03, '#3b3b3b', x, 0.9, 0.15);
      box(g, 0.3, 0.3, 0.3, '#9e5a3a', 0.25, 1.23, -0.3);
      box(g, 0.16, 0.12, 0.16, '#7a4a33', 0.25, 1.44, -0.3);
      box(g, 0.34, 0.03, 0.22, '#e8c48c', -0.2, 1.1, -0.1);
      for (let k = 0; k < 3; k++) box(g, 0.07, 0.03, 0.07, '#b8864f', -0.3 + k * 0.1, 1.13, -0.1);
      g.userData.anim = (t) => { glow.emissiveIntensity = 0.5 + Math.sin(t * 3) * 0.1; };
    },
    fireflyjar(g) {
      const glass = new THREE.MeshLambertMaterial({ color: '#eaffc2', transparent: true, opacity: 0.55 });
      box(g, 0.3, 0.04, 0.3, '#8d6e4c', 0, 0.02, 0);
      box(g, 0.28, 0.42, 0.28, glass, 0, 0.25, 0);
      box(g, 0.3, 0.06, 0.3, '#b0855c', 0, 0.48, 0);
      const bugs = [];
      for (let k = 0; k < 5; k++) { const b = box(g, 0.04, 0.04, 0.04, new THREE.MeshBasicMaterial({ color: '#d8ff7a' }), 0, 0.2, 0); bugs.push(b); }
      g.userData.anim = (t) => bugs.forEach((b, k) => { b.position.set(Math.sin(t * (0.7 + k * 0.2) + k) * 0.08, 0.2 + Math.sin(t * (1.1 + k * 0.13) + k * 2) * 0.12, Math.cos(t * (0.9 + k * 0.17) + k) * 0.08); b.visible = Math.sin(t * 2 + k * 1.7) > -0.6; });
    },
    snowglobe(g) {
      box(g, 0.4, 0.14, 0.4, '#6d4c41', 0, 0.07, 0);
      box(g, 0.36, 0.36, 0.36, new THREE.MeshLambertMaterial({ color: '#d6eefa', transparent: true, opacity: 0.6 }), 0, 0.32, 0);
      box(g, 0.12, 0.12, 0.12, '#ffffff', 0, 0.21, 0); box(g, 0.09, 0.09, 0.09, '#ffffff', 0, 0.31, 0); box(g, 0.03, 0.03, 0.05, '#ff8a3d', 0, 0.31, 0.06);
    },
    fishtrophy(g) {
      box(g, 0.5, 0.12, 0.3, '#6d4c41', 0, 0.06, 0);
      box(g, 0.08, 0.5, 0.08, '#c9a227', 0, 0.37, 0);
      box(g, 0.46, 0.18, 0.08, '#4f8fbf', 0, 0.68, 0); box(g, 0.12, 0.2, 0.06, '#4f8fbf', 0.27, 0.7, 0); box(g, 0.04, 0.04, 0.09, '#ffffff', -0.15, 0.71, 0);
    },
    discrack(g) {
      box(g, 0.7, 0.06, 0.3, '#8d6e4c', 0, 0.03, 0);
      for (const x of [-0.3, 0.3]) box(g, 0.06, 0.8, 0.06, '#8d6e4c', x, 0.4, -0.1);
      ['#ef5350', '#ffca28', '#42a5f5', '#66bb6a'].forEach((c, k) => box(g, 0.5, 0.04, 0.5, c, 0, 0.2 + k * 0.17, 0.02));
    },
    museumcase(g) {
      box(g, 0.8, 0.5, 0.6, '#6d4c41', 0, 0.25, 0);
      box(g, 0.74, 0.5, 0.54, new THREE.MeshLambertMaterial({ color: '#e3f2fd', transparent: true, opacity: 0.45 }), 0, 0.76, 0);
      box(g, 0.2, 0.16, 0.14, '#c9a227', -0.15, 0.58, 0); box(g, 0.12, 0.2, 0.12, '#90caf9', 0.17, 0.6, 0.05);
      box(g, 0.82, 0.04, 0.62, '#4e342e', 0, 1.02, 0);
    },
    terrarium(g) {
      box(g, 0.86, 0.12, 0.6, '#795548', 0, 0.06, 0);
      box(g, 0.84, 0.5, 0.58, new THREE.MeshLambertMaterial({ color: '#dff3e4', transparent: true, opacity: 0.4 }), 0, 0.37, 0);
      box(g, 0.78, 0.06, 0.52, '#7cb342', 0, 0.15, 0);
      for (const [x, z, h] of [[-0.25, -0.1, 0.25], [0.2, 0.12, 0.18], [0.05, -0.15, 0.3]]) box(g, 0.08, h, 0.08, '#388e3c', x, 0.18 + h / 2, z);
      box(g, 0.12, 0.06, 0.1, '#a1887f', 0.25, 0.21, -0.12);
    },
    insecthotel(g) {
      box(g, 0.6, 0.7, 0.3, '#a1785a', 0, 0.35, 0);
      box(g, 0.7, 0.08, 0.38, '#6d4c41', 0, 0.74, 0); box(g, 0.5, 0.08, 0.34, '#6d4c41', 0, 0.82, 0);
      for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) box(g, 0.14, 0.14, 0.04, ['#5d4037', '#d7ccc8', '#8d6e63'][(r + c) % 3], -0.17 + c * 0.17, 0.17 + r * 0.19, 0.14);
      box(g, 0.06, 0.3, 0.06, '#6d4c41', 0, -0.0, 0);
    },
    mailbox(g) {
      box(g, 0.1, 0.8, 0.1, '#6d4c41', 0, 0.4, 0);
      box(g, 0.32, 0.26, 0.46, '#1e88e5', 0, 0.9, 0);
      box(g, 0.34, 0.08, 0.48, '#1565c0', 0, 1.05, 0);
      box(g, 0.24, 0.06, 0.02, '#0d47a1', 0, 0.92, 0.235);
      const flag = pivot(g, 0.18, 0.86, -0.1);
      box(flag, 0.03, 0.04, 0.22, '#e53935', 0, 0, 0.1); box(flag, 0.03, 0.12, 0.08, '#e53935', 0, 0.06, 0.18);
      flag.rotation.x = 1.4;
      g.userData.flag = flag;
    },
    // a framed painting on a little stand; game.js puts the picture on the canvas
    painting(g) {
      for (const x of [-0.18, 0.18]) box(g, 0.05, 0.5, 0.05, '#8d6e63', x, 0.25, -0.05);
      box(g, 0.64, 0.64, 0.06, '#c8a165', 0, 0.82, -0.08);
      const c = box(g, 0.52, 0.52, 0.02, '#ffffff', 0, 0.82, -0.04);
      g.userData.canvas = c;
    },
    // ----- made by you in the workshop: the colors come from your save (setCustom) -----
    mybowl(g) {
      const C = CUSTOM.bowl || {}, base = C.base || '#5aa9e6', rim = C.rim || '#ffffff', acc = C.accent || '#f5c542';
      const h = C.shape === 'tall' ? 0.18 : C.shape === 'wide' ? 0.09 : 0.12, w = C.shape === 'wide' ? 0.5 : C.shape === 'tall' ? 0.36 : 0.42;
      box(g, w, h, w, base, 0, h / 2, 0);
      box(g, w + 0.02, 0.03, w + 0.02, rim, 0, h - 0.005, 0);
      box(g, w - 0.12, 0.02, w - 0.12, shade(base, 0.6), 0, h + 0.005, 0);
      const pat = C.pattern || 'plain';
      if (pat === 'dots') for (const [x, y] of [[-0.12, 0.45], [0, 0.6], [0.12, 0.45]]) { box(g, 0.05, 0.04, 0.01, acc, x * (w / 0.42), h * y, w / 2 + 0.003); box(g, 0.01, 0.04, 0.05, acc, w / 2 + 0.003, h * y, x * (w / 0.42)); }
      else if (pat === 'stripes') { box(g, w + 0.01, 0.025, w + 0.01, acc, 0, h * 0.35, 0); box(g, w + 0.01, 0.02, w + 0.01, acc, 0, h * 0.68, 0); }
      else if (pat === 'paws') for (const sd of [1, -1]) { box(g, 0.06, 0.05, 0.01, acc, 0, h * 0.45, sd * (w / 2 + 0.003)); for (const x of [-0.04, 0, 0.04]) box(g, 0.02, 0.02, 0.01, acc, x, h * 0.78, sd * (w / 2 + 0.003)); }
      const c = pivot(g);
      box(c, w - 0.12, 0.05, w - 0.12, '#b0703a', 0, h + 0.01, 0);
      box(c, 0.08, 0.05, 0.08, '#8f5428', 0.06, h + 0.045, -0.05);
      box(c, 0.07, 0.05, 0.07, '#c98a4e', -0.07, h + 0.045, 0.06);
      g.userData.content = c;
    },
    paintedkennel(g) {
      const C = CUSTOM.kennel || {}, wall = C.wall || '#7fb3d5', roof = C.roof || '#f5c542', trim = C.trim || '#ffffff';
      box(g, 0.92, 0.06, 0.92, '#8a6440', 0, 0.03, 0);
      box(g, 0.8, 0.6, 0.08, wall, 0, 0.36, -0.36);
      box(g, 0.08, 0.6, 0.72, wall, -0.36, 0.36, 0);
      box(g, 0.08, 0.6, 0.72, wall, 0.36, 0.36, 0);
      box(g, 0.22, 0.6, 0.08, wall, -0.29, 0.36, 0.36);
      box(g, 0.22, 0.6, 0.08, wall, 0.29, 0.36, 0.36);
      box(g, 0.36, 0.16, 0.08, wall, 0, 0.58, 0.36);
      box(g, 0.64, 0.5, 0.02, '#3b2a1e', 0, 0.31, 0.3);
      for (const x of [-0.4, 0.4]) box(g, 0.04, 0.6, 0.04, trim, x, 0.36, 0.4);
      box(g, 0.98, 0.1, 0.98, roof, 0, 0.71, 0);
      box(g, 0.74, 0.1, 0.98, roof, 0, 0.81, 0);
      box(g, 0.5, 0.1, 0.98, shade(roof, 0.82), 0, 0.91, 0);
      box(g, 0.26, 0.1, 0.98, roof, 0, 1.01, 0);
      box(g, 0.3, 0.09, 0.02, trim, 0, 0.58, 0.405);
      if (C.heart) box(g, 0.08, 0.07, 0.02, '#e5484d', 0, 0.58, 0.418);
    },
    photostrip(g) {
      box(g, 0.34, 0.05, 0.22, '#6d4c41', 0, 0.025, 0);
      box(g, 0.05, 0.5, 0.05, '#6d4c41', 0, 0.28, -0.04);
      box(g, 0.32, 0.86, 0.05, '#fafafa', 0, 0.9, -0.05);
      const c = box(g, 0.26, 0.8, 0.02, '#ffffff', 0, 0.9, -0.02);
      g.userData.canvas = c;
    },
    lavalamp(g) {
      box(g, 0.2, 0.12, 0.2, '#37474f', 0, 0.06, 0);
      box(g, 0.16, 0.44, 0.16, new THREE.MeshBasicMaterial({ color: '#ff7aa8' }), 0, 0.34, 0);
      box(g, 0.14, 0.1, 0.14, '#37474f', 0, 0.61, 0);
      const blobs = [0, 1, 2].map((k) => box(g, 0.08, 0.08, 0.08, new THREE.MeshBasicMaterial({ color: '#ffd54f' }), 0, 0.2 + k * 0.12, 0.01));
      g.userData.anim = (t) => blobs.forEach((b, k) => { b.position.y = 0.2 + ((t * 0.08 + k / 3) % 1) * 0.26; b.scale.setScalar(0.7 + 0.3 * Math.sin(t + k)); });
    },
    discoball(g) {
      box(g, 0.24, 0.05, 0.24, '#37474f', 0, 0.025, 0);
      box(g, 0.04, 1.1, 0.04, '#90a4ae', 0, 0.58, 0);
      const ball = pivot(g, 0, 1.3, 0);
      const mir = ['#e0e0e0', '#b0bec5', '#ffffff', '#cfd8dc'];
      for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) for (let c = 0; c < 3; c++) if (a !== 1 || b !== 1 || c !== 1) box(ball, 0.1, 0.1, 0.1, mir[(a + b * 2 + c) % 4], (a - 1) * 0.1, (b - 1) * 0.1, (c - 1) * 0.1);
      const glint = box(ball, 0.04, 0.04, 0.04, new THREE.MeshBasicMaterial({ color: '#ff8adf' }), 0.15, 0.05, 0.05);
      g.userData.anim = (t) => { ball.rotation.y = t * 0.8; glint.visible = Math.sin(t * 6) > 0; };
    },
    neonpaw(g) {
      box(g, 0.08, 0.6, 0.08, '#37474f', 0, 0.3, -0.05);
      box(g, 0.62, 0.52, 0.06, '#26233a', 0, 0.86, -0.05);
      const n = new THREE.MeshBasicMaterial({ color: '#ff5fa2' });
      box(g, 0.2, 0.16, 0.04, n, 0, 0.78, 0);
      for (const [x, y] of [[-0.14, 0.94], [-0.05, 1.0], [0.05, 1.0], [0.14, 0.94]]) box(g, 0.07, 0.07, 0.04, n, x, y, 0);
    },
    popcorn(g) {
      box(g, 0.6, 0.36, 0.4, '#e53935', 0, 0.3, 0);
      for (const x of [-0.24, 0.24]) box(g, 0.08, 0.1, 0.42, '#37474f', x, 0.06, 0);
      box(g, 0.5, 0.4, 0.34, new THREE.MeshLambertMaterial({ color: '#fff8e1', transparent: true, opacity: 0.6 }), 0, 0.68, 0);
      for (const [x, y, z] of [[-0.12, 0.56, 0.05], [0.08, 0.6, -0.06], [0, 0.66, 0.08], [0.14, 0.54, 0.08], [-0.08, 0.7, -0.08]]) box(g, 0.07, 0.07, 0.07, '#fff3c4', x, y, z);
      box(g, 0.56, 0.08, 0.38, '#ffffff', 0, 0.92, 0);
      for (let k = 0; k < 4; k++) box(g, 0.14, 0.04, 0.4, k % 2 ? '#ffffff' : '#e53935', -0.21 + k * 0.14, 0.98, 0);
    },
    gumball(g) {
      box(g, 0.26, 0.4, 0.26, '#e53935', 0, 0.2, 0);
      box(g, 0.34, 0.34, 0.34, new THREE.MeshLambertMaterial({ color: '#e3f2fd', transparent: true, opacity: 0.5 }), 0, 0.58, 0);
      for (const [x, y, z, c] of [[-0.08, 0.5, 0.05, '#ffeb3b'], [0.07, 0.48, -0.06, '#42a5f5'], [0, 0.6, 0.02, '#66bb6a'], [-0.05, 0.62, -0.08, '#ec407a'], [0.08, 0.6, 0.08, '#ff7043']]) box(g, 0.08, 0.08, 0.08, c, x, y, z);
      box(g, 0.2, 0.06, 0.2, '#e53935', 0, 0.78, 0);
      box(g, 0.06, 0.06, 0.02, '#f5c542', 0, 0.26, 0.135);
    },
    arcadecab(g) {
      box(g, 0.62, 1.4, 0.56, '#3f2a8a', 0, 0.7, 0);
      box(g, 0.5, 0.36, 0.02, new THREE.MeshBasicMaterial({ color: '#5be0ff' }), 0, 1.02, 0.285);
      for (const [x, y, c] of [[-0.12, 1.08, '#ff5fa2'], [0.1, 0.96, '#ffe24a'], [0, 1.1, '#7cff6b']]) box(g, 0.06, 0.06, 0.02, new THREE.MeshBasicMaterial({ color: c }), x, y, 0.29);
      box(g, 0.62, 0.08, 0.3, '#2a1c60', 0, 0.74, 0.3);
      box(g, 0.04, 0.1, 0.04, '#222', -0.14, 0.82, 0.32); box(g, 0.07, 0.07, 0.07, '#e53935', -0.14, 0.88, 0.32);
      for (const x of [0.06, 0.16]) box(g, 0.06, 0.03, 0.06, '#ffca28', x, 0.79, 0.34);
      box(g, 0.64, 0.14, 0.58, new THREE.MeshBasicMaterial({ color: '#ff5fa2' }), 0, 1.33, 0.01);
    },
    bigplush(g) {
      const c = '#c99a6b', d = '#8d6239';
      box(g, 0.56, 0.42, 0.5, c, 0, 0.21, 0);
      box(g, 0.42, 0.38, 0.38, c, 0, 0.6, 0.04);
      box(g, 0.2, 0.14, 0.12, '#f3dcc0', 0, 0.54, 0.27);
      box(g, 0.07, 0.05, 0.03, '#2b1d14', 0, 0.6, 0.33);
      for (const x of [-0.1, 0.1]) box(g, 0.05, 0.05, 0.02, '#2b1d14', x, 0.68, 0.24);
      for (const x of [-0.22, 0.22]) box(g, 0.1, 0.22, 0.12, d, x, 0.68, 0.02);
      for (const x of [-0.16, 0.16]) box(g, 0.14, 0.12, 0.18, d, x, 0.06, 0.28);
      box(g, 0.2, 0.06, 0.04, '#e5484d', 0, 0.42, 0.24);
    },
    golftrophy(g) {
      box(g, 0.36, 0.1, 0.3, '#5d4037', 0, 0.05, 0);
      box(g, 0.32, 0.06, 0.26, '#4caf50', 0, 0.13, 0);
      box(g, 0.03, 0.5, 0.03, '#eeeeee', 0.05, 0.41, 0);
      box(g, 0.14, 0.1, 0.02, '#e53935', 0.12, 0.6, 0);
      box(g, 0.07, 0.07, 0.07, '#ffffff', -0.08, 0.2, 0.05);
      box(g, 0.06, 0.02, 0.06, '#222', 0.05, 0.165, 0);
    },
    swimtrophy(g) {
      box(g, 0.34, 0.12, 0.3, '#37474f', 0, 0.06, 0);
      box(g, 0.08, 0.32, 0.08, '#c9a227', 0, 0.28, 0);
      box(g, 0.28, 0.16, 0.2, '#c9a227', 0, 0.52, 0);
      for (const x of [-0.17, 0.17]) box(g, 0.05, 0.12, 0.04, '#c9a227', x, 0.54, 0);
      box(g, 0.2, 0.04, 0.02, '#4fc3f7', 0, 0.5, 0.105);
    },
    gramophone(g) {
      box(g, 0.44, 0.24, 0.44, '#6d4c41', 0, 0.12, 0);
      box(g, 0.36, 0.02, 0.36, '#212121', 0, 0.25, 0);
      box(g, 0.04, 0.3, 0.04, '#c9a227', 0.14, 0.4, -0.1);
      const horn = pivot(g, 0.06, 0.62, 0.02);
      horn.rotation.x = -0.5;
      for (let k = 0; k < 4; k++) box(horn, 0.1 + k * 0.1, 0.1 + k * 0.1, 0.06, '#c9a227', 0, 0, k * 0.07);
    },
    grandclock(g) {
      box(g, 0.46, 1.7, 0.3, '#5d3a22', 0, 0.85, 0);
      box(g, 0.36, 0.36, 0.02, '#f5ecd9', 0, 1.42, 0.16);
      box(g, 0.02, 0.14, 0.01, '#222', 0, 1.46, 0.172); box(g, 0.1, 0.02, 0.01, '#222', 0.04, 1.42, 0.172);
      box(g, 0.24, 0.6, 0.02, '#3b2a1e', 0, 0.75, 0.16);
      const pend = pivot(g, 0, 1.0, 0.18);
      box(pend, 0.02, 0.4, 0.01, '#c9a227', 0, -0.2, 0); box(pend, 0.1, 0.1, 0.02, '#c9a227', 0, -0.42, 0);
      box(g, 0.54, 0.1, 0.34, '#4e2e1a', 0, 1.72, 0);
      g.userData.anim = (t) => { pend.rotation.z = Math.sin(t * 3) * 0.25; };
    },
    vtrunk(g) {
      box(g, 0.8, 0.42, 0.48, '#8d5a34', 0, 0.21, 0);
      box(g, 0.82, 0.1, 0.5, '#6d4126', 0, 0.44, 0);
      for (const x of [-0.25, 0.25]) box(g, 0.06, 0.5, 0.5, '#c9a227', x, 0.25, 0);
      box(g, 0.1, 0.08, 0.02, '#c9a227', 0, 0.36, 0.25);
      box(g, 0.14, 0.1, 0.01, '#f5ecd9', -0.12, 0.2, 0.245); box(g, 0.12, 0.08, 0.01, '#90caf9', 0.14, 0.15, 0.245);
    },
    rocker(g) {
      for (const x of [-0.24, 0.24]) { box(g, 0.05, 0.05, 0.7, '#8d5a34', x, 0.04, 0); box(g, 0.05, 0.36, 0.05, '#8d5a34', x, 0.25, 0.2); box(g, 0.05, 0.9, 0.05, '#8d5a34', x, 0.5, -0.2); }
      box(g, 0.52, 0.06, 0.46, '#a5713f', 0, 0.42, 0);
      box(g, 0.48, 0.05, 0.42, '#c0504d', 0, 0.47, 0.01);
      for (let k = 0; k < 4; k++) box(g, 0.48, 0.05, 0.03, '#a5713f', 0, 0.6 + k * 0.1, -0.21);
    },
    brasslamp(g) {
      box(g, 0.26, 0.05, 0.26, '#b8860b', 0, 0.025, 0);
      box(g, 0.04, 1.1, 0.04, '#c9a227', 0, 0.58, 0);
      box(g, 0.4, 0.26, 0.4, '#f3e2b3', 0, 1.2, 0);
      box(g, 0.3, 0.06, 0.3, new THREE.MeshBasicMaterial({ color: '#fff3c4' }), 0, 1.06, 0);
    },
    vradio(g) {
      box(g, 0.56, 0.4, 0.26, '#7b4a2a', 0, 0.2, 0);
      box(g, 0.56, 0.12, 0.26, '#5d3a22', 0, 0.44, 0);
      box(g, 0.3, 0.24, 0.02, '#e8d7b0', -0.08, 0.22, 0.135);
      for (let k = 0; k < 4; k++) box(g, 0.3, 0.015, 0.01, '#8d6e4f', -0.08, 0.13 + k * 0.06, 0.147);
      for (const y of [0.28, 0.15]) box(g, 0.07, 0.07, 0.03, '#c9a227', 0.18, y, 0.14);
    },
    globe(g) {
      box(g, 0.3, 0.06, 0.3, '#5d3a22', 0, 0.03, 0);
      box(g, 0.05, 0.5, 0.05, '#5d3a22', 0, 0.3, 0);
      const s = pivot(g, 0, 0.74, 0);
      box(s, 0.36, 0.36, 0.36, '#4f8fbf');
      for (const [x, y, z, w, h] of [[0.08, 0.05, 0.181, 0.14, 0.12], [-0.1, -0.06, 0.181, 0.1, 0.1], [0.181, 0.08, -0.05, 0.01, 0.12]]) box(s, w || 0.01, h, w ? 0.01 : 0.14, '#a5c26b', x, y, z);
      box(g, 0.04, 0.46, 0.04, '#c9a227', 0.22, 0.74, 0);
      g.userData.anim = (t) => { s.rotation.y = t * 0.3; };
    },
    velvetchair(g) {
      const c = '#7b2d5a';
      box(g, 0.76, 0.3, 0.7, c, 0, 0.25, 0.02);
      box(g, 0.76, 0.66, 0.16, c, 0, 0.66, -0.29);
      for (const x of [-0.35, 0.35]) box(g, 0.12, 0.26, 0.62, shade(c, 0.85), x, 0.5, 0.02);
      for (const [x, z] of [[-0.32, -0.28], [0.32, -0.28], [-0.32, 0.32], [0.32, 0.32]]) box(g, 0.06, 0.1, 0.06, '#c9a227', x, 0.05, z);
      for (const x of [-0.2, 0, 0.2]) box(g, 0.04, 0.04, 0.02, '#c9a227', x, 0.8, -0.205);
    },
    gardenbench(g) {
      box(g, 0.92, 0.07, 0.42, '#a0703f', 0, 0.42, 0.02);
      box(g, 0.92, 0.32, 0.07, '#a0703f', 0, 0.68, -0.2);
      for (const x of [-0.4, 0.4]) { box(g, 0.08, 0.42, 0.38, '#4e5b52', x, 0.21, 0); box(g, 0.08, 0.06, 0.4, '#4e5b52', x, 0.55, 0.02); }
    },
  };
  // ----- pastimes: benches and logs to sit on, paw prints, leaf and snow piles, and a few hand-held things -----
  // a bench faces +z (you sit at z = 0, looking along +z); style picks the look for each place
  const BENCH_STYLES = {
    wood: ['#a0703f', '#555555'], dark: ['#8d6e4c', '#5d4037'], snow: ['#8d6e63', '#37474f'], metal: ['#b0bec5', '#607d8b'],
    red: ['#e53935', '#5d4037'], stone: ['#9e9e9e', '#757575'], log: ['#7b5a3c', '#cfae7e'], mush: ['#e57373', '#fff3e0'],
  };
  function buildBench(style = 'wood') {
    const g = new THREE.Group();
    const [a, b] = BENCH_STYLES[style] || BENCH_STYLES.wood;
    if (style === 'log') {
      const l = pivot(g, 0, 0, 0);
      box(l, 1.4, 0.36, 0.38, a, 0, 0.18, 0);
      box(l, 1.3, 0.04, 0.3, shade(a, 1.15), 0, 0.37, 0);
      for (const x of [-0.71, 0.71]) box(l, 0.03, 0.3, 0.3, b, x, 0.18, 0);
      box(l, 0.2, 0.06, 0.18, '#7cb342', -0.35, 0.39, -0.06);
    } else if (style === 'stone') {
      box(g, 1.4, 0.38, 0.5, a, 0, 0.19, 0);
      box(g, 1.3, 0.05, 0.42, b, 0, 0.405, 0);
      box(g, 0.4, 0.2, 0.3, shade(a, 0.9), 0.75, 0.1, 0.15);
    } else if (style === 'mush') {
      for (const x of [-0.42, 0.42]) { box(g, 0.16, 0.36, 0.16, b, x, 0.18, 0); box(g, 0.5, 0.1, 0.5, a, x, 0.4, 0); box(g, 0.08, 0.02, 0.08, '#ffffff', x + 0.12, 0.46, 0.1); }
    } else {
      box(g, 1.6, 0.08, 0.45, a, 0, 0.42, 0);
      box(g, 1.6, 0.35, 0.08, a, 0, 0.68, -0.2);
      for (const x of [-0.65, 0.65]) box(g, 0.1, 0.4, 0.4, b, x, 0.2, 0);
    }
    return g;
  }
  // muddy paw prints on the floor, in a little trail
  function buildPrints(seed = 1) {
    const g = new THREE.Group();
    const r = mulberry32(seed);
    const mud = new THREE.MeshLambertMaterial({ color: '#6b4a2b', transparent: true, opacity: 0.8, depthWrite: false });
    const n = 3 + Math.floor(r() * 2);
    for (let k = 0; k < n; k++) {
      const p = pivot(g, (k % 2 ? 0.12 : -0.12) + (r() - 0.5) * 0.05, 0.012, -0.3 + k * 0.2);
      p.rotation.y = (r() - 0.5) * 0.3;
      box(p, 0.08, 0.01, 0.07, mud, 0, 0, 0);
      for (const [x, z] of [[-0.05, -0.06], [-0.017, -0.075], [0.017, -0.075], [0.05, -0.06]]) box(p, 0.03, 0.01, 0.03, mud, x, 0, z);
    }
    return g;
  }
  // a patch of fallen leaves or a drift of snow, and the pile they are swept into
  const LEAF_COLS = ['#e65100', '#f9a825', '#c62828', '#ef6c00', '#8d6e63', '#fbc02d'];
  function buildPatch(kind, seed = 1) {
    const g = new THREE.Group();
    const r = mulberry32(seed);
    if (kind === 'snow') {
      for (let k = 0; k < 5; k++) box(g, 0.3 + r() * 0.3, 0.08 + r() * 0.08, 0.3 + r() * 0.3, ['#ffffff', '#dcebf8', '#c9def2'][k % 3], (r() - 0.5) * 0.6, 0.05, (r() - 0.5) * 0.6);
    } else {
      for (let k = 0; k < 13; k++) {
        const p = pivot(g, (r() - 0.5) * 1.0, 0.02 + k * 0.002, (r() - 0.5) * 1.0);
        p.rotation.y = r() * 3;
        box(p, 0.2, 0.02, 0.13, LEAF_COLS[Math.floor(r() * LEAF_COLS.length)], 0, 0, 0);
      }
    }
    return g;
  }
  // the pile grows: n = how many patches went in
  function buildPile(kind, n) {
    const g = new THREE.Group();
    const r = mulberry32(7 + n);
    const s = 0.5 + Math.min(n, 14) * 0.09;
    const cols = kind === 'snow' ? ['#ffffff', '#dcebf8', '#c9def2', '#b9d3ec'] : LEAF_COLS;
    const layers = 2 + Math.min(4, Math.floor(n / 3));
    for (let l = 0; l < layers; l++) {
      const w = s * (1 - l / (layers + 1));
      const y = l * s * 0.22;
      for (let k = 0; k < 7; k++) {
        const a = r() * 6.28, d = r() * w * 0.4;
        box(g, w * (0.45 + r() * 0.3), s * 0.22, w * (0.45 + r() * 0.3), cols[Math.floor(r() * cols.length)], Math.sin(a) * d, y + s * 0.11, Math.cos(a) * d);
      }
    }
    g.userData.top = layers * s * 0.22;
    return g;
  }
  // a rake for leaves, a shovel for snow, a guitar to hold, and a flat stone to skip
  // a duck (faces +z), a bottle with a note, a garden bed and the plants that grow in it
  function buildDuck(young) {
    const g = new THREE.Group();
    const s = young ? 0.55 : 1;
    const body = young ? '#d4a843' : '#8d6e4c', head = young ? '#e0b84a' : '#2e7d32';
    box(g, 0.26 * s, 0.16 * s, 0.38 * s, body, 0, 0.08 * s, 0);
    box(g, 0.2 * s, 0.1 * s, 0.14 * s, young ? body : '#6d4c41', 0, 0.16 * s, -0.16 * s);
    box(g, 0.16 * s, 0.16 * s, 0.16 * s, head, 0, 0.26 * s, 0.15 * s);
    if (!young) box(g, 0.17 * s, 0.03 * s, 0.17 * s, '#ffffff', 0, 0.18 * s, 0.15 * s);
    box(g, 0.08 * s, 0.04 * s, 0.1 * s, '#ffa000', 0, 0.24 * s, 0.27 * s);
    for (const x of [-0.05, 0.05]) box(g, 0.025 * s, 0.025 * s, 0.01, '#111111', x * s, 0.29 * s, 0.235 * s);
    return g;
  }
  // a snowman of three snowballs (or two for a snow dog's helper), coal eyes, a carrot and a scarf
  function buildSnowman(scarf = '#e53935', sizes = [1.6, 1.25, 0.9]) {
    const g = new THREE.Group();
    let y = 0;
    const snow = (r, yy) => { box(g, r, r * 0.86, r, '#f6f9fc', 0, yy, 0); box(g, r * 0.8, r * 0.98, r * 0.8, '#ffffff', 0, yy, 0); box(g, r * 1.04, r * 0.6, r * 0.7, '#eef3f8', 0, yy, 0); };
    const s0 = sizes[0] * 0.55, s1 = sizes[1] * 0.55, s2 = sizes[2] * 0.55;
    snow(s0, s0 * 0.45); y = s0 * 0.9;
    snow(s1, y + s1 * 0.42); y += s1 * 0.84;
    snow(s2, y + s2 * 0.42);
    const hy = y + s2 * 0.42;
    for (const x of [-0.1, 0.1]) box(g, 0.07, 0.07, 0.04, '#2b2b2b', x, hy + 0.08, s2 * 0.5);
    box(g, 0.07, 0.07, 0.3, '#ff8a3d', 0, hy, s2 * 0.5 + 0.12);
    for (let k = -2; k <= 2; k++) box(g, 0.05, 0.05, 0.03, '#2b2b2b', k * 0.06, hy - 0.14 + Math.abs(k) * 0.025, s2 * 0.5);
    box(g, s1 * 0.95, 0.12, s1 * 0.95, scarf, 0, y + 0.02, 0);
    box(g, 0.14, 0.4, 0.06, scarf, s1 * 0.25, y - 0.18, s1 * 0.5);
    for (const sd of [-1, 1]) { const arm = box(g, 0.05, 0.05, 0.7, '#6d4c33', sd * (s1 * 0.5 + 0.25), y - s1 * 0.45, 0); arm.rotation.y = Math.PI / 2; arm.rotation.z = sd * 0.5; }
    for (let k = 0; k < 3; k++) box(g, 0.06, 0.06, 0.03, '#2b2b2b', 0, s0 * 0.9 + s1 * 0.2 + k * 0.15, s1 * 0.5);
    return g;
  }
  // little critters for catching: flutterers have wings, crawlers sit low; some glow
  function buildCatchable(C) {
    const g = new THREE.Group(), body = pivot(g);
    if (C.fly) {
      box(body, 0.05, 0.05, 0.14, '#3a2a1e', 0, 0, 0);
      const wl = pivot(body), wr = pivot(body);
      box(wl, 0.16, 0.012, 0.12, C.col, -0.08, 0, 0); box(wr, 0.16, 0.012, 0.12, C.col, 0.08, 0, 0);
      g.userData.wings = [wl, wr];
    } else {
      box(body, 0.12, 0.07, 0.16, C.col, 0, 0.035, 0);
      box(body, 0.07, 0.05, 0.06, shade(C.col, 0.7), 0, 0.05, 0.1);
      for (const sx of [-0.07, 0.07]) box(body, 0.02, 0.02, 0.12, '#3a2a1e', sx, 0.02, 0);
    }
    if (C.glow) box(body, 0.06, 0.06, 0.06, new THREE.MeshBasicMaterial({ color: C.col }), 0, C.fly ? -0.03 : 0.08, -0.06);
    g.userData.body = body;
    return g;
  }
  function buildBottle() {
    const g = new THREE.Group();
    const glass = new THREE.MeshLambertMaterial({ color: '#80cbc4', transparent: true, opacity: 0.75 });
    const b = pivot(g, 0, 0.09, 0);
    b.rotation.z = Math.PI / 2;
    box(b, 0.16, 0.36, 0.16, glass, 0, 0, 0);
    box(b, 0.08, 0.14, 0.08, glass, 0, 0.24, 0);
    box(b, 0.07, 0.05, 0.07, '#8d6e4c', 0, 0.32, 0);
    box(b, 0.1, 0.22, 0.1, '#fff3e0', 0, -0.02, 0);
    g.userData.bob = true;
    return g;
  }
  function buildBed(wet) {
    const g = new THREE.Group();
    const soil = wet ? '#4e342e' : '#6d4c41', ridge = wet ? '#3e2723' : '#5d4037';
    box(g, 0.94, 0.08, 0.94, soil, 0, 0.04, 0);
    for (const z of [-0.28, 0, 0.28]) box(g, 0.86, 0.04, 0.1, ridge, 0, 0.1, z);
    for (const [x, z] of [[-0.47, 0], [0.47, 0]]) box(g, 0.05, 0.14, 0.98, '#8d6e4c', x, 0.07, z);
    for (const z of [-0.47, 0.47]) box(g, 0.98, 0.14, 0.05, '#8d6e4c', 0, 0.07, z);
    return g;
  }
  // stage 0 seeds .. 4 ripe; wilted = sad brown leaves
  function buildPlant(seed, stage, wilted) {
    const S = D.SEEDS[seed] || D.SEEDS.carrot;
    const g = new THREE.Group();
    const leaf = wilted ? '#8d6e4c' : '#66bb6a', leaf2 = wilted ? '#795548' : '#43a047';
    const spots = [[-0.22, -0.22], [0.22, -0.22], [-0.22, 0.22], [0.22, 0.22]];
    if (stage === 0) { for (const [x, z] of spots) box(g, 0.06, 0.03, 0.06, '#3e2723', x, 0.12, z); return g; }
    for (const [x, z] of spots) {
      if (stage === 1) { box(g, 0.04, 0.12, 0.04, leaf, x, 0.17, z); box(g, 0.1, 0.03, 0.04, leaf, x, 0.23, z); continue; }
      const h = stage === 2 ? 0.22 : 0.32;
      box(g, 0.05, h, 0.05, leaf2, x, 0.11 + h / 2, z);
      box(g, 0.16, 0.05, 0.08, leaf, x - 0.04, 0.11 + h * 0.6, z);
      box(g, 0.08, 0.05, 0.16, leaf, x + 0.03, 0.11 + h * 0.85, z);
      if (stage >= 3 && !wilted) {
        if (S.flower) {
          const big = stage === 4 ? 1.5 : 1;
          box(g, 0.12 * big, 0.08, 0.12 * big, S.col, x, 0.11 + h + 0.05, z);
          box(g, 0.05, 0.05, 0.05, '#fff59d', x, 0.11 + h + 0.1, z);
        } else if (stage === 3) box(g, 0.07, 0.05, 0.07, '#ffffff', x, 0.11 + h + 0.04, z);
        else if (S.crop === 'carrot') { box(g, 0.1, 0.06, 0.1, S.col, x, 0.13, z); box(g, 0.1, 0.14, 0.04, leaf, x, 0.11 + h + 0.06, z); }
        else if (S.crop === 'pumpkin') box(g, 0.26, 0.18, 0.26, S.col, x * 0.6, 0.2, z * 0.6);
        else { for (const [dx, dz] of [[0.05, 0.05], [-0.05, 0.02], [0.02, -0.06]]) box(g, 0.07, 0.07, 0.07, S.col, x + dx, 0.11 + h * 0.7, z + dz); }
      }
    }
    return g;
  }
  function buildTool(kind) {
    const g = new THREE.Group();
    if (kind === 'guitar') {
      const gt = pivot(g, 0, 0, 0);
      box(gt, 0.32, 0.26, 0.09, '#d08a3c', 0, 0, 0);
      box(gt, 0.24, 0.18, 0.09, '#d08a3c', 0, 0.2, 0);
      box(gt, 0.08, 0.08, 0.02, '#3e2723', 0, 0.1, 0.05);
      box(gt, 0.06, 0.42, 0.05, '#6d4c41', 0, 0.5, 0);
      return g;
    }
    if (kind === 'stone') { box(g, 0.12, 0.04, 0.1, '#90a4ae', 0, 0, 0); return g; }
    box(g, 0.05, 1.2, 0.05, '#8d6e63', 0, -0.2, 0);
    if (kind === 'shovel') { box(g, 0.32, 0.04, 0.26, '#78909c', 0, -0.82, 0.08); box(g, 0.32, 0.12, 0.03, '#78909c', 0, -0.78, -0.04); }
    else { box(g, 0.44, 0.05, 0.06, '#607d8b', 0, -0.8, 0); for (let k = -3; k <= 3; k++) box(g, 0.025, 0.03, 0.14, '#607d8b', k * 0.065, -0.82, 0.07); }
    return g;
  }
  function buildItem(type) {
    const g = new THREE.Group();
    (BUILDERS[type] || BUILDERS.plant)(g);
    let seed = 0;
    for (let k = 0; k < type.length; k++) seed = (seed * 31 + type.charCodeAt(k)) % 9973;
    styleBlocks(g, seed);
    return g;
  }

  // ===================================================================
  // Toys (centered, long axis along x)
  // ===================================================================
  const TOY_BUILD = {
    plushfox(g) { box(g, 0.26, 0.14, 0.14, '#ef7d32'); box(g, 0.12, 0.12, 0.12, '#ef7d32', 0.16, 0.03, 0); box(g, 0.06, 0.05, 0.06, '#ffffff', 0.23, 0.0, 0); for (const z of [-0.04, 0.04]) box(g, 0.04, 0.06, 0.03, '#ef7d32', 0.15, 0.11, z); box(g, 0.12, 0.08, 0.08, '#ffffff', -0.17, 0.02, 0); },
    carrot(g) { box(g, 0.28, 0.09, 0.09, '#ff8a3d'); box(g, 0.08, 0.06, 0.06, '#ff8a3d', 0.16, 0, 0); for (const z of [-0.03, 0.03]) box(g, 0.08, 0.04, 0.03, '#43a047', -0.18, 0.02, z); },
    tugring(g) { for (const [x, z, w, d] of [[0, -0.1, 0.24, 0.05], [0, 0.1, 0.24, 0.05], [-0.1, 0, 0.05, 0.24], [0.1, 0, 0.05, 0.24]]) box(g, w, 0.05, d, '#29b6f6', x, 0, z); },
    burger(g) { box(g, 0.22, 0.06, 0.22, '#e0a050', 0, 0.06, 0); box(g, 0.23, 0.04, 0.23, '#6d3b1f', 0, 0.02, 0); box(g, 0.24, 0.02, 0.24, '#66bb6a', 0, -0.01, 0); box(g, 0.22, 0.05, 0.22, '#e0a050', 0, -0.05, 0); },
    tennis(g) { box(g, 0.2, 0.2, 0.2, '#c9e04a'); box(g, 0.21, 0.04, 0.21, '#f4f7e6'); },
    redball(g) { box(g, 0.22, 0.22, 0.22, '#e2453c'); box(g, 0.23, 0.05, 0.23, '#ffd54f'); },
    bouncy(g) { box(g, 0.2, 0.2, 0.2, '#9b59d0'); box(g, 0.21, 0.21, 0.06, '#f06292'); box(g, 0.06, 0.21, 0.21, '#64b5f6'); },
    bone(g) {
      const c = '#8fd3f4';
      box(g, 0.3, 0.08, 0.08, c);
      for (const x of [-0.16, 0.16]) for (const z of [-0.05, 0.05]) box(g, 0.09, 0.09, 0.09, c, x, 0, z);
    },
    duck(g) {
      box(g, 0.2, 0.14, 0.24, '#ffd93b');
      box(g, 0.13, 0.13, 0.13, '#ffd93b', 0, 0.11, 0.07);
      box(g, 0.08, 0.04, 0.07, '#ff8c1a', 0, 0.1, 0.16);
      box(g, 0.03, 0.03, 0.01, '#222222', 0.04, 0.14, 0.136);
      box(g, 0.03, 0.03, 0.01, '#222222', -0.04, 0.14, 0.136);
      box(g, 0.08, 0.06, 0.06, '#f5c400', 0, 0.05, -0.13);
    },
    rope(g) {
      for (let k = 0; k < 5; k++) box(g, 0.07, 0.07, 0.07, k % 2 ? '#f4efe6' : '#4f8fe6', -0.14 + k * 0.07, 0, 0);
      box(g, 0.1, 0.1, 0.1, '#e2453c', -0.2, 0, 0);
      box(g, 0.1, 0.1, 0.1, '#e2453c', 0.2, 0, 0);
    },
    donut(g) {
      for (const [x, z, w, d] of [[0, -0.1, 0.28, 0.08], [0, 0.1, 0.28, 0.08], [-0.1, 0, 0.08, 0.12], [0.1, 0, 0.08, 0.12]]) {
        box(g, w, 0.06, d, '#d9a066', x, -0.02, z);
        box(g, w, 0.04, d, '#f48fb1', x, 0.03, z);
      }
      box(g, 0.03, 0.02, 0.03, '#64b5f6', 0.08, 0.06, -0.1);
      box(g, 0.03, 0.02, 0.03, '#ffd54f', -0.1, 0.06, 0.05);
    },
    frisbee(g) {
      box(g, 0.34, 0.04, 0.34, '#ff7043');
      box(g, 0.38, 0.05, 0.06, '#ff5722', 0, 0, 0.16);
      box(g, 0.38, 0.05, 0.06, '#ff5722', 0, 0, -0.16);
      box(g, 0.06, 0.05, 0.38, '#ff5722', 0.16, 0, 0);
      box(g, 0.06, 0.05, 0.38, '#ff5722', -0.16, 0, 0);
      box(g, 0.12, 0.05, 0.12, '#ffd54f', 0, 0.005, 0);
    },
    stick(g) {
      box(g, 0.46, 0.06, 0.06, '#8a5a3b');
      box(g, 0.12, 0.05, 0.05, '#7a4e33', 0.08, 0.04, 0.04);
      box(g, 0.04, 0.06, 0.04, '#7cb342', -0.2, 0.05, 0);
    },
    golden(g) { box(g, 0.22, 0.22, 0.22, M.gold); box(g, 0.23, 0.04, 0.23, '#fff3c4'); },
    beachball(g) {
      box(g, 0.3, 0.3, 0.3, '#ffffff');
      box(g, 0.31, 0.31, 0.1, '#e53935');
      box(g, 0.1, 0.31, 0.31, '#1e88e5');
      box(g, 0.31, 0.1, 0.31, '#fdd835');
    },
    pinecone(g) {
      box(g, 0.14, 0.14, 0.2, '#8d5a2b');
      box(g, 0.18, 0.1, 0.12, '#a86b34', 0, 0, -0.02);
      box(g, 0.08, 0.08, 0.08, '#6d4320', 0, 0, 0.12);
    },
    plushball(g) {
      box(g, 0.22, 0.22, 0.22, '#f48fb1');
      box(g, 0.23, 0.06, 0.23, '#ce93d8');
      box(g, 0.06, 0.23, 0.23, '#81d4fa');
    },
    ufo(g) {
      box(g, 0.36, 0.04, 0.36, '#b0bec5');
      box(g, 0.2, 0.08, 0.2, M.glass, 0, 0.05, 0);
      for (const [x, z] of [[0.15, 0], [-0.15, 0], [0, 0.15], [0, -0.15]]) box(g, 0.05, 0.03, 0.05, M.greenOn, x, -0.02, z);
    },
    wand(g) {
      box(g, 0.4, 0.04, 0.04, '#f8bbd0');
      box(g, 0.1, 0.1, 0.03, M.gold, 0.22, 0, 0);
      box(g, 0.04, 0.04, 0.05, '#ffffff', 0.22, 0, 0);
    },
    crystalball(g) {
      box(g, 0.22, 0.22, 0.22, M.crystal);
      box(g, 0.12, 0.12, 0.12, '#ede7f6', 0.03, 0.03, 0.03);
    },
    snowball(g) { box(g, 0.22, 0.2, 0.22, '#f7fbff'); box(g, 0.16, 0.24, 0.16, '#ffffff'); },
    oldstick(g) {
      box(g, 0.5, 0.06, 0.06, '#6d4c41');
      box(g, 0.06, 0.06, 0.06, '#b388ff', 0.25, 0.02, 0);
      box(g, 0.1, 0.05, 0.05, '#5d4037', -0.1, 0.04, 0.04);
      box(g, 0.04, 0.04, 0.04, '#ffd54f', 0.27, 0.07, 0);
    },
  };
  function buildToy(type) {
    const g = new THREE.Group();
    (TOY_BUILD[type] || TOY_BUILD.tennis)(g);
    return g;
  }

  // ===================================================================
  // Dogs: one builder for every breed, driven by the shape in data.js
  // ===================================================================
  function coatOf(breedId, coatId) {
    const B = D.BREEDS[breedId] || D.BREEDS.retriever;
    return B.coats.find((c) => c.id === coatId) || B.coats[0];
  }

  function buildDog(breedId, coatId) {
    const B = D.BREEDS[breedId] || D.BREEDS.retriever;
    const C = coatOf(breedId, coatId);
    const S = B.shape, X = S.extras || [];
    const tW = S.torsoW, tH = S.torsoH, tL = S.torsoL;
    const root = new THREE.Group();
    const body = pivot(root);
    const bodyY = S.legH + 0.02 + tH / 2;

    // torso
    box(body, tW, tH, tL, C.body, 0, bodyY, 0);
    box(body, tW * 0.65, 0.06, tL * 0.7, C.light, 0, bodyY - tH / 2 - 0.01, 0.02);
    if (X.includes('bib')) box(body, tW * 0.72, tH * 0.75, 0.05, C.light, 0, bodyY - tH * 0.08, tL / 2 + 0.01);
    if (X.includes('fluffyRear')) {
      box(body, tW + 0.04, tH * 0.85, 0.12, C.body, 0, bodyY + 0.01, -tL / 2 - 0.03);
      box(body, tW * 0.8, tH * 0.45, 0.06, C.light, 0, bodyY - tH * 0.2, -tL / 2 - 0.1);
    }
    if (X.includes('mane')) box(body, tW + 0.1, tH + 0.1, tL * 0.45, C.body, 0, bodyY + 0.02, tL * 0.22);
    if (C.spots) {
      for (const [y, z, w] of [[0.05, 0.25, 0.1], [-0.04, 0.02, 0.12], [0.06, -0.2, 0.09], [-0.02, -0.36, 0.08]]) {
        box(body, 0.012, 0.07, w, C.spots, tW / 2 + 0.006, bodyY + y, z);
        box(body, 0.012, 0.07, w, C.spots, -tW / 2 - 0.006, bodyY - y, z + 0.08);
      }
      box(body, 0.1, 0.012, 0.09, C.spots, 0.05, bodyY + tH / 2 + 0.006, -0.1);
    }
    const collarY = bodyY + tH * 0.44;
    box(body, tW * 0.88, 0.1, 0.12, '#d93a3a', 0, collarY, tL / 2 - 0.04);
    box(body, 0.08, 0.08, 0.04, '#ffd54f', 0, collarY - 0.08, tL / 2 + 0.03);
    const collar = pivot(body, 0, collarY, tL / 2 + 0.04);

    // head
    const hW = S.headW, hH = S.headH, hD = S.headD;
    const headY = bodyY + tH * 0.69;
    const head = pivot(body, 0, headY, tL / 2 + 0.06);
    box(head, hW, hH, hD, C.body, 0, 0, 0);
    if (X.includes('mask')) {
      box(head, hW + 0.01, hH * 0.45, hD * 0.6, C.light, 0, -hH * 0.28, hD * 0.21);
      box(head, 0.06, 0.04, 0.02, C.light, -hW * 0.25, hH * 0.33, hD / 2 + 0.005);
      box(head, 0.06, 0.04, 0.02, C.light, hW * 0.25, hH * 0.33, hD / 2 + 0.005);
    }
    if (X.includes('blaze')) box(head, 0.07, hH * 0.55, 0.02, C.light, 0, hH * 0.08, hD / 2 + 0.004);
    if (C.accent) {
      box(head, 0.05, 0.04, 0.02, C.accent, -hW * 0.25, hH * 0.32, hD / 2 + 0.006);
      box(head, 0.05, 0.04, 0.02, C.accent, hW * 0.25, hH * 0.32, hD / 2 + 0.006);
    }
    if (X.includes('topknot')) {
      box(head, hW * 0.86, 0.16, hD * 0.8, C.light, 0, hH / 2 + 0.06, -0.02);
      box(head, hW * 0.6, 0.08, hD * 0.6, C.light, 0, hH / 2 + 0.17, -0.02);
    }
    const muzY = -hH * 0.22;
    box(head, S.muzW, S.muzH, S.muzD, C.light, 0, muzY, hD / 2 + S.muzD / 2 - 0.02);
    box(head, 0.09, 0.07, 0.05, '#1a1a1a', 0, muzY + S.muzH * 0.33, hD / 2 + S.muzD - 0.01);
    const ex = hW * 0.25, ey = hH * 0.15, ez = hD / 2 + 0.002;
    for (const s of [-1, 1]) {
      if (S.eyes) {
        box(head, 0.07, 0.07, 0.02, S.eyes, s * ex, ey, ez);
        box(head, 0.03, 0.04, 0.01, '#1a1a1a', s * ex, ey, ez + 0.012);
      } else {
        box(head, 0.06, 0.07, 0.02, '#1a1a1a', s * ex, ey, ez);
      }
      box(head, 0.02, 0.02, 0.01, '#ffffff', s * ex + 0.015, ey + 0.02, ez + 0.014);
    }
    // eyelids: hinge at the top of each eye, scaled down to nothing while the eye is open
    const lids = [-1, 1].map((s) => {
      const p = pivot(head, s * ex, ey + 0.045, ez + 0.02);
      box(p, 0.085, 0.09, 0.012, C.body, 0, -0.045, 0);
      p.scale.y = 0.001;
      p.visible = false;
      return p;
    });
    const mkEar = (side) => {
      let p;
      switch (S.ears) {
        case 'upright':
          p = pivot(head, side * hW * 0.3, hH / 2 - 0.02, -0.03);
          box(p, S.earW, S.earLen, 0.06, C.body, 0, S.earLen / 2, 0);
          box(p, S.earW * 0.55, S.earLen * 0.65, 0.02, '#f2b5b5', 0, S.earLen * 0.42, 0.035);
          break;
        case 'pointed':
          p = pivot(head, side * hW * 0.3, hH / 2 - 0.02, -0.03);
          box(p, S.earW, S.earLen * 0.65, 0.06, C.body, 0, S.earLen * 0.32, 0);
          box(p, S.earW * 0.55, S.earLen * 0.45, 0.06, C.body, 0, S.earLen * 0.8, 0);
          box(p, S.earW * 0.5, S.earLen * 0.5, 0.02, C.light, 0, S.earLen * 0.35, 0.035);
          break;
        case 'fluffy':
          p = pivot(head, side * (hW / 2 + 0.02), hH * 0.3, -0.02);
          box(p, 0.11, S.earLen, 0.15, C.body, 0, -S.earLen * 0.42, 0);
          break;
        case 'long':
          p = pivot(head, side * hW / 2, hH * 0.35, -0.02);
          box(p, 0.06, S.earLen, 0.14, C.dark, side * 0.01, -S.earLen * 0.42, 0);
          break;
        default:
          p = pivot(head, side * hW * 0.47, hH * 0.44, -0.02);
          box(p, 0.08, S.earLen, 0.15, C.dark, side * 0.02, -S.earLen * 0.41, 0);
      }
      return p;
    };
    const earL = mkEar(-1), earR = mkEar(1);
    // the lower jaw hides inside the muzzle when closed and swings down to pant, bark or yawn
    const jaw = pivot(head, 0, muzY - S.muzH / 2 + 0.025, hD / 2 - 0.02);
    box(jaw, S.muzW * 0.86, 0.045, S.muzD * 0.92, C.light, 0, 0, S.muzD * 0.46);
    box(jaw, S.muzW * 0.6, 0.012, S.muzD * 0.6, '#b0505e', 0, 0.026, S.muzD * 0.5);
    const tongue = box(jaw, 0.08, 0.02, 0.1, '#f07f8f', 0, -0.025, S.muzD * 0.55 + 0.02);
    tongue.visible = false;
    const mouth = pivot(head, 0, muzY - S.muzH * 0.45, hD / 2 + S.muzD + 0.02);

    // legs
    // legs: a hip and a knee each, so steps lift the paws and sitting folds the legs
    const legs = [], knees = [];
    const lx = tW / 2 - S.legW / 2 - 0.02, lz = tL / 2 - 0.12;
    const up = S.legH * 0.52, lo = S.legH - up;
    for (const [x, z] of [[-lx, lz], [lx, lz], [-lx, -lz], [lx, -lz]]) {
      const p = pivot(body, x, S.legH + 0.04, z);
      box(p, S.legW, up + 0.02, S.legW, C.body, 0, -up / 2 + 0.01, 0);
      const kn = pivot(p, 0, -up + 0.01, 0);
      box(kn, S.legW * 0.94, lo + 0.01, S.legW * 0.94, C.body, 0, -lo / 2, 0);
      if (X.includes('pompaws')) box(kn, 0.15, 0.12, 0.15, C.body, 0, -lo + 0.03, 0.005);
      else box(kn, S.legW + 0.01, 0.06, S.legW + 0.03, C.light, 0, -lo - 0.01, 0.01);
      legs.push(p);
      knees.push(kn);
    }

    // tail
    const tail = pivot(body, 0, bodyY + tH * 0.31, -tL / 2);
    let tailUp = 0.75, tailDown = 0.1, wagAxis = 'y', tailTip = null;
    switch (S.tail) {
      case 'stub':
        box(tail, 0.1, 0.09, 0.08, C.body, 0, 0, -0.03);
        tailUp = 0.5; tailDown = 0;
        break;
      case 'thin': {
        box(tail, 0.05, 0.05, 0.17, C.body, 0, 0, -0.08);
        tailTip = pivot(tail, 0, 0, -0.16);
        box(tailTip, 0.05, 0.05, 0.15, C.body, 0, 0, -0.07);
        box(tailTip, 0.05, 0.05, 0.08, C.dark, 0, 0, -0.17);
        tailUp = 0.45; tailDown = 0.05;
        break;
      }
      case 'curl':
        box(tail, 0.11, 0.24, 0.11, C.body, 0, 0.12, -0.02);
        box(tail, 0.11, 0.11, 0.2, C.light, 0, 0.25, 0.06);
        tailUp = -0.15; tailDown = -1.2; wagAxis = 'z';
        break;
      case 'pom':
        box(tail, 0.05, 0.2, 0.05, C.body, 0, 0.1, 0);
        box(tail, 0.15, 0.15, 0.15, C.body, 0, 0.24, 0);
        tailUp = -0.35; tailDown = -1.25; wagAxis = 'z';
        break;
      default:
        box(tail, 0.08, 0.08, 0.13, C.body, 0, 0, -0.06);
        tailTip = pivot(tail, 0, 0, -0.12);
        box(tailTip, 0.08, 0.08, 0.1, C.body, 0, 0, -0.04);
        box(tailTip, 0.09, 0.09, 0.1, C.dark, 0, 0, -0.13);
    }
    tail.rotation.x = tailUp;

    // dirt patches (shown when the dog gets dirty)
    const patches = [];
    const sx = tW / 2 + 0.007, sy = tH / 2 + 0.007;
    for (const [x, y, z, top] of [[sx, 0.05, 0.1, 0], [-sx, -0.04, -0.15, 0], [0, sy, -0.05, 1], [sx, -0.06, -0.24, 0], [-sx, 0.07, 0.2, 0], [0.06, sy, 0.18, 1]]) {
      const m = top ? box(body, 0.12, 0.012, 0.1, M.mud, x, bodyY + y, z) : box(body, 0.012, 0.09, 0.12, M.mud, x, bodyY + y, z);
      m.visible = false;
      patches.push(m);
    }
    for (const leg of knees) {
      const m = box(leg, S.legW + 0.025, 0.07, S.legW + 0.045, M.mud, 0, -lo + 0.04, 0.01);
      m.visible = false;
      patches.push(m);
    }

    root.add(blob(tW * 1.65, tL * 1.75));
    const dims = { hW, hH, hD, tW, tH, tL, bodyY, collarY, headTop: hH / 2 + (X.includes('topknot') ? 0.21 : 0), eyeY: ey, ears: S.ears };
    return { root, body, head, earL, earR, legs, knees, tail, tailTip, tongue, jaw, lids, mouth, collar, patches, dims,
      headBaseY: headY, tailUp, tailDown, wagAxis, earFlap: (S.ears === 'upright' || S.ears === 'pointed') ? 0.25 : 1, scale: S.scale };
  }

  // Accessories: returns the groups it added so they can be removed again
  function buildAccessory(id, dog) {
    const A = D.ACCESSORIES[id];
    if (!A) return [];
    const { hW, hH, hD, tW, tH, tL, bodyY, collarY, headTop, eyeY } = dog.dims;
    const onHead = new THREE.Group(), onBody = new THREE.Group();
    const c = A.color || '#ffffff';
    const cm = A.gold ? M.gold : c;
    const fz = tL / 2;
    switch (A.model) {
      case 'cbandana': {
        // your own design from the sewing table: a triangle of 16 patches (rows of 7, 5, 3, 1)
        const G = A.grid || [];
        box(onBody, tW * 0.92, 0.1, 0.14, G[0] || c, 0, collarY, fz - 0.04);
        const rows = [7, 5, 3, 1], cw = 0.034;
        let k = 0;
        rows.forEach((n, r) => { for (let i = 0; i < n; i++) box(onBody, cw, 0.055, 0.03, G[k++] || c, (i - (n - 1) / 2) * cw, collarY - 0.04 - r * 0.055, fz + 0.045); });
        break;
      }
      case 'bandana':
        box(onBody, tW * 0.92, 0.1, 0.14, c, 0, collarY, fz - 0.04);
        box(onBody, 0.22, 0.13, 0.04, c, 0, collarY - 0.1, fz + 0.04);
        box(onBody, 0.1, 0.07, 0.04, c, 0, collarY - 0.19, fz + 0.05);
        box(onBody, 0.03, 0.03, 0.01, '#ffffff', 0.05, collarY - 0.08, fz + 0.065);
        break;
      case 'bowtie':
        box(onBody, 0.12, 0.1, 0.05, c, -0.07, collarY - 0.05, fz + 0.06);
        box(onBody, 0.12, 0.1, 0.05, c, 0.07, collarY - 0.05, fz + 0.06);
        box(onBody, 0.05, 0.06, 0.06, '#5b3fb0', 0, collarY - 0.05, fz + 0.065);
        break;
      case 'collar':
        box(onBody, tW * 0.92, 0.11, 0.14, cm, 0, collarY, fz - 0.04);
        box(onBody, 0.09, 0.09, 0.03, A.gold ? '#fff3c4' : '#ffffff', 0, collarY - 0.09, fz + 0.04);
        break;
      case 'scarf':
        box(onBody, tW * 0.95, 0.13, 0.16, c, 0, collarY, fz - 0.04);
        box(onBody, 0.09, 0.24, 0.04, c, tW * 0.3, collarY - 0.14, fz + 0.04);
        box(onBody, 0.09, 0.03, 0.045, '#ffffff', tW * 0.3, collarY - 0.2, fz + 0.04);
        break;
      case 'raincoat':
        box(onBody, tW + 0.05, tH * 0.7, tL * 0.82, c, 0, bodyY + tH * 0.2, -0.02);
        box(onBody, tW + 0.06, 0.04, tL * 0.84, '#e0b800', 0, bodyY - tH * 0.15, -0.02);
        break;
      case 'partyhat':
        box(onHead, 0.2, 0.08, 0.2, c, 0, headTop + 0.04, -0.02);
        box(onHead, 0.14, 0.08, 0.14, '#ffd54f', 0, headTop + 0.12, -0.02);
        box(onHead, 0.08, 0.08, 0.08, c, 0, headTop + 0.2, -0.02);
        box(onHead, 0.06, 0.06, 0.06, '#ffffff', 0, headTop + 0.27, -0.02);
        break;
      case 'beanie':
        box(onHead, hW * 0.96, 0.12, hD * 0.9, c, 0, headTop + 0.04, -0.02);
        box(onHead, hW + 0.02, 0.05, hD * 0.92, '#ffffff', 0, headTop - 0.01, -0.02);
        box(onHead, 0.09, 0.09, 0.09, '#ffffff', 0, headTop + 0.13, -0.02);
        break;
      case 'flowercrown': {
        const cols = ['#f06292', '#ffd54f', '#ba68c8', '#ff8a65', '#64b5f6', '#ffffff'];
        box(onHead, hW * 0.9, 0.03, hD * 0.8, '#66bb6a', 0, headTop + 0.01, -0.02);
        [[-0.4, 0.35], [0, 0.42], [0.4, 0.35], [-0.42, -0.1], [0.42, -0.1], [0, -0.38]].forEach(([x, z], k) => box(onHead, 0.07, 0.06, 0.07, cols[k], x * hW, headTop + 0.04, z * hD));
        break;
      }
      case 'gradcap':
        box(onHead, hW * 0.8, 0.08, hD * 0.8, '#222222', 0, headTop + 0.04, -0.02);
        box(onHead, 0.42, 0.025, 0.42, '#222222', 0, headTop + 0.095, -0.02);
        box(onHead, 0.02, 0.12, 0.02, '#ffd54f', 0.17, headTop + 0.04, 0.17);
        break;
      case 'crown':
        for (const [x, z, w, d] of [[0, hD * 0.32, hW * 0.7, 0.04], [0, -hD * 0.32, hW * 0.7, 0.04], [hW * 0.33, 0, 0.04, hD * 0.66], [-hW * 0.33, 0, 0.04, hD * 0.66]]) box(onHead, w, 0.07, d, M.gold, x, headTop + 0.035, z - 0.02);
        for (const [x, z] of [[0, hD * 0.32], [hW * 0.25, hD * 0.32], [-hW * 0.25, hD * 0.32], [hW * 0.33, 0], [-hW * 0.33, 0]]) box(onHead, 0.04, 0.06, 0.04, M.gold, x, headTop + 0.1, z - 0.02);
        box(onHead, 0.04, 0.04, 0.02, '#e53935', 0, headTop + 0.04, hD * 0.32 + 0.0);
        break;
      case 'rainhat':
        box(onHead, hW + 0.16, 0.03, hD + 0.16, c, 0, headTop + 0.02, -0.02);
        box(onHead, hW * 0.8, 0.1, hD * 0.8, c, 0, headTop + 0.08, -0.02);
        break;
      case 'sunglasses': {
        const ex = hW * 0.25, z = hD / 2 + 0.02;
        box(onHead, 0.11, 0.07, 0.02, c, -ex, eyeY, z);
        box(onHead, 0.11, 0.07, 0.02, c, ex, eyeY, z);
        box(onHead, 0.08, 0.02, 0.02, c, 0, eyeY + 0.02, z);
        box(onHead, 0.02, 0.02, hD * 0.5, c, -hW / 2 - 0.005, eyeY + 0.02, hD * 0.2);
        box(onHead, 0.02, 0.02, hD * 0.5, c, hW / 2 + 0.005, eyeY + 0.02, hD * 0.2);
        break;
      }
      case 'beret':
        box(onHead, hW * 0.95, 0.07, hD * 0.9, cm, 0.03, headTop + 0.03, -0.03);
        box(onHead, hW * 0.7, 0.05, hD * 0.6, cm, 0.05, headTop + 0.08, -0.03);
        box(onHead, 0.03, 0.05, 0.03, A.gold ? '#fff3c4' : '#222222', 0.05, headTop + 0.12, -0.03);
        break;
      case 'pearls':
        for (let k = 0; k < 7; k++) {
          const a = (k / 6 - 0.5) * 2.2;
          box(onBody, 0.06, 0.06, 0.06, '#fbf7ef', Math.sin(a) * tW * 0.5, collarY - 0.04 - Math.cos(a) * 0.05, fz + 0.02 + Math.cos(a) * 0.04);
        }
        break;
      case 'headlamp':
        box(onHead, hW + 0.02, 0.06, hD + 0.02, c, 0, headTop - 0.06, -0.01);
        box(onHead, 0.12, 0.1, 0.06, '#424242', 0, headTop - 0.04, hD / 2 + 0.03);
        box(onHead, 0.08, 0.07, 0.02, M.lamp, 0, headTop - 0.04, hD / 2 + 0.065);
        break;
      case 'sunhat':
        box(onHead, hW + 0.28, 0.03, hD + 0.28, c, 0, headTop + 0.02, -0.02);
        box(onHead, hW * 0.75, 0.12, hD * 0.75, c, 0, headTop + 0.09, -0.02);
        box(onHead, hW * 0.77, 0.04, hD * 0.77, '#e57373', 0, headTop + 0.05, -0.02);
        break;
      case 'alpinehat':
        box(onHead, hW + 0.1, 0.03, hD + 0.08, c, 0, headTop + 0.02, -0.02);
        box(onHead, hW * 0.7, 0.13, hD * 0.6, c, 0, headTop + 0.1, -0.02);
        box(onHead, hW * 0.72, 0.03, hD * 0.62, '#795548', 0, headTop + 0.05, -0.02);
        box(onHead, 0.02, 0.16, 0.02, '#f5f5f5', hW * 0.3, headTop + 0.15, -0.06);
        box(onHead, 0.02, 0.1, 0.03, '#9e9e9e', hW * 0.3, headTop + 0.22, -0.08);
        break;
      case 'vest':
        box(onBody, tW + 0.04, tH * 0.65, tL * 0.55, c, 0, bodyY + tH * 0.22, fz * 0.25);
        box(onBody, tW + 0.05, 0.04, tL * 0.56, '#e0e0e0', 0, bodyY + tH * 0.1, fz * 0.25);
        box(onBody, tW + 0.05, 0.04, tL * 0.56, '#e0e0e0', 0, bodyY + tH * 0.32, fz * 0.25);
        break;
      case 'cape':
        box(onBody, tW + 0.06, 0.03, tL * 0.75, c, 0, bodyY + tH / 2 + 0.02, -0.06);
        box(onBody, tW + 0.08, tH * 0.55, 0.03, c, 0, bodyY + tH * 0.2, -tL * 0.44);
        box(onBody, 0.12, 0.08, 0.04, '#ffd54f', 0, collarY, fz - 0.02);
        break;
      case 'wreath': {
        box(onHead, hW * 0.92, 0.04, hD * 0.82, c, 0, headTop + 0.01, -0.02);
        [[-0.42, 0.3], [0, 0.42], [0.42, 0.3], [-0.44, -0.15], [0.44, -0.15]].forEach(([x, z], k) => box(onHead, 0.07, 0.05, 0.07, k % 2 ? '#ffffff' : '#7cb342', x * hW, headTop + 0.04, z * hD));
        break;
      }
      case 'antlers':
        for (const s of [-1, 1]) {
          box(onHead, 0.04, 0.16, 0.04, '#8d6e63', s * hW * 0.28, headTop + 0.08, -0.04);
          box(onHead, 0.12, 0.04, 0.04, '#8d6e63', s * (hW * 0.28 + 0.05), headTop + 0.15, -0.04);
          box(onHead, 0.04, 0.09, 0.04, '#8d6e63', s * (hW * 0.28 + 0.1), headTop + 0.2, -0.04);
          box(onHead, 0.04, 0.07, 0.04, '#8d6e63', s * hW * 0.28, headTop + 0.2, -0.04);
        }
        break;
      case 'pirate':
        box(onHead, hW + 0.12, 0.12, hD * 0.6, '#212121', 0, headTop + 0.06, -0.02);
        box(onHead, hW + 0.2, 0.05, 0.08, '#212121', 0, headTop + 0.13, -0.02);
        box(onHead, 0.08, 0.07, 0.02, '#ffffff', 0, headTop + 0.07, hD * 0.3 + 0.0);
        box(onHead, hW + 0.13, 0.025, hD * 0.62, '#ffd54f', 0, headTop + 0.005, -0.02);
        break;
      case 'bell':
        box(onBody, tW * 0.92, 0.1, 0.14, c, 0, collarY, fz - 0.04);
        box(onBody, 0.12, 0.12, 0.1, M.gold, 0, collarY - 0.12, fz + 0.03);
        box(onBody, 0.08, 0.04, 0.08, M.gold, 0, collarY - 0.05, fz + 0.03);
        break;
      case 'wizard':
        box(onHead, hW + 0.12, 0.03, hD + 0.1, c, 0, headTop + 0.015, -0.02);
        box(onHead, hW * 0.7, 0.1, hD * 0.7, c, 0, headTop + 0.08, -0.02);
        box(onHead, hW * 0.45, 0.1, hD * 0.45, c, 0.02, headTop + 0.17, -0.04);
        box(onHead, 0.08, 0.1, 0.08, c, 0.05, headTop + 0.26, -0.07);
        box(onHead, 0.05, 0.05, 0.02, '#ffd54f', 0, headTop + 0.1, hD * 0.35);
        break;
      case 'rosette':
        box(onBody, tW * 0.92, 0.1, 0.14, '#1565c0', 0, collarY, fz - 0.04);
        box(onBody, 0.18, 0.18, 0.03, c, 0, collarY - 0.1, fz + 0.05);
        box(onBody, 0.09, 0.09, 0.035, '#ffd54f', 0, collarY - 0.1, fz + 0.06);
        box(onBody, 0.05, 0.12, 0.03, c, -0.04, collarY - 0.24, fz + 0.05);
        box(onBody, 0.05, 0.12, 0.03, c, 0.04, collarY - 0.24, fz + 0.05);
        break;
      case 'coat':
        box(onBody, tW + 0.06, tH * 0.75, tL * 0.84, c, 0, bodyY + tH * 0.18, -0.02);
        box(onBody, tW + 0.08, 0.06, tL * 0.86, '#fafafa', 0, bodyY - tH * 0.2, -0.02);
        box(onBody, tW * 0.95, 0.12, 0.16, '#fafafa', 0, collarY, fz - 0.04);
        for (const z of [-0.12, 0.08]) box(onBody, 0.05, 0.05, 0.04, '#ffd54f', 0, bodyY + tH * 0.5 + 0.03, z);
        break;
      case 'santa':
        box(onHead, hW + 0.04, 0.08, hD + 0.02, '#fafafa', 0, headTop + 0.02, -0.02);
        box(onHead, hW * 0.8, 0.12, hD * 0.75, c, 0, headTop + 0.12, -0.03);
        box(onHead, hW * 0.5, 0.1, hD * 0.45, c, 0.04, headTop + 0.22, -0.06);
        box(onHead, 0.1, 0.1, 0.1, c, 0.1, headTop + 0.28, -0.1);
        box(onHead, 0.09, 0.09, 0.09, '#fafafa', 0.16, headTop + 0.24, -0.12);
        break;
      case 'jester':
        box(onHead, hW * 0.9, 0.08, hD * 0.85, '#7b1fa2', 0, headTop + 0.04, -0.02);
        for (const [sx, col] of [[-1, '#7b1fa2'], [1, '#fbc02d']]) {
          box(onHead, 0.08, 0.16, 0.08, col, sx * hW * 0.32, headTop + 0.14, -0.02);
          box(onHead, 0.07, 0.07, 0.07, col, sx * hW * 0.48, headTop + 0.24, -0.02);
          box(onHead, 0.06, 0.06, 0.06, M.gold, sx * hW * 0.58, headTop + 0.2, -0.02);
        }
        box(onHead, 0.08, 0.14, 0.08, '#e53935', 0, headTop + 0.15, -0.02);
        box(onHead, 0.06, 0.06, 0.06, M.gold, 0, headTop + 0.25, -0.02);
        break;
      case 'wings':
        for (const sx of [-1, 1]) {
          box(onBody, 0.04, 0.3, 0.26, c, sx * (tW / 2 + 0.06), bodyY + tH * 0.65, -0.02);
          box(onBody, 0.04, 0.2, 0.18, '#f3e5f5', sx * (tW / 2 + 0.1), bodyY + tH * 0.85, -0.12);
          box(onBody, 0.035, 0.08, 0.08, '#ffffff', sx * (tW / 2 + 0.07), bodyY + tH * 0.7, 0.04);
        }
        break;
      case 'spacesuit':
        box(onBody, tW + 0.06, tH + 0.04, tL * 0.86, '#eceff1', 0, bodyY, -0.02);
        box(onBody, tW * 0.5, tH * 0.5, 0.12, '#90a4ae', 0, bodyY + tH * 0.45, -tL * 0.45);
        box(onBody, 0.12, 0.08, 0.04, '#ef5350', -tW * 0.22, bodyY + tH * 0.2, tL * 0.43);
        box(onBody, 0.08, 0.08, 0.04, '#42a5f5', tW * 0.2, bodyY + tH * 0.2, tL * 0.43);
        break;
      case 'helmet': {
        const g2 = new THREE.MeshLambertMaterial({ color: '#cfe8ff', transparent: true, opacity: 0.35, depthWrite: false });
        box(onHead, hW + 0.18, hH + 0.18, hD + 0.2, g2, 0, 0, 0.02);
        box(onHead, hW + 0.2, 0.06, hD + 0.22, '#eceff1', 0, -hH / 2 - 0.08, 0.02);
        box(onHead, 0.04, 0.12, 0.04, '#b0bec5', hW / 2 + 0.06, headTop + 0.06, -0.06);
        break;
      }
      case 'tiara':
        box(onHead, hW * 0.8, 0.04, 0.04, M.gold, 0, headTop + 0.02, hD * 0.25);
        for (const [x, h] of [[-0.1, 0.08], [0, 0.13], [0.1, 0.08]]) box(onHead, 0.05, h, 0.04, M.crystal, x, headTop + 0.04 + h / 2, hD * 0.25);
        break;
      case 'earmuffs':
        box(onHead, hW + 0.04, 0.04, 0.05, '#9e9e9e', 0, headTop + 0.02, -0.02);
        for (const sx of [-1, 1]) box(onHead, 0.09, 0.14, 0.14, c, sx * (hW / 2 + 0.04), headTop - 0.06, -0.02);
        break;
      case 'balloon':
        box(onHead, 0.02, 0.4, 0.02, '#eeeeee', 0.08, headTop + 0.2, -0.05);
        box(onHead, 0.2, 0.24, 0.2, c, 0.08, headTop + 0.5, -0.05);
        box(onHead, 0.14, 0.06, 0.14, c, 0.08, headTop + 0.36, -0.05);
        box(onHead, 0.05, 0.05, 0.02, '#ffffff', 0.04, headTop + 0.56, 0.06);
        break;
      case 'halo':
        for (const [x, z, w, d] of [[0, 0.12, 0.26, 0.04], [0, -0.12, 0.26, 0.04], [0.12, 0, 0.04, 0.26], [-0.12, 0, 0.04, 0.26]]) box(onHead, w, 0.04, d, M.gold, x, headTop + 0.18, z - 0.02);
        break;
      case 'antenna':
        for (const sx of [-1, 1]) {
          box(onHead, 0.03, 0.2, 0.03, '#424242', sx * hW * 0.25, headTop + 0.1, -0.02);
          box(onHead, 0.08, 0.08, 0.08, c, sx * hW * 0.25, headTop + 0.23, -0.02);
        }
        break;
      case 'sash':
        for (let k = 0; k < 5; k++) box(onBody, tW + 0.05, 0.08, 0.09, c, 0, bodyY + tH * 0.4 - k * 0.07, fz * 0.6 - k * 0.1);
        box(onBody, 0.1, 0.1, 0.03, '#ffd54f', tW / 2 + 0.03, bodyY + tH * 0.2, fz * 0.4);
        break;
      default: break;
    }
    dog.head.add(onHead);
    dog.body.add(onBody);
    return [onHead, onBody];
  }

  // Garden ground and garden clutter
  let grassMat = null;
  function gardenFloorMaterial() {
    if (grassMat) return grassMat;
    const c = document.createElement('canvas');
    c.width = c.height = 32;
    drawPattern(c.getContext('2d'), { pattern: 'carpet', c1: '#8fcb6f', c2: '#7dbb5f' }, 32);
    const t = new THREE.CanvasTexture(c);
    t.magFilter = THREE.NearestFilter;
    t.minFilter = THREE.NearestFilter;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(D.CONFIG.CHUNK / 2, D.CONFIG.CHUNK / 2);
    grassMat = new THREE.MeshLambertMaterial({ map: t });
    return grassMat;
  }
  function buildHole() {
    const g = new THREE.Group();
    box(g, 0.5, 0.02, 0.5, '#4a3424', 0, 0.012, 0);
    box(g, 0.14, 0.06, 0.14, '#6b4a2b', 0.3, 0.03, 0.1);
    box(g, 0.1, 0.05, 0.1, '#6b4a2b', -0.26, 0.025, -0.2);
    return g;
  }

  // Little pixel-art faces for the status bubbles and pickers
  const portraitCache = new Map();
  function portraitURL(breedId, coatId) {
    const key = breedId + '|' + coatId;
    if (portraitCache.has(key)) return portraitCache.get(key);
    const B = D.BREEDS[breedId] || D.BREEDS.retriever;
    const C = coatOf(breedId, coatId);
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const x = c.getContext('2d');
    const px = (col, X, Y, w = 1, h = 1) => { x.fillStyle = col; x.fillRect(X * 4, Y * 4, w * 4, h * 4); };
    let eyeY = 6, noseY = 9;
    const kind = B.shape.ears;
    if (kind === 'upright') { // corgi
      px(C.body, 2, 1, 3, 4); px(C.body, 11, 1, 3, 4); px('#f2b5b5', 3, 2, 1, 2); px('#f2b5b5', 12, 2, 1, 2);
      px(C.body, 4, 4, 8, 1); px(C.body, 3, 5, 10, 9);
      px(C.light, 7, 4, 2, 5); px(C.light, 5, 10, 6, 4);
      eyeY = 7; noseY = 10;
    } else if (kind === 'pointed') { // husky
      px(C.body, 3, 1, 3, 3); px(C.body, 4, 0, 1, 1); px(C.body, 10, 1, 3, 3); px(C.body, 11, 0, 1, 1);
      px(C.light, 4, 2, 1, 2); px(C.light, 11, 2, 1, 2);
      px(C.body, 3, 4, 10, 10);
      px(C.light, 3, 9, 10, 5); px(C.light, 7, 4, 2, 4); px(C.light, 5, 5, 2, 1); px(C.light, 9, 5, 2, 1);
      eyeY = 7; noseY = 10;
    } else if (kind === 'fluffy') { // poodle
      px(C.light, 4, 0, 8, 1); px(C.light, 3, 1, 10, 4);
      px(C.body, 4, 5, 8, 9); px(C.body, 1, 5, 3, 8); px(C.body, 12, 5, 3, 8); px(C.body, 2, 13, 2, 1); px(C.body, 12, 13, 2, 1);
      px(C.light, 6, 10, 4, 4);
      eyeY = 7; noseY = 10;
    } else if (kind === 'long') { // dachshund
      px(C.body, 5, 2, 6, 1); px(C.body, 4, 3, 8, 11);
      px(C.dark, 1, 4, 3, 10); px(C.dark, 12, 4, 3, 10);
      px(C.light, 5, 10, 6, 4);
    } else { // retriever
      px(C.body, 4, 3, 8, 1); px(C.body, 3, 4, 10, 10);
      px(C.dark, 1, 3, 3, 8); px(C.dark, 12, 3, 3, 8); px(C.dark, 2, 11, 2, 1); px(C.dark, 12, 11, 2, 1);
      px(C.light, 5, 9, 6, 5);
    }
    if (C.accent) { px(C.accent, 5, eyeY - 1, 2, 1); px(C.accent, 9, eyeY - 1, 2, 1); }
    const eye = B.shape.eyes || '#1a1a1a';
    px(eye, 5, eyeY, 2, 2); px(eye, 9, eyeY, 2, 2);
    if (B.shape.eyes) { px('#1a1a1a', 6, eyeY + 1); px('#1a1a1a', 10, eyeY + 1); }
    px('#ffffff', 5, eyeY); px('#ffffff', 9, eyeY);
    px('#1a1a1a', 7, noseY, 2, 2);
    px('#f07f8f', 7, noseY + 3, 2, 1);
    const url = c.toDataURL();
    portraitCache.set(key, url);
    return url;
  }

  // a little pixel face for a neighbor (hair, skin and shirt from their look; the hair style follows their name)
  function personPortraitURL(info) {
    const key = 'p|' + info.owner + '|' + info.shirt + '|' + info.hair;
    if (portraitCache.has(key)) return portraitCache.get(key);
    let h = 0;
    for (const ch of String(info.owner)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    const skins = ['#f1c8a0', '#e0ac7e', '#c68a5c', '#8d5a3b', '#f6d5b8'];
    const skin = info.skin || skins[h % skins.length], hair = info.hair || '#5a3a22', shirt = info.shirt || '#5b7cfa';
    const style = h % 3;
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const x = c.getContext('2d');
    const px = (col, X, Y, w = 1, hh = 1) => { x.fillStyle = col; x.fillRect(X * 4, Y * 4, w * 4, hh * 4); };
    if (style === 1) px(hair, 3, 4, 10, 9);
    px(shirt, 2, 13, 12, 3); px(shirt, 3, 12, 10, 1);
    px(skin, 6, 11, 4, 2);
    px(skin, 4, 3, 8, 9);
    px(hair, 4, 1, 8, 3); px(hair, 3, 2, 10, 2); px(hair, 3, 4, 1, style === 2 ? 2 : 4); px(hair, 12, 4, 1, style === 2 ? 2 : 4);
    if (style === 0) px(hair, 4, 4, 3, 1);
    if (style === 2) { px(hair, 5, 0, 6, 1); }
    px('#1a1a1a', 6, 7, 1, 2); px('#1a1a1a', 9, 7, 1, 2);
    px('#ffffff', 6, 7); px('#ffffff', 9, 7);
    px('#f29a9a', 5, 9); px('#f29a9a', 10, 9);
    px('#b5524f', 7, 10, 2, 1);
    const url = c.toDataURL();
    portraitCache.set(key, url);
    return url;
  }

  // ===================================================================
  // Player
  // ===================================================================
  // look: { body: 'a'|'b', hair: 0-3, skin, hairColor, fav, outfit: { top, bottom, hat, face, neck, back } }
  // Old style looks ({ shirt, pants, hair: color }) still work for neighbors and shopkeepers.
  function normLook(look) {
    if (look.outfit || look.body) return look;
    return { body: 'a', hair: 0, skin: look.skin || '#f1c8a0', hairColor: look.hair || '#5a3a22', fav: look.shirt || '#5b7cfa', pants: look.pants, outfit: { top: 'tee', bottom: 'jeans' } };
  }
  function buildPlayer(look = {}) {
    const L = normLook(look);
    const O = D.OUTFITS || {};
    const fit = (slot) => { const id = (L.outfit || {})[slot]; return id && O[id] ? O[id] : null; };
    const colorOf = (it, fallback) => (it && it.color) || fallback;
    const B = L.body === 'b';
    const skin = L.skin || '#f1c8a0', hairC = L.hairColor || '#5a3a22', fav = L.fav || '#5b7cfa', shoe = '#2a2a2a';
    const top = fit('top') || O.tee || { model: 'tee' }, bot = fit('bottom') || O.jeans || { model: 'pants' };
    const topC = colorOf(top, fav), topC2 = top.color2 || '#ffffff';
    const botC = (bot === O.jeans && L.pants) ? L.pants : colorOf(bot, '#3a4a6b'), botC2 = bot.color2 || '#f2f2f2';
    // proportions for the two body types
    const P = B
      ? { tw: 0.34, th: 0.34, ty: 0.8, hipW: 0.37, legX: 0.095, legW: 0.14, armX: 0.24, armW: 0.11, head: 0.35 }
      : { tw: 0.42, th: 0.46, ty: 0.73, hipW: 0.42, legX: 0.11, legW: 0.16, armX: 0.28, armW: 0.13, head: 0.36 };
    const root = new THREE.Group();
    const body = pivot(root);
    // legs and bottoms
    const legL = pivot(body, -P.legX, 0.5, 0), legR = pivot(body, P.legX, 0.5, 0);
    const shortLegs = bot.model === 'shorts' || bot.model === 'skirt';
    for (const l of [legL, legR]) {
      if (shortLegs) { box(l, P.legW, 0.16, 0.18, bot.model === 'skirt' ? skin : botC, 0, -0.08, 0); box(l, P.legW - 0.01, 0.26, 0.17, skin, 0, -0.29, 0); }
      else {
        box(l, P.legW, 0.42, 0.18, botC, 0, -0.21, 0);
        if (bot.model === 'checkpants') for (const y of [-0.08, -0.24, -0.38]) box(l, P.legW + 0.01, 0.06, 0.19, botC2, 0, y, 0);
        if (bot.stripes) ['#f5c542', '#3fbf7f', '#5b7cfa'].forEach((c, k) => box(l, P.legW + 0.01, 0.05, 0.19, c, 0, -0.1 - k * 0.1, 0));
        if (bot.model === 'cargo') box(l, 0.04, 0.1, 0.12, '#56633a', (l === legL ? -1 : 1) * (P.legW / 2 + 0.01), -0.2, 0.02);
      }
      box(l, P.legW + 0.01, 0.08, 0.24, shoe, 0, -0.46, 0.03);
    }
    // torso (body B has a narrower chest and a hip block)
    const tCol = top.model === 'tux' ? '#24242e' : topC;
    box(body, P.tw, P.th, 0.24, tCol, 0, P.ty, 0);
    if (B) box(body, P.hipW, 0.14, 0.24, bot.model === 'skirt' ? botC : botC, 0, 0.56, 0);
    else box(body, P.hipW + 0.005, 0.1, 0.245, botC, 0, 0.53, 0);
    const front = 0.125, chestY = P.ty, tw = P.tw;
    switch (top.model) {
      case 'stripes': for (let k = 0; k < 3; k++) box(body, tw + 0.01, 0.05, 0.25, topC2, 0, chestY + 0.13 - k * 0.12, 0); break;
      case 'hoodie': box(body, tw * 0.7, 0.24, 0.1, topC, 0, chestY + 0.32, -0.17); box(body, tw * 0.6, 0.1, 0.02, shade(topC, 0.82), 0, chestY - 0.1, front); box(body, 0.02, 0.12, 0.02, '#ffffff', -0.05, chestY + 0.12, front); box(body, 0.02, 0.12, 0.02, '#ffffff', 0.05, chestY + 0.12, front); break;
      case 'sweater': box(body, tw * 0.6, 0.06, 0.26, topC2, 0, chestY + P.th / 2 - 0.02, 0); for (const y of [0.0, -0.12]) box(body, tw + 0.01, 0.03, 0.25, topC2, 0, chestY + y, 0); break;
      case 'jacket': box(body, tw * 0.36, P.th - 0.04, 0.02, topC2, 0, chestY, front); box(body, 0.03, P.th, 0.02, shade(topC, 0.75), -tw * 0.2, chestY, front + 0.005); box(body, 0.03, P.th, 0.02, shade(topC, 0.75), tw * 0.2, chestY, front + 0.005); break;
      case 'raincoat': box(body, tw + 0.03, 0.18, 0.26, topC, 0, 0.52, 0); for (const y of [0.12, 0, -0.12]) box(body, 0.04, 0.04, 0.02, '#ffffff', 0.06, chestY + y, front); break;
      case 'check': for (let a = 0; a < 3; a++) for (let c = -1; c <= 1; c++) if ((a + c) % 2 === 0) box(body, tw / 3, P.th / 3, 0.25, topC2, c * tw / 3, chestY - P.th / 3 + a * P.th / 3, 0); break;
      case 'puffer': for (const y of [0.14, 0.02, -0.1]) box(body, tw + 0.05, 0.08, 0.29, shade(topC, 1.08), 0, chestY + y, 0); box(body, tw * 0.5, 0.08, 0.27, topC, 0, chestY + P.th / 2 + 0.02, 0); break;
      case 'flowers': for (const [x, y] of [[-0.1, 0.1], [0.08, 0.02], [-0.04, -0.1], [0.12, -0.12], [0.1, 0.15]]) box(body, 0.07, 0.07, 0.01, topC2, x * tw / 0.42, chestY + y, front + 0.002); break;
      case 'overalls': box(body, tw * 0.62, P.th * 0.55, 0.02, topC2, 0, chestY - P.th * 0.18, front); for (const x of [-1, 1]) box(body, 0.05, P.th * 0.5, 0.25, topC2, x * tw * 0.3, chestY + P.th * 0.22, 0); break;
      case 'spacesuit': box(body, tw + 0.04, P.th + 0.04, 0.28, topC, 0, chestY, 0); box(body, 0.12, 0.08, 0.02, topC2, 0, chestY + 0.06, 0.145); box(body, 0.06, 0.06, 0.02, '#5b7cfa', 0.12, chestY + 0.06, 0.145); break;
      case 'tux': box(body, tw * 0.28, P.th - 0.02, 0.02, '#ffffff', 0, chestY + 0.01, front); box(body, 0.1, 0.05, 0.03, '#24242e', 0, chestY + P.th / 2 - 0.05, front + 0.01); break;
      case 'jersey': box(body, 0.14, 0.14, 0.01, topC2, 0, chestY, front + 0.002); box(body, 0.04, 0.1, 0.012, topC, 0, chestY, front + 0.004); break;
      default: if (top.collar) box(body, tw * 0.5, 0.05, 0.26, top.collar, 0, chestY + P.th / 2 - 0.02, 0);
    }
    if (bot.model === 'skirt') box(body, P.hipW + 0.06, 0.16, 0.3, botC, 0, 0.47, 0);
    // arms
    const armY = B ? 0.94 : 0.92;
    const armL = pivot(body, -P.armX, armY, 0), armR = pivot(body, P.armX, armY, 0);
    const sleeve = top.model === 'tux' ? '#24242e' : top.model === 'overalls' || top.model === 'flowers' ? topC : topC;
    for (const a of [armL, armR]) {
      if (top.model === 'flowers' || (top === O.tee && false)) { box(a, P.armW, 0.16, 0.14, sleeve, 0, -0.07, 0); box(a, P.armW - 0.01, 0.26, 0.13, skin, 0, -0.27, 0); }
      else box(a, P.armW, 0.4, 0.14, top.model === 'puffer' ? shade(topC, 1.08) : sleeve, 0, -0.18, 0);
      box(a, P.armW - 0.01, 0.1, 0.13, skin, 0, -0.43, 0);
    }
    const hand = pivot(armR, 0, -0.48, 0.04);
    // head and face
    const hy = 1.15, hs = P.head, ht = hy + hs / 2;
    box(body, hs, hs, hs - 0.02, skin, 0, hy, 0);
    const fz = (hs - 0.02) / 2 + 0.001;
    box(body, 0.05, 0.07, 0.02, '#222222', -0.08, hy + 0.02, fz);
    box(body, 0.05, 0.07, 0.02, '#222222', 0.08, hy + 0.02, fz);
    box(body, 0.08, 0.03, 0.02, '#e2958a', 0, hy - 0.08, fz);
    if (B) { box(body, 0.06, 0.02, 0.02, '#222222', -0.1, hy + 0.065, fz); box(body, 0.06, 0.02, 0.02, '#222222', 0.1, hy + 0.065, fz); box(body, 0.05, 0.03, 0.01, '#f2a0a0', -0.13, hy - 0.04, fz); box(body, 0.05, 0.03, 0.01, '#f2a0a0', 0.13, hy - 0.04, fz); }
    // hair: four styles per body type
    const hat = fit('hat');
    const hz = -0.01, hw = hs + 0.02;
    const h = (w, hh, d, x, y, z) => box(body, w, hh, d, hairC, x, y, z);
    let hairTop = ht + 0.08;
    const style = (B ? 4 : 0) + clamp(L.hair | 0, 0, 3);
    switch (style) {
      case 0: h(hw, 0.12, hs, 0, ht + 0.02, hz); h(hw, 0.26, 0.08, 0, hy + 0.09, -hs / 2); break;                                     // crop
      case 1: h(hw, 0.08, hs, 0, ht + 0.01, hz); h(hw, 0.2, 0.08, 0, hy + 0.1, -hs / 2);
        if (!hat) for (const [x, z, k] of [[-0.12, 0.05, 1], [0, 0.08, 1.4], [0.12, 0.04, 1], [-0.06, -0.08, 1.2], [0.08, -0.1, 1.1]]) h(0.08, 0.1 * k, 0.08, x, ht + 0.06 + 0.04 * k, z);
        hairTop = ht + 0.16; break;                                                                                               // spiky
      case 2: for (const [x, y, z] of [[-0.13, 0.04, 0.08], [0, 0.07, 0.1], [0.13, 0.04, 0.08], [-0.14, 0.06, -0.06], [0, 0.09, -0.04], [0.14, 0.06, -0.06], [-0.1, 0.02, -0.16], [0.1, 0.02, -0.16], [-0.19, -0.06, 0.02], [0.19, -0.06, 0.02]]) h(0.14, 0.14, 0.14, x, ht + y, z);
        h(hw, 0.2, 0.08, 0, hy + 0.06, -hs / 2); hairTop = ht + 0.16; break;                                                       // curly
      case 3: h(hw, 0.1, hs, 0, ht + 0.02, hz); h(hw, 0.24, 0.08, 0, hy + 0.08, -hs / 2); h(0.26, 0.08, 0.1, -0.06, ht - 0.02, hs / 2 - 0.02); h(0.12, 0.08, 0.1, 0.13, ht + 0.04, hs / 2 - 0.04); break; // swoop
      case 4: h(hw, 0.1, hs, 0, ht + 0.02, hz); h(hw + 0.04, 0.3, 0.1, 0, hy, -hs / 2); for (const x of [-1, 1]) h(0.06, 0.3, hs - 0.06, x * (hs / 2 + 0.02), hy, -0.02); h(hs, 0.07, 0.06, 0, ht - 0.03, hs / 2 - 0.02); break; // bob
      case 5: h(hw, 0.1, hs, 0, ht + 0.02, hz); h(hw, 0.22, 0.08, 0, hy + 0.1, -hs / 2); box(body, 0.08, 0.06, 0.06, fav, 0, hy + 0.12, -hs / 2 - 0.06); h(0.12, 0.3, 0.1, 0, hy - 0.04, -hs / 2 - 0.08); h(0.1, 0.08, 0.08, 0, hy - 0.22, -hs / 2 - 0.1); break; // ponytail
      case 6: h(hw, 0.1, hs, 0, ht + 0.02, hz); h(hw + 0.04, 0.58, 0.1, 0, hy - 0.12, -hs / 2); for (const x of [-1, 1]) h(0.07, 0.42, hs - 0.1, x * (hs / 2 + 0.02), hy - 0.06, -0.05); h(hs, 0.06, 0.06, 0, ht - 0.03, hs / 2 - 0.02); break; // long
      default: h(hw, 0.1, hs, 0, ht + 0.02, hz); h(hw, 0.24, 0.08, 0, hy + 0.08, -hs / 2); if (!hat) for (const x of [-1, 1]) h(0.15, 0.15, 0.15, x * 0.13, ht + 0.12, -0.04); hairTop = ht + (hat ? 0.08 : 0.2); break; // buns
    }
    // hats sit on top of the hair
    if (hat) {
      const c = colorOf(hat, fav), c2 = hat.color2 || '#ffffff', y0 = ht + 0.09;
      switch (hat.model) {
        case 'cap': box(body, hw + 0.02, 0.1, hs + 0.02, c, 0, y0, -0.01); box(body, hw - 0.04, 0.03, 0.16, c, 0, y0 - 0.04, hs / 2 + 0.07); break;
        case 'beanie': box(body, hw + 0.03, 0.16, hs + 0.04, c, 0, y0 + 0.01, -0.01); box(body, hw + 0.05, 0.05, hs + 0.06, shade(c, 0.85), 0, y0 - 0.06, -0.01); box(body, 0.08, 0.08, 0.08, '#ffffff', 0, y0 + 0.13, 0); break;
        case 'bucket': box(body, hw + 0.02, 0.12, hs + 0.02, c, 0, y0 + 0.02, -0.01); box(body, hw + 0.14, 0.03, hs + 0.14, shade(c, 0.9), 0, y0 - 0.04, -0.01); break;
        case 'sunhat': box(body, hw, 0.12, hs, c, 0, y0 + 0.03, -0.01); box(body, hw + 0.3, 0.03, hs + 0.3, c, 0, y0 - 0.03, -0.01); box(body, hw + 0.01, 0.04, hs + 0.01, '#e5484d', 0, y0 + 0.0, -0.01); break;
        case 'beret': box(body, hw + 0.06, 0.08, hs + 0.04, c, 0.03, y0, -0.01); box(body, 0.04, 0.05, 0.04, c, 0.03, y0 + 0.06, 0); break;
        case 'cowboy': box(body, hw - 0.02, 0.16, hs - 0.04, c, 0, y0 + 0.05, -0.01); box(body, hw + 0.24, 0.03, hs + 0.14, c, 0, y0 - 0.03, -0.01); box(body, hw - 0.01, 0.04, hs - 0.03, '#4e342e', 0, y0 + 0.0, -0.01); break;
        case 'chef': box(body, hw, 0.06, hs, c, 0, y0 - 0.02, -0.01); box(body, hw + 0.06, 0.2, hs + 0.06, c, 0, y0 + 0.12, -0.01); break;
        case 'headphones': box(body, hw + 0.04, 0.04, 0.06, c, 0, y0 + 0.02, 0); for (const x of [-1, 1]) box(body, 0.06, 0.14, 0.14, c2, x * (hs / 2 + 0.04), hy + 0.02, 0); break;
        case 'miner': box(body, hw + 0.04, 0.12, hs + 0.04, c, 0, y0, -0.01); box(body, hw + 0.1, 0.03, hs + 0.1, c, 0, y0 - 0.06, -0.01); box(body, 0.08, 0.08, 0.04, M.lamp, 0, y0, hs / 2 + 0.03); break;
        case 'santa': box(body, hw + 0.04, 0.06, hs + 0.04, '#ffffff', 0, y0 - 0.04, -0.01); box(body, hw, 0.14, hs, c, 0, y0 + 0.06, -0.01); box(body, hw * 0.6, 0.1, hs * 0.6, c, 0.05, y0 + 0.17, -0.04); box(body, 0.08, 0.08, 0.08, '#ffffff', 0.14, y0 + 0.2, -0.06); break;
        case 'jester': box(body, hw + 0.02, 0.1, hs + 0.02, c, 0, y0, -0.01); for (const [x, col] of [[-1, c], [1, c2]]) { box(body, 0.1, 0.18, 0.1, col, x * 0.14, y0 + 0.12, 0); box(body, 0.06, 0.06, 0.06, '#f5c542', x * 0.2, y0 + 0.24, 0); } break;
        case 'bunny': for (const x of [-1, 1]) { box(body, 0.08, 0.3, 0.05, c, x * 0.09, y0 + 0.14, -0.02); box(body, 0.04, 0.22, 0.02, c2, x * 0.09, y0 + 0.14, 0.01); } break;
        case 'flowers': for (let k = 0; k < 7; k++) { const a = (k / 7) * Math.PI * 2; box(body, 0.08, 0.06, 0.08, ['#ef6fa8', '#f5c542', '#ffffff', '#8a5cf6'][k % 4], Math.cos(a) * (hs / 2), y0 - 0.02, Math.sin(a) * (hs / 2)); } break;
        case 'helmet': box(body, hs + 0.16, hs + 0.16, hs + 0.14, M.glass, 0, hy + 0.03, 0); box(body, hs + 0.18, 0.06, hs + 0.16, c, 0, hy - hs / 2 - 0.05, 0); break;
        case 'crown': for (const [x, z] of [[-0.13, 0.13], [0, 0.13], [0.13, 0.13], [-0.13, -0.13], [0.13, -0.13], [0, -0.13], [-0.13, 0], [0.13, 0]]) box(body, 0.07, 0.12, 0.07, M.gold, x, y0 + 0.03, z); box(body, 0.04, 0.04, 0.02, '#e5484d', 0, y0 + 0.02, 0.17); break;
        case 'wizard': box(body, hw + 0.2, 0.03, hs + 0.2, c, 0, y0 - 0.03, -0.01); [[0.32, 0.08], [0.24, 0.18], [0.16, 0.28], [0.08, 0.37]].forEach(([w, y]) => box(body, w, 0.1, w, c, 0, y0 + y, -0.01)); box(body, 0.05, 0.05, 0.02, '#f5c542', 0.06, y0 + 0.12, 0.13); break;
        default: break;
      }
    }
    const face = fit('face');
    if (face) {
      const c = colorOf(face, hairC), fy = hy + 0.02, z = fz + 0.015;
      switch (face.model) {
        case 'glasses': for (const x of [-1, 1]) { box(body, 0.11, 0.02, 0.02, c, x * 0.08, fy + 0.05, z); box(body, 0.11, 0.02, 0.02, c, x * 0.08, fy - 0.05, z); box(body, 0.02, 0.1, 0.02, c, x * 0.13, fy, z); box(body, 0.02, 0.1, 0.02, c, x * 0.03, fy, z); } break;
        case 'shades': box(body, 0.32, 0.04, 0.02, c, 0, fy + 0.04, z); for (const x of [-1, 1]) box(body, 0.12, 0.09, 0.02, c, x * 0.08, fy, z); break;
        case 'stars': for (const x of [-1, 1]) { box(body, 0.12, 0.05, 0.02, c, x * 0.08, fy, z); box(body, 0.05, 0.12, 0.02, c, x * 0.08, fy, z); } box(body, 0.06, 0.02, 0.02, c, 0, fy + 0.02, z); break;
        case 'hearts': for (const x of [-1, 1]) { box(body, 0.06, 0.06, 0.02, c, x * 0.08 - 0.025, fy + 0.02, z); box(body, 0.06, 0.06, 0.02, c, x * 0.08 + 0.025, fy + 0.02, z); box(body, 0.07, 0.05, 0.02, c, x * 0.08, fy - 0.02, z); } break;
        case 'monocle': box(body, 0.1, 0.02, 0.02, c, 0.08, fy + 0.05, z); box(body, 0.1, 0.02, 0.02, c, 0.08, fy - 0.05, z); box(body, 0.02, 0.1, 0.02, c, 0.13, fy, z); box(body, 0.02, 0.1, 0.02, c, 0.03, fy, z); box(body, 0.01, 0.16, 0.01, c, 0.13, fy - 0.12, z); break;
        case 'mustache': box(body, 0.16, 0.04, 0.02, c, 0, hy - 0.05, z); box(body, 0.05, 0.04, 0.02, c, -0.09, hy - 0.03, z); box(body, 0.05, 0.04, 0.02, c, 0.09, hy - 0.03, z); break;
        default: break;
      }
    }
    const neck = fit('neck');
    if (neck) {
      const c = colorOf(neck, fav), ny = P.ty + P.th / 2 - 0.02, nz = 0.13;
      switch (neck.model) {
        case 'scarf': box(body, P.tw * 0.75, 0.08, 0.28, c, 0, ny, 0); box(body, 0.08, 0.22, 0.04, c, 0.07, ny - 0.13, nz + 0.02); box(body, 0.08, 0.03, 0.045, '#ffffff', 0.07, ny - 0.2, nz + 0.02); break;
        case 'bandana': box(body, P.tw * 0.7, 0.06, 0.27, c, 0, ny, 0); box(body, 0.14, 0.1, 0.02, c, 0, ny - 0.07, nz); box(body, 0.06, 0.05, 0.02, c, 0, ny - 0.13, nz); break;
        case 'pearls': for (let k = -3; k <= 3; k++) box(body, 0.04, 0.04, 0.04, c, k * 0.035, ny - 0.04 - Math.abs(k) * -0.008 - (3 - Math.abs(k)) * 0.012, nz); break;
        case 'bowtie': box(body, 0.07, 0.07, 0.03, c, -0.045, ny - 0.03, nz); box(body, 0.07, 0.07, 0.03, c, 0.045, ny - 0.03, nz); box(body, 0.03, 0.04, 0.035, shade(c, 0.7), 0, ny - 0.03, nz); break;
        case 'lei': for (let k = -3; k <= 3; k++) box(body, 0.06, 0.06, 0.05, ['#ef6fa8', '#f5c542', '#ffffff'][(k + 3) % 3], k * 0.05, ny - 0.03 - (3 - Math.abs(k)) * 0.015, nz); break;
        case 'medal': box(body, 0.02, 0.12, 0.02, '#5b7cfa', -0.04, ny - 0.04, nz); box(body, 0.02, 0.12, 0.02, '#5b7cfa', 0.04, ny - 0.04, nz); box(body, 0.08, 0.08, 0.02, M.gold, 0, ny - 0.13, nz + 0.005); break;
        default: break;
      }
    }
    const back = fit('back');
    if (back) {
      const c = colorOf(back, fav), by = P.ty, bz = -0.13;
      switch (back.model) {
        case 'backpack': box(body, P.tw * 0.8, 0.32, 0.12, c, 0, by, bz - 0.05); box(body, P.tw * 0.6, 0.12, 0.04, shade(c, 0.8), 0, by - 0.06, bz - 0.12); for (const x of [-1, 1]) box(body, 0.04, P.th, 0.02, shade(c, 0.7), x * P.tw * 0.3, by, 0.125); break;
        case 'guitar': { const g = pivot(body, 0, by, bz - 0.06); g.rotation.z = 0.5; box(g, 0.22, 0.24, 0.08, c, 0, -0.12, 0); box(g, 0.17, 0.16, 0.08, c, 0, 0.06, 0); box(g, 0.05, 0.36, 0.04, '#5d4037', 0, 0.32, 0); box(g, 0.06, 0.06, 0.01, '#3a2a20', 0, -0.06, -0.045); break; }
        case 'cape': box(body, P.tw + 0.08, 0.62, 0.03, c, 0, by - 0.08, bz - 0.01); box(body, P.tw * 0.7, 0.05, 0.27, c, 0, by + P.th / 2 - 0.01, 0); break;
        case 'wings': for (const x of [-1, 1]) { const w = pivot(body, x * 0.08, by + 0.05, bz - 0.04); w.rotation.y = x * 0.5; box(w, 0.3, 0.34, 0.03, back.glow ? M.orb : c, x * 0.16, 0.04, 0); box(w, 0.2, 0.18, 0.03, back.glow ? M.orb : c, x * 0.14, -0.2, 0); } break;
        case 'jetpack': for (const x of [-1, 1]) { box(body, 0.12, 0.3, 0.12, c, x * 0.08, by, bz - 0.07); box(body, 0.08, 0.06, 0.08, M.fire, x * 0.08, by - 0.18, bz - 0.07); } box(body, 0.08, 0.1, 0.08, '#e5484d', 0, by + 0.08, bz - 0.07); break;
        case 'balloon': box(body, 0.01, 0.7, 0.01, '#eeeeee', P.tw / 2, by + 0.4, bz); box(body, 0.22, 0.24, 0.16, c, P.tw / 2, by + 0.86, bz); box(body, 0.12, 0.08, 0.1, c, P.tw / 2, by + 0.7, bz); break;
        case 'rod': { const r = pivot(body, -0.1, by, bz - 0.04); r.rotation.z = -0.35; box(r, 0.03, 0.9, 0.03, c, 0, 0.25, 0); box(r, 0.06, 0.06, 0.06, '#9e9e9e', 0, -0.1, 0.03); box(r, 0.01, 0.3, 0.01, '#eeeeee', 0, 0.55, 0.02); break; }
        default: break;
      }
    }
    root.add(blob(0.8, 0.8));
    return { root, body, legL, legR, armL, armR, hand, hairTop };
  }
  function shade(hex, k) {
    const n = parseInt(String(hex).slice(1), 16);
    if (!isFinite(n)) return hex;
    return '#' + [16, 8, 0].map((sh) => Math.min(255, Math.round(((n >> sh) & 255) * k)).toString(16).padStart(2, '0')).join('');
  }

  // ===================================================================
  // Wallpaper & floor textures
  // ===================================================================
  function drawPattern(ctx, def, n) {
    const u = n / 32; // pattern drawn on a 32-unit grid
    const r = (col, x, y, w, h) => { ctx.fillStyle = col; ctx.fillRect(x * u, y * u, w * u, h * u); };
    const c1 = def.c1, c2 = def.c2 || def.c1;
    const rnd = mulberry32(11);
    switch (def.pattern) {
      case 'stripes':
        r(c1, 0, 0, 32, 32);
        for (let x = 0; x < 32; x += 8) r(c2, x, 0, 4, 32);
        break;
      case 'dots':
        r(c1, 0, 0, 32, 32);
        for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) r(c2, x * 8 + (y % 2) * 4 + 2, y * 8 + 2, 3, 3);
        break;
      case 'check':
        r(c1, 0, 0, 32, 32); r(c2, 0, 0, 16, 16); r(c2, 16, 16, 16, 16);
        break;
      case 'brick':
        r(c2, 0, 0, 32, 32);
        for (let y = 0; y < 4; y++) for (let x = -1; x < 3; x++) r(c1, x * 16 + (y % 2) * 8 + 1, y * 8 + 1, 14, 6);
        break;
      case 'planksV':
        r(c1, 0, 0, 32, 32);
        for (let x = 0; x < 32; x += 8) { r(c2, x, 0, 1, 32); r(c2, x + 3, (x * 7) % 28, 2, 2); }
        break;
      case 'planks':
        for (let y = 0; y < 4; y++) {
          r(y % 2 ? c1 : c2, 0, y * 8, 32, 8);
          r('rgba(0,0,0,0.18)', 0, y * 8 + 7, 32, 1);
          r('rgba(0,0,0,0.18)', ((y * 11) % 24) + 4, y * 8, 1, 7);
        }
        break;
      case 'tiles':
        r(c2, 0, 0, 32, 32);
        for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) r(c1, x * 16 + 1, y * 16 + 1, 15, 15);
        break;
      case 'carpet':
        r(c1, 0, 0, 32, 32);
        for (let k = 0; k < 60; k++) r(c2, Math.floor(rnd() * 32), Math.floor(rnd() * 32), 1, 1);
        break;
      case 'marble':
        r(c1, 0, 0, 32, 32);
        for (let k = 0; k < 32; k++) { r(c2, k, (k * 0.6 + 4) % 32, 1, 1); r(c2, (k + 10) % 32, (32 - k * 0.8 + 20) % 32, 1, 1); }
        r('rgba(0,0,0,0.08)', 0, 15, 32, 1); r('rgba(0,0,0,0.08)', 15, 0, 1, 32);
        break;
      default:
        r(c1, 0, 0, 32, 32);
    }
  }
  const baseTex = new Map();
  function patternTexture(kind, id) {
    const key = kind + ':' + id;
    if (baseTex.has(key)) return baseTex.get(key);
    const def = (kind === 'wall' ? D.WALLS : D.FLOORS)[id] || (kind === 'wall' ? D.WALLS.cream : D.FLOORS.oak);
    const c = document.createElement('canvas');
    c.width = c.height = 32;
    drawPattern(c.getContext('2d'), def, 32);
    const t = new THREE.CanvasTexture(c);
    t.magFilter = THREE.NearestFilter;
    t.minFilter = THREE.NearestFilter;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    baseTex.set(key, t);
    return t;
  }
  const surfMats = new Map();
  function wallMaterial(id, len) {
    const key = 'w:' + id + ':' + len.toFixed(2);
    if (surfMats.has(key)) return surfMats.get(key);
    const t = patternTexture('wall', id).clone();
    t.needsUpdate = true;
    t.repeat.set(len, 2.4);
    const m = new THREE.MeshLambertMaterial({ map: t });
    surfMats.set(key, m);
    return m;
  }
  function floorMaterial(id) {
    const key = 'f:' + id;
    if (surfMats.has(key)) return surfMats.get(key);
    const t = patternTexture('floor', id).clone();
    t.needsUpdate = true;
    t.repeat.set(D.CONFIG.CHUNK / 2, D.CONFIG.CHUNK / 2);
    const m = new THREE.MeshLambertMaterial({ map: t });
    surfMats.set(key, m);
    return m;
  }
  const swatchCache = new Map();
  function swatchURL(kind, id) {
    const key = kind + ':' + id;
    if (swatchCache.has(key)) return swatchCache.get(key);
    const def = (kind === 'wall' ? D.WALLS : D.FLOORS)[id];
    const c = document.createElement('canvas');
    c.width = c.height = 48;
    drawPattern(c.getContext('2d'), def, 48);
    const url = c.toDataURL();
    swatchCache.set(key, url);
    return url;
  }

  // ===================================================================
  // Terrain kit: places with real shapes and levels. A place is a set of walkable outlines on a 1 x 1 grid,
  // with flat areas at different heights joined by ramps and stairs. Some ground can hang over other ground
  // (a cove under a cliff, a tunnel under a hill): that part is drawn see-through while you are underneath.
  // ===================================================================
  const inPoly = (poly, x, z) => {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, zi] = poly[i], [xj, zj] = poly[j];
      if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
    }
    return c;
  };
  const inRect = (r, x, z) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1;
  const inAny = (rs, x, z) => rs.some((r) => inRect(r, x, z));
  const hash2 = (x, z) => { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); };
  function terrain(def) {
    const cellIn = (x, z) => {
      if (def.cellFn) return def.cellFn(Math.floor(x), Math.floor(z));
      const cx = Math.floor(x) + 0.5, cz = Math.floor(z) + 0.5;
      return def.walk.some((p) => inPoly(p, cx, cz)) && !inAny(def.blocks || [], cx, cz);
    };
    const areaHas = (a, x, z) => (a.rect ? inRect(a.rect, x, z) : a.rects ? inAny(a.rects, x, z) : a.poly ? inPoly(a.poly, x, z) : true);
    // a hill: an irregular outline that rises in low voxel terraces from its edge, so you can walk up anywhere.
    // Edges listed in "steep" are rock faces instead: the ground stays high right up to them.
    const segDist = (px, pz, ax, az, bx, bz) => {
      const dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz;
      const t = L ? clamp(((px - ax) * dx + (pz - az) * dz) / L, 0, 1) : 0;
      return Math.hypot(px - ax - dx * t, pz - az - dz * t);
    };
    const hillCache = new Map();
    function hillH(a, x, z) {
      const cx = Math.floor(x) + 0.5, cz = Math.floor(z) + 0.5, key = a.id + ':' + cx + ',' + cz;
      if (hillCache.has(key)) return hillCache.get(key);
      let d = Infinity;
      const P = a.poly;
      for (let i = 0; i < P.length; i++) {
        if ((a.steep || []).includes(i)) continue;
        const [ax, az] = P[i], [bx, bz] = P[(i + 1) % P.length];
        d = Math.min(d, segDist(cx, cz, ax, az, bx, bz));
      }
      // one terrace per ring of (at least) one cell, so neighbouring cells never differ by more than one step
      const st = a.step || 0.4;
      const h = Math.min(Math.abs(a.h), Math.max(1, Math.ceil(d / Math.max(1, a.ring || 1) - 1e-6)) * st) * Math.sign(a.h);
      hillCache.set(key, h);
      return h;
    }
    (def.areas || []).forEach((a, i) => { a.id = a.id || 'a' + i; });
    function heightOf(x, z, upper) {
      let h = def.base || 0;
      for (const a of def.areas || []) {
        if (upper && a.under) continue;
        // flat ground and hills go by whole cells (as they are drawn); ramps and stairs are smooth
        const cell = a.kind === 'flat' || a.kind === 'hill' || a.kind === 'fn';
        if (!(cell ? areaHas(a, Math.floor(x) + 0.5, Math.floor(z) + 0.5) : areaHas(a, x, z))) continue;
        if (a.kind === 'fn') { const v = a.f(Math.floor(x), Math.floor(z)); if (v !== undefined) h = v; }
        else if (a.kind === 'hill') h = hillH(a, x, z);
        else if (a.kind === 'flat') h = a.h;
        else {
          const r = a.rect;
          let t = a.axis === 'x' ? (x - r.x0) / (r.x1 - r.x0) : (z - r.z0) / (r.z1 - r.z0);
          t = clamp(t, 0, 1);
          if (a.kind === 'stairs') t = (Math.min(a.n - 1, Math.floor(t * a.n)) + 0.5) / a.n;
          h = a.h0 + (a.h1 - a.h0) * t;
        }
      }
      return h;
    }
    // everything about a cell is worked out once and kept (the game asks a lot while finding paths)
    const slopes = (def.areas || []).filter((a) => a.kind === 'ramp' || a.kind === 'stairs');
    const cells = new Map();
    const cellOf = (x, z) => {
      const i = Math.floor(x), j = Math.floor(z), k = i * 4096 + j;
      let c = cells.get(k);
      if (!c) {
        // a cell is "smooth" when a ramp or stairs touch any part of it: then heights are worked out point by point
        const smooth = slopes.some((a) => a.rect.x0 < i + 1 && a.rect.x1 > i && a.rect.z0 < j + 1 && a.rect.z1 > j);
        c = { in: cellIn(x, z), smooth, h: smooth ? 0 : heightOf(i + 0.5, j + 0.5, false), up: smooth ? 0 : heightOf(i + 0.5, j + 0.5, true) };
        cells.set(k, c);
      }
      return c;
    };
    const height = (x, z) => { const c = cellOf(x, z); return c.smooth ? heightOf(x, z, false) : c.h; };
    const upper = (x, z) => { const c = cellOf(x, z); return c.smooth ? heightOf(x, z, true) : c.up; };
    const inside = (x, z) => cellOf(x, z).in;
    const sloped = (x, z) => slopes.some((a) => areaHas(a, x, z));
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const p of def.walk) for (const [x, z] of p) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    return { inside, height, upper, sloped, bbox: { x0, x1, z0, z1 }, def };
  }
  // draws the ground: grass (or sand) on top, earth or rock on the sides of every raised or sunken bit
  function drawTerrain(root, T, st) {
    const { x0, x1, z0, z1 } = T.bbox;
    const fades = [];
    const roofs = (T.def.roofs || []).map((rf) => {
      const cap = vlam();
      const side = vlam();
      fades.push(cap, side);
      return { rf, cap, side, caps: [], bodies: [] };
    });
    const caps = [], bodies = [], wcaps = [];
    // "outer": the land around a place is drawn as ground too (at outer.h), so sunken bits inside can be lower than it
    // (or as open sea, with outer.water)
    const OUT = st.outer || null;
    const seaMat = (c) => waterize(new THREE.MeshLambertMaterial({ color: c, emissive: '#1f6f9a', emissiveIntensity: 0.1 }), 'ocean');
    const OW = OUT && OUT.water && NEWLOOK ? seaMat('#ffffff') : null;
    const bottom = OUT ? OUT.h : st.bottom ?? -1.2;
    const M0 = OUT ? OUT.margin || 12 : 0;
    const C = new THREE.Color();
    const colorFor = (x, z, h) => {
      const j = hash2(x, z);
      if (st.path && st.path(x, z)) return j < 0.5 ? st.pathA : st.pathB;
      const tone = st.tone ? st.tone(x, z, h) : null;
      if (tone) return tone;
      return j < 0.33 ? st.topA : j < 0.66 ? st.topB : st.topC || st.topA;
    };
    for (let i = Math.floor(x0) - M0; i < Math.ceil(x1) + M0; i++) {
      for (let k = Math.floor(z0) - M0; k < Math.ceil(z1) + M0; k++) {
        const cx = i + 0.5, cz = k + 0.5;
        const hole = st.hole ? st.hole(cx, cz) : null;
        if (hole !== null && !T.inside(cx, cz)) continue;
        if (OUT && !T.inside(cx, cz)) {
          let lo = OUT.h;
          for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (T.inside(cx + dx, cz + dz)) lo = Math.min(lo, T.height(cx + dx, cz + dz));
          (OW ? wcaps : caps).push([cx, OUT.h - 0.06, cz, 1, 0.12, 1, hash2(cx, cz) < 0.5 ? st.outside : OUT.b || st.outside]);
          if (lo < OUT.h - 0.05) bodies.push([cx, (lo + OUT.h - 0.12) / 2, cz, 1, OUT.h - 0.12 - lo, 1, OUT.rock || st.rock || st.side]);
          continue;
        }
        if (!T.inside(cx, cz) || T.sloped(cx, cz) || (st.skip && st.skip(cx, cz))) continue;
        const h = T.height(cx, cz);
        let low = h;
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = cx + dx, nz = cz + dz, nh = st.hole ? st.hole(nx, nz) : null;
          low = Math.min(low, nh !== null && !T.inside(nx, nz) ? nh : T.inside(nx, nz) ? (st.skip && st.skip(nx, nz) ? (st.skipLow ?? h) : T.height(nx, nz)) : bottom);
        }
        const rf = roofs.find((r) => h >= (r.rf.minH ?? 1) && inAny(r.rf.zone, cx, cz));
        const capList = rf ? rf.caps : caps, bodyList = rf ? rf.bodies : bodies;
        capList.push([cx, h - 0.06, cz, 1, 0.12, 1, colorFor(cx, cz, h)]);
        if (low < h - 0.05) {
          const b = Math.min(low, h - 0.12);
          bodyList.push([cx, (b + h - 0.12) / 2, cz, 1, h - 0.12 - b, 1, st.sideFor ? st.sideFor(h, low, cx, cz) : h > 0.9 && st.rock ? st.rock : st.side]);
        }
        // ground that hangs over a hollow (a cove, a grotto): its top, and rock down to the ceiling
        const up = T.upper(cx, cz);
        const hr = roofs.find((r) => inAny(r.rf.under, cx, cz));
        if (hr && up > h + 0.5) {
          const ceil = Math.min(up - 0.3, h + (hr.rf.ceil || 1.3));
          hr.caps.push([cx, up - 0.06, cz, 1, 0.12, 1, colorFor(cx, cz, up)]);
          hr.bodies.push([cx, (ceil + up - 0.12) / 2, cz, 1, up - 0.12 - ceil, 1, st.rock || st.side]);
        }
      }
    }
    // ramps and stairs: thin slices, so slopes look like gentle voxel steps
    for (const a of T.def.areas || []) {
      if (a.kind !== 'ramp' && a.kind !== 'stairs') continue;
      const r = a.rect, along = a.axis === 'x' ? r.x1 - r.x0 : r.z1 - r.z0;
      const n = a.kind === 'stairs' ? a.n : Math.max(2, Math.round(along / 0.25));
      for (let s = 0; s < n; s++) {
        const t0 = s / n, t1 = (s + 1) / n, tm = (t0 + t1) / 2;
        const px = a.axis === 'x' ? r.x0 + tm * along : (r.x0 + r.x1) / 2, pz = a.axis === 'x' ? (r.z0 + r.z1) / 2 : r.z0 + tm * along;
        const h = T.height(px, pz);
        const w = a.axis === 'x' ? along / n : r.x1 - r.x0, d = a.axis === 'x' ? r.z1 - r.z0 : along / n;
        const top = a.kind === 'stairs' ? (st.stair || st.side) : colorFor(px, pz, h);
        caps.push([px, h - 0.06, pz, w, 0.12, d, top]);
        const sb = Math.min(bottom, a.h0, a.h1) - 0.1;
        bodies.push([px, (h - 0.12 + sb) / 2, pz, w, h - 0.12 - sb, d, a.kind === 'stairs' ? (st.stairSide || st.side) : st.side]);
      }
    }
    const make = (list, mtl) => {
      if (!list.length) return null;
      const m = new THREE.InstancedMesh(geo(1, 1, 1), mtl || vlam(), list.length);
      m.frustumCulled = false;
      list.forEach(([x, y, z, w, h, d, col], n) => {
        m4b.compose(ptmp.set(x, y, z), qtmp.setFromAxisAngle(UPY, 0), stmp.set(w, Math.max(0.01, h), d));
        m.setMatrixAt(n, m4b);
        m.setColorAt(n, jitColor(C.set(col), m4b));
      });
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      root.add(m);
      return m;
    };
    make(caps); make(bodies); make(wcaps, OW);
    const outRoofs = roofs.map((r) => {
      make(r.caps, r.cap); make(r.bodies, r.side);
      // instanced colors carry the look; these materials only fade while you are underneath
      return { id: r.rf.id, test: r.rf.under, mats: [r.cap, r.side] };
    });
    if (OUT) {
      // flat land further out, framing the drawn cells
      const X0 = Math.floor(x0) - M0, X1 = Math.ceil(x1) + M0, Z0 = Math.floor(z0) - M0, Z1 = Math.ceil(z1) + M0, W = 160, y = OUT.h - 0.06;
      const far = OW ? seaMat(st.outside) : st.outside;
      box(root, X1 - X0 + 2 * W, 0.12, W, far, (X0 + X1) / 2, y, Z0 - W / 2);
      box(root, X1 - X0 + 2 * W, 0.12, W, far, (X0 + X1) / 2, y, Z1 + W / 2);
      box(root, W, 0.12, Z1 - Z0, far, X0 - W / 2, y, (Z0 + Z1) / 2);
      box(root, W, 0.12, Z1 - Z0, far, X1 + W / 2, y, (Z0 + Z1) / 2);
    } else {
      // the space around a place: lower ground, so the shape reads from above
      box(root, 160, 0.1, 160, st.outside, 0, bottom - 0.05, 0);
    }
    return outRoofs;
  }
  // hedges, fences or rocks along the edge of the walkable shape, with gaps where you may pass
  function edgeWall(root, T, colliders, st) {
    const { x0, x1, z0, z1 } = T.bbox;
    const list = [];
    for (let i = Math.floor(x0) - 1; i <= Math.ceil(x1); i++) {
      for (let k = Math.floor(z0) - 1; k <= Math.ceil(z1); k++) {
        const cx = i + 0.5, cz = k + 0.5;
        if (T.inside(cx, cz)) continue;
        if (!(T.inside(cx + 1, cz) || T.inside(cx - 1, cz) || T.inside(cx, cz + 1) || T.inside(cx, cz - 1))) continue;
        if (inAny(st.gaps || [], cx, cz)) continue;
        let h = -Infinity;
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (T.inside(cx + dx, cz + dz)) h = Math.max(h, T.height(cx + dx, cz + dz));
        if (st.floor !== undefined) h = Math.max(h, st.floor);
        list.push([cx, h, cz]);
      }
    }
    const m = new THREE.InstancedMesh(geo(1, st.h, 1), vlam(), list.length);
    const C = new THREE.Color();
    list.forEach(([x, h, z], n) => {
      placeInst(m, n, x, h + st.h / 2 - 0.02, z, 1, 0, 1);
      m.setColorAt(n, C.set(hash2(x, z) < 0.5 ? st.a : st.b));
    });
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    root.add(m);
  }
  // a voxel tree standing on the ground at (x, z)
  function voxelTree(root, x, y, z, rr, s = 1, greens) {
    const h = (0.9 + rr() * 0.6) * s;
    const g = greens || [['#4caf50', '#66bb6a'], ['#3e8e41', '#58a85c'], ['#6aa84f', '#8bc34a']][Math.floor(rr() * 3)];
    box(root, 0.32 * s, h, 0.32 * s, '#7a5232', x, y + h / 2, z);
    box(root, 1.5 * s, 1.0 * s, 1.5 * s, g[0], x, y + h + 0.4 * s, z);
    box(root, 1.05 * s, 0.75 * s, 1.05 * s, g[1], x, y + h + 1.2 * s, z);
    box(root, 0.5 * s, 0.4 * s, 0.5 * s, g[1], x + 0.55 * s, y + h + 0.35 * s, z + 0.4 * s);
  }
  // things that sit on the ground: lift a group to the terrain height
  const onGround = (T, g, x, z) => { g.position.y = T.height(x, z); return g; };

  // ===================================================================
  // Neighborhood Park. The whole place is worked out cell by cell (1 x 1) up front:
  // where you can walk, how high the ground is, where water is and what each bit of ground is made of.
  // South gate home at (0, 20); a fountain plaza; a loop path around the big lawn; a two-lobed pond fed by
  // a woodland creek; a hill with a pavilion and a cliff (and a grotto in it) to the east; a meadow; a playground;
  // and a rose garden hidden behind the west hedge.
  // ===================================================================
  const PG = (() => {
    const X0 = -36, X1 = 50, Z0 = -28, Z1 = 24;
    const W = X1 - X0, Hh = Z1 - Z0;
    const idx = (i, j) => (i - X0) * Hh + (j - Z0);
    const okIJ = (i, j) => i >= X0 && i < X1 && j >= Z0 && j < Z1;
    const OUTLINE = [[-2, 19], [-14, 19], [-20, 17.6], [-24, 13.6], [-25.6, 8], [-24.6, 4], [-33, 4], [-33, -15], [-24.6, -15], [-25.6, -19.2], [-20.6, -23.2],
      [-10, -25], [4, -25.6], [16, -24.6], [24, -25.6], [33, -25.6], [40, -24.2], [44.2, -21], [46.6, -17], [46.6, -6], [45, 4], [40, 11], [32, 15], [22, 17.8], [14, 19], [2, 19], [2, 21.7], [-2, 21.7]];
    // the lookout hill: walk up from the west and south-west; the east side is a cliff (steep edges)
    const HILL = [[23.4, -13.4], [26, -19.2], [30.6, -23.2], [38, -23.8], [43, -20.6], [44, -16], [44, -10.6], [41, -6.4], [34, -5.6], [28, -7.4]];
    const HILL_STEEP = [4, 5, 6];
    const GROTTO = { x0: 40, x1: 44, z0: -16, z1: -13 };
    const segDist = (px, pz, ax, az, bx, bz) => {
      const dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz;
      const t = L ? clamp(((px - ax) * dx + (pz - az) * dz) / L, 0, 1) : 0;
      return Math.hypot(px - ax - dx * t, pz - az - dz * t);
    };
    const polyDist = (P, x, z, closed = true, skip = []) => {
      let d = Infinity;
      const n = closed ? P.length : P.length - 1;
      for (let k = 0; k < n; k++) { if (skip.includes(k)) continue; const [ax, az] = P[k], [bx, bz] = P[(k + 1) % P.length]; d = Math.min(d, segDist(x, z, ax, az, bx, bz)); }
      return d;
    };
    // smooth closed / open curves through a few points (Catmull-Rom), sampled finely
    const curve = (pts, closed, step = 0.35) => {
      const out = [], n = pts.length, P = (k) => pts[closed ? (k + n) % n : clamp(k, 0, n - 1)];
      for (let k = 0; k < (closed ? n : n - 1); k++) {
        const p0 = P(k - 1), p1 = P(k), p2 = P(k + 1), p3 = P(k + 2);
        const len = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]), m = Math.max(2, Math.ceil(len / step));
        for (let s = 0; s < m; s++) {
          const t = s / m, t2 = t * t, t3 = t2 * t;
          const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
          out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
        }
      }
      if (!closed) out.push(pts[n - 1]);
      return out;
    };
    const LOOP = curve([[0, 7.4], [8, 6.8], [13.6, 2.8], [15.6, -3.2], [12.6, -9.2], [4, -11.8], [-3, -11.4], [-6.8, -6.4], [-8.2, -0.6], [-6.4, 5]], true);
    const TRAIL_W = curve([[4, -11.8], [3.6, -15], [-3, -17.2], [-10, -17.6], [-15, -17.6], [-19.4, -17.8], [-22.4, -20.2]], false);
    const TRAIL_E = curve([[3.6, -15], [10, -17.4], [17, -16.6], [22.4, -13.8]], false);
    const HILLPATH = curve([[22.4, -13.8], [26.4, -10.8], [31.6, -9.2], [37, -10.8], [38.8, -15], [36.6, -18.8], [33, -18.2], [33.6, -15.6]], false);
    const MEADOW = curve([[15.6, -1.4], [21, -0.4], [27, 1.6], [32.6, 3.8]], false);
    const JETTYPATH = curve([[-8.2, -0.6], [-12, 0.4], [-15.4, -0.8], [-16, -1.6]], false);
    const PLAY = { x0: 7, x1: 16, z0: 10, z1: 17 };
    const FLOWERS = { x0: -17, x1: -6, z0: 9.5, z1: 16.5 };
    const PICNIC = { x: 35, z: 4.6, r: 3.2 };
    const TOP = { x: 34.4, z: -15.2, r: 2.9 };
    const PLAZA = { x: 0, z: 12, r: 4.5 };
    const GARDEN = { x0: -33, x1: -25, z0: -15, z1: 4 };
    // the two-lobed pond and the creek that feeds it from the woods
    const lobes = [{ x: -16, z: -6, rx: 5.1, rz: 4.1, a: 0 }, { x: -10.4, z: -10.2, rx: 3.7, rz: 2.8, a: 2 }];
    const inLobe = (L, x, z) => {
      const th = Math.atan2(z - L.z, x - L.x), wob = 1 + 0.07 * Math.sin(3 * th + L.a) + 0.05 * Math.sin(5 * th + 1.3 * L.a);
      return ((x - L.x) / L.rx) ** 2 + ((z - L.z) / L.rz) ** 2 < wob * wob;
    };
    const creekX = (z) => -15.6 + 1.3 * Math.sin((z + 24) * 0.45);
    const inCreek = (x, z) => z > -22.2 && z < -8.6 && Math.abs(x - creekX(z)) < 0.98;
    const JETTY = { x0: -17, x1: -15, z0: -6, z1: -2 };
    const BRIDGE = { x0: -18, x1: -13, z0: -19.2, z1: -17.0 };
    const DUCKS = [{ x0: -20.4, x1: -17.4, z0: -8.6, z1: -3.6 }, { x0: -12.6, x1: -8.6, z0: -11.4, z1: -9 }];

    const A = (fill) => new Array(W * Hh).fill(fill);
    const inside = A(false), water = A(null), deck = A(false), h = A(0), kind = A(null), zone = A(null);
    const each = (fn) => { for (let i = X0; i < X1; i++) for (let j = Z0; j < Z1; j++) fn(i, j, i + 0.5, j + 0.5, idx(i, j)); };
    // 1. where the park is, and the hedges inside it (the rose garden's walls, with one narrow gap)
    each((i, j, x, z, k) => {
      if (!inPoly(OUTLINE, x, z)) return;
      inside[k] = true;
      if (i === -25 && j >= -15 && j <= 3 && j !== -3) inside[k] = false;
      if (x > GARDEN.x0 && x < GARDEN.x1 && z > GARDEN.z0 && z < GARDEN.z1) zone[k] = 'garden';
    });
    // 2. water
    each((i, j, x, z, k) => {
      if (!inside[k]) return;
      if (lobes.some((L) => inLobe(L, x, z))) water[k] = -0.72;
      else if (inCreek(x, z)) water[k] = 0;
    });
    const isWater = (i, j) => okIJ(i, j) && water[idx(i, j)] !== null;
    // distance (in cells) to the nearest water, for the gentle slope down to the shore
    const wd = A(99);
    each((i, j, x, z, k) => { if (water[k] !== null) wd[k] = 0; });
    for (let pass = 0; pass < 6; pass++) each((i, j, x, z, k) => {
      if (wd[k] === 0) return;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) if (okIJ(i + di, j + dj)) wd[k] = Math.min(wd[k], wd[idx(i + di, j + dj)] + (di && dj ? 1.4 : 1));
    });
    // 3. heights
    const bump = (x, z, cx, cz, r, H) => { const d = Math.hypot(x - cx, z - cz) / r; return d >= 1 ? 0 : H * (0.5 + 0.5 * Math.cos(Math.PI * d)); };
    const q = (v, s = 0.25) => Math.round(v / s) * s;
    const hillH = (x, z) => {
      if (!inPoly(HILL, x, z)) return 0;
      const d = polyDist(HILL, x, z, true, HILL_STEEP);
      return Math.min(2.5, Math.ceil(d - 1e-6) * 0.25);
    };
    each((i, j, x, z, k) => {
      if (!inside[k] || water[k] !== null) return;
      let v = 0;
      // the woods rise gently towards the north
      if (x < 23) v = Math.max(v, 1.0 * clamp((-z - 15.2) / 7, 0, 1) + 0.25 * Math.sin(x * 0.35) * clamp((-z - 17) / 5, 0, 1));
      v = Math.max(v, bump(x, z, 5.4, -1.8, 4.6, 0.62), bump(x, z, 29, 8.4, 4.4, 0.6), bump(x, z, -19.6, 9.6, 3.8, 0.55), bump(x, z, 19.4, 9.2, 3.2, 0.4));
      v = Math.max(v, hillH(x, z));
      // the rose garden sits a little lower, a sunken garden
      if (zone[k] === 'garden') v = -0.25;
      h[k] = q(v);
    });
    // flat bits: the plaza, the gate, the playground, the picnic spot and the top of the hill
    each((i, j, x, z, k) => {
      if (!inside[k] || water[k] !== null) return;
      if (Math.hypot(x - PLAZA.x, z - PLAZA.z) < PLAZA.r + 1.2 || (Math.abs(x) < 3 && z > 14)) h[k] = 0;
      if (x > PLAY.x0 - 0.5 && x < PLAY.x1 + 0.5 && z > PLAY.z0 - 0.5 && z < PLAY.z1 + 0.5) h[k] = 0;
      if (Math.hypot(x - PICNIC.x, z - PICNIC.z) < PICNIC.r) h[k] = 0;
      if (Math.hypot(x - TOP.x, z - TOP.z) < TOP.r + 0.5) h[k] = 2.0;
    });
    // the ground slopes down to the water
    each((i, j, x, z, k) => {
      if (!inside[k] || water[k] !== null || zone[k] === 'garden') return;
      const d = wd[k];
      if (d > 4.5) return;
      const nearPond = lobes.some((L) => Math.hypot((x - L.x) / (L.rx + 4), (z - L.z) / (L.rz + 4)) < 1);
      if (nearPond) h[k] = Math.min(h[k], d <= 1.5 ? -0.5 : d <= 2.5 ? -0.25 : h[k]);
    });
    // no step anywhere is more than a quarter (except the cliff): lower whatever is too high
    const HILLC = (i, j) => inPoly(HILL, i + 0.5, j + 0.5);
    const cliffPair = (i, j, i2, j2) => HILLC(i, j) !== HILLC(i2, j2) && polyDist([HILL[4], HILL[5], HILL[6], HILL[7]], (i + i2) / 2 + 0.5, (j + j2) / 2 + 0.5, false) < 1.0;
    const walkable = (i, j) => okIJ(i, j) && inside[idx(i, j)] && water[idx(i, j)] === null;
    for (let pass = 0; pass < 40; pass++) {
      let changed = 0;
      each((i, j, x, z, k) => {
        if (!walkable(i, j)) return;
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const i2 = i + di, j2 = j + dj;
          if (!walkable(i2, j2) || cliffPair(i, j, i2, j2)) continue;
          const o = h[idx(i2, j2)];
          if (h[k] > o + 0.25 + 1e-6) { h[k] = q(o + 0.25, 0.05); changed++; }
        }
      });
      if (!changed) break;
    }
    // the creek: its water runs a little below its banks, and only ever downhill (south, into the pond)
    const creekCells = [];
    each((i, j, x, z, k) => { if (water[k] === 0) creekCells.push([i, j]); });
    creekCells.sort((a, b) => a[1] - b[1]);
    let lvl = 1.4;
    const rows = new Map();
    for (const [i, j] of creekCells) {
      let bank = Infinity;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0]]) if (walkable(i + di, j + dj)) bank = Math.min(bank, h[idx(i + di, j + dj)]);
      if (bank === Infinity) bank = lvl + 0.3;
      if (!rows.has(j)) rows.set(j, bank);
      else rows.set(j, Math.min(rows.get(j), bank));
    }
    const rowLvl = new Map();
    for (const j of [...rows.keys()].sort((a, b) => a - b)) { lvl = Math.min(lvl, q(rows.get(j) - 0.32, 0.05)); lvl = Math.max(lvl, -0.72); rowLvl.set(j, lvl); }
    for (const [i, j] of creekCells) water[idx(i, j)] = rowLvl.get(j);
    // decks: the jetty out into the pond and the footbridge over the creek
    each((i, j, x, z, k) => {
      if (!inside[k]) return;
      const inJ = x > JETTY.x0 && x < JETTY.x1 && z > JETTY.z0 && z < JETTY.z1;
      const inB = x > BRIDGE.x0 && x < BRIDGE.x1 && z > BRIDGE.z0 && z < BRIDGE.z1 && water[k] !== null;
      if (inJ && water[k] !== null) { deck[k] = 'jetty'; h[k] = -0.4; }
      if (inB) {
        deck[k] = 'bridge';
        let bank = -Infinity;
        for (const di of [-3, -2, -1, 1, 2, 3]) if (walkable(i + di, j) && !isWater(i + di, j)) bank = Math.max(bank, h[idx(i + di, j)]);
        h[k] = q((bank === -Infinity ? 0.5 : bank) + 0.2, 0.05);
      }
    });
    // what the ground is made of (paths, plaza, sand...) for drawing and for onPath
    const near = (pts, x, z, w) => { for (let k = 0; k < pts.length - 1; k++) if (segDist(x, z, pts[k][0], pts[k][1], pts[k + 1][0], pts[k + 1][1]) < w) return true; return false; };
    const nearLoop = (x, z, w) => near(LOOP.concat([LOOP[0]]), x, z, w);
    const groundKind = (x, z) => {
      if (Math.hypot(x - PLAZA.x, z - PLAZA.z) < PLAZA.r || (Math.abs(x) < 1.7 && z > 15)) return 'pave';
      if (x > PLAY.x0 && x < PLAY.x1 && z > PLAY.z0 && z < PLAY.z1) return 'sand';
      if (Math.hypot(x - TOP.x, z - TOP.z) < TOP.r - 0.4) return 'deckstone';
      if (Math.hypot(x - PICNIC.x, z - PICNIC.z) < PICNIC.r - 0.2) return 'gravel';
      if (nearLoop(x, z, 1.15)) return 'gravel';
      if (near(MEADOW, x, z, 0.85) || near(HILLPATH, x, z, 0.8) || near(JETTYPATH, x, z, 0.75)) return 'gravel';
      if (near(TRAIL_W, x, z, 0.75) || near(TRAIL_E, x, z, 0.75)) return 'dirt';
      if (near([[4.4, 12], [7.2, 12.6]], x, z, 0.8) || near([[-4.4, 12], [-6.4, 12.6]], x, z, 0.8)) return 'gravel';
      return null;
    };
    const edgeKind = (x, z) => {
      if (nearLoop(x, z, 1.6) || near(MEADOW, x, z, 1.25) || near(HILLPATH, x, z, 1.2) || near(JETTYPATH, x, z, 1.15)) return 'gravelEdge';
      if (near(TRAIL_W, x, z, 1.15) || near(TRAIL_E, x, z, 1.15)) return 'dirtEdge';
      return null;
    };
    each((i, j, x, z, k) => {
      if (!inside[k] || water[k] !== null) return;
      if (zone[k] === 'garden') { kind[k] = (Math.abs(x + 29) < 1.1 || Math.abs(z + 5.5) < 1.1 || (j === -3 && x > -29)) ? 'white' : 'bed'; return; }
      kind[k] = groundKind(x, z) || edgeKind(x, z);
    });
    const at = (arr, x, z) => { const i = Math.floor(x), j = Math.floor(z); return okIJ(i, j) ? arr[idx(i, j)] : null; };
    return {
      X0, X1, Z0, Z1, OUTLINE, HILL, HILL_STEEP, GROTTO, LOOP, TRAIL_W, TRAIL_E, HILLPATH, MEADOW, JETTYPATH, PLAY, FLOWERS, PICNIC, TOP, PLAZA, GARDEN, JETTY, BRIDGE, DUCKS, lobes, creekX,
      inside: (x, z) => !!at(inside, x, z), height: (x, z) => at(h, x, z) || 0, water: (x, z) => at(water, x, z), deck: (x, z) => at(deck, x, z), kind: (x, z) => at(kind, x, z), zone: (x, z) => at(zone, x, z),
      waterDist: (x, z) => { const v = at(wd, x, z); return v === null ? 99 : v; }, isWaterIJ: isWater, segDist, near, polyDist,
      cells: (fn) => each((i, j, x, z, k) => fn(i, j, x, z)),
    };
  })();

  // ----- drawing helpers for the park (and anything else that wants them) -----
  const noCull = (m) => { m.frustumCulled = false; return m; };
  // lots of plain axis-aligned boxes as one mesh: push [x, y, z, w, h, d, color]
  function boxBatch(root, list, mtl) {
    if (!list.length) return null;
    const plain = !mtl || isVox(mtl);
    const m = new THREE.InstancedMesh(geo(1, 1, 1), mtl || vlam(), list.length);
    const C = new THREE.Color();
    list.forEach(([x, y, z, w, h, d, col], n) => {
      m4b.compose(ptmp.set(x, y, z), qtmp.setFromAxisAngle(UPY, 0), stmp.set(w, Math.max(0.005, h), d));
      m.setMatrixAt(n, m4b);
      m.setColorAt(n, plain ? jitColor(C.set(col), m4b) : C.set(col));
    });
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    root.add(noCull(m));
    return m;
  }
  // after a place is built: every plain box (same shared material per color) becomes one instance of a single mesh.
  // Phones draw a few meshes far faster than thousands. Groups marked noBake (moving things, sparkles) are left alone.
  const BAKEMAT = voxelize(new THREE.MeshLambertMaterial({ color: '#ffffff' }));
  const jc = new THREE.Color();
  // a block's colour with its little shade of difference (only with the new look)
  const jitColor = (col, M4) => (NEWLOOK && M4 ? jc.copy(col).multiplyScalar(jitK(hash3(M4.elements[12], M4.elements[13], M4.elements[14]))) : col);
  function bakeStatic(root) {
    if (!THREE.Matrix4.prototype.invert || !THREE.InstancedMesh) return null;
    root.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
    const list = [];
    const walk = (o) => {
      if (o.userData && o.userData.noBake) return;
      for (const c of o.children.slice()) walk(c);
      if (o.isMesh && !o.isInstancedMesh && o.visible && plainMats.has(o.material) && o.geometry && o.geometry.type === 'BoxGeometry') list.push(o);
    };
    walk(root);
    if (list.length < 2) return null;
    const m = new THREE.InstancedMesh(geo(1, 1, 1), BAKEMAT, list.length);
    const M4 = new THREE.Matrix4(), S4 = new THREE.Matrix4();
    list.forEach((o, n) => {
      const p = o.geometry.parameters;
      S4.makeScale(p.width, p.height, p.depth);
      M4.multiplyMatrices(inv, o.matrixWorld).multiply(S4);
      m.setMatrixAt(n, M4);
      m.setColorAt(n, isVox(o.material) ? o.material.color : jitColor(o.material.color, M4));
      o.parent.remove(o);
    });
    m.instanceColor.needsUpdate = true;
    root.add(noCull(m));
    return m;
  }

  // ----- trees and shrubs -----
  const GREENS = [['#4f9d47', '#5fae54', '#3f8a3a'], ['#5aa64a', '#6cb85a', '#478f3f'], ['#468f45', '#57a253', '#3a7c3a']];
  function oakTree(root, x, y, z, r, s = 1, pal) {
    const g = pivot(root, x, y, z);
    g.rotation.y = Math.floor(r() * 4) * (Math.PI / 2);
    const [a, b, c] = pal || GREENS[Math.floor(r() * GREENS.length)];
    const th = (1.5 + r() * 0.4) * s;
    box(g, 0.5 * s, th, 0.5 * s, '#6e4a2d', 0, th / 2, 0);
    box(g, 0.8 * s, 0.25 * s, 0.8 * s, '#5d3e26', 0, 0.12 * s, 0);
    box(g, 0.2 * s, 0.2 * s, 0.7 * s, '#6e4a2d', 0.3 * s, th * 0.75, 0.2 * s).rotation.x = 0.5;
    box(g, 2.8 * s, 1.1 * s, 2.6 * s, c, 0, th + 0.35 * s, 0);
    box(g, 2.4 * s, 1.0 * s, 2.4 * s, a, 0.1 * s, th + 1.1 * s, -0.1 * s);
    box(g, 1.5 * s, 0.9 * s, 1.5 * s, b, -0.3 * s, th + 1.85 * s, 0.2 * s);
    box(g, 1.2 * s, 0.8 * s, 1.1 * s, b, 1.25 * s, th + 0.95 * s, 0.6 * s);
    box(g, 1.1 * s, 0.7 * s, 1.2 * s, a, -1.2 * s, th + 0.8 * s, -0.7 * s);
    box(g, 0.9 * s, 0.6 * s, 0.9 * s, b, 0.6 * s, th + 1.6 * s, -0.8 * s);
    return g;
  }
  function birchTree(root, x, y, z, r, s = 1) {
    const g = pivot(root, x, y, z);
    const th = (2.4 + r() * 0.7) * s;
    box(g, 0.26 * s, th, 0.26 * s, '#f2efe8', 0, th / 2, 0);
    for (let k = 0; k < 4; k++) box(g, 0.28 * s, 0.07 * s, 0.12 * s, '#3b3b3b', 0, (0.5 + k * 0.55 + r() * 0.2) * s, (r() < 0.5 ? -0.08 : 0.08) * s);
    const [a, b] = r() < 0.5 ? ['#9ccc65', '#aed581'] : ['#8bc34a', '#a5d16b'];
    box(g, 1.5 * s, 1.2 * s, 1.4 * s, a, 0, th + 0.2 * s, 0);
    box(g, 1.0 * s, 0.9 * s, 1.0 * s, b, 0.2 * s, th + 1.05 * s, 0.1 * s);
    box(g, 0.8 * s, 0.7 * s, 0.7 * s, b, -0.55 * s, th - 0.3 * s, 0.3 * s);
    return g;
  }
  function pineTree(root, x, y, z, r, s = 1) {
    const g = pivot(root, x, y, z);
    const th = 0.9 * s;
    box(g, 0.36 * s, th + 0.4 * s, 0.36 * s, '#5d4030', 0, (th + 0.4 * s) / 2, 0);
    const cols = r() < 0.5 ? ['#2f6b3e', '#36784a', '#3f8656', '#4a9460'] : ['#2b6338', '#326f42', '#3b7c4c', '#468a57'];
    [[2.2, 0.8], [1.7, 0.75], [1.2, 0.7], [0.7, 0.6]].forEach(([w, hh], k) => box(g, w * s, hh * s, w * s, cols[k], 0, th + (0.4 + k * 0.7) * s, 0));
    box(g, 0.25 * s, 0.4 * s, 0.25 * s, cols[3], 0, th + 3.1 * s, 0);
    return g;
  }
  function blossomTree(root, x, y, z, r, s = 1) {
    return oakTree(root, x, y, z, r, s * 0.85, ['#f6b6cf', '#fbd3e2', '#ee9dbd']);
  }
  function appleTree(root, x, y, z, r, s = 1) {
    const g = oakTree(root, x, y, z, r, s * 0.8, ['#5aa64a', '#6cb85a', '#478f3f']);
    for (let k = 0; k < 9; k++) box(g, 0.18, 0.18, 0.18, '#e53935', (r() - 0.5) * 2.4 * s, (1.9 + r() * 1.3) * s, (r() - 0.5) * 2.3 * s);
    return g;
  }
  function willowTree(root, x, y, z, r, s = 1) {
    const g = oakTree(root, x, y, z, r, s * 0.95, ['#8cbf5e', '#9ccb6a', '#7fb456']);
    const th = 1.7 * s;
    const C = ['#8cbf5e', '#9ccb6a', '#7fb456', '#a6d173'];
    for (let k = 0; k < 26; k++) {
      const a = (k / 26) * Math.PI * 2 + r() * 0.12, rr = (1.35 + r() * 0.15) * s;
      const len = (1.0 + r() * 0.7) * s;
      box(g, 0.2 * s, len, 0.2 * s, C[k % 4], Math.cos(a) * rr, th + 0.45 * s - len / 2, Math.sin(a) * rr);
    }
    return g;
  }

  function shrub(root, x, y, z, r, s = 1, flowers) {
    const g = pivot(root, x, y, z);
    const [a, b] = r() < 0.5 ? ['#4f9a45', '#5fae54'] : ['#478f3f', '#58a34d'];
    box(g, 0.9 * s, 0.6 * s, 0.9 * s, a, 0, 0.3 * s, 0);
    box(g, 0.6 * s, 0.4 * s, 0.7 * s, b, 0.15 * s, 0.75 * s, -0.05 * s);
    box(g, 0.5 * s, 0.35 * s, 0.4 * s, b, -0.3 * s, 0.55 * s, 0.25 * s);
    if (flowers) for (let k = 0; k < 6; k++) box(g, 0.13, 0.13, 0.13, flowers[k % flowers.length], (r() - 0.5) * 0.85 * s, (0.45 + r() * 0.5) * s, (r() - 0.5) * 0.85 * s + 0.1);
    return g;
  }
  function rock(root, x, y, z, r, s = 1, moss = true) {
    const g = pivot(root, x, y, z);
    g.rotation.y = r() * Math.PI;
    const c = r() < 0.5 ? ['#9e978e', '#b3aca2'] : ['#8f8a84', '#a7a29b'];
    box(g, 0.9 * s, 0.5 * s, 0.75 * s, c[0], 0, 0.25 * s, 0);
    box(g, 0.6 * s, 0.35 * s, 0.55 * s, c[1], 0.12 * s, 0.6 * s, -0.05 * s);
    if (moss) box(g, 0.4 * s, 0.06 * s, 0.35 * s, '#7cb342', -0.15 * s, 0.53 * s, 0.15 * s);
    return g;
  }
  function parkLamp(root, x, y, z) {
    const g = pivot(root, x, y, z);
    box(g, 0.32, 0.18, 0.32, '#2f3b36', 0, 0.09, 0);
    box(g, 0.13, 2.3, 0.13, '#2f3b36', 0, 1.25, 0);
    box(g, 0.2, 0.1, 0.2, '#3d4d47', 0, 2.42, 0);
    box(g, 0.34, 0.36, 0.34, M.lamp, 0, 2.65, 0);
    box(g, 0.44, 0.08, 0.44, '#2f3b36', 0, 2.87, 0);
    box(g, 0.2, 0.1, 0.2, '#2f3b36', 0, 2.96, 0);
    return g;
  }
  function trashBin(root, x, y, z) {
    const g = pivot(root, x, y, z);
    box(g, 0.46, 0.7, 0.46, '#3e6b4f', 0, 0.35, 0);
    box(g, 0.52, 0.08, 0.52, '#2f5240', 0, 0.72, 0);
    for (const s of [-1, 1]) box(g, 0.04, 0.5, 0.48, '#4c7d5f', s * 0.23, 0.35, 0);
    return g;
  }

  function buildPark(parkRoot) {
    const P = PG, colliders = [], spots = [];
    const r = mulberry32(7);
    let flagAnim = null;
    const glassish = () => new THREE.MeshLambertMaterial({ color: '#9fd4f5', transparent: true, opacity: 0.5 });
    const SB = [];                 // plain boxes, drawn as one mesh at the end
    const sb = (x, y, z, w, hh, d, col) => SB.push([x, y, z, w, hh, d, col]);
    const T = terrain({
      walk: [P.OUTLINE],
      cellFn: (i, j) => P.inside(i + 0.5, j + 0.5) && (P.water(i + 0.5, j + 0.5) === null || !!P.deck(i + 0.5, j + 0.5)),
      areas: [{ kind: 'fn', f: (i, j) => P.height(i + 0.5, j + 0.5) }, { kind: 'flat', rect: P.GROTTO, h: 0, under: true }],
      roofs: [{ id: 'underpass', zone: [{ x0: 39, x1: 45, z0: -17.5, z1: -11.5 }], under: [P.GROTTO], ceil: 1.3 }],
    });
    const gy = (x, z) => T.height(x, z);
    const solid = (x0, z0, x1, z1, extra) => colliders.push(Object.assign({ x0: Math.min(x0, x1), x1: Math.max(x0, x1), z0: Math.min(z0, z1), z1: Math.max(z0, z1) }, extra || {}));
    const round = (x, z, rr) => colliders.push({ x, z, r: rr });
    // ---------- the ground ----------
    const GR = ['#86c16a', '#7fbb63', '#8cc670'], WOOD = ['#74b05c', '#6ca756', '#7ab460'], MEAD = ['#93c76d', '#9bcc73', '#8cc268'];
    const KC = {
      pave: ['#cfc6b5', '#c6bcaa', '#d6cebf'], gravel: ['#dccba3', '#d4c39a', '#e1d1ab'], gravelEdge: ['#bccb8e', '#b2c587', '#c4cf96'],
      dirt: ['#b0946e', '#a68a66', '#b89c77'], dirtEdge: ['#8fa66a', '#87a064', '#96ab70'], sand: ['#efdcab', '#e9d4a0', '#f3e3b6'],
      deckstone: ['#d4cab9', '#cbc0ae', '#dcd3c4'], white: ['#e8e1d2', '#dfd7c7', '#ece6da'], bed: ['#7a5a44', '#71523e', '#80604a'],
    };
    const vnoise = (x, z) => {
      const i = Math.floor(x), j = Math.floor(z), fx = x - i, fz = z - j, u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
      const a = hash2(i, j), b = hash2(i + 1, j), c = hash2(i, j + 1), d = hash2(i + 1, j + 1);
      return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
    };
    const mix = (c1, c2, t) => { const A = [1, 3, 5].map((k) => parseInt(c1.slice(k, k + 2), 16)), B = [1, 3, 5].map((k) => parseInt(c2.slice(k, k + 2), 16)); return '#' + A.map((v, k) => Math.round(v + (B[k] - v) * t).toString(16).padStart(2, '0')).join(''); };
    const tone = (x, z, hh) => {
      const j = hash2(x, z), k = P.kind(x, z), pick3 = (a) => a[j < 0.34 ? 0 : j < 0.67 ? 1 : 2];
      if (k === 'pave') { const rr = Math.hypot(x - P.PLAZA.x, z - P.PLAZA.z); if (rr < P.PLAZA.r && Math.abs(rr - 3.2) < 0.55) return '#b6ab97'; return pick3(KC.pave); }
      if (k) return pick3(KC[k]);
      let base = z < -15.5 && x < 22 ? WOOD : x > 18 && z > -6 ? MEAD : GR;
      if (P.zone(x, z) === 'garden') base = ['#7dbb64', '#76b45e', '#83c069'];
      const nz = clamp(vnoise(x / 5.5, z / 5.5) * 0.75 + vnoise(x / 2.2 + 9, z / 2.2) * 0.25, 0, 1);
      let c = mix(mix(base[1], base[2], nz), base[0], (j - 0.5) * 0.35 + 0.18);
      // a touch lighter the higher you are, so the shape of the land reads
      if (hh > 0.2) c = shade(c, 1 + Math.min(0.07, hh * 0.028));
      if (hh < -0.2) c = shade(c, 0.95);
      // soft darker patches (clover) here and there
      return c;
    };
    const roofs = drawTerrain(parkRoot, T, {
      topA: GR[0], topB: GR[1], topC: GR[2], side: '#6aa654', rock: '#a0968a', stair: '#cfc5b3', stairSide: '#b9ae9c', outside: '#5f9c4c',
      outer: { h: 0, b: '#64a250', rock: '#8a6a48', margin: 14 }, tone,
      skip: (x, z) => !!P.deck(x, z),
      skipLow: -1.5,
      hole: (x, z) => (P.water(x, z) !== null && !P.deck(x, z) ? -1.5 : null),
      sideFor: (hh, low, x, z) => {
        const drop = hh - low;
        if (low < -1) return P.zone(x, z) ? '#8a6a48' : hh > -0.3 ? '#8d7254' : '#86694a';
        if (drop > 0.6 && hh > 0.9) return hash2(x, z) < 0.5 ? '#a0968a' : '#958b80';
        if (drop <= 0.3) return P.kind(x, z) ? shade(tone(x, z, hh), 0.86) : shade(tone(x, z, hh), 0.9);
        return '#8a6a48';
      },
    });
    // ---------- water: the pond, the creek and its little falls ----------
    const WMAT = waterize(new THREE.MeshLambertMaterial({ color: '#b4dcff', emissive: '#0b2a44', emissiveIntensity: 0.35 }), 'still');
    const WMATC = waterize(new THREE.MeshLambertMaterial({ color: '#b4dcff', emissive: '#0b2a44', emissiveIntensity: 0.35 }), 'flow', [0, 0.7]);
    const WL = [], WLC = [], BED = [], FOAM = [];
    const hx = (c) => [1, 3, 5].map((k) => parseInt(c.slice(k, k + 2), 16) / 255);
    const wcol = (target) => { const c = hx(target), m = hx('#b4dcff'); return '#' + c.map((v, k) => Math.round(Math.min(1, v / m[k]) * 255).toString(16).padStart(2, '0')).join(''); };
    const DEEP = wcol('#3f8ed0'), MID = wcol('#55a5dc'), SHALLOW = wcol('#7cc3ea'), CREEK = wcol('#6fbde8');
    const pondCells = [], creekCells = [];
    P.cells((i, j, x, z) => {
      const w = P.water(x, z);
      if (w === null) return;
      const creek = w > -0.7 || (z < -12 && Math.abs(x - P.creekX(z)) < 1);
      const nearShore = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([a, b]) => P.inside(x + a, z + b) && P.water(x + a, z + b) === null).length;
      let shore = 9;
      for (let rr = 1; rr <= 3 && shore === 9; rr++) for (let a = -rr; a <= rr; a++) for (const b of [-rr, rr]) if ((P.inside(x + a, z + b) && P.water(x + a, z + b) === null) || (P.inside(x + b, z + a) && P.water(x + b, z + a) === null)) shore = Math.min(shore, rr);
      const col = creek ? CREEK : shore <= 1 ? SHALLOW : shore === 2 ? MID : DEEP;
      (creek ? WLC : WL).push([x, w - 0.05, z, 1, 0.1, 1, col]);
      BED.push([x, -1.5, z, 1, 0.1, 1, hash2(x, z) < 0.5 ? '#6d6a4e' : '#5f5d45']);
      (creek ? creekCells : pondCells).push([x, z, w, nearShore]);
      // a little fall where the creek drops to the next pool (south)
      const wn = P.water(x, z + 1);
      if (wn !== null && wn < w - 0.05) { FOAM.push([x, (w + wn) / 2, z + 0.5, 1, w - wn, 0.12, '#dff3ff']); FOAM.push([x, wn + 0.03, z + 0.75, 0.9, 0.06, 0.4, '#f4fbff']); }
    });
    boxBatch(parkRoot, WL, WMAT);
    boxBatch(parkRoot, WLC, WMATC);
    boxBatch(parkRoot, BED);
    boxBatch(parkRoot, FOAM);
    // sparkles drifting on the falls
    const fallFX = [];
    { const g = pivot(parkRoot); g.userData.noBake = true; for (const f of FOAM.filter((_, k) => k % 2 === 0)) for (let k = 0; k < 3; k++) fallFX.push({ m: box(g, 0.1, 0.1, 0.1, '#ffffff', f[0], f[1], f[2]), x: f[0] + (r() - 0.5) * 0.7, y0: f[1] + f[4] / 2, h: f[4], z: f[2], o: r() }); }
    // reeds, cattails and lily pads
    const REED = [];
    for (const [x, z, w, ns] of pondCells.concat(creekCells)) {
      if (!ns) continue;
      if (Math.abs(x + 16) < 1.6 && z > -6.5) continue;                    // keep the jetty clear
      if (r() < 0.55) for (let k = 0; k < 4; k++) {
        const rx = x + (r() - 0.5) * 0.8, rz = z + (r() - 0.5) * 0.8, rh = 0.5 + r() * 0.6;
        REED.push([rx, w + rh / 2, rz, 0.07, rh, 0.07, r() < 0.5 ? '#5f9e45' : '#6fae52']);
        if (r() < 0.35) REED.push([rx, w + rh + 0.08, rz, 0.1, 0.2, 0.1, '#7b5233']);
      }
    }
    for (const [x, z, w] of pondCells) if (r() < 0.16) {
      const lx = x + (r() - 0.5) * 0.5, lz = z + (r() - 0.5) * 0.5;
      REED.push([lx, w + 0.01, lz, 0.55, 0.03, 0.5, r() < 0.5 ? '#4f9a45' : '#5fae54']);
      if (r() < 0.35) REED.push([lx + 0.1, w + 0.07, lz, 0.14, 0.1, 0.14, r() < 0.5 ? '#f8bbd0' : '#ffffff']);
    }
    // ---------- grass, flowers and leaf litter ----------
    const TUFT = [];
    P.cells((i, j, x, z) => {
      if (!T.inside(x, z) || P.kind(x, z) || P.deck(x, z)) return;
      const hh = gy(x, z), woods = z < -15.5 && x < 22, meadow = x > 18 && z > -6;
      const n = woods ? 2 : meadow ? 3 : 1;
      const patch = hash2(Math.floor(x / 4) * 1.7, Math.floor(z / 4) * 2.3) < 0.38;
      for (let k = 0; k < n; k++) {
        if (r() > (meadow ? 0.6 : 0.55)) continue;
        const tx = i + 0.1 + r() * 0.8, tz = j + 0.1 + r() * 0.8, th = meadow ? 0.18 + r() * 0.2 : 0.12 + r() * 0.08;
        TUFT.push([tx, hh + th / 2, tz, 0.1, th, 0.1, woods ? '#5b964a' : meadow ? (r() < 0.5 ? '#86b85a' : '#9cc463') : '#6ba95a']);
        const fr = patch ? (meadow ? 0.5 : 0.14) : meadow ? 0.05 : woods ? 0.04 : 0.02;
        if (r() < fr) TUFT.push([tx + 0.08, hh + th + 0.05, tz, 0.13, 0.11, 0.13, ['#f06292', '#ffd54f', '#ffffff', '#ba68c8', '#ff8a65', '#64b5f6'][Math.floor(r() * (meadow ? 6 : 3))]]);
        if (woods && r() < 0.25) TUFT.push([tx, hh + 0.012, tz + 0.2, 0.3, 0.02, 0.22, ['#c58b3c', '#a86b32', '#d6a24a'][Math.floor(r() * 3)]]);
      }
    });
    // ---------- the boundary: a clipped hedge all round, a stone wall with railings along the street ----------
    const HEDGE = [];
    const rim = (x, z) => { let hh = -Infinity; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) if (T.inside(x + a, z + b)) hh = Math.max(hh, gy(x + a, z + b)); return hh; };
    const isHole = (x, z) => P.water(x, z) !== null && !P.deck(x, z);
    for (let i = P.X0; i < P.X1; i++) for (let j = P.Z0; j < P.Z1; j++) {
      const x = i + 0.5, z = j + 0.5;
      if (T.inside(x, z) || isHole(x, z)) continue;
      const hh = rim(x, z);
      if (hh === -Infinity) continue;
      if (Math.abs(x) < 2.1 && z > 18) continue;
      if (j === 19 && Math.abs(x) < 15) {
        // the street side: a low stone wall with iron railings
        sb(x, 0.25, z - 0.2, 1, 0.5, 0.6, hash2(x, z) < 0.5 ? '#b9b1a3' : '#c4bcae');
        sb(x, 0.53, z - 0.2, 1.04, 0.07, 0.68, '#a39b8d');
        for (const dx of [-0.25, 0.25]) sb(x + dx, 0.95, z - 0.2, 0.06, 0.8, 0.06, '#2f3b36');
        sb(x, 1.32, z - 0.2, 1, 0.06, 0.06, '#2f3b36');
        sb(x, 0.72, z - 0.2, 1, 0.05, 0.05, '#2f3b36');
        continue;
      }
      const tall = i === -25 ? 1.55 : 1.2;
      const shadeK = 0.92 + hash2(x * 1.3, z) * 0.14;
      HEDGE.push([x, hh + tall / 2 - 0.02, z, 1, tall, 1, shade('#3f8a3a', shadeK)]);
      HEDGE.push([x, hh + tall + 0.1, z, 0.86, 0.22, 0.86, shade('#4f9a46', shadeK)]);
      if (hash2(x, z * 1.7) < 0.3) HEDGE.push([x + (hash2(z, x) - 0.5) * 0.4, hh + tall + 0.26, z, 0.4, 0.14, 0.4, shade('#5aa650', shadeK)]);
    }
    // the gate: stone pillars with lanterns, an iron arch with the park's name
    for (const sx of [-1, 1]) {
      const px = sx * 2.5, pz = 19.4;
      sb(px, 1.05, pz, 0.9, 2.1, 0.9, '#c4bcae'); sb(px, 2.18, pz, 1.06, 0.16, 1.06, '#a39b8d'); sb(px, 0.15, pz, 1.04, 0.3, 1.04, '#a39b8d');
      box(parkRoot, 0.36, 0.42, 0.36, M.lamp, px, 2.5, pz); sb(px, 2.76, pz, 0.48, 0.1, 0.48, '#2f3b36');
      solid(px - 0.5, pz - 0.5, px + 0.5, pz + 0.5);
    }
    sb(0, 3.05, 19.4, 4.2, 0.12, 0.12, '#2f3b36'); sb(0, 2.75, 19.4, 4.2, 0.06, 0.06, '#2f3b36');
    for (let k = -3; k <= 3; k++) sb(k * 0.6, 2.9, 19.4, 0.05, 0.3, 0.05, '#2f3b36');
    { const s = textSprite('🏠 Home', 0.62); s.position.set(0, 1.9, 20.6); parkRoot.add(s); }
    // the street outside the gate
    sb(0, -0.02, 22.3, 140, 0.08, 1.6, '#cfcac0'); sb(0, -0.05, 25.6, 140, 0.06, 5, '#5f6368');
    for (let k = -20; k <= 20; k++) sb(k * 3.4, -0.01, 25.6, 1.6, 0.02, 0.18, '#f4f1e8');
    sb(0, -0.02, 28.9, 140, 0.08, 1.6, '#cfcac0');
    // ---------- the entrance: a dog drinking fountain, the notice board, flower boxes ----------
    const water = { pos: new V3(-3.6, 0, 16.4), bowl: new V3(-3.6, 0, 17.05), taken: null };
    { const g = pivot(parkRoot, water.pos.x, 0, water.pos.z); box(g, 0.6, 0.6, 0.6, '#a7a39c', 0, 0.3, 0); box(g, 0.74, 0.1, 0.74, '#8c8780', 0, 0.65, 0); box(g, 0.52, 0.04, 0.52, M.water, 0, 0.71, 0); box(g, 0.1, 0.5, 0.1, '#7d8a94', 0, 0.95, -0.22); box(g, 0.1, 0.08, 0.26, '#7d8a94', 0, 1.18, -0.12); }
    box(parkRoot, 0.46, 0.1, 0.46, '#3d7fd6', water.bowl.x, 0.05, water.bowl.z); box(parkRoot, 0.34, 0.03, 0.34, M.water, water.bowl.x, 0.1, water.bowl.z);
    { const d = emojiSprite('💧', 0.42); d.position.set(water.pos.x, 1.6, water.pos.z); parkRoot.add(d); }
    round(water.pos.x, water.pos.z, 0.42);
    { const g = pivot(parkRoot, 3.8, 0, 16.8); g.rotation.y = -0.3; box(g, 0.12, 1.6, 0.12, '#6d4c41', -0.7, 0.8, 0); box(g, 0.12, 1.6, 0.12, '#6d4c41', 0.7, 0.8, 0); box(g, 1.6, 1.0, 0.1, '#8d6e4c', 0, 1.25, 0); box(g, 1.75, 0.12, 0.3, '#5d4037', 0, 1.82, 0);
      [['#fff59d', -0.4, 1.35], ['#b3e5fc', 0.15, 1.4], ['#f8bbd0', 0.45, 1.15], ['#ffffff', -0.15, 1.05]].forEach(([c, px, py]) => box(g, 0.36, 0.42, 0.02, c, px, py, 0.06)); }
    solid(2.9, 16.5, 4.7, 17.1);
    trashBin(parkRoot, 4.4, 0, 14.6); round(4.4, 14.6, 0.32);
    for (const sx of [-1, 1]) { const x = sx * 2.9, z = 18.2; sb(x, 0.25, z, 1.2, 0.5, 0.6, '#a1785a'); sb(x, 0.52, z, 1.1, 0.06, 0.5, '#5d4037'); for (let k = 0; k < 4; k++) sb(x - 0.4 + k * 0.27, 0.66, z + (k % 2 ? 0.1 : -0.1), 0.18, 0.18, 0.18, ['#f06292', '#ffd54f', '#ba68c8', '#ff8a65'][k]); solid(x - 0.6, z - 0.3, x + 0.6, z + 0.3); }
    // ---------- the plaza and its fountain ----------
    const FX = P.PLAZA.x, FZ = P.PLAZA.z;
    sb(FX, 0.22, FZ, 4.4, 0.44, 3.2, '#bdb3a2'); sb(FX, 0.22, FZ, 3.2, 0.44, 4.4, '#bdb3a2');
    sb(FX, 0.47, FZ, 4.5, 0.08, 3.3, '#a69c8c'); sb(FX, 0.47, FZ, 3.3, 0.08, 4.5, '#a69c8c');
    const FW = waterize(new THREE.MeshLambertMaterial({ color: '#62b0e3', emissive: '#0b2a44', emissiveIntensity: 0.3 }), 'still');
    box(parkRoot, 3.9, 0.06, 2.7, FW, FX, 0.42, FZ); box(parkRoot, 2.7, 0.06, 3.9, FW, FX, 0.42, FZ);
    sb(FX, 0.9, FZ, 0.7, 1.2, 0.7, '#b3a998'); sb(FX, 1.55, FZ, 1.9, 0.18, 1.9, '#a69c8c'); box(parkRoot, 1.6, 0.05, 1.6, FW, FX, 1.66, FZ);
    sb(FX, 1.95, FZ, 0.4, 0.6, 0.4, '#b3a998'); sb(FX, 2.3, FZ, 0.8, 0.12, 0.8, '#a69c8c'); sb(FX, 2.45, FZ, 0.22, 0.2, 0.22, '#c9bfae');
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) box(parkRoot, dx ? 0.06 : 1.3, 0.75, dz ? 0.06 : 1.3, glassish(), FX + dx * 0.97, 1.2, FZ + dz * 0.97);
    solid(FX - 2.25, FZ - 1.65, FX + 2.25, FZ + 1.65); solid(FX - 1.65, FZ - 2.25, FX + 1.65, FZ + 2.25);
    const jets = [];
    { const g = pivot(parkRoot); g.userData.noBake = true; for (let k = 0; k < 24; k++) jets.push(box(g, 0.12, 0.12, 0.12, k % 3 ? '#e3f4ff' : '#bfe6ff', FX, 2.5, FZ)); }
    // benches facing the fountain, lamps between the paths, round flower beds
    const bench = (x, z, rot, style = 'wood') => {
      const g = buildBench(style);
      g.position.set(x, gy(x, z), z);
      g.rotation.y = rot;
      g.userData.seat = 1;
      parkRoot.add(g);
      const c = Math.abs(Math.cos(rot)), s = Math.abs(Math.sin(rot));
      if (c > 0.95 || s > 0.95) { const ax = c > 0.5 ? 0.82 : 0.3, az = c > 0.5 ? 0.3 : 0.82; solid(x - ax, z - az, x + ax, z + az, { seat: true }); }
      else colliders.push({ x, z, r: 0.72, seat: true });
      return g;
    };
    const faceTo = (x, z, tx, tz) => Math.atan2(tx - x, tz - z);
    for (const a of [45, 135, 225, 315]) { const t = (a * Math.PI) / 180, x = FX + Math.sin(t) * 3.9, z = FZ + Math.cos(t) * 3.9; bench(x, z, faceTo(x, z, FX, FZ)); }
    for (const a of [30, 330]) { const t = (a * Math.PI) / 180, x = FX + Math.sin(t) * 4.9, z = FZ + Math.cos(t) * 4.9; parkLamp(parkRoot, x, gy(x, z), z); round(x, z, 0.22); }
    for (const a of [67, 113, 247, 293]) {
      const t = (a * Math.PI) / 180, x = FX + Math.sin(t) * 5.6, z = FZ + Math.cos(t) * 5.6;
      sb(x, 0.15, z, 1.4, 0.3, 1.4, '#a39b8d'); sb(x, 0.32, z, 1.2, 0.06, 1.2, '#5d4037');
      for (let k = 0; k < 7; k++) sb(x + (r() - 0.5) * 0.9, 0.46, z + (r() - 0.5) * 0.9, 0.2, 0.2, 0.2, ['#f06292', '#ffd54f', '#ffffff', '#ba68c8'][k % 4]);
      sb(x, 0.55, z, 0.4, 0.4, 0.4, '#5aa64a');
      round(x, z, 0.8);
    }
    // ---------- along the loop path: lamps, benches, bins ----------
    const L = P.LOOP, nL = L.length;
    const along = (t) => { const k = Math.floor(t * nL) % nL, a = L[k], b = L[(k + 1) % nL]; const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; return { x: a[0], z: a[1], nx: dz / l, nz: -dx / l }; };
    // the loop runs clockwise as seen from above (n points outward)
    const out = (p, d) => [p.x + p.nx * d, p.z + p.nz * d];
    const lampsAt = [0.06, 0.2, 0.33, 0.47, 0.6, 0.74, 0.87];
    for (const t of lampsAt) { const p = along(t); const [x, z] = out(p, 1.75); if (!T.inside(x, z) || P.kind(x, z) === 'gravel') continue; parkLamp(parkRoot, x, gy(x, z), z); round(x, z, 0.22); }
    const benchAt = [0.13, 0.4, 0.66, 0.8];
    for (const t of benchAt) {
      const p = along(t); const [x, z] = out(p, -1.9);
      const rot = Math.round(Math.atan2(-p.nx, -p.nz) / (Math.PI / 2)) * (Math.PI / 2) + Math.PI;
      if (!T.inside(x, z)) continue;
      bench(x, z, rot);
      const [bx2, bz2] = [x + Math.cos(rot) * 1.3, z - Math.sin(rot) * 1.3];
      if (T.inside(bx2, bz2)) { trashBin(parkRoot, bx2, gy(bx2, bz2), bz2); round(bx2, bz2, 0.3); }
    }
    // ---------- the big lawn: an old oak on its knoll, picnic blankets ----------
    oakTree(parkRoot, 5.4, gy(5.4, -1.8), -1.8, r, 1.45); round(5.4, -1.8, 0.62);
    for (const [x, z, c] of [[1.2, 1.6, '#e53935'], [9.6, -5.4, '#3d7fd6']]) {
      const hh = gy(x, z);
      for (let a = 0; a < 4; a++) for (let b = 0; b < 3; b++) sb(x - 0.75 + a * 0.5, hh + 0.02, z - 0.5 + b * 0.5, 0.5, 0.03, 0.5, (a + b) % 2 ? c : '#ffffff');
      sb(x + 0.6, hh + 0.2, z + 0.3, 0.5, 0.32, 0.36, '#c8a165'); sb(x + 0.6, hh + 0.45, z + 0.3, 0.06, 0.2, 0.36, '#8d6e4c');
      sb(x - 0.4, hh + 0.08, z - 0.1, 0.16, 0.1, 0.16, '#f44336'); sb(x - 0.2, hh + 0.09, z + 0.2, 0.18, 0.12, 0.14, '#fff59d');
    }
    for (const [x, z] of [[-3.6, -7.6], [12.2, 1.4], [8.4, -8.6], [-4.8, 2.6]]) { birchTree(parkRoot, x, gy(x, z), z, r, 1); round(x, z, 0.25); }
    // ---------- the pond: a jetty, a willow, stones along the shore ----------
    { const JT = P.JETTY, top = -0.4;
      for (let z = JT.z0 + 0.15; z < JT.z1 + 0.6; z += 0.36) sb((JT.x0 + JT.x1) / 2, top - 0.05, z, JT.x1 - JT.x0, 0.08, 0.3, hash2(z, 1) < 0.5 ? '#a37a52' : '#98704a');
      for (const x of [JT.x0 + 0.08, JT.x1 - 0.08]) sb(x, top - 0.04, (JT.z0 + JT.z1) / 2 + 0.3, 0.1, 0.1, JT.z1 - JT.z0 + 0.6, '#7a5a3c');
      for (const [x, z] of [[JT.x0 + 0.1, JT.z0 + 0.1], [JT.x1 - 0.1, JT.z0 + 0.1], [JT.x0 + 0.1, JT.z0 + 2], [JT.x1 - 0.1, JT.z0 + 2]]) sb(x, -0.85, z, 0.18, 1.0, 0.18, '#6b4f36');
      for (const x of [JT.x0 + 0.12, JT.x1 - 0.12]) { box(parkRoot, 0.1, 0.9, 0.1, '#5d4037', x, top + 0.45, JT.z0 + 0.15); box(parkRoot, 0.22, 0.24, 0.22, M.lamp, x, top + 0.98, JT.z0 + 0.15); }
      sb((JT.x0 + JT.x1) / 2, top + 0.45, JT.z0 + 0.12, JT.x1 - JT.x0 - 0.2, 0.06, 0.06, '#5d4037');
      solid(JT.x0 - 0.2, JT.z0 - 0.4, JT.x1 + 0.2, JT.z0 + 0.22);
    }
    willowTree(parkRoot, -21.8, gy(-21.8, -0.4), -0.4, r, 1); round(-21.8, -0.4, 0.4);
    const shoreRocks = [];
    P.cells((i, j, x, z) => {
      if (!T.inside(x, z) || P.kind(x, z) || P.deck(x, z) || P.zone(x, z)) return;
      if (P.waterDist(x, z) > 1.1 || r() > 0.11) return;
      const rx = x + (r() - 0.5) * 0.3, rz = z + (r() - 0.5) * 0.3;
      if (shoreRocks.some(([a, b]) => Math.hypot(a - rx, b - rz) < 2.2) || Math.abs(rx + 16) < 2.2 && rz > -4) return;
      shoreRocks.push([rx, rz]);
      rock(parkRoot, rx, gy(rx, rz), rz, r, 0.55 + r() * 0.3); round(rx, rz, 0.32);
    });
    // ---------- the creek: a spring in the rocks, a little wooden bridge ----------
    { const sx = P.creekX(-22.6), sz = -22.9, hh = gy(sx + 2, sz);
      for (const [dx, dz, s] of [[-1.5, 0.1, 1.2], [1.5, 0, 1.1], [-0.4, -0.7, 1.3], [0.7, -0.8, 1.0], [-2.6, -0.6, 0.9], [2.4, -0.7, 0.8]]) { rock(parkRoot, sx + dx, hh, sz + dz, r, s, true); round(sx + dx, sz + dz, 0.45 * s); }
      const w0 = P.water(sx, -21.5);
      const top = hh + 0.75, bot = (w0 === null ? hh : w0) + 0.02;
      for (let k = 0; k < 3; k++) { const y1 = top - (top - bot) * (k / 3), y2 = top - (top - bot) * ((k + 1) / 3); sb(sx, (y1 + y2) / 2, sz + 0.25 + k * 0.28, 0.8 - k * 0.1, y1 - y2, 0.1, k % 2 ? '#cfeeff' : '#e6f7ff'); sb(sx, y2 + 0.02, sz + 0.38 + k * 0.28, 0.85, 0.04, 0.2, '#ffffff'); } }
    { const B = P.BRIDGE; let deckCells = [];
      P.cells((i, j, x, z) => { if (P.deck(x, z) === 'bridge') deckCells.push([x, z, gy(x, z)]); });
      for (const [x, z, hh] of deckCells) {
        for (let k = 0; k < 3; k++) sb(x - 0.33 + k * 0.33, hh - 0.04, z, 0.3, 0.08, 1, hash2(x + k, z) < 0.5 ? '#a37a52' : '#98704a');
        sb(x, hh - 0.25, z, 1, 0.12, 0.9, '#6b4f36');
      }
      const xs = deckCells.map((c) => c[0]), x0 = Math.min(...xs) - 0.5, x1 = Math.max(...xs) + 0.5, top = Math.max(...deckCells.map((c) => c[2]));
      for (const z of [B.z0 + 0.26, B.z1 - 0.06]) {
        for (let x = x0; x <= x1 + 0.01; x += (x1 - x0) / 3) sb(x, top + 0.35, z, 0.12, 0.7, 0.12, '#6b4f36');
        sb((x0 + x1) / 2, top + 0.68, z, x1 - x0 + 0.2, 0.1, 0.12, '#7a5a3c');
        sb((x0 + x1) / 2, top + 0.38, z, x1 - x0, 0.06, 0.08, '#7a5a3c');
      }
    }
    // ---------- the woods: oaks, pines and birches, a fallen log, stumps, mushrooms, ferns ----------
    const trees = [];
    const clearOf = (x, z, d) => !trees.some(([a, b]) => Math.hypot(a - x, b - z) < d);
    const free = (x, z, m = 1.2) => {
      for (const [a, b] of [[0, 0], [m, 0], [-m, 0], [0, m], [0, -m]]) { const px = x + a, pz = z + b; if (!T.inside(px, pz) || P.kind(px, pz) || P.deck(px, pz) || P.waterDist(px, pz) < 1.5) return false; }
      return true;
    };
    for (let tries = 0; tries < 2400 && trees.length < 46; tries++) {
      const x = -24 + r() * 47, z = -25 + r() * 10.5;
      if (z > -15.2 || P.zone(x, z) || inPoly(P.HILL, x, z) || !free(x, z) || !clearOf(x, z, 2.5)) continue;
      trees.push([x, z]);
      const k = r(), y = gy(x, z);
      if (k < 0.45) pineTree(parkRoot, x, y, z, r, 0.9 + r() * 0.35); else if (k < 0.75) oakTree(parkRoot, x, y, z, r, 0.8 + r() * 0.3); else birchTree(parkRoot, x, y, z, r, 0.9 + r() * 0.3);
      round(x, z, k < 0.45 ? 0.3 : 0.38);
    }
    { const lx = -6.5, lz = -20.6, y = gy(lx, lz); const g = pivot(parkRoot, lx, y, lz); g.rotation.y = 0.35; box(g, 3.2, 0.5, 0.5, '#7b5a3c', 0, 0.25, 0); box(g, 0.04, 0.44, 0.44, '#cfae7e', 1.62, 0.25, 0); box(g, 0.6, 0.08, 0.4, '#7cb342', -0.6, 0.52, 0); box(g, 0.14, 0.16, 0.14, '#e53935', 0.8, 0.58, 0.1); box(g, 0.2, 0.05, 0.2, '#ffffff', 0.8, 0.66, 0.1);
      const c = Math.cos(0.35), s = Math.sin(0.35); for (let t = -1.5; t <= 1.5; t += 0.5) round(lx + t * c, lz - t * s, 0.3); }
    for (const [x, z] of [[9.6, -21], [-1.4, -23.2], [18.4, -20.6], [-20.6, -21.2]]) { if (!free(x, z, 0.4)) continue; const y = gy(x, z); sb(x, y + 0.18, z, 0.62, 0.36, 0.62, '#8d6e4c'); sb(x, y + 0.37, z, 0.54, 0.02, 0.54, '#d7b98c'); round(x, z, 0.35); }
    for (let k = 0; k < 40; k++) {
      const x = -24 + r() * 46, z = -25 + r() * 10;
      if (z > -15.5 || !T.inside(x, z) || P.kind(x, z) || P.waterDist(x, z) < 1.2 || inPoly(P.HILL, x, z)) continue;
      const y = gy(x, z);
      if (k % 3 === 0) { sb(x, y + 0.07, z, 0.08, 0.14, 0.08, '#f5ecd9'); sb(x, y + 0.17, z, 0.2, 0.08, 0.2, k % 2 ? '#e53935' : '#a1785a'); }
      else for (let f = 0; f < 4; f++) sb(x + (f % 2 ? 0.18 : -0.18), y + 0.18, z + (f < 2 ? 0.18 : -0.18), 0.12, 0.36, 0.3, f % 2 ? '#4f9a45' : '#5aa650');
    }
    // a little clearing at the end of the woodland trail: a ring of stones and a log seat
    { const cx = -22.6, cz = -20.4, y = gy(cx, cz);
      for (let k = 0; k < 7; k++) { const a = (k / 7) * Math.PI * 2, x = cx + Math.cos(a) * 1.8, z = cz + Math.sin(a) * 1.5; if (!T.inside(x, z)) continue; sb(x, gy(x, z) + 0.12, z, 0.4, 0.24, 0.36, '#a7a29b'); }
      const g = buildBench('log'); g.position.set(cx + 0.4, y, cz - 2.1); g.userData.seat = 1; parkRoot.add(g); solid(cx - 0.35, cz - 2.35, cx + 1.15, cz - 1.85, { seat: true }); }
    // a birdhouse on a post by the trail
    { const x = 7.4, z = -16, y = gy(x, z); sb(x, y + 0.9, z, 0.1, 1.8, 0.1, '#7a5a3c'); sb(x, y + 1.95, z, 0.5, 0.45, 0.45, '#ef9a9a'); sb(x, y + 2.25, z, 0.62, 0.12, 0.58, '#8d5a34'); sb(x, y + 1.98, z + 0.23, 0.12, 0.12, 0.02, '#3b2a1e'); round(x, z, 0.2); }
    // ---------- the hill: a pavilion on top, a telescope, the cliff with its grotto ----------
    { const cx = P.TOP.x, cz = P.TOP.z, y = gy(cx, cz);
      sb(cx, y + 0.06, cz, 4.4, 0.12, 4.4, '#cfc6b6'); sb(cx, y + 0.13, cz, 3.8, 0.04, 3.8, '#d9d1c2');
      for (const [dx, dz] of [[-1.85, -1.85], [1.85, -1.85], [-1.85, 1.85], [1.85, 1.85]]) { sb(cx + dx, y + 1.25, cz + dz, 0.22, 2.3, 0.22, '#f4efe6'); round(cx + dx, cz + dz, 0.2); }
      // an open roof of slats: you can see through it from above
      for (const s2 of [-1, 1]) { sb(cx + s2 * 1.85, y + 2.45, cz, 0.2, 0.2, 4.1, '#f4efe6'); sb(cx, y + 2.45, cz + s2 * 1.85, 4.1, 0.2, 0.2, '#f4efe6'); }
      for (let k = -4; k <= 4; k++) sb(cx + k * 0.46, y + 2.62, cz, 0.12, 0.14, 4.5, '#e9e1d2');
      for (let k = 0; k < 26; k++) { const a = r() * Math.PI * 2, d = 1.6 + r() * 0.5; sb(cx + Math.cos(a) * d, y + 2.75 + r() * 0.1, cz + Math.sin(a) * d, 0.35, 0.18, 0.35, r() < 0.35 ? '#ce93d8' : r() < 0.5 ? '#5aa64a' : '#6cb85a'); }
      for (const [dx, dz] of [[-1.85, -1.85], [1.85, 1.85]]) for (let k = 0; k < 6; k++) sb(cx + dx + (r() - 0.5) * 0.25, y + 0.3 + k * 0.38, cz + dz + (r() - 0.5) * 0.25, 0.2, 0.22, 0.2, k % 2 ? '#5aa64a' : '#ce93d8');
      for (const [dx, dz] of [[-1.85, 0], [1.85, 0], [0, -1.85]]) sb(cx + dx, y + 0.6, cz + dz, dx ? 0.08 : 3.5, 0.08, dz ? 0.08 : 3.5, '#f4efe6');
      box(parkRoot, 0.3, 0.35, 0.3, M.lamp, cx, y + 2.15, cz); sb(cx, y + 2.36, cz, 0.04, 0.12, 0.04, '#2f3b36');
      const flag = pivot(parkRoot, cx + 1.85, y + 2.55, cz - 1.85); flag.userData.noBake = true; box(flag, 0.05, 0.9, 0.05, '#5d4037', 0, 0.45, 0); const cloth = pivot(flag, 0, 0.75, 0); box(cloth, 0.6, 0.32, 0.03, '#e53935', 0.32, 0, 0);
      bench(cx, cz - 1.25, 0, 'wood');
      // the coin telescope on the rim, looking out east
      const tx = 38.4, tz = -17.8, ty = gy(tx, tz);
      { const g = pivot(parkRoot, tx, ty, tz); g.rotation.y = -0.6; box(g, 0.14, 0.95, 0.14, '#455a64', 0, 0.48, 0); box(g, 0.56, 0.24, 0.24, '#546e7a', 0.12, 1.0, 0); box(g, 0.1, 0.18, 0.18, '#90caf9', 0.42, 1.02, 0); box(g, 0.36, 0.06, 0.36, '#37474f', 0, 0.03, 0); }
      round(tx, tz, 0.35);
      flagAnim = (t) => { cloth.rotation.y = Math.sin(t * 2.2) * 0.35; cloth.scale.x = 0.9 + Math.sin(t * 3.1) * 0.1; };
    }
    for (const [x, z, s] of [[27.2, -16.4, 0.9], [30.2, -8.6, 0.75], [40.4, -20.6, 0.8], [27.8, -21.6, 0.85]]) { if (!free(x, z, 0.5) && !inPoly(P.HILL, x, z)) continue; oakTree(parkRoot, x, gy(x, z), z, r, s); round(x, z, 0.32); }
    for (const [x, z] of [[25.4, -13.8], [36.8, -21], [29.6, -19.6], [39.6, -9.4]]) { shrub(parkRoot, x, gy(x, z), z, r, 0.9, ['#ffd54f', '#ffffff']); round(x, z, 0.45); }
    for (const [x, z] of [[24.6, -11.6], [30.6, -10.4], [37.2, -12.4]]) { parkLamp(parkRoot, x, gy(x, z), z); round(x, z, 0.22); }
    { const x = 23.2, z = -12.2, y = gy(x, z); sb(x, y + 0.7, z, 0.1, 1.4, 0.1, '#7a5a3c'); const s2 = textSprite('⛰️ Lookout', 0.36); s2.position.set(x, y + 1.7, z); parkRoot.add(s2); round(x, z, 0.18); }
    // rocks along the foot of the cliff, ivy on its face
    for (let z = -20; z <= -7; z += 1.1) {
      const x = z > -10.6 ? 44.4 - (z + 10.6) * 0.8 : 44.5;
      if (z > -16.4 && z < -12.6) continue;                      // the grotto's mouth
      if (r() < 0.6) { rock(parkRoot, x + 0.4, 0, z, r, 0.5 + r() * 0.4, false); round(x + 0.4, z, 0.3); }
    }
    P.cells((i, j, x, z) => {
      if (!inPoly(P.HILL, x, z) || !T.inside(x + 1, z) || gy(x, z) - gy(x + 1, z) < 0.8 || P.GROTTO && x > P.GROTTO.x0 - 1 && z > P.GROTTO.z0 && z < P.GROTTO.z1) return;
      for (let k = 0; k < 2; k++) if (r() < 0.6) { const yy = gy(x + 1, z) + 0.3 + r() * (gy(x, z) - gy(x + 1, z) - 0.4); sb(x + 0.52, yy, z + (r() - 0.5) * 0.7, 0.06, 0.3 + r() * 0.5, 0.25, r() < 0.5 ? '#5f9e45' : '#4f8f3c'); }
    });
    // the grotto: a lantern, an old crate and the cat that naps there
    box(parkRoot, 0.22, 0.24, 0.22, M.lamp, 41.2, 1.0, -15.6);
    sb(41.2, 0.82, -15.6, 0.06, 0.12, 0.06, '#2f3b36');
    { const cat = buildCritter('cat'); cat.position.set(41.4, 0.4, -13.8); cat.rotation.y = 1.2; parkRoot.add(cat); }
    sb(41.4, 0.2, -13.8, 0.7, 0.4, 0.6, '#8d6e4c'); round(41.4, -13.8, 0.45);
    for (const [x, z] of [[40.5, -15.3], [40.4, -13.4]]) { rock(parkRoot, x, 0, z, r, 0.45, false); round(x, z, 0.28); }
    // ---------- the east meadow: an apple tree on its knoll, picnic tables, beehives, birches ----------
    appleTree(parkRoot, 29, gy(29, 8.4), 8.4, r, 1.2); round(29, 8.4, 0.45);
    for (const [x, z] of [[29.8, 9.8], [28.1, 9.3], [30.4, 7.6]]) sb(x, gy(x, z) + 0.09, z, 0.18, 0.18, 0.18, '#d32f2f');
    const picnicTable = (x, z, rot) => {
      const g = pivot(parkRoot, x, gy(x, z), z); g.rotation.y = rot;
      box(g, 2.0, 0.1, 0.9, '#a37a52', 0, 0.78, 0); for (const sz of [-0.75, 0.75]) box(g, 2.0, 0.08, 0.32, '#98704a', 0, 0.46, sz);
      for (const sx of [-0.8, 0.8]) { box(g, 0.1, 0.8, 0.1, '#7a5a3c', sx, 0.4, -0.3); box(g, 0.1, 0.8, 0.1, '#7a5a3c', sx, 0.4, 0.3); box(g, 0.1, 0.1, 1.8, '#7a5a3c', sx, 0.38, 0); }
      const along2 = Math.abs(Math.cos(rot)) > 0.5; solid(x - (along2 ? 1.05 : 0.95), z - (along2 ? 0.95 : 1.05), x + (along2 ? 1.05 : 0.95), z + (along2 ? 0.95 : 1.05));
    };
    picnicTable(P.PICNIC.x - 1.3, P.PICNIC.z - 0.4, 0); picnicTable(P.PICNIC.x + 1.4, P.PICNIC.z + 1.0, Math.PI / 2);
    { const x = P.PICNIC.x + 0.8, z = P.PICNIC.z - 2.4, y = gy(x, z); sb(x, y + 0.4, z, 0.5, 0.8, 0.5, '#455a64'); sb(x, y + 0.85, z, 0.7, 0.12, 0.5, '#263238'); sb(x, y + 0.92, z, 0.6, 0.03, 0.4, '#9e9e9e'); round(x, z, 0.4); }
    trashBin(parkRoot, P.PICNIC.x - 2.6, gy(P.PICNIC.x - 2.6, P.PICNIC.z + 1.6), P.PICNIC.z + 1.6); round(P.PICNIC.x - 2.6, P.PICNIC.z + 1.6, 0.3);
    const bees = [];
    for (const [x, z] of [[41.2, 4.2], [42.4, 2.8]]) {
      const y = gy(x, z);
      sb(x, y + 0.15, z, 0.8, 0.3, 0.8, '#8d6e4c'); sb(x, y + 0.45, z, 0.7, 0.3, 0.7, '#f5f0e1'); sb(x, y + 0.75, z, 0.7, 0.3, 0.7, '#ffe082'); sb(x, y + 0.97, z, 0.86, 0.12, 0.86, '#8d6e4c'); sb(x, y + 0.36, z + 0.36, 0.3, 0.06, 0.04, '#3b2a1e');
      round(x, z, 0.5);
      const g = pivot(parkRoot, x, y + 0.9, z); g.userData.noBake = true; for (let k = 0; k < 4; k++) bees.push({ m: box(g, 0.07, 0.06, 0.07, '#ffca28', 0, 0, 0), o: r() * 6, rr: 0.5 + r() * 0.5 });
    }
    for (const [x, z] of [[38.6, -2.6], [40.4, -1.2], [37.6, -0.4], [41.6, 0.4], [21.2, 11.8], [23.4, 13.4]]) { birchTree(parkRoot, x, gy(x, z), z, r, 1.05); round(x, z, 0.25); }
    // an old stone wall, half fallen down, with flowers growing out of it
    { const y = 0; for (let k = 0; k < 6; k++) { const x = 21.6 + k * 0.9, z = 5.4 + k * 0.25, hh = k === 2 ? 0.3 : 0.55 + hash2(k, 3) * 0.3; sb(x, gy(x, z) + hh / 2, z, 0.9, hh, 0.6, hash2(k, 1) < 0.5 ? '#a7a29b' : '#b3aca2'); if (k % 2) sb(x, gy(x, z) + hh + 0.07, z, 0.2, 0.14, 0.2, '#f06292'); solid(x - 0.45, z - 0.3, x + 0.45, z + 0.3); } void y; }
    // ---------- the playground ----------
    const PL = P.PLAY;
    for (let x = PL.x0; x < PL.x1; x += 1) { if (x === PL.x0) continue; sb(x + 0.5, 0.08, PL.z0 + 0.1, 1, 0.16, 0.2, '#a37a52'); sb(x + 0.5, 0.08, PL.z1 - 0.1, 1, 0.16, 0.2, '#a37a52'); }
    for (let z = PL.z0; z < PL.z1; z += 1) { sb(PL.x1 - 0.1, 0.08, z + 0.5, 0.2, 0.16, 1, '#a37a52'); if (Math.abs(z + 0.5 - 12.6) > 1.2) sb(PL.x0 + 0.1, 0.08, z + 0.5, 0.2, 0.16, 1, '#a37a52'); }
    // swings
    const swings = [];
    { const x = 13.2, z = 12.2;
      for (const sx of [-1.6, 1.6]) for (const sz of [-0.55, 0.55]) { const p = box(parkRoot, 0.12, 2.5, 0.12, '#e53935', x + sx, 1.2, z + sz); p.rotation.x = sz > 0 ? -0.2 : 0.2; }
      sb(x, 2.42, z, 3.5, 0.14, 0.14, '#c62828');
      for (const sx of [-0.7, 0.7]) { const g = pivot(parkRoot, x + sx, 2.38, z); g.userData.noBake = true; box(g, 0.03, 1.9, 0.03, '#9e9e9e', -0.22, -0.95, 0); box(g, 0.03, 1.9, 0.03, '#9e9e9e', 0.22, -0.95, 0); box(g, 0.6, 0.06, 0.32, '#3d7fd6', 0, -1.9, 0); swings.push(g); }
      solid(x - 1.85, z - 1.3, x + 1.85, z + 1.3); }
    // the slide: a tower with a ladder and a roof, and a yellow slide down
    { const x = 9.4, z = 15.2;
      for (const [dx, dz] of [[-0.6, -0.6], [0.6, -0.6], [-0.6, 0.6], [0.6, 0.6]]) sb(x + dx, 1.2, z + dz, 0.14, 2.4, 0.14, '#8d6e4c');
      sb(x, 1.3, z, 1.4, 0.12, 1.4, '#a37a52'); sb(x, 2.5, z, 1.7, 0.16, 1.7, '#3d7fd6'); sb(x, 2.68, z, 1.1, 0.2, 1.1, '#3d7fd6');
      for (let k = 0; k < 4; k++) sb(x - 0.85, 0.3 + k * 0.28, z, 0.08, 0.06, 0.6, '#8d6e4c');
      const sl = box(parkRoot, 0.7, 0.08, 2.4, '#ffca28', x, 0.68, z - 1.6); sl.rotation.x = -0.5;
      for (const sx of [-0.36, 0.36]) { const e = box(parkRoot, 0.06, 0.18, 2.4, '#ffb300', x + sx, 0.76, z - 1.6); e.rotation.x = -0.5; }
      solid(x - 1.0, z - 2.7, x + 0.8, z + 0.8); }
    // a seesaw (it tips now and then) and a little spring duck
    const seesaw = pivot(parkRoot, 10.2, 0.42, 11.4); seesaw.userData.noBake = true;
    box(parkRoot, 0.3, 0.42, 0.3, '#8d6e4c', 10.2, 0.21, 11.4);
    box(seesaw, 2.8, 0.1, 0.3, '#ef6c00', 0, 0.05, 0); for (const sx of [-1.25, 1.25]) box(seesaw, 0.06, 0.3, 0.3, '#5d4037', sx, 0.2, 0);
    solid(8.7, 11.1, 11.7, 11.7);
    { const x = 14.6, z = 15.8; sb(x, 0.2, z, 0.1, 0.4, 0.1, '#9e9e9e'); sb(x, 0.6, z, 0.5, 0.4, 0.3, '#ffeb3b'); sb(x + 0.25, 0.9, z, 0.24, 0.28, 0.26, '#ffeb3b'); sb(x + 0.42, 0.88, z, 0.12, 0.06, 0.12, '#ff9800'); round(x, z, 0.4); }
    // sandcastle with a bucket and spade
    sb(11.6, 0.15, 13.9, 0.6, 0.3, 0.6, '#e2c48d'); sb(11.6, 0.4, 13.9, 0.3, 0.2, 0.3, '#e2c48d'); sb(11.6, 0.56, 13.9, 0.04, 0.14, 0.02, '#e53935'); sb(12.2, 0.12, 14.3, 0.22, 0.24, 0.22, '#e53935'); sb(12.5, 0.04, 14.1, 0.08, 0.04, 0.4, '#3d7fd6');
    // ---------- the flower garden west of the plaza: raised beds, a pergola with a bench, a sundial ----------
    const BEDC = [['#f06292', '#ec407a'], ['#ffd54f', '#ffca28'], ['#ba68c8', '#9575cd'], ['#ff8a65', '#ffffff']];
    [[-14.4, 11], [-9.6, 11], [-14.4, 14.6], [-9.6, 14.6]].forEach(([x, z], k) => {
      const w = 3.2, d = 1.4;
      sb(x, 0.2, z, w, 0.4, d, '#a1785a'); sb(x, 0.41, z, w - 0.16, 0.04, d - 0.16, '#6d4c3a');
      for (let a = 0; a < 7; a++) for (let b = 0; b < 2; b++) { const fx = x - w / 2 + 0.35 + a * 0.42, fz = z - 0.32 + b * 0.62; sb(fx, 0.55, fz, 0.07, 0.26, 0.07, '#558b2f'); sb(fx, 0.72, fz, 0.2, 0.16, 0.2, BEDC[k][(a + b) % 2]); }
      solid(x - w / 2, z - d / 2, x + w / 2, z + d / 2);
    });
    { const x = -12, z = 12.8; sb(x, 0.45, z, 0.45, 0.9, 0.45, '#cfc7b8'); sb(x, 0.95, z, 0.75, 0.1, 0.75, '#b9b1a3'); const g = box(parkRoot, 0.04, 0.3, 0.4, '#8d6e4c', x, 1.12, z); g.rotation.z = 0.5; round(x, z, 0.4); }
    { const x = -12, z = 16.9;
      for (const sx of [-1.4, 1.4]) for (const sz of [-0.5, 0.5]) { sb(x + sx, 1.2, z + sz, 0.14, 2.4, 0.14, '#f4efe6'); round(x + sx, z + sz, 0.12); }
      for (let k = 0; k < 6; k++) sb(x - 1.4 + k * 0.56, 2.45, z, 0.1, 0.1, 1.5, '#f4efe6');
      sb(x, 2.38, z - 0.5, 3.1, 0.1, 0.1, '#f4efe6'); sb(x, 2.38, z + 0.5, 3.1, 0.1, 0.1, '#f4efe6');
      for (let k = 0; k < 14; k++) sb(x - 1.5 + r() * 3, 2.5 + r() * 0.15, z + (r() - 0.5) * 1.3, 0.3, 0.2, 0.3, r() < 0.5 ? '#6fae52' : '#ce93d8');
      for (const sx of [-1.4, 1.4]) for (let k = 0; k < 5; k++) sb(x + sx + (r() - 0.5) * 0.2, 0.4 + k * 0.42, z - 0.55, 0.22, 0.24, 0.1, k % 2 ? '#6fae52' : '#ce93d8');
      bench(x, z, Math.PI, 'wood'); }
    // ---------- the rose garden, behind the west hedge: rose beds, a birdbath, an arch over the gap ----------
    const G = P.GARDEN, GY = -0.25;
    const ROSE = ['#e53950', '#f48fb1', '#ffffff', '#ffd54f', '#c2185b'];
    const roseBed = (x0, z0, x1, z1, k0) => {
      sb((x0 + x1) / 2, GY + 0.15, (z0 + z1) / 2, x1 - x0, 0.3, z1 - z0, '#9e958a');
      sb((x0 + x1) / 2, GY + 0.31, (z0 + z1) / 2, x1 - x0 - 0.2, 0.04, z1 - z0 - 0.2, '#6d4c3a');
      let k = k0;
      for (let x = x0 + 0.55; x < x1 - 0.3; x += 0.95) for (let z = z0 + 0.55; z < z1 - 0.3; z += 0.95) {
        sb(x, GY + 0.62, z, 0.62, 0.55, 0.62, (k & 1) ? '#3f7f3a' : '#478a40');
        for (const [dx, dz] of [[-0.2, 0.25], [0.25, 0.1], [0, -0.25], [-0.2, -0.05], [0.2, -0.22]]) sb(x + dx, GY + 0.95, z + dz, 0.16, 0.14, 0.16, ROSE[(k + Math.round(dx * 10)) % ROSE.length]);
        k++;
      }
      solid(x0, z0, x1, z1);
    };
    roseBed(G.x0 + 0.4, G.z0 + 0.4, -30.3, -6.8, 0); roseBed(-27.7, G.z0 + 0.4, G.x1 - 0.4, -6.8, 1);
    roseBed(G.x0 + 0.4, -4.2, -30.3, G.z1 - 0.4, 2); roseBed(-27.7, -4.2, G.x1 - 0.4, -3.15, 3);
    roseBed(-27.7, -1.85, G.x1 - 0.4, G.z1 - 0.4, 4);
    { const x = -29, z = -5.5; sb(x, GY + 0.35, z, 0.5, 0.7, 0.5, '#d8d0c2'); sb(x, GY + 0.8, z, 1.1, 0.16, 1.1, '#cfc7b8'); box(parkRoot, 0.9, 0.04, 0.9, WMAT, x, GY + 0.9, z); sb(x + 0.3, GY + 0.98, z - 0.2, 0.14, 0.12, 0.2, '#90a4ae'); round(x, z, 0.6); }
    { const x = -24.5, z = -2.5;
      for (const sz of [-0.62, 0.62]) sb(x, 1.15, z + sz, 0.2, 2.3, 0.2, '#f4efe6');
      for (let k = 0; k < 5; k++) { const a = (k / 4) * Math.PI; sb(x, 2.3 + Math.sin(a) * 0.35, z + Math.cos(a) * 0.62, 0.24, 0.14, 0.3, '#f4efe6'); }
      for (let k = 0; k < 12; k++) sb(x + (r() - 0.5) * 0.4, 0.6 + r() * 2.0, z + (r() < 0.5 ? -0.7 : 0.7), 0.18, 0.18, 0.18, k % 3 ? '#4f8f3c' : '#e53950'); }
    bench(-29, G.z0 + 0.9, 0, 'stone');
    for (const [x, z] of [[-32.2, -5.5], [-25.8, -5.5]]) { box(parkRoot, 0.1, 1.0, 0.1, '#2f3b36', x, GY + 0.5, z); box(parkRoot, 0.26, 0.3, 0.26, M.lamp, x, GY + 1.1, z); round(x, z, 0.15); }
    // lilacs either side of the gap: from the lawn it just looks like the hedge goes on
    for (const [x, z] of [[-23.2, -4.3], [-23.2, -0.7]]) { shrub(parkRoot, x, gy(x, z), z, r, 1.15, ['#b39ddb', '#9575cd', '#d1c4e9']); round(x, z, 0.55); }
    for (const [x, z] of [[-22.2, -2.9], [-21.4, -2.1], [-22.6, -1.8]]) sb(x, gy(x, z) + 0.015, z, 0.12, 0.02, 0.1, '#e53950');
    // ---------- trees around the lawns, shrubs and bushes ----------
    blossomTree(parkRoot, -19.6, gy(-19.6, 9.6), 9.6, r, 1.2); round(-19.6, 9.6, 0.42);
    for (const [x, z, k] of [[-21.4, 14.2, 'o'], [-15.4, 4.6, 'b'], [17.6, 7.6, 'o'], [19.4, -9.2, 'o'], [-2.2, -14.2, 'b'], [16.8, 16.2, 'o'], [-6.2, 18.2, 'b'], [-17.4, 18, 'o'], [24.2, -2.6, 'o'], [33.6, 11.6, 'o'], [43.2, 6.6, 'b'], [19.2, 14.6, 'b'], [-22.6, 6.4, 'b']]) {
      if (!T.inside(x, z) || P.kind(x, z)) continue;
      if (k === 'o') oakTree(parkRoot, x, gy(x, z), z, r, 0.9 + r() * 0.25); else birchTree(parkRoot, x, gy(x, z), z, r, 1);
      round(x, z, k === 'o' ? 0.35 : 0.25);
    }
    for (const [x, z, f] of [[-6.6, 9.0, 1], [6.4, 9.2, 0], [17.4, -6.4, 1], [-11.2, 4.4, 0], [18.6, 1.8, 1], [-1.4, -12.8, 0], [12.4, -12.4, 1], [-20.4, 15.8, 1], [6.2, 17.8, 0], [26.6, 13.2, 1], [44.2, -2.2, 0], [-18.6, 3.2, 1]]) {
      if (!T.inside(x, z) || P.kind(x, z)) continue;
      shrub(parkRoot, x, gy(x, z), z, r, 0.85 + r() * 0.3, f ? ['#f48fb1', '#ffffff'] : null); round(x, z, 0.45);
    }
    // ---------- sniff spots (and the two hidden ones) ----------
    const spotDefs = [[-6.2, 7.4, 'bush'], [17.0, 4.0, 'hydrant'], [0.4, -6.4, 'flowers'], [-5.8, -13.6, 'bush'], [-9.2, -21.2, 'stump'], [25.8, -17.4, 'boulder'],
      [31.2, -11.4, 'flowers'], [24.8, 7.2, 'flowers'], [18.6, 12.6, 'hydrant'], [-14.2, 8.0, 'planter'], [13.6, -20.4, 'log'], [38.8, 7.2, 'bush'], [-22.2, 3.0, 'bush'], [-2.6, 4.4, 'hydrant']];
    spotDefs.forEach(([x, z, look]) => { const s = addSpot(parkRoot, spots, colliders, x, z, undefined, spotLooks[look]); onGround(T, s.group, x, z); s.group.userData.noBake = true; });
    { const s = addSpot(parkRoot, spots, colliders, -31.0, -5.5, 'hidden:roses', spotLooks.flowers); onGround(T, s.group, -31.0, -5.5); s.group.userData.noBake = true; }
    { const s = addSpot(parkRoot, spots, colliders, 42.6, -14.6, 'hidden:underpass', spotLooks.stump, 0); s.group.userData.noBake = true; }
    // ---------- the land around the park: woods all round, kept outside the hedge ----------
    const OUTT = [];
    const outside = (x, z, m) => { for (let a = -m; a <= m; a++) for (let b = -m; b <= m; b++) if (T.inside(x + a, z + b) || isHole(x + a, z + b)) return false; return true; };
    for (let k = 0; k < 420 && OUTT.length < 120; k++) {
      const x = P.X0 + 2 + r() * (P.X1 - P.X0 - 4), z = P.Z0 + r() * (19 - P.Z0);
      if (z > 17.5 || !outside(x, z, 2) || OUTT.some(([a, b]) => Math.hypot(a - x, b - z) < 2.6)) continue;
      OUTT.push([x, z]);
      const k2 = r(); if (k2 < 0.4) pineTree(parkRoot, x, 0, z, r, 1.2 + r() * 0.4); else oakTree(parkRoot, x, 0, z, r, 1.1 + r() * 0.4);
    }
    for (let k = 0; k < 22; k++) { const x = -40 + k * 4 + r() * 1.5, z = 31.5 + r() * 1.5; oakTree(parkRoot, x, 0, z, r, 1.1 + r() * 0.3); }
    // ---------- no little pockets you can never reach: they're closed off (so nothing turns up in them) ----------
    {
      const hitC = (x, z) => colliders.some((c) => (c.r !== undefined ? (x - c.x) ** 2 + (z - c.z) ** 2 < c.r * c.r : x > c.x0 && x < c.x1 && z > c.z0 && z < c.z1));
      const open = (i, j) => T.inside(i + 0.5, j + 0.5) && !hitC(i + 0.5, j + 0.5);
      const seen = new Set(), key = (i, j) => i * 4096 + j, q = [[0, 17]];
      seen.add(key(0, 17));
      while (q.length) {
        const [i, j] = q.pop();
        for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const ni = i + a, nj = j + b, k = key(ni, nj);
          if (seen.has(k) || !open(ni, nj) || Math.abs(gy(ni + 0.5, nj + 0.5) - gy(i + 0.5, j + 0.5)) > 0.45) continue;
          seen.add(k); q.push([ni, nj]);
        }
      }
      for (let i = P.X0; i < P.X1; i++) for (let j = P.Z0; j < P.Z1; j++) if (open(i, j) && !seen.has(key(i, j))) solid(i, j, i + 1, j + 1);
    }
    // ---------- everything plain becomes one mesh ----------
    boxBatch(parkRoot, SB);
    boxBatch(parkRoot, HEDGE);
    boxBatch(parkRoot, TUFT);
    boxBatch(parkRoot, REED);
    bakeStatic(parkRoot);
    // butterflies over the meadow, the flower garden and the rose garden
    const flies = [];
    { const g = pivot(parkRoot); g.userData.noBake = true;
      for (const [cx, cz, n] of [[30, 4, 4], [-11.5, 13, 3], [-29, -6, 3], [8, -3, 2], [35, -14, 2]]) for (let k = 0; k < n; k++) {
        const b = pivot(g), col = ['#fff176', '#ffffff', '#ffb74d', '#ce93d8', '#81d4fa'][Math.floor(r() * 5)];
        const L = box(b, 0.16, 0.02, 0.14, col, -0.08, 0, 0), R = box(b, 0.16, 0.02, 0.14, col, 0.08, 0, 0); box(b, 0.03, 0.03, 0.12, '#3b2a1e', 0, 0, 0);
        flies.push({ b, L, R, cx, cz, o: r() * 10, s: 0.6 + r() * 0.5, rr: 1.5 + r() * 2.5, y: gy(cx, cz) });
      } }
    // ---------- what moves ----------
    const anim = (t) => {
      jets.forEach((j, k) => { const a = (k / jets.length) * Math.PI * 2, f = (t * 0.9 + (k % 4) * 0.25) % 1; const rr = 0.2 + f * 1.1; j.position.set(FX + Math.cos(a) * rr, 2.45 + Math.sin(f * Math.PI) * 0.55 - f * 1.4, FZ + Math.sin(a) * rr); });
      fallFX.forEach((p) => { const f = (t * 1.2 + p.o) % 1; p.m.position.set(p.x, p.y0 - f * p.h, p.z + 0.1); });
      swings.forEach((g, k) => { g.rotation.x = Math.sin(t * 1.7 + k * 1.3) * 0.45; });
      seesaw.rotation.z = Math.sin(t * 0.9) * 0.18;
      bees.forEach((b) => { const a = t * 2.4 + b.o; b.m.position.set(Math.cos(a) * b.rr, Math.sin(a * 2.3) * 0.2, Math.sin(a * 1.3) * b.rr); });
      if (flagAnim) flagAnim(t);
      for (const f of flies) {
        const a = t * f.s + f.o, x = f.cx + Math.cos(a) * f.rr + Math.sin(a * 2.3) * 0.6, z = f.cz + Math.sin(a * 0.8) * f.rr;
        f.b.position.set(x, f.y + 0.7 + Math.sin(a * 3.1) * 0.25, z);
        f.b.rotation.y = -a;
        const w = Math.sin(t * 18 + f.o) * 0.9; f.L.rotation.z = w; f.R.rotation.z = -w;
      }
    };
    const secrets = [
      { id: 'roses', name: 'The rose garden', rects: [{ x0: G.x0, x1: G.x1, z0: G.z0, z1: G.z1 }], hint: 'Some mornings I smell roses by the west hedge, behind the lilacs. Funny, there aren’t any roses in the park.' },
      { id: 'underpass', name: 'The hillside grotto', rects: [P.GROTTO], hint: 'My grandpa says there’s a little hollow in the cliff below the lookout, where the cats nap when it rains.' },
    ];
    const LP = [];
    for (let k = 0; k < P.LOOP.length; k += 2) LP.push(P.LOOP[k]);
    const shoreList = [];
    P.cells((i, j, x, z) => {
      if (!T.inside(x, z) || P.deck(x, z) || P.zone(x, z)) return;
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (isHole(x + a, z + b) && P.water(x + a, z + b) < -0.6) { shoreList.push([x, z, x + a, z + b]); break; }
    });
    const shore = (pos) => {
      let best = null, bd = Infinity;
      for (const [x, z, wx, wz] of shoreList) { const d = Math.hypot(x - pos.x, z - pos.z); if (d < bd) { bd = d; best = [x, z, wx, wz]; } }
      if (!best) return null;
      const [x, z, wx, wz] = best;
      const p = new V3(x + (wx - x) * 0.3, 0, z + (wz - z) * 0.3);
      p.center = new V3(wx, 0, wz);
      return p;
    };
    return {
      colliders, spots, water, ponds: P.DUCKS, onPath: (x, z) => { const k = P.kind(x, z); return !!k && !/Edge$/.test(k) && k !== 'bed'; },
      loop: { x: 11, z0: -11, z1: 11, pts: LP }, vendors: [], q: {}, noAutoSeats: true, clearance: true,
      height: T.height, upper: T.upper, inside: T.inside, bbox: T.bbox, roofs, secrets, exit: { x: 0, z: 20.2 },
      lookout: { x0: P.TOP.x - 3.6, x1: P.TOP.x + 4.2, z0: P.TOP.z - 3.6, z1: P.TOP.z + 3.6 },
      isWater: (x, z) => isHole(x, z), shore, anim,
    };
  }



  // ===================================================================
  // The park, grown up: a bigger park built from a plan. The land is worked out cell by cell from a few
  // shapes (plateaus with gentle sides and rock faces, soft hills, lakes, a creek, paths that keep level
  // across, tunnels under the ground), then dressed with a kit of park things. Two plans while we choose.
  // ===================================================================
  const PARK_PLAN = (() => { try { const m = /[?&]park=(c|old)\b/.exec(location.search); if (m) return m[1]; } catch (e) { /* no url */ } return 'c'; })();
  const pkSeg = (px, pz, ax, az, bx, bz) => {
    const dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz;
    const t = L ? clamp(((px - ax) * dx + (pz - az) * dz) / L, 0, 1) : 0;
    return Math.hypot(px - ax - dx * t, pz - az - dz * t);
  };
  // smooth curves through a few points (Catmull-Rom), sampled finely
  function pkCurve(pts, closed, step = 0.35) {
    const out = [], n = pts.length, P = (k) => pts[closed ? (k + n) % n : clamp(k, 0, n - 1)];
    for (let k = 0; k < (closed ? n : n - 1); k++) {
      const p0 = P(k - 1), p1 = P(k), p2 = P(k + 1), p3 = P(k + 2);
      const len = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]), m = Math.max(2, Math.ceil(len / step));
      for (let s = 0; s < m; s++) {
        const t = s / m, t2 = t * t, t3 = t2 * t;
        const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
        out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
      }
    }
    out.push(closed ? out[0] : pts[n - 1]);
    return out;
  }
  // a spatial index of the points of many curves: "how far to the nearest bit of path, and which"
  function pkIndex(lines) {
    const G = new Map(), K = (i, j) => i * 4096 + j;
    lines.forEach((ln, li) => {
      for (let k = 0; k < ln.pts.length - 1; k++) {
        const [ax, az] = ln.pts[k], [bx, bz] = ln.pts[k + 1];
        const i0 = Math.floor(Math.min(ax, bx) / 4), i1 = Math.floor(Math.max(ax, bx) / 4), j0 = Math.floor(Math.min(az, bz) / 4), j1 = Math.floor(Math.max(az, bz) / 4);
        for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const key = K(i, j); if (!G.has(key)) G.set(key, []); G.get(key).push([li, k]); }
      }
    });
    // nearest: { d, line, k, t, x, z } within reach (cells of 4)
    return (x, z, reach = 4) => {
      let best = null;
      const ci = Math.floor(x / 4), cj = Math.floor(z / 4), R = Math.ceil(reach / 4);
      for (let i = ci - R; i <= ci + R; i++) for (let j = cj - R; j <= cj + R; j++) {
        const list = G.get(K(i, j));
        if (!list) continue;
        for (const [li, k] of list) {
          const P = lines[li].pts, [ax, az] = P[k], [bx, bz] = P[k + 1];
          const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz;
          const t = L2 ? clamp(((x - ax) * dx + (z - az) * dz) / L2, 0, 1) : 0;
          const px = ax + dx * t, pz = az + dz * t, d = Math.hypot(x - px, z - pz);
          if (d <= reach && (!best || d < best.d)) best = { d, line: li, k, t, x: px, z: pz };
        }
      }
      return best;
    };
  }
  const pkPolyDist = (P, x, z, skip) => {
    let d = Infinity;
    for (let k = 0; k < P.length; k++) { if (skip && skip.includes(k)) continue; const [ax, az] = P[k], [bx, bz] = P[(k + 1) % P.length]; d = Math.min(d, pkSeg(x, z, ax, az, bx, bz)); }
    return d;
  };
  const pkEllipse = (L, x, z) => {
    const th = Math.atan2(z - L.z, x - L.x), wob = 1 + 0.07 * Math.sin(3 * th + (L.a || 0)) + 0.05 * Math.sin(5 * th + 1.3 * (L.a || 0));
    return ((x - L.x) / L.rx) ** 2 + ((z - L.z) / L.rz) ** 2 < wob * wob;
  };
  // smooth value noise for natural ground: v (0..1), fbm (layered, about -1..1), warp (bent coordinates)
  const pkNoise = (seed = 0) => {
    const v = (x, z) => {
      const i = Math.floor(x), j = Math.floor(z), fx = x - i, fz = z - j, u = fx * fx * (3 - 2 * fx), w = fz * fz * (3 - 2 * fz);
      const a = hash2(i + seed * 101, j - seed * 37), b = hash2(i + 1 + seed * 101, j - seed * 37), c = hash2(i + seed * 101, j + 1 - seed * 37), d = hash2(i + 1 + seed * 101, j + 1 - seed * 37);
      return a + (b - a) * u + (c - a) * w + (a - b - c + d) * u * w;
    };
    const fbm = (x, z, oct = 3) => { let s = 0, a = 1, n = 0, f = 1; for (let k = 0; k < oct; k++) { s += (v(x * f + k * 17.3, z * f - k * 9.1) * 2 - 1) * a; n += a; a *= 0.5; f *= 2.03; } return s / n; };
    const warp = (x, z, s = 1) => [x + fbm(x * 0.03 + 5, z * 0.03) * 8 * s, z + fbm(x * 0.03, z * 0.03 + 9) * 8 * s];
    return { v, fbm, warp };
  };
  // an organic outline: a ring of points whose radius wanders (for hills, rocks, hollows)
  const pkBlob = (cx, cz, r, wob = 0.25, seed = 1, n = 28, sx = 1, sz = 1) => {
    const N = pkNoise(seed);
    const P = Array.from({ length: n }, (_, k) => { const a = (k / n) * Math.PI * 2, rr = r * (1 + wob * N.fbm(Math.cos(a) * 1.3 + 3, Math.sin(a) * 1.3 + 3, 2)); return [cx + Math.cos(a) * rr * sx, cz + Math.sin(a) * rr * sz]; });
    P.sx = sx; P.sz = sz;
    return P;
  };
  // which edges of an outline face the given directions (angles in radians, as [from, to]) — those become rock faces
  const pkArcs = (poly, cx, cz, arcs) => poly.map((p, k) => { const q = poly[(k + 1) % poly.length], a = Math.atan2(((p[1] + q[1]) / 2 - cz) / (poly.sz || 1), ((p[0] + q[0]) / 2 - cx) / (poly.sx || 1)); return arcs.some(([a0, a1]) => { let d = a - a0; while (d < 0) d += Math.PI * 2; while (d >= Math.PI * 2) d -= Math.PI * 2; let w = a1 - a0; while (w < 0) w += Math.PI * 2; return d <= w; }) ? k : -1; }).filter((k) => k >= 0);
  const pkIn = (a, x, z) => (a.poly ? inPoly(a.poly, x, z) : a.rect ? inRect(a.rect, x, z) : a.c ? Math.hypot(x - a.c[0], z - a.c[1]) < a.c[2] : a.lobes ? a.lobes.some((L) => pkEllipse(L, x, z)) : false);
  const pkDistIn = (a, x, z) => (a.poly ? pkPolyDist(a.poly, x, z) : a.rect ? Math.min(x - a.rect.x0, a.rect.x1 - x, z - a.rect.z0, a.rect.z1 - z) : a.c ? a.c[2] - Math.hypot(x - a.c[0], z - a.c[1]) : 0);

  function parkLand(P) {
    const NZ = pkNoise(P.seed || 3);
    const { X0, X1, Z0, Z1 } = P;
    const W = X1 - X0, Hh = Z1 - Z0;
    const idx = (i, j) => (i - X0) * Hh + (j - Z0);
    const okIJ = (i, j) => i >= X0 && i < X1 && j >= Z0 && j < Z1;
    const A = (v) => new Array(W * Hh).fill(v);
    const inside = A(false), water = A(null), wkind = A(null), deck = A(null), h = A(0), up = A(null), kind = A(null), zone = A(null), tun = A(null), wall = A(null);
    const each = (fn) => { for (let i = X0; i < X1; i++) for (let j = Z0; j < Z1; j++) fn(i, j, i + 0.5, j + 0.5, idx(i, j)); };
    const q = (v, s = 0.25) => Math.round(v / s) * s;
    const paths = (P.paths || []).map((p) => Object.assign({}, p, { pts: pkCurve(p.pts, !!p.closed, 0.35) }));
    const creeks = (P.creeks || []).map((c) => Object.assign({}, c, { pts: pkCurve(c.pts, false, 0.3) }));
    const walls = (P.walls || []).map((w) => Object.assign({}, w, { pts: w.pts }));
    const nearPath = pkIndex(paths);
    const nearCreek = pkIndex(creeks);
    // 1. where the park is: inside the outline, minus inner hedges and walls (with their gaps)
    each((i, j, x, z, k) => {
      if (!inPoly(P.outline, x, z)) return;
      inside[k] = true;
      for (const w of walls) {
        let d = Infinity;
        for (let s = 0; s < w.pts.length - 1; s++) d = Math.min(d, pkSeg(x, z, w.pts[s][0], w.pts[s][1], w.pts[s + 1][0], w.pts[s + 1][1]));
        if (d < 0.55 && !(w.gaps || []).some(([gx, gz, gr]) => Math.hypot(x - gx, z - gz) < gr)) { inside[k] = false; wall[k] = w.look || 'hedge'; }
      }
      for (const zn of P.zones || []) if (pkIn(zn, x, z)) zone[k] = zn.id;
    });
    // 2. water: lakes and the creek
    each((i, j, x, z, k) => {
      if (!inside[k]) return;
      for (const lk of P.lakes || []) if (pkIn(lk, x, z) && !(lk.islands || []).some((c) => Math.hypot(x - c.x, z - c.z) < c.r)) { water[k] = lk.level; wkind[k] = lk.id || 'lake'; }
      if (water[k] === null) { const c = nearCreek(x, z, 2); if (c && c.d < creeks[c.line].w / 2) { water[k] = 0; wkind[k] = 'creek'; } }
    });
    const isW = (i, j) => okIJ(i, j) && water[idx(i, j)] !== null;
    const wd = A(99);
    each((i, j, x, z, k) => { if (water[k] !== null) wd[k] = 0; });
    for (let pass = 0; pass < 7; pass++) each((i, j, x, z, k) => {
      if (wd[k] === 0) return;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) if (okIJ(i + di, j + dj)) wd[k] = Math.min(wd[k], wd[idx(i + di, j + dj)] + (di && dj ? 1.4 : 1));
    });
    // 3. the shape of the land
    const bump = (x, z, b) => { const d = Math.hypot((x - b.x) / (b.rx || b.r), (z - b.z) / (b.rz || b.r)); return d >= 1 ? 0 : b.h * (0.5 + 0.5 * Math.cos(Math.PI * d)); };
    const plats = P.plateaus || [];
    const platH = (pl, x, z) => {
      if (!inPoly(pl.poly, x, z)) return null;
      const d = pkPolyDist(pl.poly, x, z, pl.cliff);
      // gentle sides: a long even slope (never more than a quarter step per cell)
      const t = clamp(d / pl.rim, 0, 1);
      const f = pl.smooth ? t * t * (3 - 2 * t) : t < 1 ? t * (0.92 + 0.08 * t) : 1;
      return (pl.base || 0) + (pl.h - (pl.base || 0)) * f + (pl.top ? pl.top * f * NZ.fbm(x / 9 + 40, z / 9, 2) : 0);
    };
    const raw = (x, z) => {
      let v = P.ground ? P.ground(x, z, NZ) : 0;
      for (const pl of plats) { const ph = platH(pl, x, z); if (ph !== null) v = pl.sink ? Math.min(v, ph) : Math.max(v, ph); }
      for (const b of P.hills || []) v += bump(x, z, b);
      return v;
    };
    const RAW = A(0);
    each((i, j, x, z, k) => { if (inside[k]) RAW[k] = raw(x, z); });
    // paths keep level across: each bit takes the height of the path's middle
    each((i, j, x, z, k) => {
      if (!inside[k] || water[k] !== null) return;
      const n = nearPath(x, z, 4.5);
      if (!n || paths[n.line].flatten === false) return;
      const w = paths[n.line].w / 2, t = clamp((n.d - w - 0.3) / 2.2, 0, 1);
      if (t >= 1) return;
      const hc = raw(n.x, n.z);
      RAW[k] = hc + (RAW[k] - hc) * t * t;
    });
    // flat bits (a plaza, a playground, the top of the lookout)
    each((i, j, x, z, k) => {
      if (!inside[k] || water[k] !== null) return;
      for (const f of P.flats || []) {
        if (pkIn(f, x, z)) { RAW[k] = f.h; continue; }
        if (!f.soft) continue;
        const d = -pkDistIn(f, x, z);
        if (d > 0 && d < f.soft) { const t = d / f.soft; RAW[k] = f.h + (RAW[k] - f.h) * t * t * (3 - 2 * t); }
      }
    });
    // down to the water
    each((i, j, x, z, k) => {
      if (!inside[k] || water[k] !== null) return;
      const d = wd[k];
      if (d > 3.5) return;
      let lv = Infinity;
      for (let a = -4; a <= 4; a++) for (let b = -4; b <= 4; b++) if (isW(i + a, j + b) && wkind[idx(i + a, j + b)] !== 'creek') lv = Math.min(lv, water[idx(i + a, j + b)]);
      if (lv === Infinity) return;
      RAW[k] = Math.max(lv + 0.22, Math.min(RAW[k], lv + 0.22 + (d - 1) * 0.25));
    });
    each((i, j, x, z, k) => { if (inside[k]) h[k] = q(RAW[k]); });
    // no step anywhere is more than a quarter, except where a plateau's rock face is meant to be
    const cliffPair = (i, j, i2, j2) => {
      const mx = (i + i2) / 2 + 0.5, mz = (j + j2) / 2 + 0.5;
      for (const pl of plats) {
        if (!pl.cliff || !pl.cliff.length) continue;
        const a = inPoly(pl.poly, i + 0.5, j + 0.5), b = inPoly(pl.poly, i2 + 0.5, j2 + 0.5);
        if (a === b) continue;
        for (const e of pl.cliff) { const [ax, az] = pl.poly[e], [bx, bz] = pl.poly[(e + 1) % pl.poly.length]; if (pkSeg(mx, mz, ax, az, bx, bz) < 1.0) return true; }
      }
      return false;
    };
    const walkable = (i, j) => okIJ(i, j) && inside[idx(i, j)] && water[idx(i, j)] === null;
    const cp = new Map();
    const isCliff = (i, j, i2, j2) => { const key = (Math.min(i, i2) * 4096 + Math.min(j, j2)) * 2 + (i !== i2 ? 1 : 0); let v = cp.get(key); if (v === undefined) { v = cliffPair(i, j, i2, j2); cp.set(key, v); } return v; };
    for (let pass = 0; pass < 80; pass++) {
      let changed = 0;
      each((i, j, x, z, k) => {
        if (!walkable(i, j)) return;
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const i2 = i + di, j2 = j + dj;
          if (!walkable(i2, j2)) continue;
          const o = h[idx(i2, j2)];
          if (h[k] > o + 0.25 + 1e-6 && !isCliff(i, j, i2, j2)) { h[k] = o + 0.25; changed++; }
        }
      });
      if (!changed) break;
    }
    // the creek runs a little below its banks, and only ever downhill
    for (const [ci, c] of creeks.entries()) {
      const cells = [];
      each((i, j, x, z, k) => { if (wkind[k] !== 'creek') return; const n = nearCreek(x, z, 2); if (n && n.line === ci) cells.push([i, j, k, n.k + n.t]); });
      cells.sort((a, b) => a[3] - b[3]);
      let lvl = c.top !== undefined ? c.top : 3;
      for (const [i, j, k] of cells) {
        let bank = Infinity;
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0], [0, 2], [0, -2]]) if (walkable(i + di, j + dj)) bank = Math.min(bank, h[idx(i + di, j + dj)]);
        if (bank !== Infinity) lvl = Math.min(lvl, q(bank - 0.32, 0.05));
        lvl = Math.max(lvl, c.bottom !== undefined ? c.bottom : -0.72);
        water[k] = lvl;
      }
    }
    // tunnels and hollows under the ground: a sloping cut down, then a roof of earth (you can walk on top)
    const tunnels = (P.tunnels || []).map((t) => {
      const pts = pkCurve(t.pts, false, 0.25);
      const cum = [0];
      for (let s = 1; s < pts.length; s++) cum.push(cum[s - 1] + Math.hypot(pts[s][0] - pts[s - 1][0], pts[s][1] - pts[s - 1][1]));
      const total = cum[cum.length - 1];
      // floor along the way: the depth goes down a quarter per cell from each end that is open
      const floorAt = (s) => {
        const dIn = t.open0 === false ? Infinity : s, dOut = t.open1 === false ? Infinity : total - s;
        const depth = Math.min(t.depth, Math.max(0, Math.min(dIn, dOut) - (t.lip || 1)) * 0.25);
        return depth;
      };
      // or a floor given point by point (a passage that goes down under a hill and comes out lower down)
      const raw0 = t.pts, rc = [0];
      for (let k = 1; k < raw0.length; k++) rc.push(rc[k - 1] + Math.hypot(raw0[k][0] - raw0[k - 1][0], raw0[k][1] - raw0[k - 1][1]));
      const floorsAt = (s) => { const f = (s / total) * rc[rc.length - 1]; for (let k = 1; k < rc.length; k++) if (f <= rc[k]) { const u = (f - rc[k - 1]) / (rc[k] - rc[k - 1] || 1); return t.floors[k - 1] + (t.floors[k] - t.floors[k - 1]) * u; } return t.floors[t.floors.length - 1]; };
      return Object.assign({}, t, { pts, cum, total, floorAt, floorsAt, cells: [] });
    });
    const tIndex = pkIndex(tunnels);
    each((i, j, x, z, k) => {
      if (!inside[k] || water[k] !== null) return;
      let best = null;
      const n = tIndex(x, z, 3);
      if (n && n.d < tunnels[n.line].w / 2) {
        const T = tunnels[n.line], s = T.cum[n.k] + (T.cum[n.k + 1] - T.cum[n.k]) * n.t;
        best = { T, depth: T.floorAt(s), abs: T.floors ? T.floorsAt(s) : undefined };
      }
      for (const T of tunnels) for (const rm of T.rooms || []) { const a = Math.atan2(z - rm.z, x - rm.x), rr = rm.r * (1 + (rm.wob || 0) * NZ.fbm(Math.cos(a) * 1.4 + rm.x, Math.sin(a) * 1.4 + rm.z, 2)); if (Math.hypot((x - rm.x) / (rm.sx || 1), (z - rm.z) / (rm.sz || 1)) < rr) best = { T, depth: rm.depth !== undefined ? rm.depth : T.depth, abs: rm.floor }; }
      if (!best) return;
      const surf = h[k], base = best.T.base !== undefined ? best.T.base : (best.T.base0 = best.T.base0 !== undefined ? best.T.base0 : h[idx(Math.floor(best.T.pts[0][0]), Math.floor(best.T.pts[0][1]))]);
      const fl = q(Math.min(surf, best.abs !== undefined ? best.abs : base - best.depth));
      if (surf - fl < 0.01) return;
      tun[k] = best.T.id;
      best.T.cells.push([i, j]);
      const arch = (best.T.arches || []).some((c) => Math.hypot(x - c.x, z - c.z) < c.r);
      if (surf - fl >= (best.T.cover || 1.6) && (!best.T.open || arch)) { up[k] = surf; h[k] = fl; }
      else h[k] = fl;
    });
    // pools at the bottom of a cut (under a waterfall)
    for (const T of tunnels) for (const pl of T.pools || []) each((i, j, x, z, k) => { if (inside[k] && Math.hypot(x - pl.x, z - pl.z) < pl.r) { water[k] = pl.level; wkind[k] = 'pool'; tun[k] = null; } });
    // decks: jetties, bridges, boardwalks and stepping stones
    for (const dk of P.decks || []) {
      each((i, j, x, z, k) => {
        if (!inside[k] || !inRect(dk.rect, x, z)) return;
        if (dk.kind !== 'boardwalk' && water[k] === null) return;
        if (dk.kind === 'bridge') {
          let bank = -Infinity;
          const ax = dk.axis === 'x';
          for (const s of [-4, -3, -2, -1, 1, 2, 3, 4]) { const ii = ax ? i + s : i, jj = ax ? j : j + s; if (walkable(ii, jj) && !deck[idx(ii, jj)]) bank = Math.max(bank, h[idx(ii, jj)]); }
          h[k] = dk.h !== undefined ? dk.h : q((bank === -Infinity ? 0.5 : bank) + 0.15, 0.05);
        } else if (dk.kind === 'stones') h[k] = (water[k] === null ? h[k] : water[k] + 0.18);
        else h[k] = dk.h !== undefined ? dk.h : (water[k] !== null ? water[k] + 0.32 : h[k]);
        deck[k] = dk.kind;
      });
    }
    // what the ground is made of
    each((i, j, x, z, k) => {
      if (!inside[k] || water[k] !== null) return;
      if (P.kindAt) { const v = P.kindAt(x, z, zone[k]); if (v !== undefined) { kind[k] = v; return; } }
      if (tun[k]) { const T = tunnels.find((t) => t.id === tun[k]); if (T && T.kind) { kind[k] = T.kind; return; } }
      const n = nearPath(x, z, 2.6);
      if (!n) return;
      const p = paths[n.line];
      if (n.d < p.w / 2) kind[k] = p.kind;
      else if (p.edge !== false && n.d < p.w / 2 + 0.55) kind[k] = p.kind === 'dirt' ? 'dirtEdge' : p.kind === 'pave' ? 'gravelEdge' : 'gravelEdge';
    });
    const at = (arr, x, z) => { const i = Math.floor(x), j = Math.floor(z); return okIJ(i, j) ? arr[idx(i, j)] : null; };
    return {
      X0, X1, Z0, Z1, P, paths, creeks, tunnels, nearPath, nearCreek,
      inside: (x, z) => !!at(inside, x, z), height: (x, z) => at(h, x, z) || 0, upper: (x, z) => { const u = at(up, x, z); return u === null ? at(h, x, z) || 0 : u; },
      covered: (x, z) => at(up, x, z) !== null, water: (x, z) => at(water, x, z), wkind: (x, z) => at(wkind, x, z), deck: (x, z) => at(deck, x, z), kind: (x, z) => at(kind, x, z),
      zone: (x, z) => at(zone, x, z), tunnel: (x, z) => at(tun, x, z), wall: (x, z) => at(wall, x, z),
      waterDist: (x, z) => { const v = at(wd, x, z); return v === null ? 99 : v; }, cliffPair: isCliff, walkable,
      cells: (fn) => each((i, j, x, z) => fn(i, j, x, z)),
      plateauOf: (x, z) => plats.find((pl) => inPoly(pl.poly, x, z)) || null,
    };
  }

  function buildParkPlan(root, plan) {
    const L = parkLand(plan);
    const colliders = [], spots = [];
    const r = mulberry32(plan.seed || 11);
    const SB = [];
    const sb = (x, y, z, w, hh, d, col) => SB.push([x, y, z, w, hh, d, col]);
    // tunnel rooms are plain cells; the roof over them fades while you are inside
    const GW = plan.gateW || 2.5;
    const roofDefs = L.tunnels.map((t) => ({ id: t.id, zone: [], under: t.cells.filter(([i, j]) => L.covered(i + 0.5, j + 0.5)).map(([i, j]) => ({ x0: i, x1: i + 1, z0: j, z1: j + 1 })), ceil: t.ceil || 1.55 }))
      .filter((d) => d.under.length);
    // a cave cut into a rock face uses the same: its roof is the hill above
    const T = terrain({
      walk: [plan.outline],
      cellFn: (i, j) => L.inside(i + 0.5, j + 0.5) && (L.water(i + 0.5, j + 0.5) === null || !!L.deck(i + 0.5, j + 0.5)),
      areas: [{ kind: 'fn', f: (i, j) => L.upper(i + 0.5, j + 0.5) }, { kind: 'fn', under: true, f: (i, j) => (L.covered(i + 0.5, j + 0.5) ? L.height(i + 0.5, j + 0.5) : undefined) }],
      roofs: roofDefs,
    });
    const gy = (x, z) => T.height(x, z);
    const gyUp = (x, z) => T.upper(x, z);
    let lowMode = false;
    const solid = (x0, z0, x1, z1, extra) => colliders.push(Object.assign({ x0: Math.min(x0, x1), x1: Math.max(x0, x1), z0: Math.min(z0, z1), z1: Math.max(z0, z1) }, lowMode ? { low: true } : {}, extra || {}));
    const round = (x, z, rr) => colliders.push(lowMode ? { x, z, r: rr, low: true } : { x, z, r: rr });
    const isHole = (x, z) => L.water(x, z) !== null && !L.deck(x, z);
    // a free bit of grass: inside, off the paths, away from water, nothing under or over it
    const free = (x, z, m = 1.0, wd = 1.5) => {
      for (const [a, b] of [[0, 0], [m, 0], [-m, 0], [0, m], [0, -m]]) {
        const px = x + a, pz = z + b;
        if (!T.inside(px, pz) || L.kind(px, pz) || L.deck(px, pz) || L.tunnel(px, pz) || L.waterDist(px, pz) < wd) return false;
      }
      return true;
    };
    // ---------- the ground ----------
    const PAL = plan.palette;
    const KC = {
      pave: ['#cfc6b5', '#c6bcaa', '#d6cebf'], gravel: ['#dccba3', '#d4c39a', '#e1d1ab'], gravelEdge: ['#bccb8e', '#b2c587', '#c4cf96'],
      dirt: ['#b0946e', '#a68a66', '#b89c77'], dirtEdge: ['#8fa66a', '#87a064', '#96ab70'], sand: ['#efdcab', '#e9d4a0', '#f3e3b6'],
      deckstone: ['#d4cab9', '#cbc0ae', '#dcd3c4'], white: ['#e8e1d2', '#dfd7c7', '#ece6da'], bed: ['#7a5a44', '#71523e', '#80604a'],
      cave: ['#7a5f45', '#6f563f', '#846a4f'], moss: ['#6f9a52', '#67924c', '#77a258'], boards: ['#a37a52', '#98704a', '#ab825a'],
    };
    const vnoise = (x, z) => {
      const i = Math.floor(x), j = Math.floor(z), fx = x - i, fz = z - j, u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
      const a = hash2(i, j), b = hash2(i + 1, j), c = hash2(i, j + 1), d = hash2(i + 1, j + 1);
      return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
    };
    const mix = (c1, c2, t) => { const A = [1, 3, 5].map((k) => parseInt(c1.slice(k, k + 2), 16)), B = [1, 3, 5].map((k) => parseInt(c2.slice(k, k + 2), 16)); return '#' + A.map((v, k) => Math.round(v + (B[k] - v) * t).toString(16).padStart(2, '0')).join(''); };
    const tone = (x, z, hh) => {
      const j = hash2(x, z), pick3 = (a) => a[j < 0.34 ? 0 : j < 0.67 ? 1 : 2];
      // tunnel floors are earth; the ground up top keeps its grass
      if (L.tunnel(x, z) && !L.kind(x, z) && Math.abs(hh - gy(x, z)) < 0.01 && hh < gyUp(x, z) - 0.5) return pick3(KC.cave);
      if (L.tunnel(x, z) && !L.kind(x, z) && hh < gyUp(x, z) + 0.01 && !L.covered(x, z)) return pick3(KC.cave);
      const k = L.kind(x, z);
      if (k === 'pave' && plan.paveTone) { const v = plan.paveTone(x, z); if (v) return v; }
      if (k) return pick3(KC[k] || KC.gravel);
      const base = (plan.tint && plan.tint(x, z, hh, L.zone(x, z), vnoise(x / 5, z / 5))) || PAL.grass;
      const nz = clamp(vnoise(x / 6.5, z / 6.5) * 0.7 + vnoise(x / 2.2 + 9, z / 2.2) * 0.3, 0, 1);
      let c = mix(mix(base[1], base[2], nz), base[0], (j - 0.5) * 0.35 + 0.18);
      // a touch lighter the higher you are, so the shape of the land reads from above
      c = shade(c, 1 + clamp(hh, -1, 5) * 0.022);
      return c;
    };
    const roofs = drawTerrain(root, T, {
      topA: PAL.grass[0], topB: PAL.grass[1], topC: PAL.grass[2], side: '#6aa654', rock: '#a0968a', stair: '#cfc5b3', stairSide: '#b9ae9c', outside: PAL.outside || '#5f9c4c',
      outer: { h: 0, b: PAL.outsideB || '#64a250', rock: '#8a6a48', margin: 14 }, tone,
      skip: (x, z) => !!L.deck(x, z) && L.water(x, z) !== null,
      skipLow: -1.5,
      hole: (x, z) => (isHole(x, z) ? Math.min(-1.5, L.water(x, z) - 0.7) : null),
      sideFor: (hh, low, x, z) => {
        const drop = hh - low;
        if (L.tunnel(x, z) || L.covered(x, z)) return hash2(x, z) < 0.5 ? '#7d6650' : '#735e4a';
        if (low < -1) return '#86694a';
        const pl = L.plateauOf(x, z);
        if (drop > 0.6) return pl && pl.face ? (hash2(x, z) < 0.5 ? pl.face[0] : pl.face[1]) : hash2(x, z) < 0.5 ? '#a0968a' : '#958b80';
        if (drop <= 0.3) return shade(tone(x, z, hh), 0.88);
        return '#8a6a48';
      },
    });
    // down below, the roof all but disappears so you can see what is in there
    roofs.forEach((rf) => { rf.fadeTo = 0.05; });
    // ---------- water ----------
    const WMAT = waterize(new THREE.MeshLambertMaterial({ color: '#b4dcff', emissive: '#0b2a44', emissiveIntensity: 0.35 }), 'still');
    const WMATC = waterize(new THREE.MeshLambertMaterial({ color: '#b4dcff', emissive: '#0b2a44', emissiveIntensity: 0.35 }), 'flow', [0, 0.7]);
    const WL = [], WLC = [], BED = [], FOAM = [], REED = [];
    const hx = (c) => [1, 3, 5].map((k) => parseInt(c.slice(k, k + 2), 16) / 255);
    const wcol = (target) => { const c = hx(target), m = hx('#b4dcff'); return '#' + c.map((v, k) => Math.round(Math.min(1, v / m[k]) * 255).toString(16).padStart(2, '0')).join(''); };
    const DEEP = wcol('#3f8ed0'), MID = wcol('#55a5dc'), SHALLOW = wcol('#7cc3ea'), CREEK = wcol('#6fbde8');
    const pondCells = [], creekCells = [];
    L.cells((i, j, x, z) => {
      const w = L.water(x, z);
      if (w === null) return;
      const creek = L.wkind(x, z) === 'creek';
      const ns = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([a, b]) => L.inside(x + a, z + b) && L.water(x + a, z + b) === null).length;
      const sd = L.waterDist(x, z);
      let shore = 9;
      for (let rr = 1; rr <= 3 && shore === 9; rr++) for (let a = -rr; a <= rr; a++) for (const b of [-rr, rr]) if ((L.inside(x + a, z + b) && L.water(x + a, z + b) === null) || (L.inside(x + b, z + a) && L.water(x + b, z + a) === null)) shore = Math.min(shore, rr);
      void sd;
      const col = creek ? CREEK : shore <= 1 ? SHALLOW : shore === 2 ? MID : DEEP;
      (creek ? WLC : WL).push([x, w - 0.05, z, 1, 0.1, 1, col]);
      BED.push([x, Math.min(-1.5, w - 0.7), z, 1, 0.1, 1, hash2(x, z) < 0.5 ? '#6d6a4e' : '#5f5d45']);
      (creek ? creekCells : pondCells).push([x, z, w, ns]);
      // little falls where the creek drops to the next pool
      if (creek) for (const [a, b] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
        const wn = L.water(x + a, z + b);
        if (wn !== null && wn < w - 0.05 && L.wkind(x + a, z + b) === 'creek') {
          FOAM.push([x + a * 0.5, (w + wn) / 2, z + b * 0.5, a ? 0.12 : 1, w - wn, b ? 0.12 : 1, '#dff3ff']);
          FOAM.push([x + a * 0.75, wn + 0.03, z + b * 0.75, a ? 0.4 : 0.9, 0.06, b ? 0.4 : 0.9, '#f4fbff']);
        }
      }
    });
    boxBatch(root, WL, WMAT); boxBatch(root, WLC, WMATC); boxBatch(root, BED); boxBatch(root, FOAM);
    const fallFX = [];
    { const g = pivot(root); g.userData.noBake = true; for (const f of FOAM.filter((_, k) => k % 2 === 0)) if (f[4] > 0.12) for (let k = 0; k < 2; k++) fallFX.push({ m: box(g, 0.1, 0.1, 0.1, '#ffffff', f[0] + (r() - 0.5) * 0.6, f[1], f[2]), x: f[0] + (r() - 0.5) * 0.7, y0: f[1] + f[4] / 2, h: f[4], z: f[2], o: r() }); }
    const keepClear = plan.reedFree || (() => false);
    for (const [x, z, w, ns] of pondCells.concat(creekCells)) {
      if (!ns || keepClear(x, z)) continue;
      if (r() < 0.5) for (let k = 0; k < 4; k++) {
        const rx = x + (r() - 0.5) * 0.8, rz = z + (r() - 0.5) * 0.8, rh = 0.5 + r() * 0.6;
        REED.push([rx, w + rh / 2, rz, 0.07, rh, 0.07, r() < 0.5 ? '#5f9e45' : '#6fae52']);
        if (r() < 0.35) REED.push([rx, w + rh + 0.08, rz, 0.1, 0.2, 0.1, '#7b5233']);
      }
    }
    for (const [x, z, w, ns] of pondCells) if (!ns && r() < 0.1 && !keepClear(x, z)) {
      const lx = x + (r() - 0.5) * 0.5, lz = z + (r() - 0.5) * 0.5;
      REED.push([lx, w + 0.01, lz, 0.55, 0.03, 0.5, r() < 0.5 ? '#4f9a45' : '#5fae54']);
      if (r() < 0.35) REED.push([lx + 0.1, w + 0.07, lz, 0.14, 0.1, 0.14, r() < 0.5 ? '#f8bbd0' : '#ffffff']);
    }
    // ---------- decks: bridges, jetties, boardwalks, stepping stones ----------
    const deckCells = {};
    L.cells((i, j, x, z) => { const d = L.deck(x, z); if (d) (deckCells[d] = deckCells[d] || []).push([x, z, gy(x, z)]); });
    for (const [x, z, hh] of deckCells.stones || []) {
      const w = L.water(x, z);
      if (w === null) continue;
      const s = 0.78 + hash2(x, z) * 0.12;
      sb(x, (w - 0.4 + hh) / 2, z, s, hh - w + 0.4, s, hash2(x * 2, z) < 0.5 ? '#a7a29b' : '#9e978e');
      sb(x + 0.1, hh + 0.01, z - 0.1, s * 0.6, 0.04, s * 0.5, '#b8b2a8');
    }
    for (const kd of ['bridge', 'jetty', 'boardwalk']) for (const [x, z, hh] of deckCells[kd] || []) {
      const ax = (plan.decks.find((d) => d.kind === kd && inRect(d.rect, x, z)) || {}).axis === 'x';
      for (let k = 0; k < 3; k++) sb(ax ? x : x - 0.33 + k * 0.33, hh - 0.04, ax ? z - 0.33 + k * 0.33 : z, ax ? 1 : 0.3, 0.08, ax ? 0.3 : 1, hash2(x + k, z) < 0.5 ? '#a37a52' : '#98704a');
      sb(x, hh - 0.25, z, 0.9, 0.12, 0.9, '#6b4f36');
      if (L.water(x, z) !== null && hash2(x, z * 3) < 0.5) sb(x, (hh - 1.5) / 2, z, 0.16, hh + 1.5, 0.16, '#5d4330');
    }
    // railings: on the sides of bridges and boardwalks that face water
    for (const kd of ['bridge', 'boardwalk', 'jetty']) for (const [x, z, hh] of deckCells[kd] || []) {
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + a, nz = z + b;
        if (L.deck(nx, nz) || (!isHole(nx, nz) && T.inside(nx, nz))) continue;
        if (kd === 'jetty' && !isHole(nx, nz)) continue;
        const ex = x + a * 0.45, ez = z + b * 0.45;
        sb(ex, hh + 0.36, ez, a ? 0.1 : 1.02, 0.08, b ? 0.1 : 1.02, '#7a5a3c');
        sb(ex, hh + 0.62, ez, a ? 0.1 : 1.02, 0.08, b ? 0.1 : 1.02, '#7a5a3c');
        sb(ex, hh + 0.35, ez, 0.1, 0.7, 0.1, '#6b4f36');
        solid(ex - (a ? 0.06 : 0.5), ez - (b ? 0.06 : 0.5), ex + (a ? 0.06 : 0.5), ez + (b ? 0.06 : 0.5));
      }
    }
    // ---------- the boundary: a clipped hedge all round, a wall with railings on the street; inner hedges too ----------
    const HEDGE = [];
    const rim = (x, z) => { let hh = -Infinity; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) if (T.inside(x + a, z + b)) hh = Math.max(hh, gyUp(x + a, z + b)); return hh; };
    for (let i = L.X0; i < L.X1; i++) for (let j = L.Z0; j < L.Z1; j++) {
      const x = i + 0.5, z = j + 0.5;
      if (T.inside(x, z) || isHole(x, z)) continue;
      const hh = rim(x, z);
      if (hh === -Infinity) continue;
      if (Math.abs(x) < GW - 0.4 && z > 18) continue;
      if (j === 19 && Math.abs(x) < 26) {
        sb(x, 0.25, z - 0.2, 1, 0.5, 0.6, hash2(x, z) < 0.5 ? '#b9b1a3' : '#c4bcae');
        sb(x, 0.53, z - 0.2, 1.04, 0.07, 0.68, '#a39b8d');
        for (const dx of [-0.25, 0.25]) sb(x + dx, 0.95, z - 0.2, 0.06, 0.8, 0.06, '#2f3b36');
        sb(x, 1.32, z - 0.2, 1, 0.06, 0.06, '#2f3b36');
        sb(x, 0.72, z - 0.2, 1, 0.05, 0.05, '#2f3b36');
        continue;
      }
      const look = L.wall(x, z);
      if (look === 'castle') {
        const tall = 2.6 + hash2(x, z) * 0.6, broken = hash2(z * 1.3, x) < 0.12;
        const th = broken ? tall * 0.55 : tall;
        HEDGE.push([x, hh + th / 2 - 0.02, z, 1, th, 1, hash2(x, z) < 0.5 ? '#b5ad9f' : '#a9a193']);
        if (!broken && (Math.floor(x) + Math.floor(z)) % 2 === 0) HEDGE.push([x, hh + th + 0.25, z, 0.9, 0.5, 0.9, '#b9b1a3']);
        if (hash2(x * 2, z) < 0.3) HEDGE.push([x + (hash2(x, 5) - 0.5) * 0.3, hh + 0.4 + hash2(z, 2) * (th - 0.6), z, 1.06, 0.5, 1.06, '#5f9e45']);
        continue;
      }
      if (look === 'stone') {
        const tall = 1.0;
        HEDGE.push([x, hh + tall / 2 - 0.02, z, 1, tall, 1, hash2(x, z) < 0.5 ? '#a7a29b' : '#b3aca2']);
        if (hash2(z, x) < 0.4) HEDGE.push([x + (hash2(x, 3) - 0.5) * 0.4, hh + tall + 0.08, z, 0.4, 0.16, 0.5, '#7cb342']);
        continue;
      }
      const tall = look ? 1.55 : 1.25, shadeK = 0.92 + hash2(x * 1.3, z) * 0.14;
      HEDGE.push([x, hh + tall / 2 - 0.02, z, 1, tall, 1, shade('#3f8a3a', shadeK)]);
      HEDGE.push([x, hh + tall + 0.1, z, 0.86, 0.22, 0.86, shade('#4f9a46', shadeK)]);
      if (hash2(x, z * 1.7) < 0.3) HEDGE.push([x + (hash2(z, x) - 0.5) * 0.4, hh + tall + 0.26, z, 0.4, 0.14, 0.4, shade('#5aa650', shadeK)]);
    }
    // the gate: stone pillars with lanterns, an iron arch, the street outside
    for (const sx of [-1, 1]) {
      const px = sx * GW, pz = 19.4;
      sb(px, 1.05, pz, 0.9, 2.1, 0.9, '#c4bcae'); sb(px, 2.18, pz, 1.06, 0.16, 1.06, '#a39b8d'); sb(px, 0.15, pz, 1.04, 0.3, 1.04, '#a39b8d');
      box(root, 0.36, 0.42, 0.36, M.lamp, px, 2.5, pz); sb(px, 2.76, pz, 0.48, 0.1, 0.48, '#2f3b36');
      solid(px - 0.5, pz - 0.5, px + 0.5, pz + 0.5);
    }
    sb(0, 3.05, 19.4, GW * 2 - 0.8, 0.12, 0.12, '#2f3b36'); sb(0, 2.75, 19.4, GW * 2 - 0.8, 0.06, 0.06, '#2f3b36');
    for (let k = -Math.floor(GW / 0.6) + 1; k <= Math.floor(GW / 0.6) - 1; k++) sb(k * 0.6, 2.9, 19.4, 0.05, 0.3, 0.05, '#2f3b36');
    { const s = textSprite('🏠 Home', 0.62); s.position.set(0, 1.9, 20.6); root.add(s); }
    sb(0, -0.02, 22.3, 200, 0.08, 1.6, '#cfcac0'); sb(0, -0.05, 25.6, 200, 0.06, 5, '#5f6368');
    for (let k = -30; k <= 30; k++) sb(k * 3.4, -0.01, 25.6, 1.6, 0.02, 0.18, '#f4f1e8');
    sb(0, -0.02, 28.9, 200, 0.08, 1.6, '#cfcac0');
    // ---------- the kit: park things a plan puts where it wants them ----------
    const glassish = () => new THREE.MeshLambertMaterial({ color: '#9fd4f5', transparent: true, opacity: 0.5 });
    const anims = [];
    const K = {
      L, T, r, sb, solid, round, gy, gyUp, free, box: (...a) => box(root, ...a), root, colliders, spots, anims,
      faceTo: (x, z, tx, tz) => Math.atan2(tx - x, tz - z),
      // things built down in a tunnel keep their colliders (the roof above them is not "up top")
      below(fn) { lowMode = true; try { fn(); } finally { lowMode = false; } },
      bench(x, z, rot, style = 'wood', y) {
        const g = buildBench(style);
        g.position.set(x, y !== undefined ? y : gy(x, z), z);
        g.rotation.y = rot;
        g.userData.seat = 1;
        root.add(g);
        const c = Math.abs(Math.cos(rot)), s = Math.abs(Math.sin(rot));
        if (c > 0.95 || s > 0.95) { const ax = c > 0.5 ? 0.82 : 0.3, az = c > 0.5 ? 0.3 : 0.82; solid(x - ax, z - az, x + ax, z + az, { seat: true }); }
        else colliders.push({ x, z, r: 0.72, seat: true });
        return g;
      },
      lamp(x, z) { parkLamp(root, x, gy(x, z), z); round(x, z, 0.22); },
      bin(x, z) { trashBin(root, x, gy(x, z), z); round(x, z, 0.3); },
      tree(kind, x, z, s = 1) {
        const y = gy(x, z);
        const f = { oak: oakTree, birch: birchTree, pine: pineTree, blossom: blossomTree, apple: appleTree, willow: willowTree }[kind] || oakTree;
        f(root, x, y, z, r, s);
        round(x, z, kind === 'pine' || kind === 'birch' ? 0.3 : 0.38 * Math.max(1, s * 0.9));
      },
      shrub(x, z, s = 1, flowers) { shrub(root, x, gy(x, z), z, r, s, flowers); round(x, z, 0.42 * s); },
      rock(x, z, s = 1, moss = true, y) { rock(root, x, y !== undefined ? y : gy(x, z), z, r, s, moss); round(x, z, 0.4 * s); },
      // trees scattered over an area (fn(x, z) says where), kept apart and off paths
      scatter(fn, n, mix, o = {}) {
        const placed = [];
        const minD = o.minD || 2.6;
        for (let tries = 0; tries < n * 40 && placed.length < n; tries++) {
          const x = o.x0 + r() * (o.x1 - o.x0), z = o.z0 + r() * (o.z1 - o.z0);
          if (!fn(x, z) || !free(x, z, o.m || 1.2, o.wd || 1.8) || placed.some(([a, b]) => Math.hypot(a - x, b - z) < minD) || K.near(x, z, minD * 0.8)) continue;
          placed.push([x, z]);
          const k = r();
          let acc = 0, kind = mix[0][0];
          for (const [kk, p] of mix) { acc += p; if (k < acc) { kind = kk; break; } }
          K.tree(kind, x, z, (o.s || 1) * (0.85 + r() * 0.35));
          K.taken.push([x, z, 1.2]);
        }
        return placed;
      },
      taken: [],
      near(x, z, d) { return K.taken.some(([a, b, rr]) => Math.hypot(a - x, b - z) < d + rr - 1.2); },
      // things along a path: every so many steps, a little to one side
      along(pi, every, side, fn, o = {}) {
        const pts = L.paths[pi].pts;
        let acc = o.start || every / 2;
        for (let k = 1; k < pts.length; k++) {
          const [ax, az] = pts[k - 1], [bx, bz] = pts[k];
          const seg = Math.hypot(bx - ax, bz - az);
          acc -= seg;
          if (acc > 0) continue;
          acc += every;
          const nx = (bz - az) / (seg || 1), nz = -(bx - ax) / (seg || 1);
          const x = bx + nx * side, z = bz + nz * side;
          if (!T.inside(x, z) || L.kind(x, z) === L.paths[pi].kind || L.deck(x, z) || L.tunnel(x, z) || L.waterDist(x, z) < 1.2 || K.near(x, z, 1.4)) continue;
          fn(x, z, Math.atan2(-nx, -nz), nx, nz);
          K.taken.push([x, z, 1.2]);
        }
      },
      sign(x, z, text, rot = 0) {
        const y = gy(x, z), g = pivot(root, x, y, z); g.rotation.y = rot;
        box(g, 0.12, 1.4, 0.12, '#7a5a3c', 0, 0.7, 0); box(g, 1.1, 0.3, 0.08, '#c49a6c', 0.3, 1.2, 0);
        const s = textSprite(text, 0.34); s.position.set(x, y + 1.85, z); root.add(s);
        round(x, z, 0.18);
      },
      drinkFountain(x, z) {
        const y = gy(x, z);
        const water = { pos: new V3(x, 0, z), bowl: new V3(x, 0, z + 0.65), taken: null };
        const g = pivot(root, x, y, z); box(g, 0.6, 0.6, 0.6, '#a7a39c', 0, 0.3, 0); box(g, 0.74, 0.1, 0.74, '#8c8780', 0, 0.65, 0); box(g, 0.52, 0.04, 0.52, M.water, 0, 0.71, 0); box(g, 0.1, 0.5, 0.1, '#7d8a94', 0, 0.95, -0.22); box(g, 0.1, 0.08, 0.26, '#7d8a94', 0, 1.18, -0.12);
        box(root, 0.46, 0.1, 0.46, '#3d7fd6', x, y + 0.05, z + 0.65); box(root, 0.34, 0.03, 0.34, M.water, x, y + 0.1, z + 0.65);
        const d = emojiSprite('💧', 0.42); d.position.set(x, y + 1.6, z); root.add(d);
        round(x, z, 0.42);
        return water;
      },
      noticeBoard(x, z, rot) {
        const g = pivot(root, x, gy(x, z), z); g.rotation.y = rot;
        box(g, 0.12, 1.6, 0.12, '#6d4c41', -0.7, 0.8, 0); box(g, 0.12, 1.6, 0.12, '#6d4c41', 0.7, 0.8, 0); box(g, 1.6, 1.0, 0.1, '#8d6e4c', 0, 1.25, 0); box(g, 1.75, 0.12, 0.3, '#5d4037', 0, 1.82, 0);
        [['#fff59d', -0.4, 1.35], ['#b3e5fc', 0.15, 1.4], ['#f8bbd0', 0.45, 1.15], ['#ffffff', -0.15, 1.05]].forEach(([c, px, py]) => box(g, 0.36, 0.42, 0.02, c, px, py, 0.06));
        solid(x - 0.9, z - 0.3, x + 0.9, z + 0.3);
      },
      // a map of the park on a stand: a little picture of the plan itself
      mapBoard(x, z, rot) {
        const y = gy(x, z), g = pivot(root, x, y, z); g.rotation.y = rot;
        box(g, 0.12, 1.3, 0.12, '#5d4037', -0.75, 0.65, 0); box(g, 0.12, 1.3, 0.12, '#5d4037', 0.75, 0.65, 0);
        box(g, 1.7, 1.2, 0.1, '#6d4c41', 0, 1.35, 0); box(g, 1.85, 0.1, 0.35, '#4e342e', 0, 2.0, 0);
        const N = 14, bx = (L.X1 - L.X0) / N, bz = (L.Z1 - L.Z0) / N;
        for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) {
          const wx = L.X0 + (a + 0.5) * bx, wz = L.Z0 + (b + 0.5) * bz;
          const c = !L.inside(wx, wz) ? '#3f6b3a' : L.water(wx, wz) !== null ? '#64b5f6' : L.kind(wx, wz) ? '#e8dcbc' : gyUp(wx, wz) > 1.5 ? '#9ccc65' : '#7cb342';
          box(g, 1.5 / N, 1.05 / N, 0.03, c, -0.75 + (a + 0.5) * (1.5 / N), 1.35 + 0.52 - (b + 0.5) * (1.05 / N), 0.06);
        }
        box(g, 0.09, 0.09, 0.04, '#e53935', -0.75 + ((0 - L.X0) / (L.X1 - L.X0)) * 1.5, 1.35 + 0.52 - ((17 - L.Z0) / (L.Z1 - L.Z0)) * 1.05, 0.08);
        solid(x - 0.9, z - 0.3, x + 0.9, z + 0.3);
      },
      flowerBox(x, z) { sb(x, 0.25, z, 1.2, 0.5, 0.6, '#a1785a'); sb(x, 0.52, z, 1.1, 0.06, 0.5, '#5d4037'); for (let k = 0; k < 4; k++) sb(x - 0.4 + k * 0.27, 0.66, z + (k % 2 ? 0.1 : -0.1), 0.18, 0.18, 0.18, ['#f06292', '#ffd54f', '#ba68c8', '#ff8a65'][k]); solid(x - 0.6, z - 0.3, x + 0.6, z + 0.3); },
      plazaFountain(FX, FZ) {
        const y = gy(FX, FZ);
        sb(FX, y + 0.22, FZ, 4.4, 0.44, 3.2, '#bdb3a2'); sb(FX, y + 0.22, FZ, 3.2, 0.44, 4.4, '#bdb3a2');
        sb(FX, y + 0.47, FZ, 4.5, 0.08, 3.3, '#a69c8c'); sb(FX, y + 0.47, FZ, 3.3, 0.08, 4.5, '#a69c8c');
        const FW = waterize(new THREE.MeshLambertMaterial({ color: '#62b0e3', emissive: '#0b2a44', emissiveIntensity: 0.3 }), 'still');
        box(root, 3.9, 0.06, 2.7, FW, FX, y + 0.42, FZ); box(root, 2.7, 0.06, 3.9, FW, FX, y + 0.42, FZ);
        sb(FX, y + 0.9, FZ, 0.7, 1.2, 0.7, '#b3a998'); sb(FX, y + 1.55, FZ, 1.9, 0.18, 1.9, '#a69c8c'); box(root, 1.6, 0.05, 1.6, FW, FX, y + 1.66, FZ);
        sb(FX, y + 1.95, FZ, 0.4, 0.6, 0.4, '#b3a998'); sb(FX, y + 2.3, FZ, 0.8, 0.12, 0.8, '#a69c8c'); sb(FX, y + 2.45, FZ, 0.22, 0.2, 0.22, '#c9bfae');
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) box(root, dx ? 0.06 : 1.3, 0.75, dz ? 0.06 : 1.3, glassish(), FX + dx * 0.97, y + 1.2, FZ + dz * 0.97);
        solid(FX - 2.25, FZ - 1.65, FX + 2.25, FZ + 1.65); solid(FX - 1.65, FZ - 2.25, FX + 1.65, FZ + 2.25);
        const jets = [], g = pivot(root); g.userData.noBake = true;
        for (let k = 0; k < 24; k++) jets.push(box(g, 0.12, 0.12, 0.12, k % 3 ? '#e3f4ff' : '#bfe6ff', FX, y + 2.5, FZ));
        anims.push((t) => jets.forEach((j, k) => { const a = (k / jets.length) * Math.PI * 2, f = (t * 0.9 + (k % 4) * 0.25) % 1; const rr = 0.2 + f * 1.1; j.position.set(FX + Math.cos(a) * rr, y + 2.45 + Math.sin(f * Math.PI) * 0.55 - f * 1.4, FZ + Math.sin(a) * rr); }));
        for (const a of [45, 135, 225, 315]) { const t = (a * Math.PI) / 180, x = FX + Math.sin(t) * 3.9, z = FZ + Math.cos(t) * 3.9; K.bench(x, z, K.faceTo(x, z, FX, FZ)); }
        for (const a of [67, 113, 247, 293]) {
          const t = (a * Math.PI) / 180, x = FX + Math.sin(t) * 5.6, z = FZ + Math.cos(t) * 5.6;
          sb(x, y + 0.15, z, 1.4, 0.3, 1.4, '#a39b8d'); sb(x, y + 0.32, z, 1.2, 0.06, 1.2, '#5d4037');
          for (let k = 0; k < 7; k++) sb(x + (r() - 0.5) * 0.9, y + 0.46, z + (r() - 0.5) * 0.9, 0.2, 0.2, 0.2, ['#f06292', '#ffd54f', '#ffffff', '#ba68c8'][k % 4]);
          sb(x, y + 0.55, z, 0.4, 0.4, 0.4, '#5aa64a');
          round(x, z, 0.8);
        }
        K.taken.push([FX, FZ, 7]);
      },
      playground(PL) {
        const y = gy((PL.x0 + PL.x1) / 2, (PL.z0 + PL.z1) / 2);
        for (let x = PL.x0 + 1; x < PL.x1; x += 1) { sb(x + 0.5, y + 0.08, PL.z0 + 0.1, 1, 0.16, 0.2, '#a37a52'); if (Math.abs(x + 0.5 - (PL.x0 + PL.x1) / 2) > 1.2) sb(x + 0.5, y + 0.08, PL.z1 - 0.1, 1, 0.16, 0.2, '#a37a52'); }
        for (let z = PL.z0; z < PL.z1; z += 1) { sb(PL.x1 - 0.1, y + 0.08, z + 0.5, 0.2, 0.16, 1, '#a37a52'); if (Math.abs(z + 0.5 - (PL.z0 + PL.z1) / 2) > 1.2) sb(PL.x0 + 0.1, y + 0.08, z + 0.5, 0.2, 0.16, 1, '#a37a52'); }
        const swings = [];
        { const x = PL.x1 - 3.6, z = PL.z0 + 2.6;
          for (const sx of [-1.6, 1.6]) for (const sz of [-0.55, 0.55]) { const p = box(root, 0.12, 2.5, 0.12, '#e53935', x + sx, y + 1.2, z + sz); p.rotation.x = sz > 0 ? -0.2 : 0.2; }
          sb(x, y + 2.42, z, 3.5, 0.14, 0.14, '#c62828');
          for (const sx of [-0.7, 0.7]) { const g = pivot(root, x + sx, y + 2.38, z); g.userData.noBake = true; box(g, 0.03, 1.9, 0.03, '#9e9e9e', -0.22, -0.95, 0); box(g, 0.03, 1.9, 0.03, '#9e9e9e', 0.22, -0.95, 0); box(g, 0.6, 0.06, 0.32, '#3d7fd6', 0, -1.9, 0); swings.push(g); }
          solid(x - 1.85, z - 1.3, x + 1.85, z + 1.3); }
        { const x = PL.x0 + 2.4, z = PL.z1 - 1.8;
          for (const [dx, dz] of [[-0.6, -0.6], [0.6, -0.6], [-0.6, 0.6], [0.6, 0.6]]) sb(x + dx, y + 1.2, z + dz, 0.14, 2.4, 0.14, '#8d6e4c');
          sb(x, y + 1.3, z, 1.4, 0.12, 1.4, '#a37a52'); sb(x, y + 2.5, z, 1.7, 0.16, 1.7, '#3d7fd6'); sb(x, y + 2.68, z, 1.1, 0.2, 1.1, '#3d7fd6');
          for (let k = 0; k < 4; k++) sb(x - 0.85, y + 0.3 + k * 0.28, z, 0.08, 0.06, 0.6, '#8d6e4c');
          const sl = box(root, 0.7, 0.08, 2.4, '#ffca28', x, y + 0.68, z - 1.6); sl.rotation.x = -0.5;
          for (const sx of [-0.36, 0.36]) { const e = box(root, 0.06, 0.18, 2.4, '#ffb300', x + sx, y + 0.76, z - 1.6); e.rotation.x = -0.5; }
          solid(x - 1.0, z - 2.7, x + 0.8, z + 0.8); }
        const seesaw = pivot(root, PL.x0 + 3.4, y + 0.42, PL.z0 + 1.6); seesaw.userData.noBake = true;
        box(root, 0.3, 0.42, 0.3, '#8d6e4c', PL.x0 + 3.4, y + 0.21, PL.z0 + 1.6);
        box(seesaw, 2.8, 0.1, 0.3, '#ef6c00', 0, 0.05, 0); for (const sx of [-1.25, 1.25]) box(seesaw, 0.06, 0.3, 0.3, '#5d4037', sx, 0.2, 0);
        solid(PL.x0 + 1.9, PL.z0 + 1.3, PL.x0 + 4.9, PL.z0 + 1.9);
        { const x = PL.x1 - 1.4, z = PL.z1 - 1.4; sb(x, y + 0.2, z, 0.1, 0.4, 0.1, '#9e9e9e'); sb(x, y + 0.6, z, 0.5, 0.4, 0.3, '#ffeb3b'); sb(x + 0.25, y + 0.9, z, 0.24, 0.28, 0.26, '#ffeb3b'); sb(x + 0.42, y + 0.88, z, 0.12, 0.06, 0.12, '#ff9800'); round(x, z, 0.4); }
        { const x = (PL.x0 + PL.x1) / 2 + 0.6, z = (PL.z0 + PL.z1) / 2 + 0.8; sb(x, y + 0.15, z, 0.6, 0.3, 0.6, '#e2c48d'); sb(x, y + 0.4, z, 0.3, 0.2, 0.3, '#e2c48d'); sb(x, y + 0.56, z, 0.04, 0.14, 0.02, '#e53935'); sb(x + 0.6, y + 0.12, z + 0.4, 0.22, 0.24, 0.22, '#e53935'); }
        anims.push((t) => { swings.forEach((g, k) => { g.rotation.x = Math.sin(t * 1.7 + k * 1.3) * 0.45; }); seesaw.rotation.z = Math.sin(t * 0.9) * 0.18; });
        K.taken.push([(PL.x0 + PL.x1) / 2, (PL.z0 + PL.z1) / 2, 7]);
      },
      flowerBeds(cx, cz) {
        const BEDC = [['#f06292', '#ec407a'], ['#ffd54f', '#ffca28'], ['#ba68c8', '#9575cd'], ['#ff8a65', '#ffffff']];
        [[-2.4, -1.8], [2.4, -1.8], [-2.4, 1.8], [2.4, 1.8]].forEach(([dx, dz], k) => {
          const x = cx + dx, z = cz + dz, w = 3.2, d = 1.4, y = gy(x, z);
          sb(x, y + 0.2, z, w, 0.4, d, '#a1785a'); sb(x, y + 0.41, z, w - 0.16, 0.04, d - 0.16, '#6d4c3a');
          for (let a = 0; a < 7; a++) for (let b = 0; b < 2; b++) { const fx = x - w / 2 + 0.35 + a * 0.42, fz = z - 0.32 + b * 0.62; sb(fx, y + 0.55, fz, 0.07, 0.26, 0.07, '#558b2f'); sb(fx, y + 0.72, fz, 0.2, 0.16, 0.2, BEDC[k][(a + b) % 2]); }
          solid(x - w / 2, z - d / 2, x + w / 2, z + d / 2);
        });
        { const y = gy(cx, cz); sb(cx, y + 0.45, cz, 0.45, 0.9, 0.45, '#cfc7b8'); sb(cx, y + 0.95, cz, 0.75, 0.1, 0.75, '#b9b1a3'); const g = box(root, 0.04, 0.3, 0.4, '#8d6e4c', cx, y + 1.12, cz); g.rotation.z = 0.5; round(cx, cz, 0.4); }
        K.taken.push([cx, cz, 5]);
      },
      pergola(x, z, rot = 0) {
        const y = gy(x, z), g = pivot(root, x, y, z); g.rotation.y = rot;
        for (const sx of [-1.4, 1.4]) for (const sz of [-0.5, 0.5]) box(g, 0.14, 2.4, 0.14, '#f4efe6', sx, 1.2, sz);
        for (let k = 0; k < 6; k++) box(g, 0.1, 0.1, 1.5, '#f4efe6', -1.4 + k * 0.56, 2.45, 0);
        box(g, 3.1, 0.1, 0.1, '#f4efe6', 0, 2.38, -0.5); box(g, 3.1, 0.1, 0.1, '#f4efe6', 0, 2.38, 0.5);
        for (let k = 0; k < 14; k++) box(g, 0.3, 0.2, 0.3, r() < 0.5 ? '#6fae52' : '#ce93d8', -1.5 + r() * 3, 2.5 + r() * 0.15, (r() - 0.5) * 1.3);
        for (const sx of [-1.4, 1.4]) for (let k = 0; k < 5; k++) box(g, 0.22, 0.24, 0.1, k % 2 ? '#6fae52' : '#ce93d8', sx + (r() - 0.5) * 0.2, 0.4 + k * 0.42, -0.55);
        const c = Math.cos(rot), s = Math.sin(rot);
        for (const sx of [-1.4, 1.4]) for (const sz of [-0.5, 0.5]) round(x + sx * c + sz * s, z - sx * s + sz * c, 0.12);
        K.bench(x + 0.2 * s, z + 0.2 * c, rot + Math.PI, 'wood');
      },
      // a sunken rose garden: beds of roses, a birdbath, little lamps
      roseGarden(G, gyG) {
        const ROSE = ['#e53950', '#f48fb1', '#ffffff', '#ffd54f', '#c2185b'];
        const GY = gyG;
        const bed = (x0, z0, x1, z1, k0) => {
          sb((x0 + x1) / 2, GY + 0.15, (z0 + z1) / 2, x1 - x0, 0.3, z1 - z0, '#9e958a');
          sb((x0 + x1) / 2, GY + 0.31, (z0 + z1) / 2, x1 - x0 - 0.2, 0.04, z1 - z0 - 0.2, '#6d4c3a');
          let k = k0;
          for (let x = x0 + 0.55; x < x1 - 0.3; x += 0.95) for (let z = z0 + 0.55; z < z1 - 0.3; z += 0.95) {
            sb(x, GY + 0.62, z, 0.62, 0.55, 0.62, (k & 1) ? '#3f7f3a' : '#478a40');
            for (const [dx, dz] of [[-0.2, 0.25], [0.25, 0.1], [0, -0.25], [-0.2, -0.05], [0.2, -0.22]]) sb(x + dx, GY + 0.95, z + dz, 0.16, 0.14, 0.16, ROSE[(k + Math.round(dx * 10)) % ROSE.length]);
            k++;
          }
          solid(x0, z0, x1, z1);
        };
        const cx = (G.x0 + G.x1) / 2, cz = (G.z0 + G.z1) / 2;
        bed(G.x0 + 0.4, G.z0 + 0.4, cx - 1.3, cz - 1.3, 0); bed(cx + 1.3, G.z0 + 0.4, G.x1 - 0.4, cz - 1.3, 1);
        bed(G.x0 + 0.4, cz + 1.3, cx - 1.3, G.z1 - 0.4, 2); bed(cx + 1.3, cz + 1.3, G.x1 - 0.4, G.z1 - 0.4, 3);
        sb(cx, GY + 0.35, cz, 0.5, 0.7, 0.5, '#d8d0c2'); sb(cx, GY + 0.8, cz, 1.1, 0.16, 1.1, '#cfc7b8'); box(root, 0.9, 0.04, 0.9, WMAT, cx, GY + 0.9, cz); sb(cx + 0.3, GY + 0.98, cz - 0.2, 0.14, 0.12, 0.2, '#90a4ae'); round(cx, cz, 0.6);
        for (const [x, z] of [[G.x0 + 0.6, cz - 0.9], [G.x1 - 0.6, cz + 0.9]]) { box(root, 0.1, 1.0, 0.1, '#2f3b36', x, GY + 0.5, z); box(root, 0.26, 0.3, 0.26, M.lamp, x, GY + 1.1, z); round(x, z, 0.15); }
        K.taken.push([cx, cz, 9]);
      },
      roseArch(x, z, axis) {
        const y = gy(x, z);
        for (const s of [-0.62, 0.62]) sb(axis === 'x' ? x + s : x, y + 1.15, axis === 'x' ? z : z + s, 0.2, 2.3, 0.2, '#f4efe6');
        for (let k = 0; k < 5; k++) { const a = (k / 4) * Math.PI; sb(axis === 'x' ? x + Math.cos(a) * 0.62 : x, y + 2.3 + Math.sin(a) * 0.35, axis === 'x' ? z : z + Math.cos(a) * 0.62, 0.24, 0.14, 0.3, '#f4efe6'); }
        for (let k = 0; k < 12; k++) { const o = r() < 0.5 ? -0.7 : 0.7; sb(axis === 'x' ? x + o : x + (r() - 0.5) * 0.4, y + 0.6 + r() * 2.0, axis === 'x' ? z + (r() - 0.5) * 0.4 : z + o, 0.18, 0.18, 0.18, k % 3 ? '#4f8f3c' : '#e53950'); }
      },
      pavilion(cx, cz) {
        const y = gy(cx, cz);
        sb(cx, y + 0.06, cz, 4.4, 0.12, 4.4, '#cfc6b6'); sb(cx, y + 0.13, cz, 3.8, 0.04, 3.8, '#d9d1c2');
        for (const [dx, dz] of [[-1.85, -1.85], [1.85, -1.85], [-1.85, 1.85], [1.85, 1.85]]) { sb(cx + dx, y + 1.25, cz + dz, 0.22, 2.3, 0.22, '#f4efe6'); round(cx + dx, cz + dz, 0.2); }
        for (const s2 of [-1, 1]) { sb(cx + s2 * 1.85, y + 2.45, cz, 0.2, 0.2, 4.1, '#f4efe6'); sb(cx, y + 2.45, cz + s2 * 1.85, 4.1, 0.2, 0.2, '#f4efe6'); }
        for (let k = -4; k <= 4; k++) sb(cx + k * 0.46, y + 2.62, cz, 0.12, 0.14, 4.5, '#e9e1d2');
        for (let k = 0; k < 26; k++) { const a = r() * Math.PI * 2, d = 1.6 + r() * 0.5; sb(cx + Math.cos(a) * d, y + 2.75 + r() * 0.1, cz + Math.sin(a) * d, 0.35, 0.18, 0.35, r() < 0.35 ? '#ce93d8' : r() < 0.5 ? '#5aa64a' : '#6cb85a'); }
        for (const [dx, dz] of [[-1.85, -1.85], [1.85, 1.85]]) for (let k = 0; k < 6; k++) sb(cx + dx + (r() - 0.5) * 0.25, y + 0.3 + k * 0.38, cz + dz + (r() - 0.5) * 0.25, 0.2, 0.22, 0.2, k % 2 ? '#5aa64a' : '#ce93d8');
        box(root, 0.3, 0.35, 0.3, M.lamp, cx, y + 2.15, cz); sb(cx, y + 2.36, cz, 0.04, 0.12, 0.04, '#2f3b36');
        const flag = pivot(root, cx + 1.85, y + 2.55, cz - 1.85); flag.userData.noBake = true; box(flag, 0.05, 0.9, 0.05, '#5d4037', 0, 0.45, 0); const cloth = pivot(flag, 0, 0.75, 0); box(cloth, 0.6, 0.32, 0.03, '#e53935', 0.32, 0, 0);
        anims.push((t) => { cloth.rotation.y = Math.sin(t * 2.2) * 0.35; cloth.scale.x = 0.9 + Math.sin(t * 3.1) * 0.1; });
        K.bench(cx, cz - 1.25, 0, 'wood');
        K.taken.push([cx, cz, 4]);
      },
      telescope(tx, tz, rot) {
        const g = pivot(root, tx, gy(tx, tz), tz); g.rotation.y = rot;
        box(g, 0.14, 0.95, 0.14, '#455a64', 0, 0.48, 0); box(g, 0.56, 0.24, 0.24, '#546e7a', 0.12, 1.0, 0); box(g, 0.1, 0.18, 0.18, '#90caf9', 0.42, 1.02, 0); box(g, 0.36, 0.06, 0.36, '#37474f', 0, 0.03, 0);
        round(tx, tz, 0.35);
      },
      jettyLamps(rect, axis, end) {
        const top = gy((rect.x0 + rect.x1) / 2, (rect.z0 + rect.z1) / 2);
        const pts = axis === 'x' ? [[end, rect.z0 + 0.15], [end, rect.z1 - 0.15]] : [[rect.x0 + 0.15, end], [rect.x1 - 0.15, end]];
        for (const [x, z] of pts) { box(root, 0.1, 0.9, 0.1, '#5d4037', x, top + 0.45, z); box(root, 0.22, 0.24, 0.22, M.lamp, x, top + 0.98, z); round(x, z, 0.12); }
      },
      spring(sx, sz, dir = 1) {
        const hh = gy(sx, sz - 2 * dir);
        for (const [dx, dz, s] of [[-1.5, 0.1, 1.2], [1.5, 0, 1.1], [-0.4, -0.7, 1.3], [0.7, -0.8, 1.0], [-2.6, -0.6, 0.9], [2.4, -0.7, 0.8]]) { rock(root, sx + dx, hh, sz + dz * dir, r, s, true); round(sx + dx, sz + dz * dir, 0.45 * s); }
        const w0 = L.water(sx, sz + 1.2 * dir);
        const top = hh + 0.75, bot = (w0 === null ? hh : w0) + 0.02;
        for (let k = 0; k < 3; k++) { const y1 = top - (top - bot) * (k / 3), y2 = top - (top - bot) * ((k + 1) / 3); sb(sx, (y1 + y2) / 2, sz + (0.25 + k * 0.28) * dir, 0.8 - k * 0.1, y1 - y2, 0.1, k % 2 ? '#cfeeff' : '#e6f7ff'); sb(sx, y2 + 0.02, sz + (0.38 + k * 0.28) * dir, 0.85, 0.04, 0.2, '#ffffff'); }
      },
      picnicTable(x, z, rot) {
        const g = pivot(root, x, gy(x, z), z); g.rotation.y = rot;
        box(g, 2.0, 0.1, 0.9, '#a37a52', 0, 0.78, 0); for (const sz of [-0.75, 0.75]) box(g, 2.0, 0.08, 0.32, '#98704a', 0, 0.46, sz);
        for (const sx of [-0.8, 0.8]) { box(g, 0.1, 0.8, 0.1, '#7a5a3c', sx, 0.4, -0.3); box(g, 0.1, 0.8, 0.1, '#7a5a3c', sx, 0.4, 0.3); box(g, 0.1, 0.1, 1.8, '#7a5a3c', sx, 0.38, 0); }
        const along2 = Math.abs(Math.cos(rot)) > 0.5; solid(x - (along2 ? 1.05 : 0.95), z - (along2 ? 0.95 : 1.05), x + (along2 ? 1.05 : 0.95), z + (along2 ? 0.95 : 1.05));
        K.taken.push([x, z, 2]);
      },
      blanket(x, z, c) {
        const hh = gy(x, z);
        for (let a = 0; a < 4; a++) for (let b = 0; b < 3; b++) sb(x - 0.75 + a * 0.5, hh + 0.02, z - 0.5 + b * 0.5, 0.5, 0.03, 0.5, (a + b) % 2 ? c : '#ffffff');
        sb(x + 0.6, hh + 0.2, z + 0.3, 0.5, 0.32, 0.36, '#c8a165'); sb(x + 0.6, hh + 0.45, z + 0.3, 0.06, 0.2, 0.36, '#8d6e4c');
        sb(x - 0.4, hh + 0.08, z - 0.1, 0.16, 0.1, 0.16, '#f44336'); sb(x - 0.2, hh + 0.09, z + 0.2, 0.18, 0.12, 0.14, '#fff59d');
      },
      beehives(list) {
        const bees = [];
        for (const [x, z] of list) {
          const y = gy(x, z);
          sb(x, y + 0.15, z, 0.8, 0.3, 0.8, '#8d6e4c'); sb(x, y + 0.45, z, 0.7, 0.3, 0.7, '#f5f0e1'); sb(x, y + 0.75, z, 0.7, 0.3, 0.7, '#ffe082'); sb(x, y + 0.97, z, 0.86, 0.12, 0.86, '#8d6e4c'); sb(x, y + 0.36, z + 0.36, 0.3, 0.06, 0.04, '#3b2a1e');
          round(x, z, 0.5);
          const g = pivot(root, x, y + 0.9, z); g.userData.noBake = true; for (let k = 0; k < 4; k++) bees.push({ m: box(g, 0.07, 0.06, 0.07, '#ffca28', 0, 0, 0), o: r() * 6, rr: 0.5 + r() * 0.5 });
          K.taken.push([x, z, 1.5]);
        }
        anims.push((t) => bees.forEach((b) => { const a = t * 2.4 + b.o; b.m.position.set(Math.cos(a) * b.rr, Math.sin(a * 2.3) * 0.2, Math.sin(a * 1.3) * b.rr); }));
      },
      birdhouse(x, z) { const y = gy(x, z); sb(x, y + 0.9, z, 0.1, 1.8, 0.1, '#7a5a3c'); sb(x, y + 1.95, z, 0.5, 0.45, 0.45, '#ef9a9a'); sb(x, y + 2.25, z, 0.62, 0.12, 0.58, '#8d5a34'); sb(x, y + 1.98, z + 0.23, 0.12, 0.12, 0.02, '#3b2a1e'); round(x, z, 0.2); },
      stump(x, z) { const y = gy(x, z); sb(x, y + 0.18, z, 0.62, 0.36, 0.62, '#8d6e4c'); sb(x, y + 0.37, z, 0.54, 0.02, 0.54, '#d7b98c'); round(x, z, 0.35); },
      log(lx, lz, rot, len = 3.2) {
        const y = gy(lx, lz), g = pivot(root, lx, y, lz); g.rotation.y = rot;
        box(g, len, 0.5, 0.5, '#7b5a3c', 0, 0.25, 0); box(g, 0.04, 0.44, 0.44, '#cfae7e', len / 2 + 0.02, 0.25, 0); box(g, 0.6, 0.08, 0.4, '#7cb342', -0.6, 0.52, 0); box(g, 0.14, 0.16, 0.14, '#e53935', 0.8, 0.58, 0.1); box(g, 0.2, 0.05, 0.2, '#ffffff', 0.8, 0.66, 0.1);
        const c = Math.cos(rot), s = Math.sin(rot); for (let t = -len / 2 + 0.2; t <= len / 2 - 0.2; t += 0.5) round(lx + t * c, lz - t * s, 0.3);
      },
      ferns(x, z) { const y = gy(x, z); for (let f = 0; f < 4; f++) sb(x + (f % 2 ? 0.18 : -0.18), y + 0.18, z + (f < 2 ? 0.18 : -0.18), 0.12, 0.36, 0.3, f % 2 ? '#4f9a45' : '#5aa650'); },
      mushroom(x, z, c = '#e53935', y) { const yy = y !== undefined ? y : gy(x, z); sb(x, yy + 0.07, z, 0.08, 0.14, 0.08, '#f5ecd9'); sb(x, yy + 0.17, z, 0.2, 0.08, 0.2, c); },
      stoneRing(cx, cz, rr, n = 8) { for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2, x = cx + Math.cos(a) * rr, z = cz + Math.sin(a) * rr; if (!T.inside(x, z)) continue; sb(x, gy(x, z) + 0.12, z, 0.4, 0.24, 0.36, '#a7a29b'); } },
      oldWall(x0, z0, dx, dz, n) { for (let k = 0; k < n; k++) { const x = x0 + k * dx, z = z0 + k * dz, hh = k === 2 ? 0.3 : 0.55 + hash2(k, x) * 0.3; sb(x, gy(x, z) + hh / 2, z, 0.9, hh, 0.6, hash2(k, 1) < 0.5 ? '#a7a29b' : '#b3aca2'); if (k % 2) sb(x, gy(x, z) + hh + 0.07, z, 0.2, 0.14, 0.2, '#f06292'); solid(x - 0.45, z - 0.3, x + 0.45, z + 0.3); } },
      // under the ground: lanterns on the walls, roots through the roof, a timber frame at each way in
      tunnelDressing(id, o = {}) {
        const t = L.tunnels.find((x) => x.id === id);
        if (!t) return;
        let n = 0;
        for (const [i, j] of t.cells) {
          const x = i + 0.5, z = j + 0.5, fl = gy(x, z), up = gyUp(x, z);
          if (!L.covered(x, z)) continue;
          const ceil = Math.min(up - 0.3, fl + (t.ceil || 1.55));
          if (hash2(x * 3, z) < 0.18) for (let k = 0; k < 3; k++) sb(x + (r() - 0.5) * 0.7, ceil - 0.15 - k * 0.12, z + (r() - 0.5) * 0.7, 0.06, 0.3, 0.06, k % 2 ? '#8d6e4c' : '#6d4c33');
          // a lantern every few steps, on a cell next to the wall
          const wallSide = [[1, 0], [-1, 0], [0, 1], [0, -1]].find(([a, b]) => !L.tunnel(x + a, z + b));
          if (wallSide && (n++ % (o.every || 6)) === 0) {
            const [a, b] = wallSide;
            box(root, 0.24, 0.28, 0.24, o.glow ? M.lamp : M.lamp, x + a * 0.36, fl + 1.0, z + b * 0.36);
            sb(x + a * 0.44, fl + 1.0, z + b * 0.44, a ? 0.06 : 0.3, 0.06, b ? 0.06 : 0.3, '#2f3b36');
          }
          if (o.crystals && hash2(z, x * 5) < 0.12) { const g = pivot(root, x + (r() - 0.5) * 0.6, fl, z + (r() - 0.5) * 0.6); for (let k = 0; k < 3; k++) box(g, 0.12, 0.3 + r() * 0.3, 0.12, M.lamp, (r() - 0.5) * 0.2, 0.18, (r() - 0.5) * 0.2).rotation.z = (r() - 0.5) * 0.5; }
          if (o.shrooms && hash2(z * 2, x) < 0.2) K.mushroom(x + (r() - 0.5) * 0.6, z + (r() - 0.5) * 0.6, r() < 0.5 ? '#ffb74d' : '#a5d6a7', fl);
        }
        // timber frames where the cut goes under the roof
        for (const [i, j] of t.cells) {
          const x = i + 0.5, z = j + 0.5;
          if (!L.covered(x, z)) continue;
          for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const nx = x + a, nz = z + b;
            if (L.tunnel(nx, nz) !== id || L.covered(nx, nz)) continue;
            const fl = gy(x, z), ceil = Math.min(gyUp(x, z) - 0.3, fl + (t.ceil || 1.55));
            const ex = x + a * 0.5, ez = z + b * 0.5;
            sb(ex, ceil - 0.08, ez, a ? 0.24 : 1.02, 0.18, b ? 0.24 : 1.02, '#6d4c33');
            for (const s of [-0.42, 0.42]) {
              const px = ex + (a ? 0 : s), pz = ez + (b ? 0 : s);
              if (L.tunnel(px + (a ? 0 : Math.sign(s) * 0.6), pz + (b ? 0 : Math.sign(s) * 0.6)) === id) continue;
              sb(px, (fl + ceil) / 2, pz, 0.18, ceil - fl, 0.18, '#7a5a3c');
            }
          }
        }
      },
      tower(cx, cz) {
        const y = gy(cx, cz), R = 2.6;
        // a ruined round tower: broken walls of stone, open to the sky, a way in on the south side
        for (let k = 0; k < 20; k++) {
          const a = (k / 20) * Math.PI * 2, x = cx + Math.cos(a) * R, z = cz + Math.sin(a) * R;
          if (Math.abs(a - Math.PI / 2) < 0.4) continue;
          const tall = 1.2 + 2.4 * Math.max(0, Math.sin(a * 1.0 + 2.2)) * (0.6 + hash2(k, 7) * 0.4);
          for (let s = 0; s < tall; s += 0.5) sb(x, y + s + 0.25, z, 0.95, 0.5, 0.95, hash2(k, s) < 0.5 ? '#b3aca2' : '#a39c91');
          if (hash2(k, 3) < 0.5) sb(x, y + tall + 0.08, z, 0.5, 0.16, 0.6, '#6f9a52');
          round(x, z, 0.55);
        }
        for (let k = 0; k < 7; k++) { const a = r() * Math.PI * 2, d = R + 1 + r() * 2; sb(cx + Math.cos(a) * d, gy(cx + Math.cos(a) * d, cz + Math.sin(a) * d) + 0.18, cz + Math.sin(a) * d, 0.6, 0.36, 0.5, '#a7a29b'); }
        K.taken.push([cx, cz, R + 2]);
      },
      fairyRing(cx, cz, rr) {
        const sp = [];
        for (let k = 0; k < 14; k++) { const a = (k / 14) * Math.PI * 2, x = cx + Math.cos(a) * rr, z = cz + Math.sin(a) * rr; K.mushroom(x, z, k % 2 ? '#e53935' : '#f8bbd0'); }
        const g = pivot(root); g.userData.noBake = true;
        for (let k = 0; k < 10; k++) sp.push({ m: box(g, 0.08, 0.08, 0.08, M.lamp, cx, gy(cx, cz) + 1, cz), o: r() * 6, rr: 0.6 + r() * (rr - 0.6) });
        anims.push((t) => sp.forEach((p) => { const a = t * 0.6 + p.o; p.m.position.set(cx + Math.cos(a) * p.rr, gy(cx, cz) + 0.6 + Math.sin(t * 1.7 + p.o) * 0.3, cz + Math.sin(a) * p.rr); }));
      },
      windmill(cx, cz) {
        const y = gy(cx, cz);
        for (let k = 0; k < 6; k++) { const w = 3.0 - k * 0.3; sb(cx, y + 0.6 + k * 1.1, cz, w, 1.1, w, k % 2 ? '#f3ede2' : '#ebe4d6'); }
        sb(cx, y + 7.3, cz, 1.6, 0.9, 1.8, '#8d5a34'); sb(cx, y + 7.9, cz, 1.0, 0.4, 1.3, '#7a4a2c');
        sb(cx, y + 0.9, cz + 1.52, 0.8, 1.6, 0.06, '#6d4c41'); sb(cx + 0.8, y + 3.6, cz + 1.22, 0.4, 0.4, 0.06, '#90caf9');
        const hub = pivot(root, cx, y + 7.3, cz + 1.05); hub.userData.noBake = true;
        box(hub, 0.4, 0.4, 0.3, '#5d4037', 0, 0, 0);
        for (let k = 0; k < 4; k++) { const arm = pivot(hub); arm.rotation.z = (k * Math.PI) / 2; box(arm, 0.18, 4.4, 0.08, '#6d4c41', 0, 2.3, 0); for (let s = 0; s < 6; s++) box(arm, 0.9, 0.55, 0.04, s % 2 ? '#fafafa' : '#f0ebe0', 0.5, 0.9 + s * 0.6, 0.02); }
        anims.push((t) => { hub.rotation.z = -t * 0.6; });
        solid(cx - 1.55, cz - 1.55, cx + 1.55, cz + 1.55);
        K.taken.push([cx, cz, 4]);
      },
      // a waterfall: a sheet of water down a rock face, foam at the bottom, spray drifting down
      waterfall(x, z, top, bottom, w, axis = 'x') {
        const g = pivot(root); g.userData.noBake = true;
        for (let k = 0; k < Math.ceil(w / 0.5); k++) {
          const o = -w / 2 + 0.25 + k * 0.5;
          box(root, axis === 'x' ? 0.5 : 0.16, top - bottom, axis === 'x' ? 0.16 : 0.5, k % 2 ? '#cfeeff' : '#e6f7ff', axis === 'x' ? x + o : x, (top + bottom) / 2, axis === 'x' ? z : z + o);
        }
        sb(x, bottom + 0.04, z, axis === 'x' ? w + 0.6 : 1.2, 0.08, axis === 'x' ? 1.2 : w + 0.6, '#ffffff');
        const drops = [];
        for (let k = 0; k < 16; k++) drops.push({ m: box(g, 0.1, 0.16, 0.1, '#ffffff', x, top, z), o: r(), s: (r() - 0.5) * w });
        anims.push((t) => drops.forEach((d) => { const f = (t * 0.9 + d.o) % 1; d.m.position.set(axis === 'x' ? x + d.s : x + 0.12, top - f * (top - bottom), axis === 'x' ? z + 0.12 : z + d.s); }));
      },
      // seats round a sunken bowl: a low stone kerb on each ring, steps down to a wooden stage
      amphitheatre(cx, cz, rings, stageR) {
        for (const rr of rings) {
          const n = Math.round(rr * 5);
          for (let k = 0; k < n; k++) {
            const a = (k / n) * Math.PI * 2, x = cx + Math.cos(a) * rr, z = cz + Math.sin(a) * rr;
            if (Math.sin(a) > 0.93) continue;     // the aisle on the south side
            sb(x, gy(x, z) + 0.14, z, 0.7, 0.28, 0.7, hash2(k, rr) < 0.5 ? '#d8cfc0' : '#cfc6b6');
          }
        }
        const y = gy(cx, cz);
        for (let k = -3; k <= 3; k++) sb(cx + k * 0.5, y + 0.1, cz, 0.48, 0.2, stageR * 2 - 0.6, hash2(k, 9) < 0.5 ? '#a37a52' : '#98704a');
        for (const s of [-1, 1]) { sb(cx + s * (stageR - 0.3), y + 1.3, cz - stageR + 0.6, 0.2, 2.6, 0.2, '#8d6e4c'); }
        sb(cx, y + 2.6, cz - stageR + 0.6, stageR * 2 - 0.4, 0.2, 0.2, '#8d6e4c');
        for (let k = 0; k < 9; k++) sb(cx - stageR + 0.5 + k * ((stageR * 2 - 1) / 8), y + 2.45, cz - stageR + 0.6, 0.22, 0.22, 0.22, ['#e53935', '#ffd54f', '#43a047', '#1e88e5'][k % 4]);
        K.taken.push([cx, cz, stageR + 6]);
      },
      // a little group of trees standing together (a copse), kept off paths
      grove(cx, cz, n, kinds, rr = 3.2) {
        let made = 0;
        for (let k = 0; k < n * 6 && made < n; k++) {
          const a = r() * Math.PI * 2, d = Math.sqrt(r()) * rr, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
          if (!free(x, z, 1.0, 1.6) || K.taken.some(([tx, tz]) => Math.hypot(tx - x, tz - z) < 2.0)) continue;
          K.tree(kinds[made % kinds.length], x, z, 0.9 + r() * 0.35); K.taken.push([x, z, 1.2]); made++;
        }
      },
      // a patch of wild flowers on the grass
      flowerPatch(cx, cz, rr, cols) {
        for (let k = 0; k < rr * rr * 5; k++) { const a = r() * Math.PI * 2, d = Math.sqrt(r()) * rr, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d; if (!T.inside(x, z) || L.kind(x, z) || L.tunnel(x, z)) continue; const y = gyUp(x, z); sb(x, y + 0.14, z, 0.06, 0.28, 0.06, '#4f8f3c'); sb(x, y + 0.31, z, 0.15, 0.12, 0.15, cols[k % cols.length]); }
      },
      // a weathered outcrop of rock breaking through the grass
      outcrop(cx, cz, s = 1) {
        for (let k = 0; k < 5; k++) { const x = cx + (r() - 0.5) * 2.2 * s, z = cz + (r() - 0.5) * 2.2 * s; if (!free(x, z, 0.5, 1)) continue; const w = (0.8 + r() * 0.9) * s, hh = (0.5 + r() * 0.9) * s; sb(x, gy(x, z) + hh / 2 - 0.1, z, w, hh, w * (0.7 + r() * 0.4), hash2(x, z) < 0.5 ? '#a39b8f' : '#978f84'); if (r() < 0.5) sb(x, gy(x, z) + hh - 0.05, z, w * 0.7, 0.1, w * 0.5, '#7cb342'); round(x, z, w * 0.5); }
      },
      extraRoofs: [],
      // a giant old tree you can walk into: a ring of trunk with a doorway, roots, and a crown that fades away while you're inside
      giantTree(cx, cz, R = 3.2, door = Math.PI / 2, crownY = 7, back = null) {
        const nearBack = (a, w) => { if (back === null) return false; let d = a - back; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return Math.abs(d) < w; };
        const y = gy(cx, cz), bark = ['#6d4c33', '#5f422c', '#7a5638'];
        for (let k = 0; k < 26; k++) {
          const a = (k / 26) * Math.PI * 2;
          let d = a - door; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
          if (Math.abs(d) < 0.42 || nearBack(a, 0.55)) continue;
          const x = cx + Math.cos(a) * R, z = cz + Math.sin(a) * R;
          if (L.tunnel(x, z)) continue;
          for (let s = 0; s < crownY + 1; s += 1) sb(x, y + s + 0.5, z, 1.05, 1.0, 1.05, bark[(k + s) % 3]);
          round(x, z, 0.62);
        }
        // the doorway's lintel, and roots spreading out
        const dx = Math.cos(door), dz = Math.sin(door);
        for (let s = 2.4; s < crownY + 1; s += 1) sb(cx + dx * R, y + s + 0.5, cz + dz * R, 1.05, 1.0, 1.05, bark[1]);
        for (let k = 0; k < 9; k++) {
          const a = (k / 9) * Math.PI * 2 + 0.2;
          let d = a - door; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
          if (Math.abs(d) < 0.6 || nearBack(a, 0.9)) continue;
          for (let s = 0; s < 3; s++) { const rr = R + 0.8 + s * 0.9, x = cx + Math.cos(a) * rr, z = cz + Math.sin(a) * rr; sb(x, gy(x, z) + 0.35 - s * 0.1, z, 0.9, 0.7 - s * 0.15, 0.9, bark[s % 3]); }
          round(cx + Math.cos(a) * (R + 1.2), cz + Math.sin(a) * (R + 1.2), 0.55);
        }
        const crown = pivot(root, cx, y, cz); crown.userData.noBake = true;
        const leaf = ['#3f8a3a', '#4f9a46', '#5aa650', '#468f3f'];
        for (let k = 0; k < 70; k++) { const a = r() * Math.PI * 2, d = r() * (R + 5), hh = crownY + 0.6 + r() * 3.4 - d * 0.18; box(crown, 1.6 + r() * 1.4, 1.2 + r(), 1.6 + r() * 1.4, leaf[k % 4], Math.cos(a) * d, hh, Math.sin(a) * d); }
        for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2; box(crown, 0.8, 0.8, R + 3, bark[k % 3], Math.cos(a) * (R + 1.2), crownY - 0.2, Math.sin(a) * (R + 1.2)).rotation.y = -a + Math.PI / 2; }
        K.extraRoofs.push({ id: 'crown', test: [{ x0: cx - R - 0.5, x1: cx + R + 0.5, z0: cz - R - 0.5, z1: cz + R + 0.5 }], mats: [], hide: [crown], occ: true });
        K.taken.push([cx, cz, R + 5]);
      },
      // a still pool in a cave (you can't walk in it), with a soft glow
      cavePool(x, z, rr, y) {
        const yy = y !== undefined ? y : gy(x, z);
        for (let a = -rr; a <= rr; a += 0.5) for (let b = -rr; b <= rr; b += 0.5) { if (a * a + b * b > rr * rr) continue; sb(x + a, yy + 0.03, z + b, 0.52, 0.06, 0.52, hash2(a + x, b + z) < 0.5 ? '#2f7fb8' : '#3a8fc8'); }
        for (let k = 0; k < 14; k++) { const a = (k / 14) * Math.PI * 2; sb(x + Math.cos(a) * (rr + 0.2), yy + 0.12, z + Math.sin(a) * (rr + 0.2), 0.45, 0.24, 0.45, '#8d8478'); }
        box(root, rr * 1.2, 0.02, rr * 1.2, M.lamp, x, yy + 0.07, z).material = M.lamp;
        colliders.push(Object.assign({ x, z, r: rr + 0.1 }, lowMode ? { low: true } : {}));
      },
      // glowing crystals in a cluster
      crystals(x, z, s = 1, y, col) {
        const yy = y !== undefined ? y : gy(x, z), g = pivot(root, x, yy, z);
        const m = col ? new THREE.MeshLambertMaterial({ color: col, emissive: col, emissiveIntensity: 0.9 }) : M.lamp;
        for (let k = 0; k < 5; k++) { const c = box(g, 0.22 * s, (0.5 + r() * 0.9) * s, 0.22 * s, m, (r() - 0.5) * 0.5 * s, 0.35 * s, (r() - 0.5) * 0.5 * s); c.rotation.z = (r() - 0.5) * 0.7; c.rotation.x = (r() - 0.5) * 0.7; }
      },
      // stalactites hanging from a cave's ceiling, over the cells of a tunnel
      stalactites(id, n = 30) {
        const t = L.tunnels.find((q) => q.id === id); if (!t) return;
        const cov = t.cells.filter(([i, j]) => L.covered(i + 0.5, j + 0.5));
        for (let k = 0; k < n && cov.length; k++) {
          const [i, j] = cov[Math.floor(r() * cov.length)], x = i + 0.3 + r() * 0.4, z = j + 0.3 + r() * 0.4, fl = gy(x, z), ceil = Math.min(gyUp(x, z) - 0.3, fl + (t.ceil || 1.55)), len = 0.3 + r() * 0.7;
          sb(x, ceil - len / 2, z, 0.16, len, 0.16, hash2(x, z) < 0.5 ? '#9c8f80' : '#8a7e70');
        }
      },
      // a closed gate in the boundary hedge: where the wider world will join on later
      trailhead(x, z, rot, label) {
        const y = gy(x, z), g = pivot(root, x, y, z); g.rotation.y = rot;
        for (const s of [-1.6, 1.6]) { box(g, 0.3, 2.0, 0.3, '#6d4c33', s, 1.0, 0); box(g, 0.4, 0.14, 0.4, '#5d4030', s, 2.05, 0); }
        for (const h2 of [0.5, 1.0, 1.5]) box(g, 3.0, 0.14, 0.08, '#8d6e4c', 0, h2, 0);
        const dg = box(g, 0.1, 1.2, 0.08, '#8d6e4c', 0, 1.0, 0); dg.rotation.z = 0.95;
        box(g, 0.1, 1.4, 0.1, '#6d4c33', 2.4, 0.7, 0.4); box(g, 1.2, 0.34, 0.08, '#c49a6c', 2.7, 1.3, 0.4);
        const sp = textSprite(label, 0.3); sp.position.set(x + Math.cos(rot) * 2.6, y + 1.95, z - Math.sin(rot) * 2.6); root.add(sp);
        solid(x - Math.abs(Math.cos(rot)) * 1.8 - 0.2, z - Math.abs(Math.sin(rot)) * 1.8 - 0.2, x + Math.abs(Math.cos(rot)) * 1.8 + 0.2, z + Math.abs(Math.sin(rot)) * 1.8 + 0.2);
      },
      // a low, wide fountain: one basin, nothing around it to trip over
      lowFountain(FX, FZ, R = 2.4) {
        const y = gy(FX, FZ);
        for (let k = 0; k < 28; k++) { const a = (k / 28) * Math.PI * 2; sb(FX + Math.cos(a) * R, y + 0.25, FZ + Math.sin(a) * R, 0.7, 0.5, 0.7, k % 2 ? '#c9c0b0' : '#bdb3a2'); }
        const FW = waterize(new THREE.MeshLambertMaterial({ color: '#62b0e3', emissive: '#0b2a44', emissiveIntensity: 0.3 }), 'still');
        box(root, R * 1.75, 0.06, R * 1.75, FW, FX, y + 0.38, FZ);
        sb(FX, y + 0.7, FZ, 0.6, 1.0, 0.6, '#b3a998'); sb(FX, y + 1.25, FZ, 1.3, 0.14, 1.3, '#a69c8c'); box(root, 1.1, 0.05, 1.1, FW, FX, y + 1.34, FZ);
        colliders.push({ x: FX, z: FZ, r: R + 0.3 });
        const jets = [], g = pivot(root); g.userData.noBake = true;
        for (let k = 0; k < 18; k++) jets.push(box(g, 0.12, 0.12, 0.12, k % 3 ? '#e3f4ff' : '#bfe6ff', FX, y + 1.4, FZ));
        anims.push((t) => jets.forEach((j, k) => { const a = (k / jets.length) * Math.PI * 2, f = (t * 0.8 + (k % 3) * 0.33) % 1, rr = 0.15 + f * 1.4; j.position.set(FX + Math.cos(a) * rr, y + 1.4 + Math.sin(f * Math.PI) * 0.7 - f * 1.0, FZ + Math.sin(a) * rr); }));
        K.taken.push([FX, FZ, R + 1]);
      },
      flies: [],
      butterflies(list) { for (const [cx, cz, n] of list) for (let k = 0; k < n; k++) K.flies.push([cx, cz]); },
    };
    // ---------- the plan dresses its park ----------
    const dressed = plan.dress(K) || {};
    for (const rf of K.extraRoofs) roofs.push(rf);
    // ---------- grass, flowers and leaf litter (lighter in the woods, thick in the meadows) ----------
    const TUFT = [];
    L.cells((i, j, x, z) => {
      if (!T.inside(x, z) || L.kind(x, z) || L.deck(x, z) || L.tunnel(x, z)) return;
      const hh = gyUp(x, z), look = (plan.tufts && plan.tufts(x, z, hh, L.zone(x, z), vnoise(x / 5, z / 5))) || 'lawn';
      if (look === 'none') return;
      const woods = look === 'woods', meadow = look === 'meadow', heath = look === 'heath';
      const n = woods ? 2 : meadow ? 3 : heath ? 2 : 1;
      const patch = hash2(Math.floor(x / 4) * 1.7, Math.floor(z / 4) * 2.3) < 0.38;
      for (let k = 0; k < n; k++) {
        if (r() > (meadow ? 0.6 : 0.5)) continue;
        const tx = i + 0.1 + r() * 0.8, tz = j + 0.1 + r() * 0.8, th = meadow ? 0.18 + r() * 0.2 : heath ? 0.14 + r() * 0.12 : 0.12 + r() * 0.08;
        TUFT.push([tx, hh + th / 2, tz, 0.1, th, 0.1, woods ? '#5b964a' : meadow ? (r() < 0.5 ? '#86b85a' : '#9cc463') : heath ? (r() < 0.5 ? '#8a9a5a' : '#7f9152') : '#6ba95a']);
        const fr = heath ? 0.18 : patch ? (meadow ? 0.5 : 0.14) : meadow ? 0.05 : woods ? 0.04 : 0.02;
        if (r() < fr) TUFT.push([tx + 0.08, hh + th + 0.05, tz, 0.13, 0.11, 0.13, heath ? ['#b07cc6', '#c792d8', '#9c6ab3'][Math.floor(r() * 3)] : ['#f06292', '#ffd54f', '#ffffff', '#ba68c8', '#ff8a65', '#64b5f6'][Math.floor(r() * (meadow ? 6 : 3))]]);
        if (woods && r() < 0.25) TUFT.push([tx, hh + 0.012, tz + 0.2, 0.3, 0.02, 0.22, ['#c58b3c', '#a86b32', '#d6a24a'][Math.floor(r() * 3)]]);
      }
    });
    // stones along the shore
    const shoreRocks = [];
    L.cells((i, j, x, z) => {
      if (!T.inside(x, z) || L.kind(x, z) || L.deck(x, z) || L.zone(x, z) || L.tunnel(x, z)) return;
      if (L.waterDist(x, z) > 1.1 || r() > 0.08 || keepClear(x, z)) return;
      const rx = x + (r() - 0.5) * 0.3, rz = z + (r() - 0.5) * 0.3;
      if (shoreRocks.some(([a, b]) => Math.hypot(a - rx, b - rz) < 2.6) || K.near(rx, rz, 1.4)) return;
      shoreRocks.push([rx, rz]);
      K.rock(rx, rz, 0.5 + r() * 0.3);
    });
    // ---------- sniff spots ----------
    for (const [x, z, look, kind] of plan.spots || []) {
      const s = addSpot(root, spots, colliders, x, z, kind, spotLooks[look], 0.42);
      s.group.position.y = gy(x, z);
      s.group.userData.noBake = true;
      if (L.covered(x, z)) colliders[colliders.length - 1].low = true;
    }
    // ---------- the land around the park: woods all round, kept outside the hedge ----------
    const outside = (x, z, m) => { for (let a = -m; a <= m; a += 1) for (let b = -m; b <= m; b += 1) if (T.inside(x + a, z + b) || isHole(x + a, z + b)) return false; return true; };
    const OUTT = [];
    for (let k = 0; k < 1600 && OUTT.length < 260; k++) {
      const x = L.X0 - 10 + r() * (L.X1 - L.X0 + 20), z = L.Z0 - 10 + r() * (18 - L.Z0 + 10);
      if (z > 17.5 || !outside(x, z, 2) || OUTT.some(([a, b]) => Math.hypot(a - x, b - z) < 3)) continue;
      OUTT.push([x, z]);
      if (r() < 0.45) pineTree(root, x, 0, z, r, 1.2 + r() * 0.4); else oakTree(root, x, 0, z, r, 1.1 + r() * 0.4);
    }
    for (let k = 0; k < 30; k++) { const x = -60 + k * 4 + r() * 1.5, z = 31.5 + r() * 1.5; oakTree(root, x, 0, z, r, 1.1 + r() * 0.3); }
    // ---------- the land beyond: fields and woods out to the horizon, hills behind them (so a low camera sees a world) ----------
    {
      const cx = (L.X0 + L.X1) / 2, cz = (L.Z0 + L.Z1) / 2, FAR = [];
      FAR.push([cx, -0.09, cz, 1000, 0.1, 1000, PAL.outsideB || '#64a250']);
      // field patches of slightly different greens and gold, like farmland seen from a hill
      for (let k = 0; k < 90; k++) {
        const a = r() * Math.PI * 2, d = 120 + r() * 240, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d * 0.9;
        if (z > 40 && Math.abs(x) < 120) continue;
        FAR.push([x, -0.05, z, 30 + r() * 40, 0.06, 24 + r() * 30, ['#7fb95e', '#8cc066', '#a9c46a', '#c9c27a', '#6fae55'][k % 5]]);
      }
      // woods beyond the hedge: tree crowns, thick near the park, thinning out
      const crowns = ['#3f8a3a', '#4a9440', '#3a7f36', '#468f3f', '#55994a'];
      for (let k = 0; k < 700; k++) {
        const a = r() * Math.PI * 2, d = 82 + Math.pow(r(), 1.6) * 130, x = cx + Math.cos(a) * d * 0.95, z = cz + Math.sin(a) * d * 0.98;
        if (z > 36 && Math.abs(x) < 110) continue;
        if (r() < 0.3 && d > 140) continue;
        const w = 3 + r() * 3, hh = 3 + r() * 5;
        FAR.push([x, hh / 2 + 1, z, w, hh, w, crowns[k % 5]]);
        FAR.push([x, 0.6, z, 0.6, 1.2, 0.6, '#5d4030']);
      }
      // hills on the horizon, layered and soft: wide, low steps, greener near, cooler further off
      for (let k = 0; k < 30; k++) {
        const a = (k / 30) * Math.PI * 2 + r() * 0.15, far = k % 2, d = (far ? 330 : 250) + r() * 40, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
        const W0 = 110 + r() * 80, H0 = (far ? 30 : 16) + r() * (far ? 22 : 12), tiers = 9;
        const col = far ? ['#6f9f8a', '#78a692', '#6a9886'] : ['#5f9a4c', '#66a052', '#5a9448'];
        for (let t = 0; t < tiers; t++) {
          const f = 1 - t / tiers, w = W0 * Math.sqrt(f) * (0.9 + r() * 0.15), hh = H0 / tiers;
          FAR.push([x, hh * t + hh / 2, z, w, hh, w * (0.75 + r() * 0.3), col[t % 3]]);
        }
        // a few trees along the near hills' brows
        if (!far) for (let t = 0; t < 10; t++) { const tx = x + (r() - 0.5) * W0 * 0.6, tz = z + (r() - 0.5) * W0 * 0.5; FAR.push([tx, H0 * 0.5 + 3, tz, 4, 6, 4, '#3f7f3a']); }
      }
      boxBatch(root, FAR);
    }
    // ---------- tunnels: nothing up top sits over a roof (it would be in the way down below) ----------
    for (let k = colliders.length - 1; k >= 0; k--) { const c = colliders[k]; if (c.under) continue; const cx = c.r !== undefined ? c.x : (c.x0 + c.x1) / 2, cz = c.r !== undefined ? c.z : (c.z0 + c.z1) / 2; if (L.covered(cx, cz) && !c.low) colliders.splice(k, 1); }
    // ---------- little pockets you can never reach are closed off (so nothing turns up in them) ----------
    const reach = new Set();
    {
      const hitC = (x, z) => colliders.some((c) => (c.r !== undefined ? (x - c.x) ** 2 + (z - c.z) ** 2 < c.r * c.r : x > c.x0 && x < c.x1 && z > c.z0 && z < c.z1));
      const open = (i, j) => T.inside(i + 0.5, j + 0.5) && !hitC(i + 0.5, j + 0.5);
      const key = (i, j, lv) => (i * 4096 + j) * 2 + lv;
      const lay = (i, j, ref) => { const lo = gy(i + 0.5, j + 0.5), u = gyUp(i + 0.5, j + 0.5); if (u - lo < 0.6) return [lo, 0]; return Math.abs(ref - u) < Math.abs(ref - lo) ? [u, 1] : [lo, 0]; };
      const st = [[0, 17, gy(0.5, 17.5), 0]];
      reach.add(key(0, 17, 0));
      while (st.length) {
        const [i, j, hh] = st.pop();
        for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const ni = i + a, nj = j + b;
          if (!T.inside(ni + 0.5, nj + 0.5)) continue;
          const [nh, lv] = lay(ni, nj, hh);
          const kk = key(ni, nj, lv);
          if (reach.has(kk) || Math.abs(nh - hh) > 0.45 || (lv === 0 && !open(ni, nj))) continue;
          reach.add(kk); st.push([ni, nj, nh, lv]);
        }
      }
      for (let i = L.X0; i < L.X1; i++) for (let j = L.Z0; j < L.Z1; j++) if (open(i, j) && !reach.has(key(i, j, 0)) && !L.covered(i + 0.5, j + 0.5)) solid(i, j, i + 1, j + 1, { pocket: true });
    }
    // ---------- everything plain becomes one mesh ----------
    boxBatch(root, SB);
    boxBatch(root, HEDGE);
    boxBatch(root, TUFT);
    boxBatch(root, REED);
    bakeStatic(root);
    const flies = [];
    { const g = pivot(root); g.userData.noBake = true;
      for (const [cx, cz] of K.flies) {
        const b = pivot(g), col = ['#fff176', '#ffffff', '#ffb74d', '#ce93d8', '#81d4fa'][Math.floor(r() * 5)];
        const Lw = box(b, 0.16, 0.02, 0.14, col, -0.08, 0, 0), Rw = box(b, 0.16, 0.02, 0.14, col, 0.08, 0, 0); box(b, 0.03, 0.03, 0.12, '#3b2a1e', 0, 0, 0);
        flies.push({ b, L: Lw, R: Rw, cx, cz, o: r() * 10, s: 0.6 + r() * 0.5, rr: 1.5 + r() * 2.5, y: gyUp(cx, cz) });
      } }
    const anim = (t) => {
      anims.forEach((f) => f(t));
      fallFX.forEach((p) => { const f = (t * 1.2 + p.o) % 1; p.m.position.set(p.x, p.y0 - f * p.h, p.z + 0.1); });
      for (const f of flies) {
        const a = t * f.s + f.o, x = f.cx + Math.cos(a) * f.rr + Math.sin(a * 2.3) * 0.6, z = f.cz + Math.sin(a * 0.8) * f.rr;
        f.b.position.set(x, f.y + 0.7 + Math.sin(a * 3.1) * 0.25, z);
        f.b.rotation.y = -a;
        const w = Math.sin(t * 18 + f.o) * 0.9; f.L.rotation.z = w; f.R.rotation.z = -w;
      }
    };
    // the closed walk the neighbours take (every other point of the plan's loop path)
    const loopLine = L.paths[plan.loopPath || 0].pts, LP = [];
    for (let k = 0; k < loopLine.length - 1; k += 2) LP.push(loopLine[k]);
    if (!L.paths[plan.loopPath || 0].closed) LP.push(...LP.slice().reverse());
    const shoreList = [];
    L.cells((i, j, x, z) => {
      if (!T.inside(x, z) || L.deck(x, z) || L.zone(x, z) || L.tunnel(x, z)) return;
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (isHole(x + a, z + b) && L.wkind(x + a, z + b) !== 'creek' && Math.abs(gy(x, z) - L.water(x + a, z + b)) < 0.8) { shoreList.push([x, z, x + a, z + b]); break; }
    });
    const shore = (pos) => {
      let best = null, bd = Infinity;
      for (const [x, z, wx, wz] of shoreList) { const d = Math.hypot(x - pos.x, z - pos.z); if (d < bd) { bd = d; best = [x, z, wx, wz]; } }
      if (!best) return null;
      const [x, z, wx, wz] = best;
      const p = new V3(x + (wx - x) * 0.3, 0, z + (wz - z) * 0.3);
      p.center = new V3(wx, 0, wz);
      return p;
    };
    return {
      colliders, spots, water: dressed.water, ponds: plan.ducks, onPath: (x, z) => { const k = L.kind(x, z); return !!k && !/Edge$/.test(k) && k !== 'bed'; },
      loop: { x: 11, z0: -11, z1: 11, pts: LP }, vendors: [], q: {}, noAutoSeats: true, clearance: true,
      height: T.height, upper: T.upper, inside: T.inside, bbox: T.bbox, roofs, secrets: plan.secrets, exit: { x: 0, z: 20.2 },
      lookout: plan.lookout, isWater: (x, z) => isHole(x, z), shore, anim,
      trickSpots: plan.trickSpots, meet: plan.meet, mapVer: plan.mapVer, spawn: plan.spawn, plan: plan.id, range: plan.range,
      reachable: (x, z) => reach.has((Math.floor(x) * 4096 + Math.floor(z)) * 2) || reach.has((Math.floor(x) * 4096 + Math.floor(z)) * 2 + 1),
      land: L,
    };
  }

  // ---------- Plan C: "Wildwood Vale" ----------
  // Rolling land everywhere, no loop: from a wide green by the gate, trails branch out. West, a creek valley
  // runs down from High Wood (a wooded upland with a rock face, a waterfall pouring off it) to Mirror Lake.
  // North, the Wildwood. East, the orchard lane climbs onto Eagle Rock, a great crag with a summit you can
  // stand on. Wows: walk into the Elder Oak and down into the Root Hall, then along the Underway to a crystal
  // cavern that lets you out behind the waterfall; and the Echo Cave in Eagle Rock's face, which opens into the
  // Hidden Hollow — a sunlit meadow walled in by rock, with its own pool and falls, that you can see from the
  // rim but only reach from below.
  const PLAN_C = (() => {
    const CREEK = [[-32, -95], [-31, -89], [-30, -84], [-27, -74], [-33, -62], [-30, -50], [-36, -40]];
    const HIGHWOOD = pkBlob(-34, -106, 24, 0.18, 7, 34, 1.3, 0.62);
    const EAGLE = pkBlob(36, -73, 21, 0.2, 5, 34, 1.08, 1.2);
    const HOLLOW = pkBlob(39, -87, 8.6, 0.16, 9, 24);
    const CROWN = pkBlob(39, -87, 12.5, 0.12, 11, 28);
    const GARDEN = { x0: 46, x1: 56, z0: -7, z1: 4 };
    const segD = (x, z, P) => { let d = Infinity; for (let k = 0; k < P.length - 1; k++) d = Math.min(d, pkSeg(x, z, P[k][0], P[k][1], P[k + 1][0], P[k + 1][1])); return d; };
    const plan = {
      id: 'c', seed: 41, mapVer: 4, gateW: 4,
      X0: -66, X1: 66, Z0: -122, Z1: 24,
      outline: [[-4, 19], [-24, 19], [-38, 15], [-50, 6], [-58, -8], [-62, -26], [-63, -48], [-60, -70], [-63, -92], [-58, -112], [-40, -119], [-18, -117], [0, -119], [20, -118], [40, -113], [55, -101], [61, -80], [63, -56], [60, -34], [62, -14], [56, 2], [44, 12], [26, 19], [4, 19], [4, 21.7], [-4, 21.7]],
      walls: [{ pts: [[45.5, -7.5], [56.5, -7.5], [56.5, 4.5], [45.5, 4.5], [45.5, -7.5]], gaps: [[45.5, -1.5, 0.6]], look: 'stone' }],
      zones: [{ id: 'garden', rect: GARDEN }],
      ground: (x, z, N) => {
        const [wx, wz] = N.warp(x, z, 1);
        let h = 2.5 * N.fbm(wx / 32, wz / 32, 3) + 0.6 * N.fbm(wx / 12 + 7, wz / 12, 2);
        h += clamp((-z - 6) / 100, 0, 1) * 2.4;                          // the land rises to the north
        h *= 1 - 0.85 * clamp((z - 2) / 12, 0, 1);                       // and lies quiet by the gate
        const dv = segD(x, z, CREEK.concat([[-40, -28], [-44, -18]]));
        h -= 2.0 * Math.exp(-((dv / 9) ** 2)) * clamp((-z - 24) / 14, 0, 1);   // the creek's valley
        return h + 0.4;
      },
      plateaus: [
        { id: 'highwood', poly: HIGHWOOD, h: 4.6, rim: 14, smooth: true, top: 0.9, cliff: pkArcs(HIGHWOOD, -34, -106, [[Math.PI * 0.2, Math.PI * 0.8]]), face: ['#9b9183', '#8f8679'] },
        { id: 'eagle', poly: EAGLE, h: 5.6, rim: 24, smooth: true, top: 1.2, cliff: pkArcs(EAGLE, 36, -73, [[Math.PI * 0.42, Math.PI * 1.15]]), face: ['#a59a8c', '#998f82'] },
        { id: 'crown', poly: CROWN, h: 5.2, rim: 1, top: 0.6, cliff: CROWN.map((_, k) => k), face: ['#a59a8c', '#998f82'] },
        { id: 'hollow', poly: HOLLOW, h: 0.75, rim: 1, sink: true, top: 0.35, cliff: HOLLOW.map((_, k) => k) },
      ],
      hills: [
        { x: 12, z: -25, r: 10, h: 1.3 },        // the oak's swell in the great meadow
        { x: 34, z: -70, r: 8, h: 1.6 },         // Eagle Rock's summit
        { x: -6, z: -8, r: 7, h: 0.6 },
        { x: 24, z: -40, r: 8, h: 0.8 },
      ],
      flats: [
        { c: [0, 7, 8.5], h: 0.4, soft: 4 }, { rect: { x0: -5, x1: 5, z0: 12, z1: 20 }, h: 0.4 },
        { rect: { x0: -24, x1: -10, z0: 2, z1: 14 }, h: 0.4, soft: 3 }, { c: [17, 10, 5.5], h: 0.4, soft: 3 },
        { c: [30.5, -47.5, 4.5], h: 1.0, soft: 4 },                       // in front of the Echo Cave
        { c: [-48, -89, 4.6], h: 1.5, soft: 2 }, { c: [-27, -89, 3.0], h: 1.5, soft: 2 },   // the Elder Oak; below the falls
        { rect: GARDEN, h: 0.6 }, { c: [34, -70, 3.2], h: 7.4 },
      ],
      lakes: [
        { id: 'lake', level: -0.5, lobes: [{ x: -38, z: -32, rx: 10, rz: 7, a: 0 }, { x: -46, z: -22, rx: 6.5, rz: 5, a: 2 }] },
        { id: 'hpool', level: 0.25, lobes: [{ x: 43, z: -91, rx: 3.2, rz: 2.6, a: 1 }] },
      ],
      creeks: [{ pts: CREEK, w: 2.2, top: 4.6, bottom: -0.5 }],
      paths: [
        // 0: the main way north, from the green through the great meadow into the Wildwood
        { pts: [[0, -1], [3, -10], [-1, -22], [3, -34], [0, -46], [-5, -58], [-10, -70], [-12, -80]], w: 3, kind: 'gravel' },
        { pts: [[0, 19.5], [0, 15.4]], w: 5, kind: 'pave', edge: false },
        // 2: the vale trail, down to the lake
        { pts: [[-6.5, 3], [-15, -2], [-23, -12], [-27, -24], [-27, -38]], w: 2.4, kind: 'gravel' },
        // 3: along the creek to the falls
        { pts: [[-27, -38], [-24, -50], [-28, -62], [-24, -72], [-23, -80], [-25, -86], [-27, -88.6]], w: 2.2, kind: 'dirt' },
        // 4: the orchard lane
        { pts: [[6.5, 3], [16, 0], [28, -5], [40, -9], [48, -14]], w: 2.4, kind: 'gravel' },
        // 5: up Eagle Rock's long east side to the summit
        { pts: [[40, -9], [48, -24], [56, -36], [57, -50], [53, -61], [45, -64], [38, -68], [35, -70]], w: 2.2, kind: 'dirt' },
        // 6: the Wildwood crossing: over the creek to the Elder Oak
        { pts: [[-12, -80], [-19, -78], [-24, -80], [-30, -81], [-37, -82], [-43, -81.5], [-47, -82.5], [-48, -85.6]], w: 2.2, kind: 'dirt' },
        // 7: north-east through the Wildwood to the hollow's rim
        { pts: [[-12, -80], [-6, -91], [4, -100], [14, -105], [22, -101], [26, -95]], w: 2, kind: 'dirt' },
        // 8: out onto the jetty
        { pts: [[-27, -36], [-29.5, -34]], w: 1.8, kind: 'gravel' },
        // 9: the meadow path to the Echo Cave's ledge
        { pts: [[3, -34], [14, -40], [24, -44], [29, -47]], w: 2, kind: 'dirt' },
      ],
      kindAt: (x, z, zone) => {
        if (Math.hypot(x, z - 7) < 8) return 'pave';
        if (x > -23 && x < -11 && z > 3 && z < 13) return 'sand';
        if (Math.hypot(x - 34, z + 70) < 2.4) return 'deckstone';
        if (zone === 'garden') return Math.abs(x - 51) < 1.0 || Math.abs(z + 1.5) < 1.0 ? 'white' : null;
        return undefined;
      },
      tunnels: [
        // the Echo Cave: in at the foot of Eagle Rock's face, through a big echoing chamber, out into the Hidden Hollow
        { id: 'underpass', pts: [[30, -48], [30, -55], [33, -61], [33, -68], [36, -74], [37.5, -79]], w: 3.6, depth: 0, base: 1.0, ceil: 2.3,
          rooms: [{ x: 32.5, z: -63, r: 5.2, wob: 0.3 }] },
        // the Underway: into the Elder Oak, down to the Root Hall, along under High Wood to the crystal cavern, out behind the falls
        { id: 'underway', pts: [[-48, -89.5], [-48, -95], [-45, -99], [-37, -101.5], [-29, -102], [-22, -100], [-24, -94], [-27.5, -89.5]], w: 3.4, depth: 0, base: 1.5, ceil: 2.3,
          rooms: [{ x: -45, z: -99, r: 5.6, wob: 0.3, sx: 1.2 }, { x: -21, z: -99.5, r: 5.8, wob: 0.3 }] },
      ],
      decks: [
        { kind: 'jetty', rect: { x0: -33.6, x1: -28.6, z0: -34.6, z1: -32.6 }, axis: 'x', h: -0.2 },
        { kind: 'bridge', rect: { x0: -33, x1: -26, z0: -83.5, z1: -79 }, axis: 'x' },
      ],
      ducks: [{ x0: -44, x1: -34, z0: -36, z1: -28 }, { x0: -50, x1: -43, z0: -25, z1: -19 }],
      lookout: { x0: 31, x1: 37, z0: -73, z1: -67 },
      palette: { grass: ['#84c068', '#7cba61', '#8ac56e'], outside: '#5a974a', outsideB: '#5f9d4d' },
      reedFree: (x, z) => z > -35.5 && z < -31.5 && x > -34 && x < -28,
      loopPath: 0,
      range: { idle: 0.03, perUnit: 0.25 },
      spawn: [0, 16],
    };
    const inHW = (x, z) => inPoly(HIGHWOOD, x, z), inEG = (x, z) => inPoly(EAGLE, x, z), inHO = (x, z) => inPoly(HOLLOW, x, z);
    const woods = (x, z, n = 0.5) => (z < -64 + (n - 0.5) * 10 && !inEG(x, z)) || (x < -44 && z < -40 + (n - 0.5) * 8);
    plan.tint = (x, z, hh, zone, n = 0.5) => {
      if (zone === 'garden') return ['#7dbb64', '#76b45e', '#83c069'];
      if (inHO(x, z)) return ['#9fd070', '#a8d677', '#96c968'];
      if (inEG(x, z) && hh > 3 + n * 1.5) return ['#a2b878', '#98b06f', '#aabf80'];
      if (inHW(x, z) && hh > 3.5) return ['#6aa757', '#629f50', '#71ad5c'];
      if (woods(x, z, n)) return ['#72ae5a', '#6aa654', '#78b35f'];
      if (x > 26 + (n - 0.5) * 10 && z > -50) return ['#93c76d', '#9bcc73', '#8cc268'];
      return null;
    };
    plan.tufts = (x, z, hh, zone, n = 0.5) => (inHO(x, z) ? 'meadow' : zone === 'garden' ? 'lawn' : woods(x, z, n) || (inHW(x, z) && hh > 3.5) ? 'woods' : inEG(x, z) && hh > 3.5 ? 'heath' : x > 26 && z > -50 ? 'meadow' : Math.abs(x) < 30 && z < -12 && z > -56 ? 'meadow' : 'lawn');
    plan.trickSpots = [
      { id: 'creekW', trick: 'jump', x: -35.4, z: -57, r: 1.1, kind: 'hop', to: 'creekE', text: 'Hop across' },
      { id: 'creekE', trick: 'jump', x: -30.4, z: -57, r: 1.1, kind: 'hop', to: 'creekW', text: 'Hop across' },
      { id: 'oak', trick: 'paw', x: 12, z: -23.9, r: 1.2, kind: 'oak', text: 'Paw at the hollow', daily: true },
    ];
    plan.meet = [['the summit of Eagle Rock', 35.5, -67.6], ['the jetty', -30, -33.6], ['the fountain', 0, 13.2], ['the old oak', 12, -21.6], ['the secret garden', 51, 0.5, 'roses']];
    plan.secrets = [
      { id: 'roses', name: 'The secret garden', rects: [GARDEN], hint: 'There’s a walled garden in the orchard that nobody has a key for. The ivy on its west wall grows suspiciously thick in one place.' },
      { id: 'underpass', name: 'The Echo Cave', rects: [{ x0: 27, x1: 38.5, z0: -69, z1: -50 }], under: true, hint: 'Shout at the foot of Eagle Rock, below the summit, and the rock shouts back. There’s a hollow in there somewhere.' },
      { id: 'hollow', name: 'The Hidden Hollow', rects: [{ x0: 32, x1: 46, z0: -95, z1: -80 }], hint: 'From the rim you can see a meadow inside Eagle Rock, with its own waterfall. No path goes down. Whatever echoes in the rock’s face might know the way.' },
      { id: 'roothall', name: 'The Root Hall', rects: [{ x0: -52, x1: -38, z0: -105, z1: -93 }], under: true, hint: 'The Elder Oak in the Wildwood is hollow. Old folk say its roots go down further than its branches go up.' },
      { id: 'falls', name: 'The crystal cavern', rects: [{ x0: -28, x1: -15, z0: -106, z1: -93 }], under: true, hint: 'Something glitters behind the waterfall at the end of the creek path. You’d have to get your paws wet to find out.' },
      { id: 'eagle', name: 'The top of Eagle Rock', rects: [{ x0: 31, x1: 38, z0: -73, z1: -66 }], high: true, hint: 'The view from the top of Eagle Rock takes in the whole park. Take the long way round from the orchard.' },
    ];
    plan.spots = [
      [-9.4, 12.6, 'bush'], [9.6, 2.6, 'hydrant'], [-3.6, -14.6, 'flowers'], [16.6, -14.4, 'bush'], [-9.4, -32.6, 'boulder'], [8.4, -48.4, 'stump'],
      [-26.6, 4.4, 'planter'], [-34.4, -6.6, 'bush'], [-48.4, -6.4, 'flowers'], [-22.6, -28.6, 'hydrant'], [-52.6, -38.4, 'boulder'],
      [24.6, 6.4, 'bush'], [34.6, -14.6, 'flowers'], [58.4, -20.6, 'boulder'], [38.4, -30.6, 'stump'], [54.6, -46.6, 'flowers'],
      [-18.6, -62.6, 'log'], [-38.6, -68.4, 'stump'], [-52.4, -74.6, 'bush'], [-4.6, -76.6, 'boulder'], [8.6, -88.4, 'stump'], [-16.4, -96.6, 'log'],
      [18.4, -112.4, 'flowers'], [-8.4, -110.6, 'boulder'], [48.6, -70.6, 'flowers'], [25.4, -88.6, 'boulder'], [-40.6, -112.6, 'flowers'], [-55.4, -100.6, 'stump'],
      [53.4, -5.4, 'flowers', 'hidden:roses'], [34.6, -64.6, 'boulder', 'hidden:underpass'], [44.6, -86.6, 'flowers', 'hidden:hollow'],
      [-46.4, -101.6, 'stump', 'hidden:roothall'], [-19.4, -101.4, 'boulder', 'hidden:falls'], [33.4, -71.6, 'flowers', 'hidden:eagle'],
    ];
    plan.dress = (K) => {
      const { sb, round, solid, gy, r, L } = K;
      // ----- the green by the gate: wide open, a low fountain, everything else at the edges -----
      const water = K.drinkFountain(-8.4, 16.6);
      K.mapBoard(8.4, 16.4, -0.3);
      K.noticeBoard(11.6, 15.2, -0.55);
      K.bin(-11, 15.6);
      K.lowFountain(0, 7, 2.2);
      for (const [x, z, rot] of [[-7.6, 13.2, Math.PI * 0.82], [7.6, 13.2, -Math.PI * 0.82], [-9.8, -0.6, Math.PI * 0.3], [9.8, -0.6, -Math.PI * 0.3]]) K.bench(x, z, rot + Math.PI);
      for (const [x, z] of [[-6, 14.6], [6, 14.6], [-9, 4], [9, 4], [-4, -1.6], [4, -1.6]]) K.lamp(x, z);
      for (const x of [-14, -10, 10, 14]) { const z = 17.6; sb(x, gy(x, z) + 0.2, z, 2.6, 0.4, 1.0, '#a1785a'); sb(x, gy(x, z) + 0.42, z, 2.4, 0.06, 0.8, '#5d4037'); for (let k = 0; k < 6; k++) sb(x - 1 + k * 0.4, gy(x, z) + 0.6, z + (k % 2 ? 0.15 : -0.15), 0.2, 0.2, 0.2, ['#f06292', '#ffd54f', '#ba68c8'][k % 3]); solid(x - 1.3, z - 0.5, x + 1.3, z + 0.5); }
      K.playground({ x0: -23, x1: -11, z0: 3, z1: 13 });
      K.flowerBeds(17, 10);
      // ----- the great meadow: the old oak on its swell, blankets, a few lone trees, lots of room -----
      oakTree(K.root, 12, gy(12, -25), -25, r, 1.6); round(12, -25, 0.64); K.taken.push([12, -25, 4.5]);
      K.blanket(6.4, -18.6, '#e53935'); K.blanket(-8.6, -40.4, '#3d7fd6');
      for (const [x, z, k] of [[-12, -16, 'birch'], [22, -30, 'oak'], [-14, -48, 'oak'], [20, -52, 'birch'], [-20, -36, 'birch']]) K.tree(k, x, z, 1.0);
      K.along(0, 22, 2.4, (x, z) => K.lamp(x, z), { start: 12 });
      K.along(0, 30, -2.6, (x, z, rot) => { const rr = Math.round(rot / (Math.PI / 2)) * (Math.PI / 2); K.bench(x, z, rr + Math.PI); }, { start: 20 });
      // ----- Mirror Lake: jetty, willows, a bench looking out -----
      K.jettyLamps({ x0: -33.6, x1: -28.6, z0: -34.6, z1: -32.6 }, 'x', -33.3);
      K.tree('willow', -27.6, -27.0, 1); K.tree('willow', -51.4, -30.4, 1);
      K.bench(-24.4, -32.6, -Math.PI / 2);
      for (const [x, z] of [[-34, 0], [-40, -6], [-28, 6], [-44, 4], [-50, -12]]) K.tree('blossom', x, z, 1.05);
      // ----- the orchard and the secret garden behind its ivy wall -----
      for (let x = 22; x <= 40; x += 5) for (let z = -34; z <= -16; z += 5) { const jx = x + (hash2(x, z) - 0.5), jz = z + (hash2(z, x) - 0.5); if (K.free(jx, jz, 1.2, 1.5) && !K.near(jx, jz, 2)) { K.tree('apple', jx, jz, 1.0); K.taken.push([jx, jz, 1.5]); } }
      K.beehives([[58.2, -20.4], [58.8, -23.2]]);
      K.picnicTable(30, 6, 0); K.picnicTable(36, 3, Math.PI / 2); K.bin(33, 9);
      K.roseGarden(GARDEN, 0.6);
      for (const [x, z] of [[43.9, -3.0], [43.9, 0.0]]) K.shrub(x, z, 1.25, ['#ffffff', '#f5f5f5']);
      for (let z = -7; z <= 4; z += 0.6) if (Math.abs(z + 1.5) > 0.7) sb(44.9, gy(44.9, z) + 0.5 + r() * 0.5, z, 0.12, 0.5, 0.5, r() < 0.5 ? '#4f8f3c' : '#5f9e45');
      // ----- Eagle Rock: the summit with a cairn and telescope, the rim over the hollow -----
      K.telescope(35.6, -72, Math.PI); K.bench(32.6, -67.6, Math.PI / 2, 'stone');
      { const x = 35.8, z = -69.0, y = gy(x, z); for (let k = 0; k < 5; k++) sb(x, y + 0.2 + k * 0.32, z, 0.9 - k * 0.14, 0.32, 0.9 - k * 0.14, k % 2 ? '#a7a29b' : '#b3aca2'); round(x, z, 0.5); }
      K.along(5, 12, 1.7, (x, z) => K.lamp(x, z), { start: 6 });
      K.bench(25.4, -93.4, -Math.PI / 2 - 0.4, 'stone'); K.sign(23.4, -97.6, '👀 The rim', 0.4);
      K.scatter((x, z) => inEG(x, z) && !inHO(x, z) && gy(x, z) > 3 && Math.hypot(x - 34, z + 70) > 6, 22, [['pine', 0.6], ['birch', 0.4]], { x0: 14, x1: 60, z0: -100, z1: -50, minD: 4 });
      for (let k = 0; k < 16; k++) { const a = r() * Math.PI * 2, d = 10 + r() * 9, x = 36 + Math.cos(a) * d, z = -73 + Math.sin(a) * d * 1.2; if (inEG(x, z) && K.free(x, z, 0.6)) K.rock(x, z, 0.8 + r() * 0.6); }
      // the Echo Cave: a timber frame in the rock face, crystals and a still pool in the chamber
      K.tunnelDressing('underpass', { every: 4 });
      K.stalactites('underpass', 40);
      K.below(() => {
        K.cavePool(30.6, -64.6, 1.4);
        for (const [x, z, s] of [[35.6, -61.4, 1.2], [29.4, -61.0, 0.9], [34.8, -66.6, 1.0]]) K.crystals(x, z, s, undefined, '#7fd8ff');
      });
      for (const [x, z] of [[27.6, -45.8], [33.2, -45.6]]) K.shrub(x, z, 1.1);
      // the Hidden Hollow: wildflowers, a falls off the rock into its pool, a ring of standing stones, an ancient tree
      K.waterfall(43, -94.4, 5.4, 0.25, 1.6, 'x');
      K.stoneRing(36.4, -85.4, 2.6, 9);
      K.tree('blossom', 41.6, -82.6, 1.3); K.tree('oak', 34.2, -90.6, 1.25);
      K.butterflies([[38, -86, 7]]);
      { const g = pivot(K.root); g.userData.noBake = true; const fl = []; for (let k = 0; k < 24; k++) fl.push({ m: box(g, 0.08, 0.08, 0.08, M.lamp, 0, 0, 0), o: r() * 9, x: 34 + r() * 9, z: -92 + r() * 11 }); K.anims.push((t) => fl.forEach((f) => f.m.position.set(f.x + Math.sin(t * 0.7 + f.o) * 0.8, gy(f.x, f.z) + 0.6 + Math.sin(t * 1.3 + f.o) * 0.3, f.z + Math.cos(t * 0.5 + f.o) * 0.8))); }
      // ----- the Wildwood and High Wood -----
      const notIn = (x, z) => !(Math.hypot(x + 48, z + 89) < 9) && !(Math.hypot(x + 28, z + 89) < 5);
      K.scatter((x, z) => woods(x, z) && notIn(x, z) && !inHW(x, z), 210, [['oak', 0.38], ['pine', 0.32], ['birch', 0.3]], { x0: -62, x1: 34, z0: -119, z1: -36, minD: 2.6 });
      K.scatter((x, z) => inHW(x, z) && gy(x, z) > 3.6 && notIn(x, z), 70, [['pine', 0.7], ['oak', 0.3]], { x0: -64, x1: -4, z0: -119, z1: -88, minD: 2.8 });
      for (let k = 0; k < 110; k++) { const x = -62 + r() * 96, z = -118 + r() * 80; if (!woods(x, z) || !K.free(x, z, 0.5, 1.2) || K.near(x, z, 1)) continue; if (k % 3 === 0) K.mushroom(x, z, k % 2 ? '#e53935' : '#a1785a'); else K.ferns(x, z); }
      K.log(-16.6, -66.6, 0.4); K.log(6.6, -94.4, -0.5, 2.6); K.birdhouse(-8.6, -72.4);
      K.stoneRing(-2.6, -84.6, 1.8, 7); K.taken.push([-2.6, -84.6, 3]);
      // the Elder Oak, its back against High Wood's rock face
      K.giantTree(-48, -89.5, 3.3, Math.PI / 2, 7.5, -Math.PI / 2);
      K.tunnelDressing('underway', { every: 4, shrooms: true });
      K.stalactites('underway', 60);
      K.below(() => {
        for (let k = 0; k < 26; k++) { const a = r() * Math.PI * 2, d = r() * 4.6, x = -45 + Math.cos(a) * d * 1.2, z = -99 + Math.sin(a) * d; const fl = gy(x, z); sb(x, fl + 1.3 + r() * 0.6, z, 0.18, 0.9 + r() * 0.8, 0.18, r() < 0.5 ? '#6d4c33' : '#7a5638'); }
        for (const [x, z] of [[-49.6, -99.4], [-41.4, -97.0], [-45.4, -103.0]]) K.crystals(x, z, 0.8, undefined, '#b9f6ca');
        K.cavePool(-20, -101.6, 1.7);
        for (const [x, z, s] of [[-24.4, -97.6, 1.3], [-17.2, -97.4, 1.1], [-18.2, -104.0, 1.4], [-24.8, -103.6, 1.0], [-21.6, -95.6, 0.8]]) K.crystals(x, z, s, undefined, ['#7fd8ff', '#e1a6ff', '#7fd8ff', '#a6ffea', '#e1a6ff'][Math.floor(r() * 5)]);
      });
      // the creek: the spring on top of High Wood, the waterfall off its face
      K.spring(-32, -96.6, 1);
      K.waterfall(-31.2, -91.4, 4.8, 1.0, 2.4, 'x');
      K.sign(-10.6, -62.6, '🌳 Elder Oak · falls', 0.5); K.sign(41.6, -12.4, '⛰️ Eagle Rock', -0.5); K.sign(-21.6, -10.6, '🦆 Mirror Lake', 0.4);
      // ----- where the wider world will join on later -----
      K.trailhead(-61.2, -60, Math.PI / 2, 'To the moors — soon');
      K.trailhead(4, -117.6, 0, 'To the hills — soon');
      K.trailhead(61.6, -40, -Math.PI / 2, 'To the coast — soon');
      // copses, wild flowers and rocks so the open ground has things to walk towards
      for (const [x, z, n, k] of [[-14, -24, 4, ['birch']], [20, -4, 3, ['oak', 'birch']], [-18, -52, 4, ['oak', 'pine']], [24, -56, 4, ['pine', 'birch']], [-44, 0, 3, ['blossom']], [40, 10, 3, ['oak']], [-54, -52, 4, ['birch', 'oak']], [6, -62, 3, ['oak']]]) K.grove(x, z, n, k);
      for (const [x, z, rr, c] of [[-6, -28, 3.2, ['#ffd54f', '#ffffff']], [18, -36, 3.6, ['#e1a6ff', '#ffffff', '#f48fb1']], [-20, -6, 2.6, ['#ff8a65', '#ffd54f']], [38, -18, 3, ['#64b5f6', '#ffffff']], [8, -8, 2.4, ['#f48fb1', '#ffffff']], [40, -88, 3.4, ['#ffd54f', '#e1a6ff', '#ffffff', '#f48fb1']], [36, -82, 2.6, ['#64b5f6', '#ffffff']]]) K.flowerPatch(x, z, rr, c);
      for (const [x, z, s2] of [[26, -36, 1], [-12, -44, 0.8], [52, -40, 1.1], [16, -62, 0.9], [-36, -48, 0.8], [6, -44, 0.7]]) K.outcrop(x, z, s2);
      K.butterflies([[30, -20, 4], [-15, 10, 3], [51, -1, 3], [12, -26, 3], [-40, -10, 3]]);
      return { water };
    };
    return plan;
  })();

  const PARK_PLANS = { c: PLAN_C };

  // ===================================================================
  // Phase 4 places. Every place is 39 x 39 with the gate home in the south (0, 19.6),
  // and returns the same kind of description as the park:
  // colliders, spots (✨ sniff spots; kind 'dig' / 'pool' / 'glade' / 'pine'), water (drinking),
  // ponds (water to splash in), onPath, loop (neighbors' walking square), vendors, q (moving bits for game.js)
  // ===================================================================
  const m4b = new THREE.Matrix4();
  const qtmp = new THREE.Quaternion(), stmp = new V3(), ptmp = new V3();
  const UPY = new V3(0, 1, 0);
  function placeInst(mesh, i, x, y, z, s = 1, ry = 0, sy = s) {
    qtmp.setFromAxisAngle(new V3(0, 1, 0), ry);
    m4b.compose(ptmp.set(x, y, z), qtmp, stmp.set(s, sy, s));
    mesh.setMatrixAt(i, m4b);
  }
  function loopOnPath(L, w = 1.3) {
    return (x, z) => (Math.abs(Math.abs(x) - L.x) < w && z > L.z0 - w && z < L.z1 + w) ||
      ((Math.abs(z - L.z0) < w || Math.abs(z - L.z1) < w) && Math.abs(x) < L.x + w) ||
      (Math.abs(x) < w && z > L.z1 - 1);
  }
  function drawLoop(root, L, color, w = 1.6) {
    const len = 2 * L.x + w;
    box(root, len, 0.04, w, color, 0, 0.02, L.z0);
    box(root, len, 0.04, w, color, 0, 0.02, L.z1);
    box(root, w, 0.04, L.z1 - L.z0 + w, color, -L.x, 0.021, (L.z0 + L.z1) / 2);
    box(root, w, 0.04, L.z1 - L.z0 + w, color, L.x, 0.021, (L.z0 + L.z1) / 2);
    const z0 = L.z1, z1 = 19.6;
    box(root, w, 0.04, z1 - z0, color, 0, 0.022, (z0 + z1) / 2);
  }
  // a fence (or wall / rope) around the place with the gate home in the south
  function boundary(root, o = {}) {
    const col = o.color || '#f4efe6', post = o.post || col, h = o.height || 0.85;
    const north = o.north !== false;
    for (const y of o.rails || [0.35, 0.65]) {
      if (north) box(root, 39.2, 0.1, 0.08, col, 0, y, -19.6);
      box(root, 0.08, 0.1, 39.2, col, -19.6, y, 0);
      box(root, 0.08, 0.1, 39.2, col, 19.6, y, 0);
      box(root, 18.1, 0.1, 0.08, col, -10.55, y, 19.6);
      box(root, 18.1, 0.1, 0.08, col, 10.55, y, 19.6);
    }
    const posts = [];
    for (let t = -19.6; t <= 19.61; t += 1.96) {
      if (o.noPosts) break;
      if (north) posts.push([t, -19.6]);
      posts.push([-19.6, t], [19.6, t]);
      if (Math.abs(t) > 1.6) posts.push([t, 19.6]);
    }
    if (posts.length) {
      const pm = new THREE.InstancedMesh(geo(0.16, h, 0.16), mat(post), posts.length);
      posts.forEach(([x, z], i) => placeInst(pm, i, x, h / 2, z));
      root.add(pm);
    }
    box(root, 0.3, 1.5, 0.3, o.gate || '#a0703f', -1.6, 0.75, 19.6);
    box(root, 0.3, 1.5, 0.3, o.gate || '#a0703f', 1.6, 0.75, 19.6);
    const sign = textSprite(o.sign || '🏠 Home', 0.7);
    sign.position.set(0, 1.9, 19.6);
    root.add(sign);
  }
  // a drinking spot: a little fountain, trough or shower near the gate
  function drinkSpot(root, colliders, x, z, style = 'fountain') {
    const water = { pos: new V3(x, 0, z), bowl: new V3(x, 0, z + 0.65), taken: null };
    if (style === 'trough') {
      box(root, 1.2, 0.4, 0.6, '#8d6e4c', x, 0.2, z);
      box(root, 1.0, 0.04, 0.42, M.water, x, 0.39, z);
      box(root, 0.44, 0.1, 0.44, '#8d6e4c', x, 0.05, z + 0.65);
      box(root, 0.32, 0.03, 0.32, M.water, x, 0.1, z + 0.65);
    } else {
      box(root, 0.6, 0.5, 0.6, style === 'shower' ? '#e0e0e0' : '#a7a39c', x, 0.25, z);
      box(root, 0.7, 0.1, 0.7, '#8c8780', x, 0.55, z);
      box(root, 0.5, 0.04, 0.5, M.water, x, 0.61, z);
      box(root, 0.1, style === 'shower' ? 1.6 : 0.5, 0.1, '#7d8a94', x, style === 'shower' ? 1.4 : 0.85, z - 0.2);
      box(root, 0.44, 0.1, 0.44, '#3d7fd6', x, 0.05, z + 0.65);
      box(root, 0.32, 0.03, 0.32, M.water, x, 0.1, z + 0.65);
    }
    const drop = emojiSprite('💧', 0.45);
    drop.position.set(x, 1.55, z);
    root.add(drop);
    colliders.push({ x, z, r: 0.45 });
    return water;
  }
  // a sniff spot's scent: little glowing voxels drifting up in a slow spiral, with a twinkle on top
  const SCENT = {
    gold: new THREE.MeshBasicMaterial({ color: '#ffc21a', transparent: true, opacity: 0.95, depthWrite: false }),
    pale: new THREE.MeshBasicMaterial({ color: '#fffbea', transparent: true, opacity: 0.95, depthWrite: false }),
    mint: new THREE.MeshBasicMaterial({ color: '#ff9b3d', transparent: true, opacity: 0.9, depthWrite: false }),
    ring: new THREE.MeshBasicMaterial({ color: '#ffd24d', transparent: true, opacity: 0.75, depthWrite: false }),
    bubble: new THREE.MeshBasicMaterial({ color: '#c9ecff', transparent: true, opacity: 0.8, depthWrite: false }),
    rich: new THREE.MeshBasicMaterial({ color: '#ffc21a', transparent: true, opacity: 1, depthWrite: false }),
  };
  function scentFX(kind) {
    const g = new THREE.Group();
    const bub = kind === 'pool';
    const motes = [];
    for (let k = 0; k < 7; k++) {
      const s = 0.1 + (k % 3) * 0.035;
      const m = box(g, s, s, s, bub ? SCENT.bubble : k % 3 === 1 ? SCENT.mint : k % 2 ? SCENT.pale : SCENT.gold, 0, 0, 0);
      motes.push({ m, a: (k / 7) * Math.PI * 2, t: k / 7, s });
    }
    // a slow ring of little tiles on the ground marks the spot
    const ring = new THREE.Group();
    ring.position.y = -1.1;
    g.add(ring);
    if (!bub) for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; box(ring, 0.13, 0.03, 0.13, SCENT.ring, Math.cos(a) * 0.62, 0, Math.sin(a) * 0.62).rotation.y = -a; }
    // the twinkle: a little voxel star that turns and breathes
    const star = new THREE.Group();
    g.add(star);
    if (!bub) {
      box(star, 0.44, 0.09, 0.09, SCENT.gold, 0, 0, 0);
      box(star, 0.09, 0.44, 0.09, SCENT.gold, 0, 0, 0);
      box(star, 0.09, 0.09, 0.44, SCENT.gold, 0, 0, 0);
      box(star, 0.17, 0.17, 0.17, SCENT.pale, 0, 0, 0);
    } else box(star, 0.2, 0.2, 0.2, SCENT.bubble, 0, 0, 0);
    let time = Math.random() * 10;
    g.userData.gold = false;
    g.userData.tick = (dt) => {
      time += dt;
      const gold = g.userData.gold, sp = gold ? 1.4 : 1;
      for (const o of motes) {
        o.t = (o.t + dt * 0.32 * sp) % 1;
        const r = 0.42 * (1 - o.t * 0.5), a = o.a + time * 1.3 * sp;
        o.m.position.set(Math.cos(a) * r, -0.6 + o.t * 0.95, Math.sin(a) * r);
        const life = Math.sin(o.t * Math.PI);
        o.m.scale.setScalar(Math.max(0.05, life) * (gold ? 1.35 : 1));
        o.m.rotation.set(time + o.a, time * 0.7, 0);
      }
      ring.rotation.y = -time * 0.5;
      ring.scale.setScalar(1 + Math.sin(time * 2.4) * 0.06);
      star.rotation.y = time * 1.6;
      star.rotation.x = Math.sin(time * 0.9) * 0.4;
      star.position.y = 0.45 + Math.sin(time * 2.2) * 0.06;
      star.scale.setScalar((0.85 + Math.sin(time * 3.1) * 0.18) * (gold ? 1.6 : 1));
    };
    g.userData.tick(0);
    return g;
  }
  function setScentGold(g, on) {
    g.userData.gold = !!on;
    g.traverse((o) => {
      if (!o.isMesh) return;
      if (!o.userData.base) o.userData.base = o.material;
      if (o.userData.base !== SCENT.bubble) o.material = on ? SCENT.rich : o.userData.base;
    });
  }
  function addSpot(root, spots, colliders, x, z, kind, build, r = 0.42) {
    const g = pivot(root, x, 0, z);
    if (build) build(g);
    const sparkle = scentFX(kind);
    sparkle.position.set(0, 1.15, 0);
    g.add(sparkle);
    if (r) colliders.push({ x, z, r });
    const s = { pos: new V3(x, 0, z), cooldown: 0, sparkle, taken: null, phase: Math.random() * 6, kind, group: g };
    spots.push(s);
    return s;
  }
  const spotLooks = {
    bush(g) { box(g, 0.7, 0.5, 0.7, '#4f9a45', 0, 0.25, 0); box(g, 0.5, 0.3, 0.5, '#5fae54', 0.05, 0.6, -0.03); box(g, 0.1, 0.1, 0.1, '#e94f6a', 0.2, 0.55, 0.3); },
    hydrant(g) { box(g, 0.3, 0.5, 0.3, '#d63c3c', 0, 0.25, 0); box(g, 0.36, 0.08, 0.36, '#b52e2e', 0, 0.52, 0); box(g, 0.2, 0.12, 0.2, '#d63c3c', 0, 0.62, 0); box(g, 0.44, 0.1, 0.1, '#b52e2e', 0, 0.32, 0); },
    planter(g) {
      box(g, 0.8, 0.4, 0.5, '#8d6e63', 0, 0.2, 0);
      box(g, 0.7, 0.08, 0.4, '#5d4037', 0, 0.41, 0);
      [['#f06292', -0.25], ['#ffd54f', 0], ['#ba68c8', 0.25]].forEach(([c, x]) => { box(g, 0.06, 0.2, 0.06, '#4caf50', x, 0.5, 0); box(g, 0.12, 0.1, 0.12, c, x, 0.62, 0); });
    },
    lamppost(g) { box(g, 0.14, 2.2, 0.14, '#37474f', 0, 1.1, 0); box(g, 0.3, 0.3, 0.3, M.lamp, 0, 2.3, 0); box(g, 0.36, 0.06, 0.36, '#37474f', 0, 2.48, 0); box(g, 0.3, 0.12, 0.3, '#37474f', 0, 0.06, 0); },
    stump(g) { box(g, 0.6, 0.35, 0.6, '#8d6e4c', 0, 0.17, 0); box(g, 0.52, 0.02, 0.52, '#d7b98c', 0, 0.355, 0); box(g, 0.1, 0.12, 0.1, '#e53935', 0.35, 0.06, 0.2); box(g, 0.14, 0.04, 0.14, '#ffffff', 0.35, 0.13, 0.2); },
    log(g) { box(g, 1.2, 0.32, 0.32, '#7b5a3c', 0, 0.16, 0); box(g, 0.04, 0.26, 0.26, '#cfae7e', 0.62, 0.16, 0); box(g, 0.2, 0.06, 0.2, '#7cb342', -0.2, 0.33, 0); },
    pine(g) { box(g, 0.3, 0.9, 0.3, '#6d4c33', 0, 0.45, 0); box(g, 1.2, 0.5, 1.2, '#2e6b3a', 0, 1.0, 0); box(g, 0.8, 0.5, 0.8, '#357a42', 0, 1.45, 0); box(g, 0.08, 0.1, 0.08, '#e0a030', 0.16, 0.6, 0.16); },
    mound(g) { box(g, 0.8, 0.12, 0.8, '#e4cc8c', 0, 0.06, 0); box(g, 0.5, 0.12, 0.5, '#dcc283', 0, 0.16, 0); box(g, 0.14, 0.06, 0.14, '#c8a96a', 0.1, 0.24, 0.05); },
    boulder(g) { box(g, 0.8, 0.5, 0.7, '#9e9e9e', 0, 0.25, 0); box(g, 0.5, 0.3, 0.5, '#b0b0b0', 0.1, 0.6, 0); box(g, 0.2, 0.06, 0.2, '#7cb342', -0.2, 0.52, 0.2); },
    flowers(g) { [['#e91e63', -0.2, 0], ['#ffeb3b', 0.15, 0.1], ['#ffffff', 0, -0.2], ['#8e24aa', 0.2, -0.15]].forEach(([c, x, z]) => { box(g, 0.05, 0.3, 0.05, '#558b2f', x, 0.15, z); box(g, 0.14, 0.1, 0.14, c, x, 0.34, z); }); },
    signpost(g) { box(g, 0.12, 1.3, 0.12, '#8d6e4c', 0, 0.65, 0); box(g, 0.8, 0.22, 0.06, '#c49a6c', 0.25, 1.1, 0); box(g, 0.7, 0.2, 0.06, '#c49a6c', -0.2, 0.8, 0.02); },
  };
  // vendors: a little stall with an awning, a sign and a shopkeeper behind the counter. Faces +z before rotating.
  function stall(root, colliders, id, x, z, rot, o) {
    const V = D.VENDORS[id];
    const g = pivot(root, x, 0, z);
    g.rotation.y = rot;
    box(g, 1.8, 0.9, 0.7, o.counter, 0, 0.45, 0.1);
    box(g, 1.9, 0.08, 0.8, o.top || '#efe6d8', 0, 0.94, 0.12);
    box(g, 1.8, 2.0, 0.12, o.wall, 0, 1.0, -0.75);
    for (const sx of [-0.85, 0.85]) box(g, 0.1, 2.1, 0.1, o.post || '#6d4c41', sx, 1.05, 0.4);
    for (let k = 0; k < 6; k++) box(g, 0.33, 0.08, 1.4, k % 2 ? o.awning : '#ffffff', -0.83 + k * 0.33, 2.15, -0.05);
    const keeper = buildPlayer({ shirt: o.shirt || '#ef5350', hair: o.hair || '#4e342e' });
    keeper.root.position.set(0, 0, -0.35);
    g.add(keeper.root);
    (o.goods || []).forEach((e, k) => { const sp = emojiSprite(e, 0.34); sp.position.set(-0.55 + k * 0.55, 1.15, 0.2); g.add(sp); });
    const sign = textSprite(`${V.icon} ${V.name}`, 0.48);
    sign.position.set(0, 2.7, 0);
    g.add(sign);
    g.userData.vendor = id;
    const side = Math.abs(Math.sin(rot)) > 0.5;
    const cx = x - Math.sin(rot) * 0.2, cz = z - Math.cos(rot) * 0.2;
    const hw = side ? 0.65 : 1.0, hd = side ? 1.0 : 0.65;
    colliders.push({ x0: cx - hw, x1: cx + hw, z0: cz - hd, z1: cz + hd });
    return { id, group: g, front: new V3(x + Math.sin(rot) * 1.35, 0, z + Math.cos(rot) * 1.35) };
  }
  // the shaped place being built right now (tufts and flowers stay on its ground)
  let curT = null;
  const onShape = (x, z) => !curT || (curT.inside(x, z) && !curT.sloped(x, z));
  const groundY = (x, z) => (curT ? curT.height(x, z) : 0);
  function tufts(root, n, color, ok, rr, y = 0.07, size = 0.12) {
    const t = new THREE.InstancedMesh(geo(size, 0.16, size), mat(color), n);
    let i = 0;
    for (let k = 0; k < n * 20 && i < n; k++) {
      const x = (rr() * 2 - 1) * 19, z = (rr() * 2 - 1) * 19;
      if (!ok(x, z) || !onShape(x, z)) continue;
      placeInst(t, i++, x, y + groundY(x, z), z);
    }
    t.count = i;
    root.add(t);
  }
  function flowerField(root, n, cols, ok, rr) {
    const f = new THREE.InstancedMesh(geo(0.12, 0.12, 0.12), new THREE.MeshLambertMaterial({ color: '#ffffff' }), n);
    const cc = cols.map((c) => new THREE.Color(c));
    let i = 0;
    for (let k = 0; k < n * 20 && i < n; k++) {
      const x = (rr() * 2 - 1) * 19, z = (rr() * 2 - 1) * 19;
      if (!ok(x, z) || !onShape(x, z)) continue;
      placeInst(f, i, x, 0.08 + groundY(x, z), z);
      f.setColorAt(i, cc[i % cc.length]);
      i++;
    }
    f.count = i;
    root.add(f);
  }

  // ----- shaped places: the original 39 x 39 square (kept at ground level), trimmed corners and new parts around it -----
  function coreSquare(cut = {}) {
    const E = 19.5, nw = cut.nw || 0, ne = cut.ne || 0, sw = cut.sw || 0, se = cut.se || 0;
    return [[-E + nw, -E], [E - ne, -E], [E, -E + ne], [E, E - se], [E - se, E], [1.6, E], [1.6, 21], [-1.6, 21], [-1.6, E], [-E + sw, E], [-E, E - sw], [-E, -E + nw]];
  }
  function gateHome(root, o = {}) {
    for (const x of [-1.6, 1.6]) box(root, 0.3, 1.5, 0.3, o.gate || '#a0703f', x, 0.75, 20.6);
    box(root, 3.5, 0.18, 0.18, o.gate || '#a0703f', 0, 1.5, 20.6);
    const sign = textSprite(o.sign || '🏠 Home', 0.7);
    sign.position.set(0, 2.1, 20.6);
    root.add(sign);
  }
  // o: walk, blocks, areas, roofs, style (for drawTerrain, with outer ground), wall (edgeWall look), colliders
  function shapedPlace(root, o) {
    const T = terrain({ walk: o.walk, blocks: o.blocks || [], areas: o.areas || [], roofs: o.roofs || [] });
    const style = Object.assign({ outer: { h: 0, margin: 12 } }, o.style);
    const roofs = drawTerrain(root, T, style);
    if (o.wall !== false) edgeWall(root, T, o.colliders, Object.assign({ h: 0.9, a: '#8d6e4c', b: '#7b5e40', floor: style.outer.h }, o.wall, { gaps: [{ x0: -2, x1: 2, z0: 19, z1: 22.5 }].concat((o.wall && o.wall.gaps) || []) }));
    if (o.gate !== false) gateHome(root, o.gate || {});
    curT = T;
    return { T, roofs };
  }
  // things you can walk into (a tent, a hollow tree, an arch) fade like cliffs while you are inside
  function fadeable(group) {
    const mats = [], seen = new Map();
    group.traverse((m) => {
      if (!m.isMesh || !m.material || m.material.isSpriteMaterial) return;
      if (!seen.has(m.material)) { const c = m.material.clone(); seen.set(m.material, c); mats.push(c); }
      m.material = seen.get(m.material);
    });
    return mats;
  }
  // a hidden-place extra for the return value of a place
  const shapeOut = (T, roofs, extra) => Object.assign({ height: T.height, upper: T.upper, inside: T.inside, bbox: T.bbox, roofs, exit: { x: 0, z: 20.2 } }, extra);

  // ----- little animals and cars (they face +z; cars face +x) -----
  function buildCritter(kind, color) {
    const g = new THREE.Group();
    switch (kind) {
      case 'pigeon':
        box(g, 0.16, 0.14, 0.26, '#9ea7b3', 0, 0.15, 0);
        box(g, 0.17, 0.06, 0.2, '#8a93a0', 0, 0.19, -0.02);
        box(g, 0.13, 0.05, 0.13, '#6fae8f', 0, 0.22, 0.1);
        box(g, 0.12, 0.12, 0.12, '#7d8794', 0, 0.28, 0.13);
        box(g, 0.04, 0.03, 0.06, '#e0a040', 0, 0.27, 0.21);
        box(g, 0.1, 0.04, 0.12, '#6c7480', 0, 0.16, -0.18);
        for (const s of [-0.04, 0.04]) box(g, 0.025, 0.08, 0.025, '#e57373', s, 0.04, 0);
        break;
      case 'squirrel':
        box(g, 0.14, 0.15, 0.24, '#b5651d', 0, 0.12, 0);
        box(g, 0.1, 0.1, 0.14, '#f3d2a2', 0, 0.1, 0.03);
        box(g, 0.12, 0.12, 0.12, '#b5651d', 0, 0.21, 0.14);
        for (const s of [-0.035, 0.035]) box(g, 0.03, 0.06, 0.03, '#b5651d', s, 0.3, 0.13);
        box(g, 0.02, 0.02, 0.01, '#111111', 0.035, 0.23, 0.205);
        box(g, 0.02, 0.02, 0.01, '#111111', -0.035, 0.23, 0.205);
        box(g, 0.13, 0.3, 0.1, '#c97a35', 0, 0.26, -0.17);
        box(g, 0.13, 0.1, 0.14, '#d58a45', 0, 0.42, -0.12);
        break;
      case 'crab':
        box(g, 0.32, 0.1, 0.22, '#e53935', 0, 0.08, 0);
        for (const s of [-1, 1]) {
          box(g, 0.03, 0.08, 0.03, '#e53935', s * 0.06, 0.16, 0.08);
          box(g, 0.05, 0.05, 0.05, '#ffffff', s * 0.06, 0.21, 0.08);
          box(g, 0.025, 0.025, 0.01, '#111111', s * 0.06, 0.21, 0.106);
          box(g, 0.1, 0.07, 0.08, '#d32f2f', s * 0.2, 0.08, 0.13);
          for (const z of [-0.07, 0, 0.07]) box(g, 0.1, 0.03, 0.03, '#c62828', s * 0.2, 0.03, z);
        }
        break;
      case 'cow': {
        const w = '#f5f5f5', k = '#262626';
        box(g, 0.8, 0.6, 1.4, w, 0, 0.85, 0);
        box(g, 0.82, 0.3, 0.4, k, 0, 0.95, -0.25);
        box(g, 0.4, 0.35, 0.3, k, 0.21, 0.8, 0.35);
        box(g, 0.5, 0.45, 0.5, w, 0, 1.05, 0.88);
        box(g, 0.52, 0.2, 0.22, '#f4b4b4', 0, 0.92, 1.1);
        box(g, 0.52, 0.12, 0.2, k, 0, 1.2, 0.86);
        for (const s of [-1, 1]) {
          box(g, 0.08, 0.14, 0.08, '#f0e6c8', s * 0.22, 1.33, 0.82);
          box(g, 0.14, 0.08, 0.06, w, s * 0.3, 1.18, 0.78);
          box(g, 0.05, 0.05, 0.02, '#111111', s * 0.14, 1.1, 1.13);
        }
        for (const [x, z] of [[-0.27, 0.5], [0.27, 0.5], [-0.27, -0.5], [0.27, -0.5]]) box(g, 0.18, 0.56, 0.18, w, x, 0.28, z);
        box(g, 0.18, 0.08, 0.18, '#f4b4b4', 0, 0.52, -0.3);
        box(g, 0.06, 0.5, 0.06, w, 0, 0.75, -0.72);
        box(g, 0.1, 0.12, 0.1, k, 0, 0.48, -0.72);
        box(g, 0.32, 0.06, 0.1, '#795548', 0, 0.84, 1.02);
        box(g, 0.14, 0.16, 0.12, M.gold, 0, 0.72, 1.05);
        break;
      }
      case 'car': {
        const c = color || '#e53935';
        box(g, 1.6, 0.4, 0.8, c, 0, 0.35, 0);
        box(g, 0.9, 0.34, 0.74, c, -0.1, 0.72, 0);
        box(g, 0.92, 0.24, 0.76, M.window, -0.1, 0.74, 0);
        box(g, 0.06, 0.12, 0.2, M.lamp, 0.8, 0.4, 0.24);
        box(g, 0.06, 0.12, 0.2, M.lamp, 0.8, 0.4, -0.24);
        box(g, 0.05, 0.1, 0.18, '#ff5252', -0.8, 0.4, 0.26);
        box(g, 0.05, 0.1, 0.18, '#ff5252', -0.8, 0.4, -0.26);
        for (const [x, z] of [[-0.5, 0.4], [0.5, 0.4], [-0.5, -0.4], [0.5, -0.4]]) box(g, 0.32, 0.32, 0.12, '#212121', x, 0.16, z);
        break;
      }
      case 'bat':
        box(g, 0.12, 0.1, 0.16, '#2b2233', 0, 0, 0);
        box(g, 0.08, 0.08, 0.08, '#2b2233', 0, 0.03, 0.1);
        for (const s of [-1, 1]) {
          const w = pivot(g, s * 0.06, 0.02, 0);
          box(w, 0.26, 0.02, 0.14, '#3d3047', s * 0.13, 0, 0);
          box(w, 0.1, 0.02, 0.08, '#3d3047', s * 0.28, -0.02, -0.03);
          g.userData[s < 0 ? 'wl' : 'wr'] = w;
          box(g, 0.02, 0.02, 0.01, '#ff5252', s * 0.025, 0.05, 0.145);
        }
        break;
      case 'bunny':
        box(g, 0.2, 0.18, 0.28, '#f5f5f5', 0, 0.12, 0);
        box(g, 0.16, 0.15, 0.15, '#f5f5f5', 0, 0.26, 0.13);
        for (const s of [-1, 1]) box(g, 0.05, 0.2, 0.04, '#f5f5f5', s * 0.04, 0.42, 0.11), box(g, 0.025, 0.14, 0.01, '#f8bbd0', s * 0.04, 0.42, 0.135), box(g, 0.025, 0.025, 0.01, '#111111', s * 0.045, 0.28, 0.21);
        box(g, 0.08, 0.08, 0.06, '#ffffff', 0, 0.16, -0.16);
        break;
      case 'fox':
        box(g, 0.22, 0.2, 0.42, '#ef6c00', 0, 0.22, 0);
        box(g, 0.2, 0.18, 0.18, '#ef6c00', 0, 0.36, 0.24);
        box(g, 0.1, 0.08, 0.12, '#fafafa', 0, 0.31, 0.36);
        for (const s of [-1, 1]) { box(g, 0.06, 0.1, 0.04, '#ef6c00', s * 0.06, 0.49, 0.22); box(g, 0.03, 0.03, 0.01, '#111111', s * 0.05, 0.39, 0.335); }
        for (const [x, z] of [[-0.07, 0.15], [0.07, 0.15], [-0.07, -0.15], [0.07, -0.15]]) box(g, 0.06, 0.14, 0.06, '#3e2723', x, 0.07, z);
        box(g, 0.12, 0.12, 0.3, '#ef6c00', 0, 0.25, -0.3);
        box(g, 0.1, 0.1, 0.08, '#fafafa', 0, 0.25, -0.46);
        break;
      case 'deer':
        box(g, 0.3, 0.3, 0.6, '#a1887f', 0, 0.55, 0);
        box(g, 0.2, 0.22, 0.2, '#a1887f', 0, 0.82, 0.32);
        box(g, 0.12, 0.1, 0.12, '#d7ccc8', 0, 0.76, 0.44);
        for (const s of [-1, 1]) { box(g, 0.03, 0.2, 0.03, '#6d4c41', s * 0.07, 1.02, 0.3); box(g, 0.08, 0.03, 0.03, '#6d4c41', s * 0.11, 1.08, 0.3); box(g, 0.03, 0.03, 0.01, '#111111', s * 0.06, 0.86, 0.425); }
        for (const [x, z] of [[-0.1, 0.2], [0.1, 0.2], [-0.1, -0.2], [0.1, -0.2]]) box(g, 0.07, 0.42, 0.07, '#8d6e63', x, 0.21, z);
        for (const [x, z] of [[0.06, 0.05], [-0.07, -0.1], [0.05, -0.2]]) box(g, 0.05, 0.02, 0.05, '#fafafa', x, 0.71, z);
        break;
      case 'hedgehog':
        box(g, 0.26, 0.16, 0.3, '#5d4037', 0, 0.1, -0.02);
        for (let k = 0; k < 5; k++) box(g, 0.06, 0.06, 0.06, '#3e2723', -0.1 + k * 0.05, 0.2, -0.1 + (k % 2) * 0.08);
        box(g, 0.12, 0.1, 0.12, '#d7b98c', 0, 0.08, 0.15);
        box(g, 0.04, 0.04, 0.04, '#111111', 0, 0.08, 0.22);
        break;
      case 'rover':
        box(g, 1.0, 0.25, 0.7, '#eceff1', 0, 0.45, 0);
        box(g, 0.4, 0.3, 0.5, '#cfd8dc', -0.15, 0.72, 0);
        box(g, 0.05, 0.4, 0.05, '#90a4ae', 0.3, 0.8, 0.2);
        box(g, 0.3, 0.04, 0.3, '#b0bec5', 0.3, 1.02, 0.2);
        for (const x of [-0.38, 0, 0.38]) for (const z of [-0.4, 0.4]) box(g, 0.22, 0.22, 0.1, '#424242', x, 0.12, z);
        box(g, 0.08, 0.08, 0.3, M.lamp, 0.52, 0.48, 0);
        break;
      case 'cat':
        box(g, 0.18, 0.2, 0.32, color || '#2b2b2b', 0, 0.16, 0);
        box(g, 0.18, 0.18, 0.16, color || '#2b2b2b', 0, 0.32, 0.12);
        for (const s of [-1, 1]) {
          box(g, 0.05, 0.07, 0.04, color || '#2b2b2b', s * 0.06, 0.44, 0.12);
          box(g, 0.035, 0.035, 0.01, '#c6ff00', s * 0.045, 0.34, 0.205);
        }
        box(g, 0.04, 0.3, 0.04, color || '#2b2b2b', 0.06, 0.2, -0.18);
        break;
      default: break;
    }
    return g;
  }

  // ===================================================================
  // Old Town: a little walled town on a river.
  // In through the gate tower onto the Gate Square (the maypole, the bakery), across the tram street,
  // up onto the Market Square: the town hall with its clock tower, the fountain, Café Pfote's terrace,
  // the boutique and the weekend market. Grand stairs climb to the upper town (the church, the museum,
  // a lookout over the roofs); a cobbled lane winds up behind the houses. In the east a promenade
  // runs along the river, with steps down to the quay and the old stone bridge.
  // Through an archway in the north row lies a hidden courtyard.
  // ===================================================================
  const OT = {
    GATE: { x0: -2, x1: 2, z0: 16, z1: 21.7 },
    LOWER: { x0: -20, x1: 18, z0: 7, z1: 17 },
    STREET: { x0: -33, x1: 18, z0: 2, z1: 8 },
    ROAD: { z0: 3.5, z1: 7 },
    SQUARE: { x0: -13, x1: 13, z0: -15, z1: 2 },
    PROM: { x0: 13, x1: 18, z0: -27, z1: 2 },
    QUAY: { x0: 18, x1: 21.5, z0: -29, z1: 7.5 },
    LANE: { x0: -27, x1: -22, z0: -16, z1: 2 },
    RAMP: { x0: -27, x1: -23, z0: -22, z1: -16 },
    TERRACE: { x0: -33, x1: -8, z0: -27, z1: -17 },
    STAIRS: { x0: -13, x1: -9, z0: -17, z1: -13 },
    PASSAGE: { x0: 9, x1: 11, z0: -23.5, z1: -15 },
    COURT: { x0: 5, x1: 11, z0: -33, z1: -23 },
    UNDER: { x0: 18, x1: 21.5, z0: 3, z1: 7.5 },
    RIVER_X: 21.5,
    FOUNTAIN: { x: 0, z: -5.5 },
    CROSS: [-6, 8],
    UP: 1.5, QH: -1.8, WATER: -2.3, CH: -0.5,
  };
  // the buildings: footprints (cells nobody walks on), which way they face, and what they are
  const OT_HOUSES = [
    // the far west row along the lane, facing east
    { x0: -33, x1: -27, z0: -16, z1: -10, face: 'e', floors: 3, k: 0 },
    { x0: -33, x1: -27, z0: -10, z1: -4, face: 'e', floors: 2, k: 1, shop: { sign: '📚', awn: '#2e7d5b' } },
    { x0: -33, x1: -27, z0: -4, z1: 2, face: 'e', floors: 3, k: 2 },
    // the square's west row: the café in the middle, facing east onto the square
    { x0: -22, x1: -13, z0: -17, z1: -10, face: 'e', floors: 3, k: 3 },
    { x0: -22, x1: -13, z0: -10, z1: -3, face: 'e', floors: 2, k: 4, cafe: true },
    { x0: -22, x1: -13, z0: -3, z1: 2, face: 'e', floors: 3, k: 5, shop: { sign: '💐', awn: '#c2185b' } },
    // the north row of the square
    { x0: -8, x1: -3, z0: -23, z1: -15, face: 's', floors: 3, k: 6, shop: { sign: '⚕️', awn: '#2e7d32' } },
    { x0: -3, x1: 5, z0: -23, z1: -15, face: 's', townhall: true },
    { x0: 5, x1: 8, z0: -23, z1: -15, face: 's', floors: 3, k: 7, boutique: true },
    { x0: 8, x1: 12, z0: -23, z1: -15, face: 's', floors: 3, k: 8, arch: true },
    // round the hidden courtyard: houses that face into it
    { x0: 1, x1: 5, z0: -33, z1: -23, face: 'e', floors: 3, k: 11, timber: true },
    { x0: 5, x1: 11, z0: -38, z1: -33, face: 's', floors: 3, k: 12, timber: true },
    // behind the town hall
    { x0: -8, x1: 1, z0: -31, z1: -23, face: 's', floors: 2, k: 13, back: true },
    // the gate square: the bakery to the west, a tall house to the east
    { x0: -20, x1: -12, z0: 10, z1: 17, face: 'e', floors: 2, k: 9, shop: { sign: '🥨', awn: '#b8860b' } },
    { x0: 11, x1: 16, z0: 11, z1: 17, face: 'w', floors: 3, k: 10 },
    { x0: -20, x1: -14, z0: 8, z1: 10, low: true },
  ];
  const OT_BIG = {
    church: { x0: -31, x1: -19, z0: -40, z1: -27 },
    museum: { x0: -17, x1: -9, z0: -36, z1: -27 },
    tower: [{ x0: -4, x1: -2, z0: 16, z1: 22 }, { x0: 2, x1: 4, z0: 16, z1: 22 }],
  };
  const inR = (r, x, z) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1;
  const otBlocked = (x, z) => OT_HOUSES.some((h) => inR(h, x, z) && !(h.arch && inR(OT.PASSAGE, x, z))) || inR(OT_BIG.church, x, z) || inR(OT_BIG.museum, x, z) || OT_BIG.tower.some((t) => inR(t, x, z));
  const otWalk = (x, z) => {
    if (otBlocked(x, z)) return false;
    // the wall between the courtyard and the promenade
    if (x > 11 && x < 13 && z < -15) return false;
    return [OT.GATE, OT.LOWER, OT.STREET, OT.SQUARE, OT.PROM, OT.QUAY, OT.LANE, OT.RAMP, OT.TERRACE, OT.STAIRS, OT.PASSAGE, OT.COURT].some((r) => inR(r, x, z));
  };
  const otWater = (x, z) => (x > OT.RIVER_X && x < 33) || (x > 18 && x < 33 && z > 7.5);

  // instanced copies of the window and lamp materials: one material must never be shared by instanced and plain meshes
  // (three.js r128 can draw the plain ones with the instanced shader). They follow the originals every frame.
  const IMAT = { win: M.window.clone(), lamp: M.lamp.clone(), bulbs: M.lamp.clone() };
  IMAT.win.emissive = new THREE.Color('#ffb24d');
  const syncIMats = () => { IMAT.win.color.copy(M.window.color); IMAT.win.emissiveIntensity = clamp((M.lamp.emissiveIntensity - 0.7) / 0.85, 0, 1) * (NEWLOOK ? 1.2 : 0.75); IMAT.lamp.emissiveIntensity = M.lamp.emissiveIntensity; IMAT.bulbs.emissiveIntensity = M.lamp.emissiveIntensity; };
  // ----- bake a group's plain boxes into one mesh with its own material (so it can fade on its own) -----
  function bakeGroup(group) {
    if (!THREE.Matrix4.prototype.invert || !THREE.InstancedMesh) { group.userData.noBake = true; return { mats: fadeable(group), hide: [] }; }
    group.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
    const lists = { body: [], win: [], lamp: [] };
    const all = [];
    const walk = (o) => { if (o !== group && o.userData && o.userData.noBake) return; all.push(o); o.children.forEach(walk); };
    walk(group);
    all.forEach((o) => {
      if (!o.isMesh || o.isInstancedMesh || !o.geometry || o.geometry.type !== 'BoxGeometry') return;
      if (plainMats.has(o.material)) lists.body.push(o);
      else if (o.material === M.window) lists.win.push(o);
      else if (o.material === M.lamp) lists.lamp.push(o);
    });
    const out = { mats: [], hide: [] };
    const M4 = new THREE.Matrix4(), S4 = new THREE.Matrix4();
    for (const [k, list] of Object.entries(lists)) {
      if (!list.length) continue;
      const mtl = k === 'body' ? vlam() : k === 'win' ? IMAT.win : IMAT.lamp;
      const m = new THREE.InstancedMesh(geo(1, 1, 1), mtl, list.length);
      list.forEach((o, n) => {
        const p = o.geometry.parameters;
        S4.makeScale(p.width, p.height, p.depth);
        M4.multiplyMatrices(inv, o.matrixWorld).multiply(S4);
        m.setMatrixAt(n, M4);
        if (k === 'body') m.setColorAt(n, isVox(o.material) ? o.material.color : jitColor(o.material.color, M4));
        o.parent.remove(o);
      });
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      group.add(noCull(m));
      if (k === 'body') out.mats.push(mtl); else out.hide.push(m);
    }
    group.traverse((o) => { if (o.isMesh && !o.isInstancedMesh && o.material && !o.material.isSpriteMaterial && o.material.transparent) out.mats.push(o.material); });
    group.userData.noBake = true;
    return out;
  }

  // ----- the town's buildings -----
  const OT_WALLS = ['#f3dcb6', '#eab38c', '#f0c4bd', '#cfe0c3', '#bcd2e4', '#f4e3a1', '#e3d4ee', '#f4efe4', '#d8a58e', '#c7dcd2', '#f2d0a4', '#dfe7b8'];
  const OT_ROOFS = ['#a24b35', '#b65b3f', '#8a3f2e', '#6f4a3c', '#5b6770', '#9a5a3a'];
  const TIMBER = '#5a3a28';
  // a townhouse; built facing +z (south) with its front width along x, then turned to face its street
  function townHouse(root, h) {
    const W0 = h.x1 - h.x0, D0 = h.z1 - h.z0;
    const side = h.face === 'e' || h.face === 'w';
    const W = (side ? D0 : W0) - 0.1, D = (side ? W0 : D0) - 0.1;
    const g = pivot(root, (h.x0 + h.x1) / 2, h.y || 0, (h.z0 + h.z1) / 2);
    g.rotation.y = { s: 0, e: Math.PI / 2, w: -Math.PI / 2, n: Math.PI }[h.face];
    const r = mulberry32(31 + h.k * 17);
    const wall = h.wall || OT_WALLS[h.k % OT_WALLS.length], roof = OT_ROOFS[(h.k * 5 + 1) % OT_ROOFS.length];
    const F = h.floors || 2, GF = 1.5, FH = 1.25, H = GF + (F - 1) * FH;
    const timber = h.timber !== undefined ? h.timber : (h.k % 3 === 1);
    const fz = D / 2;
    box(g, W + 0.1, 0.32, D + 0.1, '#a99f8f', 0, 0.16, 0);
    box(g, W, H, D, wall, 0, H / 2, 0);
    // cornices between the floors
    for (let f = 1; f < F; f++) { box(g, W + 0.12, 0.1, 0.12, shade(wall, 0.82), 0, GF + (f - 1) * FH, fz + 0.04); }
    box(g, W + 0.2, 0.16, D + 0.2, shade(wall, 0.78), 0, H, 0);
    // windows on every floor, front and sides
    const cols = Math.max(2, Math.round(W / 1.25)), step = W / cols;
    const winAt = (x, y, z, rot, big) => {
      const w = pivot(g, x, y, z); w.rotation.y = rot;
      box(w, big ? 0.9 : 0.64, big ? 1.0 : 0.82, 0.06, '#f8f4ec', 0, 0, 0);
      box(w, big ? 0.74 : 0.5, big ? 0.84 : 0.66, 0.07, M.window, 0, 0, 0.005);
      box(w, 0.04, big ? 0.84 : 0.66, 0.08, '#f8f4ec', 0, 0, 0.01);
      return w;
    };
    const shutter = OT_ROOFS[h.k % 3 === 0 ? 4 : 0] === '#5b6770' ? '#3f6f8f' : ['#3f6f5a', '#7a4b3a', '#3f6f8f', '#8a6d2f'][h.k % 4];
    for (let f = 1; f < F; f++) {
      const y = GF + (f - 1) * FH + FH * 0.55;
      for (let c = 0; c < cols; c++) {
        const x = -W / 2 + step * (c + 0.5);
        winAt(x, y, fz + 0.03, 0);
        if ((h.k + c) % 2 === 0) for (const s of [-1, 1]) box(g, 0.18, 0.78, 0.05, shutter, x + s * 0.43, y, fz + 0.05);
        if ((f + c + h.k) % 3 === 0) { box(g, 0.66, 0.14, 0.2, '#7a5236', x, y - 0.48, fz + 0.12); for (let k = 0; k < 4; k++) box(g, 0.13, 0.13, 0.13, ['#e53950', '#f48fb1', '#ffffff', '#ffb74d', '#ba68c8'][(k + c + f) % 5], x - 0.22 + k * 0.15, y - 0.36, fz + 0.14); }
      }
      // sides
      const sc = Math.max(1, Math.round(D / 1.8));
      for (let c = 0; c < sc; c++) { const z = -D / 2 + (D / sc) * (c + 0.5); winAt(W / 2 + 0.03, y, z, Math.PI / 2); winAt(-W / 2 - 0.03, y, z, -Math.PI / 2); }
      winAt(0, y, -fz - 0.03, Math.PI);
    }
    // half-timbering on the upper floors
    if (timber && F > 1) {
      const y0 = GF, y1 = H;
      box(g, W + 0.04, 0.1, 0.06, TIMBER, 0, y0 + 0.05, fz + 0.06); box(g, W + 0.04, 0.1, 0.06, TIMBER, 0, y1 - 0.06, fz + 0.06);
      for (let f = 1; f < F - 1; f++) box(g, W + 0.04, 0.08, 0.06, TIMBER, 0, GF + f * FH, fz + 0.06);
      for (let c = 0; c <= cols; c++) { const x = -W / 2 + step * c; box(g, 0.1, y1 - y0, 0.06, TIMBER, clamp(x, -W / 2 + 0.05, W / 2 - 0.05), (y0 + y1) / 2, fz + 0.06); }
      for (let f = 1; f < F; f++) for (let c = 0; c < cols; c++) if ((c + f) % 2 === 0) {
        const x = -W / 2 + step * (c + 0.5), yb = GF + (f - 1) * FH;
        for (const s of [-1, 1]) { const b = box(g, 0.07, 0.62, 0.05, TIMBER, x + s * 0.47 * step, yb + 0.32, fz + 0.065); b.rotation.z = s * 0.55; }
      }
      for (const sx of [-1, 1]) { box(g, 0.06, y1 - y0, 0.1, TIMBER, sx * (W / 2 + 0.03), (y0 + y1) / 2, 0); }
    }
    // the ground floor: a door, or a shop with a window and an awning
    const doorX = h.shop || h.cafe || h.boutique ? W / 2 - 0.8 : (h.k % 2 ? -1 : 1) * (W / 2 - 0.9);
    if (!h.arch) box(g, 0.9, 1.35, 0.08, ['#6d4c3a', '#3f5f4a', '#7a3b2e', '#40516b'][h.k % 4], doorX, 0.68 + 0.3, fz + 0.04);
    if (!h.arch) {
      box(g, 1.1, 0.12, 0.1, shade(wall, 0.8), doorX, 1.72, fz + 0.06);
      box(g, 1.1, 0.12, 0.35, '#a99f8f', doorX, 0.36, fz + 0.18);
      box(g, 0.08, 0.08, 0.06, '#d4af37', doorX + 0.28, 1.0, fz + 0.09);
      box(g, 0.16, 0.22, 0.16, M.lamp, doorX + (doorX > 0 ? -0.62 : 0.62), 1.7, fz + 0.16);
    }
    if (h.shop || h.cafe || h.boutique) {
      const sw = W - 2.0, sx = -0.7;
      box(g, sw, 1.0, 0.08, '#4a3a2e', sx, 0.95, fz + 0.04);
      box(g, sw - 0.2, 0.84, 0.09, M.window, sx, 0.95, fz + 0.05);
      const awn = (h.shop && h.shop.awn) || (h.cafe ? '#2e7d32' : '#8e24aa');
      const n = Math.max(3, Math.round(sw / 0.4));
      for (let k = 0; k < n; k++) { const a = box(g, sw / n, 0.08, 0.9, k % 2 ? awn : '#fbf6ec', sx - sw / 2 + (k + 0.5) * (sw / n), 1.72, fz + 0.45); a.rotation.x = 0.28; }
      box(g, sw + 0.1, 0.16, 0.06, awn, sx, 1.6, fz + 0.88);
      if (h.shop && h.shop.sign) {
        // a wrought-iron bracket with a hanging sign
        box(g, 0.05, 0.05, 0.7, '#2f2f2f', W / 2 - 0.25, 2.5, fz + 0.35);
        box(g, 0.5, 0.5, 0.05, '#e8d9b5', W / 2 - 0.25, 2.18, fz + 0.62);
        const e = emojiSprite(h.shop.sign, 0.38); e.position.set(W / 2 - 0.25, 2.18, fz + 0.66); g.add(e);
      }
    } else if (!h.arch) {
      for (const x of [-W / 2 + 0.8, W / 2 - 0.8]) if (Math.abs(x - doorX) > 0.9) winAt(x, 0.95, fz + 0.03, 0);
    }
    // the roof: a stepped gable towards the street (most houses), or eaves for the wide ones
    const gable = W <= 5.6;
    const lay = 0.3;
    if (gable) {
      const rise = Math.min(W * 0.6, 3.0), n = Math.max(3, Math.round(rise / lay));
      for (let k = 0; k < n; k++) {
        const t = k / n, w = (W + 0.5) * (1 - t);
        box(g, w, lay, D + 0.5, k % 2 ? roof : shade(roof, 0.92), 0, H + 0.08 + k * lay + lay / 2, 0);
        if (w - 0.6 > 0.2) for (const s of [-1, 1]) box(g, w - 0.6, lay, 0.06, wall, 0, H + 0.08 + k * lay + lay / 2, s * (D / 2 + 0.24));
      }
      winAt(0, H + rise * 0.3, D / 2 + 0.28, 0);
      g.userData.rise = rise;
      box(g, 0.4, 0.9, 0.4, '#8d6e63', W * 0.22, H + rise * 0.7, -D * 0.2);
      box(g, 0.5, 0.12, 0.5, '#5d4037', W * 0.22, H + rise * 0.7 + 0.48, -D * 0.2);
    } else {
      const rise = Math.min(D * 0.5, 2.6), n = Math.max(3, Math.round(rise / lay));
      g.userData.rise = rise;
      for (let k = 0; k < n; k++) { const t = k / n, d = (D + 0.5) * (1 - t); box(g, W + 0.5, lay, d, k % 2 ? roof : shade(roof, 0.92), 0, H + 0.08 + k * lay + lay / 2, 0); }
      for (let c = 0; c < Math.floor(W / 2.2); c++) { const x = -W / 2 + 1.1 + c * 2.2 + (W % 2.2) / 2; box(g, 0.9, 0.9, 0.9, wall, x, H + 0.6, D / 4); box(g, 1.1, 0.25, 1.1, roof, x, H + 1.12, D / 4); winAt(x, H + 0.55, D / 4 + 0.46, 0); }
    }
    // a lantern on a bracket by the corner
    box(g, 0.05, 0.05, 0.45, '#2f2f2f', -W / 2 + 0.3, 2.6, fz + 0.22); box(g, 0.2, 0.26, 0.2, M.lamp, -W / 2 + 0.3, 2.45, fz + 0.45);
    // ivy on some
    if (h.k % 4 === 2) for (let k = 0; k < 18; k++) box(g, 0.3, 0.3, 0.06, r() < 0.5 ? '#4f8f3c' : '#5fa04a', W / 2 - 0.3 - r() * 1.2, 0.3 + r() * (H - 0.4), fz + 0.06);
    return { g, H: H + g.userData.rise + 0.25, W, D };
  }

  // a shop counter under an awning, set into a building's ground floor (tap it to shop)
  function shopCounter(root, colliders, id, x, z, rot, o) {
    const V = D.VENDORS[id];
    const g = pivot(root, x, 0, z);
    g.rotation.y = rot;
    box(g, 1.8, 0.95, 0.6, o.counter, 0, 0.47, 0.1); box(g, 1.95, 0.08, 0.72, o.top || '#efe6d8', 0, 0.98, 0.12);
    for (let k = 0; k < 6; k++) { const a = box(g, 0.34, 0.07, 1.0, k % 2 ? o.awning : '#fbf6ec', -0.85 + k * 0.34, 2.15, -0.05); a.rotation.x = 0.25; }
    const keeper = buildPlayer({ shirt: o.shirt || '#ef5350', hair: o.hair || '#4e342e' });
    keeper.root.position.set(0, 0, -0.45);
    g.add(keeper.root);
    (o.goods || []).forEach((e, k) => { const sp = emojiSprite(e, 0.34); sp.position.set(-0.55 + k * 0.55, 1.2, 0.2); g.add(sp); });
    const sign = textSprite(`${V.icon} ${V.name}`, 0.46);
    sign.position.set(0, 2.75, 0.2);
    g.add(sign);
    g.userData.vendor = id;
    const side = Math.abs(Math.sin(rot)) > 0.5;
    const cx = x - Math.sin(rot) * 0.2, cz = z - Math.cos(rot) * 0.2;
    const hw = side ? 0.65 : 1.0, hd = side ? 1.0 : 0.65;
    colliders.push({ x0: cx - hw, x1: cx + hw, z0: cz - hd, z1: cz + hd });
    return { id, group: g, front: new V3(x + Math.sin(rot) * 1.35, 0, z + Math.cos(rot) * 1.35) };
  }
  const curvePts = (pts, closed, step = 0.5) => {
    const out = [], n = pts.length, P = (k) => pts[closed ? (k + n) % n : clamp(k, 0, n - 1)];
    for (let k = 0; k < (closed ? n : n - 1); k++) {
      const p0 = P(k - 1), p1 = P(k), p2 = P(k + 1), p3 = P(k + 2);
      const m = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
      for (let s = 0; s < m; s++) {
        const t = s / m, t2 = t * t, t3 = t2 * t;
        const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
        out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
      }
    }
    return out;
  };
  function buildOldTown(root) {
    const colliders = [], spots = [], ponds = [];
    const r = mulberry32(11);
    const SB = [];
    const sb = (x, y, z, w, hh, d, col) => SB.push([x, y, z, w, hh, d, col]);
    const solid = (x0, z0, x1, z1, extra) => colliders.push(Object.assign({ x0: Math.min(x0, x1), x1: Math.max(x0, x1), z0: Math.min(z0, z1), z1: Math.max(z0, z1) }, extra || {}));
    const round = (x, z, rr) => colliders.push({ x, z, r: rr });
    const q = { crosswalks: [], cars: [], pigeons: [], puddles: null, cat: null, plaza: { x: OT.FOUNTAIN.x, z: OT.FOUNTAIN.z, r: 6.5 }, red: [], green: [] };
    const roofs = [];
    // ---------- the ground ----------
    const T = terrain({
      walk: [[[-34, -40], [36, -40], [36, 22], [-34, 22]]],
      cellFn: (i, j) => otWalk(i + 0.5, j + 0.5),
      areas: [
        { kind: 'flat', rect: OT.QUAY, h: OT.QH },
        { kind: 'flat', rect: OT.TERRACE, h: OT.UP },
        { kind: 'flat', rect: OT.COURT, h: OT.CH },
        { kind: 'ramp', rect: OT.RAMP, axis: 'z', h0: OT.UP, h1: 0 },
        { kind: 'stairs', rect: OT.STAIRS, axis: 'z', h0: OT.UP, h1: 0, n: 8 },
        { kind: 'stairs', rect: { x0: 14, x1: 19, z0: -13, z1: -10 }, axis: 'x', h0: 0, h1: OT.QH, n: 10 },
        { kind: 'stairs', rect: { x0: 9, x1: 11, z0: -24.5, z1: -22.5 }, axis: 'z', h0: OT.CH, h1: 0, n: 2 },
      ],
      roofs: [],
    });
    curT = T;
    const gy = (x, z) => T.height(x, z);
    const roadAt = (x, z) => z > OT.ROAD.z0 && z < OT.ROAD.z1 && x < 18;
    const kindAt = (x, z) => {
      if (inR(OT.STREET, x, z)) return roadAt(x, z) ? 'road' : 'walk';
      if (inR(OT.QUAY, x, z)) return 'quay';
      if (inR(OT.PROM, x, z) && !inR(OT.SQUARE, x, z)) return 'slab';
      if (inR(OT.COURT, x, z) || (inR(OT.PASSAGE, x, z) && z < -22.5)) return 'brick';
      if (inR(OT.TERRACE, x, z) || inR(OT.RAMP, x, z)) return Math.abs(x + 25) < 1.6 || Math.abs(z + 21.5) < 1.2 || inR(OT.RAMP, x, z) || Math.hypot(x + 13, z + 24) < 2.2 ? 'cobbleDark' : 'gravel';
      if (inR(OT.LANE, x, z) || inR(OT.PASSAGE, x, z)) return 'cobbleDark';
      return 'cobble';
    };
    const PAL = {
      cobble: ['#c9bba2', '#bfb197', '#d2c5ad'], cobbleDark: ['#a99c88', '#9f927e', '#b2a691'], walk: ['#cfcac0', '#c7c2b7', '#d6d1c7'],
      road: ['#5d6066', '#585b61', '#62656b'], quay: ['#b3aa9b', '#aaa192', '#bab2a4'], slab: ['#d4ccbd', '#cbc3b3', '#dbd4c6'],
      brick: ['#b9775a', '#b06f53', '#c07f62'], gravel: ['#d9cdb0', '#d2c6a8', '#e0d5ba'],
    };
    const tone = (x, z, hh) => {
      const k = kindAt(x, z), A = PAL[k], j = hash2(x, z);
      if (k === 'cobble' && inR(OT.SQUARE, x, z)) {
        // rings of darker stone round the fountain, and a border round the square
        const rr = Math.hypot(x - OT.FOUNTAIN.x, z - OT.FOUNTAIN.z);
        if (Math.abs(rr - 4.6) < 0.5 || Math.abs(rr - 7.6) < 0.5) return '#a8987c';
        if (x < OT.SQUARE.x0 + 1 || x > OT.SQUARE.x1 - 1 || z < OT.SQUARE.z0 + 1) return '#b0a48c';
      }
      if (k === 'brick') return ((Math.floor(x) + Math.floor(z)) & 1) ? A[0] : A[2];
      return A[j < 0.34 ? 0 : j < 0.67 ? 1 : 2];
    };
    drawTerrain(root, T, {
      topA: '#c9bba2', topB: '#bfb197', topC: '#d2c5ad', side: '#a89c86', rock: '#9c9080', stair: '#c4b9a6', stairSide: '#a99e8b',
      outside: '#9fbf86', outer: { h: 0, b: '#97b97e', rock: '#9c9080', margin: 14 }, tone,
      hole: (x, z) => (otWater(x, z) ? -3.0 : null),
      sideFor: (hh, low, x, z) => (low < -2.5 ? (hash2(x, z) < 0.5 ? '#9a8f80' : '#91877a') : hash2(x, z * 1.3) < 0.5 ? '#b3a690' : '#a99c86'),
    });
    // cobblestones: little stones on every cobbled cell
    const COB = [];
    const pr = mulberry32(5);
    for (let i = -34; i < 36; i++) for (let j = -40; j < 22; j++) {
      const x = i + 0.5, z = j + 0.5;
      if (!T.inside(x, z) || T.sloped(x, z)) continue;
      const k = kindAt(x, z);
      if (k !== 'cobble' && k !== 'cobbleDark' && k !== 'brick') continue;
      const hh = gy(x, z), base = tone(x, z, hh);
      for (const [dx, dz] of [[-0.25, -0.25], [0.25, -0.25], [-0.25, 0.25], [0.25, 0.25]]) {
        const s = k === 'brick' ? [0.46, 0.2] : [0.42 + pr() * 0.04, 0.42 + pr() * 0.04];
        COB.push([x + dx + (pr() - 0.5) * 0.04, hh + 0.012, z + dz + (pr() - 0.5) * 0.04, k === 'brick' ? ((Math.floor(z * 2) & 1) ? s[0] : s[1]) : s[0], 0.03, k === 'brick' ? ((Math.floor(z * 2) & 1) ? s[1] : s[0]) : s[1], shade(base, 0.94 + pr() * 0.14)]);
      }
    }
    // ---------- the river ----------
    const WMAT = waterize(new THREE.MeshLambertMaterial({ color: '#8fc4e6', emissive: '#0b2a44', emissiveIntensity: 0.3 }), 'flow', [0, 0.45]);
    const WL = [];
    for (let i = 18; i < 34; i++) for (let j = -54; j < 36; j++) {
      const x = i + 0.5, z = j + 0.5;
      if (!otWater(x, z)) continue;
      const edge = x < OT.RIVER_X + 1.2 || x > 31.8 || (z > 7.5 && x < 19.4);
      WL.push([x, OT.WATER - 0.05, z, 1, 0.1, 1, edge ? '#b9dcf2' : hash2(x, z) < 0.5 ? '#ffffff' : '#eef6fb']);
      sb(x, -3.0, z, 1, 0.1, 1, '#5f6a5c');
    }
    boxBatch(root, WL, WMAT);
    // the far bank: a stone wall and a row of tall houses across the water
    for (let j = -54; j < 36; j++) sb(33.5, -1.1, j + 0.5, 1, 2.4, 1, hash2(j, 3) < 0.5 ? '#a99e8b' : '#9f947f');
    const farHouse = (z0, z1, k) => {
      const h = { x0: 34, x1: 40, z0, z1, face: 'w', floors: 3 + (k % 2), k: k + 20 };
      const B = townHouse(root, h);
      bakeGroup(B.g);
      return B;
    };
    for (let z = -46, k = 0; z < 30; z += 5 + (k % 2), k++) if (z > 9 || z < 1) farHouse(z, z + 4.6 + (k % 2), k);
    // ---------- the street, the tram line, the crosswalks ----------
    const RZ0 = OT.ROAD.z0, RZ1 = OT.ROAD.z1, RZ = (RZ0 + RZ1) / 2;
    for (const z of [RZ0, RZ1]) sb(-7.5, 0.06, z, 51, 0.12, 0.14, '#9e9a92');
    for (let x = -32.5; x < 18; x += 2.4) if (!OT.CROSS.some((c) => Math.abs(x - c) < 2)) sb(x, 0.025, RZ, 1.1, 0.03, 0.1, '#f2efe6');
    for (const zl of [4.4 - 0.36, 4.4 + 0.36]) sb(-7.5, 0.03, zl, 51, 0.03, 0.06, '#8d9096');
    for (const cx of OT.CROSS) {
      for (let k = 0; k < 7; k++) sb(cx, 0.028, RZ0 + 0.28 + k * 0.5, 2.4, 0.03, 0.24, '#f5f3ec');
      const cw = { x0: cx - 1.3, x1: cx + 1.3, z0: RZ0, z1: RZ1, cx, cz: RZ };
      q.crosswalks.push(cw);
      for (const [px, pz] of [[cx - 1.6, RZ1 + 0.4], [cx + 1.6, RZ0 - 0.4]]) {
        sb(px, 1.0, pz, 0.12, 2.0, 0.12, '#37474f'); sb(px, 0.05, pz, 0.3, 0.1, 0.3, '#37474f');
        sb(px, 2.0, pz, 0.32, 0.64, 0.26, '#263238');
        q.red.push(box(root, 0.2, 0.2, 0.28, M.redOn, px, 2.14, pz));
        q.green.push(box(root, 0.2, 0.2, 0.28, M.lightOff, px, 1.86, pz));
        sb(px, 1.2, pz + (pz > RZ ? -0.1 : 0.1), 0.18, 0.24, 0.06, '#ffd54f');
        round(px, pz, 0.18);
      }
      // little bollards either side of the crossing
      for (const zz of [RZ0 - 0.35, RZ1 + 0.35]) for (const s of [-1, 1]) { sb(cx + s * 1.25, 0.3, zz, 0.16, 0.6, 0.16, '#3d4a52'); sb(cx + s * 1.25, 0.63, zz, 0.2, 0.06, 0.2, '#d4af37'); }
    }
    const xs = [-40].concat(OT.CROSS.flatMap((c) => [c - 1.3, c + 1.3])).concat([18]);
    for (let k = 0; k < xs.length; k += 2) solid(xs[k], RZ0, xs[k + 1], RZ1);
    q.street = { z0: RZ0, z1: RZ1 };
    q.setPed = (green) => {
      q.red.forEach((m) => { m.material = green ? M.lightOff : M.redOn; });
      q.green.forEach((m) => { m.material = green ? M.greenOn : M.lightOff; });
    };
    // the road beyond the town: out through the west gate, and over the bridge to the far bank
    sb(-48, 0.02, RZ, 30, 0.04, RZ1 - RZ0, '#5d6066'); sb(52, 0.02, RZ, 38, 0.04, RZ1 - RZ0, '#5d6066');
    for (let x = -60; x < -34; x += 2.4) sb(x, 0.045, RZ, 1.1, 0.03, 0.1, '#f2efe6');
    for (let x = 34; x < 70; x += 2.4) sb(x, 0.045, RZ, 1.1, 0.03, 0.1, '#f2efe6');
    ['#e53935', '#1e88e5', '#fdd835', '#43a047'].forEach((c, k) => {
      const car = buildCritter('car', c);
      car.userData.noBake = true;
      const dir = k % 2 ? -1 : 1;
      car.rotation.y = dir > 0 ? 0 : Math.PI;
      car.position.set(-20 + k * 12, 0, dir > 0 ? 4.4 : 6.1);
      root.add(car);
      q.cars.push({ g: car, dir, speed: 2.8 + r() * 1.4 });
    });
    { // the tram: cream and red, with a pantograph
      const g = pivot(root, 10, 0, 4.4); g.userData.noBake = true;
      box(g, 4.4, 0.3, 1.0, '#3a3a3a', 0, 0.25, 0); box(g, 4.4, 1.0, 1.0, '#c62828', 0, 0.9, 0); box(g, 4.4, 0.55, 1.0, '#f3ead6', 0, 1.65, 0); box(g, 4.2, 0.12, 0.9, '#9e9e9e', 0, 2.0, 0);
      for (let k = 0; k < 6; k++) box(g, 0.5, 0.4, 1.02, M.window, -1.75 + k * 0.7, 1.65, 0);
      box(g, 0.06, 0.5, 0.86, M.window, 2.2, 1.6, 0); box(g, 0.06, 0.5, 0.86, M.window, -2.2, 1.6, 0);
      box(g, 0.06, 0.12, 0.2, M.lamp, 2.22, 0.8, 0.3); box(g, 0.06, 0.12, 0.2, M.lamp, 2.22, 0.8, -0.3);
      const pa = box(g, 0.05, 0.8, 0.05, '#424242', 0.4, 2.35, 0); pa.rotation.z = 0.6; const pb = box(g, 0.05, 0.8, 0.05, '#424242', 0.1, 2.35, 0); pb.rotation.z = -0.6;
      box(g, 0.6, 0.04, 0.3, '#424242', 0.25, 2.68, 0);
      const s = textSprite('🚋 4 Old Town', 0.28); s.position.set(1.6, 2.3, 0); g.add(s);
      q.cars.push({ g, dir: 1, speed: 2.2, len: 2.3, tram: true });
    }
    // overhead wire for the tram
    for (let x = -28; x < 18; x += 8) { sb(x, 1.8, RZ0 - 0.5, 0.1, 3.6, 0.1, '#4a4a4a'); sb(x, 3.55, (RZ0 - 0.5 + 4.4) / 2, 0.06, 0.06, 4.4 - RZ0 + 0.5, '#4a4a4a'); round(x, RZ0 - 0.5, 0.12); }
    sb(-7.5, 3.5, 4.4, 51, 0.03, 0.03, '#3a3a3a');
    // ---------- the old stone bridge ----------
    const bridge = pivot(root);
    { const z0 = 3.0, z1 = 7.6, zc = (z0 + z1) / 2;
      box(bridge, 15.5, 0.5, z1 - z0, '#b1a690', 25.75, -0.25, zc);
      box(bridge, 15.5, 0.05, RZ1 - RZ0, '#5d6066', 25.75, 0.026, RZ);
      for (const z of [z0 + 0.15, z1 - 0.15]) { box(bridge, 15.5, 0.75, 0.3, '#c4b9a3', 25.75, 0.37, z); box(bridge, 15.6, 0.1, 0.38, '#a99e8b', 25.75, 0.78, z); }
      // the arches down into the water
      for (const x of [21.6, 27.6, 33]) box(bridge, 1.2, 2.6, z1 - z0, '#a99e8b', x, -1.6, zc);
      for (const [x0, x1] of [[22.2, 27], [28.2, 32.4]]) { const w = x1 - x0; for (let k = 0; k < 4; k++) box(bridge, w * (1 - k * 0.22), 0.3, z1 - z0, '#b8ad97', (x0 + x1) / 2, -0.6 - k * 0.3, zc); }
      for (const x of [20.5, 25.5, 30.5]) { box(bridge, 0.14, 1.6, 0.14, '#2f3b36', x, 1.2, z0 + 0.15); box(bridge, 0.3, 0.34, 0.3, M.lamp, x, 2.1, z0 + 0.15); box(bridge, 0.14, 1.6, 0.14, '#2f3b36', x, 1.2, z1 - 0.15); box(bridge, 0.3, 0.34, 0.3, M.lamp, x, 2.1, z1 - 0.15); }
    }
    roofs.push({ id: 'bridge', test: [OT.UNDER], mats: fadeable(bridge) });
    // ---------- the river wall, the promenade railing, the quay ----------
    for (let z = -27; z < 2; z += 0.6) if (!(z > -13.2 && z < -9.8)) sb(18.0, 0.45, z, 0.08, 0.9, 0.08, '#2f3b36');
    for (const [z0, z1] of [[-27, -13.1], [-9.9, 2]]) { sb(18, 0.92, (z0 + z1) / 2, 0.1, 0.06, z1 - z0, '#2f3b36'); sb(18, 0.5, (z0 + z1) / 2, 0.06, 0.05, z1 - z0, '#2f3b36'); solid(17.7, z0, 18.0, z1); }
    for (let z = 8; z < 17; z += 0.6) sb(18.0, 0.45, z, 0.08, 0.9, 0.08, '#2f3b36');
    sb(18, 0.92, 12.5, 0.1, 0.06, 9, '#2f3b36'); solid(17.7, 7.8, 18.0, 17);
    for (const z of [2.6, 7.4]) { sb(18, 0.45, z, 0.1, 0.9, 0.1, '#2f3b36'); }
    // bollards and rings along the quay edge, a ladder, boats tied up
    for (let z = -27; z < 2; z += 4.5) { sb(21.1, OT.QH + 0.25, z, 0.32, 0.5, 0.32, '#3d4a52'); sb(21.1, OT.QH + 0.52, z, 0.38, 0.06, 0.38, '#2f3b36'); round(21.1, z, 0.22); }
    for (let k = 0; k < 6; k++) sb(21.55, OT.QH - 0.1 - k * 0.12, -6.4, 0.06, 0.06, 0.5, '#7a7a7a');
    const boats = [];
    for (const [z, c] of [[-20, '#2e6b8f'], [-12.5, '#a33b2f'], [-3.4, '#3f7f4a']]) {
      const b = pivot(root, 23.0, OT.WATER, z); b.userData.noBake = true;
      box(b, 1.1, 0.35, 2.8, c, 0, 0.12, 0); box(b, 0.9, 0.08, 2.5, '#a1785a', 0, 0.3, 0); box(b, 0.9, 0.1, 0.25, '#7a5a3c', 0, 0.36, 0.5); box(b, 0.9, 0.1, 0.25, '#7a5a3c', 0, 0.36, -0.6); box(b, 0.5, 0.3, 0.3, c, 0, 0.18, 1.45);
      const oar = box(b, 1.6, 0.05, 0.08, '#c8a165', 0.3, 0.42, 0.1); oar.rotation.y = 0.4;
      sb(21.4, OT.QH + 0.1, z, 0.6, 0.03, 0.03, '#d7ccc8');
      boats.push(b);
    }
    // crates, nets and a lantern on the quay; the nook under the bridge
    for (const [x, z] of [[19.0, -24.5], [19.0, -23.7], [19.6, -24.1]]) { sb(x, OT.QH + 0.25, z, 0.55, 0.5, 0.55, '#a1785a'); sb(x, OT.QH + 0.26, z, 0.57, 0.06, 0.57, '#7a5a3c'); }
    solid(18.6, -25, 20, -23.3);
    sb(18.4, OT.QH + 0.3, -17.5, 0.5, 0.6, 1.2, '#6d6e5c'); solid(18, -18.2, 18.8, -16.8);
    for (const z of [-21, -6, 1.4]) { sb(18.06, OT.QH + 1.35, z, 0.12, 0.08, 0.3, '#2f3b36'); box(root, 0.26, 0.3, 0.26, M.lamp, 18.25, OT.QH + 1.15, z); }
    for (const [x, z] of [[19.0, 6.2], [19.6, 6.8], [19.0, 6.9]]) { sb(x, OT.QH + 0.22, z, 0.5, 0.44, 0.5, '#8d6e4c'); }
    solid(18.6, 5.8, 20, 7.3);
    sb(20.8, OT.QH + 0.1, 5.6, 0.7, 0.04, 0.5, '#7b8a6a');
    box(root, 0.22, 0.25, 0.22, M.lamp, 20.4, -0.5, 3.4);
    // ---------- buildings ----------
    const CD = new V3(0.42, 1.15, 1).normalize();
    const hides = (x0, x1, z0, z1, top) => {
      const out = [];
      for (let x = Math.floor(x0 - 0.37 * top) - 1.5; x < x1 + 1; x += 1) for (let z = Math.floor(z0 - 0.9 * top) - 1.5; z < z0 + 1; z += 1) {
        if (!T.inside(x, z)) continue;
        let px = x, py = gy(x, z) + 0.9, pz = z, hit = false;
        for (let t = 0; t < 24 && !hit; t += 0.25) { px = x + CD.x * t; py = gy(x, z) + 0.9 + CD.y * t; pz = z + CD.z * t; if (py > top) break; if (px > x0 && px < x1 && pz > z0 && pz < z1) hit = true; }
        if (hit) out.push({ x0: x - 0.5, x1: x + 0.5, z0: z - 0.5, z1: z + 0.5 });
      }
      return out;
    };
    // a building that hides you from the camera folds down to its ground floor while you're behind it
    const occ = (B, x0, x1, z0, z1, H, y0 = 0, extra = []) => {
      const res = bakeGroup(B);
      const test = hides(x0, x1, z0, z1, y0 + H).concat(extra);
      const sprites = []; B.traverse((o) => { if (o.isSprite) sprites.push(o); });
      if (test.length) roofs.push({ id: 'occ', occ: true, squash: B, fadeTo: 0, test, mats: [], hide: res.hide.concat(sprites) });
    };
    let cafeV = null, boutiqueV = null;
    for (const h of OT_HOUSES) {
      if (h.townhall || h.low) continue;
      h.y = gy((h.x0 + h.x1) / 2, (h.z0 + h.z1) / 2) || 0;
      if (h.x0 >= 1 && h.z1 <= -23) h.y = OT.CH;
      const B = townHouse(root, h);
      if (h.cafe) {
        // Café Pfote: the counter is the shop window, with the terrace in front
        const fx = h.x1 + 0.1, fz = (h.z0 + h.z1) / 2;
        cafeV = shopCounter(root, colliders, 'cafe', fx + 0.75, fz, Math.PI / 2, { counter: '#6d4c3a', top: '#f3ead9', awning: '#2e7d32', shirt: '#fafafa', hair: '#3e2723', goods: ['☕', '🥐', '🥛'] });
      }
      if (h.boutique) {
        boutiqueV = shopCounter(root, colliders, 'boutique', (h.x0 + h.x1) / 2, h.z1 + 0.75, 0, { counter: '#f8bbd0', top: '#fff0f6', awning: '#8e24aa', shirt: '#8e24aa', hair: '#ffcc80', goods: ['🎀', '🎨', '🍋'] });
      }
      if (h.arch) {
        // the house over the archway: a dark tunnel through the ground floor, with a lantern inside
        const P = OT.PASSAGE, ar = pivot(B.g, -B.g.position.x, -B.g.position.y, -B.g.position.z);
        box(ar, P.x1 - P.x0 - 0.1, 2.6, 0.12, '#3b302a', (P.x0 + P.x1) / 2, 1.4, h.z1 + 0.04);
        box(ar, 0.4, 0.3, 0.14, '#3b302a', P.x0 + 0.15, 2.75, h.z1 + 0.04); box(ar, 0.4, 0.3, 0.14, '#3b302a', P.x1 - 0.15, 2.75, h.z1 + 0.04);
        box(ar, 0.22, 0.26, 0.22, M.lamp, (P.x0 + P.x1) / 2, 2.35, h.z1 + 0.3);
        for (let k = 0; k < 5; k++) box(ar, 0.25, 0.25, 0.04, '#e8d9b5', P.x0 + 0.3 + k * 0.35, 3.0, h.z1 + 0.08);
      }
      occ(B.g, h.x0, h.x1, h.z0, h.z1, B.H, h.y, h.arch ? [{ x0: OT.PASSAGE.x0 - 0.6, x1: OT.PASSAGE.x1 + 0.6, z0: OT.PASSAGE.z0, z1: OT.PASSAGE.z1 + 0.4 }] : []);
    }
    // ----- the town hall: an arcade below, a stepped gable, a clock tower -----
    let clockHands = null;
    { const h = OT_HOUSES.find((x) => x.townhall), W = h.x1 - h.x0 - 0.1, D = h.z1 - h.z0 - 0.1, cx = (h.x0 + h.x1) / 2, cz = (h.z0 + h.z1) / 2;
      const g = pivot(root, cx, 0, cz), fz = D / 2;
      const ST = '#cbbfa8', WL2 = '#f1e2c4', RF = '#9c4a35';
      box(g, W + 0.2, 0.35, D + 0.2, '#a99f8f', 0, 0.17, 0);
      box(g, W, 2.4, D, ST, 0, 1.2, 0);
      box(g, W, 3.0, D, WL2, 0, 3.9, 0);
      box(g, W + 0.25, 0.2, D + 0.25, '#b9ab93', 0, 2.45, 0); box(g, W + 0.3, 0.22, D + 0.3, '#b9ab93', 0, 5.45, 0);
      // the arcade: four arches on the front
      for (let k = 0; k < 4; k++) {
        const x = -W / 2 + W / 8 + k * (W / 4);
        box(g, 1.3, 1.6, 0.1, '#4d4238', x, 0.95, fz + 0.01); box(g, 1.0, 0.25, 0.1, '#4d4238', x, 1.85, fz + 0.01); box(g, 0.6, 0.18, 0.1, '#4d4238', x, 2.02, fz + 0.01);
        box(g, 1.1, 0.06, 0.12, '#b9ab93', x, 2.16, fz + 0.03);
      }
      box(g, 1.0, 1.4, 0.12, '#6b3f2a', W / 8 - W / 4 * 0 - 0.0, 0.9, fz - 0.4);
      // tall windows with red shutters
      for (let f = 0; f < 2; f++) for (let k = 0; k < 5; k++) {
        const x = -W / 2 + W / 10 + k * (W / 5), y = 3.05 + f * 1.4;
        box(g, 0.7, 1.05, 0.06, '#fbf7ee', x, y, fz + 0.03); box(g, 0.56, 0.9, 0.07, M.window, x, y, fz + 0.035);
        for (const s of [-1, 1]) box(g, 0.2, 0.95, 0.05, '#a3352a', x + s * 0.47, y, fz + 0.05);
      }
      // a balcony with flags over the middle
      box(g, 3.2, 0.12, 0.8, '#b9ab93', 0, 2.62, fz + 0.4); for (let k = 0; k < 9; k++) box(g, 0.08, 0.5, 0.08, '#b9ab93', -1.5 + k * 0.375, 2.92, fz + 0.75); box(g, 3.2, 0.08, 0.1, '#b9ab93', 0, 3.2, fz + 0.75);
      const flags = [];
      for (const s of [-1, 1]) { const fp = pivot(g, s * 1.4, 3.2, fz + 0.8); fp.rotation.x = 0.5; fp.userData.noBake = true; box(fp, 0.05, 1.6, 0.05, '#5d4037', 0, 0.8, 0); const cl = pivot(fp, 0, 1.4, 0); box(cl, 0.04, 0.5, 0.8, s < 0 ? '#c62828' : '#f3ead6', 0, 0, 0.4); flags.push(cl); }
      // the stepped gable to the square
      const steps = [[W + 0.1, 0.9], [W - 1.6, 0.9], [W - 3.2, 0.9], [W - 4.8, 0.9], [W - 6.4, 0.9]];
      let y = 5.55;
      for (const [w, hh] of steps) { box(g, w, hh, 0.5, WL2, 0, y + hh / 2, fz - 0.25); box(g, w + 0.15, 0.12, 0.62, '#b9ab93', 0, y + hh + 0.06, fz - 0.25); y += hh; }
      box(g, 1.1, 1.1, 0.08, '#d9cdb4', 0, 7.3, fz + 0.02); box(g, 0.7, 0.8, 0.09, '#c62828', 0, 7.3, fz + 0.03); box(g, 0.4, 0.4, 0.1, '#f1c40f', 0, 7.35, fz + 0.04);
      // the roof behind it
      const n = 12;
      for (let k = 0; k < n; k++) box(g, (W + 0.3) * (1 - k / n), 0.38, D - 0.4, k % 2 ? RF : shade(RF, 0.9), 0, 5.65 + k * 0.38, -0.25);
      // the clock tower
      const tz = -1.2, ty = 5.5, TH = 6.2;
      box(g, 2.4, TH, 2.4, WL2, 0, ty + TH / 2, tz); box(g, 2.6, 0.2, 2.6, '#b9ab93', 0, ty + TH - 1.9, tz); box(g, 2.6, 0.25, 2.6, '#b9ab93', 0, ty + TH, tz);
      for (const s of [-1, 1]) box(g, 0.5, 1.1, 2.42, '#3f362e', s * 0.6, ty + TH - 0.8, tz);
      box(g, 2.42, 1.1, 0.5, '#3f362e', 0, ty + TH - 0.8, tz + 0.6); box(g, 2.42, 1.1, 0.5, '#3f362e', 0, ty + TH - 0.8, tz - 0.6);
      box(g, 0.7, 0.6, 0.7, '#c9a227', 0, ty + TH - 0.9, tz);
      // the clock face, and its hands
      const fzc = tz + 1.22, fy = ty + TH - 2.9;
      box(g, 1.5, 1.5, 0.06, '#f8f4e8', 0, fy, fzc); box(g, 1.7, 1.1, 0.05, '#c9a227', 0, fy, fzc - 0.01); box(g, 1.1, 1.7, 0.05, '#c9a227', 0, fy, fzc - 0.01);
      for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; box(g, 0.08, 0.08, 0.07, '#3a3a3a', Math.sin(a) * 0.6, fy + Math.cos(a) * 0.6, fzc + 0.01); }
      const hands = pivot(g, 0, fy, fzc + 0.05); hands.userData.noBake = true;
      const hh1 = pivot(hands), hh2 = pivot(hands);
      box(hh1, 0.07, 0.42, 0.03, '#2a2a2a', 0, 0.21, 0); box(hh2, 0.05, 0.58, 0.03, '#2a2a2a', 0, 0.29, 0);
      clockHands = [hh1, hh2];
      // the spire: copper green, with a golden ball
      const sp = [[2.6, 0.5], [2.2, 0.5], [1.7, 0.5], [1.2, 0.6], [0.8, 0.6], [0.45, 0.6], [0.25, 0.5]];
      let yy = ty + TH + 0.12;
      for (const [w, hh] of sp) { box(g, w, hh, w, '#5f9e8a', 0, yy + hh / 2, tz); yy += hh; }
      box(g, 0.3, 0.3, 0.3, '#f1c40f', 0, yy + 0.15, tz); box(g, 0.05, 0.6, 0.05, '#3a3a3a', 0, yy + 0.6, tz);
      const sign = textSprite('🏛️ Town Hall', 0.42); sign.position.set(0, 2.8, fz + 0.9); g.add(sign);
      occ(g, h.x0, h.x1, h.z0, h.z1, 9);
      q.hallFlags = flags;
    }
    // ----- the church on the upper town: a tower with a spire, a rose window, tall coloured windows -----
    { const C = OT_BIG.church, cx = (C.x0 + C.x1) / 2, y0 = OT.UP;
      const g = pivot(root, cx, y0, (C.z0 + C.z1) / 2), D = C.z1 - C.z0, fz = D / 2;
      const ST = '#e3d6bd', ST2 = '#cdbfa4', RF = '#566470';
      box(g, 8.6, 6.4, D - 2.6, ST, 0, 3.2, -1.3);
      box(g, 11.4, 3.6, D - 4.6, ST2, 0, 1.8, -2.3);
      for (let k = 0; k < 9; k++) box(g, 9.2 * (1 - k / 9), 0.45, D - 2.2, k % 2 ? RF : shade(RF, 0.9), 0, 6.55 + k * 0.45, -1.3);
      for (let k = 0; k < 4; k++) for (const s of [-1, 1]) box(g, 1.6 * (1 - k / 4), 0.35, D - 4.2, RF, s * 4.95, 3.75 + k * 0.35, -2.3);
      // tall coloured windows along the sides
      for (let k = 0; k < 4; k++) for (const s of [-1, 1]) { const z = fz - 4.6 - k * 2.1; box(g, 0.06, 2.1, 0.8, '#efe6d2', s * 4.32, 4.4, z); box(g, 0.07, 1.9, 0.6, ['#4f7fc0', '#c0574f', '#d9b648', '#5e9e6a'][(k + (s > 0 ? 1 : 0)) % 4], s * 4.33, 4.4, z); box(g, 0.08, 0.06, 0.62, '#efe6d2', s * 4.34, 4.6, z); }
      // the tower at the front
      const TW = 3.4, TH = 11.5, tzc = fz - 1.6;
      box(g, TW, TH, 3.2, ST, 0, TH / 2, tzc);
      for (const yy of [3.6, 7.2, TH]) box(g, TW + 0.2, 0.2, 3.4, ST2, 0, yy, tzc);
      box(g, 1.6, 2.4, 0.12, '#5b3a26', 0, 1.2, tzc + 1.62); box(g, 1.2, 0.3, 0.12, '#5b3a26', 0, 2.55, tzc + 1.62); box(g, 2.0, 0.2, 0.14, ST2, 0, 2.75, tzc + 1.64);
      for (let k = 0; k < 3; k++) box(g, 2.4 - k * 0.4, 0.16, 0.45, '#c2b59c', 0, 0.08 + k * 0.16, tzc + 1.85 - k * 0.15);
      // the rose window
      box(g, 1.6, 1.6, 0.06, '#efe6d2', 0, 5.2, tzc + 1.61); for (const [dx, dy, c] of [[0, 0, '#d9b648'], [-0.4, 0, '#4f7fc0'], [0.4, 0, '#4f7fc0'], [0, 0.4, '#c0574f'], [0, -0.4, '#c0574f'], [-0.35, 0.35, '#5e9e6a'], [0.35, 0.35, '#5e9e6a'], [-0.35, -0.35, '#5e9e6a'], [0.35, -0.35, '#5e9e6a']]) box(g, 0.32, 0.32, 0.07, c, dx, 5.2 + dy, tzc + 1.62);
      // the belfry and the clock
      for (const s of [-1, 1]) box(g, 0.7, 1.6, 0.1, '#3f362e', s * 0.7, 9.3, tzc + 1.61);
      box(g, 1.4, 1.4, 0.06, '#f8f4e8', 0, 7.9, tzc + 1.61); box(g, 1.6, 1.0, 0.05, '#c9a227', 0, 7.9, tzc + 1.6); box(g, 1.0, 1.6, 0.05, '#c9a227', 0, 7.9, tzc + 1.6);
      box(g, 0.07, 0.5, 0.04, '#2a2a2a', 0, 8.1, tzc + 1.65); box(g, 0.4, 0.06, 0.04, '#2a2a2a', 0.18, 7.9, tzc + 1.65);
      for (const s of [-1, 1]) for (let k = 0; k < 4; k++) box(g, 0.62, 0.1, 0.08, '#6b5a48', s * 0.7, 8.75 + k * 0.32, tzc + 1.63);
      for (const s of [-1, 1]) { box(g, 0.5, 6.0, 0.6, ST2, s * (TW / 2 + 0.2), 3.0, tzc + 1.3); box(g, 0.4, 0.6, 0.5, ST2, s * (TW / 2 + 0.2), 6.25, tzc + 1.2); }
      for (let k = 0; k < 4; k++) for (const s of [-1, 1]) box(g, 0.45, 3.0, 0.5, ST2, s * 4.5, 1.5, fz - 4.0 - k * 2.1 + 1.05);
      for (const s of [-1, 1]) { box(g, 0.35, 0.8, 0.35, ST2, s * (TW / 2 - 0.1), TH + 0.5, tzc + 1.4); box(g, 0.2, 0.4, 0.2, '#d4af37', s * (TW / 2 - 0.1), TH + 1.1, tzc + 1.4); }
      // the spire
      let yy = TH + 0.1;
      for (const [w, hh] of [[3.6, 0.4], [3.0, 0.8], [2.4, 0.9], [1.8, 1.0], [1.3, 1.0], [0.9, 1.0], [0.5, 1.0], [0.25, 0.8]]) { box(g, w, hh, w, '#5f9e8a', 0, yy + hh / 2, tzc); yy += hh; }
      box(g, 0.08, 1.1, 0.08, '#d4af37', 0, yy + 0.5, tzc); box(g, 0.6, 0.08, 0.08, '#d4af37', 0, yy + 0.7, tzc); box(g, 0.25, 0.25, 0.25, '#d4af37', 0, yy + 0.05, tzc);
      occ(g, C.x0, C.x1, C.z0, C.z1, 11, y0);
    }
    // ----- the museum on the upper town -----
    { const Mu = OT_BIG.museum, cx = (Mu.x0 + Mu.x1) / 2, y0 = OT.UP, D = Mu.z1 - Mu.z0, W = Mu.x1 - Mu.x0 - 0.2;
      const g = pivot(root, cx, y0, (Mu.z0 + Mu.z1) / 2), fz = D / 2;
      box(g, W, 4.4, D - 1.4, '#efe7d6', 0, 2.2, -0.7);
      box(g, W + 0.4, 0.4, D - 1.0, '#d8ccb4', 0, 4.6, -0.7);
      for (let k = 0; k < 4; k++) box(g, (W + 0.4) - k * 2.0, 0.4, 1.0, '#e6dcc6', 0, 5.0 + k * 0.4, fz - 1.2 - k * 0.12);
      for (let k = 0; k < 3; k++) box(g, W - k * 0.4, 0.14, 0.5, '#d6cbb5', 0, 0.07 + k * 0.14, fz - 0.25 + (2 - k) * 0.0 - k * 0.3);
      for (const x of [-2.6, -0.9, 0.9, 2.6]) { box(g, 0.42, 3.6, 0.42, '#fbf7ee', x, 2.15, fz - 0.9); box(g, 0.56, 0.16, 0.56, '#e6dcc6', x, 4.0, fz - 0.9); box(g, 0.56, 0.16, 0.56, '#e6dcc6', x, 0.45, fz - 0.9); }
      box(g, W + 0.2, 0.3, 0.8, '#e6dcc6', 0, 4.25, fz - 0.9);
      box(g, 1.3, 2.1, 0.08, '#6d4c41', 0, 1.25, fz - 1.42);
      for (const x of [-1.8, 1.8]) { box(g, 0.8, 1.4, 0.06, '#c0392b', x, 2.6, fz - 1.38); box(g, 0.56, 0.06, 0.07, '#f1c40f', x, 3.15, fz - 1.36); }
      const sign = textSprite('🏛️ Museum', 0.5); sign.position.set(0, 6.4, fz - 1); g.add(sign);
      q.museum = { g, front: new V3(cx, y0, Mu.z1 + 1.4) };
      occ(g, Mu.x0, Mu.x1, Mu.z0, Mu.z1, 6, y0);
    }
    // ----- the gatehouse over the way in: an arch, battlements, the town's coat of arms -----
    { const g = pivot(root, 0, 0, 19);
      const ST = '#d4c6ab', ST2 = '#b9ab93';
      for (const s2 of [-1, 1]) box(g, 2.0, 3.0, 5.6, ST, s2 * 3.0, 1.5, 0);
      box(g, 8.0, 1.6, 5.6, ST, 0, 3.8, 0);
      box(g, 4.0, 0.5, 5.6, ST, 0, 2.85, 0); box(g, 2.8, 0.3, 5.6, ST, 0, 2.5, 0);
      box(g, 8.3, 0.25, 5.9, ST2, 0, 4.65, 0);
      for (let k = 0; k < 8; k++) for (const zz of [-2.6, 2.6]) box(g, 0.6, 0.55, 0.4, ST, -3.5 + k, 5.05, zz);
      for (let k = 0; k < 5; k++) for (const xx of [-3.8, 3.8]) box(g, 0.4, 0.55, 0.6, ST, xx, 5.05, -2 + k);
      box(g, 0.9, 1.1, 0.06, '#d9cdb4', 0, 3.8, -2.83); box(g, 0.6, 0.8, 0.07, '#c62828', 0, 3.8, -2.84); box(g, 0.3, 0.3, 0.08, '#f1c40f', 0, 3.85, -2.85);
      box(g, 0.22, 0.26, 0.22, M.lamp, 0, 2.15, -2.6);
      occ(g, -4, 4, 16.2, 21.8, 5.3);
    }
    { const s = textSprite('🏠 Home', 0.62); s.position.set(0, 1.9, 20.8); root.add(s); }
    // ----- the west gate for the road, out through the town wall -----
    { const g = pivot(root, -33.5, 0, 0);
      for (const [z0, z1] of [[-1, RZ0], [RZ1, 10]]) box(g, 1.6, 3.8, z1 - z0, '#d4c6ab', 0, 1.9, (z0 + z1) / 2);
      box(g, 1.6, 1.4, RZ1 - RZ0, '#d4c6ab', 0, 3.1, RZ); box(g, 1.8, 0.3, 11.2, '#b9ab93', 0, 3.95, 4.5);
      for (let z = -0.6; z < 10; z += 0.9) box(g, 1.8, 0.4, 0.45, '#cbbda2', 0, 4.3, z);
    }
    // ---------- the wall round the town (where no house stands) ----------
    const WALLS = [], CREN = [];
    const isQuayEdge = (x, z) => x > 17.5 && x < 18.5;
    for (let i = -34; i < 36; i++) for (let j = -40; j < 22; j++) {
      const x = i + 0.5, z = j + 0.5;
      if (T.inside(x, z) || otWater(x, z) || otBlocked(x, z)) continue;
      let hh = -Infinity, lo = Infinity, n8 = false;
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) if (T.inside(x + a, z + b)) { hh = Math.max(hh, gy(x + a, z + b)); lo = Math.min(lo, gy(x + a, z + b)); n8 = true; }
      if (!n8) continue;
      if (x < -33 && z > 0 && z < 9) continue;
      if (isQuayEdge(x, z)) continue;
      const court = (x > 0 && x < 14 && z < -22) || (x > 11 && x < 13 && z < -14);
      const tall = court ? 3.4 : z > 16.5 ? 2.6 : 1.8;
      const base = Math.min(lo, 0);
      const c = court ? (hash2(x, z) < 0.5 ? '#e8d6b8' : '#e2cfaf') : hash2(x, z) < 0.5 ? '#c9bb9f' : '#c1b296';
      WALLS.push([x, base + (hh - base + tall) / 2 - 0.02, z, 1, hh - base + tall, 1, c]);
      if (!court && ((i + j) & 1)) CREN.push([x, hh + tall + 0.25, z, 0.8, 0.5, 0.8, c]);
      else CREN.push([x, hh + tall + 0.06, z, 1.06, 0.12, 1.06, shade(c, 0.86)]);
    }
    boxBatch(root, WALLS); boxBatch(root, CREN);
    // ---------- the market square ----------
    const F = OT.FOUNTAIN;
    // the fountain: an eight-sided basin, a column, and the town's bronze dog on top
    { const g = pivot(root, F.x, 0, F.z);
      box(g, 4.6, 0.45, 3.4, '#bfb29b', 0, 0.22, 0); box(g, 3.4, 0.45, 4.6, '#bfb29b', 0, 0.22, 0);
      // the rim round the eight-sided basin
      for (const sx of [-1, 1]) { box(g, 0.28, 0.2, 3.5, '#a99c86', sx * 2.21, 0.55, 0); box(g, 3.5, 0.2, 0.28, '#a99c86', 0, 0.55, sx * 2.21); }
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) { box(g, 0.28, 0.2, 0.62, '#a99c86', sx * 1.61, 0.55, sz * 2.0); box(g, 0.62, 0.2, 0.28, '#a99c86', sx * 2.0, 0.55, sz * 1.61); }
      const FW = waterize(new THREE.MeshLambertMaterial({ color: '#5fa9d8', emissive: '#0b2a44', emissiveIntensity: 0.3 }), 'still');
      box(g, 4.2, 0.06, 3.0, FW, 0, 0.44, 0); box(g, 3.0, 0.06, 4.2, FW, 0, 0.44, 0);
      box(g, 0.8, 1.6, 0.8, '#c7baa2', 0, 1.1, 0); box(g, 1.7, 0.2, 1.7, '#a99c86', 0, 1.95, 0); box(g, 1.4, 0.05, 1.4, FW, 0, 2.06, 0);
      box(g, 0.6, 0.8, 0.6, '#c7baa2', 0, 2.45, 0); box(g, 0.9, 0.16, 0.9, '#a99c86', 0, 2.92, 0);
      // the dog statue
      const d = pivot(g, 0, 3.0, 0); d.rotation.y = 0.5;
      const BR = '#8a6d3b';
      box(d, 0.36, 0.34, 0.7, BR, 0, 0.4, 0); box(d, 0.32, 0.32, 0.32, BR, 0, 0.66, 0.36); box(d, 0.18, 0.14, 0.18, BR, 0, 0.6, 0.56); for (const s of [-1, 1]) box(d, 0.08, 0.16, 0.06, BR, s * 0.12, 0.86, 0.34);
      for (const [x, z] of [[-0.12, 0.25], [0.12, 0.25], [-0.12, -0.25], [0.12, -0.25]]) box(d, 0.1, 0.3, 0.1, BR, x, 0.15, z);
      box(d, 0.08, 0.08, 0.3, BR, 0, 0.6, -0.42).rotation.x = -0.7;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) box(g, 0.12, 0.12, 0.3, '#a99c86', dx * 0.45, 1.75, dz * 0.45);
      solid(F.x - 2.35, F.z - 1.75, F.x + 2.35, F.z + 1.75); solid(F.x - 1.75, F.z - 2.35, F.x + 1.75, F.z + 2.35);
    }
    const pond = { x0: F.x - 1.6, x1: F.x + 1.6, z0: F.z - 1.6, z1: F.z + 1.6 };
    ponds.push(pond);
    const water = { pos: new V3(F.x, 0, F.z + 2.0), bowl: new V3(F.x, 0, F.z + 2.75), taken: null };
    sb(water.bowl.x, 0.05, water.bowl.z, 0.46, 0.1, 0.46, '#3d7fd6'); box(root, 0.34, 0.03, 0.34, M.water, water.bowl.x, 0.1, water.bowl.z);
    const spouts = [];
    { const g = pivot(root); g.userData.noBake = true; for (let k = 0; k < 16; k++) spouts.push(box(g, 0.1, 0.1, 0.1, k % 2 ? '#d8efff' : '#ffffff', F.x, 1.7, F.z)); }
    // benches round the fountain
    const bench = (x, z, rot, style = 'dark') => {
      const g = buildBench(style); g.position.set(x, gy(x, z), z); g.rotation.y = rot; g.userData.seat = 1; root.add(g);
      const c = Math.abs(Math.cos(rot)), s = Math.abs(Math.sin(rot));
      if (c > 0.95 || s > 0.95) { const ax = c > 0.5 ? 0.82 : 0.3, az = c > 0.5 ? 0.3 : 0.82; solid(x - ax, z - az, x + ax, z + az, { seat: true }); }
      else colliders.push({ x, z, r: 0.72, seat: true });
    };
    for (const a of [45, 135, 225, 315]) { const t = (a * Math.PI) / 180, x = F.x + Math.sin(t) * 3.9, z = F.z + Math.cos(t) * 3.9; bench(x, z, Math.atan2(F.x - x, F.z - z)); }
    // trees in iron grates, town lamps
    const linden = (x, z, s = 1) => {
      const y = gy(x, z);
      sb(x, y + 0.02, z, 1.4, 0.04, 1.4, '#3d3d3d'); sb(x, y + 0.03, z, 1.0, 0.04, 1.0, '#6b5a45');
      const g = pivot(root, x, y, z);
      box(g, 0.32 * s, 2.0 * s, 0.32 * s, '#6b4f36', 0, 1.0 * s, 0);
      box(g, 2.4 * s, 1.1 * s, 2.4 * s, '#5a9a48', 0, 2.4 * s, 0); box(g, 1.9 * s, 0.9 * s, 1.9 * s, '#6aac56', 0.15 * s, 3.2 * s, -0.1 * s); box(g, 1.2 * s, 0.7 * s, 1.2 * s, '#79b962', -0.1 * s, 3.8 * s, 0.1 * s); box(g, 1.0 * s, 0.7 * s, 1.0 * s, '#5a9a48', 1.0 * s, 2.7 * s, 0.6 * s);
      round(x, z, 0.3);
    };
    const townLamp = (x, z) => {
      const y = gy(x, z), g = pivot(root, x, y, z);
      for (const s of [-1, 1]) { box(g, 0.3, 0.22, 0.3, '#7a5a3c', s * 0.42, 1.75, 0); for (let k = 0; k < 4; k++) box(g, 0.13, 0.13, 0.13, ['#e53950', '#ffffff', '#ffb74d', '#ba68c8'][k], s * 0.42 + (k % 2 ? 0.08 : -0.08), 1.9, k < 2 ? 0.08 : -0.08); box(g, 0.02, 0.4, 0.02, '#2b2f2e', s * 0.42, 2.05, 0); }
      box(g, 0.34, 0.25, 0.34, '#2b2f2e', 0, 0.12, 0); box(g, 0.12, 2.6, 0.12, '#2b2f2e', 0, 1.4, 0); box(g, 0.9, 0.08, 0.08, '#2b2f2e', 0, 2.55, 0);
      for (const s of [-1, 1]) { box(g, 0.28, 0.34, 0.28, M.lamp, s * 0.42, 2.35, 0); box(g, 0.36, 0.08, 0.36, '#2b2f2e', s * 0.42, 2.56, 0); }
      box(g, 0.16, 0.2, 0.16, '#2b2f2e', 0, 2.75, 0);
      round(x, z, 0.2);
    };
    for (const [x, z] of [[-10.5, -13], [10.5, -13], [-10, 0], [10.6, -1.0]]) linden(x, z, 1.05);
    for (const [x, z] of [[-5.4, -10.6], [5.4, -10.6], [-5.6, -2.0], [5.6, -2.0]]) townLamp(x, z);
    // strings of lights across the square, from the café row to poles on the promenade side
    { const BUL = [];
      for (const z of [-12.2, -8.4, -4.6]) {
        const xa = -13, xb = 12.9, n = 32;
        sb(xb, 2.2, z, 0.14, 4.4, 0.14, '#2b2f2e'); round(xb, z, 0.14);
        for (let k = 0; k <= n; k++) { const t = k / n, x = xa + (xb - xa) * t, y = 4.3 - Math.sin(t * Math.PI) * 0.9; if (k < n) sb(x + (xb - xa) / n / 2, y, z, (xb - xa) / n, 0.015, 0.015, '#6b6b6b'); if (k % 2 === 0) BUL.push([x, y - 0.12, z, 0.14, 0.18, 0.14, '#ffffff']); }
      }
      boxBatch(root, BUL, IMAT.bulbs); }
    // Café Pfote's terrace: tables with umbrellas
    for (const [x, z, c] of [[-10.8, -9.4, '#2e7d32'], [-10.8, -3.7, '#c62828'], [-8.8, -6.6, '#2e7d32']]) {
      sb(x, 0.72, z, 0.8, 0.06, 0.8, '#f3ead9'); sb(x, 0.36, z, 0.08, 0.72, 0.08, '#2b2f2e'); sb(x, 0.03, z, 0.4, 0.06, 0.4, '#2b2f2e');
      sb(x, 1.25, z, 0.05, 1.3, 0.05, '#bdbdbd');
      for (let k = 0; k < 4; k++) { const g = pivot(root, x, 1.95, z); g.rotation.y = (k * Math.PI) / 2; const p = box(g, 0.75, 0.06, 1.5, k % 2 ? c : '#fbf6ec', 0.37, 0, 0); p.rotation.z = -0.25; }
      for (const [dx, dz] of [[0.75, 0], [-0.75, 0]]) { sb(x + dx, 0.42, z + dz, 0.42, 0.06, 0.42, '#7a5a3c'); sb(x + dx + (dx > 0 ? 0.18 : -0.18), 0.66, z + dz, 0.06, 0.5, 0.42, '#7a5a3c'); for (const ox of [-0.16, 0.16]) for (const oz of [-0.16, 0.16]) sb(x + dx + ox, 0.2, z + dz + oz, 0.05, 0.4, 0.05, '#2b2f2e'); }
      sb(x + 0.1, 0.8, z, 0.14, 0.12, 0.14, '#ffffff'); sb(x - 0.15, 0.78, z + 0.1, 0.2, 0.06, 0.2, '#f8bbd0');
      solid(x - 1.1, z - 0.5, x + 1.1, z + 0.5);
    }
    for (const z of [-11, -3.6]) { sb(-12.6, 0.3, z, 0.5, 0.6, 0.5, '#7a5a3c'); for (let k = 0; k < 4; k++) sb(-12.6 + (k % 2 ? 0.1 : -0.1), 0.72, z + (k < 2 ? 0.1 : -0.1), 0.2, 0.2, 0.2, ['#e53950', '#ffffff'][k % 2]); round(-12.6, z, 0.32); }
    { const s = textSprite('A-board: Kuchen!', 0.01); void s; sb(-9.4, 0.45, -3.4, 0.6, 0.85, 0.08, '#2b2f2e'); sb(-9.4, 0.5, -3.36, 0.5, 0.6, 0.02, '#f5f3ec'); round(-9.4, -3.4, 0.3); }
    // an advertising column with posters
    { const x = 11.2, z = -6.2; sb(x, 1.3, z, 1.0, 2.6, 1.0, '#2e5d43'); sb(x, 1.3, z, 1.1, 2.2, 0.8, '#f5f0e1'); sb(x, 1.3, z, 0.8, 2.2, 1.1, '#f5f0e1');
      [['#e53950', 0.6, 1.9], ['#3d7fd6', -0.6, 1.0], ['#f1c40f', 0.6, 0.9]].forEach(([c, dz, y]) => sb(x - 0.56, y, z + dz * 0.4, 0.02, 0.7, 0.45, c));
      sb(x, 2.75, z, 1.2, 0.3, 1.2, '#2e5d43'); sb(x, 3.0, z, 0.6, 0.3, 0.6, '#2e5d43'); round(x, z, 0.62); }
    // the tram stop on the square side of the street
    { const x = 13.2, z = 2.6;
      sb(x, 1.2, z - 0.45, 2.6, 2.3, 0.06, '#d6eaf5'); sb(x, 2.4, z, 2.8, 0.1, 1.2, '#2f3b36'); for (const sx of [-1.3, 1.3]) sb(x + sx, 1.2, z - 0.45, 0.08, 2.4, 0.08, '#2f3b36');
      sb(x, 0.45, z - 0.2, 2.0, 0.08, 0.35, '#7a5a3c'); for (const sx of [-0.9, 0.9]) sb(x + sx, 0.22, z - 0.2, 0.06, 0.44, 0.3, '#2f3b36');
      sb(x + 1.8, 1.3, z + 0.3, 0.08, 2.6, 0.08, '#2f3b36'); sb(x + 1.8, 2.5, z + 0.3, 0.5, 0.5, 0.06, '#2e7d32'); sb(x + 1.8, 2.5, z + 0.32, 0.36, 0.36, 0.02, '#ffd54f');
      solid(x - 1.4, z - 0.6, x + 1.4, z + 0.05); round(x + 1.8, z + 0.3, 0.12); }
    // the weekend market: your stall in the middle, two neighbours either side (open on market days)
    { const Mk = pivot(root), stalls = [];
      const SZ = -0.3;
      const mk = (x, cols, own) => {
        const g = pivot(Mk, x, 0, SZ); g.rotation.y = Math.PI;
        box(g, 1.8, 0.85, 0.7, cols[0], 0, 0.42, 0.1); box(g, 1.9, 0.08, 0.8, '#f3ead9', 0, 0.89, 0.12);
        for (const sx of [-0.85, 0.85]) { box(g, 0.1, 2.0, 0.1, '#6d4c41', sx, 1.0, 0.4); box(g, 0.1, 2.0, 0.1, '#6d4c41', sx, 1.0, -0.3); }
        const open = pivot(g), shut = pivot(g);
        for (let k = 0; k < 6; k++) box(open, 0.33, 0.08, 1.2, k % 2 ? cols[1] : '#ffffff', -0.83 + k * 0.33, 2.05, 0.05);
        for (let k = 0; k < 6; k++) box(shut, 0.33, 1.1, 0.06, k % 2 ? cols[1] : '#f3ead9', -0.83 + k * 0.33, 1.45, 0.47);
        for (let k = 0; k < 6; k++) box(shut, 0.33, 0.08, 1.0, k % 2 ? cols[1] : '#f3ead9', -0.83 + k * 0.33, 2.02, 0.05);
        box(shut, 1.9, 0.12, 0.12, '#6d4c41', 0, 0.95, 0.47);
        const goods = pivot(open);
        for (const [gx, gc] of [[-0.55, cols[2]], [0, cols[3]], [0.55, cols[2]]]) { box(goods, 0.4, 0.12, 0.35, '#a1785a', gx, 0.99, 0.15); for (let k = 0; k < 3; k++) box(goods, 0.1, 0.1, 0.1, gc, gx - 0.1 + k * 0.1, 1.1, 0.15 + (k % 2) * 0.08); }
        if (!own) { const keeper = buildPlayer({ shirt: cols[1], hair: '#4e342e' }); keeper.root.position.set(0, 0, -0.35); open.add(keeper.root); }
        const sign = textSprite(own ? '🧺 Your stall' : cols[4], 0.42); sign.position.set(0, 2.55, 0); open.add(sign);
        solid(x - 1.0, SZ - 0.55, x + 1.0, SZ + 0.3);
        stalls.push({ open, shut });
      };
      mk(-4.6, ['#b5835a', '#66bb6a', '#e53935', '#ffb300', '🍎 Fruit'], false);
      mk(0, ['#c49a6c', '#ffb74d', '#f8bbd0', '#81d4fa'], true);
      mk(4.6, ['#a1785a', '#7e57c2', '#fff59d', '#ffffff', '🧀 Cheese'], false);
      Mk.userData.noBake = true;
      q.market = { g: Mk, front: new V3(0, 0, SZ - 1.35), stalls, setOpen: (o) => stalls.forEach((st) => { st.open.visible = o; st.shut.visible = !o; }) };
      q.market.setOpen(false);
    }
    // pigeons round the fountain
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * Math.PI * 2 + 0.3, rad = 3.0 + r() * 1.6;
      const pg = buildCritter('pigeon');
      const home = new V3(F.x + Math.sin(a) * rad, 0, F.z + Math.cos(a) * rad);
      pg.position.copy(home); pg.rotation.y = r() * 6; pg.userData.noBake = true;
      root.add(pg);
      q.pigeons.push({ g: pg, home, fly: 0, t: r() * 5 });
    }
    // flower tubs and bike racks along the square
    for (const [x, z] of [[-3.2, -13.9], [3.2, -13.9], [12.2, -11], [-12.2, 1.0]]) { sb(x, 0.3, z, 0.9, 0.6, 0.9, '#8d7b68'); sb(x, 0.62, z, 0.8, 0.06, 0.8, '#5d4037'); for (let k = 0; k < 6; k++) sb(x + (r() - 0.5) * 0.6, 0.78, z + (r() - 0.5) * 0.6, 0.2, 0.2, 0.2, ['#e53950', '#ffd54f', '#ba68c8', '#ffffff'][k % 4]); sb(x, 0.85, z, 0.4, 0.3, 0.4, '#5aa64a'); round(x, z, 0.55); }
    { const x = 3.6, z = 1.1; for (let k = 0; k < 4; k++) { sb(x + k * 0.5, 0.35, z, 0.05, 0.7, 0.6, '#9e9e9e'); } sb(x + 0.75, 0.68, z, 1.6, 0.05, 0.05, '#9e9e9e');
      for (const [dx, c] of [[0.25, '#c62828'], [1.25, '#1e88e5']]) { const b = pivot(root, x + dx, 0, z); b.rotation.y = Math.PI / 2; box(b, 1.2, 0.05, 0.05, c, 0, 0.55, 0); box(b, 0.05, 0.5, 0.5, '#2b2b2b', -0.5, 0.3, 0); box(b, 0.05, 0.5, 0.5, '#2b2b2b', 0.5, 0.3, 0); box(b, 0.05, 0.3, 0.05, c, 0.4, 0.75, 0); box(b, 0.3, 0.05, 0.06, '#2b2b2b', 0.4, 0.9, 0); }
      solid(x - 0.2, z - 0.45, x + 1.7, z + 0.45); }
    // ---------- the upper town ----------
    const UP = OT.UP;
    // the balustrade along the edge of the terrace (the lookout over the square)
    for (let i = -33; i < -8; i++) {
      const x = i + 0.5, z = -16.98;
      if (x > OT.STAIRS.x0 && x < OT.STAIRS.x1) continue;
      if (x > OT.RAMP.x0 && x < OT.RAMP.x1) continue;
      sb(x, UP + 0.08, z, 1, 0.16, 0.36, '#d9cdb4'); sb(x, UP + 0.86, z, 1, 0.12, 0.4, '#d9cdb4');
      for (const dx of [-0.25, 0.25]) sb(x + dx, UP + 0.47, z, 0.16, 0.66, 0.16, '#e6dcc6');
    }
    solid(-33, -17.3, OT.RAMP.x0, -16.8); solid(OT.RAMP.x1, -17.3, OT.STAIRS.x0, -16.8);
    // the stairs: stone balustrades on either side
    for (const x of [OT.STAIRS.x0 + 0.15, OT.STAIRS.x1 - 0.15]) for (let k = 0; k < 8; k++) { const z = OT.STAIRS.z0 + 0.25 + k * 0.5, y = gy(x + (x < -11 ? 0.4 : -0.4), z); sb(x, y + 0.4, z, 0.3, 0.8, 0.5, '#d9cdb4'); }
    for (const x of [OT.STAIRS.x0 + 0.15, OT.STAIRS.x1 - 0.15]) { sb(x, 0.6, OT.STAIRS.z1 - 0.1, 0.42, 1.2, 0.42, '#cbbfa8'); box(root, 0.3, 0.32, 0.3, M.lamp, x, 1.36, OT.STAIRS.z1 - 0.1); solid(x - 0.25, OT.STAIRS.z0, x + 0.25, OT.STAIRS.z1); }
    // the coin telescope at the lookout
    { const x = -15.2, z = -17.8, g = pivot(root, x, UP, z); g.rotation.y = 0.3; box(g, 0.14, 0.95, 0.14, '#455a64', 0, 0.48, 0); box(g, 0.24, 0.24, 0.56, '#546e7a', 0, 1.0, 0.12); box(g, 0.18, 0.18, 0.1, '#90caf9', 0, 1.02, 0.42); box(g, 0.36, 0.06, 0.36, '#37474f', 0, 0.03, 0); round(x, z, 0.32); }
    // the old linden with a round bench
    { const x = -22, z = -21.6, y = UP; const g = pivot(root, x, y, z);
      box(g, 0.6, 2.6, 0.6, '#6b4f36', 0, 1.3, 0); box(g, 0.3, 0.9, 0.3, '#6b4f36', 0.45, 2.4, 0).rotation.z = -0.6;
      for (const [w, hh, yy, ox, oz, c] of [[4.4, 1.3, 3.2, 0, 0, '#5a9a48'], [3.6, 1.1, 4.3, 0.3, -0.2, '#6aac56'], [2.4, 0.9, 5.2, -0.2, 0.2, '#79b962'], [1.8, 0.8, 3.6, 1.8, 0.8, '#5a9a48'], [1.6, 0.8, 3.4, -1.7, -0.9, '#6aac56']]) box(g, w, hh, w, c, ox, yy, oz);
      for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; const p = pivot(g, Math.cos(a) * 1.05, 0, Math.sin(a) * 1.05); p.rotation.y = -a; box(p, 0.4, 0.08, 0.9, '#8d6e4c', 0, 0.45, 0); box(p, 0.08, 0.45, 0.1, '#5d4037', 0, 0.22, 0); }
      round(x, z, 1.35); }
    // a little well, flower beds, lanterns, benches on the church square
    { const x = -13, z = -21.4; sb(x, UP + 0.35, z, 1.3, 0.7, 1.3, '#bfb29b'); sb(x, UP + 0.72, z, 1.0, 0.04, 1.0, '#5fa9d8'); for (const dx of [-0.55, 0.55]) sb(x + dx, UP + 1.2, z, 0.12, 1.3, 0.12, '#6d4c41'); sb(x, UP + 1.9, z, 1.5, 0.18, 1.0, '#8a3f2e'); sb(x, UP + 1.5, z, 1.1, 0.06, 0.06, '#6d4c41'); round(x, z, 0.8); }
    for (const [x0, x1, z0, z1] of [[-32.6, -28.4, -26.4, -24.2], [-32.6, -28.4, -21.4, -19.2], [-19.2, -16.6, -26.4, -24.6]]) {
      sb((x0 + x1) / 2, UP + 0.15, (z0 + z1) / 2, x1 - x0, 0.3, z1 - z0, '#bfb29b');
      for (let x = x0 + 0.35; x < x1 - 0.2; x += 0.45) for (let z = z0 + 0.35; z < z1 - 0.2; z += 0.45) sb(x, UP + 0.4, z, 0.22, 0.2, 0.22, ['#e53950', '#ffd54f', '#ffffff', '#ba68c8', '#5aa64a', '#5aa64a'][Math.floor(hash2(x, z) * 6)]);
      solid(x0, z0, x1, z1);
    }
    for (const [x, z] of [[-29.5, -18.6], [-16, -20], [-8.9, -25.6], [-30.8, -23]]) townLamp(x, z);
    bench(-25, -19.0, Math.PI); bench(-28.4, -22.8, Math.PI / 2);
    // ---------- the promenade along the river ----------
    for (const z of [-23, -16.5, -6.5, -0.5]) linden(17.1, z, 0.9);
    for (const z of [-21, -15, -7.6]) { bench(14.4, z, Math.PI / 2); }
    for (const z of [-19.8, -3.5]) townLamp(17.1, z);
    // the ice cream kiosk at the end of the promenade
    { const x = 15.6, z = -25.9, g = pivot(root, x, 0, z);
      box(g, 2.2, 1.0, 1.2, '#f8bbd0', 0, 0.5, 0); box(g, 2.3, 0.08, 1.3, '#ffffff', 0, 1.04, 0); box(g, 2.2, 0.9, 0.1, '#f8bbd0', 0, 1.5, -0.55);
      for (let k = 0; k < 6; k++) box(g, 0.38, 0.08, 1.5, k % 2 ? '#ec407a' : '#ffffff', -0.95 + k * 0.38, 2.05, 0.1);
      for (const sx of [-1.05, 1.05]) box(g, 0.08, 2.0, 0.08, '#ffffff', sx, 1.0, 0.6);
      for (let k = 0; k < 5; k++) box(g, 0.24, 0.12, 0.24, ['#fff3c4', '#f8bbd0', '#8d6e4c', '#c5e1a5', '#ffe082'][k], -0.8 + k * 0.4, 1.12, 0.2);
      const e = emojiSprite('🍦', 0.6); e.position.set(0, 2.6, 0.1); g.add(e);
      const keeper = buildPlayer({ shirt: '#f48fb1', hair: '#ffcc80' }); keeper.root.position.set(0, 0, -0.35); keeper.root.rotation.y = 0; g.add(keeper.root);
      solid(x - 1.2, z - 0.7, x + 1.2, z + 0.7); }
    // ---------- the gate square ----------
    // the maypole
    { const x = -6.5, z = 12.6, g = pivot(root, x, 0, z);
      box(g, 0.5, 0.3, 0.5, '#8d7b68', 0, 0.15, 0);
      for (let k = 0; k < 18; k++) box(g, 0.28, 0.5, 0.28, k % 2 ? '#3d7fd6' : '#f5f3ec', 0, 0.55 + k * 0.5, 0);
      for (const [y, w] of [[6.8, 1.6], [5.2, 1.3]]) { box(g, w, 0.18, 0.18, '#4f8f3c', 0, y, 0); box(g, 0.18, 0.18, w, '#4f8f3c', 0, y, 0); }
      for (const [y, dx, c] of [[8.2, 0.7, '#c62828'], [7.6, -0.7, '#f1c40f'], [6.0, 0.6, '#2e7d32'], [4.6, -0.6, '#8d5a34']]) { box(g, 0.04, 0.4, 0.04, '#5d4037', dx * 0.7, y + 0.2, 0); box(g, 0.5, 0.36, 0.06, '#f5f3ec', dx, y, 0); box(g, 0.3, 0.2, 0.07, c, dx, y, 0); }
      box(g, 0.9, 0.6, 0.9, '#4f8f3c', 0, 9.3, 0); box(g, 0.5, 0.5, 0.5, '#5fa04a', 0, 9.8, 0);
      const rib = []; for (let k = 0; k < 6; k++) { const rp = pivot(g, 0, 8.9, 0); rp.rotation.y = (k / 6) * Math.PI * 2; box(rp, 0.06, 1.4, 0.06, ['#c62828', '#f1c40f', '#3d7fd6', '#2e7d32', '#ffffff', '#ec407a'][k], 0.2, -0.7, 0); rib.push(rp); }
      round(x, z, 0.4); }
    // the flower stand by the street, a bench, the town's notice board
    { const x0 = -20, x1 = -14, z0 = 8, z1 = 10; sb((x0 + x1) / 2, 0.45, (z0 + z1) / 2, x1 - x0, 0.9, z1 - z0, '#7a5a3c'); sb((x0 + x1) / 2, 0.92, (z0 + z1) / 2, x1 - x0 + 0.1, 0.06, z1 - z0 + 0.1, '#5d4037');
      for (let k = 0; k < 10; k++) { const x = x0 + 0.5 + (k % 5) * 1.2, z = z0 + 0.55 + Math.floor(k / 5) * 0.9; sb(x, 1.15, z, 0.5, 0.4, 0.5, '#9e9e9e'); for (let f = 0; f < 4; f++) sb(x + (f % 2 ? 0.12 : -0.12), 1.48, z + (f < 2 ? 0.12 : -0.12), 0.18, 0.18, 0.18, ['#e53950', '#ffd54f', '#ba68c8', '#ffffff', '#ff8a65'][(k + f) % 5]); }
      for (let k = 0; k < 7; k++) sb(x0 + 0.4 + k * 0.85, 2.3, (z0 + z1) / 2, 0.85, 0.08, z1 - z0 + 0.6, k % 2 ? '#c2185b' : '#fbf6ec');
      for (const x of [x0 + 0.1, x1 - 0.1]) sb(x, 1.15, z1 + 0.25, 0.08, 2.3, 0.08, '#5d4037');
      const e = emojiSprite('💐', 0.5); e.position.set((x0 + x1) / 2, 2.9, z1); root.add(e); }
    bench(-5.4, 15.2, Math.PI); bench(5.4, 15.2, Math.PI);
    { const x = -13.4, z = 8.9; sb(x, 0.9, z, 0.1, 1.8, 0.1, '#5d4037'); sb(x + 1.0, 0.9, z, 0.1, 1.8, 0.1, '#5d4037'); sb(x + 0.5, 1.45, z, 1.3, 0.9, 0.08, '#8d6e4c'); sb(x + 0.5, 1.95, z, 1.45, 0.1, 0.3, '#5d4037');
      [['#fff59d', 0.15, 1.6], ['#b3e5fc', 0.6, 1.55], ['#f8bbd0', 0.85, 1.3], ['#ffffff', 0.3, 1.25]].forEach(([c, px, py]) => sb(x + px, py, z + 0.05, 0.3, 0.32, 0.02, c));
      solid(x - 0.15, z - 0.2, x + 1.15, z + 0.2); }
    for (const [x, z] of [[-9.4, 15.6], [9.4, 15.6]]) linden(x, z, 0.85);
    for (const [x, z] of [[-3, 9.0], [3, 9.0]]) townLamp(x, z);
    // bay trees in big pots either side of the gate, a street clock, bunting from the maypole
    for (const x of [-2.9, 2.9]) { sb(x, 0.35, 15.4, 0.9, 0.7, 0.9, '#8d7b68'); sb(x, 0.72, 15.4, 0.95, 0.06, 0.95, '#6d5f50'); sb(x, 1.1, 15.4, 0.12, 0.8, 0.12, '#6b4f36'); sb(x, 1.75, 15.4, 0.9, 0.9, 0.9, '#4f8f3c'); sb(x, 2.25, 15.4, 0.55, 0.4, 0.55, '#5fa04a'); round(x, 15.4, 0.5); }
    { const x = -2.6, z = 10.2, g = pivot(root, x, 0, z);
      box(g, 0.4, 0.3, 0.4, '#2b2f2e', 0, 0.15, 0); box(g, 0.16, 2.6, 0.16, '#2b2f2e', 0, 1.4, 0); box(g, 0.8, 0.8, 0.8, '#2b2f2e', 0, 3.0, 0);
      for (const [dx, dz, ry] of [[0, 0.41, 0], [0, -0.41, 0], [0.41, 0, Math.PI / 2], [-0.41, 0, Math.PI / 2]]) { const f = pivot(g, dx, 3.0, dz); f.rotation.y = ry; box(f, 0.62, 0.62, 0.02, '#f8f4e8', 0, 0, 0); box(f, 0.05, 0.24, 0.03, '#2a2a2a', 0, 0.1, 0); box(f, 0.18, 0.04, 0.03, '#2a2a2a', 0.08, 0, 0); }
      box(g, 0.3, 0.3, 0.3, '#c9a227', 0, 3.55, 0); round(x, z, 0.3); }
    { const BT = [];
      for (const [ex, ez] of [[-16, 9.6], [-12, 16.4], [-1.0, 15.6]]) {
        const sx = -6.5, sy = 6.6, sz = 12.6, n = 14;
        for (let k = 1; k < n; k++) { const t = k / n, x = sx + (ex - sx) * t, z = sz + (ez - sz) * t, y = sy + (4.2 - sy) * t - Math.sin(t * Math.PI) * 0.8; BT.push([x, y - 0.18, z, 0.28, 0.3, 0.05, ['#c62828', '#f1c40f', '#3d7fd6', '#2e7d32', '#ffffff'][k % 5]]); }
        for (let k = 0; k < n * 3; k++) { const t = (k + 0.5) / (n * 3), x = sx + (ex - sx) * t, z = sz + (ez - sz) * t, y = sy + (4.2 - sy) * t - Math.sin(t * Math.PI) * 0.8; BT.push([x, y, z, Math.abs(ex - sx) / (n * 3) + 0.05, 0.02, Math.abs(ez - sz) / (n * 3) + 0.05, '#e8e0d0']); }
      }
      for (const b of BT) sb(...b); }
    // the bakery's little tables, and a round bed with a tree and benches on the east side of the square
    for (const z of [11.6, 14.6]) {
      const x = -10.4;
      sb(x, 0.72, z, 0.8, 0.06, 0.8, '#f3ead9'); sb(x, 0.36, z, 0.08, 0.72, 0.08, '#2b2f2e'); sb(x, 0.03, z, 0.4, 0.06, 0.4, '#2b2f2e');
      for (const dz of [-0.7, 0.7]) { sb(x, 0.42, z + dz, 0.42, 0.06, 0.42, '#7a5a3c'); sb(x, 0.66, z + dz + (dz > 0 ? 0.18 : -0.18), 0.42, 0.5, 0.06, '#7a5a3c'); }
      sb(x + 0.15, 0.8, z, 0.16, 0.12, 0.16, '#ffffff'); sb(x - 0.15, 0.78, z + 0.1, 0.24, 0.08, 0.2, '#d9a35b');
      solid(x - 0.5, z - 1.0, x + 0.5, z + 1.0);
    }
    { const x = 8.2, z = 13.6;
      for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; sb(x + Math.cos(a) * 1.7, 0.18, z + Math.sin(a) * 1.7, 0.6, 0.36, 0.6, '#bfb29b'); }
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) sb(x + i, 0.2, z + j, 1, 0.12, 1, '#6b5a45');
      for (let k = 0; k < 20; k++) { const a = r() * Math.PI * 2, d = 0.4 + r() * 1.0; sb(x + Math.cos(a) * d, 0.36, z + Math.sin(a) * d, 0.2, 0.2, 0.2, ['#e53950', '#ffd54f', '#ffffff', '#ba68c8', '#ff8a65'][k % 5]); }
      linden(x, z, 0.95);
      colliders.pop(); round(x, z, 2.0);
    }
    // the riverside garden south of the street
    { P_GARDEN: for (let i = 14; i < 18; i++) for (let j = 9; j < 17; j++) { const x = i + 0.5, z = j + 0.5; sb(x, 0.02, z, 1, 0.04, 1, hash2(x, z) < 0.5 ? '#8cc670' : '#86c16a'); } }
    linden(16.2, 11.0, 0.9); bench(15.6, 14.6, Math.PI / 2);
    // the night cat on the town wall by the gate square, puddles in the rain
    const cat = buildCritter('cat', '#3a3a3a');
    cat.position.set(-9.0, 2.65, 17.5); cat.rotation.y = 0; cat.visible = false; cat.userData.noBake = true;
    root.add(cat); q.cat = cat;
    q.puddles = pivot(root); q.puddles.userData.noBake = true;
    const PUD = waterize(new THREE.MeshLambertMaterial({ color: '#8fb3cf' }), 'puddle');
    for (let k = 0; k < 9; k++) {
      const x = (r() * 2 - 1) * 10, z = -13 + r() * 13;
      if (Math.hypot(x - F.x, z - F.z) < 3.5) continue;
      box(q.puddles, 0.9 + r() * 0.7, 0.02, 0.6 + r() * 0.5, PUD, x, 0.06, z);
    }
    q.puddles.visible = false;
    // ---------- the hidden courtyard ----------
    const CY = OT.CH;
    { const x = 7.4, z = -29.5; sb(x, CY + 0.4, z, 1.5, 0.8, 1.5, '#a99c86'); sb(x, CY + 0.82, z, 1.1, 0.04, 1.1, '#5fa9d8'); for (const dx of [-0.6, 0.6]) sb(x + dx, CY + 1.3, z, 0.12, 1.5, 0.12, '#6d4c41'); sb(x, CY + 2.1, z, 1.7, 0.2, 1.0, '#8a3f2e'); sb(x, CY + 1.65, z, 1.2, 0.08, 0.08, '#6d4c41'); sb(x + 0.2, CY + 1.4, z, 0.2, 0.25, 0.2, '#8d6e4c'); round(x, z, 0.85); }
    // washing on a line between the houses
    const wash = [];
    { sb(5.2, CY + 1.3, -26.0, 0.1, 2.6, 0.1, '#6d4c41'); sb(10.8, CY + 1.3, -26.0, 0.1, 2.6, 0.1, '#6d4c41'); sb(8, CY + 2.45, -26.0, 5.6, 0.03, 0.03, '#eeeeee');
      const g = pivot(root, 0, 0, 0); g.userData.noBake = true;
      [['#ef9a9a', 5.9], ['#90caf9', 6.8], ['#fff59d', 7.7], ['#a5d6a7', 8.7], ['#ce93d8', 9.7]].forEach(([c, x]) => { const p = pivot(g, x, CY + 2.44, -26.0); box(p, 0.6, 0.65, 0.04, c, 0, -0.33, 0); wash.push(p); });
      round(5.2, -26, 0.12); round(10.8, -26, 0.12); }
    for (const [x, z, c] of [[5.5, -24.2, '#e53950'], [5.5, -31.8, '#ffb74d'], [10.5, -32.2, '#f48fb1'], [10.4, -24.0, '#ba68c8']]) { sb(x, CY + 0.25, z, 0.55, 0.5, 0.55, '#b0623c'); sb(x, CY + 0.6, z, 0.4, 0.3, 0.4, '#5aa64a'); for (let k = 0; k < 3; k++) sb(x - 0.12 + k * 0.12, CY + 0.82, z, 0.12, 0.12, 0.12, c); round(x, z, 0.35); }
    // a lemon tree in a big pot, an old handcart, barrels
    { const x = 9.8, z = -30.6; sb(x, CY + 0.35, z, 0.8, 0.7, 0.8, '#b0623c'); sb(x, CY + 1.1, z, 0.14, 0.8, 0.14, '#6b4f36'); sb(x, CY + 1.8, z, 1.3, 0.9, 1.3, '#4f8f3c'); for (let k = 0; k < 6; k++) sb(x + (r() - 0.5) * 1.1, CY + 1.5 + r() * 0.8, z + (r() - 0.5) * 1.1, 0.16, 0.16, 0.16, '#f1d54a'); round(x, z, 0.5); }
    { const x = 6.2, z = -27.8, g = pivot(root, x, CY, z); g.rotation.y = 0.4; box(g, 1.4, 0.12, 0.9, '#8d6e4c', 0, 0.55, 0); for (const s of [-1, 1]) box(g, 1.4, 0.35, 0.06, '#7a5a3c', 0, 0.75, s * 0.42); box(g, 0.1, 0.6, 0.6, '#3b2a1e', -0.2, 0.32, 0.5); box(g, 0.1, 0.6, 0.6, '#3b2a1e', -0.2, 0.32, -0.5); box(g, 1.2, 0.06, 0.06, '#7a5a3c', 1.2, 0.45, 0.3); box(g, 1.2, 0.06, 0.06, '#7a5a3c', 1.2, 0.45, -0.3);
      for (let k = 0; k < 4; k++) box(g, 0.3, 0.3, 0.3, ['#c62828', '#ff8a65', '#ffd54f', '#5aa64a'][k], -0.4 + k * 0.28, 0.76, 0); round(x, z, 0.85); }
    for (const [x, z] of [[10.4, -28.4], [10.4, -27.6]]) { sb(x, CY + 0.4, z, 0.6, 0.8, 0.6, '#8d5a34'); sb(x, CY + 0.25, z, 0.64, 0.08, 0.64, '#5d4037'); sb(x, CY + 0.6, z, 0.64, 0.08, 0.64, '#5d4037'); }
    solid(10.0, -28.8, 10.9, -27.2);
    { const g = buildBench('wood'); g.position.set(8.2, CY, -32.3); g.userData.seat = 1; root.add(g); solid(7.4, -32.6, 9.0, -32.0, { seat: true }); const c2 = buildCritter('cat', '#e0a060'); c2.position.set(8.6, CY + 0.48, -32.35); c2.rotation.y = 0.9; root.add(c2); }
    box(root, 0.22, 0.26, 0.22, M.lamp, 5.2, CY + 2.2, -29.5);
    for (let k = 0; k < 40; k++) sb(11.06 + 0.05, CY + 0.3 + r() * 3.0, -33 + r() * 9.8, 0.08, 0.3, 0.3, r() < 0.5 ? '#4f8f3c' : '#5fa04a');
    // ---------- townspeople: a street musician, a painter at her easel, a fisherman on the quay ----------
    const folk = [];
    const person = (x, z, rot, shirt, hair, y = 0) => { const P = buildPlayer({ shirt, hair }); P.root.position.set(x, y, z); P.root.rotation.y = rot; P.root.userData.noBake = true; root.add(P.root); round(x, z, 0.35); return P; };
    { const P = person(8.8, -6.8, -Math.PI / 2, '#5c6bc0', '#3b2a1e'); const gt = pivot(P.root, 0.05, 1.0, 0.25); gt.rotation.z = 0.6; box(gt, 0.22, 0.5, 0.08, '#b5793a', 0, 0, 0); box(gt, 0.06, 0.5, 0.05, '#5d4037', 0, 0.45, 0);
      sb(8.2, 0.08, -6.2, 0.7, 0.16, 0.4, '#3b2a1e'); sb(8.2, 0.17, -6.2, 0.6, 0.03, 0.3, '#a3352a'); for (let k = 0; k < 4; k++) sb(8.0 + k * 0.12, 0.2, -6.2, 0.08, 0.02, 0.08, '#f1c40f');
      const note = emojiSprite('🎵', 0.36); note.position.set(8.8, 2.3, -6.8); root.add(note); folk.push({ P, kind: 'play', note }); round(8.2, -6.2, 0.3); }
    { const P = person(-25.4, -24.2, Math.PI, '#ef9a9a', '#d9a441', OT.UP); const g = pivot(root, -25.4, OT.UP, -25.2); g.rotation.y = Math.PI; box(g, 0.06, 1.4, 0.06, '#8d6e4c', -0.3, 0.7, 0.1); box(g, 0.06, 1.4, 0.06, '#8d6e4c', 0.3, 0.7, 0.1); box(g, 0.06, 1.5, 0.06, '#8d6e4c', 0, 0.75, -0.3); box(g, 0.8, 0.6, 0.04, '#f5f0e1', 0, 1.2, 0.12);
      box(g, 0.5, 0.2, 0.05, '#7fa7d8', 0, 1.35, 0.14); box(g, 0.3, 0.25, 0.05, '#e3d6bd', -0.1, 1.15, 0.14); box(g, 0.08, 0.35, 0.05, '#5f9e8a', 0.15, 1.2, 0.14);
      folk.push({ P, kind: 'paint' }); round(-25.4, -25.2, 0.4); }
    { const P = person(20.75, -1.4, Math.PI / 2, '#6b7a4a', '#5d4037', OT.QH); const rod = pivot(P.root, 0.2, 1.1, 0.3); rod.rotation.x = -0.9; box(rod, 0.04, 0.04, 2.4, '#7a5a3c', 0, 0, 1.1);
      sb(20.6, OT.QH + 0.18, -2.3, 0.36, 0.36, 0.36, '#4a6b8a'); sb(20.7, OT.QH + 0.22, -0.6, 0.5, 0.44, 0.4, '#a1785a');
      folk.push({ P, kind: 'fish', rod }); }
    // a post box on the street corner
    { const x = -12.5, z = -1.6; sb(x, 0.5, z, 0.1, 1.0, 0.1, '#2b2f2e'); sb(x, 1.25, z, 0.55, 0.6, 0.4, '#f2c200'); sb(x, 1.6, z, 0.6, 0.12, 0.45, '#e0b000'); sb(x, 1.32, z + 0.21, 0.3, 0.05, 0.02, '#2b2f2e'); round(x, z, 0.3); }
    // sparkles on the river
    const glints = [];
    { const g = pivot(root); g.userData.noBake = true; for (let k = 0; k < 26; k++) { const m = box(g, 0.5, 0.02, 0.08, '#ffffff', 0, OT.WATER + 0.02, 0); glints.push({ m, x: 22 + r() * 10.5, z: -40 + r() * 70, o: r() * 10 }); } }
    // ---------- sniff spots ----------
    const spotDefs = [[-7.8, -13.8, 'planter'], [12.2, -14.0, 'hydrant'], [-3.6, 1.0, 'lamppost'], [-24.5, -6, 'hydrant'], [-24.6, -14.6, 'planter'], [16.9, -17.8, 'lamppost'], [16.0, -8.8, 'hydrant'],
      [19.6, -27.6, 'planter'], [-1.6, 10.2, 'hydrant'], [10.2, 9.2, 'planter'], [-20.4, -25.6, 'lamppost'], [-10.0, -24.4, 'planter']];
    spotDefs.forEach(([x, z, look]) => { const s = addSpot(root, spots, colliders, x, z, 'sniff', spotLooks[look], look === 'lamppost' ? 0.2 : 0.4); s.group.position.y = gy(x, z); s.group.userData.noBake = true; });
    { const s = addSpot(root, spots, colliders, 7.2, -24.4, 'hidden:courtyard', spotLooks.planter, 0.4); s.group.position.y = CY; s.group.userData.noBake = true; }
    { const s = addSpot(root, spots, colliders, 20.6, 4.6, 'hidden:bridge', spotLooks.hydrant, 0.3); s.group.position.y = OT.QH; s.group.userData.noBake = true; }
    // ---------- the land beyond the walls: gardens and trees ----------
    for (let k = 0; k < 160; k++) {
      const x = -50 + r() * 100, z = -56 + r() * 86;
      if (otWater(x, z) || (x > -36 && x < 34 && z > -41 && z < 23) || Math.abs(z - RZ) < 3) continue;
      const y = 0; if (r() < 0.5) oakTree(root, x, y, z, r, 1.0 + r() * 0.4); else pineTree(root, x, y, z, r, 1.1 + r() * 0.3);
    }
    // ---------- one mesh for everything plain ----------
    boxBatch(root, SB); boxBatch(root, COB);
    bakeStatic(root);
    // ---------- what moves ----------
    const anim = (t) => {
      syncIMats();
      for (const f of folk) {
        if (f.kind === 'play') { f.P.armR.rotation.x = -0.6 + Math.sin(t * 9) * 0.35; f.P.armL.rotation.x = -0.9; f.note.position.y = 2.2 + ((t * 0.6) % 1) * 0.6; f.note.material.opacity = 1 - ((t * 0.6) % 1); }
        if (f.kind === 'paint') { f.P.armR.rotation.x = -1.1 + Math.sin(t * 2.2) * 0.25; }
        if (f.kind === 'fish') { f.rod.rotation.x = -0.9 + Math.sin(t * 0.8) * 0.06; }
      }
      glints.forEach((g) => { const f = (t * 0.25 + g.o) % 1; g.m.position.set(g.x, OT.WATER + 0.02, g.z + f * 3); g.m.visible = Math.sin(t * 3 + g.o * 7) > 0.3; });
      spouts.forEach((s, k) => { const a = (k / spouts.length) * Math.PI * 2, f = (t * 0.8 + (k % 4) * 0.25) % 1, rr = 0.5 + f * 1.3; s.position.set(F.x + Math.cos(a) * rr, 1.9 + Math.sin(f * Math.PI) * 0.4 - f * 1.4, F.z + Math.sin(a) * rr); });
      if (q.hallFlags) q.hallFlags.forEach((f, k) => { f.rotation.y = Math.sin(t * 2.4 + k) * 0.3; });
      wash.forEach((p, k) => { p.rotation.x = Math.sin(t * 1.6 + k * 0.9) * 0.18; });
      boats.forEach((b, k) => { b.position.y = OT.WATER + Math.sin(t * 1.2 + k * 2) * 0.04; b.rotation.z = Math.sin(t * 0.9 + k) * 0.03; });
      if (clockHands) { const d = new Date(); clockHands[0].rotation.z = -((d.getHours() % 12) + d.getMinutes() / 60) / 12 * Math.PI * 2; clockHands[1].rotation.z = -(d.getMinutes() / 60) * Math.PI * 2; }
    };
    // ---------- the neighbours' walk: round both squares, over both crossings ----------
    const LP = curvePts([[0, 12.6], [-6, 9.4], [-6, 5.3], [-6.4, 1.2], [-6.3, -4], [-6.4, -11.6], [0, -12.6], [7, -12.4], [10.6, -9], [9.8, -3.2], [8, 1.2], [8, 5.3], [7.6, 9.6], [4, 12.8]], true);
    const vendors = [cafeV, boutiqueV].filter(Boolean);
    const isWater = (x, z) => otWater(x, z) && !T.inside(x, z);
    const shore = (pos) => {
      const z = clamp(pos.z, OT.QUAY.z0 + 0.5, 2.5);
      const p = new V3(20.7, 0, z); p.center = new V3(22.4, 0, z);
      return p;
    };
    const secrets = [
      { id: 'courtyard', name: 'The hidden courtyard', rects: [{ x0: OT.COURT.x0, x1: OT.COURT.x1, z0: OT.COURT.z0, z1: OT.COURT.z1 }], hint: 'There’s an archway in the row by the town hall, with a lantern inside. My cat goes through it every evening and comes back smelling of lemons.' },
      { id: 'bridge', name: 'Under the old bridge', rects: [OT.UNDER], hint: 'The boatmen used to sit under the old stone bridge, out of the rain. There are steps down to the river somewhere along the promenade.' },
    ];
    return Object.assign({ colliders, spots, water, ponds: ponds.concat([{ x0: 22.6, x1: 30.6, z0: -26, z1: -2 }]), onPath: (x, z) => T.inside(x, z), loop: { x: 11, z0: -11, z1: 11, pts: LP }, vendors, q, noAutoSeats: true, clearance: true, isWater, shore, anim,
      lookout: { x0: -33, x1: -8, z0: -21.5, z1: -17 } }, shapeOut(T, roofs, { secrets }));
  }

  // ===================================================================
  // Old Town, rebuilt from a plan: terraces up a hill, streets with their own crossings and traffic lights,
  // shops you walk into, passages under the ground. Two plans while we choose (?town=a, ?town=b); the old
  // town stays the default until one is picked.
  // ===================================================================
  const TOWN_PLAN = (() => { try { const m = /[?&]town=(a|b|old)\b/.exec(location.search); if (m) return m[1]; } catch (e) { /* no url */ } return 'old'; })();
  const AMBER = new THREE.MeshLambertMaterial({ color: '#ffc94d', emissive: '#ffab00', emissiveIntensity: 0.9 });
  const TWR = (x0, z0, x1, z1) => ({ x0: Math.min(x0, x1), x1: Math.max(x0, x1), z0: Math.min(z0, z1), z1: Math.max(z0, z1) });
  // a row of townhouses along one side of a street: cut into houses of 4 to 7 cells, facing the street
  function townRow(x0, z0, x1, z1, face, seed, o = {}) {
    const r = mulberry32(seed), out = [];
    const along = face === 's' || face === 'n';
    const a0 = along ? x0 : z0, a1 = along ? x1 : z1;
    let a = a0, k = 0;
    while (a < a1 - 0.5) {
      let w = Math.round(4 + r() * 3);
      if (a1 - (a + w) < 4) w = a1 - a;
      const h = along ? { x0: a, x1: a + w, z0, z1 } : { x0, x1, z0: a, z1: a + w };
      out.push(Object.assign(h, { face, floors: o.floors ? o.floors[k % o.floors.length] : 2 + Math.round(r() * 1.4), k: seed % 40 + k * 3, timber: o.timber !== undefined ? o.timber : undefined }));
      a += w; k++;
    }
    return out;
  }

  function buildTownPlan(root, P) {
    const colliders = [], spots = [], ponds = [];
    const r = mulberry32(P.seed || 21);
    const SB = [];
    const sb = (x, y, z, w, hh, d, col) => SB.push([x, y, z, w, hh, d, col]);
    const solid = (x0, z0, x1, z1, extra) => colliders.push(Object.assign(TWR(x0, z0, x1, z1), extra || {}));
    const round = (x, z, rr) => colliders.push({ x, z, r: rr });
    const q = { crossings: [], crosswalks: [], cars: [], pigeons: [], puddles: null, cat: null, plaza: P.plaza, red: [], green: [], streets: [] };
    const roofs = [];
    const inRr = (a, x, z) => x > a.x0 && x < a.x1 && z > a.z0 && z < a.z1;
    const B = P.bounds;
    // ---------- what is where ----------
    const houses = (P.houses || []).flat();
    const bigs = P.bigs || [];
    const shops = P.shops || [];
    const blockedRects = houses.concat(bigs.map((b) => b.rect)).concat(P.solidAreas || []);
    const passages = (P.passages || []).concat(houses.filter((h) => h.archRect).map((h) => h.archRect));
    const waterAt = (x, z) => { for (const w of P.water || []) if (inRr(w.rect, x, z)) return w.level; return null; };
    const deckAt = (x, z) => (P.decks || []).some((d) => inRr(d, x, z));
    const outlineIn = (x, z) => (P.insideFn ? P.insideFn(x, z) : P.outline ? inPoly(P.outline, x, z) : inRr(B, x, z));
    const cellWalk = (i, j) => {
      const x = i + 0.5, z = j + 0.5;
      if (!outlineIn(x, z)) return false;
      if (waterAt(x, z) !== null && !deckAt(x, z)) return false;
      if (shops.some((s) => inRr(s, x, z))) return true;
      if (passages.some((p) => inRr(p, x, z))) return true;
      if (blockedRects.some((b) => inRr(b, x, z))) return false;
      return true;
    };
    // ---------- the ground: terraces, stairs and ramps, and the passages under the ground ----------
    const areas = [];
    for (const lv of P.levels || []) areas.push(Object.assign({ kind: 'flat' }, lv.rect ? { rect: lv.rect } : { poly: lv.poly }, { h: lv.h }));
    for (const s of P.stairs || []) areas.push({ kind: 'stairs', rect: s.rect, axis: s.axis, h0: s.h0, h1: s.h1, n: s.n || Math.max(2, Math.round(Math.abs(s.h1 - s.h0) / 0.25)) });
    for (const s of P.ramps || []) areas.push({ kind: 'ramp', rect: s.rect, axis: s.axis, h0: s.h0, h1: s.h1 });
    const tunnels = P.tunnels || [];
    const tunAt = (x, z) => tunnels.find((t) => t.rects.some((rc) => inRr(rc, x, z))) || null;
    if (tunnels.length) areas.push({ kind: 'fn', under: true, f: (i, j) => { const t = tunAt(i + 0.5, j + 0.5); return t ? (t.floorAt ? t.floorAt(i + 0.5, j + 0.5) : t.floor) : undefined; } });
    const roofDefs = tunnels.map((t) => ({ id: t.id, zone: [], under: t.rects, ceil: t.ceil || 1.9 }));
    const T = terrain({
      walk: [[[B.x0, B.z0], [B.x1, B.z0], [B.x1, B.z1], [B.x0, B.z1]]],
      cellFn: cellWalk,
      areas,
      roofs: roofDefs,
    });
    curT = T;
    const gy = (x, z) => T.height(x, z);
    const gyUp = (x, z) => T.upper(x, z);
    const lvAt = (x, z) => { let h = 0; for (const lv of P.levels || []) if (lv.rect ? inRr(lv.rect, x, z) : inPoly(lv.poly, x, z)) h = lv.h; return h; };
    // streets: the road itself, the pavement either side
    const streets = (P.streets || []).map((s) => {
      const hw = s.lanes >= 4 ? 3.8 : s.lanes === 2 ? 1.75 : 1.3;
      return Object.assign({ hw, h: s.h !== undefined ? s.h : 0, ext: s.ext !== undefined ? s.ext : 40 }, s);
    });
    const onRoad = (x, z) => streets.find((s) => (s.axis === 'x' ? Math.abs(z - s.c) < s.hw && x > s.a0 - s.ext && x < s.a1 + s.ext : Math.abs(x - s.c) < s.hw && z > s.a0 - s.ext && z < s.a1 + s.ext)) || null;
    const nearRoad = (x, z, m) => streets.find((s) => (s.axis === 'x' ? Math.abs(z - s.c) < s.hw + m && x > s.a0 - 1 && x < s.a1 + 1 : Math.abs(x - s.c) < s.hw + m && z > s.a0 - 1 && z < s.a1 + 1)) || null;
    const crossDefs = (P.crossings || []).map((c) => Object.assign({}, c, { S: streets.find((s) => s.id === c.street) }));
    const onCross = (x, z) => crossDefs.find((c) => (c.S.axis === 'x' ? Math.abs(x - c.at) < (c.w || 3) / 2 && Math.abs(z - c.S.c) < c.S.hw : Math.abs(z - c.at) < (c.w || 3) / 2 && Math.abs(x - c.S.c) < c.S.hw)) || null;
    const kindAt = (x, z) => {
      const s = shops.find((sh) => inRr(sh, x, z));
      if (s) return s.floor || 'boards';
      if (onRoad(x, z)) return 'road';
      if (nearRoad(x, z, 1.6)) return 'walk';
      if (P.kindAt) { const v = P.kindAt(x, z); if (v) return v; }
      return 'cobble';
    };
    const PAL = {
      cobble: ['#c9bba2', '#bfb197', '#d2c5ad'], cobbleDark: ['#a99c88', '#9f927e', '#b2a691'], walk: ['#cfcac0', '#c7c2b7', '#d6d1c7'],
      road: ['#5d6066', '#585b61', '#62656b'], quay: ['#b3aa9b', '#aaa192', '#bab2a4'], slab: ['#d4ccbd', '#cbc3b3', '#dbd4c6'],
      brick: ['#b9775a', '#b06f53', '#c07f62'], gravel: ['#d9cdb0', '#d2c6a8', '#e0d5ba'], grass: ['#8cc670', '#86c16a', '#93cb77'],
      boards: ['#b98a5e', '#b08256', '#c29266'], tiles: ['#efe6d6', '#3f4a52', '#efe6d6'], vault: ['#8e8576', '#857c6d', '#978e7f'], garden: ['#7fbf5e', '#78b857', '#86c565'],
    };
    const tone = (x, z, hh) => {
      const k = tunAt(x, z) && hh < gyUp(x, z) - 0.5 ? 'vault' : kindAt(x, z), A = PAL[k] || PAL.cobble, j = hash2(x, z);
      if (k === 'tiles') return ((Math.floor(x) + Math.floor(z)) & 1) ? '#efe6d6' : '#c94f45';
      if (k === 'brick') return ((Math.floor(x) + Math.floor(z)) & 1) ? A[0] : A[2];
      if (P.tone) { const v = P.tone(x, z, k, hh); if (v) return v; }
      return A[j < 0.34 ? 0 : j < 0.67 ? 1 : 2];
    };
    const roofsT = drawTerrain(root, T, {
      topA: '#c9bba2', topB: '#bfb197', topC: '#d2c5ad', side: '#a89c86', rock: '#9c9080', stair: '#c4b9a6', stairSide: '#a99e8b',
      outside: '#9fbf86', outer: { h: 0, b: '#97b97e', rock: '#9c9080', margin: 16 }, tone,
      hole: (x, z) => { const w = waterAt(x, z); return w === null || deckAt(x, z) ? null : w - 0.7; },
      sideFor: (hh, low, x, z) => {
        if (tunAt(x, z)) return hash2(x, z) < 0.5 ? '#8a8072' : '#82796b';
        // retaining walls: big dressed stones in courses
        const course = Math.floor((hh - low) * 1.6) & 1;
        return low < -1.5 ? (hash2(x, z) < 0.5 ? '#9a8f80' : '#91877a') : hash2(x, z * 1.3) < 0.5 ? (course ? '#bfb196' : '#b3a690') : (course ? '#b4a68b' : '#a99c86');
      },
    });
    roofsT.forEach((rf) => { rf.fadeTo = 0.05; rf.below = true; roofs.push(rf); });
    // cobbles on the cobbled cells, boards in the shops
    const COB = [];
    const pr = mulberry32(5);
    for (let i = B.x0; i < B.x1; i++) for (let j = B.z0; j < B.z1; j++) {
      const x = i + 0.5, z = j + 0.5;
      if (!T.inside(x, z) || T.sloped(x, z)) continue;
      const k = kindAt(x, z), hh = gy(x, z);
      if (k === 'boards') { for (let s = 0; s < 3; s++) COB.push([x, hh + 0.01, z - 0.33 + s * 0.33, 0.98, 0.02, 0.3, shade(tone(x, z, hh), 0.95 + pr() * 0.1)]); continue; }
      if (k !== 'cobble' && k !== 'cobbleDark' && k !== 'brick' && k !== 'vault') continue;
      const base = tone(x, z, hh);
      for (const [dx, dz] of [[-0.25, -0.25], [0.25, -0.25], [-0.25, 0.25], [0.25, 0.25]]) {
        const s = k === 'brick' ? [0.46, 0.2] : [0.42 + pr() * 0.04, 0.42 + pr() * 0.04];
        COB.push([x + dx + (pr() - 0.5) * 0.04, hh + 0.012, z + dz + (pr() - 0.5) * 0.04, k === 'brick' ? ((Math.floor(z * 2) & 1) ? s[0] : s[1]) : s[0], 0.03, k === 'brick' ? ((Math.floor(z * 2) & 1) ? s[1] : s[0]) : s[1], shade(base, 0.94 + pr() * 0.14)]);
      }
    }
    // ---------- water: the river (and canals), with walls down to it ----------
    const WMAT = waterize(new THREE.MeshLambertMaterial({ color: '#8fc4e6', emissive: '#0b2a44', emissiveIntensity: 0.3 }), 'flow', P.flow || [0.45, 0]);
    const WL = [];
    for (const w of P.water || []) {
      const rc = w.rect;
      for (let i = Math.floor(rc.x0); i < rc.x1; i++) for (let j = Math.floor(rc.z0); j < rc.z1; j++) {
        const x = i + 0.5, z = j + 0.5;
        if (T.inside(x, z)) continue;
        const edge = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => waterAt(x + a, z + b) === null);
        WL.push([x, w.level - 0.05, z, 1, 0.1, 1, edge ? '#b9dcf2' : hash2(x, z) < 0.5 ? '#ffffff' : '#eef6fb']);
        sb(x, w.level - 0.7, z, 1, 0.1, 1, '#5f6a5c');
        // a stone wall where the water meets land outside the town
        if (!outlineIn(x, z)) for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (waterAt(x + a, z + b) === null && !T.inside(x + a, z + b) && !outlineIn(x + a, z + b)) sb(x + a, (w.level - 0.7) / 2, z + b, 1, Math.abs(w.level - 0.7) + 0.02, 1, hash2(x + a, z + b) < 0.5 ? '#a99e8b' : '#9f947f');
      }
    }
    boxBatch(root, WL, WMAT);
    const glints = [];
    { const g = pivot(root); g.userData.noBake = true;
      for (const w of P.water || []) { const rc = w.rect, n = Math.min(30, Math.round(((rc.x1 - rc.x0) * (rc.z1 - rc.z0)) / 30)); for (let k = 0; k < n; k++) { const m = box(g, 0.5, 0.02, 0.08, '#ffffff', 0, w.level + 0.02, 0); glints.push({ m, x: rc.x0 + r() * (rc.x1 - rc.x0), z: rc.z0 + r() * (rc.z1 - rc.z0), o: r() * 10, y: w.level, ax: w.flowAxis || 'x' }); } } }

    // ---------- buildings ----------
    const CD = new V3(0.42, 1.15, 1).normalize();
    const hides = (x0, x1, z0, z1, top) => {
      const out = [];
      for (let x = Math.floor(x0 - 0.37 * top) - 1.5; x < x1 + 1; x += 1) for (let z = Math.floor(z0 - 0.9 * top) - 1.5; z < z0 + 1; z += 1) {
        if (!T.inside(x, z)) continue;
        let hit = false;
        for (let t = 0; t < 24 && !hit; t += 0.25) { const px = x + CD.x * t, py = gy(x, z) + 0.9 + CD.y * t, pz = z + CD.z * t; if (py > top) break; if (px > x0 && px < x1 && pz > z0 && pz < z1) hit = true; }
        if (hit) out.push({ x0: x - 0.5, x1: x + 0.5, z0: z - 0.5, z1: z + 0.5 });
      }
      return out;
    };
    const occ = (Bg, x0, x1, z0, z1, H, y0 = 0, extra = []) => {
      const res = bakeGroup(Bg);
      const test = hides(x0, x1, z0, z1, y0 + H).concat(extra);
      const sprites = []; Bg.traverse((o) => { if (o.isSprite) sprites.push(o); });
      if (test.length) roofs.push({ id: 'occ', occ: true, squash: Bg, fadeTo: 0, test, mats: [], hide: res.hide.concat(sprites) });
      return res;
    };
    // a house stands at the height of the street in front of it
    const frontY = (h) => {
      const cx = (h.x0 + h.x1) / 2, cz = (h.z0 + h.z1) / 2;
      const [x, z] = { s: [cx, h.z1 + 0.6], n: [cx, h.z0 - 0.6], e: [h.x1 + 0.6, cz], w: [h.x0 - 0.6, cz] }[h.face];
      return h.y !== undefined ? h.y : T.inside(x, z) ? gy(x, z) : lvAt(cx, cz);
    };
    for (const h of houses) {
      h.y = frontY(h);
      const Bh = townHouse(root, h);
      const extra = [];
      if (h.archRect) {
        // an archway right through the ground floor: dark inside, a lantern, and the house folds away while you are in it
        const A = h.archRect, ar = pivot(Bh.g, -Bh.g.position.x, -Bh.g.position.y, -Bh.g.position.z);
        for (const zz of [A.z1 + 0.04, A.z0 - 0.04]) { box(ar, A.x1 - A.x0 - 0.1, 2.6, 0.12, '#3b302a', (A.x0 + A.x1) / 2, h.y + 1.4, zz); box(ar, 0.4, 0.3, 0.14, '#3b302a', A.x0 + 0.15, h.y + 2.75, zz); box(ar, 0.4, 0.3, 0.14, '#3b302a', A.x1 - 0.15, h.y + 2.75, zz); }
        box(ar, 0.22, 0.26, 0.22, M.lamp, (A.x0 + A.x1) / 2, h.y + 2.35, A.z1 + 0.3);
        for (let k = 0; k < 5; k++) box(ar, 0.25, 0.25, 0.04, '#e8d9b5', A.x0 + 0.3 + k * 0.35, h.y + 3.0, A.z1 + 0.08);
        extra.push({ x0: A.x0 - 0.6, x1: A.x1 + 0.6, z0: A.z0 - 0.4, z1: A.z1 + 0.4 });
      }
      occ(Bh.g, h.x0, h.x1, h.z0, h.z1, Bh.H, h.y, extra);
    }
    // the big buildings come from the kit, below
    // ---------- streets: asphalt, kerbs, lanes, crossings with their own lights ----------
    for (const s of streets) {
      const ax = s.axis === 'x', y = s.h;
      const from = s.a0 - s.ext, to = s.a1 + s.ext, len = to - from, mid = (from + to) / 2;
      const put = (a, o, w, hh, d, col, yy = y) => (ax ? sb(a, yy, s.c + o, w, hh, d, col) : sb(s.c + o, yy, a, d, hh, w, col));
      // the road beyond the town (drawn on the land outside)
      for (const [a0, a1] of [[from, s.a0], [s.a1, to]]) put((a0 + a1) / 2, 0, a1 - a0, 0.04, s.hw * 2, '#5d6066', y + 0.02);
      // kerbs, centre line or median, lane lines
      for (const o of [-s.hw, s.hw]) put(mid, o, len, 0.12, 0.14, '#9e9a92', y + 0.06);
      const gaps = crossDefs.filter((c) => c.S === s).map((c) => [c.at - (c.w || 3) / 2 - 0.3, c.at + (c.w || 3) / 2 + 0.3]);
      const inGap = (a) => gaps.some(([g0, g1]) => a > g0 && a < g1);
      if (s.lanes >= 4) {
        // a planted median strip, cut at the crossings
        for (let a = from; a < to; a += 1) if (!inGap(a + 0.5)) { put(a + 0.5, 0, 1, 0.16, 0.7, '#a9a397', y + 0.08); put(a + 0.5, 0, 1, 0.06, 0.5, '#6fae58', y + 0.18); }
        for (const o of [-1.9, 1.9]) for (let a = from; a < to; a += 2.4) if (!inGap(a)) put(a, o, 1.1, 0.03, 0.1, '#f2efe6', y + 0.025);
      } else if (s.lanes === 2) {
        for (let a = from; a < to; a += 2.4) if (!inGap(a)) put(a, 0, 1.1, 0.03, 0.1, '#f2efe6', y + 0.025);
      } else {
        for (let a = from; a < to; a += 3) if (!inGap(a)) put(a, 0, 0.6, 0.03, 0.4, '#f2efe6', y + 0.025);
      }
      if (s.tram) for (const o of s.tramAt || [-2.85]) for (const d of [-0.36, 0.36]) put(mid, o + d, len, 0.03, 0.06, '#8d9096', y + 0.03);
      // the road is solid (you cross at the crossings)
      let a = s.a0 - 1;
      const cuts = gaps.map(([g0, g1]) => [g0 + 0.3, g1 - 0.3]).sort((p, q2) => p[0] - q2[0]);
      for (const [g0, g1] of cuts) { if (g0 > a) (ax ? solid(a, s.c - s.hw, g0, s.c + s.hw) : solid(s.c - s.hw, a, s.c + s.hw, g0)); a = g1; }
      if (s.a1 + 1 > a) (ax ? solid(a, s.c - s.hw, s.a1 + 1, s.c + s.hw) : solid(s.c - s.hw, a, s.c + s.hw, s.a1 + 1));
      q.streets.push({ id: s.id, axis: s.axis, c: s.c, hw: s.hw, h: s.h, a0: from, a1: to });
    }
    // traffic lights: a pole, a dark head, lamps that light up. Pedestrian lights show a red or green figure
    const lightPole = (x, y, z, ry, kind) => {
      const g = pivot(root, x, y, z); g.rotation.y = ry; g.userData.noBake = true;
      box(g, 0.3, 0.1, 0.3, '#37474f', 0, 0.05, 0); box(g, 0.12, 2.3, 0.12, '#37474f', 0, 1.15, 0);
      const L = {};
      if (kind === 'car') {
        box(g, 0.36, 0.98, 0.26, '#263238', 0, 2.6, 0); box(g, 0.44, 1.06, 0.06, '#1c2529', 0, 2.6, -0.14);
        L.r = box(g, 0.22, 0.22, 0.06, M.lightOff, 0, 2.9, 0.13); L.a = box(g, 0.22, 0.22, 0.06, M.lightOff, 0, 2.6, 0.13); L.g = box(g, 0.22, 0.22, 0.06, M.lightOff, 0, 2.3, 0.13);
        for (const yy of [2.9, 2.6, 2.3]) box(g, 0.26, 0.05, 0.12, '#263238', 0, yy + 0.13, 0.17);
      } else {
        box(g, 0.32, 0.72, 0.26, '#263238', 0, 2.3, 0);
        // a little figure on each lamp: standing on red, walking on green (on both faces)
        L.r = []; L.g = [];
        for (const f of [1, -1]) {
          L.r.push(box(g, 0.22, 0.26, 0.04, M.lightOff, 0, 2.5, f * 0.14)); L.g.push(box(g, 0.22, 0.26, 0.04, M.lightOff, 0, 2.12, f * 0.14));
          box(g, 0.04, 0.12, 0.02, '#1c2529', 0, 2.47, f * 0.165); box(g, 0.06, 0.05, 0.02, '#1c2529', 0, 2.57, f * 0.165);
          const lg = box(g, 0.035, 0.11, 0.02, '#1c2529', -0.03, 2.08, f * 0.165); lg.rotation.z = 0.35; const lg2 = box(g, 0.035, 0.11, 0.02, '#1c2529', 0.03, 2.08, f * 0.165); lg2.rotation.z = -0.35; box(g, 0.05, 0.05, 0.02, '#1c2529', 0, 2.2, f * 0.165);
        }
        box(g, 0.2, 0.26, 0.12, '#ffd54f', 0, 1.25, 0.1);
      }
      round(x, z, 0.16);
      return L;
    };
    crossDefs.forEach((c, ci) => {
      const s = c.S, ax = s.axis === 'x', w = c.w || 3, y = s.h;
      const n = Math.max(4, Math.round((s.hw * 2) / 0.5));
      // zebra stripes across the road
      for (let k = 0; k < n; k++) { const o = -s.hw + 0.28 + k * ((s.hw * 2 - 0.56) / (n - 1)); if (Math.abs(o) < 0.4 && s.lanes >= 4) continue; ax ? sb(c.at, y + 0.028, s.c + o, w - 0.2, 0.03, 0.24, '#f5f3ec') : sb(s.c + o, y + 0.028, c.at, 0.24, 0.03, w - 0.2, '#f5f3ec'); }
      if (s.lanes >= 4) ax ? sb(c.at, y + 0.03, s.c, w, 0.05, 0.7, '#cfc9bd') : sb(s.c, y + 0.03, c.at, 0.7, 0.05, w, '#cfc9bd');
      // stop lines
      for (const sgn of [-1, 1]) ax ? sb(c.at - sgn * (w / 2 + 0.55), y + 0.028, s.c + sgn * s.hw / 2, 0.16, 0.03, s.hw - 0.3, '#f5f3ec') : sb(s.c - sgn * s.hw / 2, y + 0.028, c.at - sgn * (w / 2 + 0.55), s.hw - 0.3, 0.03, 0.16, '#f5f3ec');
      const cw = ax ? { x0: c.at - w / 2, x1: c.at + w / 2, z0: s.c - s.hw, z1: s.c + s.hw, cx: c.at, cz: s.c } : { x0: s.c - s.hw, x1: s.c + s.hw, z0: c.at - w / 2, z1: c.at + w / 2, cx: s.c, cz: c.at };
      const peds = [], cars = [];
      // pedestrian lights on both kerbs, facing across; car lights before the crossing, on the right of each way in
      const off = s.hw + 0.55;
      if (ax) {
        peds.push(lightPole(c.at - w / 2 - 0.35, y, s.c - off, 0, 'ped'), lightPole(c.at + w / 2 + 0.35, y, s.c + off, 0, 'ped'));
        cars.push(lightPole(c.at - w / 2 - 1.4, y, s.c + off, -Math.PI / 2, 'car'));
        if (!s.oneWay || s.lanes > 1) cars.push(lightPole(c.at + w / 2 + 1.4, y, s.c - off, Math.PI / 2, 'car'));
      } else {
        peds.push(lightPole(s.c - off, y, c.at - w / 2 - 0.35, Math.PI / 2, 'ped'), lightPole(s.c + off, y, c.at + w / 2 + 0.35, Math.PI / 2, 'ped'));
        cars.push(lightPole(s.c - off, y, c.at - w / 2 - 1.4, 0, 'car'));
        if (!s.oneWay || s.lanes > 1) cars.push(lightPole(s.c + off, y, c.at + w / 2 + 1.4, Math.PI, 'car'));
      }
      for (const L of peds) { q.red.push(...L.r); q.green.push(...L.g); }
      // bollards at the kerb either side
      for (const sgn of [-1, 1]) for (const e of [-1, 1]) ax ? sb(c.at + e * (w / 2 - 0.05), y + 0.3, s.c + sgn * (s.hw + 0.3), 0.16, 0.6, 0.16, '#3d4a52') : sb(s.c + sgn * (s.hw + 0.3), y + 0.3, c.at + e * (w / 2 - 0.05), 0.16, 0.6, 0.16, '#3d4a52');
      // its rhythm: wide roads give walkers longer, and cars too; each crossing starts at its own point in the cycle
      const lanes = s.lanes;
      const t = { walk: c.walk || 3 + lanes * 1.6 + w * 0.3, flash: 2, clear: 1, drive: c.drive || 4 + lanes * 1.6, amber: 1.6 };
      const X = Object.assign(cw, { id: c.id || 'x' + ci, street: s.id, axis: s.axis, lanes, w, t, phase: c.phase !== undefined ? c.phase : (ci * 0.37) % 1, peds, cars, y, name: c.name });
      X.show = (state, blink) => {
        const pg = state === 'walk' || (state === 'flash' && blink);
        for (const L of peds) { L.r.forEach((m) => { m.material = pg ? M.lightOff : M.redOn; }); L.g.forEach((m) => { m.material = pg ? M.greenOn : M.lightOff; }); }
        for (const L of cars) { L.r.material = state === 'drive' || state === 'amber' ? M.lightOff : M.redOn; L.a.material = state === 'amber' ? AMBER : M.lightOff; L.g.material = state === 'drive' ? M.greenOn : M.lightOff; }
      };
      X.show('drive', false);
      q.crossings.push(X);
      q.crosswalks.push(X);
    });
    // the street that a crossing belongs to keeps its cars: lanes, drivers that stop at red and queue
    q.setPed = () => {};
    for (const s of streets) {
      const lanes = s.lanes >= 4 ? [[-2.85, -1], [-1.15, -1], [1.15, 1], [2.85, 1]] : s.lanes === 2 ? [[-0.85, -1], [0.85, 1]] : [[0, s.oneWay || 1]];
      // right-hand traffic: along x, eastbound keeps to +z; along z, southbound keeps to -x
      const L2 = lanes.map(([o, d]) => [s.axis === 'x' ? o : -o, d]);
      const cols = ['#e53935', '#1e88e5', '#fdd835', '#43a047', '#fb8c00', '#8e24aa', '#ffffff', '#5d4037'];
      L2.forEach(([o, d], li) => {
        const n = s.lanes >= 4 ? 2 : 2;
        for (let k = 0; k < n; k++) {
          if (s.tram && li === 0 && k === 0) continue;
          const car = buildCritter('car', cols[(li * 3 + k * 5 + s.c) & 7]);
          car.userData.noBake = true;
          root.add(car);
          q.cars.push({ g: car, axis: s.axis, c: s.c + o, dir: d, a: s.a0 + r() * (s.a1 - s.a0), speed: 2.6 + r() * 1.6, len: 0.9, street: s.id, y: s.h, lo: s.a0 - s.ext, hi: s.a1 + s.ext });
        }
      });
      if (s.tram) { // the tram: cream and red, with a pantograph
        const g = pivot(root); g.userData.noBake = true;
        box(g, 4.4, 0.3, 1.0, '#3a3a3a', 0, 0.25, 0); box(g, 4.4, 1.0, 1.0, '#c62828', 0, 0.9, 0); box(g, 4.4, 0.55, 1.0, '#f3ead6', 0, 1.65, 0); box(g, 4.2, 0.12, 0.9, '#9e9e9e', 0, 2.0, 0);
        for (let k = 0; k < 6; k++) box(g, 0.5, 0.4, 1.02, M.window, -1.75 + k * 0.7, 1.65, 0);
        box(g, 0.06, 0.5, 0.86, M.window, 2.2, 1.6, 0); box(g, 0.06, 0.5, 0.86, M.window, -2.2, 1.6, 0);
        box(g, 0.06, 0.12, 0.2, M.lamp, 2.22, 0.8, 0.3); box(g, 0.06, 0.12, 0.2, M.lamp, 2.22, 0.8, -0.3);
        const pa = box(g, 0.05, 0.8, 0.05, '#424242', 0.4, 2.35, 0); pa.rotation.z = 0.6; const pb = box(g, 0.05, 0.8, 0.05, '#424242', 0.1, 2.35, 0); pb.rotation.z = -0.6;
        box(g, 0.6, 0.04, 0.3, '#424242', 0.25, 2.68, 0);
        const st = textSprite('🚋 4 Old Town', 0.28); st.position.set(1.6, 2.3, 0); g.add(st);
        const [o, d] = L2[0];
        q.cars.push({ g, axis: s.axis, c: s.c + o, dir: d, a: (s.a0 + s.a1) / 2, speed: 2.2, len: 2.3, tram: true, street: s.id, y: s.h, lo: s.a0 - s.ext, hi: s.a1 + s.ext });
        // overhead wire
        for (let a = s.a0; a < s.a1; a += 8) { if (crossDefs.some((c) => c.S === s && Math.abs(a - c.at) < 3)) continue; const side = s.c + (s.axis === 'x' ? -1 : 1) * (s.hw + 0.5); if (s.axis === 'x') { sb(a, s.h + 1.8, side, 0.1, 3.6, 0.1, '#4a4a4a'); sb(a, s.h + 3.55, (side + s.c + o) / 2, 0.06, 0.06, Math.abs(side - s.c - o), '#4a4a4a'); round(a, side, 0.12); } }
        if (s.axis === 'x') sb((s.a0 + s.a1) / 2, s.h + 3.5, s.c + o, s.a1 - s.a0 + s.ext * 2, 0.03, 0.03, '#3a3a3a');
      }
    }
    q.cars.forEach((c) => { c.g.position.set(c.axis === 'x' ? c.a : c.c, c.y, c.axis === 'x' ? c.c : c.a); c.g.rotation.y = c.axis === 'x' ? (c.dir > 0 ? 0 : Math.PI) : (c.dir > 0 ? -Math.PI / 2 : Math.PI / 2); });

    // ---------- the kit: things a plan puts where it wants them ----------
    const K = { root, sb, solid, round, gy, gyUp, T, r, q, colliders, spots, roofs, occ, ponds };
    const bench = (x, z, rot, style = 'dark', y) => {
      const g = buildBench(style); g.position.set(x, y !== undefined ? y : gy(x, z), z); g.rotation.y = rot; g.userData.seat = 1; root.add(g);
      const c = Math.abs(Math.cos(rot)), s = Math.abs(Math.sin(rot));
      if (c > 0.95 || s > 0.95) { const ax2 = c > 0.5 ? 0.82 : 0.3, az = c > 0.5 ? 0.3 : 0.82; solid(x - ax2, z - az, x + ax2, z + az, { seat: true }); }
      else colliders.push({ x, z, r: 0.72, seat: true });
    };
    const linden = (x, z, s = 1) => {
      const y = gy(x, z);
      sb(x, y + 0.02, z, 1.4, 0.04, 1.4, '#3d3d3d'); sb(x, y + 0.03, z, 1.0, 0.04, 1.0, '#6b5a45');
      const g = pivot(root, x, y, z);
      box(g, 0.32 * s, 2.0 * s, 0.32 * s, '#6b4f36', 0, 1.0 * s, 0);
      box(g, 2.4 * s, 1.1 * s, 2.4 * s, '#5a9a48', 0, 2.4 * s, 0); box(g, 1.9 * s, 0.9 * s, 1.9 * s, '#6aac56', 0.15 * s, 3.2 * s, -0.1 * s); box(g, 1.2 * s, 0.7 * s, 1.2 * s, '#79b962', -0.1 * s, 3.8 * s, 0.1 * s); box(g, 1.0 * s, 0.7 * s, 1.0 * s, '#5a9a48', 1.0 * s, 2.7 * s, 0.6 * s);
      round(x, z, 0.3);
    };
    const townLamp = (x, z, y) => {
      y = y !== undefined ? y : gy(x, z);
      const g = pivot(root, x, y, z);
      box(g, 0.34, 0.25, 0.34, '#2b2f2e', 0, 0.12, 0); box(g, 0.12, 2.6, 0.12, '#2b2f2e', 0, 1.4, 0); box(g, 0.9, 0.08, 0.08, '#2b2f2e', 0, 2.55, 0);
      for (const s of [-1, 1]) { box(g, 0.28, 0.34, 0.28, M.lamp, s * 0.42, 2.35, 0); box(g, 0.36, 0.08, 0.36, '#2b2f2e', s * 0.42, 2.56, 0); }
      box(g, 0.16, 0.2, 0.16, '#2b2f2e', 0, 2.75, 0);
      round(x, z, 0.2);
    };
    const tub = (x, z) => { const y = gy(x, z); sb(x, y + 0.3, z, 0.9, 0.6, 0.9, '#8d7b68'); sb(x, y + 0.62, z, 0.8, 0.06, 0.8, '#5d4037'); for (let k = 0; k < 6; k++) sb(x + (r() - 0.5) * 0.6, y + 0.78, z + (r() - 0.5) * 0.6, 0.2, 0.2, 0.2, ['#e53950', '#ffd54f', '#ba68c8', '#ffffff'][k % 4]); sb(x, y + 0.85, z, 0.4, 0.3, 0.4, '#5aa64a'); round(x, z, 0.55); };
    const bikeRack = (x, z) => { const y = gy(x, z); for (let k = 0; k < 4; k++) sb(x + k * 0.5, y + 0.35, z, 0.05, 0.7, 0.6, '#9e9e9e'); sb(x + 0.75, y + 0.68, z, 1.6, 0.05, 0.05, '#9e9e9e');
      for (const [dx, c] of [[0.25, '#c62828'], [1.25, '#1e88e5']]) { const b = pivot(root, x + dx, y, z); b.rotation.y = Math.PI / 2; box(b, 1.2, 0.05, 0.05, c, 0, 0.55, 0); box(b, 0.05, 0.5, 0.5, '#2b2b2b', -0.5, 0.3, 0); box(b, 0.05, 0.5, 0.5, '#2b2b2b', 0.5, 0.3, 0); box(b, 0.05, 0.3, 0.05, c, 0.4, 0.75, 0); box(b, 0.3, 0.05, 0.06, '#2b2b2b', 0.4, 0.9, 0); }
      solid(x - 0.2, z - 0.45, x + 1.7, z + 0.45); };
    const posterColumn = (x, z) => { const y = gy(x, z); sb(x, y + 1.3, z, 1.0, 2.6, 1.0, '#2e5d43'); sb(x, y + 1.3, z, 1.1, 2.2, 0.8, '#f5f0e1'); sb(x, y + 1.3, z, 0.8, 2.2, 1.1, '#f5f0e1');
      [['#e53950', 0.6, 1.9], ['#3d7fd6', -0.6, 1.0], ['#f1c40f', 0.6, 0.9]].forEach(([c, dz, yy]) => sb(x - 0.56, y + yy, z + dz * 0.4, 0.02, 0.7, 0.45, c));
      sb(x, y + 2.75, z, 1.2, 0.3, 1.2, '#2e5d43'); sb(x, y + 3.0, z, 0.6, 0.3, 0.6, '#2e5d43'); round(x, z, 0.62); };
    const cafeTables = (list) => { for (const [x, z, c] of list) { const y = gy(x, z);
      sb(x, y + 0.72, z, 0.8, 0.06, 0.8, '#f3ead9'); sb(x, y + 0.36, z, 0.08, 0.72, 0.08, '#2b2f2e'); sb(x, y + 0.03, z, 0.4, 0.06, 0.4, '#2b2f2e'); sb(x, y + 1.25, z, 0.05, 1.3, 0.05, '#bdbdbd');
      for (let k = 0; k < 4; k++) { const g = pivot(root, x, y + 1.95, z); g.rotation.y = (k * Math.PI) / 2; const p = box(g, 0.75, 0.06, 1.5, k % 2 ? c : '#fbf6ec', 0.37, 0, 0); p.rotation.z = -0.25; }
      for (const dx of [0.75, -0.75]) { sb(x + dx, y + 0.42, z, 0.42, 0.06, 0.42, '#7a5a3c'); sb(x + dx + (dx > 0 ? 0.18 : -0.18), y + 0.66, z, 0.06, 0.5, 0.42, '#7a5a3c'); }
      sb(x + 0.1, y + 0.8, z, 0.14, 0.12, 0.14, '#ffffff'); sb(x - 0.15, y + 0.78, z + 0.1, 0.2, 0.06, 0.2, '#f8bbd0');
      solid(x - 1.1, z - 0.5, x + 1.1, z + 0.5); } };
    let fountainF = null, waterSpot = null;
    const spouts = [];
    const fountain = (x, z) => {
      const y = gy(x, z), g = pivot(root, x, y, z);
      box(g, 4.6, 0.45, 3.4, '#bfb29b', 0, 0.22, 0); box(g, 3.4, 0.45, 4.6, '#bfb29b', 0, 0.22, 0);
      for (const sx of [-1, 1]) { box(g, 0.28, 0.2, 3.5, '#a99c86', sx * 2.21, 0.55, 0); box(g, 3.5, 0.2, 0.28, '#a99c86', 0, 0.55, sx * 2.21); }
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) { box(g, 0.28, 0.2, 0.62, '#a99c86', sx * 1.61, 0.55, sz * 2.0); box(g, 0.62, 0.2, 0.28, '#a99c86', sx * 2.0, 0.55, sz * 1.61); }
      const FW = waterize(new THREE.MeshLambertMaterial({ color: '#5fa9d8', emissive: '#0b2a44', emissiveIntensity: 0.3 }), 'still');
      box(g, 4.2, 0.06, 3.0, FW, 0, 0.44, 0); box(g, 3.0, 0.06, 4.2, FW, 0, 0.44, 0);
      box(g, 0.8, 1.6, 0.8, '#c7baa2', 0, 1.1, 0); box(g, 1.7, 0.2, 1.7, '#a99c86', 0, 1.95, 0); box(g, 1.4, 0.05, 1.4, FW, 0, 2.06, 0);
      box(g, 0.6, 0.8, 0.6, '#c7baa2', 0, 2.45, 0); box(g, 0.9, 0.16, 0.9, '#a99c86', 0, 2.92, 0);
      const d = pivot(g, 0, 3.0, 0); d.rotation.y = 0.5;
      const BR = '#8a6d3b';
      box(d, 0.36, 0.34, 0.7, BR, 0, 0.4, 0); box(d, 0.32, 0.32, 0.32, BR, 0, 0.66, 0.36); box(d, 0.18, 0.14, 0.18, BR, 0, 0.6, 0.56); for (const s of [-1, 1]) box(d, 0.08, 0.16, 0.06, BR, s * 0.12, 0.86, 0.34);
      for (const [px, pz] of [[-0.12, 0.25], [0.12, 0.25], [-0.12, -0.25], [0.12, -0.25]]) box(d, 0.1, 0.3, 0.1, BR, px, 0.15, pz);
      box(d, 0.08, 0.08, 0.3, BR, 0, 0.6, -0.42).rotation.x = -0.7;
      solid(x - 2.35, z - 1.75, x + 2.35, z + 1.75); solid(x - 1.75, z - 2.35, x + 1.75, z + 2.35);
      ponds.push({ x0: x - 1.6, x1: x + 1.6, z0: z - 1.6, z1: z + 1.6 });
      waterSpot = { pos: new V3(x, y, z + 2.0), bowl: new V3(x, y, z + 2.75), taken: null };
      sb(x, y + 0.05, z + 2.75, 0.46, 0.1, 0.46, '#3d7fd6'); box(root, 0.34, 0.03, 0.34, M.water, x, y + 0.1, z + 2.75);
      const sg = pivot(root); sg.userData.noBake = true; for (let k = 0; k < 16; k++) spouts.push(box(sg, 0.1, 0.1, 0.1, k % 2 ? '#d8efff' : '#ffffff', x, y + 1.7, z));
      fountainF = { x, y, z };
      for (const a of [45, 135, 225, 315]) { const t2 = (a * Math.PI) / 180, bx2 = x + Math.sin(t2) * 3.9, bz = z + Math.cos(t2) * 3.9; bench(bx2, bz, Math.atan2(x - bx2, z - bz)); }
      // pigeons round it
      for (let k = 0; k < 9; k++) {
        const a = (k / 9) * Math.PI * 2 + 0.3, rad = 3.0 + r() * 1.6;
        const pg = buildCritter('pigeon');
        const home = new V3(x + Math.sin(a) * rad, y, z + Math.cos(a) * rad);
        pg.position.copy(home); pg.rotation.y = r() * 6; pg.userData.noBake = true;
        root.add(pg);
        q.pigeons.push({ g: pg, home, fly: 0, t: r() * 5, y });
      }
    };
    const stringLights = (rows, xa, xb, y0 = 4.3) => { const BUL = [];
      for (const z of rows) { const n = 32;
        for (let k = 0; k <= n; k++) { const t2 = k / n, x = xa + (xb - xa) * t2, yy = gy(x, z) + y0 - Math.sin(t2 * Math.PI) * 0.9; if (k < n) sb(x + (xb - xa) / n / 2, yy, z, (xb - xa) / n, 0.015, 0.015, '#6b6b6b'); if (k % 2 === 0) BUL.push([x, yy - 0.12, z, 0.14, 0.18, 0.14, '#ffffff']); } }
      boxBatch(root, BUL, IMAT.bulbs); };
    const market = (x, z) => {
      const Mk = pivot(root), stalls = [], y = gy(x, z);
      const mk = (dx, cols, own) => {
        const g = pivot(Mk, x + dx, y, z); g.rotation.y = Math.PI;
        box(g, 1.8, 0.85, 0.7, cols[0], 0, 0.42, 0.1); box(g, 1.9, 0.08, 0.8, '#f3ead9', 0, 0.89, 0.12);
        for (const sx of [-0.85, 0.85]) { box(g, 0.1, 2.0, 0.1, '#6d4c41', sx, 1.0, 0.4); box(g, 0.1, 2.0, 0.1, '#6d4c41', sx, 1.0, -0.3); }
        const open = pivot(g), shut = pivot(g);
        for (let k = 0; k < 6; k++) box(open, 0.33, 0.08, 1.2, k % 2 ? cols[1] : '#ffffff', -0.83 + k * 0.33, 2.05, 0.05);
        for (let k = 0; k < 6; k++) box(shut, 0.33, 1.1, 0.06, k % 2 ? cols[1] : '#f3ead9', -0.83 + k * 0.33, 1.45, 0.47);
        for (let k = 0; k < 6; k++) box(shut, 0.33, 0.08, 1.0, k % 2 ? cols[1] : '#f3ead9', -0.83 + k * 0.33, 2.02, 0.05);
        box(shut, 1.9, 0.12, 0.12, '#6d4c41', 0, 0.95, 0.47);
        const goods = pivot(open);
        for (const [gx, gc] of [[-0.55, cols[2]], [0, cols[3]], [0.55, cols[2]]]) { box(goods, 0.4, 0.12, 0.35, '#a1785a', gx, 0.99, 0.15); for (let k = 0; k < 3; k++) box(goods, 0.1, 0.1, 0.1, gc, gx - 0.1 + k * 0.1, 1.1, 0.15 + (k % 2) * 0.08); }
        if (!own) { const keeper = buildPlayer({ shirt: cols[1], hair: '#4e342e' }); keeper.root.position.set(0, 0, -0.35); open.add(keeper.root); }
        const sign = textSprite(own ? '🧺 Your stall' : cols[4], 0.42); sign.position.set(0, 2.55, 0); open.add(sign);
        solid(x + dx - 1.0, z - 0.55, x + dx + 1.0, z + 0.3);
        stalls.push({ open, shut });
      };
      mk(-4.6, ['#b5835a', '#66bb6a', '#e53935', '#ffb300', '🍎 Fruit'], false);
      mk(0, ['#c49a6c', '#ffb74d', '#f8bbd0', '#81d4fa'], true);
      mk(4.6, ['#a1785a', '#7e57c2', '#fff59d', '#ffffff', '🧀 Cheese'], false);
      Mk.userData.noBake = true;
      q.market = { g: Mk, front: new V3(x, y, z - 1.35), stalls, setOpen: (o) => stalls.forEach((st) => { st.open.visible = o; st.shut.visible = !o; }) };
      q.market.setOpen(false);
    };
    const maypole = (x, z) => { const g = pivot(root, x, gy(x, z), z);
      box(g, 0.5, 0.3, 0.5, '#8d7b68', 0, 0.15, 0);
      for (let k = 0; k < 18; k++) box(g, 0.28, 0.5, 0.28, k % 2 ? '#3d7fd6' : '#f5f3ec', 0, 0.55 + k * 0.5, 0);
      for (const [yy, w] of [[6.8, 1.6], [5.2, 1.3]]) { box(g, w, 0.18, 0.18, '#4f8f3c', 0, yy, 0); box(g, 0.18, 0.18, w, '#4f8f3c', 0, yy, 0); }
      for (const [yy, dx, c] of [[8.2, 0.7, '#c62828'], [7.6, -0.7, '#f1c40f'], [6.0, 0.6, '#2e7d32'], [4.6, -0.6, '#8d5a34']]) { box(g, 0.04, 0.4, 0.04, '#5d4037', dx * 0.7, yy + 0.2, 0); box(g, 0.5, 0.36, 0.06, '#f5f3ec', dx, yy, 0); box(g, 0.3, 0.2, 0.07, c, dx, yy, 0); }
      box(g, 0.9, 0.6, 0.9, '#4f8f3c', 0, 9.3, 0); box(g, 0.5, 0.5, 0.5, '#5fa04a', 0, 9.8, 0);
      for (let k = 0; k < 6; k++) { const rp = pivot(g, 0, 8.9, 0); rp.rotation.y = (k / 6) * Math.PI * 2; box(rp, 0.06, 1.4, 0.06, ['#c62828', '#f1c40f', '#3d7fd6', '#2e7d32', '#ffffff', '#ec407a'][k], 0.2, -0.7, 0); }
      round(x, z, 0.4); };
    const tramStop = (x, z) => { const y = gy(x, z);
      sb(x, y + 1.2, z - 0.45, 2.6, 2.3, 0.06, '#d6eaf5'); sb(x, y + 2.4, z, 2.8, 0.1, 1.2, '#2f3b36'); for (const sx of [-1.3, 1.3]) sb(x + sx, y + 1.2, z - 0.45, 0.08, 2.4, 0.08, '#2f3b36');
      sb(x, y + 0.45, z - 0.2, 2.0, 0.08, 0.35, '#7a5a3c'); for (const sx of [-0.9, 0.9]) sb(x + sx, y + 0.22, z - 0.2, 0.06, 0.44, 0.3, '#2f3b36');
      sb(x + 1.8, y + 1.3, z + 0.3, 0.08, 2.6, 0.08, '#2f3b36'); sb(x + 1.8, y + 2.5, z + 0.3, 0.5, 0.5, 0.06, '#2e7d32'); sb(x + 1.8, y + 2.5, z + 0.32, 0.36, 0.36, 0.02, '#ffd54f');
      solid(x - 1.4, z - 0.6, x + 1.4, z + 0.05); round(x + 1.8, z + 0.3, 0.12); };
    const flowerStand = (x0, z0, x1, z1) => { const y = gy((x0 + x1) / 2, (z0 + z1) / 2) || 0;
      sb((x0 + x1) / 2, y + 0.45, (z0 + z1) / 2, x1 - x0, 0.9, z1 - z0, '#7a5a3c'); sb((x0 + x1) / 2, y + 0.92, (z0 + z1) / 2, x1 - x0 + 0.1, 0.06, z1 - z0 + 0.1, '#5d4037');
      for (let k = 0; k < 10; k++) { const x = x0 + 0.5 + (k % 5) * ((x1 - x0 - 1) / 4), z = z0 + 0.55 + Math.floor(k / 5) * 0.9; sb(x, y + 1.15, z, 0.5, 0.4, 0.5, '#9e9e9e'); for (let f = 0; f < 4; f++) sb(x + (f % 2 ? 0.12 : -0.12), y + 1.48, z + (f < 2 ? 0.12 : -0.12), 0.18, 0.18, 0.18, ['#e53950', '#ffd54f', '#ba68c8', '#ffffff', '#ff8a65'][(k + f) % 5]); }
      for (let k = 0; k < 7; k++) sb(x0 + 0.4 + k * ((x1 - x0) / 7), y + 2.3, (z0 + z1) / 2, (x1 - x0) / 7, 0.08, z1 - z0 + 0.6, k % 2 ? '#c2185b' : '#fbf6ec');
      for (const x of [x0 + 0.1, x1 - 0.1]) sb(x, y + 1.15, z1 + 0.25, 0.08, 2.3, 0.08, '#5d4037');
      const e = emojiSprite('💐', 0.5); e.position.set((x0 + x1) / 2, y + 2.9, z1); root.add(e); solid(x0, z0, x1, z1); };
    const well = (x, z) => { const y = gy(x, z); sb(x, y + 0.4, z, 1.5, 0.8, 1.5, '#a99c86'); sb(x, y + 0.82, z, 1.1, 0.04, 1.1, '#5fa9d8'); for (const dx of [-0.6, 0.6]) sb(x + dx, y + 1.3, z, 0.12, 1.5, 0.12, '#6d4c41'); sb(x, y + 2.1, z, 1.7, 0.2, 1.0, '#8a3f2e'); sb(x, y + 1.65, z, 1.2, 0.08, 0.08, '#6d4c41'); sb(x + 0.2, y + 1.4, z, 0.2, 0.25, 0.2, '#8d6e4c'); round(x, z, 0.85); };
    const telescope = (x, z, ry = 0.3) => { const g = pivot(root, x, gy(x, z), z); g.rotation.y = ry; box(g, 0.14, 0.95, 0.14, '#455a64', 0, 0.48, 0); box(g, 0.24, 0.24, 0.56, '#546e7a', 0, 1.0, 0.12); box(g, 0.18, 0.18, 0.1, '#90caf9', 0, 1.02, 0.42); box(g, 0.36, 0.06, 0.36, '#37474f', 0, 0.03, 0); round(x, z, 0.32); };
    const bigLinden = (x, z) => { const y = gy(x, z), g = pivot(root, x, y, z);
      box(g, 0.6, 2.6, 0.6, '#6b4f36', 0, 1.3, 0); box(g, 0.3, 0.9, 0.3, '#6b4f36', 0.45, 2.4, 0).rotation.z = -0.6;
      for (const [w, hh, yy, ox, oz, c] of [[4.4, 1.3, 3.2, 0, 0, '#5a9a48'], [3.6, 1.1, 4.3, 0.3, -0.2, '#6aac56'], [2.4, 0.9, 5.2, -0.2, 0.2, '#79b962'], [1.8, 0.8, 3.6, 1.8, 0.8, '#5a9a48'], [1.6, 0.8, 3.4, -1.7, -0.9, '#6aac56']]) box(g, w, hh, w, c, ox, yy, oz);
      for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; const p = pivot(g, Math.cos(a) * 1.05, 0, Math.sin(a) * 1.05); p.rotation.y = -a; box(p, 0.4, 0.08, 0.9, '#8d6e4c', 0, 0.45, 0); box(p, 0.08, 0.45, 0.1, '#5d4037', 0, 0.22, 0); }
      round(x, z, 1.35); };
    const bed = (x0, z0, x1, z1) => { const y = gy((x0 + x1) / 2, (z0 + z1) / 2); sb((x0 + x1) / 2, y + 0.15, (z0 + z1) / 2, x1 - x0, 0.3, z1 - z0, '#bfb29b');
      for (let x = x0 + 0.35; x < x1 - 0.2; x += 0.45) for (let z = z0 + 0.35; z < z1 - 0.2; z += 0.45) sb(x, y + 0.4, z, 0.22, 0.2, 0.22, ['#e53950', '#ffd54f', '#ffffff', '#ba68c8', '#5aa64a', '#5aa64a'][Math.floor(hash2(x, z) * 6)]);
      solid(x0, z0, x1, z1); };
    const barrels = (x, z, n = 2) => { const y = gy(x, z); for (let k = 0; k < n; k++) { sb(x, y + 0.4, z + k * 0.8, 0.6, 0.8, 0.6, '#8d5a34'); sb(x, y + 0.25, z + k * 0.8, 0.64, 0.08, 0.64, '#5d4037'); sb(x, y + 0.6, z + k * 0.8, 0.64, 0.08, 0.64, '#5d4037'); } solid(x - 0.4, z - 0.4, x + 0.4, z + n * 0.8 - 0.4); };
    const lantern = (x, y, z) => box(root, 0.22, 0.26, 0.22, M.lamp, x, y, z);
    const wash = [];
    const laundry = (x0, x1, z, y) => { sb(x0, y + 1.3, z, 0.1, 2.6, 0.1, '#6d4c41'); sb(x1, y + 1.3, z, 0.1, 2.6, 0.1, '#6d4c41'); sb((x0 + x1) / 2, y + 2.45, z, x1 - x0, 0.03, 0.03, '#eeeeee');
      const g = pivot(root); g.userData.noBake = true;
      ['#ef9a9a', '#90caf9', '#fff59d', '#a5d6a7', '#ce93d8'].forEach((c, k) => { const p = pivot(g, x0 + 0.7 + k * ((x1 - x0 - 1.2) / 4), y + 2.44, z); box(p, 0.6, 0.65, 0.04, c, 0, -0.33, 0); wash.push(p); });
      round(x0, z, 0.12); round(x1, z, 0.12); };
    const folk = [];
    const person = (x, z, rot, shirt, hair, y) => { const Pp = buildPlayer({ shirt, hair }); Pp.root.position.set(x, y !== undefined ? y : gy(x, z), z); Pp.root.rotation.y = rot; Pp.root.userData.noBake = true; root.add(Pp.root); round(x, z, 0.35); return Pp; };
    const musician = (x, z, rot) => { const Pp = person(x, z, rot, '#5c6bc0', '#3b2a1e'); const gt = pivot(Pp.root, 0.05, 1.0, 0.25); gt.rotation.z = 0.6; box(gt, 0.22, 0.5, 0.08, '#b5793a', 0, 0, 0); box(gt, 0.06, 0.5, 0.05, '#5d4037', 0, 0.45, 0);
      const y = gy(x, z), fx = x + Math.sin(rot) * 0.8, fz = z + Math.cos(rot) * 0.8; sb(fx, y + 0.08, fz, 0.7, 0.16, 0.4, '#3b2a1e'); sb(fx, y + 0.17, fz, 0.6, 0.03, 0.3, '#a3352a'); for (let k = 0; k < 4; k++) sb(fx - 0.2 + k * 0.12, y + 0.2, fz, 0.08, 0.02, 0.08, '#f1c40f');
      const note = emojiSprite('🎵', 0.36); note.position.set(x, y + 2.3, z); root.add(note); folk.push({ P: Pp, kind: 'play', note, y }); round(fx, fz, 0.3); };
    const painter = (x, z, rot) => { const y = gy(x, z), Pp = person(x, z, rot, '#ef9a9a', '#d9a441', y); const g = pivot(root, x + Math.sin(rot) * 1.0, y, z + Math.cos(rot) * 1.0); g.rotation.y = rot;
      box(g, 0.06, 1.4, 0.06, '#8d6e4c', -0.3, 0.7, -0.1); box(g, 0.06, 1.4, 0.06, '#8d6e4c', 0.3, 0.7, -0.1); box(g, 0.06, 1.5, 0.06, '#8d6e4c', 0, 0.75, 0.3); box(g, 0.8, 0.6, 0.04, '#f5f0e1', 0, 1.2, -0.12);
      box(g, 0.5, 0.2, 0.05, '#7fa7d8', 0, 1.35, -0.14); box(g, 0.3, 0.25, 0.05, '#e3d6bd', -0.1, 1.15, -0.14); box(g, 0.08, 0.35, 0.05, '#5f9e8a', 0.15, 1.2, -0.14);
      folk.push({ P: Pp, kind: 'paint' }); round(x + Math.sin(rot), z + Math.cos(rot), 0.4); };
    const fisher = (x, z, rot, y) => { const Pp = person(x, z, rot, '#6b7a4a', '#5d4037', y); const rod = pivot(Pp.root, 0.2, 1.1, 0.3); rod.rotation.x = -0.9; box(rod, 0.04, 0.04, 2.4, '#7a5a3c', 0, 0, 1.1); folk.push({ P: Pp, kind: 'fish', rod }); };
    const ivy = (x0, x1, z, y0, y1) => { for (let k = 0; k < (x1 - x0) * 6; k++) sb(x0 + r() * (x1 - x0), y0 + r() * (y1 - y0), z, 0.3, 0.3, 0.06, r() < 0.5 ? '#4f8f3c' : '#5fa04a'); };
    const boatAt = (x, z, c, ry = 0, y) => { const b = pivot(root, x, y, z); b.rotation.y = ry; b.userData.noBake = true;
      box(b, 1.1, 0.35, 2.8, c, 0, 0.12, 0); box(b, 0.9, 0.08, 2.5, '#a1785a', 0, 0.3, 0); box(b, 0.9, 0.1, 0.25, '#7a5a3c', 0, 0.36, 0.5); box(b, 0.9, 0.1, 0.25, '#7a5a3c', 0, 0.36, -0.6); box(b, 0.5, 0.3, 0.3, c, 0, 0.18, 1.45);
      const oar = box(b, 1.6, 0.05, 0.08, '#c8a165', 0.3, 0.42, 0.1); oar.rotation.y = 0.4; return b; };
    const boats = [];
    Object.assign(K, { bench, linden, townLamp, tub, bikeRack, posterColumn, cafeTables, fountain, stringLights, market, maypole, tramStop, flowerStand, well, telescope, bigLinden, bed, barrels, lantern, laundry, musician, painter, fisher, ivy, boatAt, boats, person });

    // ---------- the big buildings ----------
    let clockHands = null;
    const BIG = {
      townhall(b) { const h = b.rect, y = b.y !== undefined ? b.y : lvAt((h.x0 + h.x1) / 2, h.z1 + 0.5), W = h.x1 - h.x0 - 0.1, D2 = h.z1 - h.z0 - 0.1, cx = (h.x0 + h.x1) / 2, cz = (h.z0 + h.z1) / 2;
        const g = pivot(root, cx, y, cz), fz = D2 / 2;
        const ST = '#cbbfa8', WL2 = '#f1e2c4', RF = '#9c4a35';
        box(g, W + 0.2, 0.35, D2 + 0.2, '#a99f8f', 0, 0.17, 0); box(g, W, 2.4, D2, ST, 0, 1.2, 0); box(g, W, 3.0, D2, WL2, 0, 3.9, 0);
        box(g, W + 0.25, 0.2, D2 + 0.25, '#b9ab93', 0, 2.45, 0); box(g, W + 0.3, 0.22, D2 + 0.3, '#b9ab93', 0, 5.45, 0);
        for (let k = 0; k < 4; k++) { const x = -W / 2 + W / 8 + k * (W / 4); box(g, 1.3, 1.6, 0.1, '#4d4238', x, 0.95, fz + 0.01); box(g, 1.0, 0.25, 0.1, '#4d4238', x, 1.85, fz + 0.01); box(g, 0.6, 0.18, 0.1, '#4d4238', x, 2.02, fz + 0.01); box(g, 1.1, 0.06, 0.12, '#b9ab93', x, 2.16, fz + 0.03); }
        for (let f = 0; f < 2; f++) for (let k = 0; k < 5; k++) { const x = -W / 2 + W / 10 + k * (W / 5), yy = 3.05 + f * 1.4; box(g, 0.7, 1.05, 0.06, '#fbf7ee', x, yy, fz + 0.03); box(g, 0.56, 0.9, 0.07, M.window, x, yy, fz + 0.035); for (const s of [-1, 1]) box(g, 0.2, 0.95, 0.05, '#a3352a', x + s * 0.47, yy, fz + 0.05); }
        box(g, 3.2, 0.12, 0.8, '#b9ab93', 0, 2.62, fz + 0.4); for (let k = 0; k < 9; k++) box(g, 0.08, 0.5, 0.08, '#b9ab93', -1.5 + k * 0.375, 2.92, fz + 0.75); box(g, 3.2, 0.08, 0.1, '#b9ab93', 0, 3.2, fz + 0.75);
        const flags = [];
        for (const s of [-1, 1]) { const fp = pivot(g, s * 1.4, 3.2, fz + 0.8); fp.rotation.x = 0.5; fp.userData.noBake = true; box(fp, 0.05, 1.6, 0.05, '#5d4037', 0, 0.8, 0); const cl = pivot(fp, 0, 1.4, 0); box(cl, 0.04, 0.5, 0.8, s < 0 ? '#c62828' : '#f3ead6', 0, 0, 0.4); flags.push(cl); }
        let yy = 5.55; for (const [w, hh] of [[W + 0.1, 0.9], [W - 1.6, 0.9], [W - 3.2, 0.9], [W - 4.8, 0.9], [W - 6.4, 0.9]]) { if (w < 1) break; box(g, w, hh, 0.5, WL2, 0, yy + hh / 2, fz - 0.25); box(g, w + 0.15, 0.12, 0.62, '#b9ab93', 0, yy + hh + 0.06, fz - 0.25); yy += hh; }
        box(g, 1.1, 1.1, 0.08, '#d9cdb4', 0, 7.3, fz + 0.02); box(g, 0.7, 0.8, 0.09, '#c62828', 0, 7.3, fz + 0.03); box(g, 0.4, 0.4, 0.1, '#f1c40f', 0, 7.35, fz + 0.04);
        for (let k = 0; k < 12; k++) box(g, (W + 0.3) * (1 - k / 12), 0.38, D2 - 0.4, k % 2 ? RF : shade(RF, 0.9), 0, 5.65 + k * 0.38, -0.25);
        const tz = -1.2, ty = 5.5, TH = 6.2;
        box(g, 2.4, TH, 2.4, WL2, 0, ty + TH / 2, tz); box(g, 2.6, 0.2, 2.6, '#b9ab93', 0, ty + TH - 1.9, tz); box(g, 2.6, 0.25, 2.6, '#b9ab93', 0, ty + TH, tz);
        for (const s of [-1, 1]) box(g, 0.5, 1.1, 2.42, '#3f362e', s * 0.6, ty + TH - 0.8, tz);
        box(g, 2.42, 1.1, 0.5, '#3f362e', 0, ty + TH - 0.8, tz + 0.6); box(g, 2.42, 1.1, 0.5, '#3f362e', 0, ty + TH - 0.8, tz - 0.6); box(g, 0.7, 0.6, 0.7, '#c9a227', 0, ty + TH - 0.9, tz);
        const fzc = tz + 1.22, fy = ty + TH - 2.9;
        box(g, 1.5, 1.5, 0.06, '#f8f4e8', 0, fy, fzc); box(g, 1.7, 1.1, 0.05, '#c9a227', 0, fy, fzc - 0.01); box(g, 1.1, 1.7, 0.05, '#c9a227', 0, fy, fzc - 0.01);
        for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; box(g, 0.08, 0.08, 0.07, '#3a3a3a', Math.sin(a) * 0.6, fy + Math.cos(a) * 0.6, fzc + 0.01); }
        const hands = pivot(g, 0, fy, fzc + 0.05); hands.userData.noBake = true;
        const hh1 = pivot(hands), hh2 = pivot(hands); box(hh1, 0.07, 0.42, 0.03, '#2a2a2a', 0, 0.21, 0); box(hh2, 0.05, 0.58, 0.03, '#2a2a2a', 0, 0.29, 0); clockHands = [hh1, hh2];
        let ys = ty + TH + 0.12; for (const [w, hh] of [[2.6, 0.5], [2.2, 0.5], [1.7, 0.5], [1.2, 0.6], [0.8, 0.6], [0.45, 0.6], [0.25, 0.5]]) { box(g, w, hh, w, '#5f9e8a', 0, ys + hh / 2, tz); ys += hh; }
        box(g, 0.3, 0.3, 0.3, '#f1c40f', 0, ys + 0.15, tz);
        const sign = textSprite('🏛️ Town Hall', 0.42); sign.position.set(0, 2.8, fz + 0.9); g.add(sign);
        if (b.face && b.face !== 's') g.rotation.y = { e: Math.PI / 2, w: -Math.PI / 2, n: Math.PI }[b.face];
        occ(g, h.x0, h.x1, h.z0, h.z1, 13, y);
        q.hallFlags = flags; },
      church(b) { const C = b.rect, cx = (C.x0 + C.x1) / 2, y0 = b.y !== undefined ? b.y : lvAt(cx, C.z1 + 0.5);
        const g = pivot(root, cx, y0, (C.z0 + C.z1) / 2), D2 = C.z1 - C.z0, fz = D2 / 2;
        const ST = '#e3d6bd', ST2 = '#cdbfa4', RF = '#566470';
        box(g, 8.6, 6.4, D2 - 2.6, ST, 0, 3.2, -1.3); box(g, 11.4, 3.6, D2 - 4.6, ST2, 0, 1.8, -2.3);
        for (let k = 0; k < 9; k++) box(g, 9.2 * (1 - k / 9), 0.45, D2 - 2.2, k % 2 ? RF : shade(RF, 0.9), 0, 6.55 + k * 0.45, -1.3);
        for (let k = 0; k < 4; k++) for (const s of [-1, 1]) box(g, 1.6 * (1 - k / 4), 0.35, D2 - 4.2, RF, s * 4.95, 3.75 + k * 0.35, -2.3);
        for (let k = 0; k < 4; k++) for (const s of [-1, 1]) { const z = fz - 4.6 - k * 2.1; box(g, 0.06, 2.1, 0.8, '#efe6d2', s * 4.32, 4.4, z); box(g, 0.07, 1.9, 0.6, ['#4f7fc0', '#c0574f', '#d9b648', '#5e9e6a'][(k + (s > 0 ? 1 : 0)) % 4], s * 4.33, 4.4, z); }
        const TW = 3.4, TH = 11.5, tzc = fz - 1.6;
        box(g, TW, TH, 3.2, ST, 0, TH / 2, tzc); for (const yy of [3.6, 7.2, TH]) box(g, TW + 0.2, 0.2, 3.4, ST2, 0, yy, tzc);
        box(g, 1.6, 2.4, 0.12, '#5b3a26', 0, 1.2, tzc + 1.62); box(g, 1.2, 0.3, 0.12, '#5b3a26', 0, 2.55, tzc + 1.62); box(g, 2.0, 0.2, 0.14, ST2, 0, 2.75, tzc + 1.64);
        box(g, 1.6, 1.6, 0.06, '#efe6d2', 0, 5.2, tzc + 1.61); for (const [dx, dy, c] of [[0, 0, '#d9b648'], [-0.4, 0, '#4f7fc0'], [0.4, 0, '#4f7fc0'], [0, 0.4, '#c0574f'], [0, -0.4, '#c0574f']]) box(g, 0.32, 0.32, 0.07, c, dx, 5.2 + dy, tzc + 1.62);
        for (const s of [-1, 1]) box(g, 0.7, 1.6, 0.1, '#3f362e', s * 0.7, 9.3, tzc + 1.61);
        box(g, 1.4, 1.4, 0.06, '#f8f4e8', 0, 7.9, tzc + 1.61); box(g, 0.07, 0.5, 0.04, '#2a2a2a', 0, 8.1, tzc + 1.65);
        let ys = TH; for (const [w, hh] of [[3.0, 0.8], [2.4, 1.0], [1.8, 1.2], [1.2, 1.4], [0.7, 1.4], [0.3, 1.0]]) { box(g, w, hh, w, '#5f9e8a', 0, ys + hh / 2, tzc); ys += hh; }
        box(g, 0.1, 1.2, 0.1, '#d4af37', 0, ys + 0.6, tzc); box(g, 0.6, 0.1, 0.1, '#d4af37', 0, ys + 0.85, tzc);
        occ(g, C.x0, C.x1, C.z0, C.z1, 14, y0); },
      museum(b) { const Mu = b.rect, cx = (Mu.x0 + Mu.x1) / 2, y0 = b.y !== undefined ? b.y : lvAt(cx, Mu.z1 + 0.5), D2 = Mu.z1 - Mu.z0, W = Mu.x1 - Mu.x0 - 0.2;
        const g = pivot(root, cx, y0, (Mu.z0 + Mu.z1) / 2), fz = D2 / 2;
        box(g, W, 4.4, D2 - 1.4, '#efe7d6', 0, 2.2, -0.7); box(g, W + 0.4, 0.4, D2 - 1.0, '#d8ccb4', 0, 4.6, -0.7);
        for (let k = 0; k < 4; k++) box(g, (W + 0.4) - k * 2.0, 0.4, 1.0, '#e6dcc6', 0, 5.0 + k * 0.4, fz - 1.2 - k * 0.12);
        for (let k = 0; k < 3; k++) box(g, W - k * 0.4, 0.14, 0.5, '#d6cbb5', 0, 0.07 + k * 0.14, fz - 0.25 - k * 0.3);
        for (const x of [-2.6, -0.9, 0.9, 2.6]) { box(g, 0.42, 3.6, 0.42, '#fbf7ee', x, 2.15, fz - 0.9); box(g, 0.56, 0.16, 0.56, '#e6dcc6', x, 4.0, fz - 0.9); box(g, 0.56, 0.16, 0.56, '#e6dcc6', x, 0.45, fz - 0.9); }
        box(g, W + 0.2, 0.3, 0.8, '#e6dcc6', 0, 4.25, fz - 0.9); box(g, 1.3, 2.1, 0.08, '#6d4c41', 0, 1.25, fz - 1.42);
        for (const x of [-1.8, 1.8]) { box(g, 0.8, 1.4, 0.06, '#c0392b', x, 2.6, fz - 1.38); box(g, 0.56, 0.06, 0.07, '#f1c40f', x, 3.15, fz - 1.36); }
        const sign = textSprite('🏛️ Museum', 0.5); sign.position.set(0, 6.4, fz - 1); g.add(sign);
        q.museum = { g, front: new V3(cx, y0, Mu.z1 + 1.4) };
        occ(g, Mu.x0, Mu.x1, Mu.z0, Mu.z1, 6, y0); },
      gate(b) { const h = b.rect, cx = (h.x0 + h.x1) / 2, cz = (h.z0 + h.z1) / 2, y = b.y || 0, g = pivot(root, cx, y, cz), W = h.x1 - h.x0, D2 = h.z1 - h.z0, pw = b.pass || 4;
        const ST = '#d4c6ab', ST2 = '#b9ab93', side = (W - pw) / 2;
        for (const s2 of [-1, 1]) box(g, side, 3.2, D2, ST, s2 * (pw / 2 + side / 2), 1.6, 0);
        box(g, W, 1.8, D2, ST, 0, 4.0, 0); box(g, pw, 0.5, D2, ST, 0, 2.95, 0); box(g, pw - 1.2, 0.3, D2, ST, 0, 2.6, 0);
        box(g, W + 0.3, 0.25, D2 + 0.3, ST2, 0, 4.95, 0);
        for (let k = 0; k < Math.floor(W); k++) for (const zz of [-D2 / 2 + 0.2, D2 / 2 - 0.2]) if (k % 2 === 0) box(g, 0.6, 0.55, 0.4, ST, -W / 2 + 0.5 + k, 5.35, zz);
        box(g, 0.9, 1.1, 0.06, '#d9cdb4', 0, 4.0, D2 / 2 + 0.03); box(g, 0.6, 0.8, 0.07, '#c62828', 0, 4.0, D2 / 2 + 0.04); box(g, 0.3, 0.3, 0.08, '#f1c40f', 0, 4.05, D2 / 2 + 0.05);
        box(g, 0.22, 0.26, 0.22, M.lamp, 0, 2.3, D2 / 2 - 0.3); box(g, 0.22, 0.26, 0.22, M.lamp, 0, 2.3, -D2 / 2 + 0.3);
        if (b.towers) for (const s2 of [-1, 1]) { box(g, 2.6, 7.4, 2.6, ST, s2 * (W / 2 + 0.6), 3.7, 0); for (let k = 0; k < 4; k++) box(g, 0.6, 0.5, 0.6, ST, s2 * (W / 2 + 0.6) + (k % 2 ? 0.9 : -0.9), 7.65, k < 2 ? 0.9 : -0.9); box(g, 0.3, 0.8, 0.1, '#3f362e', s2 * (W / 2 + 0.6), 5, 1.31); }
        // it folds away while it hides you (and while you walk through it)
        occ(g, h.x0, h.x1, h.z0, h.z1, b.towers ? 8 : 5.6, y, [{ x0: cx - pw / 2 - 0.5, x1: cx + pw / 2 + 0.5, z0: h.z0 - 0.5, z1: h.z1 + 0.5 }]); },
    };
    for (const b of bigs) if (BIG[b.kind]) BIG[b.kind](b); else if (b.build) b.build(K, b);

    // ---------- shops you walk into: a room with the wares on tables and stands, the shopkeeper at the counter ----------
    const vendors = [];
    const DISPLAY = {
      outfit(g, id) { const O = D.OUTFITS[id]; if (!O) return 0.5; const look = { body: 'a', hair: 0, skin: '#ece3d4', hairColor: '#ece3d4', fav: '#efe9df', outfit: { top: 'tee', bottom: 'jeans', [O.slot === 'hat' ? 'hat' : O.slot]: id } };
        box(g, 0.9, 0.18, 0.9, '#d8ccb4', 0, 0.09, 0); const p = buildPlayer(look); p.root.position.y = 0.18; p.root.scale.setScalar(0.9); p.root.rotation.y = 0.3; g.add(p.root); return 0.55; },
      acc(g, id) { box(g, 1.0, 0.5, 0.7, '#d8ccb4', 0, 0.25, 0); box(g, 1.1, 0.06, 0.8, '#efe6d6', 0, 0.52, 0); const dog = buildDog('retriever', 'golden'); dog.root.traverse((o) => { if (o.isMesh && o.material === shadowMat) o.visible = false; }); buildAccessory(id, dog); dog.root.position.y = 0.55; dog.root.scale.setScalar(0.75); dog.root.rotation.y = 0.6; g.add(dog.root); return 0.6; },
      meal(g, id) { box(g, 0.9, 0.8, 0.7, '#8d6e4c', 0, 0.4, 0); box(g, 1.0, 0.06, 0.8, '#efe6d6', 0, 0.83, 0); for (const dx of [-0.22, 0.22]) { const p = pivot(g, dx, 0.86, 0); box(p, 0.38, 0.03, 0.38, '#ffffff', 0, 0.015, 0); if (DISH[id]) { DISH[id](p); p.scale.setScalar(0.9); } } box(g, 0.98, 0.5, 0.04, '#cfe8f5', 0, 1.1, 0.36).userData.glass = true; return 0.5; },
      ingredient(g, id) { box(g, 0.9, 0.5, 0.7, '#a1785a', 0, 0.25, 0); for (const s of [-1, 1]) box(g, 0.9, 0.08, 0.06, '#7a5a3c', 0, 0.42, s * 0.33); for (let k = 0; k < 3; k++) { const p = pivot(g, -0.25 + k * 0.25, 0.5, (k % 2) * 0.1 - 0.05); (ING[id] || ING.apple)(p); p.scale.setScalar(0.8); } return 0.5; },
      shampoo(g, id) { box(g, 0.9, 0.7, 0.6, '#efe6d6', 0, 0.35, 0); box(g, 1.0, 0.06, 0.7, '#d8ccb4', 0, 0.73, 0); for (let k = 0; k < 3; k++) { const p = pivot(g, -0.28 + k * 0.28, 0.76, 0); bottle(p, SHAMPOO_LOOK[id] || SHAMPOO_LOOK.gentle); p.scale.setScalar(0.85); } return 0.5; },
      toy(g, id) { box(g, 0.9, 0.6, 0.7, '#5b7cfa', 0, 0.3, 0); box(g, 1.0, 0.06, 0.8, '#efe6d6', 0, 0.63, 0); const t = buildToy(id); t.position.y = 0.66; t.scale.setScalar(0.9); g.add(t); return 0.5; },
    };
    for (const sh of shops) {
      const V = D.VENDORS[sh.vendor];
      const W = sh.x1 - sh.x0, DD = sh.z1 - sh.z0, cx = (sh.x0 + sh.x1) / 2, cz = (sh.z0 + sh.z1) / 2;
      const y = sh.y !== undefined ? sh.y : gy(cx, sh.z1 - 1);
      const GF = 3.1, F = sh.floors || 2, FH = 1.3, H = GF + (F - 1) * FH;
      const wall = sh.wall || '#f3dcb6', roof = sh.roof || '#a24b35', awn = sh.awn || '#2e7d32';
      const doorX = sh.doorX !== undefined ? sh.doorX : cx, dw = 1.8;
      const shell = pivot(root, cx, y, cz), fadeG = pivot(root, cx, y, cz);
      const lx = (x) => x - cx;
      // walls: the back one stays, the others fade while you are inside
      box(shell, W, GF, 0.3, wall, 0, GF / 2, -DD / 2 + 0.15);
      box(shell, W - 0.4, GF - 0.4, 0.04, sh.inner || '#f6efe2', 0, GF / 2, -DD / 2 + 0.32);
      for (const s of [-1, 1]) box(fadeG, 0.3, GF, DD, wall, s * (W / 2 - 0.15), GF / 2, 0);
      const fz = DD / 2 - 0.15;
      const segL = (doorX - dw / 2) - sh.x0, segR = sh.x1 - (doorX + dw / 2);
      box(fadeG, segL, GF, 0.3, wall, lx(sh.x0 + segL / 2), GF / 2, fz); box(fadeG, segR, GF, 0.3, wall, lx(sh.x1 - segR / 2), GF / 2, fz);
      box(fadeG, dw, GF - 2.3, 0.3, wall, lx(doorX), 2.3 + (GF - 2.3) / 2, fz);
      // big shop windows either side of the door
      for (const [a, b] of [[sh.x0 + 0.6, doorX - dw / 2 - 0.4], [doorX + dw / 2 + 0.4, sh.x1 - 0.6]]) if (b - a > 1) { box(fadeG, b - a, 1.5, 0.08, '#4a3a2e', lx((a + b) / 2), 1.35, fz + 0.16); box(fadeG, b - a - 0.2, 1.34, 0.09, M.window, lx((a + b) / 2), 1.35, fz + 0.17); }
      box(fadeG, dw + 0.3, 0.14, 0.36, shade(wall, 0.8), lx(doorX), 2.38, fz + 0.05);
      // the house above
      box(fadeG, W, H - GF, DD, wall, 0, GF + (H - GF) / 2, 0);
      for (let f = 1; f < F; f++) for (let c = 0; c < Math.max(2, Math.round(W / 1.6)); c++) { const n = Math.max(2, Math.round(W / 1.6)), x = -W / 2 + (W / n) * (c + 0.5), yy = GF + (f - 1) * FH + FH * 0.55; box(fadeG, 0.64, 0.82, 0.06, '#f8f4ec', x, yy, DD / 2 + 0.03); box(fadeG, 0.5, 0.66, 0.07, M.window, x, yy, DD / 2 + 0.035); }
      const rise = Math.min(W * 0.45, 3.2), lay = 0.3, nr = Math.max(3, Math.round(rise / lay));
      for (let k = 0; k < nr; k++) { const t = k / nr, d = (DD + 0.5) * (1 - t); box(fadeG, W + 0.5, lay, d, k % 2 ? roof : shade(roof, 0.92), 0, H + 0.08 + k * lay + lay / 2, 0); }
      // awning, hanging sign, name over the door
      const nA = Math.max(4, Math.round((W - 1) / 0.45));
      for (let k = 0; k < nA; k++) { const a = box(fadeG, (W - 1) / nA, 0.08, 1.1, k % 2 ? awn : '#fbf6ec', -W / 2 + 0.5 + (k + 0.5) * ((W - 1) / nA), GF + 0.2, DD / 2 + 0.5); a.rotation.x = 0.3; }
      box(fadeG, 0.05, 0.05, 0.8, '#2f2f2f', W / 2 - 0.4, GF + 0.9, DD / 2 + 0.4); box(fadeG, 0.6, 0.6, 0.05, '#e8d9b5', W / 2 - 0.4, GF + 0.55, DD / 2 + 0.75);
      const ic = emojiSprite(V.icon, 0.44); ic.position.set(W / 2 - 0.4, GF + 0.55, DD / 2 + 0.8); fadeG.add(ic);
      const nameS = textSprite(`${V.icon} ${V.name}`, 0.5); nameS.position.set(lx(doorX), GF + 1.25, DD / 2 + 1.0); fadeG.add(nameS);
      // colliders: thin walls, the door left open
      solid(sh.x0, sh.z0, sh.x1, sh.z0 + 0.35); solid(sh.x0, sh.z0, sh.x0 + 0.35, sh.z1); solid(sh.x1 - 0.35, sh.z0, sh.x1, sh.z1);
      solid(sh.x0, sh.z1 - 0.35, doorX - dw / 2, sh.z1); solid(doorX + dw / 2, sh.z1 - 0.35, sh.x1, sh.z1);
      // inside: the counter at the back, shelves on the walls, the wares out on tables and stands
      const inside = pivot(root, cx, y, cz);
      const cw2 = Math.min(4.2, W - 3), czC = -DD / 2 + 1.5;
      box(inside, cw2, 1.0, 0.7, sh.counter || '#6d4c3a', 0, 0.5, czC); box(inside, cw2 + 0.1, 0.08, 0.8, '#efe6d8', 0, 1.04, czC);
      box(inside, 0.4, 0.3, 0.3, '#455a64', cw2 / 2 - 0.5, 1.23, czC); box(inside, 0.3, 0.06, 0.2, '#81c784', cw2 / 2 - 0.5, 1.4, czC);
      const keeper = buildPlayer(sh.keeper || { shirt: '#ef5350', hair: '#4e342e' }); keeper.root.position.set(-0.4, 0, czC - 0.8); inside.add(keeper.root);
      solid(cx - cw2 / 2, cz + czC - 0.4, cx + cw2 / 2, cz + czC + 0.4);
      solid(sh.x0, sh.z0, sh.x1, sh.z0 + 1.3);
      for (const s of [-1, 1]) {
        // tall shelves on the side walls, full of colourful little things
        const sx = s * (W / 2 - 0.6);
        box(inside, 0.5, 2.4, DD - 4, sh.shelf || '#8d6e4c', sx, 1.2, 0.4);
        for (let k = 0; k < 4; k++) { box(inside, 0.52, 0.06, DD - 4, shade(sh.shelf || '#8d6e4c', 0.8), sx, 0.4 + k * 0.6, 0.4); for (let n = 0; n < (DD - 4) / 0.35; n++) if (hash2(sx * 7 + n, k) < 0.75) box(inside, 0.24, 0.26, 0.24, ['#e53950', '#ffd54f', '#5b7cfa', '#81c784', '#ffffff', '#ba68c8', '#ff8a65'][Math.floor(hash2(n, k + sx) * 7)], sx - s * 0.05, 0.56 + k * 0.6, -DD / 2 + 2.2 + n * 0.35); }
        solid(cx + sx - 0.35, cz - DD / 2 + 1.9, cx + sx + 0.35, cz + DD / 2 - 1.1);
      }
      for (let k = 0; k < Math.floor(cw2 / 0.6); k++) box(inside, 0.4, 0.5, 0.3, ['#ffd54f', '#ffffff', '#81d4fa', '#f8bbd0'][k % 4], -cw2 / 2 + 0.4 + k * 0.6, 2.0, -DD / 2 + 0.45);
      box(inside, cw2 + 0.6, 0.08, 0.4, sh.shelf || '#8d6e4c', 0, 1.74, -DD / 2 + 0.45);
      // a rug, plants in the corners, lamps from the ceiling, a mat at the door
      box(inside, W - 3.2, 0.02, DD - 4.4, sh.rug || '#c0574f', 0, 0.02, 0.6); box(inside, W - 3.6, 0.025, DD - 4.8, shade(sh.rug || '#c0574f', 1.15), 0, 0.025, 0.6);
      for (const s of [-1, 1]) { box(inside, 0.5, 0.5, 0.5, '#b0623c', s * (W / 2 - 0.7), 0.25, DD / 2 - 0.8); box(inside, 0.7, 0.9, 0.7, '#4f8f3c', s * (W / 2 - 0.7), 0.95, DD / 2 - 0.8); round(cx + s * (W / 2 - 0.7), cz + DD / 2 - 0.8, 0.4); }
      for (const lxp of [-W / 4, W / 4]) { box(inside, 0.04, 0.5, 0.04, '#2f2f2f', lxp, GF - 0.25, 0); box(inside, 0.4, 0.25, 0.4, M.lamp, lxp, GF - 0.6, 0); }
      box(inside, 1.4, 0.03, 0.8, '#6d4c41', lx(doorX), 0.02, DD / 2 - 0.7);
      // the wares: every thing this shop sells, out where you can see it
      const disp = pivot(inside, 0, 0, 0);
      const stock = V.stock || [];
      const cols = Math.ceil(stock.length / 2), span = W - 3.4, step = span / Math.max(1, cols);
      stock.forEach(([kind, id], k) => {
        const row = k % 2, col = Math.floor(k / 2);
        const x = -span / 2 + step * (col + 0.5), z = -DD / 2 + 3.9 + row * 1.9;
        const g = pivot(disp, x, 0, z);
        g.userData.vendor = sh.vendor;
        const rad = (DISPLAY[kind] || DISPLAY.toy)(g, id);
        // a price card on a little stick
        box(g, 0.02, 0.4, 0.02, '#5d4037', 0.42, 0.2, 0.35); box(g, 0.28, 0.2, 0.02, '#fffdf5', 0.42, 0.45, 0.36); box(g, 0.2, 0.03, 0.022, '#e53950', 0.42, 0.5, 0.37);
        round(cx + x, cz + z, rad);
      });
      disp.userData.vendor = sh.vendor;
      inside.userData.vendor = sh.vendor;
      const resIn = bakeGroup(inside);
      void resIn;
      const res = bakeGroup(fadeG);
      bakeGroup(shell);
      const sprites = []; fadeG.traverse((o) => { if (o.isSprite) sprites.push(o); });
      const room = { x0: sh.x0 + 0.3, x1: sh.x1 - 0.3, z0: sh.z0 + 0.3, z1: sh.z1 - 0.3 };
      roofs.push({ id: 'shop:' + sh.vendor, room: true, test: [room], mats: res.mats, hide: res.hide.concat(sprites), fadeTo: 0.06 });
      // standing behind the shop, it folds down out of the way like the houses do
      { const test = hides(sh.x0, sh.x1, sh.z0, sh.z1, y + H + rise).filter((t) => !(t.x0 >= sh.x0 - 0.5 && t.x1 <= sh.x1 + 0.5 && t.z0 >= sh.z0 - 0.5 && t.z1 <= sh.z1 + 0.5)); if (test.length) for (const grp of [fadeG, shell, inside]) roofs.push({ id: 'occ', occ: true, squash: grp, fadeTo: 0, test, mats: [], hide: [] }); }
      vendors.push({ id: sh.vendor, group: inside, front: new V3(cx, y, cz + czC + 1.25), room, door: new V3(doorX, y, sh.z1 + 0.8) });
    }

    // ---------- the plan dresses its town ----------
    if (P.dress) P.dress(K);
    // ---------- railings along every edge that drops away ----------
    for (let i = B.x0; i < B.x1; i++) for (let j = B.z0; j < B.z1; j++) {
      const x = i + 0.5, z = j + 0.5;
      if (!T.inside(x, z) || T.sloped(x, z) || tunAt(x, z)) continue;
      const hh = gy(x, z);
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + a, nz = z + b;
        if (!T.inside(nx, nz) || T.sloped(nx, nz)) continue;
        if (hh - gyUp(nx, nz) < 0.9) continue;
        if ((P.noRail || []).some((rc) => inRr(rc, x + a * 0.5, z + b * 0.5))) continue;
        const ex = x + a * 0.42, ez = z + b * 0.42;
        sb(ex, hh + 0.08, ez, a ? 0.16 : 1, 0.16, b ? 0.16 : 1, '#d9cdb4'); sb(ex, hh + 0.86, ez, a ? 0.4 : 1.02, 0.12, b ? 0.4 : 1.02, '#d9cdb4');
        for (const d of [-0.25, 0.25]) sb(ex + (b ? d : 0), hh + 0.47, ez + (a ? d : 0), 0.16, 0.66, 0.16, '#e6dcc6');
        solid(x + a * 0.5 - (a ? 0.12 : 0.5), z + b * 0.5 - (b ? 0.12 : 0.5), x + a * 0.5 + (a ? 0.12 : 0.5), z + b * 0.5 + (b ? 0.12 : 0.5));
      }
    }
    // ---------- the wall round the town where no house stands ----------
    const WALLS = [], CREN = [];
    for (let i = B.x0 - 1; i < B.x1 + 1; i++) for (let j = B.z0 - 1; j < B.z1 + 1; j++) {
      const x = i + 0.5, z = j + 0.5;
      if (T.inside(x, z) || waterAt(x, z) !== null || blockedRects.some((b) => inRr(b, x, z)) || onRoad(x, z)) continue;
      if ((P.noWall || []).some((rc) => inRr(rc, x, z))) continue;
      let hh = -Infinity, lo = Infinity, n8 = false;
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) if (T.inside(x + a, z + b)) { hh = Math.max(hh, gyUp(x + a, z + b)); lo = Math.min(lo, gy(x + a, z + b)); n8 = true; }
      if (!n8) continue;
      const inner = outlineIn(x, z);
      const tall = inner ? 2.6 : 1.8, base = Math.min(lo, 0);
      const c = inner ? (hash2(x, z) < 0.5 ? '#e8d6b8' : '#e2cfaf') : hash2(x, z) < 0.5 ? '#c9bb9f' : '#c1b296';
      WALLS.push([x, base + (hh - base + tall) / 2 - 0.02, z, 1, hh - base + tall, 1, c]);
      if (!inner && ((i + j) & 1)) CREN.push([x, hh + tall + 0.25, z, 0.8, 0.5, 0.8, c]);
      else CREN.push([x, hh + tall + 0.06, z, 1.06, 0.12, 1.06, shade(c, 0.86)]);
    }
    boxBatch(root, WALLS); boxBatch(root, CREN);
    // ---------- sniff spots, hidden spots ----------
    for (const [x, z, look, y] of P.sniff || []) { const s = addSpot(root, spots, colliders, x, z, 'sniff', spotLooks[look], look === 'lamppost' ? 0.2 : 0.4); s.group.position.y = y !== undefined ? y : gy(x, z); s.pos.y = s.group.position.y; s.group.userData.noBake = true; }
    for (const [x, z, id, look, y] of P.hiddenSpots || []) { const s = addSpot(root, spots, colliders, x, z, 'hidden:' + id, spotLooks[look], 0.35); s.group.position.y = y !== undefined ? y : gy(x, z); s.pos.y = s.group.position.y; s.group.userData.noBake = true; }
    // ---------- the night cat, rain puddles ----------
    const cat = buildCritter('cat', '#3a3a3a');
    cat.position.set(...(P.cat || [0, 2.6, 0])); cat.visible = false; cat.userData.noBake = true;
    root.add(cat); q.cat = cat;
    q.puddles = pivot(root); q.puddles.userData.noBake = true;
    { const PUD = waterize(new THREE.MeshLambertMaterial({ color: '#8fb3cf' }), 'puddle');
      for (const [x, z] of P.puddles || []) box(q.puddles, 0.9 + r() * 0.7, 0.02, 0.6 + r() * 0.5, PUD, x, gy(x, z) + 0.06, z);
      q.puddles.visible = false; }
    // ---------- the land beyond the walls: gardens, orchards, trees ----------
    for (let k = 0; k < 260; k++) {
      const x = B.x0 - 30 + r() * (B.x1 - B.x0 + 60), z = B.z0 - 34 + r() * (B.z1 - B.z0 + 60);
      if (waterAt(x, z) !== null || (x > B.x0 - 3 && x < B.x1 + 3 && z > B.z0 - 3 && z < B.z1 + 3) || onRoad(x, z) || nearRoad(x, z, 3)) continue;
      if (r() < 0.55) oakTree(root, x, 0, z, r, 1.0 + r() * 0.4); else pineTree(root, x, 0, z, r, 1.1 + r() * 0.3);
    }
    // ---------- one mesh for everything plain ----------
    boxBatch(root, SB); boxBatch(root, COB);
    bakeStatic(root);
    // ---------- what moves ----------
    const anim = (t) => {
      syncIMats();
      for (const f of folk) {
        if (f.kind === 'play') { f.P.armR.rotation.x = -0.6 + Math.sin(t * 9) * 0.35; f.P.armL.rotation.x = -0.9; f.note.position.y = f.y + 2.2 + ((t * 0.6) % 1) * 0.6; f.note.material.opacity = 1 - ((t * 0.6) % 1); }
        if (f.kind === 'paint') f.P.armR.rotation.x = -1.1 + Math.sin(t * 2.2) * 0.25;
        if (f.kind === 'fish') f.rod.rotation.x = -0.9 + Math.sin(t * 0.8) * 0.06;
      }
      glints.forEach((g) => { const f = (t * 0.25 + g.o) % 1; g.ax === 'x' ? g.m.position.set(g.x + f * 3, g.y + 0.02, g.z) : g.m.position.set(g.x, g.y + 0.02, g.z + f * 3); g.m.visible = Math.sin(t * 3 + g.o * 7) > 0.3; });
      if (fountainF) spouts.forEach((s, k) => { const a = (k / spouts.length) * Math.PI * 2, f = (t * 0.8 + (k % 4) * 0.25) % 1, rr = 0.5 + f * 1.3; s.position.set(fountainF.x + Math.cos(a) * rr, fountainF.y + 1.9 + Math.sin(f * Math.PI) * 0.4 - f * 1.4, fountainF.z + Math.sin(a) * rr); });
      if (q.hallFlags) q.hallFlags.forEach((f, k) => { f.rotation.y = Math.sin(t * 2.4 + k) * 0.3; });
      wash.forEach((p, k) => { p.rotation.x = Math.sin(t * 1.6 + k * 0.9) * 0.18; });
      boats.forEach((b, k) => { b.position.y = b.userData.y0 + Math.sin(t * 1.2 + k * 2) * 0.04; b.rotation.z = Math.sin(t * 0.9 + k) * 0.03; });
      if (clockHands) { const d = new Date(); clockHands[0].rotation.z = -((d.getHours() % 12) + d.getMinutes() / 60) / 12 * Math.PI * 2; clockHands[1].rotation.z = -(d.getMinutes() / 60) * Math.PI * 2; }
      if (P.anim) P.anim(t);
    };
    const LP = curvePts(P.loop, true);
    const isWater = (x, z) => waterAt(x, z) !== null && !T.inside(x, z);
    const shoreList = [];
    for (let i = B.x0; i < B.x1; i++) for (let j = B.z0; j < B.z1; j++) { const x = i + 0.5, z = j + 0.5; if (!T.inside(x, z) || tunAt(x, z)) continue; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (isWater(x + a, z + b) && gy(x, z) - waterAt(x + a, z + b) < 1.0) { shoreList.push([x, z, x + a, z + b]); break; } }
    const shore = (pos) => {
      let best = null, bd = Infinity;
      for (const [x, z, wx, wz] of shoreList) { const d = Math.hypot(x - pos.x, z - pos.z); if (d < bd) { bd = d; best = [x, z, wx, wz]; } }
      if (!best) return null;
      const p = new V3(best[0] + (best[2] - best[0]) * 0.3, 0, best[1] + (best[3] - best[1]) * 0.3); p.center = new V3(best[2], 0, best[3]);
      return p;
    };
    return Object.assign({ colliders, spots, water: waterSpot, ponds, onPath: (x, z) => T.inside(x, z), loop: { x: 11, z0: -11, z1: 11, pts: LP }, vendors, q, noAutoSeats: true, clearance: true, isWater, shore, anim,
      lookout: P.lookout, trickSpots: P.trickSpots, meet: P.meet, mapVer: P.mapVer || 1, spawn: P.spawn, townPlan: P.id }, shapeOut(T, roofs, { secrets: P.secrets, exit: P.exit }));
  }

  // ----- Plan A: "Up the hill" — the town climbs from the river in three terraces to the church and the bastion -----
  const TOWN_A = (() => {
    const R = TWR;
    const inside = [R(-40, -30, 40, 22), R(-3, 22, 3, 36), R(-12, 36, 12, 42), R(-40, 24, 36, 29), R(20, 19, 23, 25), R(-48, -58, 48, -30), R(-48, -78, 48, -58)];
    const rows = [
      townRow(-40, -30, -32, -1.4, 'e', 3, { floors: [3, 2, 3, 3] }),
      townRow(-40, 9.4, -26, 22, 'e', 7, { floors: [2, 3] }),
      townRow(26, 9.4, 40, 22, 'w', 11, { floors: [3, 2, 3] }),
      townRow(30, -30, 40, -1.4, 'w', 13, { floors: [3, 3, 2, 3] }),
      townRow(-26, 17, -6, 22, 'n', 17, { floors: [2, 3] }),
      townRow(6, 17, 19, 22, 'n', 19, { floors: [3, 2] }),
      // the middle town: houses along the north side of the Burggasse, the boutique among them
      townRow(-48, -55, -27, -45.4, 's', 23, { floors: [3, 3, 2, 3] }),
      townRow(-23, -55, -10, -45.4, 's', 67, { floors: [3, 2] }),
      townRow(2, -51.4, 22, -45.4, 's', 29, { floors: [3, 2, 3] }),
      townRow(32, -51.4, 48, -45.4, 's', 31, { floors: [3, 3, 2] }),
      townRow(22, -51.4, 26, -45.4, 's', 37, { floors: [3] }),
      [{ x0: 26, x1: 32, z0: -51.4, z1: -45.4, face: 's', floors: 3, k: 44, timber: true, archRect: R(28, -51.4, 30, -45.4) }],
      townRow(18, -58, 24, -51.4, 'e', 41, { floors: [3] }),
      townRow(38, -58, 48, -51.4, 'w', 43, { floors: [3, 2] }),
      // the upper town
      townRow(-48, -78, -41, -58, 'e', 47, { floors: [2, 3, 2] }),
      townRow(-20, -78, -2, -68, 's', 53, { floors: [2, 3, 2] }),
      townRow(12, -78, 28, -68, 's', 59, { floors: [3, 2] }),
      townRow(40, -78, 48, -58, 'w', 61, { floors: [2, 3] }),
    ];
    // the bakery on the gate square
    rows[1][rows[1].length - 1].shop = { sign: '🥨', awn: '#b8860b' };
    rows[3][0].shop = { sign: '💐', awn: '#c2185b' };
    rows[7][1].shop = { sign: '📚', awn: '#2e7d5b' };
    // the arch through the row of houses into the lemon courtyard
    const ARCH = R(28, -51.4, 30, -45.4);
    return {
      id: 'a', seed: 31, mapVer: 1,
      bounds: { x0: -49, x1: 49, z0: -79, z1: 43 },
      insideFn: (x, z) => inside.some((a) => x > a.x0 && x < a.x1 && z > a.z0 && z < a.z1),
      levels: [
        { rect: R(-48, -58, 48, -30), h: 2 },
        { rect: R(-48, -78, 48, -58), h: 4.5 },
        { rect: R(28, -78, 40, -72), h: 7 },
        { rect: R(-40, 24, 36, 29), h: -1.8 },
        { rect: R(-3, 23, 3, 36), h: 0 },
      ],
      stairs: [
        { rect: R(-1, -30, 7, -22), axis: 'z', h0: 2, h1: 0, n: 16 },
        { rect: R(20, 19, 23, 25), axis: 'z', h0: 0, h1: -1.8, n: 8 },
        { rect: R(-40, -66, -36, -58), axis: 'z', h0: 4.5, h1: 2, n: 12 },
        { rect: R(12, -66, 15.5, -58), axis: 'z', h0: 4.5, h1: 2, n: 12 },
        { rect: R(30, -72, 32, -66), axis: 'z', h0: 7, h1: 4.5, n: 12 },
      ],
      ramps: [{ rect: R(-32, -30, -28, -14), axis: 'z', h0: 2, h1: 0 }],
      tunnels: [
        { id: 'cistern', rects: [R(-16, -38, 18, -32), R(14, -32, 16, -30)], floor: 0, ceil: 1.9 },
        { id: 'bridge', rects: [R(-3, 24, 3, 29)], floor: -1.8, ceil: 1.7 },
      ],
      water: [{ rect: R(-120, 29, 120, 36), level: -2.3, flowAxis: 'x' }],
      decks: [R(-3, 29, 3, 36)],
      flow: [0.45, 0],
      houses: rows,
      passages: [ARCH, R(-2, 17, 2, 23)],
      bigs: [
        { kind: 'townhall', rect: R(-14, -30, -3, -22) },
        { kind: 'church', rect: R(-34, -76, -22, -63) },
        { kind: 'museum', rect: R(0, -76, 10, -67) },
        { kind: 'gate', rect: R(-6, 17, 6, 23), pass: 4, towers: true },
      ],
      shops: [
        { vendor: 'cafe', x0: -28, x1: -16, z0: -14, z1: -4, floors: 3, wall: '#f3dcb6', roof: '#a24b35', awn: '#2e7d32', floor: 'tiles', counter: '#6d4c3a', rug: '#2e7d32', keeper: { shirt: '#fafafa', hair: '#3e2723' } },
        { vendor: 'boutique', x0: -10, x1: 2, z0: -55, z1: -45.4, floors: 3, wall: '#e3d4ee', roof: '#6f4a3c', awn: '#8e24aa', counter: '#f8bbd0', shelf: '#f3e5f5', rug: '#ce93d8', inner: '#fff0f6', keeper: { shirt: '#8e24aa', hair: '#ffcc80' } },
      ],
      streets: [
        { id: 'blvd', axis: 'x', c: 4, a0: -40, a1: 40, lanes: 4, tram: true, h: 0, ext: 44 },
        { id: 'burg', axis: 'x', c: -42, a0: -48, a1: 48, lanes: 2, h: 2, ext: 4 },
      ],
      crossings: [
        { street: 'blvd', at: -14, w: 3.4, name: 'the boulevard, west' },
        { street: 'blvd', at: 18, w: 4.2, name: 'the boulevard, east', phase: 0.55 },
        { street: 'burg', at: 3, w: 3, name: 'the Burggasse', phase: 0.2 },
        { street: 'burg', at: -34, w: 2.4, name: 'the Burggasse, west', phase: 0.75 },
      ],
      kindAt: (x, z) => {
        if (z > 24 && z < 29) return 'quay';
        if (x > -28 && x < -14 && z > -30 && z < -14 && !(x > -32 && x < -28)) return 'garden';
        if (x > 24 && x < 38 && z > -58 && z < -51.4) return 'brick';
        if (x > -16 && x < 24 && z > -38.6 && z < -30) return 'slab';
        if (z < -58) return x > 28 && x < 40 && z < -72 ? 'cobbleDark' : 'gravel';
        if (x > -14 && x < 30 && z > -22 && z < -1.4) { const d = Math.hypot(x - 8, z + 12); if (Math.abs(d - 4.6) < 0.5 || Math.abs(d - 7.6) < 0.5) return 'cobbleDark'; }
        return null;
      },
      solidAreas: [],
      plaza: { x: 8, z: -12, r: 6.5 },
      spawn: { x: 0, z: 38 }, exit: { x: 0, z: 41.4 },
      lookout: { x0: -30, x1: 30, z0: -62, z1: -58 },
      cat: [-9, 2.6, 22.6],
      puddles: [[-4, -6], [14, -18], [20, -8], [-8, 12], [10, 13], [-2, -36], [-30, -40], [24, -36]],
      sniff: [[-12, -20, 'planter'], [26, -20, 'hydrant'], [-2, -3, 'lamppost'], [-36, -10, 'hydrant'], [-24, -26, 'planter'], [16, 12, 'lamppost'], [-18, 12, 'hydrant'],
        [-20, -36, 'planter'], [30, -38, 'lamppost'], [-6, -62, 'planter'], [20, -62, 'hydrant'], [-30, 26.5, 'planter'], [26, 26.5, 'hydrant']],
      hiddenSpots: [[-10, -33.8, 'cistern', 'planter', 0], [31, -55, 'courtyard', 'planter'], [34, -75, 'bastion', 'hydrant'], [1.5, 27.5, 'bridge', 'hydrant', -1.8]],
      secrets: [
        { id: 'cistern', under: true, name: 'The old cistern', rects: [R(-16, -38, 18, -32)], hint: 'Behind the town hall square there is a little iron door in the wall. My grandad said the whole old town once drank from what is down there.' },
        { id: 'courtyard', high: true, name: 'The lemon courtyard', rects: [R(24, -58, 38, -51.4)], hint: 'One house on the Burggasse has an archway right through it. Cats go in there and come out smelling of lemons.' },
        { id: 'bastion', high: true, name: 'The old bastion', rects: [R(28, -78, 40, -72)], hint: 'Up by the church, behind the last houses, a narrow stair climbs the old town wall. The view from the top is the best in the whole town.' },
        { id: 'bridge', under: true, name: 'Under the old bridge', rects: [R(-3, 24, 3, 29)], hint: 'The boatmen used to sit under the old stone bridge, out of the rain. There are steps down to the river from the gate square.' },
      ],
      meet: [['the fountain', 10.6, -7.4], ['the river quay', -14, 26.5], ['Café Pfote', -22, -2.6], ['the church square', -16, -61], ['the lemon courtyard', 31, -54, 'courtyard']],
      trickSpots: [
        { id: 'busk', trick: 'bow', x: 14.4, z: -15, r: 1.3, kind: 'busk', text: 'Bow to the music', walk: true },
        { id: 'bakery', trick: 'beg', x: -24.6, z: (rows[1][rows[1].length - 1].z0 + rows[1][rows[1].length - 1].z1) / 2, r: 1.2, kind: 'bakery', text: 'Sit pretty', daily: true },
        { id: 'well', trick: 'speak', x: 34.4, z: -55.2, r: 1.2, kind: 'well', text: 'Bark down the well', daily: true },
      ],
      loop: [[0, 12.5], [14, 11.5], [18, 10], [18, 4], [18, -1], [17, -8], [14, -19], [2, -20], [-6, -18], [-10, -10], [-14, -2], [-14, 4], [-14, 10], [-8, 13]],
      noRail: [],
      dress(K) {
        const { sb, solid, round, gy, linden, townLamp, tub, bench, bikeRack, posterColumn, cafeTables, fountain, stringLights, market, maypole, tramStop, flowerStand, well, telescope, bigLinden, bed, barrels, lantern, laundry, musician, painter, fisher, ivy, boatAt, boats } = K;
        // ----- the market square -----
        fountain(8, -12);
        market(8, -4.4);
        stringLights([-19, -15.5, -12], -13.6, 29.6);
        for (const [x, z] of [[-12, -20.5], [28, -20.5], [-12, -2.6], [28.4, -2.6]]) linden(x, z, 1.05);
        for (const [x, z] of [[1, -17], [15, -17], [1, -7], [15, -7]]) townLamp(x, z);
        posterColumn(24.5, -13);
        bikeRack(20, -2.4);
        musician(16.2, -16, -0.6);
        for (const [x, z] of [[-6, -21], [12, -21]]) tub(x, z);
        // the door to the cistern, set in the wall below the upper square
        { const x = 15, z = -30; sb(x, 1.3, z + 0.12, 2.6, 0.3, 0.3, '#8d8170'); for (const s of [-1, 1]) sb(x + s * 1.15, 0.7, z + 0.12, 0.3, 1.4, 0.3, '#8d8170');
          for (let k = 0; k < 5; k++) sb(x - 0.8 + k * 0.4, 0.75, z + 0.05, 0.06, 1.4, 0.06, '#2f2f2f'); lantern(x + 1.5, 1.3, z + 0.35); ivy(x - 2.6, x + 2.6, z + 0.03, 0.2, 1.9); }
        // ----- café terrace in front of the café -----
        cafeTables([[-26, -2.6, '#2e7d32'], [-18.2, -2.6, '#c62828']]);
        // the garden behind, along the ramp
        for (const [x, z] of [[-24, -27], [-18, -25], [-22, -19]]) linden(x, z, 0.9);
        bed(-26.5, -22.5, -23, -20.5); bed(-19, -18.6, -15.5, -16.6);
        bench(-17, -21, -Math.PI / 2);
        // ----- the gate square -----
        maypole(-7, 14.5); tramStop(10, 10.6); flowerStand(-24, 9.8, -19, 11.6);
        for (const [x, z] of [[-6, 15.6], [6, 15.6]]) bench(x, z, Math.PI);
        for (const [x, z] of [[-3.5, 11], [3.5, 11]]) townLamp(x, z);
        for (const x of [-3, 3]) tub(x, 16.2);
        linden(16, 14, 0.9); linden(-20, 15.2, 0.85);
        // the stone parapets along the bridge; boats on the river; a fisherman on the quay
        for (const s of [-1, 1]) { for (let z = 23; z < 36; z += 1) sb(s * 2.9, 0.45, z + 0.5, 0.25, 0.9, 1, '#c4b9a3'); sb(s * 2.9, 0.95, 29.5, 0.34, 0.1, 13, '#a99e8b'); solid(s * 2.9 - 0.15, 29, s * 2.9 + 0.15, 36);
          for (const z of [30, 35]) { sb(s * 2.9, 1.4, z, 0.14, 1.1, 0.14, '#2f3b36'); lantern(s * 2.9, 2.05, z); } }
        for (const x of [-2, 2]) { sb(x, -1.2, 32.5, 1.1, 2.0, 7, '#a99e8b'); }
        for (const [x, c] of [[-24, '#2e6b8f'], [-10, '#a33b2f'], [12, '#3f7f4a'], [27, '#c9a227']]) { const b = boatAt(x, 30.4, c, Math.PI / 2, -2.3); b.userData.y0 = -2.3; boats.push(b); sb(x, -1.7, 28.9, 0.03, 0.03, 0.6, '#d7ccc8'); }
        fisher(-30, 28.2, 0, -1.8);
        for (let x = -38; x < 36; x += 6) if (Math.abs(x) > 4) { sb(x, -1.55, 28.7, 0.32, 0.5, 0.32, '#3d4a52'); round(x, 28.7, 0.2); }
        for (const [x, z] of [[-34, 25.2], [-33.2, 25.2]]) { sb(x, -1.55, z, 0.55, 0.5, 0.55, '#a1785a'); } solid(-34.4, 24.8, -32.8, 25.6);
        bench(-20, 24.7, 0, 'dark', -1.8); bench(30, 24.7, 0, 'dark', -1.8);
        for (const x of [-26, 10, 30]) lantern(x, -0.4, 24.3);
        // ----- the cistern: rows of columns, a long channel of clear water, lanterns, an old stone dog with coins at its feet -----
        { const y0 = 0;
          for (let x = -14; x <= 16; x += 4) for (const z of [-37.4, -32.6]) { sb(x, y0 + 0.95, z, 0.6, 1.9, 0.6, '#9c9282'); sb(x, y0 + 1.85, z, 0.9, 0.12, 0.9, '#8a8072'); sb(x, y0 + 0.08, z, 0.8, 0.16, 0.8, '#8a8072'); round(x, z, 0.4); }
          for (let x = -14; x < 16; x += 4) { sb(x + 2, y0 + 1.75, -37.4, 3.4, 0.3, 0.5, '#968c7c'); sb(x + 2, y0 + 1.55, -37.4, 2.4, 0.2, 0.5, '#968c7c'); }
          const CW = waterize(new THREE.MeshLambertMaterial({ color: '#7ad7f0', emissive: '#1fb3e0', emissiveIntensity: 0.55 }), 'still');
          sb(1, y0 + 0.18, -35, 30, 0.36, 1.2, '#8a8072'); box(K.root, 29.4, 0.04, 0.9, CW, 1, y0 + 0.34, -35); solid(-14, -35.6, 16, -34.4);
          const sx = -15; sb(sx, y0 + 0.4, -35, 0.6, 0.8, 0.9, '#a99e8b'); round(sx, -35, 0.6); const d = pivot(K.root, sx, y0 + 0.8, -35); d.rotation.y = Math.PI / 2; const BR = '#8f9a8a'; box(d, 0.36, 0.34, 0.7, BR, 0, 0.4, 0); box(d, 0.32, 0.32, 0.32, BR, 0, 0.66, 0.36); box(d, 0.1, 0.3, 0.1, BR, -0.12, 0.15, 0.25); box(d, 0.1, 0.3, 0.1, BR, 0.12, 0.15, 0.25);
          for (let k = 0; k < 9; k++) sb(-12 + k * 3.2, y0 + 0.37, -35 + (k % 2 ? 0.3 : -0.3), 0.12, 0.03, 0.12, '#f1c40f');
          for (let x = -12; x <= 14; x += 4) { lantern(x, y0 + 1.55, -37.75); lantern(x, y0 + 1.55, -32.25); }
        }
        // where the boulevard leaves town: a gateway in the wall at each end
        for (const x of [-40.5, 40.5]) { for (const s of [-1, 1]) sb(x, 2.4, 4 + s * 4.6, 1.6, 4.8, 1.4, '#d4c6ab'); sb(x, 4.3, 4, 1.6, 1.1, 10.6, '#d4c6ab'); sb(x, 4.95, 4, 1.9, 0.2, 10.9, '#b9ab93'); }
        // ----- the upper square: a balustraded lookout, a coin telescope, the big linden -----
        telescope(-8, -59.4, 0); telescope(18, -59.4, 0);
        for (const x of [-26, -12, 4, 22]) townLamp(x, -60.2);
        bigLinden(-6, -64.5);
        bench(-12, -61, Math.PI); bench(6, -61, Math.PI);
        well(-28, -60.4);
        bed(-20, -66.5, -16, -64); bed(14, -66, 18, -63.4);
        painter(-15, -67, Math.PI * 0.85);
        // the bastion: a flag, a cannon, a telescope, and the whole town below
        { const y = 7; sb(34, y + 2.5, -76.6, 0.14, 5, 0.14, '#5d4037'); sb(34.8, y + 4.6, -76.6, 1.4, 0.8, 0.06, '#c62828'); sb(34.8, y + 4.6, -76.58, 0.5, 0.4, 0.07, '#f1c40f'); round(34, -76.6, 0.15);
          sb(36.5, y + 0.4, -74, 1.6, 0.5, 0.6, '#3a3a3a'); sb(37.4, y + 0.5, -74, 0.8, 0.3, 0.3, '#2b2b2b'); for (const s of [-1, 1]) sb(36.5 + s * 0.5, y + 0.3, -74, 0.5, 0.5, 0.7, '#6d4c41'); solid(35.4, -74.5, 37.9, -73.5);
          telescope(31, -73, 0); bench(38, -76.5, -Math.PI / 2, 'wood', y); }
        // ----- the middle town: the square above the stairs, benches, lanterns -----
        for (const x of [-12, 0, 12]) townLamp(x, -31.2);
        for (const x of [-18, 20]) tub(x, -37.4);
        bench(-6, -37.6, 0); bench(8, -37.6, 0);
        for (const [x, z] of [[-40, -37], [-26, -37]]) linden(x, z, 0.9);
        bench(-44, -33, Math.PI / 2); townLamp(-36, -33);
        // the lemon courtyard
        { const y = 2; well(34.4, -56.6); laundry(25, 31, -53, y);
          for (const [x, z, c] of [[25, -57, '#e53950'], [37, -57, '#ffb74d'], [37, -52.4, '#f48fb1']]) { sb(x, y + 0.25, z, 0.55, 0.5, 0.55, '#b0623c'); sb(x, y + 0.6, z, 0.4, 0.3, 0.4, '#5aa64a'); for (let k = 0; k < 3; k++) sb(x - 0.12 + k * 0.12, y + 0.82, z, 0.12, 0.12, 0.12, c); round(x, z, 0.35); }
          sb(27, y + 0.35, -56.8, 0.8, 0.7, 0.8, '#b0623c'); sb(27, y + 1.1, -56.8, 0.14, 0.8, 0.14, '#6b4f36'); sb(27, y + 1.8, -56.8, 1.3, 0.9, 1.3, '#4f8f3c'); for (let k = 0; k < 6; k++) sb(27 + (hash2(k, 1) - 0.5) * 1.1, y + 1.5 + hash2(k, 2) * 0.8, -56.8 + (hash2(k, 3) - 0.5) * 1.1, 0.16, 0.16, 0.16, '#f1d54a'); round(27, -56.8, 0.5);
          bench(31, -57.4, 0, 'wood'); lantern(28.4, y + 2.2, -51.6);
          const c2 = buildCritter('cat', '#e0a060'); c2.position.set(31.4, y + 0.48, -57.45); K.root.add(c2); }
        // the tunnel mouths for the Burggasse at both ends
        for (const s of [-1, 1]) { const x = s * 50.5; sb(x, 2 + 1.8, -42, 3, 3.6, 4.2, '#1c1a18'); sb(x - s * 1.6, 2 + 2.1, -42, 0.4, 4.2, 5.6, '#b9ab93'); sb(x, 2 + 4.1, -42, 3.6, 0.6, 5.6, '#b9ab93'); }
      },
    };
  })();

  // ----- Plan B: "Water and roofs" — a canal through the town, three streets of different widths, a castle hill, a harbour under the ground -----
  const TOWN_B = (() => {
    const R = TWR;
    const inside = [R(-56, -70, 56, 34), R(10, 34, 32, 42)];
    const rows = [
      // the south wall: houses with their backs to it
      townRow(-56, 26, -19.4, 34, 'n', 101, { floors: [3, 2, 3] }),
      townRow(-12.6, 26, -5.4, 34, 'n', 103, { floors: [3] }),
      townRow(5.4, 28, 16, 34, 'n', 107, { floors: [3, 2] }),
      townRow(26, 28, 37.1, 34, 'n', 109, { floors: [2, 3] }),
      townRow(42.9, -14, 56, 34, 'w', 113, { floors: [3, 3, 2, 3] }),
      // the east side of the canal square
      townRow(26, -14, 37.1, 8, 'w', 127, { floors: [3, 2, 3] }),
      // the old quarter west of the Brückenstraße: the town hall street and the courtyard
      townRow(-56, -36, -48, -14, 'e', 131, { floors: [3, 3, 2] }),
      townRow(-48, -20, -44, -14, 's', 137, { floors: [3] }),
      [{ x0: -44, x1: -38, z0: -20, z1: -14, face: 's', floors: 3, k: 51, timber: true, archRect: R(-42, -20, -40, -14) }],
      townRow(-38, -20, -34, -14, 's', 139, { floors: [2] }),
      townRow(-34, -20, -27, -14, 's', 141, { floors: [3] }),
      townRow(-24, -20, -19.4, -14, 's', 143, { floors: [3] }),
      townRow(-48, -36, -34, -30, 's', 149, { floors: [3, 2] }),
      townRow(-56, -2, -50, 26, 'e', 151, { floors: [3, 2, 3] }),
      // north of the canal
      townRow(-12.6, -66, -5.4, -40, 'w', 157, { floors: [3, 3, 2] }),
      townRow(-24, -66, -19.4, -40, 'e', 163, { floors: [3, 2, 3] }),
      townRow(20, -66, 37.1, -52, 's', 169, { floors: [3, 2] }),
      townRow(42.9, -66, 56, -40, 'w', 173, { floors: [3, 2, 3, 3] }),
    ];
    rows[13][1].shop = { sign: '🥨', awn: '#b8860b' };
    rows[4][2].shop = { sign: '💐', awn: '#c2185b' };
    rows[14][1].shop = { sign: '📚', awn: '#2e7d5b' };
    const bakery = rows[13][1];
    return {
      id: 'b', seed: 47, mapVer: 1,
      bounds: { x0: -57, x1: 57, z0: -71, z1: 43 },
      insideFn: (x, z) => inside.some((a) => x > a.x0 && x < a.x1 && z > a.z0 && z < a.z1),
      levels: [
        { rect: R(-56, -70, -24, -36), h: 2.5 },
        { rect: R(-56, -70, -36, -52), h: 5 },
        { rect: R(-14, -28, -6, -25), h: -1.8 },
        { rect: R(6, -28, 37, -25), h: -1.8 },
        { rect: R(43, -28, 56, -25), h: -1.8 },
        { rect: R(18, -28, 21, -25), h: 0 },
        { rect: R(30, -28, 33, -25), h: 0 },
        { rect: R(-34, -30, -27, -22), h: 3.5 },
        { rect: R(-24, -30, -20, -22), h: 3.5 },
        { rect: R(-27, -28, -24, -26), h: 3.5 },
      ],
      stairs: [
        { rect: R(-12, -25, -9.5, -20), axis: 'z', h0: -1.8, h1: 0, n: 9 },
        { rect: R(21, -25, 23.5, -20), axis: 'z', h0: -1.8, h1: 0, n: 9 },
        { rect: R(43.2, -25, 45.6, -20), axis: 'z', h0: -1.8, h1: 0, n: 9 },
        { rect: R(-40, -52, -36, -44), axis: 'z', h0: 5, h1: 2.5, n: 12 },
        { rect: R(-42, -30, -34, -28), axis: 'x', h0: 0, h1: 3.5, n: 16 },
      ],
      ramps: [{ rect: R(-30, -52, -26, -36), axis: 'z', h0: 2.5, h1: 0 }],
      tunnels: [
        { id: 'harbour', rects: [R(46, -24, 56, -15), R(48, -25, 50, -24)], floor: -1.8, ceil: 1.7 },
        { id: 'roofbridge', rects: [R(-27, -28, -24, -26)], floor: 0, ceil: 3.2 },
        { id: 'fb1', rects: [R(18, -28, 21, -25)], floor: -1.8, ceil: 1.7 },
        { id: 'fb2', rects: [R(30, -28, 33, -25)], floor: -1.8, ceil: 1.7 },
      ],
      water: [{ rect: R(-14, -34, 70, -28), level: -2.4, flowAxis: 'x' }],
      decks: [R(18, -34, 21, -28), R(30, -34, 33, -28), R(-5.4, -34, 5.4, -28), R(37.1, -34, 42.9, -28)],
      flow: [0.35, 0],
      houses: rows,
      passages: [R(19, 28, 23, 34)],
      bigs: [
        { kind: 'townhall', rect: R(-44, -10, -32, -2) },
        { kind: 'church', rect: R(8, -66, 20, -53) },
        { kind: 'museum', rect: R(26, -52, 36, -43) },
        { kind: 'gate', rect: R(16, 28, 26, 34), pass: 4 },
        { kind: 'castle', rect: R(-54, -68, -42, -60), y: 5, build: (K, b) => {
          const { sb, solid, round } = K, y = 5, r = b.rect;
          // a ruined castle: broken walls, a round-ish keep, a gateway, ivy
          const ST = '#c9bb9f', ST2 = '#b5a78b';
          for (let x = r.x0; x < r.x1; x++) { const hh = 2 + ((x * 7) % 5) * 0.5; sb(x + 0.5, y + hh / 2, r.z0 + 0.5, 1, hh, 1, x % 2 ? ST : ST2); }
          for (let z = r.z0; z < r.z1; z++) { const hh = 1.5 + ((z * 3) % 4) * 0.6; sb(r.x0 + 0.5, y + hh / 2, z + 0.5, 1, hh, 1, z % 2 ? ST : ST2); sb(r.x1 - 0.5, y + hh / 2, z + 0.5, 1, hh * 0.8, 1, z % 2 ? ST2 : ST); }
          const kx = r.x0 + 3.5, kz = r.z0 + 3.5;
          sb(kx, y + 4.5, kz, 5, 9, 5, ST); sb(kx, y + 9.3, kz, 5.6, 0.6, 5.6, ST2); for (let k = 0; k < 8; k++) sb(kx - 2.4 + (k % 4) * 1.6, y + 9.9, kz + (k < 4 ? -2.4 : 2.4), 0.8, 0.7, 0.6, ST);
          for (const yy of [3, 6]) sb(kx, y + yy, kz + 2.52, 0.6, 1.0, 0.06, '#2f2a24');
          sb(kx + 2.8, y + 11, kz, 0.14, 4, 0.14, '#5d4037'); sb(kx + 3.6, y + 12.4, kz, 1.4, 0.8, 0.06, '#3d7fd6'); sb(kx + 3.6, y + 12.4, kz + 0.02, 0.5, 0.4, 0.07, '#ffffff');
          for (let k = 0; k < 30; k++) sb(r.x0 + 0.48, y + 0.4 + (k % 6) * 0.3, r.z0 + 1 + (k * 0.27) % (r.z1 - r.z0 - 2), 0.06, 0.3, 0.3, k % 2 ? '#4f8f3c' : '#5fa04a');
          solid(r.x0, r.z0, r.x1, r.z0 + 1); solid(r.x0, r.z0, r.x0 + 1, r.z1); solid(r.x1 - 1, r.z0, r.x1, r.z1); solid(kx - 2.5, kz - 2.5, kx + 2.5, kz + 2.5);
          round(r.x0 + 6, r.z1 - 0.5, 0.01);
        } },
      ],
      shops: [
        { vendor: 'cafe', x0: 8, x1: 20, z0: -24, z1: -14, floors: 3, wall: '#f4e3a1', roof: '#9a5a3a', awn: '#2e7d32', floor: 'tiles', counter: '#6d4c3a', rug: '#2e7d32', keeper: { shirt: '#fafafa', hair: '#3e2723' } },
        { vendor: 'boutique', x0: 24, x1: 36, z0: -24, z1: -14, floors: 3, wall: '#bcd2e4', roof: '#5b6770', awn: '#8e24aa', counter: '#f8bbd0', shelf: '#f3e5f5', rug: '#ce93d8', inner: '#fff0f6', keeper: { shirt: '#8e24aa', hair: '#ffcc80' } },
      ],
      streets: [
        { id: 'lang', axis: 'z', c: 0, a0: -70, a1: 34, lanes: 4, tram: true, tramAt: [2.85], h: 0, ext: 34 },
        { id: 'brueck', axis: 'z', c: -16, a0: -70, a1: 34, lanes: 2, h: 0, ext: 34 },
        { id: 'gerber', axis: 'z', c: 40, a0: -70, a1: 34, lanes: 1, oneWay: 1, h: 0, ext: 34 },
      ],
      crossings: [
        { street: 'lang', at: 16, w: 3.4, name: 'the Lange Straße, south' },
        { street: 'lang', at: -18, w: 4.6, name: 'the Lange Straße by the canal', phase: 0.5 },
        { street: 'lang', at: -37, w: 3.6, name: 'the Lange Straße, north', phase: 0.15 },
        { street: 'brueck', at: 6, w: 2.6, name: 'the Brückenstraße', phase: 0.3 },
        { street: 'brueck', at: -38, w: 2.8, name: 'the Brückenstraße, north', phase: 0.8 },
        { street: 'gerber', at: -18, w: 2.2, name: 'the Gerbergasse', phase: 0.65 },
        { street: 'gerber', at: -37, w: 2, name: 'the Gerbergasse, north', phase: 0.05 },
      ],
      kindAt: (x, z) => {
        if (z > -28 && z < -25 && !(x > -5.6 && x < 5.6) && !(x > 37 && x < 43)) return 'quay';
        if (x > -34 && x < -20 && z > -30 && z < -22 && !(x > -27 && x < -24 && (z < -28 || z > -26))) return 'garden';
        if (x > -48 && x < -34 && z > -30 && z < -20) return 'brick';
        if (x < -24 && z < -36) return z < -52 && x < -36 ? 'cobbleDark' : 'gravel';
        if (x > 43 && z > -24 && z < -14) return 'cobbleDark';
        if (z > -40 && z < -34) return 'slab';
        if (x > -50 && x < -19.4 && z > -2 && z < 22) { const d = Math.hypot(x + 34, z - 9); if (Math.abs(d - 4.6) < 0.5 || Math.abs(d - 7.6) < 0.5) return 'cobbleDark'; }
        return null;
      },
      plaza: { x: -34, z: 9, r: 6.5 },
      spawn: { x: 21, z: 37.5 }, exit: { x: 21, z: 41.4 },
      lookout: { x0: -56, x1: -36, z0: -57, z1: -52 },
      cat: [-30, 4.1, -26],
      puddles: [[-28, 4], [-40, 16], [14, 0], [24, 12], [10, -8], [-8, 20], [48, -18], [-24, -38]],
      sniff: [[-24, 18, 'planter'], [-46, 2, 'hydrant'], [8, 22, 'lamppost'], [30, 18, 'hydrant'], [10, -11, 'planter'], [-8, -10, 'lamppost'], [44, -6, 'hydrant'],
        [12, -38, 'planter'], [40, -38, 'lamppost'], [-10, -37, 'hydrant'], [-34, -40, 'planter'], [-50, -56, 'planter'], [26, -26.8, 'hydrant']],
      hiddenSpots: [[48.6, -18, 'harbour', 'planter', -1.8], [-22, -24, 'rooftops', 'planter'], [-45, -55, 'castle', 'hydrant'], [-36, -23, 'courtyard', 'planter'], [32.5, -25.5, 'bridge', 'planter', -1.8]],
      secrets: [
        { id: 'harbour', under: true, name: 'The smugglers’ harbour', rects: [R(46, -24, 56, -15)], hint: 'Down on the towpath by the Gerbergasse there is a low arch in the wall. The old ropemakers swore boats once came right in under the houses.' },
        { id: 'rooftops', high: true, name: 'The rooftop gardens', rects: [R(-34, -30, -20.5, -22)], hint: 'In a courtyard behind the town hall street, a stair climbs to the roofs. People up there grow tomatoes and keep pigeons, and there is a little bridge over the alley.' },
        { id: 'castle', high: true, name: 'The castle ruin', rects: [R(-56, -70, -36, -52)], hint: 'The hill in the north-west has a ruined castle on top. Go up the long ramp, then the steps: the view from the top is the best in town.' },
        { id: 'courtyard', name: 'The ropemakers’ courtyard', rects: [R(-48, -30, -34, -20)], hint: 'One house on the town hall street has an archway right through it. There is a well in the courtyard behind, and a stair nobody uses.' },
        { id: 'bridge', under: true, name: 'Under the footbridge', rects: [R(30, -28, 33, -25)], hint: 'Walk the towpath east from the café steps. Under the second little footbridge the boatmen left something behind, out of the rain.' },
      ],
      meet: [['the fountain', -31.4, 13.6], ['the canal towpath', 12, -26.8], ['Café Pfote', 14, -11.6], ['the castle', -46, -55, 'castle'], ['the ropemakers’ courtyard', -42, -24, 'courtyard']],
      trickSpots: [
        { id: 'busk', trick: 'bow', x: 13.2, z: 1.4, r: 1.3, kind: 'busk', text: 'Bow to the music', walk: true },
        { id: 'bakery', trick: 'beg', x: bakery.x1 + 1.2, z: (bakery.z0 + bakery.z1) / 2, r: 1.2, kind: 'bakery', text: 'Sit pretty', daily: true },
        { id: 'well', trick: 'speak', x: -44, z: -26.4, r: 1.2, kind: 'well', text: 'Bark down the well', daily: true },
      ],
      loop: [[21, 24], [10, 20], [7.5, 10], [8, -9], [20, -11], [24, -6], [22, 4], [24, 16]],
      dress(K) {
        const { sb, solid, round, gy, linden, townLamp, tub, bench, bikeRack, posterColumn, cafeTables, fountain, stringLights, market, maypole, flowerStand, well, telescope, bigLinden, bed, barrels, lantern, laundry, musician, painter, fisher, ivy, boatAt, boats } = K;
        // ----- the market square by the town hall -----
        fountain(-34, 9);
        market(-34, 18.6);
        stringLights([2, 6, 22], -49.6, -20);
        for (const [x, z] of [[-48, 0], [-22, 0], [-48, 21], [-22, 21.4]]) linden(x, z, 1.05);
        for (const [x, z] of [[-41, 4], [-27, 4], [-41, 14], [-27, 14]]) townLamp(x, z);
        posterColumn(-46, 11); bikeRack(-30, -0.6);
        flowerStand(-49.4, 22.6, -44.6, 24.4);
        // ----- the canal square: café terrace, trees, the busker, a maypole -----
        cafeTables([[10.4, -11.8, '#2e7d32'], [17.6, -11.8, '#c62828'], [28, -11.8, '#8e24aa']]);
        musician(15, 3.4, Math.PI);
        maypole(10, 14);
        for (const [x, z] of [[8, 0], [22, 0], [8, 24], [33, 22]]) linden(x, z, 1.0);
        for (const [x, z] of [[14, 8], [22, 10], [10, -4], [22, -6]]) townLamp(x, z);
        bench(16, -6.4, Math.PI); bench(18, 18, 0); bench(28, 24, 0);
        bed(12, 18, 16, 20); tub(24, 26); tub(18, 26);
        posterColumn(32, 14);
        // the green strip between the Brückenstraße and the Lange Straße
        for (let z = -18; z <= 22; z += 8) { linden(-9, z, 0.85); }
        for (let z = -14; z <= 18; z += 8) bench(-9, z, Math.PI / 2);
        // ----- the canal: towpath bollards, boats, a fisherman, the footbridges' railings -----
        for (let x = -12; x < 56; x += 5) if (!(x > -6 && x < 6) && !(x > 36 && x < 44) && !(x > 17 && x < 22) && !(x > 29 && x < 34)) { sb(x, -1.55, -27.7, 0.3, 0.5, 0.3, '#3d4a52'); round(x, -27.7, 0.2); }
        for (const [x, c] of [[-8, '#2e6b8f'], [12, '#a33b2f'], [26, '#3f7f4a'], [48, '#c9a227']]) { const b = boatAt(x, -29.2, c, Math.PI / 2, -2.4); b.userData.y0 = -2.4; boats.push(b); }
        fisher(10, -27, Math.PI, -1.8);
        for (const x of [-5.3, 5.3, 37.2, 42.8]) { for (let z = -33.5; z < -28; z += 1) sb(x, 0.45, z, 0.25, 0.9, 1, '#c4b9a3'); sb(x, 0.95, -31, 0.34, 0.1, 6, '#a99e8b'); }
        for (const [x0, x1] of [[18, 21], [30, 33]]) for (const x of [x0 + 0.15, x1 - 0.15]) { sb(x, 0.5, -31, 0.14, 1, 6, '#2f3b36'); solid(x - 0.12, -34, x + 0.12, -28); }
        for (const x of [-10, 10, 28, 50]) lantern(x, -0.6, -25.4);
        bench(8, -25.9, Math.PI, 'dark', -1.8); bench(44, -25.9, Math.PI, 'dark', -1.8);
        // the north bank: a promenade with trees
        for (const x of [-8, 12, 26, 48]) linden(x, -38.5, 0.85);
        for (const x of [16, 36]) bench(x, -38.6, 0);
        // ----- the harbour under the houses: a basin, a boat, crates, a treasure chest, lanterns -----
        { const y = -1.8;
          const HW = waterize(new THREE.MeshLambertMaterial({ color: '#5fb6d8', emissive: '#1a7aa0', emissiveIntensity: 0.45 }), 'still');
          sb(53, y + 0.2, -19.5, 5, 0.4, 8.2, '#8a8072'); box(K.root, 4.4, 0.04, 7.6, HW, 53, y + 0.38, -19.5); solid(50.5, -23.6, 55.5, -15.4);
          const b = boatAt(53, -19.5, '#6d4c41', 0, y + 0.2); b.userData.y0 = y + 0.2; boats.push(b);
          for (const [x, z] of [[47, -23], [47.7, -23], [47, -22.3]]) sb(x, y + 0.3, z, 0.6, 0.6, 0.6, '#a1785a'); solid(46.6, -23.4, 48.1, -21.9);
          sb(47.4, y + 0.3, -16.2, 1.0, 0.6, 0.7, '#8d5a34'); sb(47.4, y + 0.65, -16.2, 1.04, 0.12, 0.74, '#d4af37'); sb(47.4, y + 0.45, -15.84, 0.2, 0.2, 0.04, '#f1c40f'); solid(46.8, -16.6, 48, -15.8);
          for (const z of [-23, -19, -15.6]) { lantern(46.3, y + 1.3, z); lantern(55.7, y + 1.3, z); }
          for (let k = 0; k < 8; k++) sb(49.5 + (k % 2) * 0.3, y + 0.03, -22 + k * 0.8, 0.12, 0.03, 0.12, '#f1c40f');
        }
        // the yard above it
        barrels(45.2, -19.6); bed(43.2, -18, 45.6, -15); tub(44.4, -13.4);
        // ----- the courtyard, the stair to the roofs, the rooftop gardens and the bridge between them -----
        well(-44, -25); laundry(-47, -41, -21.8, 0);
        for (const [x, z, c] of [[-47, -29, '#e53950'], [-35, -21, '#ffb74d']]) { sb(x, 0.25, z, 0.55, 0.5, 0.55, '#b0623c'); sb(x, 0.6, z, 0.4, 0.3, 0.4, '#5aa64a'); for (let k = 0; k < 3; k++) sb(x - 0.12 + k * 0.12, 0.82, z, 0.12, 0.12, 0.12, c); round(x, z, 0.35); }
        bench(-38, -21, Math.PI);
        { const y = 3.5;
          // the roof blocks' walls get windows; up top: tomato beds, a pigeon loft, deck chairs, string lights
          for (const [x0, x1] of [[-34, -27], [-24, -20]]) { for (let x = x0 + 0.8; x < x1 - 0.5; x += 1.4) { sb(x, 1.9, -21.96, 0.6, 0.8, 0.06, '#f8f4ec'); sb(x, 1.9, -21.94, 0.46, 0.64, 0.07, '#7fb3d9'); sb(x, 0.95, -21.96, 0.9, 1.2, 0.06, '#6d4c3a'); } }
          bed(-33.4, -29.4, -30, -27.6); bed(-29.6, -24.4, -27.4, -22.6);
          sb(-22.2, y + 0.8, -28.6, 2.0, 1.6, 1.6, '#c8a165'); sb(-22.2, y + 1.7, -28.6, 2.3, 0.2, 1.9, '#8a3f2e'); for (let k = 0; k < 3; k++) sb(-22.9 + k * 0.7, y + 1.0, -27.78, 0.3, 0.3, 0.04, '#2f2a24'); solid(-23.3, -29.4, -21.1, -27.8);
          for (let k = 0; k < 5; k++) { const pg = buildCritter('pigeon'); pg.position.set(-23 + k * 0.4, y + (k % 2 ? 1.8 : 0), -27.4 + (k % 3) * 0.3); pg.rotation.y = k; K.root.add(pg); }
          for (const x of [-32, -30.6]) { sb(x, y + 0.25, -24, 0.6, 0.12, 1.2, '#4f8fbf'); sb(x, y + 0.5, -23.4, 0.6, 0.5, 0.1, '#4f8fbf'); } solid(-32.4, -24.6, -30.2, -23.2);
          stringLights([-26], -33.6, -21, 2.6);
          for (const z of [-28, -26]) sb(-25.5, y + 0.5, z, 3, 0.9, 0.12, '#2f3b36');
          sb(-25.5, 0.3, -27, 3, 0.04, 0.04, '#2f3b36');
          telescope(-21.4, -23, -0.4);
          bench(-23, -22.8, Math.PI, 'wood', y);
        }
        // ----- the castle hill: trees on the slope, a bench and a telescope at the top -----
        for (const [x, z] of [[-50, -40], [-44, -43], [-34, -42], [-52, -48], [-28, -60], [-34, -66]]) linden(x, z, 0.9);
        telescope(-48, -53, 0); telescope(-42, -53, 0); bench(-45, -53.4, 0, 'wood', 5);
        for (const x of [-54, -40]) townLamp(x, -54);
        painter(-31, -46, Math.PI * 0.8);
        // the tunnel mouths and gateways where the streets leave town
        for (const [x, w] of [[0, 7.6], [-16, 3.5], [40, 2.6]]) for (const z of [-70.6, 34.6]) { for (const s of [-1, 1]) sb(x + s * (w / 2 + 0.5), 2.2, z, 1.0, 4.4, 1.6, '#b9ab93'); sb(x, 3.9, z, w + 2, 1.0, 1.6, '#b9ab93'); sb(x, 4.5, z, w + 2.3, 0.2, 1.9, '#a99e8b'); }
      },
    };
  })();

  const TOWN_PLANS = { a: TOWN_A, b: TOWN_B };

  // ----- Whispering Forest -----
  function buildForest(root) {
    const colliders = [], spots = [], ponds = [];
    const L = { x: 11, z0: -11, z1: 11 };
    const r = mulberry32(99);
    const q = { glades: [], squirrels: [], fireflies: null, owl: null, snails: null };
    // the old wood, a mossy dell in the west with a giant hollow tree, and a rocky terrace in the north-east with a waterfall
    const DELL = [[-21.5, -6.5], [-29, -8], [-33, -4], [-33, 2.5], [-29.5, 6], [-23, 5.5], [-21.5, 3]];
    const TERRACE = [[15, -21], [19, -25], [26, -25], [29, -21], [28.5, -14.5], [22, -12.5], [17, -15]];
    const GROT = { x0: 23.5, x1: 26, z0: -25, z1: -22.5 };
    const HOLLOW = { x0: -29.4, x1: -26.6, z0: -2.4, z1: 0.4 };
    const { T, roofs } = shapedPlace(root, {
      colliders,
      walk: [coreSquare(), [[-19.5, -6.5], [-23, -9], [-30, -9.5], [-35, -5], [-35, 3], [-31, 7.5], [-24, 7], [-19.5, 4.5]],
        [[9, -19.5], [12, -24], [17, -29], [27, -30], [31.5, -26], [31.5, -14], [25, -10], [19.5, -9.5]]],
      areas: [
        { kind: 'hill', poly: DELL, h: -1.2, step: 0.4, ring: 1 },
        { kind: 'hill', poly: TERRACE, h: 1.6, step: 0.4, ring: 1, steep: [0, 1, 2] },
        { kind: 'flat', rect: GROT, h: 0, under: true },
      ],
      roofs: [{ id: 'waterfall', zone: [{ x0: 21.5, x1: 28, z0: -26, z1: -20 }], under: [GROT], ceil: 1.3 }],
      style: { topA: '#679a4f', topB: '#6fa356', topC: '#619449', side: '#6d5a3e', rock: '#7d7468', outside: '#4f7d3c', outer: { h: 0, b: '#4a7538' },
        tone: (x, z, h) => (h < -0.1 ? (hash2(x, z) < 0.5 ? '#5d9a4a' : '#56914a') : h > 1 ? (hash2(x, z) < 0.5 ? '#76a85a' : '#6e9f52') : null) },
      wall: { h: 1.2, a: '#3e6b35', b: '#35602e' },
      gate: { gate: '#5d4037' },
    });
    const trail = '#a38660';
    drawLoop(root, L, trail, 1.8);
    box(root, 22, 0.04, 1.4, trail, 0, 0.02, 0);
    const branches = [
      { id: 'west', x: -16.6, z: 2, from: [-11, 2] },
      { id: 'north', x: 3, z: -16.6, from: [3, -11] },
      { id: 'east', x: 16.6, z: -6, from: [11, -6] },
    ];
    const faint = '#9a8a62';
    for (const b of branches) {
      const [fx, fz] = b.from;
      if (fz === b.z) box(root, Math.abs(b.x - fx), 0.035, 1.0, faint, (b.x + fx) / 2, 0.018, b.z);
      else box(root, 1.0, 0.035, Math.abs(b.z - fz), faint, b.x, 0.018, (b.z + fz) / 2);
      box(root, 4.6, 0.04, 4.6, '#86b866', b.x, 0.02, b.z);
      const beam = new THREE.Mesh(geo(2.2, 7, 2.2), new THREE.MeshBasicMaterial({ color: '#fff7c2', transparent: true, opacity: 0.12, depthWrite: false }));
      beam.position.set(b.x, 3.5, b.z);
      root.add(beam);
      q.glades.push({ id: b.id, x: b.x, z: b.z, r: 2.4, beam });
      [[-1.4, -1.2], [1.3, -1.4], [1.5, 1.1], [-1.2, 1.5]].forEach(([dx, dz], k) => {
        box(root, 0.08, 0.18, 0.08, '#efe6d8', b.x + dx, 0.09, b.z + dz);
        box(root, 0.2, 0.08, 0.2, k % 2 ? '#e53935' : '#8d6e63', b.x + dx, 0.2, b.z + dz);
      });
      addSpot(root, spots, colliders, b.x + 0.6, b.z - 0.4, 'glade', spotLooks.stump, 0.4);
    }
    const inGlade = (x, z, m = 0) => q.glades.some((g) => Math.hypot(g.x - x, g.z - z) < g.r + m);
    const onBranch = (x, z) => branches.some((b) => {
      const [fx, fz] = b.from;
      return fz === b.z ? Math.abs(z - b.z) < 1.1 && x > Math.min(fx, b.x) && x < Math.max(fx, b.x)
        : Math.abs(x - b.x) < 1.1 && z > Math.min(fz, b.z) && z < Math.max(fz, b.z);
    });
    const ringPath = loopOnPath(L, 1.4);
    const onPath = (x, z) => ringPath(x, z) || (Math.abs(z) < 1.1 && Math.abs(x) < 11.5) || onBranch(x, z) || inGlade(x, z);
    // pond with lily pads
    const pond = { x0: -7, x1: -3, z0: -6.5, z1: -3.5 };
    box(root, 4.6, 0.06, 3.6, '#7a6a4a', -5, 0.02, -5);
    box(root, 4.0, 0.07, 3.0, '#4f8fb0', -5, 0.03, -5);
    box(root, 0.4, 0.08, 0.4, '#66bb6a', -6.1, 0.07, -4.2);
    box(root, 0.3, 0.08, 0.3, '#66bb6a', -3.9, 0.07, -5.8);
    colliders.push(Object.assign({}, pond));
    ponds.push(pond);
    const water = drinkSpot(root, colliders, -2.4, 13.6, 'trough');
    const vendors = [stall(root, colliders, 'ranger', 13.9, 5, -Math.PI / 2, { counter: '#8d6e4c', wall: '#6d4c33', awning: '#2e7d32', top: '#c49a6c', shirt: '#558b2f', hair: '#5d4037', goods: ['🔦', '🧥', '🌲'] })];
    const spotDefs = [[-12.7, -6, 'pine'], [12.7, 8.5, 'sniff'], [-6, -12.7, 'sniff'], [7, -12.7, 'pine'], [-12.7, 8, 'sniff'], [6, 1.8, 'sniff'], [-6, -1.8, 'pine'], [2.2, 12.7, 'sniff']];
    spotDefs.forEach(([x, z, kind], i) => addSpot(root, spots, colliders, x, z, kind, kind === 'pine' ? spotLooks.pine : i % 2 ? spotLooks.log : spotLooks.stump, 0.45));
    // lots of pines, kept off the trails, glades, pond and stall
    const trees = [];
    const clear = (x, z, m) => !onPath(x, z) && !inGlade(x, z, 0.9) && !(x > pond.x0 - m && x < pond.x1 + m && z > pond.z0 - m && z < pond.z1 + m) &&
      !(x > 12 && x < 16 && z > 2 && z < 8) && !(Math.abs(x) < 3.5 && z > 12) && !spots.some((s) => s.pos.distanceTo(new V3(x, 0, z)) < 1.6) &&
      Math.hypot(x + 2.4, z - 13.6) > 1.5;
    // the camera looks from the south-east: a tall tree just south-east of a trail would hide you
    const hides = (x, z) => { for (let t = 0.8; t <= 3.6; t += 0.7) { const px = x - t * 0.39, pz = z - t * 0.92; if (onPath(px, pz) || inGlade(px, pz)) return true; } return false; };
    for (let tries = 0; tries < 3000 && trees.length < 95; tries++) {
      const x = (r() * 2 - 1) * 18.6, z = (r() * 2 - 1) * 18.6;
      if (!clear(x, z, 1.2) || onPath(x + 0.8, z) || onPath(x - 0.8, z) || onPath(x, z + 0.8) || onPath(x, z - 0.8) || hides(x, z)) continue;
      if (trees.some(([tx, tz]) => Math.hypot(tx - x, tz - z) < 1.8)) continue;
      trees.push([x, z, 0.8 + r() * 0.5]);
    }
    for (let k = 0; k < 220; k++) {
      const a = r() * 6.283, d = 21 + r() * 18, x = Math.sin(a) * d, z = Math.cos(a) * d;
      if (z > 19 && Math.abs(x) < 8) continue;
      if ([[0, 0], [1.6, 0], [-1.6, 0], [0, 1.6], [0, -1.6]].some(([dx, dz]) => T.inside(x + dx, z + dz))) continue;
      trees.push([x, z, 0.9 + r() * 0.6, true]);
    }
    // pines in the new parts, on whatever level the ground is
    for (let tries = 0, n = 0; tries < 900 && n < 34; tries++) {
      const x = -35 + r() * 67, z = -30 + r() * 38;
      if (Math.abs(x) < 19.5 && Math.abs(z) < 19.5) continue;
      if (![[0, 0], [0.9, 0], [-0.9, 0], [0, 0.9], [0, -0.9]].every(([dx, dz]) => T.inside(x + dx, z + dz))) continue;
      if (inRect({ x0: -31, x1: -24.5, z0: -4.5, z1: 2.6 }, x, z) || inRect({ x0: 18.5, x1: 27, z0: -29, z1: -21.5 }, x, z) || Math.hypot(x - 24, z - 18.5 + 37) < 0) continue;
      if (inRect({ x0: 21, x1: 27, z0: -20, z1: -16.5 }, x, z) || inRect({ x0: -21, x1: -14, z0: -1, z1: 5 }, x, z)) continue;
      if (trees.some(([tx, tz]) => Math.hypot(tx - x, tz - z) < 2)) continue;
      trees.push([x, z, 0.8 + r() * 0.5, false, T.height(x, z)]);
      n++;
    }
    const trunk = new THREE.InstancedMesh(geo(0.32, 1, 0.32), mat('#6d4c33'), trees.length);
    const l1 = new THREE.InstancedMesh(geo(1.7, 0.7, 1.7), mat('#2e6b3a'), trees.length);
    const l2 = new THREE.InstancedMesh(geo(1.2, 0.7, 1.2), mat('#357a42'), trees.length);
    const l3 = new THREE.InstancedMesh(geo(0.7, 0.6, 0.7), mat('#3f8a4c'), trees.length);
    trees.forEach(([x, z, s, far, y = 0], i) => {
      const ry = r() * 1.5;
      placeInst(trunk, i, x, y + 0.5 * s, z, s, ry);
      placeInst(l1, i, x, y + 1.25 * s, z, s, ry);
      placeInst(l2, i, x, y + 1.85 * s, z, s, ry);
      placeInst(l3, i, x, y + 2.4 * s, z, s, ry);
      if (!far) colliders.push({ x, z, r: 0.45 });
    });
    root.add(trunk, l1, l2, l3);
    const near = trees.filter((t) => !t[3] && Math.abs(t[0]) < 19 && Math.abs(t[1]) < 19);
    tufts(root, 220, '#4e8a3e', (x, z) => !onPath(x, z), r);
    tufts(root, 120, '#b5793a', (x, z) => !onPath(x, z), r, 0.04, 0.16);
    flowerField(root, 70, ['#ffffff', '#f8bbd0', '#fff59d'], (x, z) => !onPath(x, z) || inGlade(x, z), r);
    // squirrels live near trees by the trail
    for (const [px, pz] of [[-9, -9], [9, -9], [9, 9], [-9, 6]]) {
      let best = near[0], bd = Infinity;
      for (const t of near) { const d = Math.hypot(t[0] - px, t[1] - pz); if (d < bd) { bd = d; best = t; } }
      const sq = buildCritter('squirrel');
      const tree = new V3(best[0], 0, best[1]);
      sq.position.set(tree.x + 0.6, 0, tree.z + 0.4);
      root.add(sq);
      q.squirrels.push({ g: sq, tree, t: r() * 4, state: 'ground', target: null, spotted: false });
    }
    // night: fireflies and an owl · rain: snails
    const N = 46;
    const ff = new THREE.InstancedMesh(geo(0.07, 0.07, 0.07), M.firefly, N);
    const base = [];
    for (let k = 0; k < N; k++) {
      const a = r() * 6.283, d = 2 + r() * 14;
      base.push([Math.sin(a) * d, 0.5 + r() * 1.5, Math.cos(a) * d, r() * 6]);
    }
    ff.visible = false;
    ff.frustumCulled = false;
    root.add(ff);
    q.fireflies = { mesh: ff, base };
    const owlTree = near.reduce((a, t) => (Math.hypot(t[0] + 9, t[1] + 12.5) < Math.hypot(a[0] + 9, a[1] + 12.5) ? t : a), near[0]);
    q.owl = emojiSprite('🦉', 0.55);
    q.owl.position.set(owlTree[0], 3.2 * owlTree[2], owlTree[1]);
    q.owl.visible = false;
    root.add(q.owl);
    q.snails = pivot(root);
    for (let k = 0; k < 6; k++) {
      const s = emojiSprite('🐌', 0.3);
      const a = r();
      s.position.set(k % 2 ? -12.2 : 12.2, 0.18, -9 + a * 18);
      q.snails.add(s);
    }
    q.snails.visible = false;
    // the fairy portal (hidden until you find a fairy ring stone)
    const pg = pivot(root, 1.6, 0, -17.6);
    const ring = pivot(pg, 0, 1.3, 0);
    for (let k = 0; k < 14; k++) { const a = (k / 14) * Math.PI * 2; box(ring, 0.2, 0.2, 0.2, k % 2 ? M.crystal : M.orb, Math.sin(a) * 1.0, Math.cos(a) * 1.0, 0); }
    const inner = new THREE.Mesh(geo(1.5, 1.5, 0.05), new THREE.MeshBasicMaterial({ color: '#e1bee7', transparent: true, opacity: 0.45, depthWrite: false }));
    inner.position.y = 1.3;
    pg.add(inner);
    pg.visible = false;
    q.portal = { group: pg, ring, pos: new V3(1.6, 0, -17.2) };
    // the mossy dell: a giant hollow tree you can step inside
    const tree = pivot(root, -28, -1.2, -1);
    for (const [x0, x1, z0, z1] of [[-2, 2, -2, -1.4], [-2, 2, 1.4, 2], [-2, -1.4, -1.4, 1.4], [1.4, 2, -1.4, -0.7], [1.4, 2, 0.7, 1.4]]) {
      box(tree, x1 - x0, 3.4, z1 - z0, '#6d4c33', (x0 + x1) / 2, 1.7, (z0 + z1) / 2);
      colliders.push({ x0: -28 + x0, x1: -28 + x1, z0: -1 + z0, z1: -1 + z1 });
    }
    box(tree, 4.4, 0.5, 4.4, '#5d4029', 0, 3.6, 0);
    box(tree, 6.2, 1.4, 6.2, '#2f6a37', 0, 4.4, 0);
    box(tree, 4.6, 1.2, 4.6, '#38793f', 0, 5.6, 0);
    box(tree, 2.6, 1.0, 2.6, '#428a48', 0, 6.6, 0);
    for (const [x, z, w, d] of [[2.4, -1.6, 1.4, 0.5], [-2.3, 1.7, 0.5, 1.4], [-1.2, -2.4, 0.5, 1.2]]) box(tree, w, 0.5, d, '#5d4029', x, 0.25, z);
    box(tree, 0.2, 0.2, 0.2, M.firefly, -1.1, 1.6, 0.6);
    for (const [x, z] of [[-0.9, -0.8], [0.6, 0.9]]) { box(tree, 0.12, 0.25, 0.12, '#efe6d8', x, 0.12, z); box(tree, 0.28, 0.1, 0.28, '#e57373', x, 0.3, z); }
    roofs.push({ id: 'hollowtree', test: [HOLLOW], mats: fadeable(tree) });
    const hollowSpot = addSpot(root, spots, colliders, -28.6, -0.4, 'hidden:hollowtree', spotLooks.stump, 0);
    hollowSpot.group.position.y = -1.2;
    for (const [x, z] of [[-24.5, -5.5], [-31.5, 3.6], [-23.2, 3.8], [-30.5, -6]]) { const y = T.height(x, z); box(root, 0.14, 0.3, 0.14, '#efe6d8', x, y + 0.15, z); box(root, 0.4, 0.12, 0.4, '#ffb74d', x, y + 0.35, z); }
    // the terrace: a waterfall down its north face into a pool, and a dry hollow behind the falling water
    const fallMat = new THREE.MeshLambertMaterial({ color: '#9fd3ef', transparent: true, opacity: 0.75, emissive: '#2a6a8a', emissiveIntensity: 0.2 });
    box(root, 2.8, 1.7, 0.18, fallMat, 21.4, 0.85, -25.12);
    box(root, 2.3, 1.4, 0.1, fallMat, 24.75, 0.75, -25.08);
    box(root, 3.8, 0.07, 2.2, M.water, 21.4, 0.03, -26.5);
    box(root, 4.2, 0.06, 2.6, '#7a6a4a', 21.4, 0.02, -26.5);
    for (let k = 0; k < 6; k++) box(root, 0.2, 0.05, 0.2, '#ffffff', 20 + k * 0.55, 0.08, -25.5 - (k % 2) * 0.3);
    ponds.push({ x0: 19.5, x1: 23.3, z0: -27.6, z1: -25.3 });
    colliders.push({ x0: 19.5, x1: 23.3, z0: -27.6, z1: -25.3 });
    box(root, 0.2, 0.2, 0.2, M.firefly, 25.6, 0.9, -23);
    { const g = pivot(root, 24.4, 0, -23.4); box(g, 0.8, 0.5, 0.6, '#7d7468', 0, 0.25, 0); colliders.push({ x: 24.4, z: -23.4, r: 0.35 }); }
    const fallSpot = addSpot(root, spots, colliders, 25.3, -23.6, 'hidden:waterfall', spotLooks.log, 0);
    { const y = T.height(24, -19); const g = pivot(root, 24, y, -19); g.userData.seat = 1; box(g, 1.6, 0.08, 0.45, '#8d6e4c', 0, 0.42, 0); box(g, 1.6, 0.35, 0.08, '#8d6e4c', 0, 0.68, -0.2); for (const x of [-0.65, 0.65]) box(g, 0.1, 0.4, 0.4, '#5d4037', x, 0.2, 0); colliders.push({ x: 24, z: -19, r: 0.8 }); }
    void fallSpot;
    const secrets = [
      { id: 'hollowtree', name: 'The hollow tree', rects: [HOLLOW], hint: 'Past the west glade the ground dips into a mossy hollow. There’s an old tree there, wider than a house, they say.' },
      { id: 'waterfall', name: 'Behind the waterfall', rects: [GROT], hint: 'Somewhere up in the north-east you can hear water falling. Dogs always want to sniff behind it.' },
    ];
    return Object.assign({ colliders, spots, water, ponds, onPath, loop: L, vendors, q }, shapeOut(T, roofs, { secrets, lookout: { x0: 19, x1: 28, z0: -22, z1: -15 } }));
  }

  // ----- Sunny Beach -----

  // ===================================================================
  // Beach: a long crescent of sand, dunes with a boardwalk, and a rocky headland with a lighthouse.
  // Under the headland hide a little cove, and a sea cave you can only reach when the tide is out.
  // ===================================================================
  const BEACH_COVE = [{ x0: 23.5, x1: 30, z0: -6, z1: -1 }, { x0: 21, x1: 23.5, z0: -4.6, z1: -2.4 }];
  const BEACH_CAVE = [{ x0: 23, x1: 27.5, z0: -17.5, z1: -14 }, { x0: 21, x1: 23, z0: -16.4, z1: -15 }];
  const BEACH_T = {
    walk: [[[-31, -19.5], [35, -19.5], [35, 4], [30, 9], [18, 14], [8, 17.5], [1.6, 19.5], [1.6, 21], [-1.6, 21], [-1.6, 19.5], [-8, 17.5], [-18, 14], [-27, 8], [-33, -2], [-33, -12]]],
    areas: [
      { kind: 'flat', poly: [[-20, 13.2], [20, 13.2], [20, 22], [-20, 22]], h: 0.5 },
      { kind: 'ramp', rect: { x0: -2, x1: 2, z0: 10, z1: 13 }, axis: 'z', h0: 0, h1: 0.5 },
      { kind: 'flat', poly: [[21, -19.5], [35, -19.5], [35, 3.5], [27.6, 3.5], [23.6, 2.6], [22, 0.5], [21.4, -6.5], [20.4, -9.5], [21, -12.5]], h: 2.4 },
      { kind: 'flat', rects: BEACH_COVE, h: 0.25, under: true },
      { kind: 'flat', rect: BEACH_CAVE[0], h: 0.15, under: true },
      { kind: 'flat', rect: BEACH_CAVE[1], h: 0.1, under: true },
      { kind: 'stairs', rect: { x0: 24, x1: 27, z0: 3, z1: 9 }, axis: 'z', h0: 2.4, h1: 0, n: 6 },
      { kind: 'flat', rect: { x0: -23.4, x1: -21.6, z0: -18.2, z1: -5 }, h: 0.3 },
    ],
    roofs: [
      { id: 'cove', zone: [{ x0: 20, x1: 36, z0: -7.5, z1: 4 }], under: BEACH_COVE, ceil: 1.4 },
      { id: 'seacave', zone: [{ x0: 20, x1: 36, z0: -19.6, z1: -12.6 }], under: BEACH_CAVE, ceil: 1.3 },
    ],
  };
  function buildBeach(root) {
    const colliders = [], spots = [], ponds = [];
    const L = { x: 11, z0: -5, z1: 11 };
    const r = mulberry32(5);
    const T = terrain(BEACH_T);
    const q = { sea: null, pools: [], digs: [], crabs: [], foam: null, high: -8, low: -15.5, wading: false };
    const onPath = loopOnPath(L, 1.3);
    const roofs = drawTerrain(root, T, {
      topA: '#e5ca88', topB: '#e1c582', topC: '#e8cf8e', pathA: '#b0835a', pathB: '#a97c54', side: '#c9a96a', rock: '#8f8577',
      stair: '#a1784a', stairSide: '#8a6640', outside: '#cfb377', path: onPath,
      tone: (x, z, h) => (h > 2 ? (hash2(x, z) < 0.5 ? '#7fae5a' : '#88b862') : h > 0.4 ? (hash2(x, z) < 0.5 ? '#e9d293' : '#dcc07f') : null),
    });
    // the sea: its edge moves with the tide (game.js calls setEdge)
    const sea = new THREE.Mesh(geo(1, 1, 1), M.sea);
    root.add(sea);
    const foam = new THREE.Mesh(geo(60, 0.05, 0.45), new THREE.MeshLambertMaterial({ color: '#ffffff', transparent: true, opacity: 0.8 }));
    root.add(foam);
    if (NEWLOOK) foam.visible = false;
    const seaRect = { x0: -40, x1: 40, z0: -80, z1: q.high };
    ponds.push(seaRect);
    q.sea = { mesh: sea, rect: seaRect, foam };
    q.setEdge = (edge, wave) => {
      seaRect.z1 = edge;
      sea.scale.set(80, 0.12, edge + 80);
      sea.position.set(0, 0.01, (edge - 80) / 2);
      foam.scale.x = 0.4;
      foam.position.set(-1, 0.06, edge + 0.1 + (wave || 0));
    };
    q.setEdge(q.high);
    // the headland is dry rock; the cove and the sea cave are always above the water
    // at the very lowest tides a strip of wet sand shows along the foot of the cliffs: the way to the sea cave
    const STRIP = { x0: 17.5, x1: 21.2, z0: -17.4, z1: -11.5 };
    const strip = box(root, STRIP.x1 - STRIP.x0, 0.1, STRIP.z1 - STRIP.z0, '#c7a86a', (STRIP.x0 + STRIP.x1) / 2, 0.05, (STRIP.z0 + STRIP.z1) / 2);
    strip.visible = false;
    for (let i = 0; i < 9; i++) { const pb = box(strip, 0.28, 0.1, 0.22, i % 2 ? '#9e9e9e' : '#8d8577', r() * 3 - 1.5, 0.08, r() * 5.2 - 2.6); void pb; }
    q.strip = false;
    q.stripMesh = strip;
    q.stripRect = STRIP;
    const PIER = { x0: -23.4, x1: -21.6, z0: -18.2, z1: -5 };
    const dry = (x, z) => x >= 21 || inAny(BEACH_CAVE, x, z) || inAny(BEACH_COVE, x, z) || (q.strip && inRect(STRIP, x, z)) || inRect(PIER, x, z);
    // the pier: planks on posts, out over the water
    { const g = pivot(root);
      for (let z = -17.9; z < -5; z += 0.42) box(g, 1.8, 0.07, 0.38, (Math.round(z * 10) % 2) ? '#a47a52' : '#b0855c', -22.5, 0.34, z);
      for (let z = -17.8; z <= -6; z += 2.4) for (const x of [-23.35, -21.65]) box(g, 0.18, 1.6, 0.18, '#6d4c33', x, -0.45, z);
      for (const x of [-23.35, -21.65]) { box(g, 0.08, 0.08, 12.6, '#6d4c33', x, 1.05, -11.6); for (let z = -17.8; z <= -5.6; z += 1.2) box(g, 0.07, 0.7, 0.07, '#6d4c33', x, 0.7, z); }
      box(g, 0.5, 0.5, 0.5, '#8d6e4c', -23.0, 0.6, -17.6);
      const sign = textSprite('🎣 Pier', 0.5); sign.position.set(-22.5, 2.2, -5.4); g.add(sign);
      q.pier = { end: new V3(-22.5, 0, -17.2), rect: PIER };
    }
    // the disc dog field: a mat to throw from, and flags down the lane
    { const g = pivot(root);
      box(g, 1.6, 0.04, 1.6, '#4fc3f7', -6, 0.02, 3.2);
      box(g, 1.2, 0.045, 1.2, '#ffffff', -6, 0.025, 3.2);
      for (const d of [5, 10, 15, 20]) { box(g, 0.05, 0.9, 0.05, '#ffffff', -6 + d, 0.45, 0.9); box(g, 0.32, 0.22, 0.03, d % 10 ? '#ffca28' : '#ef5350', -6 + d + 0.17, 0.78, 0.9); }
      const sign = textSprite('🥏 Disc dog', 0.45); sign.position.set(-6, 1.8, 1.9); g.add(sign);
      q.disc = { start: new V3(-6, 0, 3.2) };
    }
    const solid = (x, z) => z < seaRect.z1 && !dry(x, z) && !q.wading;
    // tide pools only show at low tide
    [[-7, -12.6], [2.5, -13.2], [9, -12]].forEach(([x, z]) => {
      const g = pivot(root, x, 0, z);
      for (const [dx, dz, w, d] of [[0, -0.75, 1.8, 0.35], [0, 0.75, 1.8, 0.35], [-0.75, 0, 0.35, 1.2], [0.75, 0, 0.35, 1.2]]) box(g, w, 0.22, d, '#8d8d8d', dx, 0.11, dz);
      box(g, 1.2, 0.05, 1.2, M.water, 0, 0.06, 0);
      box(g, 0.14, 0.05, 0.14, '#ff8a65', 0.25, 0.1, 0.2);
      g.visible = false;
      const s = addSpot(root, spots, colliders, x, z + 1.15, 'pool', null, 0);
      s.active = false;
      q.pools.push({ g, spot: s, z });
    });
    // sandy dig spots (one hides treasure on every walk)
    [[-15, -1], [-7, -6.9], [4, -6.9], [15.2, -2], [-5, 6], [6.5, 2.5], [-24, 0], [-27, -8]].forEach(([x, z]) => {
      const s = addSpot(root, spots, colliders, x, z, 'dig', spotLooks.mound, 0);
      const mark = emojiSprite('❌', 0.5);
      mark.position.set(0, 0.5, 0);
      mark.visible = false;
      s.group.add(mark);
      s.mark = mark;
      q.digs.push(s);
    });
    // umbrellas, towels, a sandcastle and palm trees
    const cols = [['#e53935', '#ffffff'], ['#1e88e5', '#fff59d'], ['#43a047', '#ffffff'], ['#8e24aa', '#f8bbd0']];
    [[-4, 1], [3.5, 7], [-8.5, 7.5], [8, -2.2], [-20, 4]].forEach(([x, z], k) => {
      box(root, 0.08, 2, 0.08, '#eeeeee', x, 1, z);
      for (let i = 0; i < 4; i++) box(root, 1.6 - i * 0.3, 0.12, 1.6 - i * 0.3, cols[k % 4][i % 2], x, 2 + i * 0.1, z);
      box(root, 0.8, 0.03, 1.5, cols[(k + 1) % 4][0], x + 0.8, 0.03, z + 0.4);
      colliders.push({ x, z, r: 0.2 });
    });
    const castle = pivot(root, 0.5, 0, -2);
    box(castle, 1, 0.4, 1, '#e2c98a', 0, 0.2, 0);
    for (const [x, z] of [[-0.4, -0.4], [0.4, -0.4], [-0.4, 0.4], [0.4, 0.4]]) box(castle, 0.25, 0.65, 0.25, '#dcc283', x, 0.33, z);
    box(castle, 0.4, 0.4, 0.4, '#e2c98a', 0, 0.6, 0);
    box(castle, 0.04, 0.3, 0.02, '#795548', 0, 0.95, 0);
    box(castle, 0.16, 0.1, 0.02, '#e53935', 0.08, 1.05, 0);
    colliders.push({ x: 0.5, z: -2, r: 0.65 });
    for (const [x, z] of [[-16.5, 11.5], [16.5, 11.5], [-17, 3.5], [17, -1.5], [-12.5, 16.5], [12.5, 16.5], [-27, 1], [-29, -7], [18.5, 7]]) {
      const y = T.height(x, z);
      for (let i = 0; i < 6; i++) box(root, 0.3, 0.5, 0.3, '#8d6e4c', x + i * 0.06, y + 0.25 + i * 0.5, z);
      for (const [dx, dz] of [[0.9, 0], [-0.9, 0], [0, 0.9], [0, -0.9]]) box(root, Math.abs(dx) ? 1.4 : 0.4, 0.12, Math.abs(dz) ? 1.4 : 0.4, '#43a047', x + 0.3 + dx * 0.7, y + 3.0, z + dz * 0.7);
      box(root, 0.5, 0.3, 0.5, '#2e7d32', x + 0.3, y + 3.15, z);
      colliders.push({ x: x + 0.15, z, r: 0.35 });
    }
    for (let k = 0; k < 4; k++) {
      const c = buildCritter('crab');
      c.position.set(-12 + k * 7 + r() * 2, 0, -7.2);
      root.add(c);
      q.crabs.push({ g: c, home: c.position.clone(), t: r() * 6, hide: 0, met: false });
    }
    // the lighthouse on the headland, and a bench to watch the sea from
    { const g = pivot(root, 31, 2.4, -10);
      for (let i = 0; i < 6; i++) box(g, 1.5 - i * 0.08, 0.7, 1.5 - i * 0.08, i % 2 ? '#e53935' : '#fafafa', 0, 0.35 + i * 0.7, 0);
      box(g, 1.6, 0.12, 1.6, '#37474f', 0, 4.25, 0);
      box(g, 0.8, 0.6, 0.8, M.lamp, 0, 4.6, 0);
      box(g, 1.0, 0.2, 1.0, '#e53935', 0, 5.0, 0);
      box(g, 0.5, 0.9, 0.06, '#5d4037', 0, 0.45, 0.76);
      colliders.push({ x: 31, z: -10, r: 1.0 }); }
    { const g = pivot(root, 27.5, 2.4, -9); g.rotation.y = Math.PI; g.userData.seat = 1; box(g, 1.6, 0.08, 0.45, '#a0703f', 0, 0.42, 0); box(g, 1.6, 0.35, 0.08, '#a0703f', 0, 0.68, -0.2); box(g, 0.1, 0.4, 0.4, '#555555', -0.65, 0.2, 0); box(g, 0.1, 0.4, 0.4, '#555555', 0.65, 0.2, 0); colliders.push({ x: 27.5, z: -9, r: 0.8 }); }
    const top = addSpot(root, spots, colliders, 33, 0.5, undefined, spotLooks.bush);
    onGround(T, top.group, 33, 0.5);
    // the cove: driftwood, an old fire ring and shells in the sand
    box(root, 2.2, 0.3, 0.35, '#9c7b57', 27.5, 0.4, -5.2);
    for (let k = 0; k < 7; k++) { const a = (k / 7) * Math.PI * 2; box(root, 0.22, 0.16, 0.22, '#8a8a8a', 25.4 + Math.cos(a) * 0.5, 0.33, -2.6 + Math.sin(a) * 0.5); }
    for (const [x, z] of [[24.6, -5.2], [29.2, -1.6], [26.2, -1.8]]) box(root, 0.14, 0.06, 0.12, '#f8bbd0', x, 0.28, z);
    colliders.push({ x: 25.4, z: -2.6, r: 0.6 });
    const cove = addSpot(root, spots, colliders, 28.5, -3.4, 'hidden:cove', spotLooks.mound, 0);
    onGround(T, cove.group, 28.5, -3.4);
    // the sea cave: a glowing pool and an old chest
    box(root, 1.6, 0.05, 1.2, M.orb, 25.8, 0.18, -16.4);
    box(root, 0.8, 0.5, 0.5, '#6d4c33', 23.8, 0.4, -17);
    box(root, 0.84, 0.08, 0.54, '#c9a227', 23.8, 0.66, -17);
    colliders.push({ x: 25.8, z: -16.4, r: 0.8 }, { x: 23.8, z: -17, r: 0.5 });
    const cave = addSpot(root, spots, colliders, 26.6, -14.8, 'hidden:seacave', spotLooks.mound, 0);
    onGround(T, cave.group, 26.6, -14.8);
    tufts(root, 60, '#b7c86a', (x, z) => z > 13.5 && Math.abs(x) > 2 && T.inside(x, z), r, 0.57);
    { const g = pivot(root, 0, 0.5, 0); const w = drinkSpot(g, colliders, -2.6, 15.4, 'shower'); var water = w; }
    const vendors = [stall(root, colliders, 'kiosk', -13.9, 5, Math.PI / 2, { counter: '#4fc3f7', wall: '#0288d1', awning: '#ff7043', top: '#fff8e1', shirt: '#ffca28', hair: '#6d4c41', goods: ['🍦', '🏐', '👒'] })];
    edgeWall(root, T, colliders, { h: 0.55, a: '#a1784a', b: '#96703f', gaps: [{ x0: -2, x1: 2, z0: 19, z1: 22 }, { x0: -45, x1: 45, z0: -22, z1: -17 }] });
    box(root, 0.3, 1.5, 0.3, '#a1784a', -1.6, 0.5 + 0.75, 20.6);
    box(root, 0.3, 1.5, 0.3, '#a1784a', 1.6, 0.5 + 0.75, 20.6);
    const sign = textSprite('🏠 Home', 0.7);
    sign.position.set(0, 2.6, 20.6);
    root.add(sign);
    const secrets = [
      { id: 'cove', name: 'The hidden cove', rects: BEACH_COVE, hint: 'The cliffs by the lighthouse are hollow in places. On calm days you can hear the waves inside.' },
      { id: 'seacave', name: 'The sea cave', rects: BEACH_CAVE, hint: 'When the tide is very low, a strip of sand shows up along the bottom of the cliffs. Most people never notice.', tide: true },
    ];
    void cove; void cave; void top;
    return { colliders, spots, water, ponds, onPath, loop: L, vendors, q, solid,
      height: T.height, upper: T.upper, inside: T.inside, bbox: T.bbox, roofs, secrets, exit: { x: 0, z: 20.2 }, lookout: { x0: 21, x1: 35, z0: -19.5, z1: 3 } };
  }

  // ----- Alpine Meadow -----
  function buildAlpine(root) {
    const colliders = [], spots = [], ponds = [];
    const L = { x: 11, z0: -11, z1: 11 };
    const r = mulberry32(31);
    const q = { flags: [], cows: [], petals: null, snow: null };
    // the meadow, a mountain to climb in the north (with an ice cave in its rocky east side),
    // and a secret flower meadow in the west, through a gap in the boulders
    const MT = [[-11, -20.5], [-7, -27], [0, -30.5], [8, -29.5], [12.5, -24], [12, -20.5]];
    const ICE = { x0: 8.5, x1: 11.6, z0: -26.5, z1: -24 };
    const WEST = [[-19.5, 3.5], [-23, 1.5], [-29, 3], [-31, 9], [-27.5, 14.5], [-22, 15], [-19.5, 12.5]];
    const { T, roofs } = shapedPlace(root, {
      colliders,
      walk: [coreSquare({ nw: 4, ne: 4 }), [[-14, -19.5], [-11, -26], [-4, -31.5], [6, -32], [14.5, -27.5], [15.5, -19.5]], WEST],
      blocks: [{ x0: -21.4, x1: -19.6, z0: 3, z1: 9.4 }, { x0: -21.4, x1: -19.6, z0: 11.1, z1: 13 }],
      areas: [
        { kind: 'hill', poly: MT, h: 2.8, step: 0.4, ring: 1, steep: [3, 4] },
        { kind: 'flat', rect: ICE, h: 0, under: true },
      ],
      roofs: [{ id: 'icecave', zone: [{ x0: 7, x1: 14, z0: -28.5, z1: -21.5 }], under: [ICE], ceil: 1.3 }],
      style: { topA: '#84b85a', topB: '#7fb255', topC: '#89bd60', side: '#7a6a52', rock: '#9aa0a6', outside: '#76a84e', outer: { h: 0, b: '#70a049' },
        path: loopOnPath(L, 1.3), pathA: '#c4b28c', pathB: '#bcaa84',
        tone: (x, z, h) => (h > 1.9 ? (hash2(x, z) < 0.5 ? '#eef2f7' : '#e4e9f0') : h > 1.1 ? (hash2(x, z) < 0.5 ? '#9aa0a6' : '#a4aab0') : null) },
      wall: { h: 0.8, a: '#8d6e4c', b: '#7b5e40', gaps: [{ x0: -22, x1: -19, z0: 9, z1: 11.5 }] },
      gate: { gate: '#6d4c33' },
    });
    // stepped hills with rocky, snowy tops all around the outside
    const hill = (x, z, w, d, h) => {
      for (const [dx, dz] of [[0, 0], [-w / 2, -d / 2], [w / 2, -d / 2], [-w / 2, d / 2], [w / 2, d / 2], [0, -d / 2], [0, d / 2], [-w / 2, 0], [w / 2, 0]]) if (T.inside(x + dx * 1.15, z + dz * 1.15)) return;
      const steps = Math.max(2, Math.round(h / 0.9));
      for (let k = 0; k < steps; k++) {
        const f = 1 - k / steps, top = k >= steps - 2;
        box(root, w * f, 0.9, d * f, top ? (k === steps - 1 && h > 3 ? '#eef2f7' : '#9aa0a6') : k % 2 ? '#6f9e48' : '#78a850', x, 0.45 + k * 0.9, z);
      }
    };
    for (let x = -34; x <= 30; x += 6.5) hill(x + (r() - 0.5) * 2, -34 - r() * 3, 7 + r() * 3, 6 + r() * 2, 3.5 + r() * 3.5);
    for (let x = -30; x <= 26; x += 7) hill(x + (r() - 0.5) * 2, -25 - r() * 2, 6 + r() * 2, 5 + r() * 2, 2 + r() * 2.5);
    for (let z = -16; z <= 18; z += 7) hill(-24.5 - r() * 2 - (z > 0 && z < 17 ? 9 : 0), z, 6 + r() * 2, 7 + r() * 2, 1.8 + r() * 3);
    for (let z = -16; z <= 4; z += 8) hill(24 + r() * 2, z, 5, 6, 1.8);
    // a little lake
    const pond = { x0: -7.5, x1: -2.5, z0: -6.7, z1: -3.3 };
    box(root, 5.6, 0.06, 4.0, '#a1887f', -5, 0.02, -5);
    box(root, 5.0, 0.07, 3.4, '#5aa7d6', -5, 0.03, -5);
    for (const [x, z] of [[-7.7, -6.2], [-7.6, -4], [-2.2, -6.5]]) box(root, 0.1, 0.6, 0.1, '#7cb342', x, 0.3, z);
    colliders.push(Object.assign({}, pond));
    ponds.push(pond);
    // hiking checkpoints in the four corners of the trail
    [[-12.2, -12.2], [12.2, -12.2], [12.2, 12.2], [-12.2, 12.2]].forEach(([x, z], k) => {
      const g = pivot(root, x, 0, z);
      box(g, 0.1, 2.2, 0.1, '#795548', 0, 1.1, 0);
      const flag = box(g, 0.7, 0.45, 0.04, '#e53935', 0.38, 1.9, 0);
      box(g, 0.6, 0.3, 0.6, '#9e9e9e', 0, 0.15, 0);
      const num = textSprite(String(k + 1), 0.4);
      num.position.set(0, 2.6, 0);
      g.add(num);
      colliders.push({ x, z, r: 0.3 });
      q.flags.push({ g, flag, pos: new V3(x, 0, z), n: k + 1 });
    });
    // rocks
    for (const [x, z, s] of [[-15.5, -15], [15.6, -14.5], [-16.5, 7], [7.5, -15.5], [-7.5, 15.5, 0.8], [16.5, 15]]) {
      box(root, 1.4 * (s || 1), 0.8, 1.1 * (s || 1), '#9e9e9e', x, 0.4, z);
      box(root, 0.9 * (s || 1), 0.5, 0.8 * (s || 1), '#b0b0b0', x + 0.2, 0.95, z);
      colliders.push({ x, z, r: 0.7 * (s || 1) });
    }
    const vendors = [stall(root, colliders, 'hut', 13.9, 5, -Math.PI / 2, { counter: '#a1785a', wall: '#8d5e3c', awning: '#c62828', top: '#d7b98c', shirt: '#2e7d32', hair: '#ffe082', goods: ['🧀', '🎩', '🌼'] })];
    const water = drinkSpot(root, colliders, -2.4, 13.6, 'trough');
    const looks = ['boulder', 'flowers', 'signpost'];
    [[-12.8, -6], [12.8, -6], [-6, -12.8], [6, -12.8], [-12.8, 6], [12.8, 9.2], [5, 5], [-4, 8]].forEach(([x, z], i) => addSpot(root, spots, colliders, x, z, 'sniff', spotLooks[looks[i % 3]], i % 3 === 1 ? 0 : 0.42));
    const onPath = loopOnPath(L, 1.3);
    const free = (x, z) => !onPath(x, z) && !(x > pond.x0 - 0.5 && x < pond.x1 + 0.5 && z > pond.z0 - 0.5 && z < pond.z1 + 0.5);
    flowerField(root, 420, ['#e91e63', '#ffeb3b', '#ffffff', '#8e24aa', '#29b6f6', '#ff7043'], free, r);
    tufts(root, 300, '#7cb342', free, r);
    // cows (they move: game.js updates their colliders)
    for (const [x, z] of [[-6, 4], [4, -6], [6, 7]]) {
      const c = buildCritter('cow');
      c.position.set(x, 0, z);
      c.rotation.y = r() * 6;
      root.add(c);
      const col = { x, z, r: 0.8 };
      colliders.push(col);
      q.cows.push({ g: c, col, target: null, t: r() * 5, met: false });
    }
    // drifting petals in the wind
    const P = 70;
    const pm = new THREE.InstancedMesh(geo(0.07, 0.03, 0.07), new THREE.MeshLambertMaterial({ color: '#ffffff' }), P);
    const pc = ['#f8bbd0', '#ffffff', '#fff59d'].map((c) => new THREE.Color(c));
    const pdata = [];
    for (let k = 0; k < P; k++) { pdata.push([(r() * 2 - 1) * 14, 0.3 + r() * 2, (r() * 2 - 1) * 14, r() * 6]); pm.setColorAt(k, pc[k % 3]); }
    pm.frustumCulled = false;
    root.add(pm);
    q.petals = { mesh: pm, data: pdata };
    q.snow = pivot(root);
    for (let k = 0; k < 40; k++) {
      const x = (r() * 2 - 1) * 18, z = (r() * 2 - 1) * 18;
      if (onPath(x, z)) continue;
      box(q.snow, 0.8 + r() * 1.5, 0.05, 0.6 + r() * 1.2, '#f5f8fc', x, 0.03, z);
    }
    q.snow.visible = false;
    // the mountain: a cairn and a little flag on the summit, a bench with a view
    { const x = 0.5, z = -25.5, y = T.height(x, z); for (let k = 0; k < 4; k++) box(root, 0.9 - k * 0.2, 0.25, 0.9 - k * 0.2, k % 2 ? '#b0b0b0' : '#9e9e9e', x, y + 0.12 + k * 0.25, z); box(root, 0.06, 1.2, 0.06, '#795548', x, y + 1.5, z); box(root, 0.5, 0.3, 0.03, '#e53935', x + 0.27, y + 1.95, z); colliders.push({ x, z, r: 0.5 }); }
    { const x = -3.5, z = -24.2, y = T.height(x, z); const g = pivot(root, x, y, z); g.userData.seat = 1; box(g, 1.6, 0.08, 0.45, '#8d6e4c', 0, 0.42, 0); box(g, 1.6, 0.35, 0.08, '#8d6e4c', 0, 0.68, -0.2); for (const bx of [-0.65, 0.65]) box(g, 0.1, 0.4, 0.4, '#5d4037', bx, 0.2, 0); colliders.push({ x, z, r: 0.8 }); }
    // the ice cave
    const iceMat = new THREE.MeshLambertMaterial({ color: '#b3e5fc', emissive: '#4fc3f7', emissiveIntensity: 0.25 });
    for (const [x, z, h] of [[9, -26, 0.9], [9.2, -24.6, 0.6], [10.4, -26.2, 0.5], [11, -24.4, 0.35]]) box(root, 0.3, h, 0.3, iceMat, x, h / 2, z);
    box(root, 2.6, 0.03, 2, '#d6eef8', 10, 0.02, -25.2);
    const iceSpot = addSpot(root, spots, colliders, 10.2, -25.3, 'hidden:icecave', spotLooks.boulder, 0.3);
    // the secret meadow: edelweiss, a bench and a bunny
    for (const [x, z, sc] of [[-20.5, 6, 1.3], [-20.4, 8.2, 1.1], [-20.6, 12.1, 1.2], [-21.8, 4.2, 0.9]]) { box(root, 1.4 * sc, 1.0 * sc, 1.2 * sc, '#9e9e9e', x, 0.5 * sc, z); box(root, 0.9 * sc, 0.5 * sc, 0.8 * sc, '#b0b0b0', x + 0.2, 1.1 * sc, z); }
    { const fl = new THREE.InstancedMesh(geo(0.12, 0.12, 0.12), new THREE.MeshLambertMaterial({ color: '#ffffff' }), 160); const cols = ['#ffffff', '#fff59d', '#ffffff', '#ce93d8'].map((c) => new THREE.Color(c)); let i = 0;
      for (let k = 0; k < 3000 && i < 160; k++) { const x = -31 + r() * 12, z = 1 + r() * 14; if (!inPoly(WEST, x, z) || x > -21.5) continue; placeInst(fl, i, x, 0.08, z); fl.setColorAt(i, cols[i % 4]); i++; }
      fl.count = i; root.add(fl); }
    { const g = pivot(root, -27.4, 0, 11.6); g.rotation.y = 2.4; g.userData.seat = 1; box(g, 1.6, 0.08, 0.45, '#8d6e4c', 0, 0.42, 0); box(g, 1.6, 0.35, 0.08, '#8d6e4c', 0, 0.68, -0.2); for (const bx of [-0.65, 0.65]) box(g, 0.1, 0.4, 0.4, '#5d4037', bx, 0.2, 0); colliders.push({ x: -27.4, z: 11.6, r: 0.8 }); }
    { const b = buildCritter('bunny'); b.position.set(-25.5, 0, 5.2); b.rotation.y = 1; root.add(b); colliders.push({ x: -25.5, z: 5.2, r: 0.3 }); }
    const meadowSpot = addSpot(root, spots, colliders, -26.6, 7.8, 'hidden:meadow', spotLooks.flowers, 0);
    void iceSpot; void meadowSpot;
    const secrets = [
      { id: 'icecave', name: 'The ice cave', rects: [ICE], hint: 'The mountain’s rocky side is cold even in summer. Something in there keeps the snow from melting.' },
      { id: 'meadow', name: 'The secret meadow', rects: [{ x0: -31, x1: -21.6, z0: 1.5, z1: 15 }], hint: 'Edelweiss only grows where people don’t walk. Behind the big boulders in the west, maybe?' },
    ];
    return Object.assign({ colliders, spots, water, ponds, onPath, loop: L, vendors, q, fog: { near: 50, far: 160 } }, shapeOut(T, roofs, { secrets, lookout: { x0: -6, x1: 7, z0: -29, z1: -22.5 } }));
  }

  // ===================================================================
  // Phase 5 places
  // ===================================================================
  // a little carnival game booth whose sign game.js can change
  function gameBooth(root, colliders, x, z, rot, o) {
    const g = pivot(root, x, 0, z);
    g.rotation.y = rot;
    box(g, 1.8, 0.9, 0.6, o.counter, 0, 0.45, 0.1);
    box(g, 1.8, 2.0, 0.12, o.wall, 0, 1.0, -0.75);
    for (const sx of [-0.85, 0.85]) box(g, 0.1, 2.2, 0.1, '#5d4037', sx, 1.1, 0.4);
    for (let k = 0; k < 6; k++) box(g, 0.33, 0.08, 1.4, k % 2 ? o.awning : '#ffffff', -0.83 + k * 0.33, 2.2, -0.05);
    if (o.decor) o.decor(g);
    const sign = textSprite('🎯', 0.42);
    sign.position.set(0, 2.75, 0);
    g.add(sign);
    const side = Math.abs(Math.sin(rot)) > 0.5;
    const cx = x - Math.sin(rot) * 0.2, cz = z - Math.cos(rot) * 0.2;
    colliders.push({ x0: cx - (side ? 0.65 : 1.0), x1: cx + (side ? 0.65 : 1.0), z0: cz - (side ? 1.0 : 0.65), z1: cz + (side ? 1.0 : 0.65) });
    return { group: g, sign, front: new V3(x + Math.sin(rot) * 1.35, 0, z + Math.cos(rot) * 1.35) };
  }
  function bigPine(root, x, z, s = 1, snow = false) {
    box(root, 0.4 * s, 1.2 * s, 0.4 * s, '#6d4c33', x, 0.6 * s, z);
    [[2.4, 0.9, 1.4], [1.8, 0.8, 2.2], [1.2, 0.7, 2.9], [0.6, 0.6, 3.5]].forEach(([w, h, y]) => {
      box(root, w * s, h * s, w * s, '#2e6b3a', x, y * s, z);
      if (snow) box(root, w * s * 0.9, 0.08 * s, w * s * 0.9, '#f5f9ff', x, (y + h / 2) * s, z);
    });
  }

  // ----- Crystal Caves: tunnels in the rock, hidden crystals, bats, glowing slime -----
  function buildCaves(root) {
    const colliders = [], spots = [], ponds = [];
    const L = { x: 11, z0: -11, z1: 11 };
    const r = mulberry32(13);
    const q = { crystals: [], bats: [], slime: [] };
    const ring = loopOnPath(L, 1.9);
    const open = (x, z) => ring(x, z) || Math.hypot(x, z) < 5.6 || (Math.abs(x) < 1.4 && Math.abs(z) < 11) || (Math.abs(z) < 1.4 && Math.abs(x) < 11) ||
      (Math.abs(x) < 1.7 && z > 10) || Math.hypot(x + 15.5, z + 6) < 2.9 || (Math.abs(z + 6) < 1.2 && x > -15.5 && x < -11) ||
      Math.hypot(x - 15.5, z - 6) < 2.9 || (Math.abs(z - 6) < 1.2 && x < 15.5 && x > 11) ||
      (Math.abs(z + 6) < 1.2 && x < -15.5) || (Math.abs(z - 6) < 1.2 && x > 15.5);
    // new: a passage west and down some steps to a cavern with an underground lake, and one east into a geode
    const CAV = [[-26.5, -12], [-31, -14.5], [-37, -11], [-38, -2], [-34, 3.5], [-28, 3], [-26.5, -2]];
    const GEO = [[22.5, 2.5], [26, 1], [29.5, 3], [30, 8], [27, 11], [23, 10], [22.5, 8]];
    const { T, roofs } = shapedPlace(root, {
      colliders,
      walk: [coreSquare(), [[-19.5, -7.2], [-26.5, -7.2], [-26.5, -4.8], [-19.5, -4.8]], CAV, [[19.5, 4.8], [22.6, 4.8], [22.6, 7.2], [19.5, 7.2]], GEO],
      areas: [
        { kind: 'flat', poly: CAV, h: -1.6 },
        { kind: 'stairs', rect: { x0: -28, x1: -23, z0: -7, z1: -5 }, axis: 'x', h0: -1.6, h1: 0, n: 4 },
      ],
      style: { topA: '#3a3440', topB: '#36303c', topC: '#3e3845', side: '#2c2730', rock: '#4a4350', stair: '#5a5160', stairSide: '#4a4350', outside: '#1f1b22', outer: { h: 0, b: '#231f27', rock: '#2c2730', margin: 8 } },
      wall: false,
      gate: { gate: '#5d4037' },
    });
    drawLoop(root, L, '#4a4350', 2.6);
    // rock everywhere the tunnels aren't
    const cells = [];
    const inCore = (x, z) => Math.abs(x) < 19.5 && Math.abs(z) < 19.5;
    for (let i = Math.floor(T.bbox.x0) - 6; i < Math.ceil(T.bbox.x1) + 6; i++) for (let j = -26; j < 26; j++) {
      const x = i + 0.5, z = j + 0.5;
      if (z > 19 && Math.abs(x) < 2.2) continue;
      if (inCore(x, z) ? !open(x, z) : !T.inside(x, z)) cells.push([x, z]);
    }
    const rockA = new THREE.InstancedMesh(geo(1, 1, 1), mat('#5a5160'), cells.length);
    const rockB = new THREE.InstancedMesh(geo(0.7, 0.5, 0.7), mat('#6d6373'), cells.length);
    cells.forEach(([x, z], k) => {
      const h = 0.7 + r() * 0.7;
      placeInst(rockA, k, x, h / 2, z, 1, 0, h);
      placeInst(rockB, k, x + (r() - 0.5) * 0.3, h + 0.2, z + (r() - 0.5) * 0.3, 1, r() * 2);
    });
    root.add(rockA, rockB);
    // hidden crystals along the tunnel walls: a Speak echo lights them up (game.js)
    [[-12.6, -8], [12.6, -4], [-8, -12.6], [5, 12.6], [-15.5, -7.8], [15.5, 7.8], [3.6, -3.4], [-3.3, 3.8], [12.6, 9], [-12.6, 4], [8.5, -12.6], [-6, 12.6]].forEach(([x, z], k) => {
      const m = new THREE.MeshLambertMaterial({ color: k % 3 === 2 ? '#f8bbd0' : '#b39ddb', emissive: k % 3 === 2 ? '#ff4081' : '#7c4dff', emissiveIntensity: 0.04 });
      const s = addSpot(root, spots, colliders, x, z, 'crystal', (g) => {
        box(g, 0.16, 0.6, 0.16, m, 0, 0.3, 0);
        box(g, 0.12, 0.42, 0.12, m, 0.14, 0.21, 0.06);
        box(g, 0.1, 0.32, 0.1, m, -0.12, 0.16, -0.05);
        box(g, 0.4, 0.08, 0.4, '#4a4350', 0, 0.04, 0);
      }, 0.3);
      s.active = false;
      s.sparkle.visible = false;
      q.crystals.push({ spot: s, mat: m, lit: 0 });
    });
    [[-12.6, -2.5], [12.6, 2.5], [2.5, -12.6], [-2.5, 12.6], [-2, -4.4], [4.4, 1.6]].forEach(([x, z], i) => addSpot(root, spots, colliders, x, z, 'sniff', (g) => {
      if (i % 2) { box(g, 0.7, 0.4, 0.5, '#6d6373', 0, 0.2, 0); box(g, 0.4, 0.3, 0.4, '#7d7383', 0.1, 0.5, 0); }
      else { box(g, 0.8, 0.45, 0.5, '#6d4c41', 0, 0.35, 0); box(g, 0.7, 0.05, 0.4, '#9e9e9e', 0, 0.6, 0); for (const x2 of [-0.3, 0.3]) box(g, 0.14, 0.14, 0.52, '#424242', x2, 0.08, 0); }
    }, 0.42));
    // glowing slime puddles
    for (const [x, z] of [[-11, 6.5], [11, -6.5], [7, 0], [0, -7.5]]) {
      box(root, 1.4, 0.03, 1.0, M.slime, x, 0.03, z);
      q.slime.push({ x, z, r: 0.8 });
    }
    // torches
    for (const [x, z] of [[-9.1, -9.1], [9.1, -9.1], [9.1, 9.1], [-9.1, 9.1], [-5.3, 1.5], [5.3, -1.5]]) {
      box(root, 0.1, 1.2, 0.1, '#5d4037', x, 0.6, z);
      box(root, 0.18, 0.2, 0.18, M.fire, x, 1.3, z);
      box(root, 0.1, 0.14, 0.1, M.fire2, x, 1.46, z);
    }
    // an underground spring to drink from
    const pond = { x0: 1.6, x1: 3.6, z0: -3.2, z1: -1.4 };
    box(root, 2.4, 0.06, 2.2, '#4a4350', 2.6, 0.02, -2.3);
    box(root, 2.0, 0.07, 1.8, M.water, 2.6, 0.03, -2.3);
    colliders.push(Object.assign({}, pond));
    ponds.push(pond);
    const water = { pos: new V3(2.6, 0, -2.3), bowl: new V3(2.6, 0, -0.95), taken: null };
    // bats circle under the ceiling
    for (let k = 0; k < 8; k++) {
      const b = buildCritter('bat');
      const c = k < 4 ? new V3(0, 0, 0) : new V3(k < 6 ? -15.5 : 15.5, 0, k < 6 ? -6 : 6);
      b.position.set(c.x, 2.4, c.z);
      root.add(b);
      q.bats.push({ g: b, c, rad: 1.5 + r() * 2.5, sp: 0.6 + r() * 0.8, ph: r() * 6, h: 2 + r() * 0.8, scatter: 0 });
    }
    // mine cart on a short track
    for (let k = 0; k < 5; k++) box(root, 0.12, 0.05, 1.3, '#795548', -15.5 + k * 0.7 - 1.4, 0.03, -6);
    box(root, 2.8, 0.04, 0.08, '#9e9e9e', -15.5, 0.06, -6.45);
    box(root, 2.8, 0.04, 0.08, '#9e9e9e', -15.5, 0.06, -5.55);
    const vendors = [stall(root, colliders, 'miner', -3.7, 1.4, Math.PI / 2, { counter: '#6d4c41', wall: '#4e342e', awning: '#fbc02d', top: '#8d6e63', shirt: '#546e7a', hair: '#bdbdbd', goods: ['⛑️', '⛏️', '🔦'] })];
    // the lake cavern: still water, glowing mushrooms and torches
    box(root, 4.6, 0.06, 5.6, M.water, -33.7, -1.58, -6.3);
    ponds.push({ x0: -36, x1: -31.4, z0: -9.1, z1: -3.5 });
    colliders.push({ x0: -36.2, x1: -31.4, z0: -9.2, z1: -3.4 });
    const glowCap = new THREE.MeshLambertMaterial({ color: '#80deea', emissive: '#26c6da', emissiveIntensity: 0.6 });
    for (const [x, z, s2] of [[-30.4, -10.6, 1], [-29.4, -11.6, 0.7], [-36.4, -0.6, 1.2], [-35.2, 1.4, 0.8], [-28.6, 1.4, 0.9], [-30.2, -2.4, 0.6]]) {
      box(root, 0.16 * s2, 0.5 * s2, 0.16 * s2, '#e0f7fa', x, -1.6 + 0.25 * s2, z);
      box(root, 0.6 * s2, 0.18 * s2, 0.6 * s2, glowCap, x, -1.6 + 0.55 * s2, z);
      colliders.push({ x, z, r: 0.3 * s2 });
    }
    for (const [x, z, y] of [[-21.5, -7.6, 0], [-27.2, -3.4, -1.6], [-27.4, -9.6, -1.6]]) {
      box(root, 0.1, 1.2, 0.1, '#5d4037', x, y + 0.6, z);
      box(root, 0.18, 0.2, 0.18, M.fire, x, y + 1.3, z);
      box(root, 0.1, 0.14, 0.1, M.fire2, x, y + 1.46, z);
    }
    const lakeSpot = addSpot(root, spots, colliders, -30.2, -5.2, 'hidden:lake', spotLooks.boulder, 0.4);
    lakeSpot.group.position.y = -1.6;
    // the geode: a little round room glittering with crystals
    const geoMat = new THREE.MeshLambertMaterial({ color: '#e1bee7', emissive: '#ab47bc', emissiveIntensity: 0.5 });
    const geoMat2 = new THREE.MeshLambertMaterial({ color: '#b3e5fc', emissive: '#29b6f6', emissiveIntensity: 0.5 });
    for (let i = 21; i < 31; i++) for (let j = 0; j < 12; j++) {
      const x = i + 0.5, z = j + 0.5;
      if (!T.inside(x, z) || x < 23) continue;
      const wall = [[1, 0], [-1, 0], [0, 1], [0, -1]].find(([dx, dz]) => !T.inside(x + dx, z + dz));
      if (!wall) continue;
      for (let k = 0; k < 2; k++) {
        const h = 0.5 + r() * 1.1;
        const c = box(root, 0.22, h, 0.22, (i + j + k) % 3 ? geoMat : geoMat2, x + wall[0] * 0.38 + (r() - 0.5) * 0.5, h / 2, z + wall[1] * 0.38 + (r() - 0.5) * 0.5);
        c.rotation.z = (r() - 0.5) * 0.6;
        c.rotation.x = (r() - 0.5) * 0.6;
      }
    }
    for (const [x, z, h] of [[25.4, 5.2, 0.9], [27.2, 7.6, 0.7], [26.6, 4.2, 0.5]]) { box(root, 0.3, h, 0.3, geoMat, x, h / 2, z); colliders.push({ x, z, r: 0.25 }); }
    const geodeSpot = addSpot(root, spots, colliders, 24.6, 7.6, 'hidden:geode', (g) => { box(g, 0.7, 0.4, 0.5, '#6d6373', 0, 0.2, 0); box(g, 0.2, 0.4, 0.2, geoMat2, 0.1, 0.5, 0); }, 0.4);
    void geodeSpot;
    const solid = (x, z) => inCore(x, z) && !open(x, z);
    const secrets = [
      { id: 'lake', name: 'The underground lake', rects: [{ x0: -31, x1: -27, z0: -12.5, z1: 3 }], hint: 'Past the old mine cart the tunnel goes on, they say. Down and down, to water that never sees the sun.' },
      { id: 'geode', name: 'The geode', rects: [{ x0: 22.6, x1: 30, z0: 1, z1: 11 }], hint: 'Bats fly out of the east tunnel every evening with glitter on their wings. Where do they sleep?' },
    ];
    return Object.assign({ colliders, spots, water, ponds, onPath: (x, z) => (inCore(x, z) && !open(x, z)) || ring(x, z), loop: L, vendors, q, solid,
      env: { sky: '#08070b', hemi: 0.34, sun: 0.08, fog: [20, 42], noWeather: true, dark: true } }, shapeOut(T, roofs, { secrets }));
  }

  // ----- Snowy Village: snow, sledding, a rocket at the observatory, December lights -----
  function buildSnowy(root) {
    const colliders = [], spots = [], ponds = [];
    const L = { x: 11, z0: -11, z1: 11 };
    const r = mulberry32(21);
    const q = { sled: null, rocket: null, festive: null, tree: null };
    // the village, a frozen pond in a hollow to the west (with an igloo), and a snowy ridge in the east with a cave in its north face
    const BASIN = [[-21.5, -12], [-30, -11], [-33.5, -4], [-31.5, 3], [-25.5, 5.5], [-21.5, 2]];
    const RIDGE = [[21, -4], [25, -8], [29.5, -7], [30.5, -1], [26.5, 3], [21.5, 3]];
    const ICV = { x0: 25.5, x1: 28.5, z0: -7.5, z1: -4.5 };
    const IGLOO = { x0: -31.4, x1: -29.6, z0: -8.4, z1: -6.6 };
    const onPath = loopOnPath(L, 1.3);
    const { T, roofs } = shapedPlace(root, {
      colliders,
      walk: [coreSquare({ sw: 3 }), [[-19.5, -13.5], [-24, -15], [-32, -12], [-35.5, -4], [-33, 4], [-26, 7.5], [-19.5, 6]],
        [[19.5, -9], [23.5, -12.5], [30.5, -10.5], [32, -2], [28, 4.5], [19.5, 4.5]]],
      areas: [
        { kind: 'hill', poly: BASIN, h: -0.8, step: 0.4, ring: 1 },
        { kind: 'hill', poly: RIDGE, h: 2.0, step: 0.4, ring: 1, steep: [0, 1, 2] },
        { kind: 'flat', rect: ICV, h: 0, under: true },
      ],
      roofs: [{ id: 'snowcave', zone: [{ x0: 24, x1: 31, z0: -9, z1: -3 }], under: [ICV], ceil: 1.3 }],
      style: { topA: '#d4dfea', topB: '#dbe5ef', topC: '#cfdbe6', pathA: '#b5c3d1', pathB: '#adbccb', side: '#9fb0c2', rock: '#8a96a3', outside: '#c9d5e1', outer: { h: 0, b: '#c3cfdb' }, path: onPath,
        tone: (x, z, h) => (h < -0.7 ? (hash2(x, z) < 0.5 ? '#bfe3f5' : '#b5dcf0') : h > 0.9 ? (hash2(x, z) < 0.5 ? '#eef4fa' : '#e3ecf5') : null) },
      wall: { h: 0.8, a: '#8d6e63', b: '#7b5e52' },
      gate: { gate: '#6d4c41' },
    });
    // wooden chalets with snowy roofs
    const woods = ['#a1785a', '#8d6e4c', '#b48a64', '#7b5a3e'];
    function chalet(x, z, rot, k) {
      const g = pivot(root, x, 0, z);
      g.rotation.y = rot;
      box(g, 4, 2.6, 4.2, woods[k % 4], 0, 1.3, 0);
      box(g, 4.4, 0.35, 4.6, '#f5f9ff', 0, 2.75, 0);
      box(g, 3.2, 0.4, 3.6, '#f5f9ff', 0, 3.1, 0);
      box(g, 1.8, 0.4, 2.4, '#f5f9ff', 0, 3.5, 0);
      box(g, 0.8, 1.3, 0.08, '#5d4037', 0.9, 0.65, 2.12);
      for (const wx of [-1.1, 0.1]) { box(g, 0.7, 0.7, 0.06, '#ffffff', wx, 1.6, 2.12); box(g, 0.56, 0.56, 0.07, M.window, wx, 1.6, 2.13); }
      box(g, 0.4, 0.9, 0.4, '#8d8d8d', 1.4, 3.3, -1);
      return g;
    }
    for (let k = 0; k < 6; k++) chalet(-17.6 + k * 4.4, -17, 0, k);
    colliders.push({ x0: -22, x1: 6.6, z0: -22, z1: -14.7 });
    for (let k = 0; k < 3; k++) chalet(17.4, 7.6 + k * 4.4, -Math.PI / 2, k + 2);
    colliders.push({ x0: 15.2, x1: 22, z0: 5.3, z1: 18.4 });
    // the sled hill: a stepped snowy ramp, ride down from the top (game.js)
    const hx0 = 13, hx1 = 18.6, hz0 = -18.8, hz1 = -9.2, top = 2.4;
    for (let k = 0; k < 10; k++) {
      const z0 = hz0 + k * ((hz1 - hz0) / 10), h = top * (1 - k / 10) + 0.08;
      box(root, hx1 - hx0, h, (hz1 - hz0) / 10 + 0.02, k % 2 ? '#eef4fa' : '#e3ecf5', (hx0 + hx1) / 2, h / 2, z0 + (hz1 - hz0) / 20);
    }
    box(root, 0.2, 0.04, hz1 - hz0, '#cfd9e3', 15.4, top * 0.5, (hz0 + hz1) / 2);
    colliders.push({ x0: hx0, x1: hx1, z0: hz0 - 0.5, z1: hz1 });
    const sledMesh = pivot(root, 15.8, 0, -7.9);
    box(sledMesh, 0.6, 0.08, 1.1, '#c62828', 0, 0.16, 0);
    for (const sx of [-0.26, 0.26]) box(sledMesh, 0.05, 0.06, 1.2, '#9e9e9e', sx, 0.06, 0.02);
    box(sledMesh, 0.6, 0.18, 0.06, '#c62828', 0, 0.26, 0.55);
    const ssign = textSprite('🛷 Sledding', 0.5);
    ssign.position.set(15.8, 1.6, -8.3);
    root.add(ssign);
    q.sled = { pad: new V3(15.8, 0, -7.4), x: 15.8, z0: -18.2, z1: -7.6, top, hz1, mesh: sledMesh };
    // the observatory and its rocket (fuel it with moonstones)
    const ox = -16.8, oz = -4;
    box(root, 3.2, 2.2, 3.2, '#eceff1', ox, 1.1, oz);
    [[2.8, 0.5], [2.3, 0.5], [1.6, 0.45], [0.9, 0.4]].forEach(([w, h], k) => box(root, w, h, w, '#cfd8dc', ox, 2.45 + k * 0.48, oz));
    box(root, 0.5, 0.5, 1.6, '#455a64', ox + 0.6, 3.3, oz + 0.6);
    colliders.push({ x0: ox - 1.7, x1: ox + 1.7, z0: oz - 1.7, z1: oz + 1.7 });
    const rk = pivot(root, -15.2, 0, 4);
    box(rk, 2, 0.2, 2, '#9e9e9e', 0, 0.1, 0);
    box(rk, 0.9, 2.6, 0.9, '#fafafa', 0, 1.6, 0);
    box(rk, 0.7, 0.6, 0.7, '#e53935', 0, 3.2, 0);
    box(rk, 0.4, 0.4, 0.4, '#e53935', 0, 3.7, 0);
    box(rk, 0.45, 0.45, 0.06, M.window, 0, 2.2, 0.46);
    for (const [x, z] of [[0.55, 0], [-0.55, 0], [0, 0.55], [0, -0.55]]) box(rk, Math.abs(x) ? 0.25 : 0.1, 0.8, Math.abs(z) ? 0.25 : 0.1, '#e53935', x, 0.6, z);
    const rsign = textSprite('🚀', 0.5);
    rsign.position.set(0, 4.5, 0);
    rk.add(rsign);
    colliders.push({ x: -15.2, z: 4, r: 1.0 });
    q.rocket = { pos: new V3(-15.2, 0, 4), group: rk, sign: rsign };
    // the big tree on the square, with lights in December
    bigPine(root, 0, 2, 1.1, true);
    colliders.push({ x: 0, z: 2, r: 1.2 });
    const fest = pivot(root);
    for (let k = 0; k < 16; k++) {
      const a = k * 2.4, y = 1 + (k / 16) * 2.6, rad = 1.3 * (1 - k / 22);
      box(fest, 0.12, 0.12, 0.12, M.bulbs[k % 5], Math.sin(a) * rad, y * 1.1, 2 + Math.cos(a) * rad);
    }
    box(fest, 0.3, 0.3, 0.1, M.gold, 0, 4.4, 2);
    [[-1, 3.4, '#e53935'], [1.1, 3.2, '#1e88e5'], [0.3, 3.5, '#43a047']].forEach(([x, z, c]) => { box(fest, 0.4, 0.35, 0.4, c, x, 0.18, z); box(fest, 0.42, 0.06, 0.08, '#ffd54f', x, 0.3, z); });
    for (let k = 0; k < 6; k++) for (let i = 0; i < 8; i++) box(fest, 0.1, 0.1, 0.1, M.bulbs[(i + k) % 5], -17.6 + k * 4.4 - 1.6 + i * 0.45, 2.75, -14.8);
    fest.visible = false;
    q.festive = fest;
    // snowmen
    for (const [x, z] of [[-6, -6], [6.5, 7], [-7, 8]]) {
      box(root, 0.8, 0.7, 0.8, '#ffffff', x, 0.35, z);
      box(root, 0.6, 0.55, 0.6, '#ffffff', x, 0.95, z);
      box(root, 0.42, 0.42, 0.42, '#ffffff', x, 1.42, z);
      box(root, 0.08, 0.08, 0.25, '#ff9800', x, 1.42, z + 0.3);
      box(root, 0.46, 0.06, 0.46, '#e53935', x, 1.2, z);
      colliders.push({ x, z, r: 0.5 });
    }
    for (const [x, z] of [[-6, -9], [6, -9], [-9, 6], [9, 3]]) {
      box(root, 0.14, 2.2, 0.14, '#37474f', x, 1.1, z);
      box(root, 0.3, 0.3, 0.3, M.lamp, x, 2.3, z);
      colliders.push({ x, z, r: 0.15 });
    }
    const vendors = [stall(root, colliders, 'igloo', 13.9, 1.5, -Math.PI / 2, { counter: '#e3f2fd', wall: '#bbdefb', awning: '#1e88e5', top: '#ffffff', shirt: '#c62828', hair: '#fafafa', goods: ['🧥', '🎅', '🍵'] })];
    const water = drinkSpot(root, colliders, -2.4, 13.6, 'trough');
    const looks = [(g) => { box(g, 0.7, 0.45, 0.7, '#e8f0f8', 0, 0.22, 0); box(g, 0.5, 0.25, 0.5, '#2e6b3a', 0.05, 0.55, 0); box(g, 0.5, 0.06, 0.5, '#ffffff', 0.05, 0.69, 0); },
      (g) => { box(g, 0.4, 0.35, 0.4, '#e53935', 0, 0.18, 0); box(g, 0.42, 0.06, 0.1, '#ffd54f', 0, 0.3, 0); box(g, 0.3, 0.25, 0.3, '#1e88e5', 0.32, 0.12, 0.1); },
      spotLooks.signpost];
    [[-12.7, -6], [12.7, -3], [-6, -12.7], [5, -12.7], [-12.7, 8.5], [12.7, 13], [4.5, 4.5], [-4, 10]].forEach(([x, z], i) => addSpot(root, spots, colliders, x, z, 'sniff', looks[i % 3], 0.42));
    tufts(root, 120, '#ffffff', (x, z) => !onPath(x, z), r, 0.05, 0.2);
    // the frozen pond and the igloo
    const ig = pivot(root, -30.5, -0.8, -7.5);
    for (let k = 0; k < 4; k++) {
      const w = 3.4 - k * 0.7, hh = 0.55, y = k * hh;
      if (k < 2) {
        for (const [x0, x1, z0, z1] of [[-w / 2, w / 2, -w / 2, -w / 2 + 0.5], [-w / 2, w / 2, w / 2 - 0.5, w / 2], [-w / 2, -w / 2 + 0.5, -w / 2 + 0.5, w / 2 - 0.5], [w / 2 - 0.5, w / 2, -w / 2 + 0.5, -0.6], [w / 2 - 0.5, w / 2, 0.6, w / 2 - 0.5]]) box(ig, x1 - x0, hh, z1 - z0, k % 2 ? '#f5f9ff' : '#e8f1fa', (x0 + x1) / 2, y + hh / 2, (z0 + z1) / 2);
      } else box(ig, w, hh, w, k % 2 ? '#f5f9ff' : '#e8f1fa', 0, y + hh / 2, 0);
    }
    box(ig, 0.9, 0.9, 0.8, '#f5f9ff', 2.1, 0.45, -1.1); box(ig, 0.9, 0.9, 0.8, '#f5f9ff', 2.1, 0.45, 1.1); box(ig, 0.9, 0.3, 3.0, '#f5f9ff', 2.1, 1.05, 0);
    colliders.push({ x0: -28.85, x1: -27.95, z0: -9.0, z1: -8.2 }, { x0: -28.85, x1: -27.95, z0: -6.8, z1: -6.0 });
    box(ig, 0.18, 0.18, 0.18, M.lamp, -0.9, 0.5, 0.9);
    box(ig, 0.8, 0.06, 0.6, '#c62828', -0.6, 0.03, -0.5);
    for (const [x0, x1, z0, z1] of [[-32.2, -28.8, -9.2, -8.7], [-32.2, -28.8, -6.3, -5.8], [-32.2, -31.7, -8.7, -6.3], [-29.3, -28.8, -8.7, -8.1], [-29.3, -28.8, -6.9, -6.3]]) colliders.push({ x0, x1, z0, z1 });
    roofs.push({ id: 'igloo', test: [IGLOO], mats: fadeable(ig) });
    const igSpot = addSpot(root, spots, colliders, -30.9, -7.3, 'hidden:igloo', looks[1], 0.3);
    igSpot.group.position.y = -0.8;
    for (const [x, z] of [[-25.6, -8.6], [-27.6, 0.6]]) { const y = T.height(x, z); box(root, 0.7, 0.6, 0.7, '#ffffff', x, y + 0.3, z); box(root, 0.5, 0.45, 0.5, '#ffffff', x, y + 0.82, z); box(root, 0.07, 0.07, 0.22, '#ff9800', x, y + 0.85, z + 0.27); colliders.push({ x, z, r: 0.45 }); }
    // the ridge: a bench and a lamp up top, and the snow cave under its north face
    { const x = 25.5, z = -0.6, y = T.height(x, z); const g = pivot(root, x, y, z); g.userData.seat = 1; box(g, 1.6, 0.08, 0.45, '#8d6e63', 0, 0.42, 0); box(g, 1.6, 0.35, 0.08, '#8d6e63', 0, 0.68, -0.2); for (const bx of [-0.65, 0.65]) box(g, 0.1, 0.4, 0.4, '#37474f', bx, 0.2, 0); colliders.push({ x, z, r: 0.8 }); }
    { const x = 23.6, z = -1.6, y = T.height(x, z); box(root, 0.14, 2.2, 0.14, '#37474f', x, y + 1.1, z); box(root, 0.3, 0.3, 0.3, M.lamp, x, y + 2.3, z); colliders.push({ x, z, r: 0.15 }); }
    const icy = new THREE.MeshLambertMaterial({ color: '#b3e5fc', emissive: '#4fc3f7', emissiveIntensity: 0.25 });
    for (const [x, z, h] of [[25.9, -4.9, 0.8], [28, -5, 0.5], [26.4, -6.9, 0.4]]) box(root, 0.28, h, 0.28, icy, x, h / 2, z);
    const caveSpot = addSpot(root, spots, colliders, 27.1, -5.4, 'hidden:snowcave', looks[0], 0.4);
    void caveSpot;
    const secrets = [
      { id: 'igloo', name: 'The igloo', rects: [IGLOO], hint: 'Someone built an igloo by the frozen pond, past the observatory. Nobody knows who.' },
      { id: 'snowcave', name: 'The snow cave', rects: [ICV], hint: 'The ridge east of the village has a snowy north side. The wind blows right into a hole there.' },
    ];
    return Object.assign({ colliders, spots, water, ponds, onPath, loop: L, vendors, q, env: { snowFall: true } }, shapeOut(T, roofs, { secrets, lookout: { x0: 21.5, x1: 30, z0: -5, z1: 3 } }));
  }

  // ----- Moonlight Carnival: game booths, a Ferris wheel, a carousel and lights -----
  function buildCarnival(root) {
    const colliders = [], spots = [], ponds = [];
    const L = { x: 11, z0: -11, z1: 11 };
    const r = mulberry32(77);
    const q = { wheel: null, carousel: null, booths: [] };
    // the fairground, a raised boardwalk in the east with the big top on it, and a quiet corner behind the north-west tent
    const BW = [[22, -4.5], [30, -3.5], [32, 2], [29.5, 8.5], [22.5, 8.5], [22, 4.6]];
    const BIGTOP = { x0: 25.6, x1: 29.4, z0: 0.6, z1: 4.4 };
    const onPath = loopOnPath(L, 1.4);
    const { T, roofs } = shapedPlace(root, {
      colliders,
      walk: [coreSquare({ sw: 4, se: 4 }), [[19.5, -5], [24, -7], [31, -5.5], [33.5, 2], [30.5, 9.5], [23, 10.5], [19.5, 8]],
        [[-19.5, -10], [-23, -11.5], [-27.5, -17], [-25, -23.5], [-17, -23], [-13, -19.5]]],
      areas: [
        { kind: 'flat', poly: BW, h: 0.6 },
        { kind: 'stairs', rect: { x0: 20, x1: 22, z0: 1, z1: 3 }, axis: 'x', h0: 0, h1: 0.6, n: 2 },
      ],
      style: { topA: '#62704c', topB: '#5c6a47', topC: '#687751', pathA: '#b59c78', pathB: '#ad9472', side: '#6d5a3e', stair: '#a1785a', stairSide: '#7b5a3e', outside: '#4f5d3f', outer: { h: 0, b: '#4a573b' }, path: onPath,
        tone: (x, z, h) => (h > 0.4 ? (Math.floor(z) % 2 ? '#a1785a' : '#96704f') : null) },
      wall: { h: 0.8, a: '#d7ccc8', b: '#c7bcb8' },
      gate: { gate: '#8d6e63' },
    });
    // Ferris wheel
    const wx = 0, wz = -15.6, hubY = 6.3, R = 5;
    for (const sx of [-1.5, 1.5]) {
      for (const lx of [-1, 1]) {
        const leg = pivot(root, wx + lx * 1.6, 0, wz + sx * 0.35);
        leg.rotation.z = -lx * 0.25;
        box(leg, 0.25, hubY + 0.4, 0.25, '#9e9e9e', 0, (hubY + 0.4) / 2, 0);
      }
    }
    box(root, 4.6, 0.3, 2.4, '#757575', wx, 0.15, wz);
    const wheel = pivot(root, wx, hubY, wz);
    box(wheel, 0.6, 0.6, 1.0, '#e0e0e0', 0, 0, 0);
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      const seg = box(wheel, 0.18, 2.0, 0.18, k % 2 ? '#e53935' : '#fdd835', Math.sin(a) * R, Math.cos(a) * R, 0);
      seg.rotation.z = -a + Math.PI / 2;
      const b = box(wheel, 0.14, 0.14, 0.14, M.bulbs[k % 5], Math.sin(a) * (R + 0.15), Math.cos(a) * (R + 0.15), 0.12);
      b.rotation.z = -a;
    }
    const gondolas = [];
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      const sp = box(wheel, 0.1, R, 0.1, '#bdbdbd', Math.sin(a) * R / 2, Math.cos(a) * R / 2, 0);
      sp.rotation.z = -a;
      const gp = pivot(wheel, Math.sin(a) * R, Math.cos(a) * R, 0.5);
      box(gp, 0.08, 0.5, 0.08, '#9e9e9e', 0, -0.25, 0);
      box(gp, 0.9, 0.55, 0.7, ['#42a5f5', '#ef5350', '#66bb6a', '#ffca28'][k % 4], 0, -0.75, 0);
      box(gp, 0.95, 0.08, 0.75, '#fafafa', 0, -0.45, 0);
      gondolas.push(gp);
    }
    colliders.push({ x0: wx - 2.6, x1: wx + 2.6, z0: wz - 1.4, z1: wz + 1.4 });
    q.wheel = { group: wheel, gondolas, spot: new V3(wx, 0, wz + 3.2), speed: 0.12 };
    const wsign = textSprite('🎡 Ferris wheel', 0.5);
    wsign.position.set(wx, 1.6, wz + 1.9);
    root.add(wsign);
    // carousel
    const car = pivot(root, 0, 0, 2);
    for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; const b = box(car, 2.2, 0.25, 1.0, k % 2 ? '#f8bbd0' : '#fff59d', Math.sin(a) * 1.6, 0.12, Math.cos(a) * 1.6); b.rotation.y = a; }
    box(car, 0.25, 3, 0.25, M.gold, 0, 1.5, 0);
    for (let k = 0; k < 3; k++) box(car, 5.4 - k * 1.6, 0.35, 5.4 - k * 1.6, k % 2 ? '#ffffff' : '#e53935', 0, 3 + k * 0.35, 0);
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2, hx = Math.sin(a) * 1.8, hz = Math.cos(a) * 1.8;
      box(car, 0.06, 2.6, 0.06, M.gold, hx, 1.6, hz);
      const horse = pivot(car, hx, 1.0, hz);
      horse.rotation.y = a + Math.PI / 2;
      box(horse, 0.24, 0.32, 0.6, ['#ffffff', '#ffe0b2', '#e1bee7'][k % 3], 0, 0, 0);
      box(horse, 0.2, 0.3, 0.22, ['#ffffff', '#ffe0b2', '#e1bee7'][k % 3], 0, 0.22, 0.3);
      box(horse, 0.08, 0.2, 0.3, '#8d6e63', 0, 0.28, 0.12);
    }
    colliders.push({ x: 0, z: 2, r: 2.9 });
    q.carousel = car;
    // game booths: do the trick the sign asks for
    const decor = [
      (g) => { for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; box(g, 0.1, 0.1, 0.1, '#ff7043', Math.sin(a) * 0.35, 1.5 + Math.cos(a) * 0.35, -0.5); } },
      (g) => { for (let k = 0; k < 5; k++) box(g, 0.1, 0.3, 0.1, ['#43a047', '#1e88e5', '#e53935'][k % 3], -0.6 + k * 0.3, 1.07, 0.1); },
      (g) => { box(g, 0.2, 1.6, 0.2, '#fafafa', 0.5, 1.7, -0.5); box(g, 0.3, 0.3, 0.3, M.gold, 0.5, 2.6, -0.5); },
    ];
    [[-13.9, -6, '#e53935'], [-13.9, 0, '#1e88e5'], [-13.9, 6, '#8e24aa']].forEach(([x, z, c], k) => {
      q.booths.push(gameBooth(root, colliders, x, z, Math.PI / 2, { counter: '#fff3e0', wall: c, awning: c, decor: decor[k] }));
    });
    // tents and carts
    for (const [x, z] of [[-14.5, -15.5], [14.5, -15.5]]) {
      for (let k = 0; k < 4; k++) box(root, 3.4 - k * 0.8, 0.6, 3.4 - k * 0.8, k % 2 ? '#e53935' : '#ffffff', x, 0.3 + k * 0.6, z);
      box(root, 0.1, 0.8, 0.1, M.gold, x, 2.8, z);
      colliders.push({ x, z, r: 1.8 });
    }
    for (const [x, z, c] of [[-5.5, 14.5, '#f48fb1'], [5.5, 14.5, '#ffd54f']]) {
      box(root, 1.2, 0.8, 0.8, c, x, 0.6, z);
      for (const sx of [-0.45, 0.45]) box(root, 0.3, 0.3, 0.1, '#424242', x + sx, 0.15, z + 0.42);
      box(root, 1.3, 0.1, 0.9, '#ffffff', x, 1.6, z);
      box(root, 0.06, 0.6, 0.06, '#eeeeee', x, 1.3, z);
      colliders.push({ x, z, r: 0.75 });
    }
    // string lights along the path
    for (const [x, z] of [[-12.4, -12.4], [12.4, -12.4], [12.4, 12.4], [-12.4, 12.4], [-3.2, 12.4], [3.2, 12.4]]) {
      box(root, 0.12, 2.6, 0.12, '#5d4037', x, 1.3, z);
      box(root, 0.26, 0.26, 0.26, M.bulbs[Math.floor(r() * 5)], x, 2.7, z);
      colliders.push({ x, z, r: 0.15 });
    }
    for (let k = 0; k < 24; k++) {
      const t = k / 24;
      box(root, 0.12, 0.12, 0.12, M.bulbs[k % 5], -12.4 + t * 24.8, 2.45 - Math.sin(t * Math.PI) * 0.5, -12.4);
      box(root, 0.12, 0.12, 0.12, M.bulbs[(k + 2) % 5], -12.4 + t * 24.8, 2.45 - Math.sin(t * Math.PI) * 0.5, 12.4);
    }
    const vendors = [stall(root, colliders, 'prizes', 13.9, 0, -Math.PI / 2, { counter: '#ffecb3', wall: '#ff7043', awning: '#7e57c2', top: '#fff8e1', shirt: '#7e57c2', hair: '#ff8a65', goods: ['🧸', '🦄', '🎟️'] })];
    const water = drinkSpot(root, colliders, -2.4, 13.6);
    const hay = (g) => { box(g, 0.9, 0.5, 0.6, '#e6c35c', 0, 0.25, 0); box(g, 0.92, 0.06, 0.62, '#c9a43c', 0, 0.3, 0); };
    const popcorn = (g) => { box(g, 0.35, 0.45, 0.35, '#e53935', 0, 0.22, 0); box(g, 0.36, 0.45, 0.1, '#ffffff', 0, 0.22, 0); box(g, 0.3, 0.12, 0.3, '#fff59d', 0, 0.5, 0); };
    [[-6, -12.7], [6, -12.7], [-12.7, -10], [12.7, -9], [12.7, 8], [-12.7, 10], [5.5, 7.5], [-5.5, 7.5]].forEach(([x, z], i) => addSpot(root, spots, colliders, x, z, 'sniff', i % 2 ? hay : popcorn, 0.42));
    flowerField(root, 120, ['#ff5252', '#ffeb3b', '#40c4ff', '#e040fb', '#69f0ae'], (x, z) => !onPath(x, z), r);
    // the big top on the boardwalk: walk in through the flap
    const tent = pivot(root, 27.5, 0.6, 2.5);
    const stripe = (k) => (k % 2 ? '#ffffff' : '#e53935');
    for (let k = 0; k < 10; k++) {
      const t = -2.5 + k * 0.5 + 0.25;
      box(tent, 0.5, 1.8, 0.3, stripe(k), t, 0.9, -2.35);
      box(tent, 0.5, 1.8, 0.3, stripe(k), t, 0.9, 2.35);
      box(tent, 0.3, 1.8, 0.5, stripe(k + 1), 2.35, 0.9, t);
      if (Math.abs(t) > 0.8) box(tent, 0.3, 1.8, 0.5, stripe(k + 1), -2.35, 0.9, t);
    }
    box(tent, 0.3, 0.5, 1.6, '#e53935', -2.35, 1.55, 0);
    for (let k = 0; k < 4; k++) box(tent, 5.4 - k * 1.3, 0.55, 5.4 - k * 1.3, k % 2 ? '#ffffff' : '#e53935', 0, 1.95 + k * 0.5, 0);
    box(tent, 0.1, 0.9, 0.1, M.gold, 0, 4.2, 0); box(tent, 0.5, 0.3, 0.04, '#ffd54f', 0.27, 4.5, 0);
    box(tent, 3.0, 0.04, 3.0, '#e6c35c', 0, 0.02, 0);
    box(tent, 3.2, 0.2, 0.15, '#e53935', 0, 0.1, -1.5); box(tent, 3.2, 0.2, 0.15, '#e53935', 0, 0.1, 1.5); box(tent, 0.15, 0.2, 3.2, '#e53935', 1.5, 0.1, 0);
    box(tent, 0.6, 0.4, 0.6, '#1e88e5', 0.6, 0.2, 0.4); box(tent, 0.62, 0.06, 0.62, '#ffd54f', 0.6, 0.42, 0.4);
    box(tent, 0.18, 0.18, 0.18, M.bulbs[1], 1.6, 1.5, -1.6);
    for (const [x0, x1, z0, z1] of [[24.9, 30.1, -0.2, 0.4], [24.9, 30.1, 4.6, 5.2], [29.6, 30.1, 0.4, 4.6], [24.9, 25.4, 0.4, 1.6], [24.9, 25.4, 3.4, 4.6]]) colliders.push({ x0, x1, z0, z1 });
    roofs.push({ id: 'bigtop', test: [BIGTOP], mats: fadeable(tent) });
    const topSpot = addSpot(root, spots, colliders, 28.4, 1.6, 'hidden:bigtop', popcorn, 0.35);
    topSpot.group.position.y = 0.6;
    for (let k = 0; k < 14; k++) { const t = k / 13; box(root, 0.12, 0.12, 0.12, M.bulbs[k % 5], 22.4 + t * 7.2, 0.6 + 2.2 - Math.sin(t * Math.PI) * 0.4, 7.8); }
    for (const x of [22.4, 29.6]) { box(root, 0.12, 2.4, 0.12, '#5d4037', x, 0.6 + 1.2, 7.8); colliders.push({ x, z: 7.8, r: 0.15 }); }
    for (const [x, z] of [[23.2, -3], [30.5, 6.2]]) { box(root, 0.7, 0.5, 0.7, '#e6c35c', x, 0.85, z); colliders.push({ x, z, r: 0.45 }); }
    // behind the north-west tent: the fortune teller’s wagon
    const wg = pivot(root, -23, 0, -18.4);
    wg.rotation.y = 0.5;
    box(wg, 3.2, 1.8, 1.8, '#7e57c2', 0, 1.25, 0);
    box(wg, 3.4, 0.25, 2.0, '#ffd54f', 0, 2.25, 0);
    box(wg, 2.2, 0.35, 1.4, '#5e35b1', 0, 2.5, 0);
    for (const [x, z] of [[-1, -0.95], [1, -0.95], [-1, 0.95], [1, 0.95]]) box(wg, 0.7, 0.7, 0.12, '#5d4037', x, 0.35, z);
    box(wg, 0.8, 0.8, 0.06, M.window, 0.6, 1.4, 0.92);
    box(wg, 0.3, 0.3, 0.3, M.orb, 0.6, 1.4, 0.7);
    box(wg, 0.6, 1.3, 0.06, '#4527a0', -0.8, 1.0, 0.92);
    // the wagon is long and narrow: two circles along its length instead of one big one
    for (const k of [-0.85, 0.85]) colliders.push({ x: -23 + Math.cos(0.5) * k, z: -18.4 - Math.sin(0.5) * k, r: 1.0 });
    { const g = pivot(root, -20.2, 0, -21.2); for (let k = 0; k < 3; k++) box(g, 0.7, 0.6, 0.7, '#8d6e4c', (k - 1) * 0.75, 0.3, 0); box(g, 0.7, 0.6, 0.7, '#a1785a', 0.35, 0.9, 0); colliders.push({ x0: -21.35, x1: -19.05, z0: -21.6, z1: -20.8 }); }
    const wagSpot = addSpot(root, spots, colliders, -21.2, -16, 'hidden:wagon', hay, 0.42);
    void wagSpot;
    const secrets = [
      { id: 'bigtop', name: 'Inside the big top', rects: [BIGTOP], hint: 'The big top on the boardwalk looks closed, but the flap on the west side is never tied.' },
      { id: 'wagon', name: 'The fortune teller’s wagon', rects: [{ x0: -27.5, x1: -19.6, z0: -23.5, z1: -12 }], hint: 'Madame Zelda parks her wagon behind one of the tents. She says she knew you’d come.' },
    ];
    return Object.assign({ colliders, spots, water, ponds, onPath, loop: L, vendors, q }, shapeOut(T, roofs, { secrets }));
  }

  // ----- Fairy Realm: talking animals, floating toys, the statue puzzle -----
  function buildFairy(root) {
    const colliders = [], spots = [], ponds = [];
    const L = { x: 11, z0: -11, z1: 11 };
    const r = mulberry32(55);
    const q = { statues: [], orb: null, floaters: [], animals: [], motes: null };
    // the realm, and a soft green hill to the north: a fairy ring on top, a glowing grotto in its rocky west side
    const FH = [[-9, -21], [-6, -27.5], [1, -30], [8, -28.5], [11, -23.5], [10, -20.8]];
    const FGR = { x0: -7.4, x1: -4.5, z0: -26, z1: -23.5 };
    const RING = { x0: 0.4, x1: 4.6, z0: -28.4, z1: -24.6 };
    const onPath = loopOnPath(L, 1.3);
    const { T, roofs } = shapedPlace(root, {
      colliders,
      walk: [coreSquare({ nw: 3, ne: 5, sw: 5, se: 3 }), [[-12, -19.5], [-10, -26], [-3, -31.5], [6, -32], [12.5, -26.5], [14.5, -19.5]]],
      areas: [
        { kind: 'hill', poly: FH, h: 2.0, step: 0.4, ring: 1, steep: [0] },
        { kind: 'flat', rect: FGR, h: 0, under: true },
      ],
      roofs: [{ id: 'fairygrotto', zone: [{ x0: -9, x1: -3, z0: -28, z1: -21.5 }], under: [FGR], ceil: 1.3 }],
      style: { topA: '#a5e2b6', topB: '#9edcb0', topC: '#ace6bc', pathA: '#e6d3f5', pathB: '#dccaee', side: '#a98cc9', rock: '#b39ddb', outside: '#8fd0a2', outer: { h: 0, b: '#88c99b' }, path: onPath,
        tone: (x, z, h) => (h > 1 ? (hash2(x, z) < 0.5 ? '#aee6bd' : '#a7e1b6') : null) },
      wall: { h: 0.7, a: '#f8bbd0', b: '#ce93d8' },
      gate: false,
    });
    // the glowing orb and four stone dogs around it
    const O = new V3(0, 0, -2);
    box(root, 6.6, 0.05, 6.6, '#d9c8ef', O.x, 0.025, O.z);
    box(root, 0.8, 0.9, 0.8, '#e0e0e0', O.x, 0.45, O.z);
    const orb = box(root, 0.6, 0.6, 0.6, M.orb, O.x, 1.4, O.z);
    colliders.push({ x: O.x, z: O.z, r: 0.6 });
    q.orb = { mesh: orb, pos: O };
    const stone = new THREE.MeshLambertMaterial({ color: '#b8b8c2' });
    [[0, -3.4, 0], [3.4, 0, 3], [0, 3.4, 2], [-3.4, 0, 1]].forEach(([dx, dz, target]) => {
      const p = pivot(root, O.x + dx, 0, O.z + dz);
      box(p, 0.9, 0.5, 0.9, '#d6d6de', 0, 0.25, 0);
      const s = pivot(p, 0, 0.5, 0);
      const d = buildDog('husky', 'grey');
      d.root.traverse((m) => { if (m.isMesh) m.material = stone; });
      d.patches.forEach((pt) => { pt.visible = false; });
      d.root.scale.setScalar(1.3);
      s.add(d.root);
      colliders.push({ x: O.x + dx, z: O.z + dz, r: 0.6 });
      q.statues.push({ group: s, pos: new V3(O.x + dx, 0, O.z + dz), rot: 0, target, turn: 0 });
    });
    // giant mushrooms and candy trees
    const free = (x, z, m = 2) => T.inside(x, z) && !onPath(x, z) && Math.hypot(x - O.x, z - O.z) > 5 && !(x > 12 && x < 16 && z > 2 && z < 8) && !(Math.abs(x) < 3.5 && z > 11);
    let n = 0;
    for (let k = 0; k < 400 && n < 16; k++) {
      const x = (r() * 2 - 1) * 18, z = (r() * 2 - 1) * 18;
      if (!free(x, z) || onPath(x + 1.5, z) || onPath(x, z + 1.5) || onPath(x - 0.8, z - 0.8)) continue;
      const s = 0.8 + r() * 0.8, red = n % 3 !== 2;
      box(root, 0.4 * s, 1.4 * s, 0.4 * s, '#fff8e1', x, 0.7 * s, z);
      box(root, 1.6 * s, 0.5 * s, 1.6 * s, red ? '#e53935' : '#9575cd', x, 1.55 * s, z);
      box(root, 1.1 * s, 0.3 * s, 1.1 * s, red ? '#e53935' : '#9575cd', x, 1.9 * s, z);
      for (const [dx, dz] of [[0.4, 0.3], [-0.3, 0.5], [0.1, -0.5]]) box(root, 0.18 * s, 0.06, 0.18 * s, '#ffffff', x + dx * s, 2.06 * s, z + dz * s);
      colliders.push({ x, z, r: 0.35 * s + 0.1 });
      n++;
    }
    flowerField(root, 260, ['#f48fb1', '#ce93d8', '#80deea', '#fff59d', '#ffffff'], (x, z) => !onPath(x, z), r);
    // a glowing pond
    const pond = { x0: -9, x1: -5.5, z0: -9.5, z1: -7 };
    box(root, 4.0, 0.06, 3.0, '#d1c4e9', -7.25, 0.02, -8.25);
    box(root, 3.5, 0.07, 2.5, M.orb, -7.25, 0.03, -8.25);
    colliders.push(Object.assign({}, pond));
    ponds.push(pond);
    // floating toys drift around: catch them!
    ['bone', 'duck', 'donut', 'bouncy', 'rope'].forEach((t, k) => {
      const g = buildToy(t);
      g.scale.setScalar(1.5);
      const glow = emojiSprite('✨', 0.4);
      glow.position.y = 0.35;
      g.add(glow);
      const a = (k / 5) * Math.PI * 2;
      g.position.set(Math.sin(a) * 7, 1.3, Math.cos(a) * 7);
      root.add(g);
      q.floaters.push({ g, a, rad: 6 + r() * 2, sp: 0.08 + r() * 0.06, ph: r() * 6, away: 0 });
    });
    // talking animals
    [['bunny', -12.8, -5], ['fox', 12.8, -7], ['deer', -6, 12.8], ['hedgehog', 6, -12.8]].forEach(([kind, x, z], k) => {
      const g = buildCritter(kind);
      g.position.set(x, 0, z);
      g.rotation.y = Math.atan2(-x, -z);
      root.add(g);
      const bubble = textSprite('…', 0.36);
      bubble.position.set(0, kind === 'deer' ? 1.5 : 0.9, 0);
      bubble.visible = false;
      g.add(bubble);
      colliders.push({ x, z, r: 0.35 });
      q.animals.push({ g, kind, bubble, t: 0, line: k });
    });
    // fairy dust in the air
    const N = 60;
    const mm = new THREE.InstancedMesh(geo(0.06, 0.06, 0.06), M.firefly, N);
    const data = [];
    for (let k = 0; k < N; k++) data.push([(r() * 2 - 1) * 14, 0.3 + r() * 2.2, (r() * 2 - 1) * 14, r() * 6]);
    mm.frustumCulled = false;
    root.add(mm);
    q.motes = { mesh: mm, data };
    // a portal arch over the way home
    for (const sx of [-1, 1]) box(root, 0.3, 2.6, 0.3, M.crystal, sx * 1.6, 1.3, 19.3);
    box(root, 3.5, 0.3, 0.3, M.crystal, 0, 2.7, 19.3);
    { const sign = textSprite('🏠 Home', 0.7); sign.position.set(0, 3.3, 19.3); root.add(sign); }
    const vendors = [stall(root, colliders, 'fairyshop', 13.9, 5, -Math.PI / 2, { counter: '#f8bbd0', wall: '#ce93d8', awning: '#80deea', top: '#fff', shirt: '#81c784', hair: '#fff59d', goods: ['🦋', '🪄', '🧚'] })];
    const water = drinkSpot(root, colliders, -2.4, 13.6);
    const glowstone = (g) => { box(g, 0.5, 0.35, 0.5, '#e1bee7', 0, 0.17, 0); box(g, 0.25, 0.25, 0.25, M.orb, 0.05, 0.45, 0); };
    [[-12.7, -9], [12.7, -1], [-3, -12.7], [9.5, -12.7], [-12.7, 8], [12.7, 11], [-7, 6], [7, 6]].forEach(([x, z], i) => addSpot(root, spots, colliders, x, z, 'sniff', i % 2 ? glowstone : spotLooks.flowers, i % 2 ? 0.42 : 0));
    // the hill: a fairy ring of tiny mushrooms on top, and a glowing grotto
    const ry = T.height(2.5, -26.5);
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2, x = 2.5 + Math.sin(a) * 1.5, z = -26.5 + Math.cos(a) * 1.5;
      box(root, 0.1, 0.22, 0.1, '#fff8e1', x, ry + 0.11, z);
      box(root, 0.3, 0.1, 0.3, k % 2 ? '#e53935' : '#9575cd', x, ry + 0.26, z);
    }
    box(root, 0.3, 0.3, 0.3, M.orb, 2.5, ry + 1.4, -26.5);
    for (const [x, z] of [[-1.5, -27], [6, -27.2], [4.6, -22.8]]) { const y = T.height(x, z), s2 = 0.9; box(root, 0.4 * s2, 1.4 * s2, 0.4 * s2, '#fff8e1', x, y + 0.7 * s2, z); box(root, 1.6 * s2, 0.5 * s2, 1.6 * s2, '#9575cd', x, y + 1.55 * s2, z); colliders.push({ x, z, r: 0.45 }); }
    const ringSpot = addSpot(root, spots, colliders, 3.9, -25.6, 'hidden:ring', glowstone, 0.3);
    ringSpot.group.position.y = T.height(3.9, -25.6);
    for (const [x, z, h] of [[-6.8, -25.4, 0.8], [-5, -25.6, 0.5], [-5.2, -23.9, 0.4]]) box(root, 0.26, h, 0.26, M.crystal, x, h / 2, z);
    box(root, 0.28, 0.28, 0.28, M.orb, -6, 0.9, -24.8);
    const grotSpot = addSpot(root, spots, colliders, -5.6, -24.6, 'hidden:fairygrotto', spotLooks.flowers, 0);
    void grotSpot;
    const secrets = [
      { id: 'ring', name: 'The fairy ring', rects: [RING], high: true, hint: 'If you stand inside a ring of mushrooms, the fairies notice you. There’s one on the hill, I’m sure of it.' },
      { id: 'fairygrotto', name: 'The glowing grotto', rects: [FGR], hint: 'The hill in the north has a rocky side that glows at night, as if something inside were awake.' },
    ];
    return Object.assign({ colliders, spots, water, ponds, onPath, loop: L, vendors, q, env: { sky: '#f3dcff', hemi: 0.95, sun: 0.45, noWeather: true, fogColor: '#f3dcff' } }, shapeOut(T, roofs, { secrets, lookout: { x0: -4, x1: 8, z0: -29, z1: -22 } }));
  }

  // ----- Moon Base: low gravity, craters (one hides a capsule), a rover and domes -----
  function buildMoon(root) {
    const colliders = [], spots = [], ponds = [];
    const L = { x: 11, z0: -11, z1: 11 };
    const r = mulberry32(88);
    const q = { craters: [], rover: null };
    // the base, a huge crater in the east to climb down into, and a mesa in the west with an old lava tube under it
    const CR = [[21.5, -9], [27, -11.5], [32, -9.5], [34.5, -2.5], [31.5, 5], [25.5, 7], [21.5, 3]];
    const MS = [[-22, -5], [-27, -7.5], [-31, -4], [-30.5, 3], [-25, 5], [-22, 2.5]];
    const LT = { x0: -27.6, x1: -25.4, z0: -1.6, z1: 4.6 };
    const onPath = loopOnPath(L, 1.3);
    const { T, roofs } = shapedPlace(root, {
      colliders,
      walk: [coreSquare({ sw: 4, nw: 3 }), [[19.5, -10], [25, -14], [33, -12], [36.5, -2.5], [33, 7], [25, 9.5], [19.5, 6]],
        [[-19.5, -6.5], [-24, -9.5], [-31.5, -7.5], [-34, 0], [-30, 7.5], [-19.5, 7]]],
      areas: [
        { kind: 'hill', poly: CR, h: -1.6, step: 0.4, ring: 1 },
        { kind: 'hill', poly: MS, h: 2.0, step: 0.4, ring: 1, steep: [3, 4] },
        { kind: 'flat', rect: LT, h: 0, under: true },
      ],
      roofs: [{ id: 'lavatube', zone: [{ x0: -29.5, x1: -23, z0: -3, z1: 6 }], under: [LT], ceil: 1.3 }],
      style: { topA: '#8b8c92', topB: '#85868c', topC: '#909197', pathA: '#a3a4aa', pathB: '#9c9da3', side: '#6f7076', rock: '#5f6066', outside: '#6f7076', outer: { h: 0, b: '#696a70' }, path: onPath,
        tone: (x, z, h) => (h < -0.5 ? (hash2(x, z) < 0.5 ? '#7a7b81' : '#74757b') : h > 1 ? (hash2(x, z) < 0.5 ? '#9a9ba1' : '#a0a1a7') : null) },
      wall: { h: 0.6, a: '#c0c4cc', b: '#b0b4bc' },
      gate: { gate: '#90a4ae', sign: '🚀 Home' },
    });
    // little dents everywhere
    const dents = new THREE.InstancedMesh(geo(0.6, 0.03, 0.6), mat('#7a7b81'), 140);
    let n = 0;
    for (let k = 0; k < 2000 && n < 140; k++) {
      const x = (r() * 2 - 1) * 19, z = (r() * 2 - 1) * 19;
      if (onPath(x, z) || !T.inside(x, z)) continue;
      placeInst(dents, n++, x, 0.01, z, 0.5 + r() * 1.4);
    }
    dents.count = n;
    root.add(dents);
    // domes
    function dome(x, z, s) {
      [[3.2, 0.8], [2.8, 0.7], [2.2, 0.6], [1.4, 0.5]].forEach(([w, h], k) => box(root, w * s, h * s, w * s, k % 2 ? '#eceff1' : '#cfd8dc', x, (0.4 + k * 0.7) * s, z));
      box(root, 0.8 * s, 0.6 * s, 0.1, M.window, x, 0.5 * s, z + 1.6 * s);
      colliders.push({ x, z, r: 1.6 * s });
    }
    dome(-6, -16.4, 1.1);
    dome(4, -16.6, 1.3);
    box(root, 6, 0.6, 0.8, '#b0bec5', -1, 0.3, -16.5);
    // antenna dish and a paw-print flag
    box(root, 0.3, 3, 0.3, '#90a4ae', 15, 1.5, -15);
    const dish = box(root, 2, 0.2, 2, '#eceff1', 15, 3.2, -15);
    dish.rotation.x = 0.5;
    colliders.push({ x: 15, z: -15, r: 0.5 });
    box(root, 0.08, 2, 0.08, '#eeeeee', -14, 1, -12);
    box(root, 1.0, 0.65, 0.04, '#ffffff', -13.45, 1.65, -12);
    box(root, 0.28, 0.24, 0.05, '#8a5cf6', -13.45, 1.58, -12);
    for (const [dx, dy] of [[-0.18, 0.18], [0, 0.24], [0.18, 0.18]]) box(root, 0.09, 0.09, 0.05, '#8a5cf6', -13.45 + dx, 1.58 + dy, -12);
    colliders.push({ x: -14, z: -12, r: 0.2 });
    // the rocket you arrived in
    const rk = pivot(root, 6, 0, 16.5);
    box(rk, 0.9, 2.6, 0.9, '#fafafa', 0, 1.6, 0);
    box(rk, 0.7, 0.6, 0.7, '#e53935', 0, 3.2, 0);
    box(rk, 0.4, 0.4, 0.4, '#e53935', 0, 3.7, 0);
    for (const [x, z] of [[0.55, 0], [-0.55, 0], [0, 0.55], [0, -0.55]]) box(rk, Math.abs(x) ? 0.25 : 0.1, 0.8, Math.abs(z) ? 0.25 : 0.1, '#e53935', x, 0.6, z);
    colliders.push({ x: 6, z: 16.5, r: 0.9 });
    // craters: dig spots, one hides a space capsule on every walk
    [[-6, -6], [6, -4.5], [-4, 5], [5, 6], [-15, 0], [15.5, -4], [-14, 14], [14, 13]].forEach(([x, z]) => {
      const s = addSpot(root, spots, colliders, x, z, 'dig', (g) => {
        for (const [dx, dz, w, d] of [[0, -0.6, 1.4, 0.25], [0, 0.6, 1.4, 0.25], [-0.6, 0, 0.25, 1.0], [0.6, 0, 0.25, 1.0]]) box(g, w, 0.18, d, '#9fa0a6', dx, 0.09, dz);
        box(g, 1.0, 0.03, 1.0, '#5f6066', 0, 0.02, 0);
      }, 0);
      const mark = emojiSprite('❌', 0.5);
      mark.position.set(0, 0.5, 0);
      mark.visible = false;
      s.group.add(mark);
      s.mark = mark;
      q.craters.push(s);
    });
    // a rover driving around
    const rover = buildCritter('rover');
    root.add(rover);
    q.rover = { g: rover, t: 0, col: { x: 0, z: 0, r: 0.7 } };
    colliders.push(q.rover.col);
    const vendors = [stall(root, colliders, 'station', 13.9, 5, -Math.PI / 2, { counter: '#eceff1', wall: '#90a4ae', awning: '#3949ab', top: '#ffffff', shirt: '#eceff1', hair: '#5d4037', goods: ['🧑‍🚀', '🛸', '🧀'] })];
    const water = drinkSpot(root, colliders, -2.4, 13.6, 'shower');
    const boulder = (g) => { box(g, 0.8, 0.5, 0.7, '#9e9ea6', 0, 0.25, 0); box(g, 0.5, 0.3, 0.5, '#b0b0b8', 0.1, 0.6, 0); };
    const crate = (g) => { box(g, 0.7, 0.6, 0.7, '#eceff1', 0, 0.3, 0); box(g, 0.72, 0.1, 0.72, '#ff7043', 0, 0.4, 0); };
    [[-12.7, -6], [12.7, -8.5], [-12.7, 8], [12.7, 9.5], [3, 12.7], [-6, -12.7]].forEach(([x, z], i) => addSpot(root, spots, colliders, x, z, 'sniff', i % 2 ? crate : boulder, 0.42));
    // the big crater: an old probe rests at the bottom
    { const x = 28, z = -2, y = T.height(x, z); const g = pivot(root, x, y, z); g.rotation.y = 0.7;
      box(g, 1.2, 0.8, 1.2, '#cfd8dc', 0, 0.5, 0); box(g, 0.9, 0.3, 0.9, '#ffca28', 0, 1.05, 0); box(g, 2.6, 0.06, 0.8, '#3949ab', 0, 0.75, 0);
      for (const [lx, lz] of [[-0.6, -0.6], [0.6, -0.6], [-0.6, 0.6], [0.6, 0.6]]) box(g, 0.08, 0.5, 0.08, '#90a4ae', lx, 0.12, lz);
      box(g, 0.05, 0.9, 0.05, '#eceff1', 0.3, 1.6, 0); box(g, 0.2, 0.2, 0.2, M.bulbs[0], 0.3, 2.05, 0); colliders.push({ x, z, r: 0.9 }); }
    for (const [x, z, s2] of [[24, -8.6, 1], [32.6, 2.2, 0.8], [23, 5, 0.7], [30.8, -8.4, 0.9]]) { const y = T.height(x, z); box(root, 1.0 * s2, 0.5 * s2, 0.8 * s2, '#9e9ea6', x, y + 0.25 * s2, z); colliders.push({ x, z, r: 0.5 * s2 }); }
    const craterSpot = addSpot(root, spots, colliders, 26.6, -0.8, 'hidden:bigcrater', boulder, 0.42);
    craterSpot.group.position.y = T.height(26.6, -0.8);
    // the lava tube: dark rock, warm glowing cracks
    const ember = new THREE.MeshLambertMaterial({ color: '#ff7043', emissive: '#ff3d00', emissiveIntensity: 0.6 });
    for (const [x, z, w, d] of [[-27.2, 0.4, 0.15, 1.4], [-25.8, 2.6, 0.15, 1.2], [-26.4, -0.9, 0.9, 0.1]]) box(root, w, 0.03, d, ember, x, 0.02, z);
    for (const [x, z] of [[-27.1, 2.2], [-25.9, -0.3]]) { box(root, 0.5, 0.35, 0.5, '#4e4f55', x, 0.17, z); colliders.push({ x, z, r: 0.3 }); }
    box(root, 0.24, 0.24, 0.24, M.crystal, -26.6, 0.6, -1.1);
    const tubeSpot = addSpot(root, spots, colliders, -26.4, 1.4, 'hidden:lavatube', crate, 0.35);
    // up on the mesa: a little old flag
    { const x = -27, z = -3, y = T.height(x, z); box(root, 0.06, 1.6, 0.06, '#eeeeee', x, y + 0.8, z); box(root, 0.7, 0.45, 0.03, '#ff7043', x + 0.37, y + 1.35, z); colliders.push({ x, z, r: 0.2 }); }
    void tubeSpot;
    const secrets = [
      { id: 'bigcrater', name: 'The deep crater', rects: [{ x0: 24, x1: 32, z0: -7, z1: 3 }], hint: 'An old probe landed in a crater east of the base, long before the domes were built. It still blinks.' },
      { id: 'lavatube', name: 'The lava tube', rects: [LT], hint: 'Under the mesa in the west there’s a tunnel left by lava, ages ago. It’s still warm inside.' },
    ];
    return Object.assign({ colliders, spots, water, ponds, onPath, loop: L, vendors, q, env: { sky: '#04040c', hemi: 0.55, sun: 1.0, noWeather: true, fogColor: '#04040c' } }, shapeOut(T, roofs, { secrets, lookout: { x0: -30, x1: -23, z0: -6.5, z1: 2 } }));
  }

  // ----- Tournament Grounds: three fenced agility rings, stands, a judges' tent and a duck pond -----
  function buildGrounds(root) {
    const colliders = [], spots = [], ponds = [];
    const L = { x: 5.5, z0: -3, z1: 12 };
    const r = mulberry32(64);
    const q = { rings: [] };
    const JUDGES = { x0: -25.5, x1: -21.5, z0: -14, z1: -10 };
    const STANDS = { x0: 19.5, x1: 25.5, z0: -9, z1: -4 };
    const onPath = (x, z) => loopOnPath(L, 1.3)(x, z) || (Math.abs(x) < 1.3 && z > 11);
    const { T, roofs } = shapedPlace(root, {
      colliders,
      walk: [coreSquare({ nw: 2, ne: 2 }), [[-19.5, -16], [-27, -16], [-27, -8], [-19.5, -8]], [[19.5, -11], [27, -11], [27, -2], [19.5, -2]]],
      areas: [
        { kind: 'flat', rect: { x0: 19.5, x1: 27, z0: -11, z1: -2 }, h: 1.6 },
        { kind: 'ramp', rect: { x0: 17, x1: 19.5, z0: -11, z1: -9 }, axis: 'x', h0: 0, h1: 1.6 },
        { kind: 'flat', rect: STANDS, h: 0, under: true },
      ],
      roofs: [{ id: 'stands', zone: [{ x0: 19.5, x1: 27.5, z0: -11, z1: -2 }], under: [STANDS], ceil: 1.3 }],
      style: { topA: '#7cc35f', topB: '#77bd5a', topC: '#82c965', pathA: '#d9c79a', pathB: '#d3c093', side: '#8d6e4c', rock: '#8a8278', outer: { h: 0, b: '#6fb053' }, path: onPath,
        tone: (x, z, h) => (h > 1 ? (hash2(x, z) < 0.5 ? '#90a4ae' : '#9eb0b9') : null) },
      wall: { h: 0.7, a: '#eceff1', b: '#cfd8dc' },
      gate: { gate: '#e53935', sign: '🏠 Home' },
    });
    // the rings: a low white fence with a gap at the start, and the obstacles
    for (const [id, C] of Object.entries(D.COURSES)) {
      const R = C.r + 2.1;
      const fence = new THREE.InstancedMesh(geo(0.08, 0.5, 0.08), mat('#ffffff'), 64);
      let n = 0;
      const a0 = Math.PI / 2 - 0.5;
      for (let k = 0; k < 40; k++) {
        const a = (k / 40) * Math.PI * 2;
        const da = Math.atan2(Math.sin(a - a0), Math.cos(a - a0));
        if (Math.abs(da) < 0.22) continue;
        placeInst(fence, n++, C.x + Math.cos(a) * R, 0.25, C.z + Math.sin(a) * R);
      }
      fence.count = n;
      root.add(fence);
      box(root, (C.r + 2.1) * 2 - 0.4, 0.02, (C.r + 2.1) * 2 - 0.4, '#8fd170', C.x, 0.005, C.z);
      const sign = textSprite(`${['🥉', '🥈', '🥇'][C.cls]} ${C.name}`, 0.55);
      const sx = C.x + Math.cos(a0) * (R + 0.9), sz = C.z + Math.sin(a0) * (R + 0.9);
      sign.position.set(sx, 1.9, sz);
      root.add(sign);
      box(root, 0.1, 1.5, 0.1, '#eceff1', sx, 0.75, sz);
      const obs = [];
      for (const [kind, x, z, rot] of C.list) {
        const type = kind === 'tire' ? 'tirejump' : kind === 'table' ? 'pausetable' : kind;
        const g = buildItem(type);
        g.position.set(x, 0, z);
        g.rotation.y = rot;
        root.add(g);
        obs.push(g);
        colliders.push({ x, z, r: kind === 'weave' || kind === 'tunnel' ? 0.45 : 0.38, obstacle: true });
      }
      // a start mat
      const sx2 = C.start[0], sz2 = C.start[1];
      box(root, 0.9, 0.03, 0.9, '#e53935', sx2, 0.02, sz2);
      q.rings.push({ id, obs });
    }
    // flags and bunting on poles around the field
    for (const [x, z] of [[-9, 16], [9, 16], [-19, -6], [19, 12], [-7, -18], [7, -18]]) {
      box(root, 0.1, 3, 0.1, '#eceff1', x, 1.5, z);
      box(root, 0.7, 0.45, 0.04, ['#e53935', '#1e88e5', '#fdd835', '#43a047'][Math.floor(r() * 4)], x + 0.38, 2.7, z);
      colliders.push({ x, z, r: 0.2 });
    }
    // the stands in the east: benches up top, a hollow you can crawl into underneath
    for (let k = 0; k < 3; k++) box(root, 6.6, 0.3, 0.6, '#90a4ae', 23.3, 1.6 + 0.15 + k * 0.3, -9.8 + k * 0.7);
    for (let k = 0; k < 3; k++) { const g = pivot(root, 23.3, 1.6 + 0.3 * k, -9.8 + k * 0.7); void g; }
    box(root, 0.2, 2.4, 0.2, '#607d8b', 19.8, 1.2, -2.2); box(root, 0.2, 2.4, 0.2, '#607d8b', 26.8, 1.2, -2.2);
    const lostBall = addSpot(root, spots, colliders, 23.5, -6.5, 'hidden:stands', (g) => { box(g, 0.24, 0.24, 0.24, '#c6e04a', 0, 0.12, 0); box(g, 0.5, 0.08, 0.5, '#8d6e4c', 0.2, 0.04, 0.2); }, 0.3);
    // the judges' tent in the north-west corner
    { const g = pivot(root, -23.5, 0, -12);
      box(g, 3.4, 0.08, 3.4, '#eeeeee', 0, 0.04, 0);
      for (const [x, z] of [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]]) box(g, 0.1, 2.2, 0.1, '#eceff1', x, 1.1, z);
      for (let k = 0; k < 6; k++) box(g, 0.6, 0.12, 3.6, k % 2 ? '#ffffff' : '#1e88e5', -1.5 + k * 0.6, 2.3, 0);
      box(g, 1.8, 0.75, 0.6, '#795548', 0, 0.4, -0.9);
      for (const x of [-0.5, 0.5]) { const j = buildPlayer({ shirt: '#37474f', hair: x < 0 ? '#9e9e9e' : '#5d4037' }); j.root.position.set(x, 0, -1.4); g.add(j.root); }
      box(g, 0.5, 0.5, 0.06, '#ffffff', 0, 1.0, -0.58);
      colliders.push({ x0: -24.5, x1: -22.5, z0: -13.6, z1: -12.7 }); }
    const pen = addSpot(root, spots, colliders, -23.5, -11, 'hidden:judges', spotLooks.signpost, 0.3);
    void pen; void lostBall;
    // a little duck pond by the gate
    const pond = { x0: -15, x1: -10, z0: 10.5, z1: 14.5 };
    box(root, 5.6, 0.06, 4.6, '#cdb88d', -12.5, 0.01, 12.5);
    box(root, 5, 0.07, 4, M.water, -12.5, 0.04, 12.5);
    colliders.push(Object.assign({}, pond));
    ponds.push(pond);
    // the registration booth
    const vendors = [stall(root, colliders, 'agility', 9.5, 14.2, -Math.PI / 2, { counter: '#eceff1', wall: '#e53935', awning: '#1e88e5', top: '#ffffff', shirt: '#1e88e5', hair: '#3e2723', goods: ['🏁', '🚧', '🏆'] })];
    const water = drinkSpot(root, colliders, -2.4, 13.6, 'trough');
    [[-6, 15], [6, 9], [-8, -2], [8, -4], [-19, 13], [18, 15], [-18, -12], [12, -17]].forEach(([x, z], i) => addSpot(root, spots, colliders, x, z, 'sniff', i % 2 ? spotLooks.bush : spotLooks.signpost, 0.42));
    for (const [x, z] of [[-17, 17], [16, 17.5], [-10, -17], [17, -15], [-25, -15]]) { voxelTree(root, x, 0, z, r, 1.2); colliders.push({ x, z, r: 0.5 }); }
    const secrets = [
      { id: 'judges', name: 'The judges’ tent', rects: [JUDGES], hint: 'The judges sit in their tent in the far corner, past the club ring. Nobody else is supposed to go in.' },
      { id: 'stands', name: 'Under the stands', rects: [STANDS], hint: 'Balls roll under the stands all the time. There must be a way to crawl under there.' },
    ];
    return Object.assign({ colliders, spots, water, ponds, onPath, loop: L, vendors, q }, shapeOut(T, roofs, { secrets, lookout: { x0: 19.5, x1: 27, z0: -11, z1: -2 } }));
  }

  // a tiled ground texture for big areas
  function floorTex(def, repeat) {
    const c = document.createElement('canvas');
    c.width = c.height = 32;
    drawPattern(c.getContext('2d'), def, 32);
    const t = new THREE.CanvasTexture(c);
    t.magFilter = THREE.NearestFilter;
    t.minFilter = THREE.NearestFilter;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat, repeat);
    return new THREE.MeshLambertMaterial({ map: t });
  }


  // ===================================================================
  // Seasonal events: things to find on a hunt, and decorations along the paths
  // ===================================================================
  function huntItem(kind) {
    const g = new THREE.Group();
    const ud = (o) => Object.assign(g.userData, o);
    const glow = (c, i = 0.6) => new THREE.MeshLambertMaterial({ color: c, emissive: c, emissiveIntensity: i });
    switch (kind) {
      case 'egg': { const c = pick3(['#f48fb1', '#81d4fa', '#fff176', '#a5d6a7', '#ce93d8']); box(g, 0.26, 0.32, 0.26, c, 0, 0.16, 0); box(g, 0.2, 0.08, 0.2, c, 0, 0.36, 0); box(g, 0.27, 0.05, 0.27, '#ffffff', 0, 0.18, 0); ud({ emoji: '🥚' }); break; }
      case 'mitten': { const c = pick3(['#e53935', '#1e88e5', '#43a047', '#fdd835']); box(g, 0.28, 0.34, 0.1, c, 0, 0.18, 0); box(g, 0.1, 0.14, 0.1, c, 0.17, 0.2, 0); box(g, 0.3, 0.07, 0.11, '#ffffff', 0, 0.03, 0); g.rotation.x = -1.2; ud({ emoji: '🧤' }); break; }
      case 'petal': { box(g, 0.24, 0.05, 0.18, '#f8bbd0', 0, 0, 0); box(g, 0.12, 0.05, 0.12, '#f48fb1', 0.05, 0.02, 0.02); ud({ emoji: '🌸', bob: true, spin: true }); g.position.y = 0.5; break; }
      case 'shell': { box(g, 0.3, 0.1, 0.24, '#ffccbc', 0, 0.05, 0); box(g, 0.22, 0.08, 0.18, '#ffab91', 0, 0.12, 0); for (const x of [-0.08, 0, 0.08]) box(g, 0.03, 0.03, 0.25, '#ffffff', x, 0.17, 0); ud({ emoji: '🐚' }); break; }
      case 'moonrock': { box(g, 0.3, 0.22, 0.26, glow('#b3e5fc', 0.4), 0, 0.11, 0); box(g, 0.16, 0.12, 0.14, glow('#e1f5fe', 0.6), 0.05, 0.27, 0); ud({ emoji: '🌑', spin: true }); break; }
      case 'star': { const m = glow('#fff59d', 0.9); box(g, 0.34, 0.1, 0.1, m, 0, 0.12, 0); box(g, 0.1, 0.1, 0.34, m, 0, 0.12, 0); box(g, 0.14, 0.14, 0.14, m, 0, 0.12, 0); ud({ emoji: '⭐', bob: true, spin: true }); break; }
      case 'apple': { box(g, 0.26, 0.24, 0.26, '#e53935', 0, 0.12, 0); box(g, 0.04, 0.08, 0.04, '#6d4c41', 0, 0.28, 0); box(g, 0.1, 0.03, 0.06, '#66bb6a', 0.06, 0.29, 0); ud({ emoji: '🍎' }); break; }
      case 'mushroom': { box(g, 0.1, 0.2, 0.1, '#f5ecd9', 0, 0.1, 0); box(g, 0.34, 0.12, 0.34, '#e53935', 0, 0.24, 0); box(g, 0.22, 0.06, 0.22, '#ef5350', 0, 0.32, 0); box(g, 0.06, 0.03, 0.06, '#ffffff', 0.08, 0.31, 0.06); ud({ emoji: '🍄' }); break; }
      case 'leafpile': { const cs = ['#e65100', '#f9a825', '#c62828', '#ef6c00']; for (let k = 0; k < 9; k++) box(g, 0.34, 0.12, 0.3, cs[k % 4], Math.sin(k * 2.1) * 0.25, 0.06 + (k % 3) * 0.09, Math.cos(k * 1.7) * 0.25); ud({ emoji: '🍂' }); break; }
      case 'pumpkin': { box(g, 0.44, 0.32, 0.44, glow('#ff8f00', 0.35), 0, 0.16, 0); for (const x of [-0.12, 0.12]) box(g, 0.03, 0.3, 0.45, '#ef6c00', x, 0.16, 0); box(g, 0.06, 0.12, 0.06, '#5d4037', 0, 0.38, 0); box(g, 0.08, 0.06, 0.02, glow('#fff176', 1), -0.08, 0.2, 0.225); box(g, 0.08, 0.06, 0.02, glow('#fff176', 1), 0.08, 0.2, 0.225); ud({ emoji: '🎃' }); break; }
      case 'lantern': { box(g, 0.06, 0.9, 0.06, '#5d4037', 0, 0.45, 0); box(g, 0.32, 0.36, 0.32, glow('#ff7043', 0.25), 0, 1.0, 0); box(g, 0.34, 0.05, 0.34, '#3e2723', 0, 1.2, 0); box(g, 0.34, 0.05, 0.34, '#3e2723', 0, 0.8, 0); ud({ emoji: '🏮' }); break; }
      default: box(g, 0.3, 0.3, 0.3, '#ffd54f', 0, 0.15, 0);
    }
    return g;
  }
  let pickN = 0;
  const pick3 = (a) => a[(pickN++) % a.length];
  function eventProp(kind, k = 0) {
    const g = new THREE.Group();
    const glow = (c, i = 0.6) => new THREE.MeshLambertMaterial({ color: c, emissive: c, emissiveIntensity: i });
    switch (kind) {
      case 'snowmen': box(g, 0.7, 0.6, 0.7, '#ffffff', 0, 0.3, 0); box(g, 0.5, 0.45, 0.5, '#ffffff', 0, 0.82, 0); box(g, 0.36, 0.34, 0.36, '#ffffff', 0, 1.2, 0); box(g, 0.06, 0.06, 0.2, '#ff9800', 0, 1.2, 0.26); box(g, 0.4, 0.06, 0.4, ['#e53935', '#1e88e5', '#43a047'][k % 3], 0, 1.02, 0); break;
      case 'hearts': box(g, 0.08, 1.5, 0.08, '#8d6e63', 0, 0.75, 0); for (const [x, y] of [[-0.12, 1.75], [0.12, 1.75], [0, 1.6], [-0.2, 1.66], [0.2, 1.66]]) box(g, 0.18, 0.18, 0.08, glow(k % 2 ? '#ff4081' : '#f48fb1', 0.3), x, y, 0); break;
      case 'kites': box(g, 0.06, 2.6, 0.06, '#8d6e63', 0, 1.3, 0); { const kc = ['#e53935', '#1e88e5', '#fdd835', '#43a047'][k % 4]; const kb = box(g, 0.6, 0.6, 0.04, kc, 0.5, 2.9, 0); kb.rotation.z = 0.78; for (let t = 0; t < 4; t++) box(g, 0.1, 0.06, 0.04, '#ffffff', 0.5 - t * 0.12, 2.4 - t * 0.2, 0); } break;
      case 'flowers': box(g, 0.6, 0.3, 0.6, '#8d6e4c', 0, 0.15, 0); for (const [x, z, c] of [[-0.15, -0.15, '#f48fb1'], [0.15, -0.1, '#fff176'], [0, 0.15, '#ce93d8'], [0.18, 0.18, '#ffffff']]) { box(g, 0.04, 0.25, 0.04, '#66bb6a', x, 0.42, z); box(g, 0.14, 0.12, 0.14, c, x, 0.58, z); } break;
      case 'bunting': { for (const x of [-1.2, 1.2]) box(g, 0.08, 2.2, 0.08, '#8d6e63', x, 1.1, 0); const cols = ['#e53935', '#fdd835', '#1e88e5', '#43a047', '#ff7043']; for (let t = 0; t < 7; t++) { const x = -1.05 + t * 0.35, y = 2.05 - Math.sin((t / 6) * Math.PI) * 0.25; box(g, 0.24, 0.24, 0.03, cols[t % 5], x, y - 0.14, 0).rotation.z = 0.78; } break; }
      case 'bonfire': if (k % 3 === 0) { for (let t = 0; t < 6; t++) { const a = (t / 6) * Math.PI * 2; box(g, 0.5, 0.14, 0.14, '#6d4c41', Math.sin(a) * 0.3, 0.07, Math.cos(a) * 0.3).rotation.y = a; } box(g, 0.4, 0.5, 0.4, M.fire, 0, 0.4, 0); box(g, 0.24, 0.4, 0.24, M.fire2, 0, 0.75, 0); box(g, 0.2, 0.2, 0.2, M.lamp, 0, 0.5, 0); } else { box(g, 1.2, 0.3, 0.4, '#8d6e4c', 0, 0.15, 0); } break;
      case 'picnic': box(g, 1.4, 0.03, 1.1, k % 2 ? '#e57373' : '#64b5f6', 0, 0.02, 0); for (let t = 0; t < 4; t++) box(g, 1.41, 0.035, 0.12, '#ffffff', 0, 0.025, -0.4 + t * 0.27); box(g, 0.4, 0.28, 0.3, '#a1785a', 0.3, 0.16, 0.1); box(g, 0.42, 0.04, 0.04, '#6d4c41', 0.3, 0.38, 0.1); break;
      case 'crates': box(g, 0.6, 0.45, 0.5, '#a1785a', 0, 0.22, 0); for (let t = 0; t < 4; t++) box(g, 0.13, 0.13, 0.13, k % 2 ? '#e53935' : '#7cb342', -0.2 + t * 0.13, 0.5, (t % 2) * 0.1 - 0.05); box(g, 0.5, 0.4, 0.45, '#8d6e4c', 0.6, 0.2, 0.2); break;
      case 'pumpkins': box(g, 0.44, 0.32, 0.44, glow('#ff8f00', 0.3), 0, 0.16, 0); box(g, 0.06, 0.12, 0.06, '#5d4037', 0, 0.38, 0); box(g, 0.08, 0.06, 0.02, glow('#fff176', 1), -0.08, 0.2, 0.225); box(g, 0.08, 0.06, 0.02, glow('#fff176', 1), 0.08, 0.2, 0.225); box(g, 0.3, 0.22, 0.3, '#ff8f00', 0.45, 0.11, 0.2); break;
      case 'lights': box(g, 0.1, 2.2, 0.1, '#5d4037', 0, 1.1, 0); for (let t = 0; t < 6; t++) box(g, 0.12, 0.12, 0.12, M.bulbs[(t + k) % 5], Math.sin(t) * 0.1, 0.5 + t * 0.3, Math.cos(t) * 0.1); box(g, 0.2, 0.2, 0.2, M.gold, 0, 2.3, 0); break;
      default: box(g, 0.3, 0.3, 0.3, '#ffd54f', 0, 0.15, 0);
    }
    return g;
  }
  // ===================================================================
  // Player places as real places: halls you walk around in, with stands you tap to use.
  // Each returns what a walk place returns, plus stations ({ act, x, z }), invisible tap boxes
  // (hits, userData.station) and a spawn point.
  // ===================================================================
  const neon = (c, k = 0.9) => new THREE.MeshLambertMaterial({ color: c, emissive: c, emissiveIntensity: k });
  const glassMat = (c = '#d6eefa', o = 0.42) => new THREE.MeshLambertMaterial({ color: c, transparent: true, opacity: o });
  const HITMAT = new THREE.MeshBasicMaterial({ visible: false });
  function hall(root, o) {
    const X = o.w / 2, Z0 = -o.d / 2, Z1 = o.d / 2;
    const walk = [[[-X, Z0], [X, Z0], [X, Z1], [1.6, Z1], [1.6, Z1 + 3.5], [-1.6, Z1 + 3.5], [-1.6, Z1], [-X, Z1]]].concat(o.extra || []);
    const T = terrain({ walk, blocks: o.blocks || [], areas: o.areas || [], roofs: [] });
    drawTerrain(root, T, { topA: o.floor[0], topB: o.floor[1], topC: o.floor[2] || o.floor[0], side: o.side || '#a1887f', rock: o.side || '#a1887f',
      outside: o.outside || '#8e8e93', stair: o.stair || '#cfd8dc', stairSide: o.stairSide || '#90a4ae', tone: o.tone, path: o.path, pathA: o.pathA, pathB: o.pathB,
      outer: { h: 0, b: o.outside2 || o.outside || '#8e8e93', margin: 10, water: !!o.sea } });
    curT = T;
    const H = o.wallH || 2.8, wc = o.wall || ['#efe3d0', '#e6d7c0'], trim = o.trim || '#8d6e4c';
    if (o.walls !== false) {
      // tall walls at the back (north, west), low ones in front (south, east) so you can see in
      for (let x = -X; x < X; x += 1) box(root, 1, H, 0.3, (Math.floor(x) & 1) ? wc[0] : wc[1], x + 0.5, H / 2, Z0 - 0.15);
      for (let z = Z0; z < Z1; z += 1) box(root, 0.3, H, 1, (Math.floor(z) & 1) ? wc[1] : wc[0], -X - 0.15, H / 2, z + 0.5);
      box(root, o.w + 0.6, 0.14, 0.4, trim, 0, H + 0.07, Z0 - 0.15);
      box(root, 0.4, 0.14, o.d + 0.3, trim, -X - 0.15, H + 0.07, 0);
      box(root, o.w + 0.3, 0.2, 0.34, trim, 0, 0.1, Z0 - 0.12);
      box(root, 0.34, 0.2, o.d, trim, -X - 0.12, 0.1, 0);
      const low = 0.6;
      box(root, X - 1.6, low, 0.3, wc[0], (-X - 1.6) / 2, low / 2, Z1 + 0.15);
      box(root, X - 1.6, low, 0.3, wc[0], (X + 1.6) / 2, low / 2, Z1 + 0.15);
      box(root, 0.3, low, o.d, wc[0], X + 0.15, low / 2, 0);
      box(root, X - 1.6, 0.08, 0.4, trim, (-X - 1.6) / 2, low + 0.04, Z1 + 0.15);
      box(root, X - 1.6, 0.08, 0.4, trim, (X + 1.6) / 2, low + 0.04, Z1 + 0.15);
      box(root, 0.4, 0.08, o.d, trim, X + 0.15, low + 0.04, 0);
      for (const x of [-1.75, 1.75]) box(root, 0.3, 1.0, 0.4, trim, x, 0.5, Z1 + 0.15);
      box(root, 3.2, 0.04, 1.4, o.mat || '#8d6e63', 0, 0.02, Z1 + 1.2);
      const exit = textSprite('🚪 Exit', 0.45);
      exit.position.set(0, 1.4, Z1 + 0.6);
      root.add(exit);
    }
    const colliders = [], stations = [], hits = [];
    const solid = (x0, z0, x1, z1) => colliders.push({ x0: Math.min(x0, x1), x1: Math.max(x0, x1), z0: Math.min(z0, z1), z1: Math.max(z0, z1) });
    const round = (x, z, r) => colliders.push({ x, z, r });
    const gy = (x, z) => T.height(x, z) || 0;
    // a stand: where you stand to use it (x, z), and the thing itself you can tap (a box over it)
    const station = (act, x, z, label, sy = 2.5, tb) => {
      stations.push({ act, x, z, y: gy(x, z) });
      if (label) { const s = textSprite(label, 0.42); s.position.set(tb ? tb[0] : x, gy(x, z) + sy, tb ? tb[1] : z); root.add(s); }
      const [cx, cz, w, d, h] = tb || [x, z, 1.6, 1.6, 2];
      const m = new THREE.Mesh(geo(w, h, d), HITMAT);
      m.position.set(cx, gy(cx, cz) + h / 2, cz);
      m.userData.station = act;
      root.add(m);
      hits.push(m);
    };
    const fur = (type, x, z, rot = 0, opts = {}) => {
      const g = buildItem(type);
      g.position.set(x, opts.y !== undefined ? opts.y : gy(x, z), z);
      g.rotation.y = rot;
      if (opts.s) g.scale.setScalar(opts.s);
      root.add(g);
      if (!opts.nocol) round(x, z, opts.r || 0.45);
      return g;
    };
    const staff = (x, z, rot, shirt, hair, y) => {
      const P = buildPlayer({ shirt, hair });
      P.root.position.set(x, y !== undefined ? y : gy(x, z), z);
      P.root.rotation.y = rot;
      root.add(P.root);
      round(x, z, 0.35);
      return P;
    };
    const plant = (x, z, s = 1, y) => {
      const b = y !== undefined ? y : gy(x, z);
      box(root, 0.55 * s, 0.5 * s, 0.55 * s, '#b0705a', x, b + 0.25 * s, z); box(root, 0.6 * s, 0.08 * s, 0.6 * s, '#8d5a44', x, b + 0.5 * s, z);
      box(root, 0.75 * s, 0.6 * s, 0.75 * s, '#4caf50', x, b + 0.85 * s, z); box(root, 0.5 * s, 0.45 * s, 0.5 * s, '#66bb6a', x, b + 1.3 * s, z); box(root, 0.3 * s, 0.3 * s, 0.3 * s, '#81c784', x + 0.2 * s, b + 1.05 * s, z + 0.2 * s);
      round(x, z, 0.42 * s);
    };
    const bench = (x, z, rot = 0, col = '#a0703f', y) => {
      const g = pivot(root, x, y !== undefined ? y : gy(x, z), z); g.rotation.y = rot;
      box(g, 1.8, 0.08, 0.5, col, 0, 0.45, 0); box(g, 1.8, 0.4, 0.08, col, 0, 0.7, -0.22);
      for (const sx of [-0.75, 0.75]) box(g, 0.08, 0.45, 0.45, '#546e7a', sx, 0.22, 0);
      if (Math.abs(Math.sin(rot)) > 0.5) solid(x - 0.3, z - 0.95, x + 0.3, z + 0.95); else solid(x - 0.95, z - 0.3, x + 0.95, z + 0.3);
    };
    const lampPost = (x, z, h2 = 2.4) => { box(root, 0.12, h2, 0.12, '#37474f', x, gy(x, z) + h2 / 2, z); box(root, 0.36, 0.3, 0.36, M.lamp, x, gy(x, z) + h2 + 0.1, z); round(x, z, 0.2); };
    const sign = (txt, x, y, z, s = 0.5) => { const t = textSprite(txt, s); t.position.set(x, y, z); root.add(t); return t; };
    const out = (extra) => Object.assign({ colliders, spots: [], water: { pos: new V3(-2.6, 0, Z1 + 1.6), bowl: new V3(-2.6, 0, Z1 + 2.1), taken: null }, ponds: [], onPath: o.path || (() => false), loop: o.loop || { x: 4, z0: -2, z1: 4 },
      vendors: [], q: {}, stations, hits, spawn: { x: 0, z: Z1 - 1.6 }, venue: true, env: o.env || { sky: '#2b2340', hemi: 0.9, sun: 0.55, noWeather: true, lit: true, fog: [30, 70] } }, shapeOut(T, [], extra || {}), { exit: { x: 0, z: Z1 + 3 } });
    // a water bowl for the dogs by the door
    box(root, 0.44, 0.1, 0.44, '#3d7fd6', -2.6, 0.05, Z1 + 2.1);
    box(root, 0.32, 0.03, 0.32, M.water, -2.6, 0.1, Z1 + 2.1);
    return { T, X, Z0, Z1, solid, round, station, fur, staff, plant, bench, lampPost, sign, out, colliders, gy };
  }
  // shelves full of things (along x, facing +z unless back = true)
  function goodsShelf(root, x, z, w, h, cols, o = {}) {
    const y0 = o.y || 0, rows = Math.max(2, Math.round(h / 0.55));
    box(root, w, h, 0.5, o.col || '#8d6e4c', x, y0 + h / 2, z);
    for (let r = 0; r < rows; r++) {
      box(root, w - 0.1, 0.05, 0.5, o.board || '#a1887f', x, y0 + 0.15 + r * (h / rows), z + 0.02);
      let k = (Math.abs(Math.round(x * 7 + z * 3 + r)) % cols.length);
      for (let px = x - w / 2 + 0.2; px < x + w / 2 - 0.15; px += 0.32) {
        const sz = 0.18 + ((k * 7) % 3) * 0.05;
        box(root, sz, sz, 0.22, cols[k % cols.length], px, y0 + 0.18 + r * (h / rows) + sz / 2, z + (o.back ? -0.15 : 0.15));
        k++;
      }
    }
  }
  function mannequin(root, x, z, shirt, pants = '#37474f', y = 0, rot = 0) {
    const g = pivot(root, x, y, z); g.rotation.y = rot;
    box(g, 0.3, 0.05, 0.3, '#cfd8dc', 0, 0.025, 0); box(g, 0.05, 0.5, 0.05, '#90a4ae', 0, 0.3, 0);
    box(g, 0.34, 0.5, 0.2, pants, 0, 0.7, 0); box(g, 0.44, 0.55, 0.24, shirt, 0, 1.2, 0); box(g, 0.2, 0.22, 0.2, '#eceff1', 0, 1.6, 0);
    return g;
  }
  function storefront(root, x, z, w, label, col, y = 0, h = 2.4) {
    box(root, w, 0.45, 0.3, col, x, y + h + 0.05, z);
    for (const s of [-w / 2 + 0.12, w / 2 - 0.12]) box(root, 0.24, h, 0.34, '#eceff1', x + s, y + h / 2, z);
    box(root, w - 0.4, h * 0.7, 0.04, '#fbf3e6', x, y + h * 0.4, z - 0.02);
    for (let k = 0; k < Math.floor(w / 0.6); k++) box(root, 0.3, 0.3, 0.06, ['#ef9a9a', '#90caf9', '#ffe082', '#a5d6a7', '#ce93d8'][k % 5], x - w / 2 + 0.5 + k * 0.6, y + 0.9 + (k % 2) * 0.5, z + 0.02);
    box(root, w - 0.4, h * 0.62, 0.06, glassMat(), x, y + h * 0.4, z + 0.08);
    box(root, w - 0.3, 0.12, 0.4, '#cfd8dc', x, y + 0.06, z + 0.05);
    if (!label) return;
    const t = textSprite(label, 0.42);
    t.position.set(x, y + h + 0.1, z + 0.3);
    root.add(t);
  }
  function umbrellaTable(h, root, x, z, col) {
    h.fur('table', x, z, 0, { r: 0.6 });
    box(root, 0.06, 2.0, 0.06, '#eceff1', x, 1.0, z);
    for (let k = 0; k < 4; k++) { const g = pivot(root, x, 2.0, z); g.rotation.y = (k * Math.PI) / 2; box(g, 0.9, 0.08, 1.8, k % 2 ? col : '#ffffff', 0.45, 0, 0).rotation.z = -0.25; }
    h.fur('chair', x + 0.9, z, -Math.PI / 2, { nocol: true }); h.fur('chair', x - 0.9, z, Math.PI / 2, { nocol: true });
  }

  function buildVenue(id, root) {
    switch (id) {
      case 'vmall': return buildMallHall(root);
      case 'vlibrary': return buildLibraryHall(root);
      case 'varcade': return buildArcadeHall(root);
      case 'vcafe': return buildCafeHall(root);
      case 'vworkshop': return buildWorkshopHall(root);
      case 'vpool': return buildPoolHall(root);
      case 'vminigolf': return buildGolfPlace(root);
      default: return buildFleaPlace(root);
    }
  }

  // ----- the mall: a fountain plaza, shops downstairs, a gallery upstairs with escalators, a food court -----
  function buildMallHall(root) {
    const GAL = { x0: -14, x1: 14, z0: -12, z1: -7.5 };
    const UP = 2.4;
    const h = hall(root, {
      w: 28, d: 24, floor: ['#d9d4cc', '#d2ccc3', '#e0dbd3'], wall: ['#f3ece0', '#ece3d4'], trim: '#8d9aa3', wallH: 5.4, outside: '#9ea7ad', mat: '#455a64',
      tone: (x, z, hh) => {
        if (hh > 1) return (Math.floor(x) + Math.floor(z)) & 1 ? '#c9b8a6' : '#d4c5b5';
        const r = Math.hypot(x, z - 2.5);
        if (r < 3.4) return (Math.floor(x) + Math.floor(z)) & 1 ? '#c5cae9' : '#e8eaf6';
        if (x > 7.5 && z > 1) return (Math.floor(x) + Math.floor(z)) & 1 ? '#d7a77f' : '#e2b48c';
        if (Math.abs(x) < 1.6 && z > 6) return '#b0bec5';
        return null;
      },
      areas: [{ kind: 'flat', rect: GAL, h: UP }, { kind: 'ramp', rect: { x0: -12.6, x1: -11.2, z0: -7.5, z1: -1.5 }, axis: 'z', h0: UP, h1: 0 }, { kind: 'ramp', rect: { x0: 11.2, x1: 12.6, z0: -7.5, z1: -1.5 }, axis: 'z', h0: UP, h1: 0 }],
      side: '#b9ada0', stair: '#607d8b', stairSide: '#455a64', loop: { x: 6, z0: -3.5, z1: 7.5 },
      env: { sky: '#3a3550', hemi: 0.78, sun: 0.48, noWeather: true, lit: true, fog: [30, 70] },
    });
    const { solid, station, fur, staff, plant, bench, round, sign } = h;
    // the gallery: its front is a row of shop windows at ground level, with a glass railing on top (open at the escalators)
    const front = -7.5;
    box(root, 28, 0.2, 0.3, '#eceff1', 0, UP + 0.02, front + 0.1);
    for (let x = -13.5; x <= 13.5; x += 1) if (!(x > -13 && x < -10.8) && !(x > 10.8 && x < 13)) box(root, 1, 0.9, 0.06, glassMat('#b3e5fc', 0.45), x, UP + 0.55, front + 0.05);
    box(root, 28, 0.08, 0.14, '#b0bec5', 0, UP + 1.02, front + 0.05);
    // ground-floor shops in the gallery's front
    storefront(root, -6, front + 0.62, 7, '', '#ef9a9a', 0, 2.2);
    for (const [x, c, p] of [[-8.4, '#e57373', '#3949ab'], [-6, '#81c784', '#5d4037'], [-3.6, '#ffd54f', '#37474f']]) mannequin(root, x, front + 1.0, c, p);
    solid(-9, front, -3, front + 1.4);
    box(root, 0.1, 1.9, 0.9, '#c9a227', -9.3, 1.1, front + 1.6); box(root, 0.06, 1.7, 0.75, glassMat('#e3f2fd', 0.85), -9.24, 1.1, front + 1.6);
    station('clothes', -6, front + 2.4, '👗 Clothes shop', 3.0, [-6, front + 0.9, 7, 1.8, 2.4]);
    storefront(root, 3, front + 0.62, 4, '', '#90caf9', 0, 2.2);
    box(root, 1.8, 2.3, 1.6, '#5b7cfa', 3, 1.15, front + 1.0); box(root, 1.6, 1.7, 0.06, '#ffeb3b', 3, 1.25, front + 1.82);
    for (let k = 0; k < 6; k++) box(root, 0.24, 1.6, 0.04, k % 2 ? '#e53935' : '#c62828', 2.4 + k * 0.24, 1.25, front + 1.86);
    box(root, 0.9, 0.35, 0.06, neon('#ff7aa8', 0.8), 3, 2.1, front + 1.86);
    solid(2, front, 4, front + 1.9);
    station('booth', 3, front + 2.8, '📸 Photo booth', 3.0, [3, front + 1.0, 2, 2, 2.4]);
    storefront(root, 8, front + 0.62, 4.4, '🌸 Florist', '#a5d6a7', 0, 2.2);
    for (let k = 0; k < 4; k++) { box(root, 0.5, 0.5, 0.5, '#8d6e63', 6.6 + k * 0.95, 0.25, front + 0.8); box(root, 0.45, 0.4, 0.45, ['#f48fb1', '#fff176', '#ce93d8', '#ff8a65'][k], 6.6 + k * 0.95, 0.65, front + 0.8); }
    solid(6.2, front, 10.1, front + 1.2);
    // escalators: moving steps, rubber rails, glass sides
    const steps = [];
    for (const ex of [-11.9, 11.9]) {
      for (const sx of [-0.78, 0.78]) {
        const rail = box(root, 0.14, 1.0, 6.4, glassMat('#b3e5fc', 0.4), ex + sx, 1.5, -4.5); rail.rotation.x = -Math.atan2(UP, 6);
        const r2 = box(root, 0.18, 0.1, 6.6, '#263238', ex + sx, 2.0, -4.5); r2.rotation.x = -Math.atan2(UP, 6);
      }
      for (let k = 0; k < 12; k++) { const s = box(root, 1.3, 0.08, 0.5, '#546e7a', ex, 0, 0); steps.push({ s, ex, k }); }
      sign(ex < 0 ? '⬆️ Up' : '⬇️ Down', ex, 1.6, -0.6, 0.4);
    }
    const escal = (t) => steps.forEach(({ s, ex, k }) => { const f = ((k / 12 + t * 0.1 * (ex < 0 ? 1 : -1)) % 1 + 1) % 1; s.position.set(ex, UP * f + 0.06, -1.5 - f * 6); });
    // upstairs: the toy shop and the furniture showroom
    storefront(root, -6.5, -11.8, 8, '', '#90caf9', UP, 2.4);
    goodsShelf(root, -9, -11.3, 2.6, 1.8, ['#ef5350', '#42a5f5', '#ffca28', '#66bb6a', '#ab47bc'], { y: UP });
    goodsShelf(root, -4, -11.3, 2.6, 1.8, ['#f48fb1', '#ffe082', '#80deea', '#c5e1a5'], { y: UP });
    for (let k = 0; k < 6; k++) box(root, 0.36, 0.36, 0.36, ['#f4a6c6', '#9fd3f5', '#ffe082', '#b8e994', '#d7b8ff', '#ffcc80'][k], -7.1 + (k % 3) * 0.4, UP + 0.18 + Math.floor(k / 3) * 0.36, -9.6);
    fur('toybox', -5.6, -9.8, 0, { y: UP });
    solid(-10.5, -12, -2.5, -10.9); solid(-7.4, -10, -6.4, -9.2);
    station('toys', -6.5, -8.6, '🧸 Toy shop', 2.8, [-6.5, -10.6, 8, 2.4, 2.4]);
    staff(-2.4, -10.2, 0, '#4db6ac', '#3b2a1e', UP);
    storefront(root, 6.5, -11.8, 9, '', '#ffe082', UP, 2.4);
    box(root, 4, 0.03, 3, '#e8d7b0', 4.2, UP + 0.02, -10); box(root, 3.6, 0.03, 2.6, '#c8a165', 4.2, UP + 0.04, -10);
    fur('sofa', 4.2, -11, 0, { y: UP }); fur('lamp', 2.6, -11.2, 0, { y: UP }); fur('rug', 4.2, -9.6, 0, { y: UP, nocol: true }); fur('plant', 6, -11.2, 0, { y: UP });
    fur('armchair', 8.6, -10.8, 0, { y: UP }); fur('fireplace', 10.5, -11.3, 0, { y: UP }); fur('beanbag', 9.4, -9.4, 0, { y: UP }); fur('bed', 11.6, -10.2, 0, { y: UP });
    station('showroom', 6.5, -8.4, '🛋️ Furniture showroom', 2.8, [6.5, -10.6, 9, 2.4, 2.4]);
    staff(1.6, -9.8, Math.PI / 2, '#ffb74d', '#6d4c41', UP);
    bench(-1, -8.6, 0, '#a0703f', UP);
    // the plaza: a fountain, benches, planters with little trees
    const FX = 0, FZ = 2.5;
    box(root, 4.4, 0.5, 4.4, '#cfd8dc', FX, 0.25, FZ); box(root, 3.8, 0.1, 3.8, M.water, FX, 0.48, FZ); box(root, 0.6, 1.4, 0.6, '#b0bec5', FX, 0.9, FZ); box(root, 1.4, 0.12, 1.4, '#b0bec5', FX, 1.55, FZ);
    const jets = [];
    for (let k = 0; k < 6; k++) jets.push(box(root, 0.1, 0.1, 0.1, glassMat('#b3e5fc', 0.8), FX, 1.7, FZ));
    solid(FX - 2.2, FZ - 2.2, FX + 2.2, FZ + 2.2);
    for (const [x, z, r] of [[-3.6, 2.5, Math.PI / 2], [3.6, 2.5, -Math.PI / 2]]) bench(x, z, r, '#8d6e4c');
    for (const [x, z] of [[-4, -2.5], [4, -2.5], [-4, 7.5], [4, 7.5]]) { box(root, 1.2, 0.6, 1.2, '#a1887f', x, 0.3, z); voxelTree(root, x, 0.6, z, mulberry32(Math.round(x * 13 + z)), 0.55); round(x, z, 0.7); }
    // weekly specials: a cart with an awning and stacks of goods
    const kx = -7, kz = 2.5;
    box(root, 2.6, 1.0, 1.4, '#ffffff', kx, 0.5, kz); box(root, 2.7, 0.1, 1.5, '#ffb74d', kx, 1.03, kz);
    for (const s of [-1.2, 1.2]) box(root, 0.1, 1.5, 0.1, '#ff8a3d', kx + s, 1.8, kz - 0.6);
    for (let k = 0; k < 6; k++) box(root, 0.44, 0.1, 1.6, k % 2 ? '#ffffff' : '#ff8a3d', kx - 1.1 + k * 0.44, 2.55, kz);
    for (let k = 0; k < 5; k++) box(root, 0.3, 0.3, 0.3, ['#ef5350', '#42a5f5', '#ffca28', '#ab47bc', '#66bb6a'][k], kx - 0.9 + k * 0.45, 1.25, kz - 0.2);
    for (const wx of [-0.9, 0.9]) box(root, 0.3, 0.3, 0.06, '#37474f', kx + wx, 0.18, kz + 0.72);
    solid(kx - 1.4, kz - 0.8, kx + 1.4, kz + 0.8);
    staff(kx, kz - 1.3, 0, '#ffb74d', '#3b2a1e');
    station('specials', kx, kz + 1.6, '⭐ Weekly specials', 3.2, [kx, kz, 2.8, 1.6, 2.6]);
    // the food court: three counters along the east wall, tables with umbrellas
    for (const [z, c, t, lbl] of [[2.2, '#a5d6a7', '🍜', 'Noodles'], [5.6, '#ffcc80', '🥨', 'Pretzels'], [9, '#f8bbd0', '🍦', 'Ice cream']]) {
      box(root, 1.4, 1.1, 2.8, c, 13.2, 0.55, z); box(root, 1.5, 0.08, 3, '#ffffff', 13.1, 1.12, z);
      box(root, 0.3, 1.4, 2.8, '#ffffff', 13.85, 1.8, z); box(root, 0.2, 0.6, 2.4, '#263238', 13.7, 2.1, z);
      const e = emojiSprite(t, 0.7); e.position.set(13.2, 3.0, z); root.add(e);
      sign(lbl, 12.9, 2.6, z, 0.32);
      solid(12.4, z - 1.4, 14, z + 1.4);
    }
    staff(13.6, 5.6, -Math.PI / 2, '#e57373', '#3b2a1e');
    for (const [x, z, c] of [[9.4, 3.2, '#e53935'], [9.4, 7.8, '#3d7fd6']]) umbrellaTable(h, root, x, z, c);
    station('food', 11.2, 5.6, '🍔 Food court', 3.0, [13.2, 5.6, 1.6, 8, 2.2]);
    // the directory board by the door, trash bins, a balloon seller
    box(root, 1.2, 1.8, 0.2, '#37474f', -4.2, 0.9, 9.6); box(root, 1.0, 1.4, 0.05, neon('#e3f2fd', 0.5), -4.2, 1.05, 9.72);
    sign('🗺️ Mall map', -4.2, 2.2, 9.6, 0.35); solid(-4.9, 9.4, -3.5, 9.8);
    for (const [x, z] of [[2.6, 9.6], [-9.5, 6]]) { box(root, 0.5, 0.8, 0.5, '#78909c', x, 0.4, z); round(x, z, 0.3); }
    for (let k = 0; k < 4; k++) { box(root, 0.02, 1.3, 0.02, '#eceff1', 8.2 + k * 0.15, 1.3, 9.9); box(root, 0.4, 0.5, 0.4, ['#ef5350', '#ffca28', '#42a5f5', '#ab47bc'][k], 8.2 + k * 0.15, 2.1 + (k % 2) * 0.2, 9.9); }
    staff(8.6, 10.4, Math.PI, '#ba68c8', '#1a1a1a');
    plant(-12.8, 10.6, 1.1); plant(12.8, 10.6, 1.1); plant(-12.8, -6, 1);
    // hanging banners on the back wall
    for (const [x, c, t] of [[-8, '#ef9a9a', 'SALE'], [0, '#90caf9', 'PIXELPUPS MALL'], [8, '#a5d6a7', 'NEW']]) { box(root, 3.4, 0.9, 0.06, c, x, 4.6, -11.96); sign(t, x, 4.6, -11.85, 0.45); }
    round(0, 0, 0.01);
    return h.out({ anim: (t) => { escal(t); jets.forEach((j, k) => { const a = (k / 6) * Math.PI * 2, f = (t * 1.3 + k * 0.17) % 1; j.position.set(FX + Math.cos(a) * f * 1.3, 1.7 + Math.sin(f * Math.PI) * 0.6, FZ + Math.sin(a) * f * 1.3); }); } });
  }

  // ----- the library: aisles of tall shelves to wander, a reading corner with a fire, the librarian -----
  function buildLibraryHall(root) {
    const h = hall(root, { w: 26, d: 22, floor: ['#8d6e4f', '#86684a', '#937455'], wall: ['#e8dcc3', '#e1d3b7'], trim: '#5d4037', wallH: 3.6,
      tone: (x, z) => {
        if (x < -5 && x > -12 && z > 3.5 && z < 9) return (Math.floor(x) + Math.floor(z)) & 1 ? '#a5413f' : '#b5504d';
        if (x > -12 && x < -1 && z > -9.5 && z < 1.5 && Math.abs(((z + 100) % 2.5) - 0.6) < 0.5) return '#6d3f2f';
        if (Math.abs(x) < 1.4 && z > 0) return '#7b4a2a';
        return null;
      }, loop: { x: 4, z0: 3, z1: 8 } });
    const { solid, station, fur, staff, plant, sign, bench } = h;
    const COLS = ['#c0504d', '#3d7fd6', '#5f8a5c', '#e9a400', '#8a5cf6', '#e5738f', '#4db6ac', '#795548', '#f5ecd9'];
    const shelf = (x0, x1, z, two = true, hh = 2.6) => {
      const len = x1 - x0, mx = (x0 + x1) / 2;
      box(root, len, hh, 0.7, '#5d3a22', mx, hh / 2, z);
      for (let r = 0; r < 4; r++) for (const side of two ? [-1, 1] : [1]) {
        let x = x0 + 0.1, k = Math.abs(Math.floor((x0 * 7 + r * 3 + z) * 13)) % COLS.length;
        while (x < x1 - 0.15) { const w = 0.11 + ((k * 37) % 5) * 0.03, bh = 0.42 - ((k * 11) % 3) * 0.06; box(root, w, bh, 0.1, COLS[k % COLS.length], x + w / 2, 0.38 + r * 0.6 + bh / 2 - 0.2, z + side * 0.33); x += w + 0.015; k++; if (k % 9 === 0) x += 0.18; }
      }
      box(root, len + 0.12, 0.12, 0.82, '#4e2e1a', mx, hh + 0.06, z);
      solid(x0, z - 0.4, x1, z + 0.4);
    };
    // the stacks: aisles open at alternating ends, with letter signs
    shelf(-12, -2, -9.6, false, 3.2);
    [['A–F', -9.6, -7.4], ['G–M', -10.4, -5], ['N–S', -9.6, -2.6], ['T–Z', -10.4, -0.2]].forEach(([t, x0, z], k) => { const x1 = x0 + 7.6; shelf(x0, x1, z); sign(t, k % 2 ? x0 + 0.2 : x1 - 0.2, 3.0, z, 0.36); });
    shelf(1, 7, -9.6, false, 3.2); shelf(1.5, 7, -7);
    // a rolling ladder
    for (const x of [-6.4, -5.9]) box(root, 0.06, 3, 0.06, '#8d6e4f', x, 1.5, -9.0);
    for (let k = 0; k < 7; k++) box(root, 0.56, 0.05, 0.05, '#8d6e4f', -6.15, 0.3 + k * 0.42, -9.0);
    // the encyclopedia on its lectern, lit by a green banker's lamp
    box(root, 0.5, 1.1, 0.5, '#5d3a22', 4.2, 0.55, -3.4); box(root, 0.9, 0.12, 0.7, '#3e2416', 4.2, 1.15, -3.4); box(root, 0.8, 0.06, 0.6, '#f5ecd9', 4.2, 1.24, -3.4); box(root, 0.04, 0.06, 0.6, '#8d6e4f', 4.2, 1.27, -3.4);
    h.round(4.2, -3.4, 0.5);
    station('book', 4.2, -2.1, '📖 Breed encyclopedia', 2.6, [4.2, -3.4, 1.2, 1.2, 1.6]);
    // reading tables with green lamps
    for (const [x, z] of [[2.6, 1], [6.6, 1]]) {
      box(root, 2.4, 0.08, 1.2, '#6d4c41', x, 0.78, z); for (const [dx, dz] of [[-1.05, -0.5], [1.05, -0.5], [-1.05, 0.5], [1.05, 0.5]]) box(root, 0.08, 0.76, 0.08, '#4e2e1a', x + dx, 0.38, z + dz);
      box(root, 0.06, 0.3, 0.06, '#c9a227', x, 0.95, z); box(root, 0.36, 0.12, 0.2, '#2e7d32', x, 1.12, z); box(root, 0.3, 0.04, 0.16, neon('#fff3c4', 0.6), x, 1.05, z);
      for (const dz of [-0.85, 0.85]) fur('chair', x, z + dz, dz < 0 ? 0 : Math.PI, { nocol: true });
      solid(x - 1.2, z - 0.6, x + 1.2, z + 0.6);
      box(root, 0.4, 0.06, 0.3, '#3d7fd6', x - 0.6, 0.85, z + 0.2); box(root, 0.3, 0.12, 0.4, '#c0504d', x + 0.7, 0.88, z - 0.2);
    }
    // the quiz corner: a desk with an old computer and a "Dog quiz" poster
    box(root, 1.8, 0.8, 0.9, '#6d4c41', 10.6, 0.4, -9.2); box(root, 0.7, 0.6, 0.5, '#e0e0e0', 10.6, 1.1, -9.3); box(root, 0.56, 0.42, 0.04, neon('#7cff6b', 0.5), 10.6, 1.12, -9.02);
    box(root, 0.5, 0.06, 0.25, '#e0e0e0', 10.6, 0.84, -8.85); fur('chair', 10.6, -8.2, Math.PI, { nocol: true });
    box(root, 1.4, 1.0, 0.04, '#fff59d', 10.6, 2.2, -10.95);
    solid(9.6, -10, 11.6, -8.7);
    station('quiz', 10.6, -7.4, '❓ Dog quiz', 2.8, [10.6, -9.2, 2, 1.4, 1.6]);
    // the reading corner: a rug, armchairs, a fireplace, a sleepy cat
    fur('fireplace', -12.5, 6.2, Math.PI / 2); fur('armchair', -10, 4.4, Math.PI / 2 + 0.4); fur('armchair', -10, 8, Math.PI / 2 - 0.4); fur('lamp', -12.4, 9.2);
    fur('cushion', -7, 6, 0, { nocol: true }); fur('beanbag', -5.4, 8.4); fur('beanbag', -5.6, 4.2);
    box(root, 0.32, 0.18, 0.5, '#757575', -7, 0.22, 6); box(root, 0.18, 0.18, 0.18, '#757575', -7, 0.3, 6.25); box(root, 0.06, 0.08, 0.04, '#757575', -7.05, 0.42, 6.32);
    sign('🛋️ Reading corner', -8, 2.6, 6.2, 0.36);
    // the librarian's desk, with a book cart
    box(root, 3.4, 1.0, 1, '#6d4c41', 7.5, 0.5, 6.5); box(root, 3.6, 0.08, 1.2, '#4e2e1a', 7.5, 1.04, 6.5); box(root, 1.0, 0.1, 0.4, '#4e2e1a', 9.1, 0.5, 7.4);
    for (let k = 0; k < 4; k++) box(root, 0.3, 0.1 + k * 0.02, 0.4, COLS[k], 6.2, 1.13 + k * 0.1, 6.5);
    box(root, 0.5, 0.4, 0.4, '#c0504d', 8.6, 1.25, 6.5); box(root, 0.18, 0.12, 0.12, '#f5c542', 7.4, 1.14, 6.3);
    solid(5.8, 5.9, 9.2, 7.1);
    staff(7.5, 5.4, 0, '#8a5cf6', '#9c9c9c');
    box(root, 1.2, 0.8, 0.6, '#8d6e4f', 4.4, 0.6, 9); for (let k = 0; k < 6; k++) box(root, 0.14, 0.4, 0.3, COLS[k + 1], 3.95 + k * 0.17, 1.2, 9); h.round(4.4, 9, 0.6);
    station('borrow', 7.5, 8.2, '📚 Borrow a book', 2.8, [7.5, 6.5, 3.4, 1.2, 1.6]);
    bench(0, 9.8, 0, '#6d4c41');
    for (const [x, z] of [[12.4, 10.4], [-12.4, -8], [12.4, -4]]) plant(x, z, 1.1);
    // tall windows with a little sunshine on the back wall
    for (const x of [-1, 9]) { box(root, 1.6, 2.2, 0.06, '#ffffff', x, 2.0, -10.84); box(root, 1.4, 2.0, 0.07, M.window, x, 2.0, -10.82); const beam = box(root, 1.4, 0.02, 3, glassMat('#fff8e1', 0.18), x, 0.03, -9); void beam; }
    return h.out();
  }

  // ----- the arcade: neon, rows of cabinets, claw machines, Boop-a-Mole, dance pads, the prize counter -----
  function buildArcadeHall(root) {
    const NE = ['#ff5fa2', '#5be0ff', '#ffe24a', '#7cff6b', '#b98bff'];
    const h = hall(root, { w: 26, d: 20, floor: ['#1c1736', '#211a40', '#18132e'], wall: ['#2a2350', '#251e48'], trim: '#ff5fa2', wallH: 3.4, outside: '#3a3346', mat: '#ff5fa2',
      tone: (x, z) => { const k = hash2(x * 3.1, z * 1.7); if (k < 0.03) return NE[Math.floor(k * 166) % 5]; if (Math.abs(x) < 1.4 && z > 3) return (Math.floor(z) & 1) ? '#2f2763' : '#3a2f7a'; return null; },
      env: { sky: '#0c0a18', hemi: 0.6, sun: 0.36, noWeather: true, lit: true, fog: [26, 60] }, loop: { x: 5, z0: 3, z1: 7.5 } });
    const { solid, station, staff, round, sign, bench } = h;
    const blink = [];
    // neon strips along the walls and the ceiling edge
    box(root, 26, 0.1, 0.1, neon('#ff5fa2', 1.2), 0, 3.2, -9.8); box(root, 0.1, 0.1, 20, neon('#5be0ff', 1.2), -12.8, 3.2, 0);
    box(root, 26, 0.08, 0.08, neon('#5be0ff', 1), 0, 0.3, -9.8); box(root, 0.08, 0.08, 20, neon('#ff5fa2', 1), -12.8, 0.3, 0);
    for (const [x, t, c] of [[-6, '★ HIGH SCORE ★', '#ffe24a'], [6, 'GAME ON!', '#7cff6b']]) { box(root, 4.2, 0.7, 0.06, '#140f2b', x, 2.6, -9.94); box(root, 4.0, 0.06, 0.07, neon(c, 1), x, 2.95, -9.92); box(root, 4.0, 0.06, 0.07, neon(c, 1), x, 2.25, -9.92); sign(t, x, 2.6, -9.8, 0.38); }
    const cabinet = (x, z, rot, c, k) => {
      const g = pivot(root, x, 0, z); g.rotation.y = rot;
      box(g, 1.2, 2.2, 1.0, '#3f2a8a', 0, 1.1, 0); box(g, 1.0, 0.7, 0.05, neon(c, 0.75), 0, 1.5, 0.52); box(g, 1.22, 0.32, 1.02, neon(NE[(k + 1) % 5], 1), 0, 2.32, 0);
      box(g, 1.2, 0.12, 0.6, '#2a1c60', 0, 0.98, 0.7); box(g, 0.06, 0.16, 0.06, '#e53935', -0.3, 1.12, 0.75); box(g, 0.12, 0.12, 0.12, '#e53935', -0.3, 1.22, 0.75);
      for (const bx of [0.1, 0.3]) box(g, 0.12, 0.05, 0.12, NE[(k + 2) % 5], bx, 1.06, 0.75);
      blink.push(box(g, 0.25, 0.25, 0.04, neon(NE[(k + 3) % 5], 1), 0.2, 1.55, 0.555), box(g, 0.15, 0.15, 0.04, neon('#ffffff', 1), -0.25, 1.4, 0.555));
    };
    // a row of cabinets along the back, and a back-to-back row in the middle
    for (let k = 0; k < 8; k++) { cabinet(-10 + k * 2.6, -9.2, 0, NE[k % 5], k); solid(-10.6 + k * 2.6, -9.8, -9.4 + k * 2.6, -8.4); }
    for (let k = 0; k < 4; k++) { const x = -1 + k * 1.3; cabinet(x, -4.2, 0, NE[(k + 2) % 5], k + 3); cabinet(x, -5.3, Math.PI, NE[k % 5], k + 1); }
    solid(-1.7, -5.9, 3.5, -3.6);
    // two claw machines
    for (const z of [-4.5, -1.6]) {
      box(root, 1.7, 0.95, 1.7, '#e53935', -10.4, 0.48, z); box(root, 1.7, 1.6, 1.7, glassMat('#b3e5fc', 0.32), -10.4, 1.75, z); box(root, 1.74, 0.3, 1.74, neon('#ffe24a', 1), -10.4, 2.7, z);
      for (let k = 0; k < 8; k++) box(root, 0.28, 0.28, 0.28, ['#f4a6c6', '#9fd3f5', '#ffe082', '#b8e994', '#d7b8ff', '#f6d365', '#ffcc80', '#80deea'][k], -10.95 + (k % 3) * 0.5, 1.1 + Math.floor(k / 6) * 0.25, z - 0.4 + (Math.floor(k / 3) % 2) * 0.55);
      box(root, 0.06, 0.5, 0.06, '#cfd8dc', -10.4, 2.25, z); box(root, 0.3, 0.12, 0.3, '#cfd8dc', -10.4, 2.0, z); box(root, 0.4, 0.3, 0.06, '#140f2b', -10.0, 0.8, z + 0.86);
      solid(-11.3, z - 0.9, -9.5, z + 0.9);
    }
    station('claw', -8.6, -3, '🧸 Claw machine', 3.2, [-10.4, -3, 1.8, 4.6, 2.8]);
    // Boop-a-Mole
    box(root, 2.4, 0.95, 1.7, '#43a047', -4, 0.48, 3.2); box(root, 2.5, 0.1, 1.8, '#ffe24a', -4, 0.98, 3.2);
    const moles = [];
    for (let k = 0; k < 6; k++) { box(root, 0.38, 0.04, 0.38, '#3e2723', -4.75 + (k % 3) * 0.75, 1.03, 2.8 + Math.floor(k / 3) * 0.8); moles.push(box(root, 0.26, 0.28, 0.26, '#9c7a5b', -4.75 + (k % 3) * 0.75, 0.95, 2.8 + Math.floor(k / 3) * 0.8)); }
    box(root, 2.4, 1.3, 0.2, '#2e7d32', -4, 1.6, 2.3); box(root, 1.6, 0.35, 0.04, neon('#ffe24a', 0.8), -4, 1.9, 2.42);
    box(root, 0.08, 0.5, 0.08, '#8d6e63', -2.6, 1.25, 4.0); box(root, 0.3, 0.2, 0.2, '#ef5350', -2.6, 1.5, 4.0);
    solid(-5.2, 2.2, -2.8, 4.1);
    station('mole', -4, 5, '🔨 Boop-a-Mole', 3.0, [-4, 3.2, 2.4, 1.8, 1.8]);
    // air hockey (just for looks) and a change machine
    box(root, 2.2, 0.85, 1.2, '#1e88e5', 3.6, 0.42, 3.4); box(root, 2.1, 0.04, 1.1, '#e3f2fd', 3.6, 0.86, 3.4); box(root, 0.16, 0.06, 0.16, '#e53935', 3.2, 0.9, 3.5); box(root, 0.16, 0.06, 0.16, '#212121', 4.1, 0.9, 3.3);
    solid(2.5, 2.8, 4.7, 4.0);
    box(root, 0.9, 1.6, 0.6, '#90a4ae', -12.3, 0.8, 7.5); box(root, 0.5, 0.3, 0.04, neon('#7cff6b', 0.6), -12.3, 1.2, 7.82); round(-12.3, 7.5, 0.5);
    // the dance machine: lit pads and a big screen, speakers on the sides
    const pads = [];
    for (let k = 0; k < 9; k++) pads.push(box(root, 0.64, 0.05, 0.64, neon(NE[k % 5], 0.3), 7.3 + (k % 3) * 0.72, 0.03, -3.4 + Math.floor(k / 3) * 0.72));
    box(root, 2.8, 2.6, 0.6, '#3f2a8a', 8, 1.3, -5.6); box(root, 2.4, 1.4, 0.05, neon('#b98bff', 0.9), 8, 1.6, -5.28); box(root, 2.9, 0.32, 0.65, neon('#ff5fa2', 1), 8, 2.7, -5.6);
    for (const sx of [6.2, 9.8]) { box(root, 0.7, 1.5, 0.6, '#212121', sx, 0.75, -5.4); box(root, 0.4, 0.4, 0.04, '#424242', sx, 1.0, -5.08); box(root, 0.26, 0.26, 0.04, '#424242', sx, 0.45, -5.08); }
    solid(5.8, -6, 10.2, -5.0);
    station('beat', 8, -1.0, '🎵 Paw Beat', 3.4, [8, -4, 3, 3, 2.8]);
    // the prize counter: glass case, shelves of plushies, a ticket machine
    box(root, 4.4, 1.1, 1, '#5b3fb0', 10, 0.55, 5); box(root, 4.4, 0.6, 1, glassMat('#e1f5fe', 0.4), 10, 1.4, 5); box(root, 4.5, 0.08, 1.1, neon('#ffe24a', 0.7), 10, 1.72, 5);
    for (let k = 0; k < 6; k++) box(root, 0.3, 0.3, 0.3, ['#f4a6c6', '#9fd3f5', '#ffe082', '#b8e994', '#d7b8ff', '#ffcc80'][k], 8.4 + k * 0.6, 1.3, 5);
    box(root, 4.6, 2.8, 0.4, '#2a2350', 10, 1.4, 7.6);
    for (let r = 0; r < 3; r++) for (let k = 0; k < 7; k++) box(root, 0.34, 0.34, 0.3, ['#f4a6c6', '#9fd3f5', '#ffe082', '#b8e994', '#d7b8ff', '#ffcc80', '#80deea'][(k + r) % 7], 8.1 + k * 0.62, 0.7 + r * 0.8, 7.35);
    box(root, 1.6, 0.6, 0.06, neon('#ff5fa2', 0.9), 10, 3.1, 7.4); sign('🎁 PRIZES', 10, 3.1, 7.5, 0.4);
    box(root, 0.7, 1.5, 0.6, '#ff5fa2', 12.4, 0.75, 4.2); box(root, 0.3, 0.12, 0.04, neon('#ffe24a', 0.8), 12.4, 1.1, 4.52); round(12.4, 4.2, 0.5);
    solid(7.8, 4.5, 12.2, 5.5); solid(7.7, 7.3, 12.3, 7.9);
    staff(10, 6.4, Math.PI, '#ff5fa2', '#1a1a1a');
    station('prizes', 10, 3.4, '🎁 Prize counter', 3.4, [10, 5, 4.4, 1.2, 2]);
    bench(-1, 8.6, 0, '#5b3fb0'); bench(-7, 8.6, 0, '#5b3fb0');
    return h.out({ anim: (t) => {
      blink.forEach((l, k) => { l.visible = Math.sin(t * 5 + k * 1.3) > -0.3; });
      pads.forEach((p, k) => { p.material.emissiveIntensity = 0.25 + 0.9 * Math.max(0, Math.sin(t * 6 + k * 2.1)); });
      moles.forEach((m, k) => { m.position.y = 0.93 + Math.max(0, Math.sin(t * 2.3 + k * 1.9)) * 0.24; });
    } });
  }

  // ----- the café upstairs: a counter with cakes and the espresso machine, the neighbors' big table, window seats -----
  function buildCafeHall(root) {
    const h = hall(root, { w: 20, d: 16, floor: ['#a0714a', '#996b45', '#a8774f'], wall: ['#f2dcc0', '#ecd2b2'], trim: '#5d3a22', wallH: 3.0,
      tone: (x, z) => ((Math.floor(z) & 1) ? null : (hash2(x, z) < 0.5 ? '#8f6340' : null)), loop: { x: 3, z0: 1, z1: 5 }, outside: '#6d4c41', mat: '#5d3a22' });
    const { solid, station, fur, staff, plant, sign, round } = h;
    // the stairs you came up, going down outside the door
    for (let k = 0; k < 5; k++) box(root, 3, 0.18, 0.5, '#8d5a34', 0, -0.1 - k * 0.2, 8.6 + k * 0.5);
    // the counter: a pastry case, the espresso machine, cups, a menu board, pendant lamps
    box(root, 7, 1.1, 1, '#6d4128', 4.5, 0.55, -5.4); box(root, 7.2, 0.1, 1.2, '#f2e3c8', 4.5, 1.12, -5.4);
    box(root, 2.4, 0.6, 0.9, glassMat('#fffde7', 0.45), 6.6, 1.47, -5.4);
    for (let k = 0; k < 6; k++) box(root, 0.3, 0.2 + (k % 2) * 0.08, 0.3, ['#f8bbd0', '#ffe082', '#c5e1a5', '#d7ccc8', '#ce93d8', '#ffab91'][k], 5.7 + (k % 3) * 0.6, 1.3 + Math.floor(k / 3) * 0.24, -5.4 + (k % 2) * 0.2);
    box(root, 1, 0.75, 0.6, '#b0bec5', 2.6, 1.55, -5.6); box(root, 0.8, 0.2, 0.5, '#455a64', 2.6, 2.0, -5.6); box(root, 0.1, 0.25, 0.1, '#263238', 2.4, 1.32, -5.25); box(root, 0.18, 0.15, 0.18, '#ffffff', 2.4, 1.24, -5.2);
    const steam = [0, 1, 2].map(() => box(root, 0.08, 0.08, 0.08, glassMat('#ffffff', 0.6), 2.4, 1.6, -5.2));
    for (let k = 0; k < 5; k++) box(root, 0.14, 0.14, 0.14, '#ffffff', 3.4 + k * 0.2, 1.24, -5.0);
    box(root, 3.2, 1.6, 0.08, '#263238', 4.5, 2.1, -7.86); box(root, 3.0, 1.4, 0.06, '#37474f', 4.5, 2.1, -7.82); sign('☕ Latte · Puppuccino · Cake', 4.5, 2.2, -7.7, 0.26);
    for (const x of [2, 4.5, 7]) { box(root, 0.02, 0.8, 0.02, '#212121', x, 2.6, -5.4); box(root, 0.4, 0.3, 0.4, M.lamp, x, 2.1, -5.4); }
    solid(0.9, -6, 8.1, -4.8);
    staff(4.5, -6.5, 0, '#8d6e4f', '#3b2a1e');
    station('latte', 2.6, -3.8, '☕ Latte art', 2.8, [4.5, -5.4, 7, 1.2, 2]);
    // the neighbors' big table
    box(root, 3.6, 0.12, 1.8, '#8d5a34', -4.5, 0.78, 0.5); for (const [x, z] of [[-6.1, -0.2], [-2.9, -0.2], [-6.1, 1.2], [-2.9, 1.2]]) box(root, 0.12, 0.76, 0.12, '#6d4128', x, 0.38, z);
    for (const [x, z] of [[-5.5, -0.6], [-3.5, -0.6]]) fur('chair', x, z, 0, { nocol: true });
    staff(-5.5, 1.7, Math.PI, '#e57373', '#3b2a1e'); staff(-3.5, 1.7, Math.PI, '#4db6ac', '#d9a441');
    box(root, 0.25, 0.25, 0.25, '#ffffff', -5, 0.95, 0.4); box(root, 0.25, 0.25, 0.25, '#ffffff', -3.9, 0.95, 0.6); box(root, 0.7, 0.16, 0.7, '#ffcc80', -4.5, 0.92, 0.5); box(root, 0.5, 0.1, 0.5, '#f8bbd0', -4.5, 1.05, 0.5);
    solid(-6.3, -0.3, -2.7, 1.3);
    station('table', -4.5, 3.0, '💬 The neighbors’ table', 2.8, [-4.5, 0.6, 3.8, 2.6, 2]);
    // little tables, window seats with cushions, a bookshelf, a dog corner
    for (const [x, z] of [[-7.5, -5.5], [-3.5, -5.5], [7.5, 3.5], [3.5, 5.5]]) { fur('table', x, z, 0, { r: 0.6 }); fur('chair', x + 0.9, z, -Math.PI / 2, { nocol: true }); fur('chair', x - 0.9, z, Math.PI / 2, { nocol: true }); box(root, 0.16, 0.14, 0.16, '#ffffff', x, 0.86, z); }
    for (const x of [-7, -3, 1]) { box(root, 1.6, 1.3, 0.06, '#ffffff', x, 1.8, -7.84); box(root, 1.4, 1.1, 0.07, M.window, x, 1.8, -7.82); box(root, 1.8, 0.4, 0.7, '#8d5a34', x, 0.2, -7.4); box(root, 1.6, 0.12, 0.6, '#ef9a9a', x, 0.46, -7.4); solid(x - 0.9, -7.8, x + 0.9, -7); }
    box(root, 0.5, 2.2, 1.6, '#6d4128', -9.7, 1.1, 3.5); for (let k = 0; k < 8; k++) box(root, 0.3, 0.32, 0.12, ['#c0504d', '#3d7fd6', '#5f8a5c', '#e9a400'][k % 4], -9.4, 0.5 + Math.floor(k / 4) * 0.6, 2.9 + (k % 4) * 0.36); solid(-10, 2.6, -9.4, 4.4);
    box(root, 2.2, 0.03, 1.4, '#ffcc80', 8, 0.02, 7); box(root, 0.44, 0.1, 0.44, '#3d7fd6', 7.4, 0.05, 7); box(root, 0.32, 0.03, 0.32, M.water, 7.4, 0.1, 7); box(root, 0.44, 0.1, 0.44, '#d64545', 8.5, 0.05, 7); sign('🐾 Dogs welcome', 8, 1.4, 7.4, 0.3);
    plant(-9.2, 7.4, 0.9); plant(9.2, -3, 0.9); plant(-9.2, -2, 0.9);
    round(0, 0, 0.01);
    return h.out({ anim: (t) => steam.forEach((s, k) => { const f = (t * 0.6 + k / 3) % 1; s.position.set(2.4 + Math.sin(t * 2 + k) * 0.05, 1.5 + f * 0.6, -5.2); s.scale.setScalar(1 + f); s.material.opacity = 0.6 * (1 - f); }) });
  }

  // ----- the workshop hall: the pottery corner with a kiln, the sewing table, the woodwork bench -----
  function buildWorkshopHall(root) {
    const h = hall(root, { w: 24, d: 18, floor: ['#bfa27e', '#b69871', '#c6aa87'], wall: ['#d9c3a2', '#cfb894'], trim: '#6d4c41', wallH: 3.6, loop: { x: 4, z0: 2, z1: 6 },
      tone: (x, z) => (x < -4 && z < 0 ? ((Math.floor(x) + Math.floor(z)) & 1 ? '#c9a089' : '#d1ab95') : x > 4 && z < 0 ? (hash2(x, z) < 0.4 ? '#e3c08f' : null) : null) });
    const { solid, station, staff, round, sign, plant, fur } = h;
    // a pegboard of tools along the back
    box(root, 9, 1.6, 0.06, '#c8a165', 0, 2.0, -8.94);
    for (let k = 0; k < 14; k++) box(root, 0.1, 0.4 + (k % 3) * 0.2, 0.08, ['#9e9e9e', '#795548', '#e53935', '#ffca28', '#1e88e5'][k % 5], -4 + k * 0.6, 2.0, -8.88);
    for (const [x, t] of [[-7.5, '🏺 Pottery'], [0, '🧵 Sewing'], [7.5, '🪚 Woodwork']]) sign(t, x, 3.1, -8.6, 0.45);
    // pottery: the wheel (it turns), shelves of pots, the kiln glowing
    box(root, 1.4, 0.6, 1.4, '#6d4c41', -7.5, 0.3, -4); const wheel = pivot(root, -7.5, 0.64, -4); box(wheel, 1.1, 0.08, 1.1, '#8d6e63'); box(wheel, 0.5, 0.45, 0.5, '#c86b4a', 0, 0.26, 0); box(wheel, 0.2, 0.08, 0.2, '#e08b6a', 0, 0.52, 0);
    fur('chair', -7.5, -2.9, Math.PI, { nocol: true });
    box(root, 3, 2.2, 0.6, '#8d5a34', -10, 1.1, -8.4);
    for (let r = 0; r < 3; r++) for (let k = 0; k < 4; k++) { const c = ['#c86b4a', '#5aa9e6', '#ef6fa8', '#f5c542', '#3fbf7f', '#8a5cf6'][(k + r) % 6]; box(root, 0.36, 0.3 + (k % 2) * 0.12, 0.36, c, -11.1 + k * 0.72, 0.5 + r * 0.7, -8.2); }
    box(root, 1.6, 1.8, 1.6, '#78909c', -11.4, 0.9, -2); box(root, 1.0, 0.6, 0.08, neon('#ff8a3d', 0.9), -11.4, 0.7, -1.18); box(root, 0.4, 0.8, 0.4, '#607d8b', -11.4, 2.2, -2.2);
    box(root, 2.2, 0.8, 1, '#a1785a', -9.6, 0.4, -0.2); for (let k = 0; k < 4; k++) box(root, 0.3, 0.3, 0.3, '#c86b4a', -10.3 + k * 0.45, 0.95, -0.2);
    solid(-8.2, -4.7, -6.8, -3.3); solid(-11.6, -8.8, -8.4, -8); solid(-12.2, -2.8, -10.6, -1.2); solid(-10.7, -0.7, -8.5, 0.3);
    station('pottery', -7.5, -1.8, '🏺 Pottery wheel', 2.6, [-7.5, -4, 1.6, 1.6, 1.6]);
    // sewing: a big table, a machine, bolts of fabric, a dress form, spools on the wall
    box(root, 3, 0.8, 1.4, '#a1785a', 0, 0.4, -4.4); box(root, 0.7, 0.45, 0.45, '#e0e0e0', -0.6, 1.02, -4.4); box(root, 0.12, 0.35, 0.12, '#9e9e9e', -0.4, 1.32, -4.4); box(root, 1.6, 0.04, 1.1, '#ef6fa8', 0.7, 0.82, -4.4); box(root, 0.5, 0.04, 0.6, '#5aa9e6', 0.9, 0.86, -4.3);
    for (let k = 0; k < 6; k++) box(root, 0.32, 1.4, 0.32, ['#e5484d', '#3d7fd6', '#f5c542', '#3fbf7f', '#ef6fa8', '#8a5cf6'][k], -2 + k * 0.8, 0.7, -8.2);
    for (let k = 0; k < 12; k++) box(root, 0.12, 0.16, 0.12, ['#e5484d', '#3d7fd6', '#f5c542', '#3fbf7f'][k % 4], -1.6 + (k % 6) * 0.6, 1.4 + Math.floor(k / 6) * 0.3, -8.88);
    mannequin(root, 2.6, -6.6, '#ef6fa8', '#ef6fa8');
    fur('chair', 0, -3.3, Math.PI, { nocol: true });
    solid(-1.6, -5.2, 1.6, -3.6); solid(-2.3, -8.5, 2.4, -7.9); round(2.6, -6.6, 0.4);
    station('sewing', 0, -2.4, '🧵 Sewing table', 2.6, [0, -4.4, 3, 1.4, 1.6]);
    staff(1.8, -5.4, -Math.PI / 4, '#6b7a4a', '#3b2a1e');
    // woodwork: a bench with a vise, planks on a rack, saws on the wall, painted dog houses for show
    box(root, 3.2, 0.9, 1.3, '#8d5a34', 7.5, 0.45, -4.4); box(root, 1.8, 0.1, 0.4, '#e3c08f', 7.2, 0.96, -4.4); box(root, 0.7, 0.04, 0.14, '#9e9e9e', 8.4, 0.96, -4.4); box(root, 0.3, 0.25, 0.3, '#455a64', 6.1, 1.0, -3.9);
    for (let k = 0; k < 7; k++) box(root, 0.18, 2.6, 0.1, '#e3c08f', 9.6 + k * 0.24, 1.3, -8.6);
    for (const [x, c, r] of [[5.4, '#7fb3d5', '#f5c542'], [10.8, '#ef9a9a', '#5d4037']]) { box(root, 1.1, 0.8, 1.1, c, x, 0.4, -1.4); box(root, 1.3, 0.3, 1.3, r, x, 0.95, -1.4); box(root, 0.5, 0.5, 0.04, '#3b2a1e', x, 0.3, -0.83); round(x, -1.4, 0.7); }
    solid(5.8, -5.1, 9.2, -3.7); solid(9.4, -8.8, 11.4, -8.4);
    station('wood', 7.5, -2.6, '🪚 Woodwork bench', 2.6, [7.5, -4.4, 3.2, 1.4, 1.6]);
    // the wood-shavings corner where dogs nap, a work light, aprons on hooks
    for (let k = 0; k < 20; k++) box(root, 0.32, 0.06, 0.32, k % 3 ? '#f3e2b3' : '#e3c08f', 8 + (k % 5) * 0.5, 0.03, 4.4 + Math.floor(k / 5) * 0.5);
    sign('💤 Nap corner', 9, 1.2, 5.4, 0.3);
    for (let k = 0; k < 3; k++) box(root, 0.06, 0.8, 0.5, ['#ef9a9a', '#90caf9', '#a5d6a7'][k], -11.9, 1.6, 4 + k * 0.8);
    for (const x of [-6, 0, 6]) { box(root, 0.02, 1, 0.02, '#212121', x, 3.0, 2); box(root, 0.5, 0.25, 0.5, M.lamp, x, 2.4, 2); }
    plant(-11.2, 7.4); plant(11.2, 7.4);
    return h.out({ anim: (t) => { wheel.rotation.y = t * 3; } });
  }

  // ----- the indoor pool: lanes, starting blocks, the diving tower, a lifeguard; dogs wait at the entrance -----
  function buildPoolHall(root) {
    const POOL = { x0: -9, x1: 9, z0: -7, z1: 3 };
    const h = hall(root, { w: 26, d: 20, floor: ['#e3f2f7', '#d6ecf3', '#eaf6fa'], wall: ['#d6ecf3', '#cfe7f0'], trim: '#4fb3e0', wallH: 4.4, blocks: [POOL], loop: { x: 11, z0: 5, z1: 8.5 }, mat: '#4fb3e0',
      tone: (x, z) => (x > POOL.x0 - 0.6 && x < POOL.x1 + 0.6 && z > POOL.z0 - 0.6 && z < POOL.z1 + 0.6 ? '#ffffff' : null) });
    const { station, staff, solid, sign, plant, bench, round } = h;
    box(root, 18, 0.06, 10, waterize(new THREE.MeshLambertMaterial({ color: '#4fb3e0' }), 'pool'), 0, 0.02, -2);
    for (let l = 0; l < 4; l++) box(root, 16, 0.02, 0.2, '#1f6fa8', 0, 0.06, -5.75 + l * 2.5);
    box(root, 18.4, 0.12, 0.2, '#ffffff', 0, 0.06, -7.1); box(root, 18.4, 0.12, 0.2, '#ffffff', 0, 0.06, 3.1); box(root, 0.2, 0.12, 10.2, '#ffffff', 9.1, 0.06, -2);
    const ripples = [];
    for (let k = 0; k < 18; k++) ripples.push(box(root, 0.8, 0.02, 0.12, glassMat('#b3e5fc', 0.7), 0, 0.07, 0));
    for (let l = 1; l < 4; l++) for (let x = -9; x < 9; x += 0.5) box(root, 0.4, 0.08, 0.08, (Math.round(x * 2) & 1) ? '#e53935' : '#ffffff', x + 0.25, 0.1, -7 + l * 2.5);
    for (let k = 0; k < 4; k++) { box(root, 0.6, 0.55, 0.6, '#ffffff', -9.6, 0.27, -5.75 + k * 2.5); box(root, 0.3, 0.06, 0.3, ['#e53935', '#3d7fd6', '#3fbf7f', '#f5c542'][k], -9.6, 0.57, -5.75 + k * 2.5); sign(String(k + 1), -9.6, 1.0, -5.75 + k * 2.5, 0.3); }
    solid(-9.95, -7, -9.25, 3);
    station('swim', -10.8, -2, '🏊 Swim race', 2.6, [-9.6, -2, 1, 10, 1.4]);
    // the diving tower
    for (const z of [-3, -1]) box(root, 0.22, 2.8, 0.22, '#b0bec5', 10.8, 1.4, z);
    box(root, 1.6, 0.16, 2.4, '#90a4ae', 10.8, 2.8, -2); box(root, 3.4, 0.1, 0.8, '#ffffff', 8.8, 2.9, -2); box(root, 1.6, 0.06, 0.06, '#b0bec5', 10.8, 3.6, -3.1); box(root, 1.6, 0.06, 0.06, '#b0bec5', 10.8, 3.6, -0.9);
    for (let k = 0; k < 8; k++) box(root, 0.6, 0.06, 0.06, '#b0bec5', 12.0, 0.3 + k * 0.34, -2);
    solid(10.0, -3.4, 12.4, -0.6);
    station('dive', 11.2, 0.6, '🤸 Diving board', 3.8, [10.8, -2, 2.4, 3, 3.2]);
    // a lifeguard on a tall chair, the scoreboard, kickboards, plants
    box(root, 0.9, 1.6, 0.9, '#e53935', -11.6, 0.8, 5.2); box(root, 0.9, 0.12, 0.9, '#ffffff', -11.6, 1.66, 5.2); staff(-11.6, 5.2, Math.PI / 2, '#e53935', '#1a1a1a', 1.7);
    box(root, 5, 1.4, 0.1, '#263238', 0, 3.2, -9.9); box(root, 4.6, 1.0, 0.05, neon('#5be0ff', 0.4), 0, 3.2, -9.82); sign('🏊 50 m · Lane records', 0, 3.2, -9.7, 0.35);
    for (let k = 0; k < 6; k++) box(root, 0.5, 0.08, 0.7, ['#ef5350', '#42a5f5', '#ffca28', '#66bb6a', '#ab47bc', '#ff7043'][k], 12.2, 0.05 + k * 0.08, 6); round(12.2, 6, 0.5);
    for (let k = 0; k < 5; k++) box(root, 0.12, 1.4, 0.12, ['#ef5350', '#42a5f5', '#ffca28', '#66bb6a', '#ab47bc'][k], 11.0 + k * 0.2, 0.7, 7.6);
    for (let k = 0; k < 4; k++) bench(-6 + k * 4, 9.2, 0, '#90a4ae');
    plant(-12.2, -8.6, 1.1); plant(12.2, -8.6, 1.1);
    // towels at the entrance, where dogs wait
    for (const [x, c] of [[2.8, '#ff8a3d'], [4.2, '#ef6fa8'], [5.6, '#5aa9e6'], [7, '#3fbf7f']]) box(root, 1.1, 0.04, 0.8, c, x, 0.02, 11);
    sign('🐾 Dogs wait here', 4.9, 1.2, 11.6, 0.3);
    round(0, 0, 0.01);
    return h.out({ dogWait: [[2.8, 11], [4.2, 11], [5.6, 11], [7, 11]], anim: (t) => ripples.forEach((r, k) => { const a = k * 2.39; r.position.set(-8 + ((k * 3.7 + t * 0.8) % 16), 0.07, -6.5 + ((k * 1.9) % 9)); r.visible = Math.sin(t * 2 + a) > -0.2; }) });
  }

  // ----- mini golf by the sea (outdoors) -----
  function buildGolfPlace(root) {
    const h = hall(root, { w: 30, d: 24, floor: ['#7cc56a', '#76bf63', '#83cb70'], walls: false, outside: '#6fb4e6', outside2: '#5aa4dc', sea: true,
      tone: (x, z) => (z < -9.5 ? (hash2(x, z) < 0.5 ? '#ecd9a4' : '#e3cd93') : (Math.abs(x) < 1.3 || Math.abs(z - 1.5) < 0.7) ? (hash2(x, z) < 0.5 ? '#d7ccc8' : '#cfc3bf') : null),
      env: { sky: null }, loop: { x: 9, z0: 1.5, z1: 8 } });
    const { station, staff, solid, round, sign, bench, lampPost } = h;
    for (let x = -15; x <= 15; x += 0.75) { if (Math.abs(x) < 1.8) continue; box(root, 0.09, 0.6, 0.09, '#f4efe6', x, 0.3, 12.1); }
    for (let z = -12; z <= 12; z += 0.75) { box(root, 0.09, 0.6, 0.09, '#f4efe6', -15.1, 0.3, z); box(root, 0.09, 0.6, 0.09, '#f4efe6', 15.1, 0.3, z); }
    for (const z of [12.1]) { box(root, 13.2, 0.06, 0.06, '#f4efe6', -8.4, 0.45, z); box(root, 13.2, 0.06, 0.06, '#f4efe6', 8.4, 0.45, z); }
    sign('⛳ Paws & Putts Mini Golf', 0, 2.8, 12.4, 0.6);
    for (const x of [-1.8, 1.8]) { box(root, 0.24, 2.4, 0.24, '#f4efe6', x, 1.2, 12.1); box(root, 0.4, 0.4, 0.4, '#e53935', x, 2.5, 12.1); }
    // the holes: felt greens with wooden borders, each with a dog-themed obstacle
    const green = (x, z, w, d, num) => {
      box(root, w + 0.3, 0.18, d + 0.3, '#8d5a34', x, 0.09, z); box(root, w, 0.2, d, '#43a047', x, 0.11, z);
      solid(x - w / 2 - 0.15, z - d / 2 - 0.15, x + w / 2 + 0.15, z + d / 2 + 0.15);
      sign(`Hole ${num}`, x - w / 2 + 0.6, 0.9, z + d / 2 + 0.2, 0.3);
    };
    const cup = (x, z) => { box(root, 0.14, 0.02, 0.14, '#1b1b1b', x, 0.22, z); box(root, 0.05, 0.9, 0.05, '#ffffff', x, 0.65, z); box(root, 0.32, 0.2, 0.03, '#e53935', x + 0.16, 1.0, z); };
    green(-9.5, -5.5, 6, 3, 1); cup(-12, -5.5); box(root, 1.2, 0.9, 1.0, '#d9a066', -8, 0.6, -5.5); box(root, 1.4, 0.3, 1.2, '#c0392b', -8, 1.15, -5.5); box(root, 0.5, 0.5, 0.04, '#3b2a1e', -8, 0.45, -4.98);
    green(9.5, -5.5, 6, 3, 2); cup(12, -5.5); for (const x of [8, 9.5, 11]) { box(root, 0.3, 0.6, 0.3, '#e53935', x, 0.5, -5.5); box(root, 0.5, 0.1, 0.12, '#ffca28', x, 0.55, -5.5); box(root, 0.2, 0.1, 0.2, '#e53935', x, 0.85, -5.5); }
    green(-10, 5, 5, 3, 3); cup(-12, 5); box(root, 2.2, 0.35, 0.5, '#f5ecd9', -9.6, 0.38, 5); for (const dx of [-1.2, 1.2]) for (const dz of [-0.3, 0.3]) box(root, 0.45, 0.45, 0.45, '#f5ecd9', -9.6 + dx, 0.38, 5 + dz);
    green(10, 5, 5, 3, 4); cup(12, 5); box(root, 1.5, 0.4, 1, '#5aa9e6', 9.6, 0.28, 5); box(root, 1.3, 0.05, 0.8, M.water, 9.6, 0.49, 5);
    green(-4, 9, 4, 2, 5); cup(-5.5, 9); box(root, 0.8, 0.5, 0.6, '#d9a441', -3.4, 0.45, 9); box(root, 0.4, 0.4, 0.4, '#d9a441', -2.9, 0.6, 9.1); box(root, 0.08, 0.06, 0.04, '#2b1d14', -2.75, 0.65, 9.32);
    // the dog-head windmill, turning
    box(root, 1.8, 2.4, 1.8, '#d9a441', 0, 1.2, -7.8); box(root, 0.5, 0.7, 0.3, '#b8862f', -0.6, 2.7, -7.8); box(root, 0.5, 0.7, 0.3, '#b8862f', 0.6, 2.7, -7.8); box(root, 0.6, 0.3, 0.2, '#2b1d14', 0, 1.6, -6.85); for (const x of [-0.35, 0.35]) box(root, 0.15, 0.15, 0.04, '#2b1d14', x, 2.0, -6.88);
    const mill = pivot(root, 0, 1.8, -6.8);
    for (let k = 0; k < 4; k++) { const p2 = pivot(mill); p2.rotation.z = (k * Math.PI) / 2; box(p2, 0.34, 2, 0.06, k % 2 ? '#ffffff' : '#e53935', 0, 1, 0); }
    solid(-1, -8.8, 1, -6.9);
    // the clubhouse: putters, balls, a scoreboard
    box(root, 5, 2.4, 2.4, '#f4efe6', 7.5, 1.2, 9.6); for (let k = 0; k < 5; k++) box(root, 1.0, 0.4, 2.8, k % 2 ? '#ffffff' : '#e53935', 5.5 + k * 1.0, 2.6, 9.6);
    box(root, 3.6, 0.12, 0.7, '#8d5a34', 7.5, 1.1, 8.2); box(root, 3, 1.0, 0.04, '#d7ccc8', 7.5, 1.7, 8.38);
    for (let k = 0; k < 6; k++) box(root, 0.05, 1, 0.05, ['#e53935', '#3d7fd6', '#f5c542', '#3fbf7f', '#8a5cf6', '#ff8a3d'][k], 5.8 + k * 0.35, 0.6, 8.0);
    for (let k = 0; k < 8; k++) box(root, 0.1, 0.1, 0.1, ['#ffffff', '#ffeb3b', '#ff8a65', '#81d4fa'][k % 4], 6.8 + k * 0.2, 1.22, 8.2);
    box(root, 2, 1.4, 0.2, '#2e7d32', 3.4, 1.4, 10.4); sign('Best today: 24', 3.4, 1.5, 10.3, 0.28);
    solid(4.8, 8.2, 10.2, 10.9); solid(2.3, 10.2, 4.5, 10.6);
    staff(7.5, 9.4, Math.PI, '#ffb74d', '#6d4c41');
    station('golf', 7.5, 6.8, '⛳ Play nine holes', 3.0, [7.5, 9, 5, 2.6, 2.6]);
    // picnic benches, flower beds, trees, the beach and a lighthouse out at sea
    bench(-8, 0.4, 0); bench(8, 0.4, 0);
    for (const [x, z] of [[-13.5, 0], [13.5, 0], [-13.5, 10], [-6.5, 1.5]]) { box(root, 1.2, 0.2, 1.2, '#8d6e63', x, 0.1, z); for (let k = 0; k < 4; k++) box(root, 0.2, 0.3, 0.2, ['#f48fb1', '#fff176', '#ce93d8', '#ff8a65'][k], x - 0.3 + (k % 2) * 0.6, 0.3, z - 0.3 + Math.floor(k / 2) * 0.6); }
    for (const [x, z] of [[-13.5, 11], [13.5, -11], [-13.5, -11]]) { voxelTree(root, x, 0, z, mulberry32(Math.round(x * 7 + z)), 0.9); round(x, z, 0.6); }
    lampPost(-2.5, 1.5); lampPost(2.5, 1.5);
    box(root, 1, 4, 1, '#ffffff', 22, 2, -22); box(root, 1.02, 0.6, 1.02, '#e53935', 22, 1.2, -22); box(root, 1.02, 0.6, 1.02, '#e53935', 22, 3, -22); box(root, 0.8, 0.6, 0.8, M.lamp, 22, 4.3, -22);
    return h.out({ anim: (t) => { mill.rotation.z = t * 1.2; } });
  }

  // ----- the Sunday flea market (outdoors): stalls with awnings, crates and rugs full of old things -----
  function buildFleaPlace(root) {
    const h = hall(root, { w: 28, d: 24, floor: ['#cfc2a8', '#c2b397', '#d6cab2'], walls: false, outside: '#7cc56a', outside2: '#6db85c',
      tone: (x, z) => ((Math.floor(x) + Math.floor(z)) % 3 === 0 ? '#bfae93' : null), env: { sky: null }, loop: { x: 7, z0: 0, z1: 7.5 } });
    const { station, staff, solid, round, sign, bench, lampPost } = h;
    const stall = (x, z, a, b, wares, seller, label) => {
      for (let s = 0; s < 9; s++) box(root, 0.5, 0.1, 2.6, s % 2 ? b : a, x - 2 + s * 0.5, 2.6, z);
      for (let s = 0; s < 9; s++) box(root, 0.5, 0.25, 0.06, s % 2 ? b : a, x - 2 + s * 0.5, 2.45, z + 1.3);
      for (const dx of [-2.1, 2.1]) for (const dz of [-1.1, 1.1]) box(root, 0.12, 2.6, 0.12, '#8d6e4f', x + dx, 1.3, z + dz);
      box(root, 4.2, 0.9, 1.2, '#a5713f', x, 0.45, z + 0.6); box(root, 4.3, 0.04, 1.3, a === '#ffffff' ? b : a, x, 0.92, z + 0.6);
      wares.forEach((t, k) => { const g = buildItem(t); g.position.set(x - 1.4 + k * 1.4, 0.94, z + 0.6); g.scale.setScalar(0.55); root.add(g); box(root, 0.2, 0.12, 0.02, '#fff8e1', x - 1.4 + k * 1.4 + 0.3, 1.0, z + 1.22); });
      for (let k = 0; k < 3; k++) box(root, 0.6, 0.45, 0.5, '#8d6e4f', x - 1.5 + k * 1.5, 0.22, z - 0.6);
      staff(x, z - 0.4, 0, seller[0], seller[1]);
      sign(label, x, 3.2, z + 1.3, 0.38);
      solid(x - 2.2, z - 1.2, x + 2.2, z + 1.3);
    };
    stall(-9, -7, '#e5484d', '#ffffff', ['brasslamp', 'grandclock', 'vradio'], ['#b39ddb', '#d6d6d6'], 'Oma Gertrud');
    stall(0, -8, '#3d7fd6', '#ffffff', ['globe', 'gramophone', 'vtrunk'], ['#8d6e4f', '#4e342e'], 'Herr Brandt');
    stall(9, -7, '#f5c542', '#ffffff', ['rocker', 'velvetchair', 'lamp'], ['#4db6ac', '#1a1a1a'], 'Jules');
    for (const x of [-9, 0, 9]) station('stalls', x, x ? -4.6 : -5.6, x ? '' : '🧺 Browse the stalls', 3.6, [x, x ? -7 : -8, 4.4, 2.6, 2.8]);
    // smaller stalls for looks: records, books, a coffee cart
    const table = (x, z, c, goods) => { box(root, 2.4, 0.8, 1, '#8d6e4f', x, 0.4, z); box(root, 2.5, 0.04, 1.1, c, x, 0.82, z); goods(x, z); solid(x - 1.25, z - 0.55, x + 1.25, z + 0.55); };
    table(-10, 1.5, '#7b2d5a', (x, z) => { for (let k = 0; k < 10; k++) box(root, 0.36, 0.36, 0.04, ['#212121', '#c0504d', '#3d7fd6', '#f5c542'][k % 4], x - 1 + (k % 5) * 0.48, 1.0, z - 0.2 + Math.floor(k / 5) * 0.3); });
    sign('🎵 Records', -10, 1.8, 1.5, 0.3);
    table(10, 1.5, '#2f4a8a', (x, z) => { for (let k = 0; k < 12; k++) box(root, 0.18, 0.28, 0.36, ['#c0504d', '#3d7fd6', '#5f8a5c', '#e9a400', '#8a5cf6'][k % 5], x - 1.05 + k * 0.19, 0.98, z); });
    sign('📚 Old books', 10, 1.8, 1.5, 0.3);
    box(root, 1.6, 1.0, 1, '#6d4128', 0, 0.5, 9); box(root, 1.7, 0.08, 1.1, '#f2e3c8', 0, 1.04, 9); box(root, 0.5, 0.5, 0.4, '#b0bec5', -0.4, 1.3, 9); for (const s of [-0.75, 0.75]) box(root, 0.08, 1.4, 0.08, '#6d4128', s, 1.7, 8.5); box(root, 1.8, 0.1, 1.2, '#ef9a9a', 0, 2.4, 9);
    for (const wx of [-0.6, 0.6]) box(root, 0.3, 0.3, 0.06, '#37474f', wx, 0.15, 9.55);
    sign('☕ Coffee', 0, 2.9, 9, 0.32); solid(-0.9, 8.4, 0.9, 9.6); staff(0, 8.1, 0, '#8d6e4f', '#3b2a1e');
    // rugs with odds and ends, crates, bunting, lamp posts, trees
    for (const [x, z, c] of [[-6, 4.5, '#7b2d5a'], [6, 4.5, '#2f4a8a']]) { box(root, 3, 0.04, 2, c, x, 0.02, z); box(root, 2.6, 0.045, 1.6, '#e8d7b0', x, 0.025, z); for (let k = 0; k < 5; k++) box(root, 0.3, 0.25 + (k % 2) * 0.15, 0.3, ['#c9a227', '#8d5a34', '#90caf9', '#e8d7b0', '#ef9a9a'][k], x - 1.1 + k * 0.55, 0.17, z); }
    for (const [x, z] of [[-12.5, -2], [12.5, -2], [-4.5, 9.5], [4.5, 9.5]]) { box(root, 0.8, 0.6, 0.8, '#a5713f', x, 0.3, z); box(root, 0.7, 0.5, 0.7, '#8d6e4f', x, 0.85, z); round(x, z, 0.5); }
    for (const zz of [-10.5, -3.5]) for (let k = 0; k < 40; k++) box(root, 0.7, 0.03, 0.03, '#f4efe6', -13 + k * 0.69 + 0.35, 3.45 - Math.sin((k / 39) * Math.PI) * 0.4, zz);
    for (const zz of [-10.5, -3.5]) for (let k = 0; k < 20; k++) box(root, 0.3, 0.3, 0.04, ['#e5484d', '#f5c542', '#3d7fd6', '#3fbf7f'][k % 4], -13 + k * 1.38, 3.3 - Math.sin((k / 19) * Math.PI) * 0.4, zz);
    lampPost(-6, -2); lampPost(6, -2); lampPost(-6, 9.5); lampPost(6, 9.5);
    bench(-3, 4.5, 0); bench(3, 4.5, 0);
    for (const [x, z] of [[-13.5, 10.5], [13.5, 10.5], [-13.5, -11], [13.5, -11]]) { voxelTree(root, x, 0, z, mulberry32(Math.round(x * 3 + z * 5)), 1); round(x, z, 0.6); }
    sign('🧺 Sunday flea market', 0, 2.8, 12.4, 0.6);
    for (const x of [-1.8, 1.8]) { box(root, 0.24, 2.4, 0.24, '#8d6e4f', x, 1.2, 12.1); }
    box(root, 3.8, 0.4, 0.2, '#e5484d', 0, 2.3, 12.1);
    return h.out();
  }

  function buildLocation(id, root) {
    curT = null;
    try { const out = buildLocationRaw(id, root); styleBlocks(root); return out; } finally { curT = null; }
  }
  function buildLocationRaw(id, root) {
    if (/^v[a-z]+$/.test(id) && !['park'].includes(id)) return buildVenue(id, root);
    switch (id) {
      case 'oldtown': return TOWN_PLANS[TOWN_PLAN] ? buildTownPlan(root, TOWN_PLANS[TOWN_PLAN]) : buildOldTown(root);
      case 'forest': return buildForest(root);
      case 'beach': return buildBeach(root);
      case 'alpine': return buildAlpine(root);
      case 'caves': return buildCaves(root);
      case 'snowy': return buildSnowy(root);
      case 'carnival': return buildCarnival(root);
      case 'fairy': return buildFairy(root);
      case 'moon': return buildMoon(root);
      case 'grounds': return buildGrounds(root);
      default: return PARK_PLAN === 'old' || !PARK_PLANS[PARK_PLAN] ? buildPark(root) : buildParkPlan(root, PARK_PLANS[PARK_PLAN]);
    }
  }

  // ===================================================================
  // Sky, daylight and weather effects
  // ===================================================================
  const cA = new THREE.Color(), cB = new THREE.Color(), GREY = new THREE.Color('#9aa4ad');
  // Returns sky color and light levels for an hour (0-24) and a weather type
  function daylight(hour, w) {
    const K = D.DAYLIGHT;
    let i = 0;
    while (i < K.length - 2 && hour >= K[i + 1][0]) i++;
    const a = K[i], b = K[i + 1];
    const t = clamp((hour - a[0]) / (b[0] - a[0] || 1), 0, 1);
    cA.set(a[1]); cB.set(b[1]);
    const sky = cA.clone().lerp(cB, t);
    let hemi = a[2] + (b[2] - a[2]) * t;
    let sunI = a[3] + (b[3] - a[3]) * t;
    const night = clamp((0.8 - hemi) / 0.42, 0, 1);
    const light = w ? w.light : 1;
    sky.lerp(GREY, clamp((1 - light) * 1.6, 0, 0.8) * (1 - night * 0.7));
    hemi *= 0.55 + 0.45 * light;
    sunI *= light;
    return { sky, hemi, sun: sunI, night };
  }

  function createWeatherFX(scene) {
    const N = 700;
    const rainMat = new THREE.MeshBasicMaterial({ color: 0xa9c7e8, transparent: true, opacity: 0.55, depthWrite: false });
    const rain = new THREE.InstancedMesh(geo(0.03, 0.45, 0.03), rainMat, N);
    const snow = new THREE.InstancedMesh(geo(0.08, 0.08, 0.08), new THREE.MeshBasicMaterial({ color: 0xffffff }), N);
    rain.count = 0; snow.count = 0;
    rain.frustumCulled = false; snow.frustumCulled = false;
    scene.add(rain, snow);
    const px = new Float32Array(N), py = new Float32Array(N), pz = new Float32Array(N), ph = new Float32Array(N);
    for (let i = 0; i < N; i++) { px[i] = rand(-14, 14); py[i] = rand(0, 12); pz[i] = rand(-14, 14); ph[i] = rand(0, 6); }
    const m4 = new THREE.Matrix4();
    let flash = 0, nextFlash = 6, t = 0;
    // hidden(x, z) -> true where precipitation should not show (inside the house)
    function update(dt, w, center, hidden) {
      t += dt;
      const kind = w.precip, count = kind ? w.amount : 0;
      const mesh = kind === 'snow' ? snow : rain, other = kind === 'snow' ? rain : snow;
      other.count = 0;
      mesh.count = count;
      if (count) {
        const sp = kind === 'snow' ? 1.4 : 14;
        for (let i = 0; i < count; i++) {
          py[i] -= sp * dt;
          if (py[i] < 0) { py[i] = rand(8, 12); px[i] = rand(-14, 14); pz[i] = rand(-14, 14); }
          const x = center.x + px[i] + (kind === 'snow' ? Math.sin(t + ph[i]) * 0.3 : 0), z = center.z + pz[i];
          m4.makeTranslation(x, hidden(x, z) ? -50 : py[i], z);
          mesh.setMatrixAt(i, m4);
        }
        mesh.instanceMatrix.needsUpdate = true;
      }
      if (w.lightning) {
        nextFlash -= dt;
        if (nextFlash <= 0) { flash = 0.18; nextFlash = rand(6, 16); }
      }
      if (flash > 0) { flash -= dt; return 1; }
      return 0;
    }
    return { update };
  }

  // ===================================================================
  // UI icons (drawn, not emoji) and model thumbnails for menus
  // ===================================================================
  // Line icons on a 24 grid. They use currentColor, so CSS decides the color.
  const ICON_PATHS = {
    door: '<path d="M6 21V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17M4 21h16"/><circle cx="14.5" cy="12.5" r=".9" fill="currentColor"/>',
    turn: '<path d="M20 12a8 8 0 1 1-2.6-5.9"/><path d="M20 4v5h-5"/>',
    stairs: '<path d="M4 20h4v-4h4v-4h4V8h4V4"/><path d="M4 20V16"/>',
    wall: '<rect x="3" y="5" width="18" height="14" rx="1"/><path d="M3 12h18M9 5v7M15 12v7"/>',
    fish: '<path d="M3 12c3-5 9-6 13-2l5-3v10l-5-3c-4 4-10 3-13-2z"/><circle cx="8" cy="11" r=".8" fill="currentColor"/>',
    net: '<circle cx="9" cy="9" r="6"/><path d="M5 6l8 6M6 13l7-7M13.5 13.5L21 21"/>',
    disc: '<ellipse cx="12" cy="12" rx="9" ry="4"/><path d="M5 11c2 1 12 1 14 0"/>',
    oven: '<rect x="3" y="4" width="18" height="16" rx="2"/><rect x="6" y="10" width="12" height="7" rx="1"/><path d="M7 7h1M11 7h1M15 7h2"/>',
    museum: '<path d="M3 9l9-5 9 5M5 9v9M9.5 9v9M14.5 9v9M19 9v9M3 20h18"/>',
    stall: '<path d="M3 9l2-5h14l2 5M3 9h18v2a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0zM5 13v7h14v-7"/>',
    paper: '<rect x="4" y="3" width="14" height="18" rx="1"/><path d="M18 7h2v12a2 2 0 0 1-2 2M7 7h8M7 11h8M7 15h5"/>',
    snowman: '<circle cx="12" cy="7" r="3"/><circle cx="12" cy="16" r="5"/><path d="M9 3h6"/>',
    bug: '<ellipse cx="12" cy="14" rx="5" ry="6"/><path d="M12 8V20M7 11l-3-2M17 11l3-2M7 16H4M17 16h3M10 7l-1-3M14 7l1-3"/>',
    bowl: '<path d="M3.5 11h17a8.5 7 0 0 1-17 0z"/><path d="M7.5 20h9"/><path d="M8 8.2c1.6-1.6 3.1-1.6 4-.2.9-1.4 2.4-1.4 4 .2"/>',
    ball: '<circle cx="12" cy="12" r="8.5"/><path d="M4.6 8.3c3.4 1.7 4.6 5 3.9 11.4M19.4 15.7c-3.4-1.7-4.6-5-3.9-11.4"/>',
    walk: '<path d="M5 20c1.5-4 4-5 6-5s3.5-1.5 4-4"/><circle cx="17" cy="6.5" r="2.5"/><path d="M8 20h.01M12 20h.01M16 20h.01"/>',
    menu: '<rect x="4" y="4" width="6.5" height="6.5" rx="2"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="2"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="2"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="3.25"/>',
    cap: '<path d="M2.5 9.5 12 5l9.5 4.5L12 14z"/><path d="M6.5 11.5v4.2c3.2 2.3 7.8 2.3 11 0v-4.2"/><path d="M21.5 9.5v5"/>',
    leash: '<circle cx="7" cy="17" r="3.5"/><path d="M9.5 14.5 18 6"/><path d="M15 4.5h4.5V9"/>',
    unleash: '<circle cx="7" cy="17" r="3.5"/><path d="M9.5 14.5l2.5-2.5M14.5 9.5 18 6"/><path d="M15 4.5h4.5V9"/><path d="M11 7l2 2M13 11l2 2" opacity=".6"/>',
    home: '<path d="M4 11 12 4l8 7"/><path d="M6 9.5V20h12V9.5"/><path d="M10 20v-5h4v5"/>',
    shop: '<path d="M5 8h14l-1.2 11.2a1 1 0 0 1-1 .8H7.2a1 1 0 0 1-1-.8z"/><path d="M9 10V7a3 3 0 0 1 6 0v3"/>',
    brush: '<path d="M14.5 4.5l5 5-7.5 7.5-5-5z"/><path d="M7 12l-2.6 2.6a2.5 2.5 0 0 0 0 3.5l1.5 1.5c.9.9 2.3.6 2.8-.6L9.5 17"/><path d="M12 7l5 5"/>',
    bag: '<path d="M6 8h12a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/><path d="M5 13h14"/><path d="M11 13v2h2v-2"/>',
    book: '<path d="M5 4.5h11a2 2 0 0 1 2 2V20H7a2 2 0 0 1-2-2z"/><path d="M5 18a2 2 0 0 1 2-2h11"/><path d="M9 8.5h5"/>',
    list: '<rect x="4.5" y="3.5" width="15" height="17" rx="2.5"/><path d="M8 9l1.5 1.5L12 8M8 15l1.5 1.5L12 14M14.5 9.5h2M14.5 15.5h2"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M12 3v2.2M12 18.8V21M3 12h2.2M18.8 12H21M5.6 5.6l1.6 1.6M16.8 16.8l1.6 1.6M5.6 18.4l1.6-1.6M16.8 7.2l1.6-1.6"/>',
    x: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.8v2M12 19.2v2M2.8 12h2M19.2 12h2M5.5 5.5l1.4 1.4M17.1 17.1l1.4 1.4M5.5 18.5l1.4-1.4M17.1 6.9l1.4-1.4"/>',
    moon: '<path d="M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5z"/>',
    cloud: '<path d="M7 18h10.5a4 4 0 0 0 .4-8A5.5 5.5 0 0 0 7.3 9.5 4.3 4.3 0 0 0 7 18z"/>',
    rain: '<path d="M7 14.5h10.5a3.6 3.6 0 0 0 .4-7.2A5 5 0 0 0 7.3 7 3.8 3.8 0 0 0 7 14.5z"/><path d="M9 17.5l-1 2.5M13 17.5l-1 2.5M17 17.5l-1 2.5"/>',
    snow: '<path d="M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9"/><path d="M9.5 4.5 12 6.5l2.5-2M9.5 19.5 12 17.5l2.5 2"/>',
    fog: '<path d="M4 9h16M6 13h12M4 17h16"/>',
    storm: '<path d="M7 14h10.5a3.6 3.6 0 0 0 .4-7.2A5 5 0 0 0 7.3 6.5 3.8 3.8 0 0 0 7 14z"/><path d="M12.5 15l-2 3.5h3l-2 3.5"/>',
    calm: '<path d="M12 4l1.6 4.4L18 10l-4.4 1.6L12 16l-1.6-4.4L6 10l4.4-1.6z"/><path d="M18.5 15.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z"/>',
    comfort: '<path d="M4 11 12 4l8 7"/><path d="M6 9.5V20h12V9.5"/><path d="M12 17.5l-2.4-2.3a1.5 1.5 0 0 1 2.4-1.8 1.5 1.5 0 0 1 2.4 1.8z"/>',
    map: '<path d="M4 6.5 9 4.5l6 2 5-2v13l-5 2-6-2-5 2z"/><path d="M9 4.5v13M15 6.5v13"/>',
    lock: '<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    rotate: '<path d="M19 12a7 7 0 1 1-2.1-5"/><path d="M17.5 3.5v4h-4"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    food: '<path d="M14.5 4.5a5 5 0 0 1 5 5c0 3-2.5 4.5-5 4.5-.8 0-1.4.3-2 .8l-3.6 3.6"/><path d="M7.5 20.5a1.6 1.6 0 1 1-2-2 1.6 1.6 0 1 1 2-2"/><path d="M14.5 4.5a5 5 0 0 0-5 5c0 .8-.3 1.4-.8 2"/>',
    drop: '<path d="M12 3.5c3.3 4.2 5.5 7.2 5.5 10a5.5 5.5 0 0 1-11 0c0-2.8 2.2-5.8 5.5-10z"/>',
    bolt: '<path d="M13 3 5.5 13.5H12L11 21l7.5-10.5H12z"/>',
    heart: '<path d="M12 19.5s-7.5-4.6-7.5-10A4 4 0 0 1 12 7.2a4 4 0 0 1 7.5 2.3c0 5.4-7.5 10-7.5 10z"/>',
    bubbles: '<circle cx="9" cy="14" r="4.5"/><circle cx="16.5" cy="8" r="3"/><circle cx="17" cy="16.5" r="1.8"/>',
    towel: '<path d="M5 5h11a3 3 0 0 1 3 3v11H8a3 3 0 0 1-3-3z"/><path d="M5 9h14M9 13h6"/>',
    bath: '<path d="M3.5 12h17v2a5 5 0 0 1-5 5h-7a5 5 0 0 1-5-5z"/><path d="M6 12V6a2 2 0 0 1 3.8-.9"/><path d="M7 19l-1 2M17 19l1 2"/>',
    treat: '<path d="M7.5 9.5a2.2 2.2 0 1 1 1-3.6 2.2 2.2 0 1 1 3.4 2.4l3.7 3.7a2.2 2.2 0 1 1 2.4 3.4 2.2 2.2 0 1 1-3.6 1L9.6 11.6"/>',
    hat: '<path d="M4 17h16"/><path d="M7 17l1.5-9a3.6 3.6 0 0 1 7 0L17 17"/><path d="M8 13h8"/>',
    gift: '<rect x="4" y="9" width="16" height="11" rx="2"/><path d="M4 13h16M12 9v11"/><path d="M12 9c-1.5-3.5-5.5-3.5-5-1 .3 1.3 3 1 5 1zM12 9c1.5-3.5 5.5-3.5 5-1-.3 1.3-3 1-5 1z"/>',
    pin: '<path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
    hand: '<path d="M8 12V6.5a1.5 1.5 0 0 1 3 0V11V5a1.5 1.5 0 0 1 3 0v6V6.5a1.5 1.5 0 0 1 3 0v7.5a6.5 6.5 0 0 1-6.5 6.5c-2.4 0-3.8-1-5.2-2.8L3.6 15a1.5 1.5 0 0 1 2.3-1.9L8 15"/>',
    tap: '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="7.5" opacity=".45"/>',
    hold: '<circle cx="12" cy="12" r="4.2" fill="currentColor"/><circle cx="12" cy="12" r="8" opacity=".45"/>',
    press: '<circle cx="12" cy="12" r="4.2" fill="currentColor"/><path d="M12 3.5a8.5 8.5 0 1 1-8.5 8.5"/>',
    up: '<path d="M12 19.5V5M6 10.5 12 4.5l6 6"/>',
    arch: '<path d="M3.5 19C5 8 19 8 20.5 19"/><path d="M17.2 17.2l3.3 1.8.9-3.6"/>',
    dip: '<path d="M3.5 5C5 16 19 16 20.5 5"/><path d="M17.3 6.6l3.2-1.6 1 3.5"/>',
    zigzag: '<path d="M3 15l4.5-6 4.5 6 4.5-6 4.5 6"/>',
    lshape: '<path d="M7 3.5V17h12.5"/><path d="M16.5 14l3 3-3 3"/>',
    down: '<path d="M12 4.5V19M6 13.5l6 6 6-6"/>',
    left: '<path d="M19.5 12H5M10.5 6 4.5 12l6 6"/>',
    right: '<path d="M4.5 12H19M13.5 6l6 6-6 6"/>',
    circle: '<path d="M19.5 12A7.5 7.5 0 1 1 15 5.1"/><path d="M15.5 2.5l-.3 2.9 2.9.4"/>',
    echo: '<path d="M5 9.5v5h3l4 3.5v-12L8 9.5z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>',
    sled: '<path d="M4 13.5h13"/><path d="M3 17h15.5a2.5 2.5 0 0 0 2.5-2.5"/><path d="M7 13.5V17M14 13.5V17"/><path d="M8 13.5l2-6h4"/>',
    ferris: '<circle cx="12" cy="10" r="6.5"/><path d="M12 3.5v13M5.5 10h13M7.4 5.4l9.2 9.2M16.6 5.4l-9.2 9.2"/><path d="M8 21l4-4.5 4 4.5"/>',
    portal: '<path d="M12 12.5a1.5 1.5 0 1 0-1.5-1.5 4 4 0 1 0 4-4 6.5 6.5 0 1 0 6.5 6.5"/>',
    rocket: '<path d="M12 3c3 2.2 4.5 5.6 4 10.5h-8C7.5 8.6 9 5.2 12 3z"/><circle cx="12" cy="9" r="1.6"/><path d="M8.2 11.5 5.5 15v2.5l3-1.5M15.8 11.5l2.7 3.5v2.5l-3-1.5M10.5 17.5l1.5 3 1.5-3"/>',
    paw: '<ellipse cx="12" cy="15.5" rx="4.2" ry="3.6" fill="currentColor" stroke="none"/><ellipse cx="6.3" cy="10.8" rx="1.9" ry="2.4" fill="currentColor" stroke="none"/><ellipse cx="17.7" cy="10.8" rx="1.9" ry="2.4" fill="currentColor" stroke="none"/><ellipse cx="9.4" cy="6.6" rx="1.9" ry="2.5" fill="currentColor" stroke="none"/><ellipse cx="14.6" cy="6.6" rx="1.9" ry="2.5" fill="currentColor" stroke="none"/>',
    star: '<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.8l-5.2 2.8 1-5.8-4.3-4.1 5.9-.8z"/>',
    sparkle: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/>',
    chat: '<path d="M4.5 6.5a2 2 0 0 1 2-2h11a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2H11l-4 3.5v-3.5H6.5a2 2 0 0 1-2-2z"/><path d="M8.5 9.5h7M8.5 12.5h4.5"/>',
    share: '<path d="M12 3.5V15M7.5 8 12 3.5 16.5 8"/><path d="M6 12H5v8h14v-8h-1"/>',
    copy: '<rect x="8" y="8" width="11.5" height="11.5" rx="2.5"/><path d="M5 15.5V6.5A2 2 0 0 1 7 4.5h8.5"/>',
    save: '<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5"/><path d="M5 19.5h14"/>',
    upload: '<path d="M12 15V4M7.5 8.5 12 4l4.5 4.5"/><path d="M5 19.5h14"/>',
    undo: '<path d="M9 7.5 4.5 12 9 16.5"/><path d="M4.5 12H15a4.5 4.5 0 0 1 0 9h-2"/>',
    sprout: '<path d="M12 20v-8"/><path d="M12 12c0-4 2.5-6.5 7-6.5 0 4.5-2.5 6.5-7 6.5zM12 14.5C12 11 10 9 6 9c0 3.5 2 5.5 6 5.5z"/>',
    pot: '<path d="M4 9.5h16"/><path d="M5.5 9.5 7 18.5a2 2 0 0 0 2 1.5h6a2 2 0 0 0 2-1.5l1.5-9"/><path d="M9 6.5c0-1.5 1.5-1.5 1.5-3M13.5 6.5c0-1.5 1.5-1.5 1.5-3"/>',
    question: '<path d="M9 9a3 3 0 1 1 4 2.8c-.7.3-1 .9-1 1.7v.5"/><path d="M12 18h.01"/>',
    crane: '<path d="M5 20V5h12"/><path d="M5 8l4-3M15 5v5"/><rect x="13" y="10" width="4" height="3" rx=".5"/><path d="M3 20h6"/>',
    call: '<path d="M4 10v4h3l7 4.5V5.5L7 10z"/><path d="M17 9.5a3.5 3.5 0 0 1 0 5"/><path d="M19.5 7a7 7 0 0 1 0 10"/>',
    flag: '<path d="M6 21V4"/><path d="M6 4.5h11l-2.5 4 2.5 4H6"/>',
    lamp: '<path d="M8 3.5h8l-1.5 7h-5z"/><path d="M12 10.5v3"/><path d="M8.5 20.5h7M12 13.5v7"/><path d="M5 6l-1.5-1M19 6l1.5-1M5 10H3M21 10h-2"/>',
    wave: '<path d="M3 9c2.2-2 4.3-2 6.5 0s4.3 2 6.5 0 4-2 5 0"/><path d="M3 15c2.2-2 4.3-2 6.5 0s4.3 2 6.5 0 4-2 5 0"/>',
    dot: '<circle cx="12" cy="12" r="5.5" fill="currentColor" stroke="none"/>',
    search: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.6-4.6"/>',
    person: '<circle cx="12" cy="7.5" r="3.5"/><path d="M5 20.5c.6-4.2 3.3-6.5 7-6.5s6.4 2.3 7 6.5"/>',
    camera: '<path d="M4 8.5h3.2l1.6-2.5h6.4l1.6 2.5H20a1 1 0 0 1 1 1V18a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9.5a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.2" r="3.4"/>',
    note: '<path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>',
    expand: '<path d="M14 4h6v6M10 20H4v-6M20 4l-6.5 6.5M4 20l6.5-6.5"/>',
    seat: '<path d="M4 12.5h16"/><path d="M5 12.5V7.5h14v5"/><path d="M6 12.5V19M18 12.5V19"/><path d="M5 16h14"/>',
    stone: '<ellipse cx="8" cy="15" rx="4" ry="1.8"/><path d="M13 13c2-1.5 4-1.5 5 0M15.5 9.5c1.5-1 3-1 3.8 0"/><path d="M3 19.5h18"/>',
    rake: '<path d="M16 3.5 8.5 14"/><path d="M4.5 12.5l5.5 4"/><path d="M5 12.8 3.5 15M7 14.2l-1.5 2.3M9 15.6l-1.5 2.3"/>',
    hide: '<path d="M3.5 12s3-5.5 8.5-5.5S20.5 12 20.5 12s-3 5.5-8.5 5.5S3.5 12 3.5 12z"/><path d="M4.5 4.5l15 15"/>',
    lead: '<circle cx="6" cy="18" r="2.2"/><path d="M8 16.5c3-3 4-7 9.5-9.5"/><path d="M14 5.5h4.5V10"/>',
    dog: '<path d="M6 8.5 4 4.5l4.2 1.6A7 7 0 0 1 12 5a7 7 0 0 1 3.8 1.1L20 4.5l-2 4a7 7 0 1 1-12 0z"/><path d="M9.5 11.5h.01M14.5 11.5h.01"/><path d="M11 15h2l-1 1.2z"/>',
  };
  function icon(name, cls) {
    if (name === 'coin') return `<svg class="i coin${cls ? ' ' + cls : ''}" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="#f6c443" stroke="#c98a12" stroke-width="1.6"/><circle cx="12" cy="12" r="5.6" fill="none" stroke="#e0a520" stroke-width="1.4"/><path d="M8.5 7.6a6 6 0 0 1 4-1.4" stroke="#fff6cf" stroke-width="1.5" fill="none" stroke-linecap="round"/></svg>`;
    if (name === 'ticket') return `<svg class="i ticket${cls ? ' ' + cls : ''}" viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 7.5a1 1 0 0 1 1-1h15a1 1 0 0 1 1 1v2.3a2.3 2.3 0 0 0 0 4.4v2.3a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1v-2.3a2.3 2.3 0 0 0 0-4.4z" fill="#ff7aa8" stroke="#c4416f" stroke-width="1.4"/><path d="M14.5 7v10" stroke="#fff" stroke-width="1.3" stroke-dasharray="1.6 1.6"/></svg>`;
    const p = ICON_PATHS[name] || ICON_PATHS.sparkle;
    return `<svg class="i${cls ? ' ' + cls : ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
  }

  // ----- model thumbnails: a tiny second renderer draws any model to an image -----
  const TS = 128;
  let TR = null;
  function thumbRig() {
    if (TR) return TR;
    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(1);
    renderer.setSize(TS, TS, false);
    renderer.setClearColor(0x000000, 0);
    const scene = new THREE.Scene();
    // newer three.js measures light in real units (times pi); keep the icons as bright as before
    const LX = THREE.NeutralToneMapping !== undefined ? Math.PI * 0.85 : 1;
    scene.add(new THREE.HemisphereLight(0xffffff, 0xa89a80, 0.82 * LX));
    const sun = new THREE.DirectionalLight(0xffffff, 0.62 * LX);
    sun.position.set(4, 9, 6);
    scene.add(sun);
    const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
    TR = { renderer, scene, cam, dark: new THREE.MeshBasicMaterial({ color: '#3a3157' }) };
    _box = new THREE.Box3();
    _b2 = new THREE.Box3();
    return TR;
  }
  let _box = null, _b2 = null;
  const _v = new V3();
  // fit an orthographic camera around objects, looking from dir
  function frame(objs, dir, pad) {
    const { cam } = TR;
    _box.makeEmpty();
    for (const o of objs) expandVisible(o, true);
    if (_box.isEmpty()) _box.set(new V3(-0.5, 0, -0.5), new V3(0.5, 1, 0.5));
    const c = _box.getCenter(new V3());
    cam.position.copy(c).addScaledVector(dir.clone().normalize(), 40);
    cam.up.set(0, 1, 0);
    cam.lookAt(c);
    cam.updateMatrixWorld(true);
    const inv = cam.matrixWorldInverse;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let i = 0; i < 8; i++) {
      _v.set(i & 1 ? _box.max.x : _box.min.x, i & 2 ? _box.max.y : _box.min.y, i & 4 ? _box.max.z : _box.min.z).applyMatrix4(inv);
      x0 = Math.min(x0, _v.x); x1 = Math.max(x1, _v.x); y0 = Math.min(y0, _v.y); y1 = Math.max(y1, _v.y);
    }
    const half = (Math.max(x1 - x0, y1 - y0) / 2) * (pad || 1.12);
    const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
    cam.left = mx - half; cam.right = mx + half; cam.top = my + half; cam.bottom = my - half;
    cam.near = 0.1; cam.far = 200;
    cam.updateProjectionMatrix();
  }
  function expandVisible(o, vis) {
    vis = vis && o.visible;
    if (!vis) return;
    if ((o.isMesh || o.isInstancedMesh) && o.geometry && !o.isSprite) {
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      _b2.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld);
      _box.union(_b2);
    }
    for (const c of o.children) expandVisible(c, vis);
  }
  const ISO = new V3(1, 0.95, 1.3);
  function snap(group, opts = {}) {
    const R = thumbRig();
    R.scene.add(group);
    R.scene.updateMatrixWorld(true);
    frame(opts.fit || [group], opts.dir || ISO, opts.pad);
    if (opts.hideFit) opts.hideFit.visible = false;
    R.scene.overrideMaterial = opts.silhouette ? R.dark : null;
    R.renderer.render(R.scene, R.cam);
    R.scene.overrideMaterial = null;
    R.scene.remove(group);
    return R.renderer.domElement.toDataURL('image/png');
  }

  // voxels from a picture: a fallback for things without their own model yet
  function voxelPicture(ch) {
    const N = 20;
    const c = document.createElement('canvas');
    c.width = c.height = N;
    const x = c.getContext('2d');
    x.font = `${N - 3}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillText(ch, N / 2, N / 2 + 1);
    const px = x.getImageData(0, 0, N, N).data;
    const g = new THREE.Group();
    const s = 0.05;
    const q = (v) => Math.min(255, Math.round(v / 24) * 24);
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const k = (j * N + i) * 4;
        if (px[k + 3] < 120) continue;
        const col = '#' + [px[k], px[k + 1], px[k + 2]].map((v) => q(v).toString(16).padStart(2, '0')).join('');
        box(g, s, s, s * 1.6, col, (i - N / 2) * s, (N / 2 - j) * s, 0);
      }
    }
    return g;
  }

  // ingredients
  const ING = {
    carrot(g) { [[0.16, 0.12, 0], [0.13, 0.12, 0.12], [0.1, 0.1, 0.23], [0.06, 0.08, 0.32]].forEach(([w, h, y]) => box(g, w, h, w, '#f57c00', 0, 0.38 - y, 0)); box(g, 0.05, 0.14, 0.05, '#43a047', -0.03, 0.5, 0); box(g, 0.05, 0.12, 0.05, '#66bb6a', 0.04, 0.48, 0.02); },
    apple(g) { box(g, 0.34, 0.3, 0.34, '#e53935', 0, 0.17, 0); box(g, 0.26, 0.06, 0.26, '#ef5350', 0, 0.34, 0); box(g, 0.04, 0.1, 0.04, '#6d4c41', 0, 0.42, 0); box(g, 0.1, 0.04, 0.06, '#66bb6a', 0.07, 0.42, 0); },
    egg(g) { box(g, 0.26, 0.24, 0.26, '#fff3e0', 0, 0.14, 0); box(g, 0.2, 0.1, 0.2, '#fff8ee', 0, 0.31, 0); box(g, 0.12, 0.05, 0.12, '#ffffff', 0, 0.38, 0); },
    cheese(g) { box(g, 0.42, 0.22, 0.3, '#ffca28', 0, 0.11, 0); box(g, 0.3, 0.06, 0.3, '#ffd54f', -0.06, 0.25, 0); for (const [x, y] of [[-0.1, 0.12], [0.1, 0.07]]) box(g, 0.06, 0.06, 0.02, '#e0a800', x, y, 0.15); },
    berries(g) { for (const [x, y, z] of [[0, 0.08, 0], [0.11, 0.08, 0.05], [-0.1, 0.08, 0.06], [0.03, 0.08, -0.11], [0.04, 0.18, 0.03]]) { box(g, 0.11, 0.11, 0.11, '#3949ab', x, y, z); box(g, 0.03, 0.02, 0.03, '#1a237e', x, y + 0.065, z); } },
    fish(g) { box(g, 0.42, 0.16, 0.1, '#64b5f6', 0, 0.12, 0); box(g, 0.3, 0.06, 0.1, '#e3f2fd', 0, 0.05, 0); box(g, 0.1, 0.2, 0.06, '#42a5f5', -0.25, 0.12, 0); box(g, 0.03, 0.03, 0.11, '#212121', 0.14, 0.15, 0); },
    honey(g) { box(g, 0.28, 0.28, 0.28, '#ffb300', 0, 0.14, 0); box(g, 0.3, 0.06, 0.3, '#8d6e63', 0, 0.31, 0); box(g, 0.16, 0.1, 0.02, '#fff8e1', 0, 0.14, 0.145); },
    pumpkin(g) { box(g, 0.4, 0.26, 0.4, '#fb8c00', 0, 0.13, 0); for (const x of [-0.1, 0.1]) box(g, 0.02, 0.24, 0.41, '#ef6c00', x, 0.13, 0); box(g, 0.05, 0.1, 0.05, '#6d4c41', 0, 0.3, 0); },
    pastry(g) { for (const [x, y, w] of [[-0.18, 0.06, 0.1], [-0.09, 0.09, 0.12], [0, 0.11, 0.14], [0.09, 0.09, 0.12], [0.18, 0.06, 0.1]]) box(g, 0.1, w, 0.16, '#d7a15e', x, y, Math.abs(x) * 0.4); box(g, 0.08, 0.03, 0.14, '#b9773a', 0, 0.18, 0); },
    mushroom(g) { box(g, 0.1, 0.18, 0.1, '#f5ecd9', 0, 0.09, 0); box(g, 0.32, 0.1, 0.32, '#e53935', 0, 0.22, 0); box(g, 0.2, 0.06, 0.2, '#ef5350', 0, 0.29, 0); for (const [x, z] of [[0.08, 0.16], [-0.1, 0.16], [0.16, -0.06]]) box(g, 0.05, 0.05, 0.02, '#ffffff', x, 0.23, z); },
  };
  // shampoo bottles: body color, cap color, label mark
  const SHAMPOO_LOOK = {
    gentle: ['#9ad0f5', '#ffffff'], mudbuster: ['#8d6e4f', '#ffd54f'], meadow: ['#8bc34a', '#ffffff'], lavender: ['#b39ddb', '#7e57c2'],
    citrus: ['#ffd54f', '#7cb342'], pine: ['#2e7d32', '#a5d6a7'], ocean: ['#4fc3f7', '#ffffff'], alpine: ['#f48fb1', '#ffffff'],
    cave: ['#8d8d8d', M.crystal], frostmelt: ['#ff8a65', '#ffffff'], sugar: ['#f8bbd0', '#81d4fa'], pixie: ['#e1bee7', M.gold], cosmic: ['#3f51b5', M.gold],
  };
  function bottle(g, [body, cap]) {
    box(g, 0.26, 0.36, 0.16, body, 0, 0.18, 0);
    box(g, 0.2, 0.06, 0.13, body, 0, 0.39, 0);
    box(g, 0.1, 0.1, 0.08, cap, 0, 0.47, 0);
    box(g, 0.06, 0.03, 0.04, cap, 0.07, 0.52, 0);
    box(g, 0.18, 0.14, 0.01, '#ffffff', 0, 0.18, 0.085);
    box(g, 0.08, 0.06, 0.012, typeof cap === 'string' ? cap : '#ffd54f', 0, 0.19, 0.09);
  }
  // treats: a plate, bowl or cup with the food on it
  const plate = (g, c = '#f5f5f5') => { box(g, 0.5, 0.04, 0.5, c, 0, 0.02, 0); box(g, 0.42, 0.02, 0.42, '#ffffff', 0, 0.05, 0); };
  const bowl = (g, c, fill) => { box(g, 0.44, 0.16, 0.44, c, 0, 0.08, 0); box(g, 0.36, 0.04, 0.36, fill, 0, 0.17, 0); };
  const cup = (g, c, fill) => { box(g, 0.26, 0.28, 0.26, c, 0, 0.14, 0); box(g, 0.2, 0.03, 0.2, fill, 0, 0.29, 0); box(g, 0.06, 0.14, 0.04, c, 0.16, 0.16, 0); };
  const DISH = {
    crunchies(g) { plate(g); for (const [x, z, r] of [[-0.1, 0, 0.3], [0.05, 0.08, -0.4], [0.08, -0.08, 0.9]]) { const m = box(g, 0.24, 0.05, 0.05, '#fb8c00', x, 0.08, z); m.rotation.y = r; } },
    pupcakes(g) { box(g, 0.26, 0.16, 0.26, '#90caf9', 0, 0.08, 0); box(g, 0.3, 0.1, 0.3, '#f8bbd0', 0, 0.21, 0); box(g, 0.18, 0.08, 0.18, '#f48fb1', 0, 0.3, 0); box(g, 0.06, 0.06, 0.06, '#e53935', 0, 0.37, 0); },
    gourmet(g) { bowl(g, '#e0e0e0', '#a1887f'); box(g, 0.1, 0.05, 0.1, '#66bb6a', 0.08, 0.2, 0.05); },
    omelette(g) { plate(g); box(g, 0.32, 0.06, 0.2, '#ffd54f', 0, 0.09, 0); box(g, 0.06, 0.02, 0.06, '#66bb6a', 0.05, 0.13, 0.03); },
    fishfeast(g) { plate(g); const f = new THREE.Group(); ING.fish(f); f.scale.setScalar(0.85); f.position.y = 0.04; g.add(f); },
    berryblast(g) { bowl(g, '#ffffff', '#5c6bc0'); for (const [x, z] of [[0.08, 0.06], [-0.07, -0.04]]) box(g, 0.07, 0.07, 0.07, '#283593', x, 0.21, z); },
    stew(g) { bowl(g, '#8d6e63', '#e67e22'); box(g, 0.08, 0.05, 0.08, '#f5ecd9', -0.06, 0.2, 0.04); box(g, 0.06, 0.05, 0.06, '#66bb6a', 0.08, 0.2, -0.05); },
    biscuits(g) { plate(g); for (const [x, z] of [[-0.08, 0.04], [0.08, -0.05]]) { const b = new THREE.Group(); box(b, 0.18, 0.05, 0.06, '#d7a15e'); for (const sx of [-0.09, 0.09]) for (const sz of [-0.035, 0.035]) box(b, 0.06, 0.05, 0.06, '#d7a15e', sx, 0, sz); b.position.set(x, 0.09, z); g.add(b); } },
    shroompie(g) { box(g, 0.44, 0.12, 0.44, '#d7a15e', 0, 0.06, 0); box(g, 0.38, 0.04, 0.38, '#c62828', 0, 0.14, 0); for (const [x, z] of [[0.08, 0.1], [-0.1, -0.06]]) box(g, 0.05, 0.02, 0.05, '#ffffff', x, 0.17, z); },
    berrypuff(g) { plate(g); box(g, 0.28, 0.14, 0.24, '#f3d29b', 0, 0.12, 0); box(g, 0.2, 0.05, 0.16, '#9575cd', 0, 0.21, 0); },
    puppuccino(g) { cup(g, '#ffffff', '#ffffff'); box(g, 0.16, 0.1, 0.16, '#ffffff', 0, 0.34, 0); box(g, 0.08, 0.06, 0.08, '#fafafa', 0, 0.41, 0); },
    pretzel(g) { for (const [x, y, w, h] of [[0, 0.3, 0.36, 0.06], [-0.16, 0.18, 0.06, 0.26], [0.16, 0.18, 0.06, 0.26], [0, 0.06, 0.3, 0.06], [-0.06, 0.18, 0.06, 0.2], [0.06, 0.18, 0.06, 0.2]]) box(g, w, h, 0.06, '#a1662f', x, y, 0); for (const [x, y] of [[0.1, 0.31], [-0.15, 0.25]]) box(g, 0.03, 0.02, 0.07, '#ffffff', x, y, 0); },
    trailmix(g) { bowl(g, '#a5d6a7', '#d7a15e'); for (const [x, z, c] of [[0.08, 0.05, '#6d4c41'], [-0.07, -0.05, '#e53935'], [-0.04, 0.08, '#fdd835'], [0.06, -0.08, '#8d6e63']]) box(g, 0.06, 0.05, 0.06, c, x, 0.2, z); },
    pupsicle(g) { box(g, 0.04, 0.16, 0.04, '#d7a15e', 0, 0.08, 0); box(g, 0.2, 0.3, 0.1, '#80deea', 0, 0.31, 0); box(g, 0.2, 0.1, 0.1, '#f48fb1', 0, 0.41, 0); },
    cheesebite(g) { plate(g); for (const [x, z] of [[-0.08, 0.04], [0.09, -0.04], [0, 0.1]]) box(g, 0.1, 0.1, 0.1, '#ffca28', x, 0.11, z); },
    rockbiscuit(g) { plate(g); box(g, 0.24, 0.08, 0.2, '#9e9e9e', 0, 0.1, 0); box(g, 0.08, 0.05, 0.08, M.crystal, 0.05, 0.16, 0.03); },
    broth(g) { cup(g, '#e8d5b7', '#c8a165'); box(g, 0.05, 0.03, 0.05, '#66bb6a', 0.03, 0.31, 0.02); },
    cottoncandy(g) { box(g, 0.04, 0.24, 0.04, '#ffffff', 0, 0.12, 0); box(g, 0.28, 0.24, 0.28, '#f8bbd0', 0, 0.36, 0); box(g, 0.2, 0.08, 0.2, '#f48fb1', 0.03, 0.5, 0.02); },
    stardrop(g) { const s = new THREE.Group(); for (const [x, y] of [[0, 0], [0, 0.12], [0, -0.12], [0.12, 0], [-0.12, 0], [0.09, -0.16], [-0.09, -0.16], [0.17, 0.05], [-0.17, 0.05], [0, 0.2]]) box(s, 0.1, 0.1, 0.08, M.gold, x, y, 0); s.position.y = 0.26; g.add(s); },
    mooncheese(g) { box(g, 0.42, 0.22, 0.3, '#fff59d', 0, 0.11, 0); for (const [x, y] of [[-0.1, 0.12], [0.1, 0.07], [0.02, 0.17]]) box(g, 0.07, 0.07, 0.02, '#e6d55c', x, y, 0.15); },
  };

  // little islands for each place (dark silhouettes for places not found yet)
  function island(g, top, side, n = 2.6) {
    box(g, n, 0.3, n, top, 0, -0.15, 0);
    box(g, n - 0.4, 0.3, n - 0.4, side, 0, -0.45, 0);
    box(g, n - 1.2, 0.25, n - 1.2, side, 0, -0.72, 0);
  }
  function tree(g, x, z, s = 1, leaf = '#5fa84a') {
    box(g, 0.18 * s, 0.6 * s, 0.18 * s, '#7a5232', x, 0.3 * s, z);
    box(g, 0.7 * s, 0.5 * s, 0.7 * s, leaf, x, 0.8 * s, z);
    box(g, 0.46 * s, 0.3 * s, 0.46 * s, leaf, x, 1.16 * s, z);
  }
  function pine(g, x, z, s = 1, snow) {
    box(g, 0.14 * s, 0.3 * s, 0.14 * s, '#6d4c33', x, 0.15 * s, z);
    [[0.7, 0.4], [0.5, 0.75], [0.3, 1.05]].forEach(([w, y]) => {
      box(g, w * s, 0.32 * s, w * s, '#2e6b3a', x, y * s, z);
      if (snow) box(g, w * s * 0.92, 0.05 * s, w * s * 0.92, '#ffffff', x, (y + 0.17) * s, z);
    });
  }
  function house(g, x, z, wall, roof, s = 1) {
    box(g, 0.8 * s, 0.7 * s, 0.7 * s, wall, x, 0.35 * s, z);
    box(g, 0.9 * s, 0.14 * s, 0.8 * s, roof, x, 0.77 * s, z);
    box(g, 0.66 * s, 0.14 * s, 0.8 * s, roof, x, 0.91 * s, z);
    box(g, 0.4 * s, 0.14 * s, 0.8 * s, roof, x, 1.05 * s, z);
    box(g, 0.2 * s, 0.34 * s, 0.02, '#6d4c41', x, 0.17 * s, z + 0.36 * s);
    box(g, 0.18 * s, 0.18 * s, 0.02, '#a9d8f5', x + 0.24 * s, 0.45 * s, z + 0.36 * s);
  }
  const LOC_ICON = {
    park(g) {
      island(g, '#8fcb6f', '#8d6e4f');
      box(g, 0.5, 0.02, 3, '#e8d9a8', 0.2, 0.01, 0);
      tree(g, -0.8, -0.7, 1.1); tree(g, 0.95, -0.9, 0.8, '#7cbf55');
      box(g, 0.9, 0.04, 0.7, M.water, -0.7, 0.03, 0.75);
      box(g, 0.6, 0.06, 0.2, '#a0522d', 0.95, 0.3, 0.6); box(g, 0.6, 0.2, 0.05, '#a0522d', 0.95, 0.42, 0.5);
      for (const x of [0.7, 1.2]) box(g, 0.05, 0.27, 0.05, '#555555', x, 0.14, 0.6);
    },
    oldtown(g) {
      island(g, '#bdb6aa', '#8d7f71');
      house(g, -0.7, -0.6, '#f3d9b1', '#c0504d'); house(g, 0.55, -0.75, '#cfe3f1', '#5c6bc0', 1.2);
      box(g, 0.06, 0.9, 0.06, '#424242', 0.8, 0.45, 0.8); box(g, 0.18, 0.16, 0.18, M.lamp, 0.8, 0.95, 0.8);
      box(g, 0.4, 0.3, 0.4, '#8d6e63', -0.6, 0.15, 0.8); box(g, 0.48, 0.06, 0.48, '#e57373', -0.6, 0.33, 0.8);
    },
    forest(g) {
      island(g, '#4f8a3c', '#6d4c33');
      pine(g, -0.8, -0.7, 1.3); pine(g, 0.6, -0.9, 1.05); pine(g, 0.9, 0.5, 0.85); pine(g, -0.5, 0.6, 0.75);
      box(g, 0.08, 0.12, 0.08, '#f5ecd9', 0.1, 0.06, 0.4); box(g, 0.22, 0.08, 0.22, '#e53935', 0.1, 0.16, 0.4);
    },
    beach(g) {
      island(g, '#f4dc9c', '#d8b56f');
      box(g, 1.3, 0.05, 3, M.sea, 0.85, 0.02, 0);
      box(g, 0.05, 1.1, 0.05, '#ffffff', -0.5, 0.55, -0.3);
      [[1.1, 1.08], [0.8, 1.18], [0.45, 1.26]].forEach(([w, y], k) => box(g, w, 0.1, w, k % 2 ? '#ffffff' : '#ef5350', -0.5, y, -0.3));
      box(g, 0.5, 0.06, 0.9, '#4fc3f7', -0.7, 0.03, 0.75);
      box(g, 0.2, 0.2, 0.2, '#ffffff', 0.2, 0.1, 0.9); box(g, 0.21, 0.07, 0.21, '#e53935', 0.2, 0.12, 0.9);
    },
    alpine(g) {
      island(g, '#9ccc65', '#7a6a55');
      [[2, 0.5], [1.5, 1], [1.05, 1.45], [0.6, 1.85]].forEach(([w, y], k) => box(g, w, 0.5, w, k > 2 ? '#ffffff' : k > 1 ? '#9e9e9e' : '#8a8a8a', -0.35, y - 0.25, -0.4));
      box(g, 0.66, 0.08, 0.66, '#ffffff', -0.35, 1.47, -0.4);
      house(g, 0.85, 0.75, '#a1663a', '#5d4037', 0.75);
    },
    caves(g) {
      island(g, '#6b6b72', '#4a4a50');
      box(g, 0.5, 1.2, 0.6, '#7a7a82', -1, 0.6, -0.4); box(g, 0.5, 1.2, 0.6, '#7a7a82', 0.3, 0.6, -0.4); box(g, 1.8, 0.45, 0.6, '#85858d', -0.35, 1.4, -0.4);
      box(g, 0.8, 1.0, 0.2, '#1d1b26', -0.35, 0.5, -0.65);
      for (const [x, z, h] of [[0.85, 0.6, 0.6], [1.05, 0.35, 0.4], [-0.9, 0.8, 0.45]]) box(g, 0.16, h, 0.16, M.crystal, x, h / 2, z);
    },
    snowy(g) {
      island(g, '#f5f9ff', '#b0bec5');
      pine(g, -0.9, -0.8, 1.2, true); pine(g, 0.9, -0.9, 0.9, true);
      box(g, 0.4, 0.36, 0.4, '#ffffff', 0.3, 0.18, 0.4); box(g, 0.3, 0.28, 0.3, '#ffffff', 0.3, 0.5, 0.4); box(g, 0.22, 0.22, 0.22, '#ffffff', 0.3, 0.75, 0.4);
      box(g, 0.05, 0.05, 0.16, '#ff7043', 0.3, 0.75, 0.55); box(g, 0.24, 0.06, 0.24, '#e53935', 0.3, 0.64, 0.4);
      box(g, 0.7, 0.4, 0.6, '#e3f2fd', -0.6, 0.2, 0.6); box(g, 0.5, 0.15, 0.4, '#e3f2fd', -0.6, 0.47, 0.6);
    },
    carnival(g) {
      island(g, '#7e6ca8', '#4e3f75');
      const w = pivot(g, -0.3, 1.25, -0.5);
      for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; box(w, 0.18, 0.18, 0.1, M.bulbs[k % 5], Math.cos(a) * 0.9, Math.sin(a) * 0.9, 0); }
      box(w, 1.8, 0.05, 0.05, '#e0e0e0'); box(w, 0.05, 1.8, 0.05, '#e0e0e0');
      for (const sx of [-0.4, 0.4]) { const l = box(g, 0.08, 1.4, 0.08, '#e0e0e0', -0.3 + sx * 0.6, 0.6, -0.5); l.rotation.z = -sx * 0.6; }
      for (let k = 0; k < 4; k++) box(g, 0.2, 0.6, 0.8, k % 2 ? '#ffffff' : '#e53935', 0.55 + k * 0.2, 0.3, 0.7);
      box(g, 0.9, 0.12, 0.9, '#e53935', 0.85, 0.66, 0.7); box(g, 0.5, 0.14, 0.5, '#ffffff', 0.85, 0.79, 0.7);
    },
    fairy(g) {
      island(g, '#a5d6a7', '#7b9e6b');
      box(g, 0.3, 0.9, 0.3, '#f5ecd9', -0.4, 0.45, -0.4); box(g, 1.3, 0.35, 1.3, '#ec407a', -0.4, 1.05, -0.4); box(g, 0.9, 0.2, 0.9, '#f06292', -0.4, 1.3, -0.4);
      for (const [x, z] of [[0.1, 0.1], [-0.8, -0.1], [-0.2, -0.95]]) box(g, 0.12, 0.04, 0.12, '#ffffff', -0.4 + x, 1.24, -0.4 + z);
      box(g, 0.24, 0.24, 0.24, M.orb, 0.8, 0.9, 0.5);
      for (const [x, z, c] of [[0.6, 0.9, '#fff176'], [1.0, 0.2, '#ce93d8'], [-0.9, 0.8, '#81d4fa']]) { box(g, 0.03, 0.14, 0.03, '#66bb6a', x, 0.07, z); box(g, 0.12, 0.08, 0.12, c, x, 0.17, z); }
    },
    grounds(g) {
      island(g, '#7cc35f', '#8d6e4f');
      for (const [x, z] of [[-0.7, 0.3], [0.7, -0.4]]) { box(g, 0.08, 0.5, 0.08, '#ffffff', x - 0.3, 0.25, z); box(g, 0.08, 0.5, 0.08, '#ffffff', x + 0.3, 0.25, z); box(g, 0.66, 0.06, 0.06, '#e53935', x, 0.4, z); }
      box(g, 0.5, 0.6, 0.5, '#fdd835', 0.2, 0.3, 0.8); box(g, 0.3, 0.2, 0.3, '#ffca28', 0.2, 0.7, 0.8);
      for (let k = 0; k < 5; k++) box(g, 0.06, 0.5, 0.06, k % 2 ? '#e53935' : '#ffffff', -0.9 + k * 0.2, 0.25, -0.9);
    },
    moon(g) {
      island(g, '#cfcfd6', '#8e8e98');
      for (const [x, z, w] of [[0.6, 0.6, 0.6], [-0.8, 0.9, 0.4], [0.9, -0.5, 0.35]]) box(g, w, 0.02, w, '#a7a7b0', x, 0.01, z);
      box(g, 0.4, 1.0, 0.4, '#ffffff', -0.5, 0.75, -0.4); box(g, 0.28, 0.25, 0.28, '#e53935', -0.5, 1.37, -0.4); box(g, 0.14, 0.14, 0.14, '#e53935', -0.5, 1.56, -0.4);
      box(g, 0.16, 0.16, 0.02, '#80d8ff', -0.5, 0.95, -0.19);
      for (const sx of [-1, 1]) box(g, 0.12, 0.4, 0.3, '#e53935', -0.5 + sx * 0.24, 0.3, -0.4);
      box(g, 0.2, 0.15, 0.2, M.fire2, -0.5, 0.15, -0.4);
    },
    room(g) {
      box(g, 2, 0.12, 2, '#d8b689', 0, -0.06, 0);
      box(g, 2, 1.1, 0.1, '#f3dfc1', 0, 0.55, -1); box(g, 0.1, 1.1, 2, '#ecd3ae', -1, 0.55, 0);
      box(g, 0.5, 0.36, 0.06, '#a9d8f5', 0.2, 0.7, -0.94);
      box(g, 0.8, 0.14, 0.6, '#7e57c2', -0.45, 0.07, -0.55); box(g, 0.66, 0.06, 0.46, '#ffffff', -0.45, 0.17, -0.55);
      box(g, 0.14, 0.9, 0.14, '#ffd54f', 0.7, 0.45, 0.6); box(g, 0.5, 0.06, 0.5, '#ffd54f', 0.7, 0.92, 0.6);
    },
  };

  // kind: item | toy | acc | dog | wall | floor | ing | shampoo | dish | loc | locx | pic
  const thumbCache = new Map();
  function thumbURL(kind, id) {
    const key = kind + ':' + id;
    if (thumbCache.has(key)) return thumbCache.get(key);
    let url = null;
    try { url = drawThumb(kind, id); } catch (e) { url = null; }
    thumbCache.set(key, url);
    return url;
  }
  const hasThumb = (kind, id) => thumbCache.has(kind + ':' + id);
  const dropThumb = (kind, id) => thumbCache.delete(kind + ':' + id);
  const addIcons = (o) => { for (const [k, v] of Object.entries(o || {})) if (!ICON_PATHS[k]) ICON_PATHS[k] = v; };
  function drawThumb(kind, id) {
    const g = new THREE.Group();
    switch (kind) {
      case 'item': g.add(buildItem(id)); return snap(g);
      case 'toy': { const t = buildToy(id); t.rotation.set(0.25, 0.5, 0); g.add(t); return snap(g, { pad: 1.06 }); }
      case 'acc': {
        // the accessory worn by a dog: hats framed on the head, collars on head and chest
        const dog = buildDog('retriever', 'golden');
        dog.root.traverse((o) => { if (o.isMesh && o.material === shadowMat) o.visible = false; });
        const parts = buildAccessory(id, dog);
        dog.root.rotation.y = 0.6;
        g.add(dog.root);
        const A = D.ACCESSORIES[id] || {};
        const fit = A.slot === 'body' ? [dog.root] : A.slot === 'neck' ? [dog.head, parts[1]] : [dog.head, ...parts];
        return snap(g, { fit, dir: new V3(0.25, 0.42, 1.3), pad: A.slot === 'body' ? 1.04 : 1.1 });
      }
      case 'dog': {
        const [b, c] = id.split('|');
        const dog = buildDog(b, c);
        dog.root.traverse((o) => { if (o.isMesh && o.material === shadowMat) o.visible = false; });
        dog.root.rotation.y = 0.5;
        g.add(dog.root);
        return snap(g, { dir: new V3(0.9, 0.6, 1.5), pad: 1.08 });
      }
      case 'wall': case 'floor': {
        const wid = kind === 'wall' ? id : D.DEFAULT_ROOM.wall, fid = kind === 'floor' ? id : D.DEFAULT_ROOM.floor;
        const fm = floorMaterial(fid);
        box(g, 2, 0.12, 2, fm, 0, -0.06, 0);
        box(g, 2, 1.3, 0.1, wallMaterial(wid, 2), 0, 0.65, -1);
        box(g, 0.1, 1.3, 2, wallMaterial(wid, 2), -1, 0.65, 0);
        return snap(g, { dir: new V3(1, 0.85, 1), pad: 1.04 });
      }
      case 'ing': (ING[id] || ING.apple)(g); return snap(g, { pad: 1.2 });
      case 'shampoo': bottle(g, SHAMPOO_LOOK[id] || SHAMPOO_LOOK.gentle); return snap(g, { pad: 1.2 });
      case 'dish': if (!DISH[id]) return null; DISH[id](g); return snap(g, { pad: 1.2 });
      case 'loc': case 'locx': (LOC_ICON[id] || LOC_ICON.park)(g); return snap(g, { dir: new V3(1, 0.8, 1.15), pad: 1.04, silhouette: kind === 'locx' });
      case 'me': case 'wear': case 'hairpick': {
        const o = JSON.parse(id);
        const p = buildPlayer(o.look);
        p.root.traverse((m) => { if (m.isMesh && m.material === shadowMat) m.visible = false; });
        g.add(p.root);
        const slot = o.slot;
        if (slot === 'back') p.root.rotation.y = Math.PI * 0.82;
        else p.root.rotation.y = 0.45;
        g.updateMatrixWorld(true);
        const lo = new THREE.Group(); g.add(lo);
        const band = { hat: [0.95, 1.75], face: [0.95, 1.45], hair: [0.9, 1.7], neck: [0.55, 1.2], top: [0.35, 1.25], bottom: [-0.02, 0.75], back: [0.2, 1.9] }[kind === 'hairpick' ? 'hair' : slot];
        if (band) { box(lo, 0.5, band[1] - band[0], 0.5, '#000000', 0, (band[0] + band[1]) / 2, 0).visible = false; }
        const fit = band ? [lo] : [p.root];
        if (band) lo.children[0].visible = true;
        const url = snap(g, { fit, dir: slot === 'back' ? new V3(0.3, 0.35, 1.3) : new V3(0.3, 0.3, 1.4), pad: band ? 1.25 : 1.06, hideFit: band ? lo.children[0] : null });
        return url;
      }
      case 'pic': { const v = voxelPicture(id); v.rotation.set(0.12, -0.42, 0); g.add(v); const url = snap(g, { dir: new V3(0, 0, 1), pad: 1.1 }); return url; }
      default: return null;
    }
  }

  return {
    mulberry32, geo, mat, box, pivot, blob, emojiTexture, emojiSprite, textSprite, setSpriteText, M,
    buildItem, setCustom, dropThumb, addIcons, buildToy, buildDog, buildBench, buildPrints, buildPatch, buildPile, buildTool, buildDuck, buildBottle, buildBed, buildPlant, coatOf, buildSnowman, buildCatchable, portraitURL, personPortraitURL, buildPlayer, huntItem, eventProp, buildAccessory, gardenFloorMaterial, buildHole,
    wallMaterial, floorMaterial, swatchURL, buildPark, daylight, createWeatherFX,
    parkPlan: PARK_PLAN, parkMeet: PARK_PLANS[PARK_PLAN] ? PARK_PLANS[PARK_PLAN].meet : null, townPlan: TOWN_PLAN, townMeet: TOWN_PLANS[TOWN_PLAN] ? TOWN_PLANS[TOWN_PLAN].meet : null,
    buildLocation, buildCritter, dirtMaterial,
    icon, thumbURL, hasThumb, scentFX, setScentGold,
    NEWLOOK, SKY, buildSkyDome, waterize, voxelize, boxBatch,
  };
})();
