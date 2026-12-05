// Shared helpers for the browser journeys.
//
// Every account is created through the real signup form so the journeys
// exercise the same path a user takes. Credentials are generated per run
// and never written to disk or printed.

export const uniqueEmail = (tag = "e2e") =>
  `${tag}.${Date.now()}.${Math.floor(Math.random() * 1e6)}@example.com`;

// The phone field is unique in the database, so derive a fresh one.
export const uniquePhone = () =>
  `9${String(Date.now()).slice(-8)}${Math.floor(Math.random() * 10)}`;

// Collect console errors and page errors for the whole visit. A journey
// fails loudly if the app logs an uncaught error.
//
// Two classes of console noise are excluded because they are NOT app
// defects and vary by machine:
//   1. resource failures from EXTERNAL origins (Google Fonts, CDNs) -
//      blocked on locked-down networks, fine elsewhere;
//   2. the 401 the API correctly answers for GET /user/me when nobody
//      is signed in - the browser logs every non-2xx resource. The
//      journey still asserts the signed-in state where it matters.
// Everything else - JS exceptions, local API 4xx/5xx, unhandled
// rejections - still fails the journey.
export const watchForErrors = (page) => {
  const errors = [];
  const isLocalUrl = (url) =>
    !url || /^https?:\/\/(localhost|127\.0\.0\.1)([:/]|$)/.test(url);
  page.on("console", (message) => {
    if (message.type() !== "error") return;
    const text = message.text();
    const location = message.location?.() || {};
    if (text.includes("Failed to load resource")) {
      if (!isLocalUrl(location.url)) return; // external CDN / font
      if (text.includes("status of 401") && location.url?.includes("/user/me")) return;
    }
    errors.push(text);
  });
  page.on("pageerror", (error) => errors.push(String(error.message || error)));
  return errors;
};

// Sign a fresh user up through the UI.
export const signupViaUI = async (page, { name = "E2E Guest" } = {}) => {
  const email = uniqueEmail();
  const phone = uniquePhone();
  const password = "secret123";

  await page.goto("/signup");
  await page.getByLabel(/^Name$/i).fill(name);
  await page.getByLabel(/^Email$/i).fill(email);
  await page.getByLabel(/^Phone number$/i).fill(phone);
  await page.getByLabel(/^Password$/i).fill(password);
  await page.getByLabel(/confirm/i).fill(password);
  await page.getByRole("button", { name: /^register$/i }).click();

  // The app sends a new account to the home page with a session cookie.
  await page.waitForURL((url) => !url.pathname.startsWith("/signup"), { timeout: 20_000 });

  return { email, phone, password, name };
};

export const loginViaUI = async (page, { email, password }) => {
  await page.goto("/login");
  await page.getByLabel(/^Email$/i).fill(email);
  await page.getByLabel(/^Password$/i).fill(password);
  await page.getByRole("button", { name: /^login$/i }).click();
};
