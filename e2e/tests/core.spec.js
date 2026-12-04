// Core user journeys, run in order on one browser page (like a real user session).
const { test, expect } = require("@playwright/test");
const { API, signUp, signIn, addTransaction, totals, rowNames, row } = require("./helpers");

test.describe.configure({ mode: "serial" });

let context;
let page;
const consoleProblems = [];
const ALICE = `alice-${Date.now()}@x.com`;

test.beforeAll(async ({ browser }) => {
  context = await browser.newContext();
  page = await context.newPage();
  page.on("console", (m) => (m.type() === "error" || m.type() === "warning") && consoleProblems.push(`${m.type()}: ${m.text()}`));
  page.on("pageerror", (e) => consoleProblems.push(`pageerror: ${e.message}`));
});

test.afterAll(async () => {
  await context.close();
});

test("first load checks the session, then shows Sign In", async () => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Sign In" })).toBeVisible();
});

test("sign-up validates the password length in the form", async () => {
  await page.getByRole("button", { name: "Sign Up" }).click();
  await page.fill("#username", "alice");
  await page.fill("#email", ALICE);
  await page.fill("#password", "123");
  await page.$eval("form", (f) => f.dispatchEvent(new Event("submit", { cancelable: true, bubbles: true })));
  await expect(page.locator(".alert-danger")).toContainText("at least 6");
});

test("sign-up succeeds and returns to Sign In with a success message", async () => {
  await page.fill("#password", "secret123");
  await page.click("button[type=submit]");
  await expect(page.locator(".alert-success")).toContainText("Account created");
  await expect(page.getByRole("heading", { name: "Sign In" })).toBeVisible();
});

test("a duplicate email (different case) is rejected", async () => {
  await page.getByRole("button", { name: "Sign Up" }).click();
  await page.fill("#username", "alice2");
  await page.fill("#email", ALICE.toUpperCase());
  await page.fill("#password", "secret123");
  await page.click("button[type=submit]");
  await expect(page.locator(".alert-danger")).toContainText("already exists");
  await page.click(".auth-toggle-link");
});

test("a wrong password shows a generic error", async () => {
  await signIn(page, ALICE, "wrongpass");
  await expect(page.locator(".alert-danger")).toContainText("Invalid email or password");
});

test("sign-in opens an empty dashboard with ₹0.00 totals", async () => {
  await signIn(page, ALICE);
  await expect(page.locator(".nav-user")).toContainText("alice");
  expect(await totals(page)).toMatchObject({ income: "₹0.00", balance: "₹0.00" });
  await expect(page.locator(".empty-state")).toContainText("No transactions");
  await expect(page.locator(".chart-empty")).toBeVisible();
});

test("session cookies are httpOnly and nothing is kept in localStorage", async () => {
  expect(await page.evaluate(() => Object.keys(localStorage))).toEqual([]);
  const cookies = await context.cookies();
  const access = cookies.find((c) => c.name === "et_session");
  const refresh = cookies.find((c) => c.name === "et_refresh");
  expect(access).toMatchObject({ httpOnly: true, sameSite: "Lax", path: "/" });
  expect(refresh).toMatchObject({ httpOnly: true, sameSite: "Lax", path: "/api/auth" });
  expect(await page.evaluate(() => document.cookie)).toBe("");
});

test("adding seven transactions gives exact totals with Indian digit grouping", async () => {
  const data = [
    ["t1", 100000, "Income"], ["t2", 250.5, "Expense"], ["t3", 300, "Income"], ["t4", 49.75, "Expense"],
    ["t5", 1200, "Expense"], ["t6", 10, "Income"], ["t7", 99.99, "Expense"],
  ];
  for (const [description, amount, type] of data) await addTransaction(page, { description, amount, type });
  await expect(page.locator(".total.income p")).toHaveText("₹1,00,310.00");
  expect(await totals(page)).toMatchObject({ expense: "₹1,600.24", balance: "₹98,709.76" });
});

test("the form resets after adding", async () => {
  await expect(page.locator("#description")).toHaveValue("");
  await expect(page.locator("#amount")).toHaveValue("");
});

test("server-side pagination: page 1 = newest five, page 2 = the rest", async () => {
  expect(await rowNames(page)).toEqual(["t7", "t6", "t5", "t4", "t3"]);
  await page.click(".pagination button:has-text('2')");
  await expect(page.locator(".transaction")).toHaveCount(2);
  expect(await rowNames(page)).toEqual(["t2", "t1"]);
});

