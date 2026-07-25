// App shell: header, screen switching, bottom navigation.
//
// Routing is a piece of state, not a router. There are three screens, no URLs worth
// linking to, and no back-button semantics to preserve in a home-screen app — a
// router library would be a dependency bought with nothing.

import { settingsReadiness } from '../schema.js';
import { getSettings } from '../db.js';
import { requestPersistentStorage } from '../storage.js';
import { Banner } from './components.js';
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
        {screen === 'today' ? <Today settings={settings} onGoTo={setScreen} /> : null}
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
 */
function Today({ settings, onGoTo }) {
  if (!settings) return <p className="muted">Loading…</p>;

  const readiness = settingsReadiness(settings);

  return (
    <div>
      <section className="section">
        <h2 className="section__title">Phase 1</h2>
        <p className="section__intro">
          The data layer, settings and backup are in place. Logging food, glucose and insulin
          comes next.
        </p>
      </section>

      {readiness.complete ? (
        <Banner tone="ok" title="Settings are complete">
          <p style={{ margin: 0 }}>Nothing else to set up for now.</p>
        </Banner>
      ) : (
        <Banner tone="warn" title="Settings not finished">
          <p style={{ margin: '0 0 10px' }}>
            {readiness.missing.length} value{readiness.missing.length === 1 ? '' : 's'} still to
            enter. The app will not guess them.
          </p>
          <button type="button" className="btn" onClick={() => onGoTo('settings')}>
            Go to settings
          </button>
        </Banner>
      )}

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
