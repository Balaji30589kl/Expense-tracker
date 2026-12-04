// Feature journeys: categories, dates, search & filters, CSV export, charts,
// dark mode and password reset. Each test uses its own fresh account.
const fs = require("fs");
const { test, expect } = require("@playwright/test");
const { newUserDashboard, addTransaction, rowNames, row, signIn, readLastEmail, clearMailbox, localDay } = require("./helpers");

test("categories follow the type, and a back-dated transaction sorts by its date", async ({ page }) => {
  await newUserDashboard(page, "cats");

  // Expense categories appear only for Expense; switching type resets an invalid choice.
  await page.selectOption("#type", "Expense");
  await expect(page.locator("#category option")).toContainText(["Food", "Rent"]);
  await page.selectOption("#category", "Food");
  await page.selectOption("#type", "Income");
  await expect(page.locator("#category")).toHaveValue("Other");
  await expect(page.locator("#category option", { hasText: "Salary" })).toHaveCount(1);

  // The date can't be in the future.
  await expect(page.locator("#date")).toHaveAttribute("max", localDay(0));

  await addTransaction(page, { description: "today lunch", amount: 150, type: "Expense", category: "Food" });
  await addTransaction(page, { description: "last week rent", amount: 9000, type: "Expense", category: "Rent", date: localDay(7) });
  await addTransaction(page, { description: "yesterday pay", amount: 50000, type: "Income", category: "Salary", date: localDay(1) });

  expect(await rowNames(page)).toEqual(["today lunch", "yesterday pay", "last week rent"]);
  await expect(row(page, "last week rent").locator(".transaction-category")).toHaveText("Rent");

  // Editing pre-fills category and date, and changing the date re-sorts the list.
  await row(page, "today lunch").getByRole("button", { name: "Update" }).click();
  await expect(page.locator("#category")).toHaveValue("Food");
  await expect(page.locator("#date")).toHaveValue(localDay(0));
  await page.fill("#date", localDay(10));
  await page.click(".FormContinaer button[type=submit]");
  await expect(page.getByRole("heading", { name: "ADD TRANSACTION" })).toBeVisible();
  await expect.poll(() => rowNames(page)).toEqual(["yesterday pay", "last week rent", "today lunch"]);
});

test("search, category and date-range filters combine and can be cleared", async ({ page }) => {
  await newUserDashboard(page, "filters");
  await addTransaction(page, { description: "Coffee beans", amount: 400, type: "Expense", category: "Food" });
  await addTransaction(page, { description: "coffee with team", amount: 250, type: "Expense", category: "Entertainment" });
  await addTransaction(page, { description: "Old coffee", amount: 90, type: "Expense", category: "Food", date: localDay(40) });
  await addTransaction(page, { description: "Salary", amount: 60000, type: "Income", category: "Salary" });

  await page.fill("#filter-q", "COFFEE");
  await expect.poll(() => rowNames(page)).toEqual(["coffee with team", "Coffee beans", "Old coffee"]); // newest first
  await expect(page.locator(".filter-count")).toHaveText("3 results");

  await page.selectOption("#filter-category", "Food");
  await expect.poll(() => rowNames(page)).toEqual(["Coffee beans", "Old coffee"]);

  await page.fill("#filter-from", localDay(7));
  await expect.poll(() => rowNames(page)).toEqual(["Coffee beans"]);

  // Totals are always all-time, whatever the filters.
  await expect(page.locator(".total.income p")).toHaveText("₹60,000.00");

  await page.fill("#filter-q", "no such thing");
  await expect(page.locator(".empty-state")).toHaveText("No transactions match these filters");

  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page.locator("#filter-q")).toHaveValue("");
  await expect.poll(() => rowNames(page)).toHaveLength(4);
});

test("Export CSV downloads exactly the filtered transactions", async ({ page }) => {
  await newUserDashboard(page, "csv");
  await addTransaction(page, { description: 'Dinner, "fancy"', amount: 1234.5, type: "Expense", category: "Food" });
  await addTransaction(page, { description: "=1+1", amount: 1, type: "Income" });
  await addTransaction(page, { description: "Bus", amount: 20, type: "Expense", category: "Transport" });

  await page.click("button.nav-item-btn:has-text('Only Expenses')");
  await expect(page.locator(".filter-count")).toHaveText("2 results");

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export CSV" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^transactions-\d{4}-\d{2}-\d{2}\.csv$/);
  const text = fs.readFileSync(await download.path(), "utf8").replace(/^﻿/, "");
  const lines = text.trim().split("\r\n");
  expect(lines[0]).toBe('"Date","Description","Category","Type","Amount (INR)"');
  expect(lines).toHaveLength(3); // header + 2 expenses (the income is filtered out)
  expect(text).toContain('"Dinner, ""fancy""","Food","Expense","1234.50"');
  expect(text).not.toContain("=1+1");
});

