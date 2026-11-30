import { VOICE } from '../components/scene/config';

// VOICE

export function volumeAt(distance) {
  const { curve } = VOICE;
  if (distance <= curve[0][0]) return curve[0][1];
  for (let index = 1; index < curve.length; index += 1) {
    const [farDistance, farVolume] = curve[index];
    if (distance <= farDistance) {
      const [nearDistance, nearVolume] = curve[index - 1];
      return nearVolume + (farVolume - nearVolume) * ((distance - nearDistance) / (farDistance - nearDistance));
    }
  }
  return 0;
}

function rms(analyser, buffer) {
  analyser.getFloatTimeDomainData(buffer);
  let sum = 0;
  for (const value of buffer) sum += value * value;
  return Math.sqrt(sum / buffer.length);
}

class VoiceChat {
  constructor() {
    this.sendSignal = () => {};
    this.myId = null;
    this.on = false;
    this.muted = false;
    this.stream = null;
    this.context = null;
    this.analyser = null;
    this.buffer = null;
    this.peers = new Map();
    this.cache = new Map();
    this.userGain = new Map();
    this.userMuted = new Set();
    this.chains = new Map();
    this.retries = new Map();
    this.timers = new Map();
    this.lastSync = null;
  }

  configure({ sendSignal, myId }) {
    if (sendSignal) this.sendSignal = sendSignal;
    if (myId !== undefined) this.myId = myId;
  }

