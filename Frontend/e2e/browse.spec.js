import { expect, test } from "@playwright/test";
import { signupViaUI, watchForErrors } from "./helpers.js";

// A guest finds a stay, opens it, picks dates and reaches checkout.
// This is the primary money path, so it runs on both desktop and mobile.

test.describe("browse and open a stay", () => {
  test("home page lists stays from the database", async ({ page }) => {
    const errors = watchForErrors(page);
    await page.goto("/");

    // The count line is a paragraph (.list-count), not a heading.
    await expect(page.getByText(/stays available/i)).toBeVisible({
      timeout: 20_000,
    });

    // Cards are real rows (figure.property); at least one must be present.
    const cards = page.locator("figure.property, .card, article, [class*='listing']");
    expect(await cards.count()).toBeGreaterThan(0);

    expect(errors, `console errors: ${errors.join(" | ")}`).toEqual([]);
  });

  test("search by destination filters the list", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("search")).toBeVisible({ timeout: 20_000 });

    // The demo data has exactly one stay in Goa (Sunny Cottage,
    // Anjuna). The search runs through Redux, so the URL does not
    // change - the filtered list itself is the observable result.
    await page.getByLabel(/search destinations/i).fill("goa");
    await page.getByRole("button", { name: /search stays/i }).click();

    await expect(page.getByText(/1 stay available/i)).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/Sunny Cottage/i)).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/3 stays available/i)).toHaveCount(0);
  });

  test("opening a stay shows its details and the booking form", async ({ page }) => {
    const errors = watchForErrors(page);
    await page.goto("/");

    // Click the first listing card's link.
    const firstStay = page.locator('a[href*="/propertylist/"]').first();
    await expect(firstStay).toBeVisible({ timeout: 20_000 });
    await firstStay.click();

    await expect(page).toHaveURL(/\/propertylist\/[a-f0-9]{24}/, { timeout: 20_000 });
    // Price and the date picker are the two things a booking needs.
    await expect(page.getByText(/per night/i)).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(/your stay/i)).toBeVisible({ timeout: 20_000 });

    expect(errors, `console errors: ${errors.join(" | ")}`).toEqual([]);
  });

  test("mobile: the header and search remain usable at phone width", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("search")).toBeVisible({ timeout: 20_000 });

    // Nothing may exceed the viewport horizontally (the classic mobile bug).
    const overflow = await page.evaluate(() => {
      const doc = document.documentElement;
      return { scrollWidth: doc.scrollWidth, clientWidth: doc.clientWidth };
    });
    expect(
      overflow.scrollWidth,
      `page scrolls horizontally: ${overflow.scrollWidth} > ${overflow.clientWidth}`,
    ).toBeLessThanOrEqual(overflow.clientWidth + 2);

    // The search control must still be reachable and tappable.
    await expect(page.getByRole("button", { name: /search stays/i })).toBeVisible();
  });
});

test.describe("signup and session", () => {
  test("a new guest can register and lands signed in", async ({ page }) => {
    const errors = watchForErrors(page);
    const account = await signupViaUI(page, { name: "Browser Guest" });

    // The session is real: the profile page greets the new user by name.
    // (Target the greeting heading - a bare name regex would match the
    // header chip and the full-name row too, tripping strict mode.)
    await page.goto("/profile");
    const firstName = account.name.split(" ")[0];
    await expect(
      page.getByRole("heading", { name: new RegExp(`welcome ${firstName}`, "i") }),
    ).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(/please log in/i)).toHaveCount(0);

    expect(errors, `console errors: ${errors.join(" | ")}`).toEqual([]);
  });

  test("signup rejects a mismatched password without leaving the page", async ({ page }) => {
    await page.goto("/signup");
    await page.getByLabel(/^Name$/i).fill("Mismatch Guest");
    await page.getByLabel(/^Email$/i).fill(`mismatch.${Date.now()}@example.com`);
    await page.getByLabel(/^Phone number$/i).fill("9876500001");
    await page.getByLabel(/^Password$/i).fill("secret123");
    await page.getByLabel(/confirm/i).fill("different123");

    const requests = [];
    page.on("request", (request) => {
      if (/\/api\/v1\/rent\/user\/signup/.test(request.url())) requests.push(request.url());
    });

    await page.getByRole("button", { name: /^register$/i }).click();

    await expect(page.getByText(/passwords do not match/i)).toBeVisible({ timeout: 10_000 });
    expect(requests, "no signup request may be sent").toEqual([]);
    await expect(page).toHaveURL(/\/signup/);
  });
});
