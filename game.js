/* game.js — 3D tiny-planet game: scene, camera, input, effects, loop.
 * Depends on global THREE, Planet (world.js), Character (player.js).
 */
(function () {
  "use strict";
  const THREE = window.THREE;
  const { Planet, Character, PLANET_R } = window;

  // -----------------------------------------------------------------
  // Renderer / scene / camera
  // -----------------------------------------------------------------
  const container = document.getElementById("scene-container");
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b1020);
  scene.fog = new THREE.Fog(0x0b1020, 60, 140);

  const camera = new THREE.PerspectiveCamera(
    55,
    window.innerWidth / window.innerHeight,
    0.1,
    500
  );

  // -----------------------------------------------------------------
  // Lights
  // -----------------------------------------------------------------
  const sun = new THREE.DirectionalLight(0xfff2d8, 1.4);
  sun.position.set(30, 40, 20);
  scene.add(sun);

  const ambient = new THREE.AmbientLight(0x8899bb, 0.55);
  scene.add(ambient);

  const hemi = new THREE.HemisphereLight(0xbfd9ff, 0x2a3550, 0.5);
  scene.add(hemi);

  // -----------------------------------------------------------------
  // Starfield
  // -----------------------------------------------------------------
  function buildStars() {
    const n = 1200;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const u = Math.random() * 2 - 1;
      const t = Math.random() * Math.PI * 2;
      const s = Math.sqrt(1 - u * u);
      const r = 200 + Math.random() * 100;
      pos[i * 3] = s * Math.cos(t) * r;
      pos[i * 3 + 1] = u * r;
      pos[i * 3 + 2] = s * Math.sin(t) * r;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({ color: 0xffffff, size: 1.2, sizeAttenuation: false, transparent: true, opacity: 0.8 });
    return new THREE.Points(geo, mat);
  }
  scene.add(buildStars());

  // -----------------------------------------------------------------
  // World + character
  // -----------------------------------------------------------------
  const planet = new Planet((Math.random() * 0xffffffff) >>> 0);
  scene.add(planet.group);

  // spawn on a land tile (find a point with actual elevation, not ocean)
  const spawnDir = planet.findLandDir();
  const character = new Character(planet, spawnDir);
  scene.add(character.group);

  // -----------------------------------------------------------------
  // Sound
  // -----------------------------------------------------------------
  const Sound = {
    ctx: null,
    ensure() {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) this.ctx = new AC();
      }
      if (this.ctx && this.ctx.state === "suspended") this.ctx.resume();
    },
    tone(freq, dur, type, vol, when = 0, slideTo = null) {
      if (!this.ctx) return;
      const t = this.ctx.currentTime + when;
      const o = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(freq, t);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(vol, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(gain).connect(this.ctx.destination);
      o.start(t);
      o.stop(t + dur + 0.05);
    },
    pickup() {
      this.ensure();
      this.tone(880, 0.12, "sine", 0.2);
      this.tone(1318, 0.16, "sine", 0.18, 0.06);
      this.tone(1760, 0.2, "sine", 0.12, 0.12);
    },
    step() {
      this.ensure();
      this.tone(120 + Math.random() * 30, 0.04, "triangle", 0.025);
    },
  };

  // -----------------------------------------------------------------
  // Particles
  // -----------------------------------------------------------------
  const bursts = [];
  function spawnBurst(pos, color) {
    const n = 20;
    const posArr = new Float32Array(n * 3);
    const vel = [];
    for (let i = 0; i < n; i++) {
      posArr[i * 3] = pos.x;
      posArr[i * 3 + 1] = pos.y;
      posArr[i * 3 + 2] = pos.z;
      const u = Math.random() * 2 - 1;
      const t = Math.random() * Math.PI * 2;
      const s = Math.sqrt(1 - u * u);
      const sp = 2 + Math.random() * 4;
      vel.push(new THREE.Vector3(s * Math.cos(t) * sp, u * sp + 2, s * Math.sin(t) * sp));
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(posArr, 3));
    const mat = new THREE.PointsMaterial({ color, size: 3, sizeAttenuation: false, transparent: true, opacity: 1 });
    const points = new THREE.Points(geo, mat);
    scene.add(points);
    bursts.push({ points, vel, life: 0.8, age: 0 });
  }

  function updateBursts(dt) {
    for (let i = bursts.length - 1; i >= 0; i--) {
      const b = bursts[i];
      b.age += dt;
      if (b.age >= b.life) {
        scene.remove(b.points);
        b.points.geometry.dispose();
        bursts.splice(i, 1);
        continue;
      }
      const p = b.points.geometry.attributes.position;
      for (let j = 0; j < b.vel.length; j++) {
        b.vel[j].y -= 6 * dt;
        p.array[j * 3] += b.vel[j].x * dt;
        p.array[j * 3 + 1] += b.vel[j].y * dt;
        p.array[j * 3 + 2] += b.vel[j].z * dt;
      }
      p.needsUpdate = true;
      b.points.material.opacity = 1 - b.age / b.life;
    }
  }

  // -----------------------------------------------------------------
  // Input
  // -----------------------------------------------------------------
  const input = { up: false, down: false, left: false, right: false };
  const keyMap = {
    ArrowUp: "up", KeyW: "up",
    ArrowDown: "down", KeyS: "down",
    ArrowLeft: "left", KeyA: "left",
    ArrowRight: "right", KeyD: "right",
  };
  window.addEventListener("keydown", (e) => {
    const a = keyMap[e.code];
    if (a) { input[a] = true; e.preventDefault(); Sound.ensure(); }
  });
  window.addEventListener("keyup", (e) => {
    const a = keyMap[e.code];
    if (a) { input[a] = false; e.preventDefault(); }
  });

  document.querySelectorAll(".tc-btn").forEach((btn) => {
    const dir = btn.dataset.dir;
    const on = (e) => { input[dir] = true; e.preventDefault(); Sound.ensure(); };
    const off = (e) => { input[dir] = false; e.preventDefault(); };
    btn.addEventListener("pointerdown", on);
    btn.addEventListener("pointerup", off);
    btn.addEventListener("pointercancel", off);
    btn.addEventListener("pointerleave", off);
  });

  // -----------------------------------------------------------------
  // Game state
  // -----------------------------------------------------------------
  let score = 0;
  const totalGems = planet.gems.length;
  let started = false;
  let finished = false;
  let stepTimer = 0;

  const camState = { pos: new THREE.Vector3(), look: new THREE.Vector3(), init: false };

  function updateCamera(dt) {
    const up = character.dir.clone();
    const fwd = character.facing.clone();
    // remove radial from facing
    fwd.sub(up.clone().multiplyScalar(fwd.dot(up)));
    if (fwd.lengthSq() < 1e-8) fwd.set(0, 0, 1);
    fwd.normalize();

    const charPos = character.group.position;

    const desiredPos = charPos.clone()
      .addScaledVector(fwd, -6.5)
      .addScaledVector(up, 3.2);
    const desiredLook = charPos.clone().addScaledVector(up, 1.2);

    if (!camState.init) {
      camState.pos.copy(desiredPos);
      camState.look.copy(desiredLook);
      camState.init = true;
    }
    const lerp = 1 - Math.pow(0.0001, dt);
    camState.pos.lerp(desiredPos, lerp);
    camState.look.lerp(desiredLook, lerp);

    camera.position.copy(camState.pos);
    camera.up.copy(up);
    camera.lookAt(camState.look);
  }

  // -----------------------------------------------------------------
  // Gem pickup
  // -----------------------------------------------------------------
  function checkGems() {
    const cp = character.group.position;
    for (const gem of planet.gems) {
      if (gem.taken) continue;
      if (cp.distanceTo(gem.mesh.position) < 1.4) {
        gem.taken = true;
        gem.mesh.visible = false;
        score++;
        Sound.pickup();
        spawnBurst(gem.mesh.position, 0x7bd4ff);
        updateHud();
        if (score >= totalGems) finishGame();
      }
    }
  }

  function finishGame() {
    finished = true;
    const card = document.querySelector("#overlay-card");
    card.querySelector("h1").textContent = "You did it!";
    card.querySelector("p").textContent = `You gathered all ${totalGems} gems!`;
    const btn = document.getElementById("play-btn");
    btn.textContent = "Play again";
    btn.onclick = () => window.location.reload();
    document.getElementById("overlay").classList.remove("hidden");
  }

  // -----------------------------------------------------------------
  // Loop
  // -----------------------------------------------------------------
  let last = performance.now();
  function loop(now) {
    let dt = (now - last) / 1000;
    last = now;
    dt = Math.min(dt, 0.05);

    if (started && !finished) {
      character.update(dt, input);
      checkGems();
      if (character.moving) {
        stepTimer += dt;
        if (stepTimer > 0.3) { stepTimer = 0; Sound.step(); }
      }
    }

    updateBursts(dt);
    updateCamera(dt);

    // animate gems (spin + bob)
    const t = now / 1000;
    for (const gem of planet.gems) {
      if (gem.taken) continue;
      gem.mesh.rotation.y = t * 1.5 + gem.mesh.userData.phase;
    }
    // slow water swirl
    planet.water.rotation.y = t * 0.02;

    renderer.render(scene, camera);
    requestAnimationFrame(loop);
  }

  // -----------------------------------------------------------------
  // HUD / start
  // -----------------------------------------------------------------
  function updateHud() {
    document.getElementById("gem-count").textContent = score;
    document.getElementById("gem-total").textContent = totalGems;
  }

  const overlay = document.getElementById("overlay");
  function startGame() {
    Sound.ensure();
    started = true;
    overlay.classList.add("hidden");
  }
  document.getElementById("play-btn").addEventListener("click", startGame);
  if (new URLSearchParams(location.search).has("auto")) {
    startGame();
    overlay.style.display = "none";
  }

  window.addEventListener("resize", () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  updateHud();
  requestAnimationFrame(loop);
})();