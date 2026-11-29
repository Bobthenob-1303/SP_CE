import { useState } from 'react';

// ==========================================
// VARIABLES — EDIT EVERYTHING HERE
// ==========================================
const USERNAME = {
  maxLength: 16,                       // must match the server
  allowed: /[^\w .-]/g,                // letters, numbers, spaces and . _ - only
  heading: 'ENTER USERNAME',
  placeholder: 'USERNAME',
  help: 'THIS NAME FLOATS ABOVE YOUR HEAD',
  continue: 'CONTINUE',
  back: 'BACK',
};

// The page between the home page and the room setup: ask who you are.
function UsernamePage({ initial, error, onSubmit, onBack }) {
  const [name, setName] = useState(initial || '');
  const clean = name.replace(/\s+/g, ' ').trim();
  function submit(event) {
    event.preventDefault();
    if (clean) onSubmit(clean);
  }
  return <main className="username-page">
    <form className="lobby-panel" onSubmit={submit}>
      <h2>{USERNAME.heading}</h2>
      <input aria-label="Username" autoFocus value={name} maxLength={USERNAME.maxLength}
        placeholder={USERNAME.placeholder}
        onChange={event => setName(event.target.value.replace(USERNAME.allowed, ''))} />
      <small className="username-help">{USERNAME.help}</small>
      <button type="submit" disabled={!clean}>{USERNAME.continue}</button>
      <button type="button" onClick={onBack}>{USERNAME.back}</button>
    </form>
    {error && <div className="error-message">{error}</div>}
  </main>;
}
export default UsernamePage;
