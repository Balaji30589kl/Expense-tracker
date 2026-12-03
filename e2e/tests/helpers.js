const fs = require("fs");
const { expect } = require("@playwright/test");
const config = require("../playwright.config");

const API = `${config.metadata.apiUrl}/api`;

async function signUp(page, { username, email, password = "secret123" }) {
  await page.getByRole("button", { name: "Sign Up" }).click();
  await page.fill("#username", username);
  await page.fill("#email", email);
  await page.fill("#password", password);
  await page.click("button[type=submit]");
  await expect(page.locator(".alert-success")).toContainText("Account created");
}

async function signIn(page, email, password = "secret123") {
  await page.fill("#email", email);
  await page.fill("#password", password);
  await page.click("button[type=submit]");
}

// Opens the app and lands on the dashboard of a brand-new account.
async function newUserDashboard(page, username) {
  const email = `${username}-${Date.now()}@x.com`;
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Sign In" })).toBeVisible();
  await signUp(page, { username, email });
  await signIn(page, email);
  await expect(page.locator(".navigationContainer")).toBeVisible();
  return email;
}

// Adds a transaction through the form and waits for the save + re-fetch to finish.
async function addTransaction(page, { description, amount, type = "Income", category, date }) {
  await page.fill("#description", description);
  await page.fill("#amount", String(amount));
  await page.selectOption("#type", type);
  if (category) await page.selectOption("#category", category);
  if (date) await page.fill("#date", date);
  const posted = page.waitForResponse((r) => r.url().endsWith("/api/transactions") && r.request().method() === "POST");
  const refetched = page.waitForResponse((r) => r.url().includes("/api/transactions/summary"));
  await page.click(".FormContinaer button[type=submit]");
  const response = await posted;
  if (response.ok()) await refetched;
  await expect(page.locator(".FormContinaer button[type=submit]")).toBeEnabled();
  return response;
}

const totals = async (page) => ({
  income: await page.locator(".total.income p").innerText(),
  expense: await page.locator(".total.expenses p").innerText(),
  balance: await page.locator(".total.balance p").first().innerText(),
});

const rowNames = (page) => page.locator(".transaction .transaction-name").allInnerTexts();
const row = (page, text) => page.locator(".transaction", { has: page.locator(".transaction-name", { hasText: new RegExp(`^${text}$`) }) });

function readLastEmail() {
  return JSON.parse(fs.readFileSync(config.metadata.mailFile, "utf8"));
}
function clearMailbox() {
  fs.rmSync(config.metadata.mailFile, { force: true });
}

// YYYY-MM-DD in local time, n days ago
function localDay(daysAgo = 0) {
  const d = new Date(Date.now() - daysAgo * 86400000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

module.exports = { API, signUp, signIn, newUserDashboard, addTransaction, totals, rowNames, row, readLastEmail, clearMailbox, localDay };
