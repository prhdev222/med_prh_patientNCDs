const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const root = path.resolve(__dirname, '..');

(async () => {
  const context = vm.createContext({});
  vm.runInContext(fs.readFileSync(path.join(root, 'apps-script/Code.gs'), 'utf8'), context);
  const questions = JSON.parse(vm.runInContext('JSON.stringify(QUIZ)', context));
  const worker = (await import('data:text/javascript;base64,' + fs.readFileSync(path.join(root, 'pages-dist/_worker.js')).toString('base64'))).default;
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(fs.readFileSync(path.join(root, 'cloudflare/migrations/0001_quiz.sql'), 'utf8'));
  const db = {
    prepare(sql) {
      return { values: [], bind(...values) { this.values = values; return this; },
        async all() { return { results: sqlite.prepare(sql).all(...this.values) }; } };
    },
    async batch(statements) {
      sqlite.exec('BEGIN');
      try {
        const results = [];
        for (const statement of statements) results.push(await statement.all());
        sqlite.exec('COMMIT');
        return results;
      } catch (error) { sqlite.exec('ROLLBACK'); throw error; }
    },
  };
  const env = { DB: db, ASSETS: { fetch: () => new Response('static') } };
  const count = () => sqlite.prepare('SELECT count(*) AS count FROM submissions').get().count;
  const payload = { id: '12345678-1234-4123-8123-123456789abc', version: 'ncd-v2', age: 70, temple: ' วัดเทพลีลา ', answers: questions.map(q => q.correct), score: 0 };
  const post = (value, origin = 'https://ncd-prh-quiz.pages.dev', bindings = env) => worker.fetch(new Request('https://ncd-prh-quiz.pages.dev/api/quiz', {
    method: 'POST', headers: { Origin: origin, 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(value),
  }), bindings);
  assert.equal(sqlite.prepare('SELECT * FROM quiz_summary').get().submission_count, 0);
  assert.equal(sqlite.prepare('SELECT * FROM quiz_levels').all().length, 4);
  const saved = await post(payload);
  assert.equal(saved.status, 200);
  assert.equal(saved.headers.get('Cache-Control'), 'no-store');
  assert.equal(saved.headers.get('Access-Control-Allow-Origin'), 'https://ncd-prh-quiz.pages.dev');
  const result = await saved.json();
  assert.equal(result.ok, true);
  assert.equal(result.result.score, 10);
  assert.equal(result.result.details.length, 10);
  assert.equal(count(), 1);
  assert.equal(sqlite.prepare('SELECT temple FROM submissions').get().temple, 'วัดเทพลีลา');
  assert.equal((await post(payload, 'https://prhdev222.github.io')).status, 200);
  assert.equal(count(), 1, 'A retry must not create a second submission');
  assert.equal((await post({ ...payload, age: 71 })).status, 409);
  assert.equal((await post(payload, 'https://untrusted.example')).status, 403);
  const invalid = [null, {}, { ...payload, version: 'old' }, { ...payload, id: 'bad' }, ...[0, 121, '70', 3.5].map(age => ({ ...payload, age })), ...['', 'ว'.repeat(121), 'วัด\nทดสอบ'].map(temple => ({ ...payload, temple })), ...[[], Array(10), Array(10).fill(4), Array(10).fill('1')].map(answers => ({ ...payload, answers }))];
  for (const item of invalid) assert.ok((await post(item)).status >= 400);
  assert.equal((await post({ ...payload, temple: 'x'.repeat(9000) })).status, 413);
  assert.equal(count(), 1);
  for (const score of [0, 4, 5, 6, 7, 8, 9]) {
    const answers = questions.map((q, i) => i < score ? q.correct : (q.correct + 1) % 4);
    const response = await post({ ...payload, id: crypto.randomUUID(), temple: "วัด'); DROP TABLE submissions;--", answers, score: 10 });
    const data = await response.json();
    assert.equal(data.result.score, score, 'Scores must be calculated on the server');
    assert.equal(data.result.level, score >= 9 ? 'ดีเยี่ยม' : score >= 7 ? 'ดี' : score >= 5 ? 'พอใช้' : 'ควรทบทวน');
  }
  const summary = sqlite.prepare('SELECT * FROM quiz_summary').get();
  assert.equal(summary.submission_count, 8);
  assert.equal(summary.maximum_score, 10);
  assert.equal(summary.minimum_score, 0);
  const levels = sqlite.prepare('SELECT * FROM quiz_levels').all();
  assert.deepEqual(levels.map(row => row.submission_count), [2, 2, 2, 2]);
  assert.deepEqual(levels.map(row => row.percentage), [25, 25, 25, 25]);
  assert.equal((await post(payload, 'https://ncd-prh-quiz.pages.dev', { DB: { prepare: db.prepare, batch: async () => { throw Error('Simulated database outage'); } } })).status, 503);
  assert.equal((await worker.fetch(new Request('https://ncd-prh-quiz.pages.dev/api/health'), env)).status, 200);
  assert.equal((await worker.fetch(new Request('https://ncd-prh-quiz.pages.dev/api/health'), {})).status, 503);
  assert.equal((await worker.fetch(new Request('https://ncd-prh-quiz.pages.dev/api/quiz'), env)).status, 405);
  assert.equal((await worker.fetch(new Request('https://ncd-prh-quiz.pages.dev/api/submissions'), env)).status, 404);
  assert.equal(await (await worker.fetch(new Request('https://ncd-prh-quiz.pages.dev/'), env)).text(), 'static');
  const preflight = await worker.fetch(new Request('https://ncd-prh-quiz.pages.dev/api/quiz', { method: 'OPTIONS', headers: { Origin: 'https://prhdev222.github.io' } }), env);
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('Access-Control-Allow-Origin'), 'https://prhdev222.github.io');
  const html = fs.readFileSync(path.join(root, 'quiz.html'), 'utf8');
  assert.ok(!html.includes('script.google.com'));
  assert.ok(!html.includes('"correct":'));
  assert.ok(html.includes('Cloudflare D1'));
  sqlite.close();
  console.log('PASS: SQLite writes, validation, safe binding, server scoring, retry deduplication, score statistics, API errors, CORS, and static routing.');
})().catch(error => { console.error(error); process.exitCode = 1; });
