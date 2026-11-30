import { useEffect, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MODELS } from './config';

// MODELS

// HELPERS
export function bufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}
export function base64ToBuffer(base64) {
  const text = atob(base64);
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i += 1) bytes[i] = text.charCodeAt(i);
  return bytes.buffer;
}
export const newModelId = () => (crypto.randomUUID ? crypto.randomUUID() : `m-${Date.now()}-${Math.random().toString(16).slice(2)}`);

function parseGlb(buffer) {
  return new Promise((resolve, reject) => new GLTFLoader().parse(buffer, '', resolve, reject));
}

function normalise(scene) {
  const box = new THREE.Box3().setFromObject(scene);
  const size = box.getSize(new THREE.Vector3());
  const longest = Math.max(size.x, size.y, size.z) || 1;
  const factor = MODELS.fitSize / longest;
  const wrapper = new THREE.Group();
  scene.position.set(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2);
  const inner = new THREE.Group();
  inner.add(scene);
  inner.scale.setScalar(factor);
  inner.traverse(node => { if (node.isMesh) { node.castShadow = true; } });
  wrapper.add(inner);
  return wrapper;
}

// READ
export async function readModelFile(file) {
  if (!/\.glb$/i.test(file.name)) throw new Error('USE A .GLB FILE');
  if (file.size > MODELS.maxBytes) throw new Error(`MODEL IS OVER ${Math.round(MODELS.maxBytes / 1048576)} MB`);
  const buffer = await file.arrayBuffer();
  try { await parseGlb(buffer); } catch { throw new Error('THAT FILE IS NOT A VALID MODEL'); }
  const name = file.name.replace(/\.glb$/i, '').replace(/[^\w .()-]/g, '').slice(0, MODELS.nameLength) || 'MODEL';
  return { id: newModelId(), name, buffer };
}

// LIBRARY
function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(MODELS.database, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('models', { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
async function withStore(mode, action) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('models', mode);
    const result = action(transaction.objectStore('models'));
    transaction.oncomplete = () => { db.close(); resolve(result.result); };
    transaction.onerror = () => { db.close(); reject(transaction.error); };
  });
}
export async function loadLibrary() {
  try { return await withStore('readonly', store => store.getAll()); } catch { return []; }
}
export const saveToLibrary = model => withStore('readwrite', store => store.put(model));
export const removeFromLibrary = id => withStore('readwrite', store => store.delete(id));

// HULLS
const hulls = new Map();
export const modelHull = id => hulls.get(id) || null;

function hullOf(points) {
  const sorted = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const build = list => {
    const out = [];
    for (const point of list) {
      while (out.length >= 2 && cross(out[out.length - 2], out[out.length - 1], point) <= 0) out.pop();
      out.push(point);
    }
    out.pop();
    return out;
  };
  return [...build(sorted), ...build(sorted.reverse())];
}

function footprintHull(root) {
  root.updateMatrixWorld(true);
  const point = new THREE.Vector3();
  const flat = [];
  root.traverse(node => {
    const position = node.isMesh && node.geometry?.attributes?.position;
    if (!position) return;
    const step = Math.max(1, Math.floor(position.count / 20000));
    for (let index = 0; index < position.count; index += step) {
      point.fromBufferAttribute(position, index).applyMatrix4(node.matrixWorld);
      flat.push([point.x, point.z]);
    }
  });
  return flat.length >= 3 ? hullOf(flat) : null;
}

// SHOW
const scenes = new Map();
const waiting = new Map();
export function useModelScene(model) {
  const id = model?.id;
  const [scene, setScene] = useState(() => scenes.get(id) || null);
  useEffect(() => {
    if (!id) return undefined;
    if (scenes.get(id)) { setScene(scenes.get(id)); return undefined; }
    let alive = true;
    if (!waiting.has(id)) {
      waiting.set(id, parseGlb(base64ToBuffer(model.data)).then(gltf => {
        const ready = normalise(gltf.scene);
        const hull = footprintHull(ready);
        if (hull) hulls.set(id, hull);
        scenes.set(id, ready);
        return ready;
      }).catch(() => null));
    }
    waiting.get(id).then(ready => { if (alive && ready) setScene(ready); });
    return () => { alive = false; };
  }, [id]);
  return scene ? scene.clone(true) : null;
}
