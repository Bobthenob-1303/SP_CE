import { HOP } from './config';
import { clamp } from './helpers';

// ==========================================
// HOP ANIMATOR (Crossy Road style movement)
//
//   crouch  ->  hop  ->  land  ->  bounce back
//   squash      stretch   squash    spring settles
//
// It only holds numbers (position, height, squash), so the local player and the other
// player's avatar can both use it. Tunables are in config.js (HOP).
// ==========================================
export class HopAnimator {
  constructor(x = 0, z = 0) {
    this.x = x;
    this.z = z;
    this.lift = 0;             // height above the floor during a hop
    this.squash = 0;           // spring position: + squashed, - stretched
    this.velocity = 0;         // spring velocity
    this.hop = null;           // the hop in progress, or null when standing
    this.sinceLanding = Infinity;
    this.effect = 'squash';    // how moving looks: 'squash' (hop), 'fade' or 'fly'
    this.opacity = 1;          // 1 = solid, 0 = invisible (fade effect)
    this.fade = 0;             // how far the player has faded while moving: 0 = solid, 1 = gone
    this.tilt = 0;             // forward lean in radians (fly effect)
    this.flyLevel = 0;         // how high the flyer hovers right now
    this.flying = false;       // free movement: true while keys are held
    this.warp = null;          // a teleport arrival in progress (fade / fly), or null
  }

  // True while crouching, hopping or arriving from a teleport.
  get busy() { return this.hop !== null || this.warp !== null; }
  get scaleY() { return 1 - this.squash * HOP.shape.height; }
  get scaleXZ() { return 1 + this.squash * HOP.shape.width; }

  // Begins a hop to the cell (toX, toZ). `speed` is the player's move speed in cells per second.
  // Hopping again straight after a landing skips the wind-up, so held keys flow into each other.
  start(toX, toZ, speed) {
    this.hop = {
      fromX: this.x,
      fromZ: this.z,
      toX,
      toZ,
      seconds: clamp(1 / speed, HOP.hopSeconds.min, HOP.hopSeconds.max),
      progress: 0,
      crouchLeft: this.effect === 'squash' && this.sinceLanding > HOP.chainWindow ? HOP.crouchSeconds : 0,
      height: this.effect === 'squash' ? HOP.hopHeight : 0,
      kind: this.effect,
    };
  }

  // Teleports to (x, z) with the current move effect:
  //   squash: appears there and bounces on the spot, higher than a normal hop
  //   fade:   fades out here, then fades in there
  //   fly:    drops in from above and lands in a crouch (superhero landing)
  warpTo(x, z) {
    if (this.effect === 'fade') {
      this.hop = null;
      this.warp = { kind: 'fade', stage: 'out', t: 0, toX: x, toZ: z };
    } else if (this.effect === 'fly') {
      this.teleport(x, z);
      this.warp = { kind: 'fly', stage: 'fall', t: 0 };
      this.lift = HOP.fly.dropHeight;
    } else {
      this.bounce(x, z);
    }
  }

  bounce(x, z) {
    this.teleport(x, z);
    this.hop = {
      kind: 'squash',
      fromX: x, fromZ: z, toX: x, toZ: z,
      seconds: HOP.teleport.seconds,
      progress: 0,
      crouchLeft: 0,
      height: HOP.hopHeight * HOP.teleport.heightScale,
    };
  }

  // Jumps to a spot without animating (respawns, corrections, mode changes).
  teleport(x, z) {
    this.hop = null;
    this.warp = null;
    this.x = x;
    this.z = z;
    this.lift = 0;
    this.flyLevel = 0;
    this.opacity = 1;
    this.fade = 0;
  }

  // Free movement: follows the player's position every frame (no hops).
  track(x, z, moving) {
    this.hop = null;
    this.x = x;
    this.z = z;
    this.squash = 0;
    this.velocity = 0;
    this.flying = moving;
  }

  // Moves the hop forward by up to `seconds`. Returns the time left over after landing
  // (always 0 while still crouching / in the air), so the caller can chain the next hop.
  advance(seconds) {
    if (this.warp) return this.advanceWarp(seconds);
    const hop = this.hop;
    if (!hop) return seconds;
    let left = seconds;

    if (hop.crouchLeft > 0) {
      const used = Math.min(left, hop.crouchLeft);
      hop.crouchLeft -= used;
      left -= used;
      if (hop.crouchLeft > 0) return 0;
    }

    const used = Math.min(left, (1 - hop.progress) * hop.seconds);
    hop.progress += used / hop.seconds;
    left -= used;
    this.x = hop.fromX + (hop.toX - hop.fromX) * hop.progress;
    this.z = hop.fromZ + (hop.toZ - hop.fromZ) * hop.progress;
    if (hop.height > 0) this.lift = Math.sin(Math.PI * hop.progress) * hop.height;

    if (hop.progress >= 1 - 1e-9) this.land(hop);
    return hop.progress >= 1 - 1e-9 ? left : 0;
  }

