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
        async function openReadingSettings() {
            assert.equal(await page.$eval('.reading-settings', el => el.open), false);
            assert.equal(await page.$eval('#theme-toggle', el => el.checkVisibility()), false);
            await page.focus('.reading-settings summary');
            await page.keyboard.press('Enter');
            assert.equal(await page.$eval('#theme-toggle', el => el.checkVisibility()), true);
            await page.click('.reading-settings summary');
            assert.equal(await page.$eval('#theme-toggle', el => el.checkVisibility()), false);
            await page.click('.reading-settings summary');
        }
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.setRequestInterception(true);
        page.on('request', request => request.url().startsWith('file:') ? request.continue() : request.abort());
        await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
        const url = pathToFileURL(path.resolve(__dirname, '../index.html')).href;
        await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }, { name: 'prefers-reduced-motion', value: 'reduce' }]);
        await page.goto(url);
        assert.equal(await page.$eval('#assistant-launcher img', el => el.complete && el.naturalWidth > 0), true);
        assert.equal(await page.$eval('#site-assistant', el => el.hidden), true);
        await page.click('#assistant-launcher');
        assert.equal(await page.$eval('.assistant-quiz-link', el => el.href), 'https://script.google.com/macros/s/AKfycbxHYMlFwvAA_iowKblI3qukhm9xeFmwrlZpuWlh-6SXETMsLMXEiC3r2BbLIq2sdMXZBQ/exec');
        assert.equal(await page.$eval('.assistant-quiz-link', el => el.target), '_blank');
        assert.equal(await page.$eval('.quiz-menu-link', el => el.href), await page.$eval('.assistant-quiz-link', el => el.href));
        assert.equal(await page.$eval('#assistant-question', el => el === document.activeElement), true);
        await page.type('#assistant-question', 'เบาหวานมีอาการอะไร');
        await page.keyboard.press('Enter');
        assert.ok(await page.$$eval('#assistant-answers article', els => els.length) > 0);
        assert.match(await page.$eval('#assistant-answers article h3', el => el.textContent), /เบาหวาน/);
        const excerpt = await page.$eval('#assistant-answers article blockquote', el => el.textContent);
        assert.match(excerpt, /อาการ/);
        assert.equal(await page.$$eval('.content-section', (els, text) => els.some(el => el.textContent.replace(/\s+/g, ' ').includes(text)), excerpt), true);
        await page.click('#assistant-answers article button');
        assert.equal(await page.$eval('#site-assistant', el => el.hidden), true);
        assert.equal(await page.$eval('.content-section.active', el => el.id), 'diabetes');
        assert.equal(await page.$eval('.nav-tab.active', el => el.textContent), 'โรคเบาหวาน');
        assert.equal(await page.evaluate(() => document.activeElement.closest('.content-section').id), 'diabetes');
        assert.equal(await page.evaluate(() => {
            const bounds = document.activeElement.getBoundingClientRect();
            return bounds.top < innerHeight && bounds.bottom > 0;
        }), true);
        await page.click('#assistant-launcher');
        for (const topic of ['ความดัน', 'นับคาร์บ', 'BMI']) {
            await page.click(`[data-assistant-query="${topic}"]`);
            assert.ok(await page.$$eval('#assistant-answers article', els => els.length) > 0);
        }
        await page.$eval('#assistant-question', el => { el.value = ''; });
        await page.type('#assistant-question', '<img src=x onerror=alert(1)>xyznotfound');
        await page.keyboard.press('Enter');
        assert.equal(await page.$('#assistant-answers img'), null);
        assert.match(await page.$eval('#assistant-answers', el => el.textContent), /ยังไม่พบข้อมูล/);
        for (const width of [320, 375, 768, 1280]) {
            await page.setViewport({ width, height: 600 });
            await page.evaluate(() => { document.documentElement.style.fontSize = '150%'; });
            const fits = await page.$eval('#site-assistant', el => {
                const bounds = el.getBoundingClientRect();
                const form = document.getElementById('assistant-form').getBoundingClientRect();
                return bounds.left >= 0 && bounds.top >= 0 && bounds.right <= innerWidth && bounds.bottom <= innerHeight && el.scrollWidth <= el.clientWidth && form.bottom <= innerHeight;
            });
            assert.equal(fits, true, `Assistant overflows at width ${width}`);
        }
        await page.setViewport({ width: 375, height: 800 });
        await page.$eval('#assistant-question', el => { el.value = ''; });
        await page.type('#assistant-question', 'เบาหวานมีอาการอะไร');
        await page.keyboard.press('Enter');
        await page.screenshot({ path: '/tmp/ncd-assistant.png' });
        await page.focus('#assistant-question');
        await page.keyboard.press('Escape');
        assert.equal(await page.$eval('#assistant-launcher', el => el === document.activeElement), true);
        await page.setViewport({ width: 1280, height: 850 });
        await page.evaluate(() => localStorage.clear());
        await page.reload();
        await openReadingSettings();
        assert.equal(await page.$eval('html', el => el.dataset.theme), 'dark');
        await page.click('#theme-toggle');
        assert.equal(await page.$eval('html', el => el.dataset.theme), 'light');
        await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }, { name: 'prefers-reduced-motion', value: 'reduce' }]);
        await page.click('#text-larger');
        await page.click('#text-larger');
        assert.equal(await page.$eval('#text-larger', el => el.disabled), true);
        await page.reload();
        await openReadingSettings();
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
        await openReadingSettings();
        assert.equal(await page.$eval('#text-size', el => el.textContent), '100%');
        assert.equal(await page.$eval('html', el => el.dataset.theme), 'light');

        await page.evaluateOnNewDocument(() => {
            Object.defineProperty(window, 'localStorage', { get() { throw new Error('Storage blocked'); } });
        });
        await page.reload();
        await openReadingSettings();
        await page.click('#text-larger');
        await page.click('#theme-toggle');
        assert.equal(await page.$eval('#text-size', el => el.textContent), '125%');
        assert.equal(await page.$eval('html', el => el.dataset.theme), 'dark');
        assert.deepEqual(errors, []);
        console.log('PASS: assistant search, source excerpts, navigation, keyboard, mobile layout, image, safe text rendering; collapsed settings, 240 responsive combinations, persistence, BMI, food search, and book links.');
    } finally {
        await browser.close();
    }
})().catch(error => { console.error(error); process.exitCode = 1; });
