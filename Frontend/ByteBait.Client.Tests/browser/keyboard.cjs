// Follow the browser's tab order and check that a keyboard player can see the focused link.
const assert = require("node:assert/strict");

async function tabTo(page, link) {
    await link.waitFor();
    const controls = await page.locator("a[href], button, input, select, textarea, [tabindex]").count();
    for (let i = 0; i <= controls + 1; i++) {
        await page.keyboard.press("Tab");
        if (await link.evaluate(el => el === document.activeElement)) {
            assert.ok(await link.evaluate(el => el.matches(":focus-visible") && getComputedStyle(el).outlineStyle !== "none"));
            return;
        }
    }
    assert.fail("Link was unreachable with Tab");
}

module.exports = { tabTo };
