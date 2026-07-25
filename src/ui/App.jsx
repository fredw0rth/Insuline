// App shell: header, screen switching, bottom navigation.
//
// Routing is a piece of state, not a router. There are three screens, no URLs worth
// linking to, and no back-button semantics to preserve in a home-screen app — a
// router library would be a dependency bought with nothing.

import { getSettings } from '../db.js';
import { requestPersistentStorage } from '../storage.js';
import { DataScreen } from './DataScreen.js';
import { Settings } from './Settings.js';

const { useCallback, useEffect, useState } = React;

const SCREENS = [
  { id: 'today', label: 'Today', icon: '·' },
  { id: 'settings', label: 'Settings', icon: '=' },
  { id: 'data', label: 'Data', icon: '↓' },
];

export function App() {
  const [screen, setScreen] = useState('today');
  const [settings, setSettings] = useState(null);

  const reload = useCallback(async () => {
    setSettings(await getSettings());
  }, []);

  useEffect(() => {
    reload();
    // Ask for persistent storage once, on first mount. Safari decides silently
    // based on its own heuristics rather than prompting, so this costs the user
    // nothing and occasionally saves the database.
    requestPersistentStorage().catch(() => {});
  }, [reload]);

  const timeZone = settings?.timeZone;

  return (
    <div className="app">
      <header className="header">
        <h1 className="header__title">Insuline</h1>
        <span className="header__sub">on this phone only</span>
      </header>

      <main className="app__main">
        {screen === 'today' ? <Today onGoTo={setScreen} /> : null}
        {screen === 'settings' ? <Settings onSaved={setSettings} /> : null}
        {screen === 'data' ? <DataScreen timeZone={timeZone} /> : null}
      </main>

      <nav className="nav" aria-label="Main">
        {SCREENS.map((item) => (
          <button
            key={item.id}
            type="button"
            className="nav__item"
            aria-current={screen === item.id ? 'page' : undefined}
            onClick={() => setScreen(item.id)}
          >
            <span className="nav__icon" aria-hidden="true">
              {item.icon}
            </span>
            {item.label}
          </button>
        ))}
      </nav>
    </div>
  );
}

/**
 * Placeholder home screen for Phase 1.
 *
 * There is nothing to log yet — the food library and meal logging are Phase 2 — so
 * this says so plainly rather than showing an empty dashboard that implies the app
 * is broken.
 *
 * Deliberately no setup prompt. An earlier version counted the unset clinical values
 * and warned about them here, which was wrong twice over: those values belong to the
 * dose helper, which does not exist yet, and a diary that opens by listing eight
 * things you have failed to do is a diary you stop opening. Blank is the correct
 * state, so nothing announces it.
 */
function Today({ onGoTo }) {
  return (
    <div>
      <section className="section">
        <h2 className="section__title">Phase 1</h2>
        <p className="section__intro">
          The data layer, settings and backup are in place. Logging food, glucose and insulin
          comes next.
        </p>
      </section>

      <section className="section">
        <h2 className="section__title">Back up early</h2>
        <p className="section__intro">
          Everything lives in this browser's storage on this phone. There is no account and no
          copy anywhere else, so an exported backup is the only thing standing between a wiped
          phone and a lost diary.
        </p>
        <button type="button" className="btn btn--block" onClick={() => onGoTo('data')}>
          Go to backup
        </button>
      </section>
    </div>
  );
}
