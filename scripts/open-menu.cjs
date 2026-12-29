/** Opens a category of the dashboard's menu. A click before the page's scripts have loaded does nothing, so it tries again. */
module.exports = async function openMenu(page, name) {
  const button = page.getByRole("navigation", { name: "Main" }).getByRole("button", { name, exact: true });
  for (let i = 0; i < 20; i++) {
    if ((await button.getAttribute("aria-expanded")) === "true") return;
    await button.click();
    await page.waitForTimeout(400);
  }
  throw new Error(`The menu's ${name} doesn't open`);
};
