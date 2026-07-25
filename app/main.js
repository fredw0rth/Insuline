import { App } from "./ui/App.js";
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch((error) => {
      console.warn("Service worker registration failed; the app will not work offline.", error);
    });
  });
}
const root = ReactDOM.createRoot(document.getElementById("root"));
root.render(React.createElement(App));
