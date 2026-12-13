const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const puppeteer = require('puppeteer-core');
const token = 'local-admin-token-for-development-only-12345678';

(async () => {
  const context = vm.createContext({});
  vm.runInContext(fs.readFileSync(path.resolve(__dirname, '../apps-script/Code.gs'), 'utf8'), context);
  const answers = JSON.parse(vm.runInContext('JSON.stringify(QUIZ.map(q => q.correct))', context));
  // Local fixtures only; never submit these records to the public website.
  for (const temple of ['<img src=x onerror="window.__xss=true">วัดทดสอบ', '=SUM(1,1)']) {
    const response = await fetch('http://localhost:8789/api/quiz', {
      method: 'POST', body: JSON.stringify({ id: crypto.randomUUID(), version: 'ncd-v2', consent: true, consentVersion: 'ncd-consent-v1', age: 70, temple, answers }),
    });
    assert.equal((await response.json()).ok, true);
  }
  const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const downloadDirectory = fs.mkdtempSync('/tmp/ncd-admin-csv-');
    const client = await page.createCDPSession();
    await client.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: downloadDirectory });
    await page.goto('http://localhost:8789/admin/');
    assert.equal(await page.$eval('#dashboard', e => e.hidden), true);
    const denied = await page.evaluate(async () => (await fetch('/api/admin/report')).status);
    assert.equal(denied, 401);
    await page.type('#password', 'wrong-admin-token-that-is-long-enough-123456789');
    await page.click('#sign-in');
    await page.waitForFunction(() => document.getElementById('status').textContent.includes('ไม่ถูกต้อง')).catch(async error => {
      console.error({ status: await page.$eval('#status', e => e.textContent), errors, url: page.url() });
      throw error;
    });
    assert.equal(await page.$eval('#dashboard', e => e.hidden), true);
    await page.type('#password', token);
    await page.click('#sign-in');
    await page.waitForSelector('#dashboard:not([hidden])');
    assert.equal(await page.$eval('#password', e => e.value), '');
    assert.match(await page.$eval('#rows', e => e.textContent), /<img src=x/);
    assert.match(await page.$eval('#rows', e => e.textContent), /ยินยอมแล้ว/);
    assert.equal(await page.$('#rows img'), null, 'Treat temple names as plain text');
    assert.equal(await page.evaluate(() => window.__xss), undefined);
    assert.equal(await page.evaluate(value => [...Object.values(localStorage), ...Object.values(sessionStorage)].includes(value), token), false);
    for (const theme of ['dark', 'light']) {
      await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: theme }]);
      for (const width of [320, 375, 1280]) {
        await page.setViewport({ width, height: 850 });
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      }
    }
    await page.evaluate(() => { document.getElementById('from').value = '2100-01-01'; document.getElementById('to').value = '2100-01-02'; });
    await page.click('#search');
    await page.waitForFunction(() => document.getElementById('count').textContent === '0');
    assert.match(await page.$eval('#rows', e => e.textContent), /ยังไม่มีข้อมูล/);
    await page.click('#reset-filters');
    await page.waitForFunction(() => document.getElementById('count').textContent !== '0');
    const csvResponse = page.waitForResponse(r => r.url().includes('/api/admin/export'));
    await page.click('#download');
    assert.equal((await csvResponse).status(), 200);
    await page.waitForFunction(() => document.getElementById('status').textContent.includes('ดาวน์โหลด CSV แล้ว'));
    let file;
    for (let attempt = 0; attempt < 30; attempt++) {
      file = fs.readdirSync(downloadDirectory).find(name => name.endsWith('.csv'));
      if (file) break;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.ok(file, 'The browser must download a CSV file');
    const bytes = fs.readFileSync(path.join(downloadDirectory, file));
    assert.deepEqual([...bytes.slice(0, 3)], [239, 187, 191]);
    assert.match(bytes.toString(), /'=SUM\(1,1\)/);
    assert.match(bytes.toString(), /ข้อ 10/);
    await page.screenshot({ path: '/tmp/ncd-admin-local.png' });
    const newPassword = 'Local-New-Admin-Password-123!';
    await page.click('#password-settings summary');
    await page.type('#current-password', 'incorrect-current-password');
    await page.type('#new-password', newPassword);
    await page.type('#confirm-password', newPassword);
    await page.click('#save-password');
    await page.waitForFunction(() => document.getElementById('password-status').textContent.includes('รหัสเดิมไม่ถูกต้อง'));
    await page.$eval('#current-password', element => { element.value = ''; });
    await page.type('#current-password', token);
    await page.$eval('#confirm-password', element => { element.value = 'mismatched-password-1234'; });
    await page.click('#save-password');
    assert.match(await page.$eval('#password-status', element => element.textContent), /ไม่ตรงกัน/);
    await page.$eval('#confirm-password', (element, value) => { element.value = value; }, newPassword);
    await page.click('#save-password');
    await page.waitForSelector('#login:not([hidden])');
    assert.match(await page.$eval('#status', element => element.textContent), /เปลี่ยนรหัสผู้ดูแลแล้ว/);
    assert.equal(await page.$eval('#new-password', element => element.value), '');
    assert.equal((await fetch('http://localhost:8789/api/admin/report', { headers: { Authorization: 'Bearer ' + token } })).status, 401);
    await page.type('#password', newPassword);
    await page.click('#sign-in');
    await page.waitForSelector('#dashboard:not([hidden])');
    const restored = await fetch('http://localhost:8789/api/admin/password', { method: 'POST', headers: { Authorization: 'Bearer ' + newPassword }, body: JSON.stringify({ currentPassword: newPassword, newPassword: token, confirmPassword: token }) });
    assert.equal(restored.status, 200, 'Restore the local test password for later test runs');
    await page.click('#logout');
    assert.equal(await page.$eval('#dashboard', e => e.hidden), true);
    assert.equal(await page.$eval('#rows', e => e.textContent), '');
    await page.reload();
    assert.equal(await page.$eval('#dashboard', e => e.hidden), true);
    assert.deepEqual(errors, []);
    console.log('PASS: local admin login, date filters, CSV, mobile layouts, password changes, old-password rejection, signing in with the new password, and logout.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
