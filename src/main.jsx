// Entry point: register the service worker, mount the app.

import { App } from './ui/App.js';

// Registering the worker is what makes the app open offline. It is deliberately
// not awaited — the app must render whether or not registration succeeds, and a
// browser that refuses service workers should still give a working diary that
// happens to need the page to be reachable.
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((error) => {
      console.warn('Service worker registration failed; the app will not work offline.', error);
    });
  });
}

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(React.createElement(App));
