import { HOP } from './config';
import { clamp } from './helpers';

// HOP
export class HopAnimator {
  constructor(x = 0, z = 0) {
    this.x = x;
    this.z = z;
    this.lift = 0;
    this.squash = 0;
    this.velocity = 0;
    this.hop = null;
    this.sinceLanding = Infinity;
    this.effect = 'squash';
    this.opacity = 1;
    this.fade = 0;
    this.slime = 0;
    this.slimeMotion = 0;
    this.pose = false;
    this.splatHold = 0;
    this.slowForm = false;
    this.splatPending = false;
    this.tilt = 0;
    this.flyLevel = 0;
    this.flying = false;
    this.warp = null;
  }

  get busy() { return this.hop !== null || this.warp !== null; }
  get scaleY() { return 1 - this.squash * HOP.shape.height; }
  get scaleXZ() { return 1 + this.squash * HOP.shape.width; }

  start(toX, toZ, speed) {
    this.hop = {
      fromX: this.x,
      fromZ: this.z,
      toX,
      toZ,
      seconds: clamp(1 / speed, HOP.hopSeconds.min, HOP.hopSeconds.max),
      progress: 0,
      crouchLeft: this.bouncy() && this.sinceLanding > HOP.chainWindow ? HOP.crouchSeconds : 0,
      height: this.bouncy() ? HOP.hopHeight * this.strength() : 0,
      kind: this.effect,
    };
  }

  bouncy() { return this.effect === 'squash' || this.effect === 'fade'; }

  strength() { return this.effect === 'fade' ? HOP.fade.bounce : 1; }

  warpTo(x, z) {
    if (this.effect === 'fade') {
      this.hop = null;
      this.warp = { kind: 'fade', stage: 'out', t: 0, toX: x, toZ: z };
    } else if (this.effect === 'fly') {
      this.teleport(x, z);
      this.warp = { kind: 'fly', stage: 'fall', t: 0 };
      this.lift = HOP.fly.dropHeight;
    } else if (this.effect === 'slime') {
      this.teleport(x, z);
      this.slime = 1;
      this.splatHold = HOP.slime.splatHold;
      this.slowForm = true;
      this.splatPending = true;
      this.squash = HOP.slime.splatSquash;
      this.velocity = 0;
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

  track(x, z, moving) {
    this.hop = null;
    this.x = x;
    this.z = z;
    this.squash = 0;
    this.velocity = 0;
    this.flying = moving;
  }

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
    const bouncy = hop.kind === 'squash' || hop.kind === 'fade';
    if (bouncy) this.lift = 0;
    this.hop = null;
    if (bouncy) {
      this.squash = HOP.squash.land * (hop.kind === 'fade' ? HOP.fade.bounce : 1);
      this.velocity = 0;
    }
    this.sinceLanding = 0;
  }

  advanceWarp(seconds) {
    const warp = this.warp;
    let left = seconds;
    if (warp.kind === 'fade') {
      if (warp.stage === 'out') {
        const used = Math.min(left, HOP.fade.teleportOut - warp.t);
        warp.t += used;
        left -= used;
        this.opacity = 1 - (1 - HOP.fade.minOpacity) * warp.t / HOP.fade.teleportOut;
        if (warp.t < HOP.fade.teleportOut - 1e-9) return 0;
        this.x = warp.toX;
        this.z = warp.toZ;
        this.opacity = HOP.fade.minOpacity;
        warp.stage = 'in';
        warp.t = 0;
      }
      const used = Math.min(left, HOP.fade.teleportIn - warp.t);
      warp.t += used;
      left -= used;
      this.opacity = HOP.fade.minOpacity + (1 - HOP.fade.minOpacity) * warp.t / HOP.fade.teleportIn;
      if (warp.t < HOP.fade.teleportIn - 1e-9) return 0;
      this.opacity = 1;
      this.fade = 0;
      this.warp = null;
      return left;
    }
    if (warp.stage === 'fall') {
      const used = Math.min(left, HOP.fly.fallSeconds - warp.t);
      warp.t += used;
      left -= used;
      const progress = warp.t / HOP.fly.fallSeconds;
      this.lift = HOP.fly.dropHeight * (1 - progress * progress);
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

  update(seconds) {
    if (!this.hop) this.sinceLanding += seconds;
    const hop = this.hop;
    let target = 0;
    if (this.warp) {
      if (this.warp.kind === 'fly') target = this.warp.stage === 'fall' ? HOP.squash.air * 4 : HOP.fly.impactSquash;
    } else if (hop && (hop.kind === 'squash' || hop.kind === 'fade')) {
      target = (hop.crouchLeft > 0 ? HOP.squash.crouch : HOP.squash.air) * (hop.kind === 'fade' ? HOP.fade.bounce : 1);
    }

    if (!this.warp) {
      if (this.effect === 'fade') {
        const moving = hop !== null || this.flying || this.pose || this.sinceLanding < HOP.fade.moveLinger;
        this.fade = clamp(this.fade + (moving ? seconds / HOP.fade.invisibleAfter : -seconds / HOP.fade.reappearSeconds), 0, 1);
        this.opacity = 1 - this.fade * (1 - HOP.fade.minOpacity);
      } else {
        this.fade = 0;
        this.opacity = 1;
      }
    }

    if (this.effect === 'slime') {
      const moving = hop !== null || this.flying || this.pose || this.sinceLanding < HOP.slime.linger;
      const before = this.slime;
      this.slimeMotion += ((moving ? 1 : 0) - this.slimeMotion) * (1 - Math.exp(-HOP.slime.motionEase * seconds));
      if (this.splatHold > 0) {
        this.splatHold -= seconds;
        this.slime = 1;
      } else {
        if (moving) this.slowForm = false;
        const form = this.slowForm ? HOP.slime.teleportForm : HOP.slime.formSeconds;
        this.slime = clamp(this.slime + (moving ? seconds / HOP.slime.meltSeconds : -seconds / form), 0, 1);
      }
      if (before > 0 && this.slime === 0) { this.squash = HOP.slime.pop; this.velocity = 0; }
    } else { this.slime = 0; this.slimeMotion = 0; }

    if (!this.warp) {
      const hovering = this.effect === 'fly' &&
        (hop !== null || this.flying || this.pose || this.sinceLanding < HOP.fly.linger);
      const ease = 1 - Math.exp(-HOP.fly.rise * seconds);
      this.flyLevel += ((hovering ? HOP.fly.height : 0) - this.flyLevel) * ease;
      this.tilt += ((hovering && (hop !== null || this.flying) ? HOP.fly.lean : 0) - this.tilt) * ease;
      if (this.effect === 'fly' || this.flyLevel > 1e-3) this.lift = this.flyLevel + (hop && hop.kind !== 'fly' ? this.lift : 0);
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