  async start() {
    if (this.on) return;
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('THIS BROWSER CANNOT USE A MICROPHONE HERE (NEEDS HTTPS OR LOCALHOST)');
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
    });
    this.context = new AudioContext({ latencyHint: 'playback' });
    this.context.resume().catch(() => {});
    this.analyser = this.context.createAnalyser();
    this.analyser.fftSize = 512;
    this.buffer = new Float32Array(this.analyser.fftSize);
    this.context.createMediaStreamSource(this.stream).connect(this.analyser);
    this.on = true;
    this.muted = false;
  }

  stop() {
    for (const id of [...this.peers.keys()]) this.closePeer(id);
    this.stream?.getTracks().forEach(track => track.stop());
    this.context?.close().catch(() => {});
    this.stream = null;
    this.context = null;
    this.analyser = null;
    this.on = false;
    this.muted = false;
    this.cache.clear();
    this.userGain.clear();
    this.userMuted.clear();
    this.chains.clear();
    this.retries.clear();
    for (const timer of this.timers.values()) clearTimeout(timer);
    this.timers.clear();
    this.lastSync = null;
  }

  setMuted(muted) {
    this.muted = muted;
    this.stream?.getAudioTracks().forEach(track => { track.enabled = !muted; });
  }

  sync(players, myId, allowed) {
    this.myId = myId;
    this.lastSync = [players, myId, allowed];
    if (!this.on) return;
    if (!allowed) return;
    const wanted = new Set(players.filter(player => player.id !== myId && player.entered && player.voice?.on)
      .map(player => player.id));
    for (const id of [...this.peers.keys()]) if (!wanted.has(id)) this.closePeer(id);
    for (const id of wanted) if (!this.peers.has(id) && myId < id) this.openPeer(id, true);
  }

  openPeer(id, offer) {
    const connection = new RTCPeerConnection({ iceServers: VOICE.iceServers, bundlePolicy: 'max-bundle', iceCandidatePoolSize: 2 });
    const peer = { connection, gain: null, analyser: null, audio: null, volume: 0, base: 0, queued: [], buffer: null };
    this.peers.set(id, peer);
    this.stream.getTracks().forEach(track => connection.addTrack(track, this.stream));
    for (const sender of connection.getSenders()) {
      const parameters = sender.getParameters();
      parameters.encodings = [{ ...(parameters.encodings?.[0] || {}), maxBitrate: VOICE.maxBitrate }];
      sender.setParameters(parameters).catch(() => {});
    }
    connection.onicecandidate = event => { if (event.candidate) this.sendSignal(id, { candidate: event.candidate }); };
    connection.ontrack = event => {
      const [stream] = event.streams;
      this.context?.resume().catch(() => {});
      peer.audio = new Audio();
      peer.audio.srcObject = stream;
      peer.audio.muted = true;
      peer.audio.play().catch(() => {});
      const source = this.context.createMediaStreamSource(stream);
      peer.analyser = this.context.createAnalyser();
      peer.analyser.fftSize = 512;
      peer.buffer = new Float32Array(peer.analyser.fftSize);
      peer.gain = this.context.createGain();
      peer.gain.gain.value = peer.volume;
      source.connect(peer.analyser);
      source.connect(peer.gain);
      peer.gain.connect(this.context.destination);
    };
    connection.onconnectionstatechange = () => {
      const state = connection.connectionState;
      if (state === 'connected') {
        this.retries.delete(id);
        clearTimeout(peer.timer);
        clearTimeout(peer.dropTimer);
      } else if (state === 'failed') {
        this.retry(id, connection);
      } else if (state === 'disconnected') {
        clearTimeout(peer.dropTimer);
        peer.dropTimer = setTimeout(() => {
          if (connection.connectionState === 'disconnected') this.retry(id, connection);
        }, 4000);
      }
    };
    peer.timer = setTimeout(() => {
      if (connection.connectionState !== 'connected') this.retry(id, connection);
    }, VOICE.connectSeconds * 1000);
    if (offer) {
      connection.createOffer()
        .then(description => connection.setLocalDescription(description))
        .then(() => this.sendSignal(id, { description: connection.localDescription }))
        .catch(() => this.closePeer(id));
    }
    return peer;
  }

  closePeer(id) {
    const peer = this.peers.get(id);
    if (!peer) return;
    this.peers.delete(id);
    this.cache.delete(id);
    clearTimeout(peer.timer);
    clearTimeout(peer.dropTimer);
    peer.connection.onicecandidate = null;
    peer.connection.ontrack = null;
    peer.connection.close();
    if (peer.audio) { peer.audio.srcObject = null; }
    peer.gain?.disconnect();
  }

  retry(id, connection) {
    const peer = this.peers.get(id);
    if (!peer || peer.connection !== connection) return;
    this.closePeer(id);
    const attempts = (this.retries.get(id) || 0) + 1;
    this.retries.set(id, attempts);
    if (attempts > VOICE.retryLimit || !this.on) return;
    clearTimeout(this.timers.get(id));
    this.timers.set(id, setTimeout(() => {
      this.timers.delete(id);
      if (this.on && this.lastSync) this.sync(...this.lastSync);
    }, Math.min(500 * attempts, 3000)));
  }

  handleSignal(from, signal) {
    if (!this.on || !signal) return Promise.resolve();
    const previous = this.chains.get(from) || Promise.resolve();
    const next = previous.then(() => this.processSignal(from, signal));
    this.chains.set(from, next.catch(() => {}));
    return next;
  }

  async flushQueued(peer) {
    for (const candidate of peer.queued.splice(0)) await peer.connection.addIceCandidate(candidate).catch(() => {});
  }

  async processSignal(from, signal) {
    if (!this.on) return;
    try {
      if (signal.description?.type === 'offer') {
        this.closePeer(from);
        const peer = this.openPeer(from, false);
        await peer.connection.setRemoteDescription(signal.description);
        await this.flushQueued(peer);
        const answer = await peer.connection.createAnswer();
        await peer.connection.setLocalDescription(answer);
        this.sendSignal(from, { description: peer.connection.localDescription });
      } else if (signal.description?.type === 'answer') {
        const peer = this.peers.get(from);
        if (!peer || peer.connection.signalingState !== 'have-local-offer') return;
        await peer.connection.setRemoteDescription(signal.description);
        await this.flushQueued(peer);
      } else if (signal.candidate) {
        const peer = this.peers.get(from);
        if (!peer) return;
        if (peer.connection.remoteDescription) await peer.connection.addIceCandidate(signal.candidate).catch(() => {});
        else peer.queued.push(signal.candidate);
      }
    } catch (error) {
      console.error('Voice signal failed', error);
    }
  }

  applyVolume(id) {
    const peer = this.peers.get(id);
    if (!peer) return;
    peer.volume = this.userMuted.has(id) ? 0 : peer.base * (this.userGain.get(id) ?? 1);
    if (peer.gain) peer.gain.gain.setTargetAtTime(peer.volume, this.context.currentTime, 0.05);
  }

  setVolume(id, volume) {
    const peer = this.peers.get(id);
    if (!peer) return;
    peer.base = volume;
    this.applyVolume(id);
  }

  setPeerGain(id, gain) {
    this.userGain.set(id, gain);
    this.applyVolume(id);
  }

  setPeerMuted(id, muted) {
    if (muted) this.userMuted.add(id); else this.userMuted.delete(id);
    this.applyVolume(id);
  }

  peerState(id) {
    return { gain: this.userGain.get(id) ?? 1, muted: this.userMuted.has(id) };
  }

  level(id) {
    if (!this.on) return 0;
    const now = performance.now();
    const cached = this.cache.get(id);
    if (cached && now - cached.time < 40) return cached.level;
    let level = 0;
    if (id === this.myId) {
      if (this.on && !this.muted && this.analyser) level = rms(this.analyser, this.buffer);
    } else {
      const peer = this.peers.get(id);
      if (peer?.analyser) level = rms(peer.analyser, peer.buffer);
    }
    this.cache.set(id, { time: now, level });
    return level;
  }
}

export const voice = new VoiceChat();
if (typeof window !== 'undefined') window.__voice = voice;
