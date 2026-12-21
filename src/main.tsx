import { render } from "preact";
import { askPersistent } from "./db";
import { load } from "./store";
import "./theme.css";
import { App } from "./ui/App";

render(<App />, document.getElementById("app")!);

async function start() {
  await load();
  // Screenshots and checks only: ?demo fills the app with made-up data (after loading, so nothing races).
  if (import.meta.env.DEV && new URLSearchParams(location.search).has("demo")) {
    await (await import("./demo")).loadDemo();
  }
  askPersistent();
}
start();

// Offline: the service worker keeps the app files, so it opens without the internet.
if ("serviceWorker" in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}
