const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const puppeteer = require('puppeteer-core');

// Run only against `wrangler pages dev`; never add fixtures to production statistics.
(async () => {
  const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
  try {
    const context = vm.createContext({});
    vm.runInContext(fs.readFileSync(path.resolve(__dirname, '../apps-script/Code.gs'), 'utf8'), context);
    const answers = JSON.parse(vm.runInContext('JSON.stringify(QUIZ.map(q => q.correct))', context));
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.evaluateOnNewDocument(() => {
      window.savedRequests = [];
      const realFetch = window.fetch;
      window.fetch = async (url, options) => {
        if (url !== '/api/quiz') return realFetch(url, options);
        window.savedRequests.push(JSON.parse(options.body));
        const response = await realFetch(url, options);
        if (window.savedRequests.length === 1 && response.ok) throw new TypeError('Simulate losing the response after a successful write');
        return response;
      };
    });
    await page.goto('http://localhost:8789/');
    await page.setViewport({ width: 375, height: 850 });
    await page.click('#consent');
    await page.type('#age', '70');
    await page.type('#temple', 'วัดทดสอบในเครื่อง');
    await page.click('#quiz-next');
    for (let i = 0; i < answers.length; i++) {
      await page.click(`input[name="q${i}"][value="${answers[i]}"]`);
      if (i < answers.length - 1) await page.click('#quiz-next');
    }
    await page.click('#submit');
    await page.waitForFunction(() => document.getElementById('status').textContent.includes('ยังยืนยัน'));
    assert.equal(await page.$eval('#submit', element => element.disabled), false);
    assert.equal(await page.$eval('[data-voice-field="age"]', element => element.disabled), true);
    await page.click('#submit');
    await page.waitForSelector('#result:not([hidden])');
    assert.match(await page.$eval('#result-title', element => element.textContent), /10 \/ 10.*ดีเยี่ยม/);
    assert.equal(await page.$eval('#status', element => element.textContent), 'บันทึกคำตอบแล้ว');
    const payloads = await page.evaluate(() => savedRequests);
    assert.equal(payloads.length, 2);
    assert.deepEqual(payloads[0], payloads[1]);
    assert.deepEqual(payloads[1].answers, answers);
    assert.deepEqual(errors, []);
    for (const width of [320, 375, 1280]) {
      await page.setViewport({ width, height: 850 });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    }
    await page.screenshot({ path: '/tmp/ncd-d1-local-result.png' });
    console.log('PASS: Chrome → Pages Worker → local D1, lost response followed by successful retry with the same ID, score, and mobile result layout.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
