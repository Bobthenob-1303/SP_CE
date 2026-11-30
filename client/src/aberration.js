// ABERRATION
const EFFECT = { durationMs: 750, goMs: 200, amount: 22, wobbles: 7, hover: 0.3, ambient: 2 };
const running = new WeakSet();
const passing = new WeakSet();
const active = new WeakMap();
const hovered = new WeakSet();
const looping = new WeakSet();
const LETTERS = '.title-left span, .title-right span';
const NS = 'http://www.w3.org/2000/svg';
let defs = null;
let counter = 0;

const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

const channel = (r, g, b) => `${r} 0 0 0 0  0 ${g} 0 0 0  0 0 ${b} 0 0  0 0 0 1 0`;
function makeFilter() {
  if (!defs) {
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('width', '0');
    svg.setAttribute('height', '0');
    svg.setAttribute('aria-hidden', 'true');
    svg.style.cssText = 'position:absolute;pointer-events:none';
    defs = document.createElementNS(NS, 'defs');
    svg.appendChild(defs);
    document.body.appendChild(svg);
  }
  counter += 1;
  const id = `chroma-${counter}`;
  const filter = document.createElementNS(NS, 'filter');
  filter.setAttribute('id', id);
  filter.setAttribute('x', '-25%');
  filter.setAttribute('y', '-25%');
  filter.setAttribute('width', '150%');
  filter.setAttribute('height', '150%');
  filter.setAttribute('color-interpolation-filters', 'sRGB');
  filter.innerHTML = `
    <feColorMatrix in="SourceGraphic" type="matrix" values="${channel(1, 0, 0)}" result="r"/>
    <feColorMatrix in="SourceGraphic" type="matrix" values="${channel(0, 1, 0)}" result="g"/>
    <feColorMatrix in="SourceGraphic" type="matrix" values="${channel(0, 0, 1)}" result="b"/>
    <feOffset in="r" dx="0" dy="0" result="ro"/>
    <feOffset in="b" dx="0" dy="0" result="bo"/>
    <feComposite in="ro" in2="g" operator="arithmetic" k1="0" k2="1" k3="1" k4="0" result="rg"/>
    <feComposite in="rg" in2="bo" operator="arithmetic" k1="0" k2="1" k3="1" k4="0"/>`;
  defs.appendChild(filter);
  return { id, filter, red: filter.querySelector('[result="ro"]'), blue: filter.querySelector('[result="bo"]') };
}

export function aberrate(element, amount = EFFECT.amount, loop = false) {
  if (!element || reduced()) return;
  active.get(element)?.(true);
  const { id, filter, red, blue } = makeFilter();
  const before = element.style.filter;
  const hint = element.style.willChange;
  element.style.filter = `url(#${id})`;
  element.style.willChange = 'filter';
  const start = performance.now();
  const phase = Math.random() * Math.PI * 2;
  let frame = 0;
  function finish(replaced = false) {
    cancelAnimationFrame(frame);
    element.style.filter = before;
    element.style.willChange = hint;
    filter.remove();
    active.delete(element);
    if (loop) looping.delete(element);
    else if (!replaced && hovered.has(element)) hoverOn(element);
  }
  if (loop) looping.add(element);
  active.set(element, finish);
  function tick(now) {
    const t = (now - start) / EFFECT.durationMs;
    if (t >= 1 && !loop) { finish(); return; }
    const power = loop ? 1 : (1 - t) ** 1.4;
    const wave = Math.PI * 2 * EFFECT.wobbles * t;
    const x = amount * power * (0.8 * Math.cos(wave) + 0.35 * Math.sin(wave * 2.3 + phase));
    const y = amount * 0.15 * power * Math.sin(wave * 1.7 + phase);
    red.setAttribute('dx', x.toFixed(1));
    red.setAttribute('dy', y.toFixed(1));
    blue.setAttribute('dx', (-x).toFixed(1));
    blue.setAttribute('dy', (-y).toFixed(1));
    frame = requestAnimationFrame(tick);
  }
  frame = requestAnimationFrame(tick);
}

export function aberrateScreen() {
  aberrate(document.documentElement, EFFECT.amount * EFFECT.hover * 0.5);
}

export function goAfter(element, action) {
  if (!element || reduced()) { action(); return; }
  if (running.has(element)) return;
  running.add(element);
  aberrate(element);
  setTimeout(() => running.delete(element), EFFECT.durationMs);
  setTimeout(action, EFFECT.goMs);
}

function hoverOn(element) {
  aberrate(element, EFFECT.amount * EFFECT.hover, true);
}

function squash(element) {
  element.animate(
    [{ scale: '1 1' }, { scale: '1.14 0.8', offset: 0.35 }, { scale: '1 1' }],
    { duration: 380, easing: 'ease-out' },
  );
}

function pick(event) {
  const target = event.target;
  if (!target?.closest) return null;
  const letter = target.closest(LETTERS);
  if (letter) return letter;
  const button = target.closest('button');
  if (!button || button.disabled || button.closest('.error-message')) return null;
  if (button.closest('.shared-room') && !button.hasAttribute('data-aberrate')) return null;
  return button;
}

function installAmbient() {
  const { id, red, blue } = makeFilter();
  red.setAttribute('dx', String(EFFECT.ambient));
  red.setAttribute('dy', String(EFFECT.ambient * 0.15));
  blue.setAttribute('dx', String(-EFFECT.ambient));
  blue.setAttribute('dy', String(-EFFECT.ambient * 0.15));
  document.documentElement.style.filter = `url(#${id})`;
}

export function installAberration() {
  installAmbient();
  function onClick(event) {
    const element = pick(event);
    if (!element) return;
    if (passing.has(element)) { passing.delete(element); return; }
    if (element.matches(LETTERS)) { squash(element); aberrate(element); return; }
    if (element.hasAttribute('data-go')) {
      event.preventDefault();
      event.stopImmediatePropagation();
      goAfter(element, () => { passing.add(element); element.click(); });
      return;
    }
    aberrate(element);
  }
  function onOver(event) {
    if (event.pointerType && event.pointerType !== 'mouse') return;
    const element = pick(event);
    if (!element || element.contains(event.relatedTarget) || hovered.has(element)) return;
    hovered.add(element);
    if (!running.has(element)) hoverOn(element);
  }
  function onOut(event) {
    const element = pick(event);
    if (!element || !hovered.has(element) || element.contains(event.relatedTarget)) return;
    hovered.delete(element);
    if (looping.has(element)) active.get(element)?.(true);
  }
  document.addEventListener('click', onClick, true);
  document.addEventListener('pointerover', onOver, true);
  document.addEventListener('pointerout', onOut, true);
  return () => {
    document.removeEventListener('click', onClick, true);
    document.removeEventListener('pointerover', onOver, true);
    document.removeEventListener('pointerout', onOut, true);
  };
}
