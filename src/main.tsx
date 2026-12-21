import { render } from "preact";
import { askPersistent } from "./db";
import { load } from "./store";
import "./theme.css";
import { App } from "./ui/App";

async function start() {
  // Screenshots and checks only: ?demo fills the app with made-up data before the first screen,
  // so the questionnaire for a new user does not open first.
  if (import.meta.env.DEV && new URLSearchParams(location.search).has("demo")) {
    await load();
    await (await import("./demo")).loadDemo();
    render(<App />, document.getElementById("app")!);
  } else {
    render(<App />, document.getElementById("app")!);
    await load();
  }
  askPersistent();
}
start();

// Offline: the service worker keeps the app files, so it opens without the internet.
if ("serviceWorker" in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}
