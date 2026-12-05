import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
// Bootstrap first, so app styles override it (this was previously a
// CDN <link>; bundling it makes layout deterministic offline and on
// hosts that block third-party CDNs).
import "bootstrap/dist/css/bootstrap.min.css";
import "./index.css";
import App from "./App.jsx";
import store from "./store/store.js";
import { Provider } from "react-redux";
import "./css/responsive.css";

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <Provider store={store}>
      <App />
    </Provider>
  </StrictMode>,
);
