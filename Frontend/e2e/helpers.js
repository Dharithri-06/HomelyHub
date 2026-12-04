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
export const watchForErrors = (page) => {
  const errors = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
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
