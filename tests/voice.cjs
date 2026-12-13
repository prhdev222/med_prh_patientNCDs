const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { pathToFileURL } = require('node:url');
const puppeteer = require('puppeteer-core');

(async () => {
    const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
    try {
        const page = await browser.newPage();
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.setRequestInterception(true);
        page.on('request', request => request.url().startsWith('file:') ? request.continue() : request.abort());
        await page.evaluateOnNewDocument(() => {
            window.__audio = [];
            window.__spoken = [];
            window.__recognizers = [];
            window.__saves = [];
            window.__voices = [{ lang: 'th-TH', localService: true }];
            window.Audio = class {
                constructor(src) { this.src = src; window.__audio.push(this); }
                play() { this.paused = false; return window.__audioFail ? Promise.reject(new Error('Blocked')) : Promise.resolve(); }
                pause() { this.paused = true; }
                removeAttribute() {} load() {}
            };
            window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
            Object.defineProperty(window, 'speechSynthesis', { value: {
                getVoices: () => window.__voices,
                speak: utterance => window.__spoken.push(utterance),
                pause() { window.__speechPaused = true; },
                resume() { window.__speechPaused = false; },
                cancel() {}, addEventListener() {},
            } });
            window.SpeechRecognition = class {
                constructor() { window.__recognizers.push(this); }
                start() { this.started = true; }
                abort() { this.aborted = true; }
                stop() { if (this.onend) this.onend(); }
            };
            window.webkitSpeechRecognition = undefined;
            for (const key of ['featurePolicy', 'permissionsPolicy']) Object.defineProperty(document, key, { value: { allowsFeature: () => !window.__microphoneBlocked } });
            window.fetch = async (url, options) => {
                const payload = JSON.parse(options.body);
                window.__saves.push(payload);
                const result = await window.__gradeMock(payload.answers);
                return { json: async () => ({ ok: true, result }) };
            };
        });
        const context = vm.createContext({});
        vm.runInContext(fs.readFileSync(path.resolve(__dirname, '../apps-script/Code.gs'), 'utf8'), context);
        const questions = JSON.parse(vm.runInContext('JSON.stringify(QUIZ)', context));
        await page.exposeFunction('__gradeMock', answers => JSON.parse(JSON.stringify(context.grade_(answers))));
        await page.goto(pathToFileURL(path.resolve(__dirname, '../quiz.html')).href);
        await page.setViewport({ width: 375, height: 850 });
        assert.equal(await page.$$eval('[data-voice-answer]', els => els.length), 10);
        assert.equal(await page.$$eval('#questions fieldset:not([hidden])', els => els.length), 0);
        assert.equal(await page.$eval('#submit', el => el.hidden), true);
        await page.click('.speech-controls [data-read-target]');
        assert.match(await page.evaluate(() => __audio.at(-1).src), /intro\.mp3$/);
        await page.click('[data-speech-stop]');
        await page.click('#quiz-next');
        assert.match(await page.$eval('#quiz-progress', el => el.textContent), /ก่อนเริ่ม/);
        assert.equal(await page.$eval('#consent', el => el.checked), false);
        assert.equal(await page.$eval('#age', el => el.disabled), true);
        assert.equal(await page.$eval('#temple', el => el.disabled), true);
        assert.equal(await page.$eval('#personal-fields', el => el.hidden), true);
        const soundBeforeConsent = await page.evaluate(() => ({ audio: __audio.length, speech: __spoken.length }));
        await page.click('#consent');
        assert.deepEqual(await page.evaluate(() => ({ audio: __audio.length, speech: __spoken.length })), soundBeforeConsent, 'Consent must not start any audio');
        await page.type('#age', '60');
        await page.type('#temple', 'วัดทดสอบ');
        await page.click('[data-voice-field="age"]');
        await page.evaluate(() => { window.beforeConsentWithdrawal = __recognizers.at(-1); });
        await page.click('#consent');
        assert.equal(await page.$eval('#age', el => el.value), '');
        assert.equal(await page.$eval('#temple', el => el.value), '');
        assert.equal(await page.$eval('#quiz-next', el => el.disabled), true);
        await page.evaluate(() => beforeConsentWithdrawal.onresult({ results: [[{ transcript: '80', confidence: .95 }]] }));
        assert.equal(await page.$eval('#age', el => el.value), '', 'Withdrawing consent must ignore pending voice input');
        await page.click('#consent');
        for (const [transcript, age] of [['อายุเจ็ดสิบปี', '70'], ['อายุ ๗๕ ปี ครับ', '75'], ['อายุหนึ่งร้อยยี่สิบปี', '120'], ['อายุหนึ่งร้อยเอ็ดปี', '101'], ['อายุเจ็ดสิบเอ็ดปี', '71']]) {
            await page.click('[data-voice-field="age"]');
            await page.evaluate(text => __recognizers.at(-1).onresult({ results: [[{ transcript: text, confidence: .95 }]] }), transcript);
            assert.equal(await page.$eval('#age', el => el.value), age);
        }
        for (const transcript of ['อายุศูนย์ปี', 'อายุ 121 ปี', 'เจ็ดสิบหรือแปดสิบ', 'ไม่ใช่เจ็ดสิบ']) {
            await page.click('[data-voice-field="age"]');
            await page.evaluate(text => __recognizers.at(-1).onresult({ results: [[{ transcript: text, confidence: .95 }]] }), transcript);
            assert.equal(await page.$eval('#age', el => el.value), '71', 'Unclear ages must preserve the existing value');
        }
        await page.click('[data-voice-field="age"]');
        await page.evaluate(() => __recognizers.at(-1).onresult({ results: [[{ transcript: '70 ปี', confidence: .95 }]] }));
        await page.click('[data-voice-field="temple"]');
        await page.evaluate(() => __recognizers.at(-1).onresult({ results: [[{ transcript: 'ชื่อวัด วัดเทพลีลา ครับ', confidence: .95 }]] }));
        assert.equal(await page.$eval('#temple', el => el.value), 'วัดเทพลีลา');
        assert.match(await page.evaluate(() => __spoken.at(-1).text), /วัดเทพลีลา/);
        assert.equal(await page.evaluate(() => __saves.length), 0);
        assert.match(await page.$eval('#quiz-progress', el => el.textContent), /ก่อนเริ่ม/);
        await page.click('[data-voice-field="temple"]');
        await page.evaluate(() => __recognizers.at(-1).onresult({ results: [[{ transcript: 'วัดอื่น', confidence: .2 }]] }));
        assert.equal(await page.$eval('#temple', el => el.value), 'วัดเทพลีลา');
        await page.click('[data-voice-field="age"]');
        await page.evaluate(() => { window.oldAgeRecognition = __recognizers.at(-1); });
        await page.click('#quiz-next');
        await page.evaluate(() => oldAgeRecognition.onresult({ results: [[{ transcript: '80', confidence: .95 }]] }));
        assert.equal(await page.$eval('#age', el => el.value), '70', 'Ignore old recognition after navigation');
        await page.click('#quiz-previous');
        await page.focus('#temple');
        await page.keyboard.press('Enter');
        assert.equal(await page.evaluate(() => __saves.length), 0);
        assert.equal(await page.$$eval('#questions fieldset:not([hidden])', els => els.length), 1);
        assert.match(await page.$eval('#quiz-progress', el => el.textContent), /ข้อ 1 จาก 10/);
        await page.click('#quiz-next');
        assert.match(await page.$eval('#quiz-progress', el => el.textContent), /ข้อ 1 จาก 10/);
        await page.click('#quiz-question-1 [data-read-target]');
        assert.match(await page.evaluate(() => __audio.at(-1).src), /q1\.mp3$/);
        assert.equal(await page.evaluate(() => __audio.at(-1).playbackRate), .9);
        await page.select('[data-speech-rate]', '1.5');
        assert.equal(await page.evaluate(() => __audio.at(-1).playbackRate), 1.5);
        await page.click('[data-speech-pause]');
        assert.equal(await page.evaluate(() => __audio.at(-1).paused), true);
        await page.select('[data-speech-rate]', '0.75');
        assert.equal(await page.evaluate(() => __audio.at(-1).playbackRate), .75);
        assert.equal(await page.evaluate(() => __audio.at(-1).paused), true);
        await page.click('[data-speech-pause]');
        assert.equal(await page.evaluate(() => __audio.at(-1).paused), false);
        await page.click('[data-speech-stop]');
        assert.equal(await page.$eval('[data-speech-stop]', el => el.disabled), true);

        await page.click('.speech-controls [data-read-target]');
        await page.select('[data-speech-rate]', '1.25');
        await page.evaluate(() => __audio.at(-1).onended());
        assert.match(await page.evaluate(() => __audio.at(-1).src), /q1\.mp3$/);
        assert.equal(await page.evaluate(() => __audio.at(-1).playbackRate), 1.25);
        assert.equal(await page.$eval('[data-speech-stop]', el => el.disabled), true);
        await page.click('[data-voice-answer="0"]');
        assert.equal(await page.evaluate(() => __recognizers.at(-1).lang), 'th-TH');
        await page.evaluate(() => __recognizers.at(-1).onresult({ results: [[{ transcript: 'ข้อ ขอ ไข่', confidence: .95 }]] }));
        assert.equal(await page.$eval('input[name="q0"]:checked', el => el.value), '1');
        assert.match(await page.evaluate(() => __audio.at(-1).src), /answer-1\.mp3$/);
        assert.equal(await page.evaluate(() => __saves.length), 0, 'Voice answers must not submit automatically');
        const soundBeforeManualAnswer = await page.evaluate(() => ({ audio: __audio.length, speech: __spoken.length }));
        await page.click('input[name="q0"][value="0"]');
        assert.deepEqual(await page.evaluate(() => ({ audio: __audio.length, speech: __spoken.length })), soundBeforeManualAnswer, 'Manual answers must stay silent');
        await page.click('input[name="q0"][value="1"]');

        for (const transcript of ['ข้อ ก หรือ ข้อ ข', 'ไม่เลือกข้อ ก', 'หยุดยา']) {
            await page.click('[data-voice-answer="0"]');
            await page.evaluate(text => __recognizers.at(-1).onresult({ results: [[{ transcript: text, confidence: .95 }]] }), transcript);
            assert.equal(await page.$eval('input[name="q0"]:checked', el => el.value), '1');
            assert.match(await page.$eval('#voice-status', el => el.textContent), /ยังไม่ได้เลือก/);
        }
        await page.click('[data-voice-answer="0"]');
        await page.evaluate(() => __recognizers.at(-1).onresult({ results: [[{ transcript: 'ข้อ ง', confidence: .2 }]] }));
        assert.equal(await page.$eval('input[name="q0"]:checked', el => el.value), '1');
        await page.click('[data-voice-answer="0"]');
        await page.evaluate(() => { window.oldQuestionRecognition = __recognizers.at(-1); });
        await page.click('#quiz-next');
        assert.match(await page.$eval('#quiz-progress', el => el.textContent), /ข้อ 2 จาก 10/);
        await page.evaluate(() => oldQuestionRecognition.onresult({ results: [[{ transcript: 'ข้อ ก', confidence: .95 }]] }));
        assert.equal(await page.$eval('input[name="q0"]:checked', el => el.value), '1');
        assert.equal(await page.$('input[name="q1"]:checked'), null);
        await page.click('[data-voice-answer="1"]');
        await page.evaluate(() => __recognizers.at(-1).onerror({ error: 'not-allowed' }));
        assert.match(await page.$eval('#voice-status', el => el.textContent), /รับเสียงไม่ได้/);

        for (const width of [320, 375, 768, 1280]) {
            await page.setViewport({ width, height: 850 });
            await page.evaluate(() => { document.documentElement.style.fontSize = '150%'; });
            assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
        }
        await page.evaluate(() => { document.documentElement.style.fontSize = ''; });
        await page.click('#quiz-previous');
        assert.equal(await page.$eval('input[name="q0"]:checked', el => el.value), '1');
        for (let i = 0; i < questions.length; i++) {
            assert.match(await page.$eval('#quiz-progress', el => el.textContent), new RegExp(`ข้อ ${i + 1} จาก 10`));
            assert.equal(await page.$$eval('#questions fieldset:not([hidden])', els => els.length), 1);
            await page.click(`input[name="q${i}"][value="${questions[i].correct}"]`);
            if (i < questions.length - 1) await page.click('#quiz-next');
        }
        assert.equal(await page.$eval('#submit', el => el.hidden), false);
        assert.equal(await page.$eval('#quiz-next', el => el.hidden), true);
        assert.equal(await page.evaluate(() => __saves.length), 0);
        await page.click('#submit');
        await page.waitForSelector('#result:not([hidden])');
        assert.match(await page.$eval('#result-title', el => el.textContent), /10 \/ 10/);
        assert.equal(await page.evaluate(() => __saves.length), 1);
        assert.equal(await page.evaluate(() => __saves[0].age), 70);
        assert.equal(await page.evaluate(() => __saves[0].temple), 'วัดเทพลีลา');
        assert.equal(await page.evaluate(() => __saves[0].consent), true);
        assert.equal(await page.evaluate(() => __saves[0].consentVersion), 'ncd-consent-v1');
        assert.deepEqual(await page.evaluate(() => __saves[0].answers), questions.map(q => q.correct));
        assert.equal(await page.evaluate(() => 'audio' in __saves[0] || 'transcript' in __saves[0]), false);
        await page.click('.speech-controls [data-read-target]');
        assert.match(await page.evaluate(() => __audio.at(-1).src), /score-10\.mp3$/);

        await page.evaluateOnNewDocument(() => { window.__microphoneBlocked = true; });
        await page.reload();
        assert.equal(await page.$eval('[data-voice-answer]', el => el.disabled), true);
        assert.equal(await page.$eval('[data-voice-field="age"]', el => el.disabled), true);
        assert.equal(await page.$eval('[data-voice-field="temple"]', el => el.disabled), true);
        assert.match(await page.$eval('#voice-status', el => el.textContent), /ไม่อนุญาตไมโครโฟน/);
        await page.click('#consent');
        await page.type('#age', '70');
        await page.type('#temple', 'วัดเทพลีลา');
        await page.click('#quiz-next');
        await page.click('#quiz-question-1 [data-read-target]');
        assert.match(await page.evaluate(() => __audio.at(-1).src), /q1\.mp3$/);

        await page.goto(pathToFileURL(path.resolve(__dirname, '../index.html')).href);
        assert.equal(await page.$eval('.speech-controls', el => el.checkVisibility()), false);
        await page.click('.reading-settings summary');
        assert.equal(await page.$eval('.speech-controls', el => el.checkVisibility()), true);
        await page.click('.speech-controls [data-read-target]');
        assert.ok(await page.evaluate(() => __spoken.length) > 0);
        assert.equal(await page.evaluate(() => __spoken[0].lang), 'th-TH');
        await page.evaluate(() => { window.__rateOldEnd = __spoken.at(-1).onend; });
        await page.select('[data-speech-rate]', '1.5');
        assert.equal(await page.evaluate(() => __spoken.at(-1).rate), 1.5);
        assert.equal(await page.evaluate(() => __spoken[0].text === __spoken.at(-1).text), true);
        const afterRateChange = await page.evaluate(() => __spoken.length);
        await page.evaluate(() => __rateOldEnd());
        assert.equal(await page.evaluate(() => __spoken.length), afterRateChange);
        await page.click('[data-speech-pause]');
        assert.equal(await page.evaluate(() => __speechPaused), true);
        await page.select('[data-speech-rate]', '0.75');
        assert.equal(await page.evaluate(() => __spoken.at(-1).rate), .75);
        assert.equal(await page.evaluate(() => __speechPaused), true);
        await page.click('[data-speech-pause]');
        assert.equal(await page.evaluate(() => __speechPaused), false);
        await page.evaluate(() => { window.__oldEnd = __spoken.at(-1).onend; });
        await page.evaluate(() => showSection('diabetes'));
        const count = await page.evaluate(() => __spoken.length);
        await page.evaluate(() => __oldEnd());
        assert.equal(await page.evaluate(() => __spoken.length), count, 'Old speech must not resume after changing sections');
        await page.evaluate(() => { window.__voices = []; });
        await page.click('.speech-controls [data-read-target]');
        assert.match(await page.$eval('[data-speech-status]', el => el.textContent), /ยังไม่พบเสียงภาษาไทย/);
        assert.deepEqual(errors, []);
        console.log('PASS: reading speed for audio and speech, speed changes while paused, stale-event cancellation, audio queue, spoken answers, no auto-submit, mic policy, mobile layout, endpoint payload, and score narration.');
    } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
