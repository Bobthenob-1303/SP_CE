// UPDATE CHECK
const CHECK = { everyMs: 60_000 };

const scriptOf = html => (html.match(/assets\/index-[^"'\s]+\.js/) || [])[0];

export function startUpdateCheck(onUpdate) {
  if (import.meta.env.DEV) return () => {};
  const current = scriptOf(document.documentElement.innerHTML);
  if (!current) return () => {};
  let done = false;
  async function check() {
    if (done) return;
    try {
      const response = await fetch(`./index.html?v=${Date.now()}`, { cache: 'no-store' });
      const latest = scriptOf(await response.text());
      if (latest && latest !== current) { done = true; onUpdate(); }
    } catch { /* offline: try again later */ }
  }
  const timer = setInterval(check, CHECK.everyMs);
  const onFocus = () => { if (document.visibilityState === 'visible') check(); };
  document.addEventListener('visibilitychange', onFocus);
  check();
  return () => { clearInterval(timer); document.removeEventListener('visibilitychange', onFocus); };
}