  land(hop) {
    this.x = hop.toX;
    this.z = hop.toZ;
    if (hop.kind === 'squash') this.lift = 0;
    this.hop = null;
    if (hop.kind === 'squash') {
      this.squash = HOP.squash.land; // slam flat, then the spring bounces it back
      this.velocity = 0;
    }
    this.sinceLanding = 0;
  }

  // Plays the teleport arrival for fade / fly. Returns the time left over once it has finished.
  advanceWarp(seconds) {
    const warp = this.warp;
    let left = seconds;
    if (warp.kind === 'fade') {
      if (warp.stage === 'out') {
        const used = Math.min(left, HOP.fade.teleportOut - warp.t);
        warp.t += used;
        left -= used;
        this.opacity = 1 - warp.t / HOP.fade.teleportOut;
        if (warp.t < HOP.fade.teleportOut - 1e-9) return 0;
        this.x = warp.toX;
        this.z = warp.toZ;
        this.opacity = 0;
        warp.stage = 'in';
        warp.t = 0;
      }
      const used = Math.min(left, HOP.fade.teleportIn - warp.t);
      warp.t += used;
      left -= used;
      this.opacity = warp.t / HOP.fade.teleportIn;
      if (warp.t < HOP.fade.teleportIn - 1e-9) return 0;
      this.opacity = 1;
      this.fade = 0;
      this.warp = null;
      return left;
    }
    // fly: fall, hit the ground flat, hold the crouch, stand up
    if (warp.stage === 'fall') {
      const used = Math.min(left, HOP.fly.fallSeconds - warp.t);
      warp.t += used;
      left -= used;
      const progress = warp.t / HOP.fly.fallSeconds;
      this.lift = HOP.fly.dropHeight * (1 - progress * progress); // speeds up as it falls
      if (progress < 1 - 1e-9) return 0;
      this.lift = 0;
      this.squash = HOP.fly.impactSquash;
      this.velocity = 0;
      warp.stage = 'hold';
      warp.t = 0;
    }
    const used = Math.min(left, HOP.fly.holdSeconds - warp.t);
    warp.t += used;
    left -= used;
    if (warp.t < HOP.fly.holdSeconds - 1e-9) return 0;
    this.warp = null;
    this.sinceLanding = 0;
    return left;
  }

  // Runs the squash spring. Call once per frame.
  update(seconds) {
    if (!this.hop) this.sinceLanding += seconds;
    const hop = this.hop;
    let target = 0;
    if (this.warp) {
      if (this.warp.kind === 'fly') target = this.warp.stage === 'fall' ? HOP.squash.air * 4 : HOP.fly.impactSquash;
    } else if (hop && hop.kind === 'squash') {
      target = hop.crouchLeft > 0 ? HOP.squash.crouch : HOP.squash.air;
    }

    // Fade: the longer you keep moving the more see-through you get (gone after a few seconds);
    // once you stop you slowly reappear.
    if (!this.warp) {
      if (this.effect === 'fade') {
        const moving = hop !== null || this.flying || this.sinceLanding < HOP.fade.moveLinger;
        this.fade = clamp(this.fade + (moving ? seconds / HOP.fade.invisibleAfter : -seconds / HOP.fade.reappearSeconds), 0, 1);
        this.opacity = 1 - this.fade;
      } else {
        this.fade = 0;
        this.opacity = 1;
      }
    }

    // Flying: hover while moving, lean forward, settle down when idle.
    if (!this.warp) {
      const hovering = this.effect === 'fly' &&
        (hop !== null || this.flying || this.sinceLanding < HOP.fly.linger);
      const ease = 1 - Math.exp(-HOP.fly.rise * seconds);
      this.flyLevel += ((hovering ? HOP.fly.height : 0) - this.flyLevel) * ease;
      this.tilt += ((hovering && (hop !== null || this.flying) ? HOP.fly.lean : 0) - this.tilt) * ease;
      if (this.effect === 'fly' || this.flyLevel > 1e-3) this.lift = this.flyLevel + (hop?.kind === 'squash' ? this.lift : 0);
      else this.flyLevel = 0;
    } else this.tilt = 0;

    const { stiffness, damping, maxStep } = HOP.spring;
    let left = seconds;
    while (left > 0) {
      const step = Math.min(left, maxStep);
      this.velocity += (-stiffness * (this.squash - target) - damping * this.velocity) * step;
      this.squash += this.velocity * step;
      left -= step;
    }
  }
}
