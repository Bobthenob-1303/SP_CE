import { useState } from 'react';

// VARIABLES
const USERNAME = {
  maxLength: 16,
  allowed: /[^\w .-]/g,
  heading: 'ENTER USERNAME',
  placeholder: 'USERNAME',
  help: 'THIS NAME FLOATS ABOVE YOUR HEAD',
  continue: 'CONTINUE',
  back: 'BACK',
};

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
      <button type="submit" data-go disabled={!clean}>{USERNAME.continue}</button>
      <button type="button" data-go onClick={onBack}>{USERNAME.back}</button>
    </form>
    {error && <div className="error-message">{error}</div>}
  </main>;
}
export default UsernamePage;
