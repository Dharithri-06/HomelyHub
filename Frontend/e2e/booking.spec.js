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

// First free 3-night window at least `minOffset` days out, from the
// listing's own availability endpoint. Earlier runs of this suite
// leave confirmed bookings behind, so a fixed "today + 40" would
// eventually land on greyed-out days and silently select nothing.
const pickFreeWindow = async (page) => {
  const propertyId = page.url().split("/").filter(Boolean).pop();
  const res = await page.request.get(`/api/v1/rent/listing/${propertyId}/availability`);
  const body = res.ok() ? await res.json() : {};
  const blocked = body?.data?.blockedRanges || [];

  const start = new Date();
  start.setDate(start.getDate() + 40);
  for (let i = 0; i < 90; i += 1) {
    const end = new Date(start);
    end.setDate(start.getDate() + 3);
    const free = blocked.every((range) => {
      const from = new Date(range.fromDate);
      const to = new Date(range.toDate);
      return !(start < to && end > from);
    });
    if (free) return start;
    start.setDate(start.getDate() + 1);
  }
  throw new Error(`no free 3-night window found in the next 90 days for ${propertyId}`);
};

const pickStayDates = async (page) => {
  const target = await pickFreeWindow(page);
  const wantedMonth = target.toLocaleString("en-US", { month: "short" });
  const wantedYear = String(target.getFullYear());

  // antd RangePicker: open, then choose the computed free window.
  const picker = page.locator(".ant-picker input").first();
  await picker.click();

  // Advance until the LEFT panel shows the target month, so the first
  // matching day cells belong to the right month. antd hides the left
  // panel's own "next" button (only the right panel's is visible), so
  // a bare `.first()` would wait on a hidden button forever - always
  // click the visible one. Bounded: no unbounded recursion.
  for (let attempt = 0; attempt < 24; attempt += 1) {
    const headers = await page.locator(".ant-picker-header-view").allTextContents();
    const left = headers[0] || "";
    if (left.includes(wantedMonth) && left.includes(wantedYear)) break;
    await page.locator(".ant-picker-header-next-btn:visible").first().click();
    await page.waitForTimeout(200);
    if (attempt === 23) {
      throw new Error(
        `date picker never reached ${wantedMonth} ${wantedYear} (left panel shows "${left}")`,
      );
    }
  }

  const checkout = new Date(target);
  checkout.setDate(target.getDate() + 3);
  const checkoutNextMonth = checkout.getMonth() !== target.getMonth();

  // Check-in lives in the left panel; the checkout date is in the
  // right panel only when it rolls into the next month.
  const checkInPanel = page.locator(".ant-picker-date-panel").nth(0);
  const checkOutPanel = page.locator(".ant-picker-date-panel").nth(checkoutNextMonth ? 1 : 0);
  // Dispatch the pointer sequence directly: the popup is absolutely
  // positioned and antd re-anchors it while Playwright scrolls the
  // long page into view, so a normal hit-test click races the move
  // and lands on the page background instead of the cell.
  const clickDay = async (panel, date) => {
    const cell = panel
      .locator(".ant-picker-cell-in-view:not(.ant-picker-cell-disabled)")
      .filter({ hasText: new RegExp(`^${date.getDate()}$`) })
      .first();
    await cell.evaluate((node) => {
      for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"]) {
        node.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, view: window }));
      }
    });
  };
  await clickDay(checkInPanel, target);
  await clickDay(checkOutPanel, checkout);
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

    // The booking is real: it appears in My bookings. Each booking is
    // rendered as a button card (clicking it opens the detail page).
    await page.goto("/user/mybookings");
    await expect(page.getByText(/nothing booked yet/i)).toHaveCount(0, { timeout: 20_000 });
    await expect(
      page.getByRole("button", { name: /nights/i }).first(),
    ).toBeVisible({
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
    // An anonymous guest never sees "Reserve": the form offers
    // "Log in to book" instead and routes to the login page.
    const bookButton = page.getByRole("button", { name: /log in to book|reserve/i }).first();
    await bookButton.click();

    // The app must send an anonymous guest to login, never to payment.
    await expect(page).toHaveURL(/\/login/, { timeout: 20_000 });
    await expect(page).not.toHaveURL(/\/payment\//);
    await expect(page.getByRole("button", { name: /^login$/i })).toBeVisible({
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