test("rows show formatted amount, date and category", async () => {
  const t1 = row(page, "t1");
  await expect(t1.locator(".transaction-amount")).toHaveText("₹1,00,000.00");
  await expect(t1.locator(".transaction-date")).toHaveText(/\d{2} \w{3} \d{4}/);
  await expect(t1.locator(".transaction-category")).toHaveText("Other");
});

test("the Income filter shows only income, resets to page 1, and leaves totals alone", async () => {
  await page.click("button.nav-item-btn:has-text('Only Income')");
  await expect(page.locator(".transaction")).toHaveCount(3);
  await expect(page.locator(".transaction-type")).toHaveText(["Income", "Income", "Income"]);
  await expect(page.locator(".pagination")).toHaveCount(0);
  expect((await totals(page)).expense).toBe("₹1,600.24");
  await expect(page.locator("button.nav-item-btn:has-text('Only Income')")).toHaveAttribute("aria-pressed", "true");
});

test("with the Expense filter on, a new Income updates totals but not the list", async () => {
  await page.click("button.nav-item-btn:has-text('Only Expenses')");
  await expect(page.locator(".transaction-type").first()).toHaveText("Expense");
  await addTransaction(page, { description: "bonus", amount: 1000, type: "Income" });
  await expect(page.locator(".total.income p")).toHaveText("₹1,01,310.00");
  expect(await rowNames(page)).not.toContain("bonus");
  await page.click("button.nav-item-btn:has-text('All Transactions')");
  await expect(page.locator(".transaction-name").first()).toHaveText("bonus");
});

test("edit pre-fills the form and Cancel returns to Add mode", async () => {
  await row(page, "t6").getByRole("button", { name: "Update" }).click();
  await expect(page.getByRole("heading", { name: "UPDATE TRANSACTION" })).toBeVisible();
  await expect(page.locator("#description")).toHaveValue("t6");
  await expect(page.locator("#amount")).toHaveValue("10");
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("heading", { name: "ADD TRANSACTION" })).toBeVisible();
  await expect(page.locator("#description")).toHaveValue("");
});

test("saving an edit keeps createdAt and the transaction date, and updates totals", async () => {
  const before = (await (await context.request.get(`${API}/transactions?limit=50`)).json()).items.find((t) => t.description === "t6");
  await row(page, "t6").getByRole("button", { name: "Update" }).click();
  await page.fill("#description", "t6-edited");
  await page.fill("#amount", "20");
  await page.click(".FormContinaer button[type=submit]");
  await expect(page.getByRole("heading", { name: "ADD TRANSACTION" })).toBeVisible();
  await expect(row(page, "t6-edited")).toBeVisible();
  const after = (await (await context.request.get(`${API}/transactions?limit=50`)).json()).items.find((t) => t.description === "t6-edited");
  expect(after.createdAt).toBe(before.createdAt);
  expect(after.occurredAt).toBe(before.occurredAt); // date untouched -> not sent
  expect(after.amount).toBe(20);
  await expect(page.locator(".total.income p")).toHaveText("₹1,01,320.00");
});

test("edit validation: an amount of 0 shows an inline error", async () => {
  await row(page, "t4").getByRole("button", { name: "Update" }).click();
  await page.fill("#amount", "0");
  await page.$eval(".FormContinaer form", (f) => f.dispatchEvent(new Event("submit", { cancelable: true, bubbles: true })));
  await expect(page.locator(".FormContinaer .alert-danger")).toContainText("greater than 0");
  await page.getByRole("button", { name: "Cancel" }).click();
});

test("the delete dialog closes on Escape and on a backdrop click without deleting", async () => {
  const count = await page.locator(".transaction").count();
  await row(page, "t5").getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(await page.evaluate(() => document.querySelector(".app-modal").parentElement === document.body)).toBe(true);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await row(page, "t5").getByRole("button", { name: "Delete" }).click();
  await page.mouse.click(5, 5);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".transaction")).toHaveCount(count);
});

