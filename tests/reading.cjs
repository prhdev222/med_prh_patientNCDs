// Run with an installed puppeteer-core and CHROME_PATH pointing to Chrome.
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const puppeteer = require('puppeteer-core');

(async () => {
    const browser = await puppeteer.launch({
        executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
        headless: true,
    });
    try {
        const page = await browser.newPage();
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.setRequestInterception(true);
        page.on('request', request => request.url().startsWith('file:') ? request.continue() : request.abort());
        await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
        const url = pathToFileURL(path.resolve(__dirname, '../index.html')).href;
        await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }, { name: 'prefers-reduced-motion', value: 'reduce' }]);
        await page.goto(url);
        await page.evaluate(() => localStorage.clear());
        await page.reload();
        assert.equal(await page.$eval('html', el => el.dataset.theme), 'dark');
        await page.click('#theme-toggle');
        assert.equal(await page.$eval('html', el => el.dataset.theme), 'light');
        await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }, { name: 'prefers-reduced-motion', value: 'reduce' }]);
        await page.click('#text-larger');
        await page.click('#text-larger');
        assert.equal(await page.$eval('#text-larger', el => el.disabled), true);
        await page.reload();
        assert.equal(await page.$eval('#text-size', el => el.textContent), '150%');
        assert.equal(await page.$eval('html', el => el.dataset.theme), 'light');

        for (const width of [320, 375, 768, 1280]) {
            await page.setViewport({ width, height: 850 });
            for (const size of [100, 125, 150]) {
                await page.click('#text-reset');
                for (let n = 100; n < size; n += 25) await page.click('#text-larger');
                for (const theme of ['light', 'dark']) {
                    if (await page.$eval('html', el => el.dataset.theme) !== theme) await page.click('#theme-toggle');
                    for (let index = 0; index < 10; index++) {
                        if (width <= 768) {
                            await page.click('.mobile-menu-toggle');
                            assert.equal(await page.$eval('.mobile-menu-toggle', el => el.getAttribute('aria-expanded')), 'true');
                        }
                        await page.click(`.nav-tab:nth-child(${index + 1})`);
                        assert.equal(await page.$$eval('.content-section.active', els => els.length), 1);
                        assert.equal(await page.$eval('.mobile-menu-toggle', el => el.getAttribute('aria-expanded')), 'false');
                        const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
                        assert.equal(overflow, false, `Page overflow: width=${width}, size=${size}, theme=${theme}, section=${index}`);
                    }
                }
            }
        }

        await page.setViewport({ width: 375, height: 850 });
        await page.click('.mobile-menu-toggle');
        await page.click('.nav-tab:nth-child(9)');
        await page.type('#weight', '70');
        await page.type('#height', '170');
        await page.click('button[onclick="calculateBMI()"]');
        assert.match(await page.$eval('#bmi-result', el => el.textContent), /24\.2/);
        await page.type('#carb-search', 'ข้าว');
        await page.click('button[onclick="searchCarb()"]');
        assert.ok(await page.$$eval('#carb-result .food-item', els => els.length) > 0);
        await page.type('#food-search', 'ข้าว');
        await page.click('button[onclick="searchFood()"]');
        assert.ok(await page.$$eval('#food-result .food-item', els => els.length) > 0);
        assert.equal(await page.$$eval('a[href="https://pubhtml5.com/nquz/ktrw/"]', els => els.length), 2);
        assert.equal(await page.$eval('html', el => el.scrollWidth > innerWidth), false);
        await page.evaluate(() => scrollTo(0, 0));
        await page.screenshot({ path: '/tmp/ncd-mobile-dark.png' });

        await page.click('#text-reset');
        assert.equal(await page.$eval('#text-smaller', el => el.disabled), true);
        await page.focus('#theme-toggle');
        await page.keyboard.press('Space');
        assert.equal(await page.$eval('#theme-toggle', el => el.getAttribute('aria-pressed')), 'false');

        await page.evaluate(() => {
            localStorage.setItem('ncd-text-size', '999');
            localStorage.setItem('ncd-theme', 'invalid');
        });
        await page.reload();
        assert.equal(await page.$eval('#text-size', el => el.textContent), '100%');
        assert.equal(await page.$eval('html', el => el.dataset.theme), 'light');

        await page.evaluateOnNewDocument(() => {
            Object.defineProperty(window, 'localStorage', { get() { throw new Error('Storage blocked'); } });
        });
        await page.reload();
        await page.click('#text-larger');
        await page.click('#theme-toggle');
        assert.equal(await page.$eval('#text-size', el => el.textContent), '125%');
        assert.equal(await page.$eval('html', el => el.dataset.theme), 'dark');
        assert.deepEqual(errors, []);
        console.log('PASS: 240 responsive combinations, navigation, persistence, system theme, keyboard, blocked storage, BMI, food search, and book links.');
    } finally {
        await browser.close();
    }
})().catch(error => { console.error(error); process.exitCode = 1; });
