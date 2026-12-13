const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { pathToFileURL } = require('node:url');

const rows = [];
let released = 0;
let failWrite = false;
let summary = null;
let summaryValues = [];
let summaryCreations = 0;
const sheet = {
  getLastRow: () => rows.length,
  appendRow: row => { if (failWrite) throw new Error('Write failed'); rows.push([...row]); },
  setFrozenRows() {},
  getRange: (row, col, count, width) => ({
    getValues: () => rows.slice(row - 1, row - 1 + count).map(values => values.slice(col - 1, col - 1 + width)),
    createTextFinder: id => ({ matchEntireCell: () => ({ findNext: () => {
      const index = rows.findIndex((values, i) => i > 0 && values[1] === id);
      return index < 0 ? null : { getRow: () => index + 1 };
    } }) }),
  }),
};
const context = vm.createContext({
  ContentService: { MimeType: { JSON: 'application/json' }, createTextOutput: text => ({ text, setMimeType() { return this; } }) },
  SpreadsheetApp: { openById: () => ({
    getSheetByName: name => name === 'NCD_Quiz_v2' ? sheet : name === 'NCD_Summary_v2' ? summary : null,
    insertSheet(name) {
      assert.equal(name, 'NCD_Summary_v2');
      summaryCreations++;
      summary = {
        getLastRow: () => summaryValues.length,
        getRange: () => ({ setValues: values => { summaryValues = JSON.parse(JSON.stringify(values)); }, setNumberFormat() {} }),
        setFrozenRows() {}, autoResizeColumns() {},
      };
      return summary;
    },
  }), flush() {} },
  PropertiesService: { getScriptProperties: () => ({ getProperty: () => 'test-sheet' }) },
  LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock: () => { released++; } }) },
});
vm.runInContext(fs.readFileSync(path.join(__dirname, 'Code.gs'), 'utf8'), context);
const questions = JSON.parse(vm.runInContext('JSON.stringify(QUIZ)', context));
const version = vm.runInContext('QUIZ_VERSION', context);
assert.equal(questions.length, 10);
const payload = { version, id: '12345678-1234-4123-8123-123456789abc', age: 45, temple: ' วัดทดสอบ ', answers: questions.map(q => q.correct), score: 0 };
assert.equal(context.submitQuiz(payload).score, 10);
assert.equal(rows.length, 2);
assert.equal(rows[1].length, 18);
assert.equal(rows[1][3], 45);
assert.equal(rows[1][4], 'วัดทดสอบ');
assert.equal(rows[1][7], 'ดีเยี่ยม');
assert.equal(context.submitQuiz({ ...payload, answers: Array(10).fill(0) }).score, 10);
assert.equal(rows.length, 2, 'Retry must not create another row');
for (const invalid of [null, { ...payload, version: 'bad' }, { ...payload, id: '=IMPORTXML()' }, { ...payload, answers: [] }, { ...payload, answers: Array(10) }, { ...payload, answers: Array(10).fill('0') }, { ...payload, answers: Array(10).fill(4) }, { ...payload, answers: Array(10).fill(null) }]) {
  assert.throws(() => context.submitQuiz(invalid));
}
for (const age of [0, 121, 20.5, '45', null, NaN, Infinity]) assert.throws(() => context.submitQuiz({ ...payload, age }));
for (const temple of ['', '   ', 'ว'.repeat(121), 'วัด\nทดสอบ', null, {}]) assert.throws(() => context.submitQuiz({ ...payload, temple }));
for (const [score, level] of [[0, 'ควรทบทวน'], [4, 'ควรทบทวน'], [5, 'พอใช้'], [6, 'พอใช้'], [7, 'ดี'], [8, 'ดี'], [9, 'ดีเยี่ยม'], [10, 'ดีเยี่ยม']]) {
  const answers = questions.map((q, i) => i < score ? q.correct : (q.correct + 1) % 4);
  const result = context.grade_(answers);
  assert.equal(result.score, score);
  assert.equal(result.level, level);
}
const wrong = questions.map(q => (q.correct + 1) % 4);
assert.equal(context.submitQuiz({ ...payload, id: '22345678-1234-4123-8123-123456789abc', answers: wrong, score: 10 }).score, 0);
context.submitQuiz({ ...payload, id: '42345678-1234-4123-8123-123456789abc', temple: '=IMPORTXML("unsafe")' });
assert.equal(rows[3][4], '\'=IMPORTXML("unsafe")');
assert.equal(summaryCreations, 1);
assert.equal(summaryValues[1][1], "=COUNT('NCD_Quiz_v2'!F2:F)");
assert.equal(summaryValues[2][1], "=IFERROR(AVERAGE('NCD_Quiz_v2'!F2:F),0)");
for (let i = 0; i < 4; i++) {
  assert.equal(summaryValues[7 + i][2], `=COUNTIF('NCD_Quiz_v2'!H2:H,"${['ดีเยี่ยม', 'ดี', 'พอใช้', 'ควรทบทวน'][i]}")`);
  assert.equal(summaryValues[7 + i][3], `=IFERROR(C${8 + i}/$B$2,0)`);
}
const before = released;
failWrite = true;
assert.throws(() => context.submitQuiz({ ...payload, id: '32345678-1234-4123-8123-123456789abc' }));
assert.equal(released, before + 1, 'Release the lock after a failed write');
failWrite = false;
const header = rows[0][0];
rows[0][0] = 'unexpected header';
assert.throws(() => context.submitQuiz(payload));
rows[0][0] = header;
assert.equal(JSON.parse(context.doPost({ postData: { contents: JSON.stringify(payload) } }).text).result.score, 10);
assert.equal(JSON.parse(context.doPost({ postData: { contents: '{invalid' } }).text).ok, false);
assert.equal(JSON.parse(context.doPost({ postData: { contents: 'x'.repeat(8001) } }).text).ok, false);
assert.equal(JSON.parse(context.doPost(null).text).ok, false);

