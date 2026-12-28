/**
 * For the browser tests: picks the nth day with free times in a booking page's calendar, counting from 0. The
 * calendar shows one month. Late in the month too few days can be left, and then this counts in the next one.
 */
module.exports = async function pickDay(page, n) {
  const days = page.locator('button[role="option"]:enabled');
  await days.first().waitFor();
  if ((await days.count()) <= n) await page.getByRole("button", { name: "Next month" }).click();
  await days.nth(n).click();
};
