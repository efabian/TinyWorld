/* player.js — 3D character: model, movement on the sphere, animation.
 * Depends on the global THREE.
 */
(function (global) {
  "use strict";
  const THREE = global.THREE;

  const UP = new THREE.Vector3(0, 1, 0);

  class Character {
    constructor(planet, seedDir) {
      this.planet = planet;
      this.dir = seedDir.clone().normalize(); // "up" (radial)
      this.speed = 4.2;                     // world units / second
      this.walkPhase = 0;
      this.moving = false;
      this._v = new THREE.Vector3(); // scratch vector for movement math
      // Heading starts in the tangent plane at the spawn point. Keeping it
      // perpendicular to the radial `dir` is what makes the movement math
      // (see update) well-defined from the first frame.
      this.facing = new THREE.Vector3(0, 1, 0);
      if (Math.abs(this.dir.y) > 0.95) this.facing.set(1, 0, 0);
      this.facing.addScaledVector(this.dir, -this.facing.dot(this.dir)).normalize();

      this.group = new THREE.Group();
      this._build();
      this._syncToSurface();
    }

    // -----------------------------------------------------------------
    _build() {
      const g = this.group;
      const std = (color, extra) =>
        new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.9 }, extra || {}));

      // legs
      const legL = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.5, 0.24), std(0x3d5a80));
      legL.position.set(-0.16, 0.25, 0);
      const legR = legL.clone();
      legR.position.x = 0.16;
      g.add(legL, legR);
      this.legL = legL; this.legR = legR;

      // shoes
      const shoeL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.12, 0.3), std(0x2b3a55));
      shoeL.position.set(-0.16, 0.06, 0.03);
      const shoeR = shoeL.clone();
      shoeR.position.x = 0.16;
      g.add(shoeL, shoeR);

      // torso
      const torso = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.7, 0.4), std(0xe76f51));
      torso.position.y = 0.85;
      g.add(torso);

      // arms
      const armL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.5, 0.18), std(0xd95d39));
      armL.position.set(-0.38, 0.9, 0);
      const armR = armL.clone();
      armR.position.x = 0.38;
      g.add(armL, armR);
      this.armL = armL; this.armR = armR;

      // head
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.45, 0.45), std(0xf2c9a0));
      head.position.y = 1.45;
      g.add(head);

      // hair
      const hair = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.2, 0.5), std(0x6b4a2f));
      hair.position.y = 1.68;
      g.add(hair);

      // eyes (on +Z face)
      const eyeMat = std(0x22283a);
      const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 0.02), eyeMat);
      eyeL.position.set(-0.12, 1.47, 0.23);
      const eyeR = eyeL.clone();
      eyeR.position.x = 0.12;
      g.add(eyeL, eyeR);
    }

    // -----------------------------------------------------------------
    // Movement (tank-style steering, like the classic 2D version):
    // left/right rotate the heading around the planet, up/down drive.
    // Deliberately NOT camera-relative: a camera that orbits behind the
    // character would feed back into movement directions and make the
    // character flip 180° when strafing sideways.
    // -----------------------------------------------------------------
    update(dt, input) {
      const TURN_RATE = 2.8; // rad/s pivoting speed

      const turn = (input.right ? 1 : 0) - (input.left ? 1 : 0);
      const throttle = (input.up ? 1 : 0) - (input.down ? 1 : 0);

      const moving = throttle !== 0;
      this.moving = moving;

      // Keep the heading exactly on the tangent plane (perpendicular to the
      // radial `dir`). Rotating it around `dir` preserves that; the projection
      // afterwards scrubs any float drift, so `dir` and `facing` can never
      // converge — otherwise the turn axis degenerates and movement direction
      // turns into noise (the character visibly zig-zags / flips 180°).
      if (turn !== 0) {
        this.facing.applyAxisAngle(this.dir, -turn * TURN_RATE * dt);
      }
      this.facing.addScaledVector(this.dir, -this.facing.dot(this.dir));
      if (this.facing.lengthSq() < 1e-10) this.facing.crossVectors(this.dir, UP);
      this.facing.normalize();

      if (moving) {
        // Slide across the surface by the arc angle theta: rotate the radial
        // axis toward the travel direction. `facing` is tangent, so this is a
        // pure sideways slide — always well-defined, no degenerate axis.
        // NOTE: `t` must be a scratch copy — mutating `this.dir` in place and
        // then re-reading it in the same chain would alias (dir ≡ facing bug).
        const theta = (this.speed * dt) / this.planet.radiusAt(this.dir);
        const t = this._v;
        t.copy(this.facing).multiplyScalar(Math.sin(theta) * throttle); // sin·travel
        this.dir.multiplyScalar(Math.cos(theta)).add(t).normalize();    // cos·dir + sin·travel
        this.walkPhase += dt * 12;
      }

      this._syncToSurface();
      this._animate(dt);
    }

    _syncToSurface() {
      const r = this.planet.radiusAt(this.dir);
      this.group.position.copy(this.dir).multiplyScalar(r);

      // orient: local +Y = up (dir), local +Z = facing
      const up = this.dir.clone();
      let fwd = this.facing.clone();
      // make facing perpendicular to up
      fwd.sub(up.clone().multiplyScalar(fwd.dot(up)));
      if (fwd.lengthSq() < 1e-8) fwd.set(0, 0, 1).sub(up.clone().multiplyScalar(up.z));
      fwd.normalize();
      const right = new THREE.Vector3().crossVectors(up, fwd).normalize();

      const m = new THREE.Matrix4().makeBasis(right, up, fwd);
      this.group.quaternion.setFromRotationMatrix(m);
    }

    _animate(dt) {
      const swing = this.moving ? Math.sin(this.walkPhase) : 0;
      this.legL.rotation.x = swing * 0.6;
      this.legR.rotation.x = -swing * 0.6;
      this.armL.rotation.x = -swing * 0.5;
      this.armR.rotation.x = swing * 0.5;

      // gentle idle bob
      const bob = this.moving ? 0 : Math.sin(performance.now() / 500) * 0.03;
      this.group.position.addScaledVector(this.dir, bob);
    }
  }

  global.Character = Character;
})(window);