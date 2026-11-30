// ABERRATION
const EFFECT = { durationMs: 750, goMs: 200, amount: 22, wobbles: 7, hover: 0.3 };
const running = new WeakSet();
const passing = new WeakSet();
const active = new WeakMap();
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

export function aberrate(element, amount = EFFECT.amount) {
  if (!element || reduced()) return;
  active.get(element)?.();
  const { id, filter, red, blue } = makeFilter();
  const before = element.style.filter;
  const hint = element.style.willChange;
  element.style.filter = `url(#${id})`;
  element.style.willChange = 'filter';
  const start = performance.now();
  const phase = Math.random() * Math.PI * 2;
  let frame = 0;
  function finish() {
    cancelAnimationFrame(frame);
    element.style.filter = before;
    element.style.willChange = hint;
    filter.remove();
    active.delete(element);
  }
  active.set(element, finish);
  function tick(now) {
    const t = (now - start) / EFFECT.durationMs;
    if (t >= 1) { finish(); return; }
    const power = (1 - t) ** 1.4;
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

export function goAfter(element, action) {
  if (!element || reduced()) { action(); return; }
  if (running.has(element)) return;
  running.add(element);
  aberrate(element);
  setTimeout(() => running.delete(element), EFFECT.durationMs);
  setTimeout(action, EFFECT.goMs);
}

function eligible(button) {
  if (!button || button.disabled || button.closest('.error-message')) return false;
  return !button.closest('.shared-room') || button.hasAttribute('data-aberrate');
}

export function installAberration() {
  function onClick(event) {
    const button = event.target.closest?.('button');
    if (!button || button.disabled) return;
    if (passing.has(button)) { passing.delete(button); return; }
    if (!eligible(button)) return;
    if (button.hasAttribute('data-go')) {
      event.preventDefault();
      event.stopImmediatePropagation();
      goAfter(button, () => { passing.add(button); button.click(); });
      return;
    }
    aberrate(button);
  }
  function onHover(event) {
    if (event.pointerType && event.pointerType !== 'mouse') return;
    const button = event.target.closest?.('button');
    if (!eligible(button) || button.contains(event.relatedTarget) || running.has(button)) return;
    aberrate(button, EFFECT.amount * EFFECT.hover);
  }
  document.addEventListener('click', onClick, true);
  document.addEventListener('pointerover', onHover, true);
  return () => {
    document.removeEventListener('click', onClick, true);
    document.removeEventListener('pointerover', onHover, true);
  };
}