test("charts show monthly totals with a tooltip, a legend and a table view", async ({ page }) => {
  await newUserDashboard(page, "charts");
  await addTransaction(page, { description: "Pay", amount: 40000, type: "Income", category: "Salary" });
  await addTransaction(page, { description: "Rent", amount: 15000, type: "Expense", category: "Rent" });
  await addTransaction(page, { description: "Food", amount: 5000, type: "Expense", category: "Food" });

  const card = page.locator(".chart-card");
  await expect(card.getByRole("heading", { name: "Last 6 months" })).toBeVisible();
  await expect(card.locator(".chart-legend li")).toHaveText(["Income", "Expense"]);
  await expect(card.locator(".bar-income")).toHaveCount(1);
  await expect(card.locator(".bar-expense")).toHaveCount(1);

  // Hovering the current month shows its values; keyboard focus does the same.
  await card.locator(".chart-hit").last().hover();
  const tooltip = card.locator(".chart-tooltip");
  await expect(tooltip).toContainText("₹40,000.00");
  await expect(tooltip).toContainText("₹20,000.00");
  await expect(tooltip).toContainText("Net");

  // Expenses by category, largest first, with shares.
  await expect(card.locator(".category-name")).toHaveText(["Rent", "Food"]);
  await expect(card.locator(".category-value").first()).toContainText("75%");

  await card.getByRole("button", { name: "Table" }).click();
  await expect(card.locator("table").first()).toContainText("₹40,000.00");
  await expect(card.locator("table caption").first()).toHaveText("Income and expenses per month");
  await card.getByRole("button", { name: "Chart" }).click();
  await expect(card.locator("svg")).toBeVisible();
});

test("dark mode toggles, persists across reloads, and is applied before paint", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.getByRole("button", { name: "Switch to dark mode" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.locator("html")).toHaveAttribute("data-bs-theme", "dark");
  expect(await page.evaluate(() => localStorage.getItem("et-theme"))).toBe("dark");

  // The inline script sets the theme from the raw HTML, before React hydrates.
  const html = await (await page.request.get("/")).text();
  expect(html).toContain('localStorage.getItem("et-theme")');
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

  const email = await newUserDashboard(page, "dark");
  expect(email).toBeTruthy();
  const surface = await page.$eval(".FormContinaer", (el) => getComputedStyle(el).backgroundColor);
  expect(surface).toBe("rgb(25, 25, 25)");

  // Regression: a focused field must stay dark with light text (it used to turn
  // white while the text stayed light, so typed text was unreadable).
  for (const selector of ["#description", "#amount", "#filter-q"]) {
    await page.focus(selector);
    await page.keyboard.type("1");
    // Polled: the inputs animate their colours (CSS transition), so wait for the end state.
    const styleOf = () =>
      page.$eval(selector, (el) => `${getComputedStyle(el).backgroundColor} / ${getComputedStyle(el).color}`);
    await expect.poll(styleOf, { message: `${selector} focused colours` }).toBe("rgb(35, 35, 38) / rgb(231, 231, 234)");
  }
  await page.getByRole("button", { name: "Switch to light mode" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
});

test("forgot password: email link → new password → old sessions end", async ({ page, browser }) => {
  const email = await newUserDashboard(page, "reset");
  await page.getByRole("button", { name: "Sign Out" }).click();

  // A second device that stays signed in until the reset.
  const other = await browser.newContext();
  const otherPage = await other.newPage();
  await otherPage.goto("/");
  await signIn(otherPage, email);
  await expect(otherPage.locator(".navigationContainer")).toBeVisible();

  clearMailbox();
  await page.getByRole("button", { name: "Forgot password?" }).click();
  await page.fill("#forgot-email", email.toUpperCase());
  await page.getByRole("button", { name: "Send Reset Link" }).click();
  await expect(page.locator(".alert-success")).toContainText("If an account exists");

  await expect.poll(() => fs.existsSync(require("../playwright.config").metadata.mailFile)).toBe(true);
  const mail = readLastEmail();
  expect(mail.to).toBe(email);
  const link = mail.text.match(/https?:\/\/\S+/)[0];

  await page.goto(link);
  await expect(page.getByRole("heading", { name: "Choose a New Password" })).toBeVisible();
  await page.fill("#new-password", "brandnew1");
  await page.fill("#confirm-password", "different");
  await page.getByRole("button", { name: "Reset Password" }).click();
  await expect(page.locator(".alert-danger")).toContainText("do not match");
  await page.fill("#confirm-password", "brandnew1");
  await page.getByRole("button", { name: "Reset Password" }).click();
  await expect(page.locator(".alert-success")).toContainText("Your password has been reset");

  // The link is single-use.
  await page.goto(link);
  await page.fill("#new-password", "another12");
  await page.fill("#confirm-password", "another12");
  await page.getByRole("button", { name: "Reset Password" }).click();
  await expect(page.locator(".alert-danger")).toContainText("invalid or has expired");

  // Old password fails, new one works.
  await page.getByRole("link", { name: "Go to Sign In" }).click();
  await signIn(page, email, "secret123");
  await expect(page.locator(".alert-danger")).toContainText("Invalid email or password");
  await signIn(page, email, "brandnew1");
  await expect(page.locator(".navigationContainer")).toBeVisible();

  // The other device's refresh token was revoked: once its access token is gone,
  // it is signed out instead of being silently renewed.
  await other.clearCookies({ name: "et_session" });
  await otherPage.click("button.nav-item-btn:has-text('Only Income')");
  await expect(otherPage.locator(".alert-success")).toContainText("session has expired");
  await other.close();
});

test("a reset link without a valid token explains the problem", async ({ page }) => {
  await page.goto("/reset-password");
  await expect(page.locator(".alert-danger")).toContainText("invalid or has expired");
  await expect(page.locator("#new-password")).toHaveCount(0);
});
