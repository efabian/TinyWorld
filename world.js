/* world.js — 3D tiny-planet generation: terrain, water, decorations, gems.
 * Depends on the global THREE (loaded from three.min.js).
 */
(function (global) {
  "use strict";
  const THREE = global.THREE;

  // -----------------------------------------------------------------
  // Seeded RNG + 3D value noise
  // -----------------------------------------------------------------
  function makeRng(seed) {
    let s = seed >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function makeNoise3D(seed) {
    const perm = new Uint8Array(512);
    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;
    const rand = makeRng(seed);
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      const t = p[i]; p[i] = p[j]; p[j] = t;
    }
    for (let i = 0; i < 512; i++) perm[i] = p[i & 255];

    const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
    const lerp = (a, b, t) => a + t * (b - a);
    const val = (ix, iy, iz) => perm[(perm[(perm[ix & 255] + iy) & 255] + iz) & 255] / 255 * 2 - 1;

    return function (x, y, z) {
      const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z);
      x -= X; y -= Y; z -= Z;
      const u = fade(x), v = fade(y), w = fade(z);
      const n000 = val(X, Y, Z), n100 = val(X + 1, Y, Z);
      const n010 = val(X, Y + 1, Z), n110 = val(X + 1, Y + 1, Z);
      const n001 = val(X, Y, Z + 1), n101 = val(X + 1, Y, Z + 1);
      const n011 = val(X, Y + 1, Z + 1), n111 = val(X + 1, Y + 1, Z + 1);
      return lerp(
        lerp(lerp(n000, n100, u), lerp(n010, n110, u), v),
        lerp(lerp(n001, n101, u), lerp(n011, n111, u), v),
        w
      );
    };
  }

  function fractal3(noise, x, y, z, octaves) {
    let amp = 1, freq = 1, total = 0, max = 0;
    for (let i = 0; i < octaves; i++) {
      total += noise(x * freq, y * freq, z * freq) * amp;
      max += amp;
      amp *= 0.5;
      freq *= 2;
    }
    return total / max; // -1..1
  }

  // -----------------------------------------------------------------
  // Planet
  // -----------------------------------------------------------------
  const R_BASE = 10;     // base radius (= sea level)
  const AMP = 2.2;       // terrain amplitude (taller continents)
  const NOISE_FREQ = 2.2; // high enough that the unit sphere crosses many
                          // noise cells — at 0.22 the whole planet sampled
                          // one blob of noise (all-land or all-ocean planets)
  const BIAS = 0.30;     // positive bias → more land than water

  const UP = new THREE.Vector3(0, 1, 0);

  class Planet {
    constructor(seed) {
      this.seed = seed >>> 0;
      this.rng = makeRng(this.seed ^ 0x5f3759df);
      this.noise = makeNoise3D(this.seed);
      this.noise2 = makeNoise3D(this.seed ^ 0x9e3779b9);

      this.group = new THREE.Group();
      this.gems = [];      // {mesh, taken, phase}
      this._buildTerrain();
      this._buildWater();
      this._buildAtmosphere();
      this._placeDecorations();
      this._placeGems();
    }

    // height (offset from base radius) at a unit direction
    heightAt(dir) {
      const n = fractal3(this.noise, dir.x * NOISE_FREQ, dir.y * NOISE_FREQ, dir.z * NOISE_FREQ, 4);
      return n * AMP + BIAS;
    }

    radiusAt(dir) {
      return R_BASE + this.heightAt(dir);
    }

    isLand(dir) {
      return this.heightAt(dir) > 0.02;
    }

    // find a direction on land (for spawning), preferring a decent elevation
    findLandDir() {
      const dir = new THREE.Vector3();
      // sample random points until we find land with some elevation
      for (let i = 0; i < 200; i++) {
        const u = this.rng() * 2 - 1;
        const t = this.rng() * Math.PI * 2;
        const s = Math.sqrt(1 - u * u);
        dir.set(s * Math.cos(t), u, s * Math.sin(t));
        if (this.heightAt(dir) > 0.3) return dir; // prefer actual land, not beach
      }
      // fallback: any land
      for (let i = 0; i < 200; i++) {
        const u = this.rng() * 2 - 1;
        const t = this.rng() * Math.PI * 2;
        const s = Math.sqrt(1 - u * u);
        dir.set(s * Math.cos(t), u, s * Math.sin(t));
        if (this.isLand(dir)) return dir;
      }
      // ultimate fallback: +Y
      return new THREE.Vector3(0, 1, 0.001).normalize();
    }

    // -----------------------------------------------------------------
    _buildTerrain() {
      const geo = new THREE.SphereGeometry(1, 96, 96);
      const pos = geo.attributes.position;
      const colors = new Float32Array(pos.count * 3);
      const v = new THREE.Vector3();

      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).normalize();
        const h = this.heightAt(v);
        const r = R_BASE + h;
        pos.setXYZ(i, v.x * r, v.y * r, v.z * r);

        const c = this._colorForHeight(h);
        colors[i * 3] = c.r;
        colors[i * 3 + 1] = c.g;
        colors[i * 3 + 2] = c.b;
      }

      geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
      geo.computeVertexNormals();

      const mat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        flatShading: true,
        roughness: 0.95,
        metalness: 0,
      });

      this.terrain = new THREE.Mesh(geo, mat);
      this.group.add(this.terrain);
    }

    _colorForHeight(h) {
      const c = new THREE.Color();
      if (h < -0.6) c.set("#1d4e7a");           // deep water
      else if (h < -0.15) c.set("#2e6f9e");     // shallow water
      else if (h < 0.05) c.set("#e8d59a");       // beach / sand
      else if (h < 0.6) c.set("#5aa353");       // grass
      else if (h < 1.3) c.set("#6fb35e");        // meadow
      else if (h < 2.0) c.set("#8a8f98");        // rocky highland
      else c.set("#e8ecf2");                    // snow-capped peak
      // subtle per-vertex variation
      const j = (this.rng() - 0.5) * 0.04;
      c.offsetHSL(0, 0, j);
      return c;
    }

    _buildWater() {
      const geo = new THREE.SphereGeometry(R_BASE, 64, 64);
      const mat = new THREE.MeshPhongMaterial({
        color: 0x1f6fa8,
        transparent: true,
        opacity: 0.62,
        shininess: 90,
        flatShading: true,
      });
      this.water = new THREE.Mesh(geo, mat);
      this.group.add(this.water);
    }

    _buildAtmosphere() {
      // soft rim glow via a slightly larger back-side sphere
      const geo = new THREE.SphereGeometry(R_BASE * 1.06, 48, 48);
      const mat = new THREE.MeshBasicMaterial({
        color: 0x7bd4ff,
        transparent: true,
        opacity: 0.10,
        side: THREE.BackSide,
      });
      this.atmosphere = new THREE.Mesh(geo, mat);
      this.group.add(this.atmosphere);
    }

    // -----------------------------------------------------------------
    // Decoration helpers
    // -----------------------------------------------------------------
    _surfacePoint(dir, extra = 0) {
      const r = this.radiusAt(dir) + extra;
      return dir.clone().multiplyScalar(r);
    }

    _orient(mesh, dir) {
      mesh.quaternion.setFromUnitVectors(UP, dir);
    }

    _buildDecoration(type, dir) {
      const g = new THREE.Group();
      const rnd = this.rng;

      if (type === "tree") {
        const trunkH = 0.7 + rnd() * 0.4;
        const trunk = new THREE.Mesh(
          new THREE.CylinderGeometry(0.12, 0.16, trunkH, 6),
          new THREE.MeshStandardMaterial({ color: 0x7a5230, roughness: 1 })
        );
        trunk.position.y = trunkH / 2;
        g.add(trunk);

        const leafR = 0.55 + rnd() * 0.25;
        const leaf = new THREE.Mesh(
          new THREE.IcosahedronGeometry(leafR, 1),
          new THREE.MeshStandardMaterial({
            color: rnd() > 0.5 ? 0x3e8e41 : 0x357a38,
            roughness: 1,
            flatShading: true,
          })
        );
        leaf.position.y = trunkH + leafR * 0.6;
        g.add(leaf);
      } else if (type === "rock") {
        const s = 0.3 + rnd() * 0.3;
        const rock = new THREE.Mesh(
          new THREE.DodecahedronGeometry(s, 0),
          new THREE.MeshStandardMaterial({
            color: rnd() > 0.5 ? 0x8a8f98 : 0x7d8a94,
            roughness: 1,
            flatShading: true,
          })
        );
        rock.position.y = s * 0.5;
        rock.rotation.set(rnd() * Math.PI, rnd() * Math.PI, 0);
        g.add(rock);
      } else if (type === "flower") {
        const stem = new THREE.Mesh(
          new THREE.CylinderGeometry(0.03, 0.03, 0.3, 5),
          new THREE.MeshStandardMaterial({ color: 0x3c8a3c, roughness: 1 })
        );
        stem.position.y = 0.15;
        g.add(stem);
        const colors = [0xff6b81, 0xffd166, 0x7bd4ff, 0xc77dff, 0xff9e6b];
        const head = new THREE.Mesh(
          new THREE.IcosahedronGeometry(0.12, 0),
          new THREE.MeshStandardMaterial({ color: colors[Math.floor(rnd() * colors.length)] })
        );
        head.position.y = 0.32;
        g.add(head);
      } else if (type === "bush") {
        const bush = new THREE.Mesh(
          new THREE.IcosahedronGeometry(0.4, 1),
          new THREE.MeshStandardMaterial({ color: 0x2f7a3d, roughness: 1, flatShading: true })
        );
        bush.position.y = 0.25;
        g.add(bush);
      }

      return g;
    }

    _placeDecorations() {
      const rnd = this.rng;
      let placedTrees = 0, placedRocks = 0, placedFlowers = 0, placedBushes = 0;
      let attempts = 0;

      while (
        (placedTrees < 60 || placedRocks < 25 || placedFlowers < 40 || placedBushes < 20) &&
        attempts < 4000
      ) {
        attempts++;
        // random point on sphere
        const dir = this._randomDir();
        if (!this.isLand(dir)) continue;
        const h = this.heightAt(dir);
        if (h < 0.02) continue; // no decorations on beaches/sea

        let type = null;
        if (placedTrees < 60 && rnd() < 0.4) type = "tree";
        else if (placedRocks < 25 && rnd() < 0.3) type = "rock";
        else if (placedBushes < 20 && rnd() < 0.3) type = "bush";
        else if (placedFlowers < 40 && rnd() < 0.5) type = "flower";
        if (!type) continue;

        const g = this._buildDecoration(type, dir);
        g.position.copy(this._surfacePoint(dir, 0));
        this._orient(g, dir);
        this.group.add(g);

        if (type === "tree") placedTrees++;
        else if (type === "rock") placedRocks++;
        else if (type === "bush") placedBushes++;
        else placedFlowers++;
      }
    }

    _placeGems() {
      const rnd = this.rng;
      let placed = 0, attempts = 0;
      while (placed < 14 && attempts < 2000) {
        attempts++;
        const dir = this._randomDir();
        if (!this.isLand(dir)) continue;

        const gem = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.35, 0),
          new THREE.MeshPhongMaterial({
            color: 0x4fb3e8,
            emissive: 0x1a6fa0,
            shininess: 120,
            specular: 0xffffff,
            transparent: true,
            opacity: 0.95,
          })
        );
        // float a bit above the surface
        gem.position.copy(this._surfacePoint(dir, 0.6));
        this._orient(gem, dir);
        // spin around its own up axis over time (handled in game loop via userData)
        gem.userData.phase = rnd() * Math.PI * 2;
        gem.userData.taken = false;

        // glow sprite
        const glow = new THREE.PointLight(0x7bd4ff, 0.6, 4);
        gem.add(glow);

        this.group.add(gem);
        this.gems.push({ mesh: gem, taken: false });
        placed++;
      }
    }

    _randomDir() {
      // uniform point on sphere
      const u = this.rng() * 2 - 1;
      const t = this.rng() * Math.PI * 2;
      const s = Math.sqrt(1 - u * u);
      return new THREE.Vector3(s * Math.cos(t), u, s * Math.sin(t));
    }
  }

  global.Planet = Planet;
  global.PLANET_R = R_BASE;
})(window);