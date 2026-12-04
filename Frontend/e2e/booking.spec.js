import { expect, test } from "@playwright/test";
import { loginViaUI, signupViaUI, watchForErrors } from "./helpers.js";

// The complete money path: choose dates, reach checkout, pay, then find
// the booking in "My bookings" and open it.
//
// The API must run in simulated-payment mode (the default for
// `npm run dev:embedded`). No real money is involved; the booking is
// stored with provider "simulated" so it can never be mistaken for a
// real charge.

const DATE_INPUT = '[id="booking-dates"]';

const pickStayDates = async (page) => {
  // antd RangePicker: open, then choose two future days in the current
  // month, moving forward a month if today is near the end.
  const picker = page.locator(".ant-picker input").first();
  await picker.click();

  const today = new Date();
  const target = new Date(today);
  target.setDate(today.getDate() + 40);

  const navigateToMonth = async () => {
    const heading = page.locator(".ant-picker-header-view").first();
    const shown = await heading.textContent();
    const wantedMonth = target.toLocaleString("en-US", { month: "short" });
    const wantedYear = String(target.getFullYear());
    if (shown && shown.includes(wantedMonth) && shown.includes(wantedYear)) return;
    await page.locator(".ant-picker-header-next-btn").first().click();
    await page.waitForTimeout(250);
    await navigateToMonth();
  };

  await navigateToMonth();

  const day = String(target.getDate());
  const cells = page.locator(".ant-picker-cell-in-view");
  // Pick check-in, then three nights later.
  await cells.filter({ hasText: new RegExp(`^${day}$`) }).first().click();
  const checkout = new Date(target);
  checkout.setDate(target.getDate() + 3);
  await page.locator(".ant-picker-cell-in-view").filter({
    hasText: new RegExp(`^${checkout.getDate()}$`),
  }).first().click();
};

test.describe("booking journey", () => {
  test("a signed-in guest completes a simulated payment and sees the booking", async ({ page }) => {
    const errors = watchForErrors(page);
    await signupViaUI(page, { name: "Booking Guest" });

    // Open any stay.
    await page.goto("/");
    const firstStay = page.locator('a[href*="/propertylist/"]').first();
    await expect(firstStay).toBeVisible({ timeout: 20_000 });
    await firstStay.click();
    await expect(page).toHaveURL(/\/propertylist\//, { timeout: 20_000 });

    await pickStayDates(page);

    // Continue to checkout.
    const bookButton = page.getByRole("button", { name: /^reserve/i }).first();
    await expect(bookButton).toBeVisible({ timeout: 15_000 });
    await bookButton.click();

    // Checkout shows the server-computed total.
    await expect(page).toHaveURL(/\/payment\//, { timeout: 25_000 });
    await expect(page.getByText(/total|amount/i).first()).toBeVisible({ timeout: 15_000 });

    // No gateway keys here, so the page offers the simulated path and
    // says so plainly (it must never pretend a real charge happened).
    const payButton = page.getByRole("button", { name: /simulate successful payment/i });
    await expect(payButton).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/no real money can be charged/i)).toBeVisible();
    await payButton.click();

    // Success navigates straight to the confirmed booking.
    await expect(page).toHaveURL(/\/user\/mybookings\/[a-f0-9]{24}/, { timeout: 30_000 });
    await expect(page.getByText(/confirmed/i).first()).toBeVisible({ timeout: 20_000 });

    // The booking is real: it appears in My bookings.
    await page.goto("/user/mybookings");
    await expect(page.getByText(/nothing booked yet/i)).toHaveCount(0, { timeout: 20_000 });
    await expect(page.locator('a[href*="/user/mybookings/"]').first()).toBeVisible({
      timeout: 20_000,
    });

    expect(errors, `console errors: ${errors.join(" | ")}`).toEqual([]);
  });

  test("a stay cannot be booked by a guest who is not logged in", async ({ page }) => {
    await page.goto("/");
    const firstStay = page.locator('a[href*="/propertylist/"]').first();
    await expect(firstStay).toBeVisible({ timeout: 20_000 });
    await firstStay.click();
    await expect(page).toHaveURL(/\/propertylist\//, { timeout: 20_000 });

    await pickStayDates(page);
    const bookButton = page.getByRole("button", { name: /^reserve/i }).first();
    await bookButton.click();

    // The app must send an anonymous guest to login, never to payment.
    await expect(page).toHaveURL(/\/login/, { timeout: 20_000 });
    await expect(page.getByText(/log in to book|please log in/i)).toBeVisible({
      timeout: 10_000,
    });
  });
});

test.describe("authenticated pages", () => {
  test("profile, bookings and host dashboard render for a real account", async ({ page }) => {
    const account = await signupViaUI(page, { name: "Pages Guest" });

    await page.goto("/profile");
    await expect(page.getByText(/member since/i)).toBeVisible({ timeout: 20_000 });

    await page.goto("/user/mybookings");
    await expect(page.getByText(/my bookings/i).first()).toBeVisible({ timeout: 20_000 });

    await page.goto("/accomodation");
    await expect(page.getByText(/every place you|no place|list your/i).first()).toBeVisible({
      timeout: 20_000,
    });

    // Sign out, then confirm the protected page now asks for a login.
    await page.goto("/");
    const logout = page.getByRole("button", { name: /logout|sign out/i }).first();
    if (await logout.count()) {
      await logout.click();
      await page.goto("/profile");
      await expect(page.getByText(/please log in/i)).toBeVisible({ timeout: 15_000 });
    }
    expect(account.email).toContain("@");
  });

  test("login with a wrong password shows an error and stays put", async ({ page }) => {
    const account = await signupViaUI(page, { name: "Wrong Pass" });

    // Drop the session, then try the wrong password.
    await page.context().clearCookies();
    await loginViaUI(page, { email: account.email, password: "definitely-wrong" });

    await expect(page.getByText(/incorrect email or password/i)).toBeVisible({
      timeout: 15_000,
    });
    await expect(page).toHaveURL(/\/login/);
  });
});
