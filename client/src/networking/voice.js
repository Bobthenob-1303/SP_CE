import { VOICE } from '../components/scene/config';

// ==========================================
// VOICE CHAT
// Every player with voice on connects straight to every other one (WebRTC), so a room of up to
// 4 is at most 3 connections each. The game server only passes the setup messages along.
// Each remote voice goes through its own gain node, which is how distance changes the volume.
// ==========================================

// Volume (0-1) of someone `distance` tiles away, blended between the points in VOICE.curve.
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
    this.sendSignal = () => {};   // (to, signal) => void, set by App
    this.myId = null;
    this.on = false;
    this.muted = false;
    this.stream = null;
    this.context = null;
    this.analyser = null;
    this.buffer = null;
    this.peers = new Map();       // player id -> { connection, gain, analyser, audio, volume, queued }
    this.cache = new Map();       // player id -> { time, level }
  }

  configure({ sendSignal, myId }) {
    if (sendSignal) this.sendSignal = sendSignal;
    if (myId !== undefined) this.myId = myId;
  }

  // Asks for the microphone. Throws if it is refused.
  async start() {
    if (this.on) return;
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('THIS BROWSER CANNOT USE A MICROPHONE HERE (NEEDS HTTPS OR LOCALHOST)');
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
    });
    this.context = new AudioContext({ latencyHint: 'playback' }); // lowest CPU use
    this.context.resume().catch(() => {});
    this.analyser = this.context.createAnalyser();
    this.analyser.fftSize = 512;
    this.buffer = new Float32Array(this.analyser.fftSize);
    this.context.createMediaStreamSource(this.stream).connect(this.analyser); // measured, not played back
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
  }

  setMuted(muted) {
    this.muted = muted;
    this.stream?.getAudioTracks().forEach(track => { track.enabled = !muted; });
  }

  // Keeps the connections matching who has voice on. The player with the lower id makes the offer.
  sync(players, myId, allowed) {
    this.myId = myId;
    if (!this.on) return;
    if (!allowed) return;
    const wanted = new Set(players.filter(player => player.id !== myId && player.entered && player.voice?.on)
      .map(player => player.id));
    for (const id of [...this.peers.keys()]) if (!wanted.has(id)) this.closePeer(id);
    for (const id of wanted) if (!this.peers.has(id) && myId < id) this.openPeer(id, true);
  }

  openPeer(id, offer) {
    const connection = new RTCPeerConnection({ iceServers: VOICE.iceServers });
    const peer = { connection, gain: null, analyser: null, audio: null, volume: 0, queued: [], buffer: null };
    this.peers.set(id, peer);
    this.stream.getTracks().forEach(track => connection.addTrack(track, this.stream));
    for (const sender of connection.getSenders()) { // speech does not need more than this
      const parameters = sender.getParameters();
      parameters.encodings = [{ ...(parameters.encodings?.[0] || {}), maxBitrate: VOICE.maxBitrate }];
      sender.setParameters(parameters).catch(() => {});
    }
    connection.onicecandidate = event => { if (event.candidate) this.sendSignal(id, { candidate: event.candidate }); };
    connection.ontrack = event => {
      const [stream] = event.streams;
      // Chrome only delivers a remote stream to Web Audio if a media element is also holding it.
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
      source.connect(peer.analyser); // the talking level ignores distance
      source.connect(peer.gain);
      peer.gain.connect(this.context.destination);
    };
    connection.onconnectionstatechange = () => {
      if (connection.connectionState === 'failed') this.closePeer(id);
    };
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
    peer.connection.onicecandidate = null;
    peer.connection.ontrack = null;
    peer.connection.close();
    if (peer.audio) { peer.audio.srcObject = null; }
    peer.gain?.disconnect();
  }

  async handleSignal(from, signal) {
    if (!this.on || !signal) return;
    try {
      if (signal.description?.type === 'offer') {
        this.closePeer(from); // a new offer always means a fresh connection
        const peer = this.openPeer(from, false);
        await peer.connection.setRemoteDescription(signal.description);
        for (const candidate of peer.queued.splice(0)) await peer.connection.addIceCandidate(candidate);
        const answer = await peer.connection.createAnswer();
        await peer.connection.setLocalDescription(answer);
        this.sendSignal(from, { description: peer.connection.localDescription });
      } else if (signal.description?.type === 'answer') {
        await this.peers.get(from)?.connection.setRemoteDescription(signal.description);
      } else if (signal.candidate) {
        const peer = this.peers.get(from);
        if (!peer) return;
        if (peer.connection.remoteDescription) await peer.connection.addIceCandidate(signal.candidate);
        else peer.queued.push(signal.candidate);
      }
    } catch (error) {
      console.error('Voice signal failed', error);
    }
  }

  setVolume(id, volume) {
    const peer = this.peers.get(id);
    if (!peer) return;
    peer.volume = volume;
    if (peer.gain) peer.gain.gain.setTargetAtTime(volume, this.context.currentTime, 0.05);
  }

  // How loud a player is talking right now (0 = silent), whatever the distance.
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
if (typeof window !== 'undefined') window.__voice = voice; // handy for debugging in the console