// The preview simulates scoring locally; it never claims a Google Sheet write.
const quiz = { version, questions: questions.map(({ question, choices }) => ({ question, choices })) };
const previewMock = `<script>
  const previewQuestions = ${JSON.stringify(questions).replace(/</g, '\\u003c')};
  window.google = { script: { run: {
    withSuccessHandler(handler) { this.success = handler; return this; },
    withFailureHandler(handler) { this.failure = handler; return this; },
    submitQuiz(payload) {
      const details = previewQuestions.map((q, i) => ({ question: q.question, selected: q.choices[payload.answers[i]], answer: q.choices[q.correct], correct: payload.answers[i] === q.correct, explanation: q.explanation }));
      const score = details.filter(q => q.correct).length;
      const level = score >= 9 ? 'ดีเยี่ยม' : score >= 7 ? 'ดี' : score >= 5 ? 'พอใช้' : 'ควรทบทวน';
      setTimeout(() => {
        this.success({ score, level, total: 10, details });
        document.getElementById('status').textContent = 'แสดงคะแนนตัวอย่างบนเครื่อง — ไม่ได้บันทึกลง Google Sheet';
      }, 50);
    }
  } } };
</script>`;
const preview = fs.readFileSync(path.join(__dirname, 'Index.html'), 'utf8')
  .replaceAll('https://prhdev222.github.io/med_prh_patientNCDs/assets/', '../assets/')
  .replace('<?!= quizJson ?>', JSON.stringify(quiz).replace(/</g, '\\u003c'))
  .replace('<script>', previewMock + '\n<script>')
  .replace(/id="storage-note">[^<]*/, 'id="storage-note" class="preview">ตัวอย่างบนเครื่อง — ทดลองกรอกอายุ ชื่อวัด ทำแบบทดสอบและดูคะแนนได้ แต่ไม่บันทึกลง Google Sheet');
fs.writeFileSync(path.join(__dirname, 'preview.html'), preview);
console.log('PASS: age/temple validation, formula injection protection, grading boundaries, summary formulas, 10 questions, server scoring, retries, schema, and write failure. Preview generated.');

if (process.argv.includes('--browser')) {
  (async () => {
    const puppeteer = require('puppeteer-core');
    const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
    try {
      const page = await browser.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(pathToFileURL(path.join(__dirname, 'preview.html')).href);
      assert.equal(await page.$$eval('#questions fieldset', els => els.length), 10);
      await page.click('#consent');
      await page.click('#quiz-next');
      assert.equal(await page.$eval('#quiz-form', el => el.checkValidity()), false);
      await page.type('#age', '0');
      await page.type('#temple', 'วัดทดสอบ');
      assert.equal(await page.$eval('#age', el => el.checkValidity()), false);
      await page.$eval('#age', el => { el.value = '45'; });
      await page.click('#quiz-next');
      for (const width of [320, 375, 1280]) {
        await page.setViewport({ width, height: 800 });
        for (const theme of ['light', 'dark']) {
          await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: theme }]);
          assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
        }
      }
      for (let i = 0; i < 10; i++) {
        await page.click(`input[name="q${i}"][value="${questions[i].correct}"]`);
        if (i < 9) await page.click('#quiz-next');
      }
      // Simulate a connection failure followed by a retry with the same ID.
      await page.evaluate(() => {
        const run = google.script.run;
        const realSubmit = run.submitQuiz;
        run.submitQuiz = function(payload) { window.firstPayload = payload; this.failure(); this.submitQuiz = realSubmit; };
      });
      await page.click('#submit');
      assert.equal(await page.$eval('#submit', el => el.disabled), false);
      assert.equal(await page.evaluate(() => firstPayload.age), 45);
      assert.equal(await page.evaluate(() => firstPayload.temple), 'วัดทดสอบ');
      await page.click('#submit');
      await page.waitForSelector('#result:not([hidden])');
      assert.match(await page.$eval('#result-title', el => el.textContent), /10 \/ 10/);
      assert.match(await page.$eval('#result-title', el => el.textContent), /ดีเยี่ยม/);
      assert.equal(await page.$$eval('#result li', els => els.length), 10);
      assert.match(await page.$eval('#status', el => el.textContent), /ไม่ได้บันทึก/);
      assert.deepEqual(errors, []);
      await page.setViewport({ width: 375, height: 800 });
      await page.evaluate(() => scrollTo(0, 0));
      await page.screenshot({ path: '/tmp/ncd-quiz-preview.png' });
      console.log('PASS: mobile layouts, dark mode, required answers, submit failure, retry, and score display.');
    } finally { await browser.close(); }
  })().catch(error => { console.error(error); process.exitCode = 1; });
}