test("confirming a delete removes the item and updates totals", async () => {
  await row(page, "t5").getByRole("button", { name: "Delete" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Confirm" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".total.expenses p")).toHaveText("₹400.24");
  expect(await rowNames(page)).not.toContain("t5");
});

test("deleting the last items of the last page moves back a page", async () => {
  await page.click(".pagination button:has-text('2')");
  await expect(page.locator(".transaction")).toHaveCount(2);
  for (let i = 0; i < 2; i++) {
    const deleted = page.waitForResponse((r) => r.request().method() === "DELETE");
    const reloaded = page.waitForResponse((r) => r.url().includes("/api/transactions?"));
    await page.locator(".transaction").first().getByRole("button", { name: "Delete" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Confirm" }).click();
    await deleted;
    await reloaded;
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
  await expect(page.locator(".transaction")).toHaveCount(5);
  await expect(page.locator(".pagination")).toHaveCount(0);
});

test("deleting the transaction being edited exits edit mode", async () => {
  await page.locator(".transaction").first().getByRole("button", { name: "Update" }).click();
  await expect(page.getByRole("heading", { name: "UPDATE TRANSACTION" })).toBeVisible();
  await page.locator(".transaction").first().getByRole("button", { name: "Delete" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Confirm" }).click();
  await expect(page.getByRole("heading", { name: "ADD TRANSACTION" })).toBeVisible();
});

test("a reload keeps the user signed in", async () => {
  await page.reload();
  await expect(page.locator(".navigationContainer")).toBeVisible();
});

test("filters are keyboard accessible", async () => {
  await page.focus("button.nav-item-btn:has-text('Only Income')");
  await page.keyboard.press("Enter");
  await expect(page.locator("button.nav-item-btn.active")).toContainText("Income");
  await page.click("button.nav-item-btn:has-text('All Transactions')");
});

test("auth page styles don't leak into the dashboard", async () => {
  const width = await page.$eval(".nav-user .btn-outline-danger", (b) => parseFloat(getComputedStyle(b).width));
  expect(width).toBeGreaterThan(0);
  expect(width).toBeLessThan(200);
});

test("an expired access token is renewed silently by the refresh token", async () => {
  await context.clearCookies({ name: "et_session" }); // as if the 15-minute token expired
  const refreshed = page.waitForResponse((r) => r.url().endsWith("/api/auth/refresh"));
  await page.click("button.nav-item-btn:has-text('Only Expenses')");
  expect((await refreshed).status()).toBe(200);
  await expect(page.locator(".transaction-type").first()).toHaveText("Expense");
  await expect(page.locator(".navigationContainer")).toBeVisible();
  expect((await context.cookies()).some((c) => c.name === "et_session")).toBe(true);
  await page.click("button.nav-item-btn:has-text('All Transactions')");
});

test("when the whole session is gone, the next action shows Sign In with a notice", async () => {
  await context.clearCookies();
  await page.click("button.nav-item-btn:has-text('Only Expenses')");
  await expect(page.locator(".alert-success")).toContainText("session has expired");
});

test("a second user sees none of the first user's data", async () => {
  const bob = `bob-${Date.now()}@x.com`;
  await signUp(page, { username: "bob", email: bob });
  await signIn(page, bob);
  await expect(page.locator(".navigationContainer")).toBeVisible();
  await expect(page.locator(".empty-state")).toContainText("No transactions");
  expect((await totals(page)).income).toBe("₹0.00");
});

test("sign-out returns to Sign In, and a reload stays signed out", async () => {
  await page.getByRole("button", { name: "Sign Out" }).click();
  await expect(page.getByRole("heading", { name: "Sign In" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Sign In" })).toBeVisible();
});

test("a legacy v1 account signs in and its migrated transaction is shown", async () => {
  await signIn(page, "LEGACY@x.com", "plain123");
  await expect(page.locator(".navigationContainer")).toBeVisible();
  const legacy = row(page, "Old v1 salary");
  await expect(legacy.locator(".transaction-amount")).toHaveText("₹5,000.00"); // float rupees -> paise
  await expect(legacy.locator(".transaction-date")).toContainText("2024"); // occurredAt from createdAt
  await expect(legacy.locator(".transaction-category")).toHaveText("Other");
  await page.getByRole("button", { name: "Sign Out" }).click();
  // The plaintext password was upgraded to bcrypt and still works.
  await signIn(page, "legacy@x.com", "plain123");
  await expect(page.locator(".navigationContainer")).toBeVisible();
  await page.getByRole("button", { name: "Sign Out" }).click();
});

test("if the server is unreachable, the user gets a clear message", async () => {
  await signIn(page, ALICE);
  await expect(page.locator(".navigationContainer")).toBeVisible();
  await context.route(`${API}/transactions**`, (route) => route.abort("connectionrefused"));
  await page.fill("#description", "offline");
  await page.fill("#amount", "5");
  await page.click(".FormContinaer button[type=submit]");
  await expect(page.locator(".FormContinaer .alert-danger")).toContainText("Cannot reach the server");
  await context.unroute(`${API}/transactions**`);
});

test("no unexpected errors were logged in the browser console", async () => {
  // Expected noise: failed requests the tests caused on purpose (401/400/409, aborted).
  const unexpected = consoleProblems.filter((m) => !/ERR_CONNECTION_REFUSED|ERR_FAILED|Failed to load resource|401|409|400/.test(m));
  expect(unexpected).toEqual([]);
});
