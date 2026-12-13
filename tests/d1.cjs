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
  sqlite.exec(fs.readFileSync(path.join(root, 'cloudflare/migrations/0002_admin.sql'), 'utf8'));
  sqlite.exec(fs.readFileSync(path.join(root, 'cloudflare/migrations/0003_admin_password.sql'), 'utf8'));
  sqlite.exec(fs.readFileSync(path.join(root, 'cloudflare/migrations/0004_consent.sql'), 'utf8'));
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
  const payload = { id: '12345678-1234-4123-8123-123456789abc', version: 'ncd-v2', consent: true, consentVersion: 'ncd-consent-v1', age: 70, temple: ' วัดเทพลีลา ', answers: questions.map(q => q.correct), score: 0 };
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
  const consentRecord = sqlite.prepare('SELECT consent_version, consented_at FROM submissions').get();
  assert.equal(consentRecord.consent_version, 'ncd-consent-v1');
  assert.ok(Number.isFinite(Date.parse(consentRecord.consented_at)));
  assert.equal((await post(payload, 'https://prhdev222.github.io')).status, 200);
  assert.equal(count(), 1, 'A retry must not create a second submission');
  assert.deepEqual(sqlite.prepare('SELECT consent_version, consented_at FROM submissions').get(), consentRecord, 'Retries must preserve the initial consent record');
  for (const consent of [false, undefined, null, 'true', 1]) assert.equal((await post({ ...payload, id: crypto.randomUUID(), consent })).status, 400);
  for (const consentVersion of [undefined, 'old-version']) assert.equal((await post({ ...payload, id: crypto.randomUUID(), consentVersion })).status, 409);
  assert.equal(count(), 1, 'Missing or outdated consent must never create a record');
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
  assert.ok(html.includes('ฐานข้อมูลของโครงการ'));
  const adminToken = 'local-admin-token-for-development-only-12345678';
  const adminEnv = { ...env, ADMIN_TOKEN: adminToken };
  const admin = (query = '', token = adminToken, pathname = '/api/admin/report', bindings = adminEnv, extra = {}) => worker.fetch(new Request('https://ncd-prh-quiz.pages.dev' + pathname + query, {
    headers: token ? { Authorization: 'Bearer ' + token, ...extra } : extra,
  }), bindings);
  assert.equal((await admin('', '')).status, 401);
  assert.equal((await admin('', adminToken + 'x')).status, 401);
  assert.equal((await admin('?token=' + adminToken, '')).status, 401, 'Credentials in URLs must never authorize access');
  assert.equal((await admin('', adminToken, '/api/admin/report', env)).status, 503);
  assert.equal((await admin('', adminToken, '/api/admin/report', adminEnv, { Origin: 'https://prhdev222.github.io' })).status, 403);
  const protectedReport = await admin();
  assert.equal(protectedReport.headers.get('Cache-Control'), 'no-store');
  assert.equal(protectedReport.headers.get('Access-Control-Allow-Origin'), null);
  assert.equal((await protectedReport.json()).summary.submission_count, 8);

  sqlite.exec('DELETE FROM submissions');
  const insert = sqlite.prepare('INSERT INTO submissions (id, version, created_at, age, temple, answers, score, total, level) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
  for (const [created, score, temple] of [
    ['2026-12-11T16:59:59.000Z', 0, 'วัดก่อนวันเริ่ม'],
    ['2026-12-11T17:00:00.000Z', 10, '=HYPERLINK("https://example.com","x")'],
    ['2026-12-12T16:59:59.999Z', 5, 'วัด "ทดสอบ", กรุงเทพ'],
    ['2026-12-12T17:00:00.000Z', 7, 'วัดวันถัดไป'],
  ]) insert.run(crypto.randomUUID(), 'ncd-v2', created, 70, temple, JSON.stringify(payload.answers), score, 10, score >= 9 ? 'ดีเยี่ยม' : score >= 7 ? 'ดี' : score >= 5 ? 'พอใช้' : 'ควรทบทวน');
  for (let i = 0; i < 101; i++) insert.run(crypto.randomUUID(), 'ncd-v2', '2026-12-14T00:00:00.000Z', 70, '<img src=x onerror=alert(1)>', JSON.stringify(payload.answers), 10, 10, 'ดีเยี่ยม');
  const filtered = await (await admin('?from=2026-12-12&to=2026-12-12')).json();
  assert.equal(filtered.summary.submission_count, 2, 'Date boundaries must use Thailand time and include the entire last day');
  assert.equal(filtered.summary.average_score, 7.5);
  assert.deepEqual(filtered.levels.map(level => level.submission_count), [1, 0, 1, 0]);
  assert.deepEqual(filtered.levels.map(level => level.percentage), [50, 0, 50, 0]);
  assert.equal(filtered.rows.length, 2);
  assert.equal((await (await admin('?from=2026-12-12')).json()).summary.submission_count, 104);
  assert.equal((await (await admin('?to=2026-12-12')).json()).summary.submission_count, 3);
  const firstPage = await (await admin()).json();
  const secondPage = await (await admin('?page=2')).json();
  assert.equal(firstPage.rows.length, 100);
  assert.equal(secondPage.rows.length, 5);
  assert.equal(secondPage.page, 2);
  assert.equal((await (await admin('?from=2020-01-01&to=2020-01-01')).json()).summary.submission_count, 0);
  for (const query of ['?from=2026-02-30', '?from=invalid', '?to=2026-02-29', '?from=2026-12-13&to=2026-12-12', '?page=0', '?page=1.5', '?page=bad']) assert.equal((await admin(query)).status, 400);
  const csvResponse = await admin('?from=2026-12-12&to=2026-12-12', adminToken, '/api/admin/export');
  assert.match(csvResponse.headers.get('Content-Type'), /text\/csv/);
  const csvBytes = new Uint8Array(await csvResponse.arrayBuffer());
  assert.deepEqual([...csvBytes.slice(0, 3)], [239, 187, 191], 'Excel needs a UTF-8 BOM for Thai');
  const csv = new TextDecoder().decode(csvBytes);
  assert.equal(csv.split('\r\n').length, 3);
  assert.ok(csv.includes('2026-12-12 00:00:00'));
  assert.ok(csv.includes('2026-12-12 23:59:59'));
  assert.ok(csv.includes('"\'=HYPERLINK(""https://example.com"",""x"")"'), 'Neutralize spreadsheet formulas in exported names');
  assert.ok(csv.includes('"วัด ""ทดสอบ"", กรุงเทพ"'));
  assert.ok(csv.includes('"ข้อ 10"'));
  assert.ok(csv.includes('"ความยินยอม"'));
  assert.ok(csv.includes('ไม่มีข้อมูล (รายการเดิม)'), 'Historical rows must not be given consent retroactively');
  const tooMany = { ...adminEnv, DB: { ...db, prepare: sql => sql.startsWith('SELECT created_at,') ? ({ bind: () => ({ all: async () => ({ results: Array(10001).fill({}) }) }) }) : db.prepare(sql) } };
  assert.equal((await admin('', adminToken, '/api/admin/export', tooMany)).status, 413, 'Exports must not silently truncate');
  assert.equal((await admin('', adminToken, '/api/admin/report', { ADMIN_TOKEN: adminToken })).status, 503);
  const changedPassword = 'New-Admin-Password-123!';
  const change = (body, token = adminToken, origin = 'https://ncd-prh-quiz.pages.dev') => worker.fetch(new Request('https://ncd-prh-quiz.pages.dev/api/admin/password', {
    method: 'POST', headers: { Authorization: 'Bearer ' + token, Origin: origin }, body: JSON.stringify(body),
  }), adminEnv);
  const changeBody = { currentPassword: adminToken, newPassword: changedPassword, confirmPassword: changedPassword };
  assert.equal((await change(changeBody, '')).status, 401);
  assert.equal((await change(changeBody, adminToken, 'https://untrusted.example')).status, 403);
  for (const body of [null, { ...changeBody, currentPassword: 'wrong' }, { ...changeBody, newPassword: 'short', confirmPassword: 'short' }, { ...changeBody, newPassword: 'รหัสภาษาไทยใหม่', confirmPassword: 'รหัสภาษาไทยใหม่' }, { ...changeBody, newPassword: 'with spaces 1234', confirmPassword: 'with spaces 1234' }, { ...changeBody, confirmPassword: 'different' }, { currentPassword: adminToken, newPassword: adminToken, confirmPassword: adminToken }]) assert.equal((await change(body)).status, 400);
  assert.equal(sqlite.prepare('SELECT count(*) AS count FROM admin_credentials').get().count, 0, 'Invalid changes must not alter credentials');
  assert.equal((await change({ ...changeBody, extra: 'x'.repeat(3000) })).status, 413);
  assert.equal((await change(changeBody)).status, 200);
  const storedPassword = sqlite.prepare('SELECT * FROM admin_credentials').get();
  assert.equal(storedPassword.password_hash.length, 64);
  assert.equal(storedPassword.salt.length, 32);
  assert.ok(!JSON.stringify(storedPassword).includes(changedPassword));
  assert.equal((await admin()).status, 401, 'The previous password must stop working immediately');
  assert.equal((await admin('', changedPassword)).status, 200);
  assert.equal((await change(changeBody)).status, 401, 'A tab using old credentials must not change the password again');
  assert.equal((await change({ currentPassword: changedPassword, newPassword: adminToken, confirmPassword: adminToken }, changedPassword)).status, 200, 'Changing an existing stored password must also work');
  assert.equal((await admin('', changedPassword)).status, 401);
  assert.equal((await admin()).status, 200);
  for (let i = 0; i < 10; i++) assert.equal((await admin('', 'wrong-password-123456789')).status, 401);
  assert.equal((await admin()).status, 429, 'Repeated failed guesses must be throttled');
  sqlite.exec('UPDATE admin_auth_failures SET window_start = window_start - 601');
  assert.equal((await admin()).status, 200, 'Access resumes after the lockout window');
  sqlite.close();
  console.log('PASS: SQLite writes, validation, scoring, retries, admin authentication, Thailand date filters, pagination, protected statistics, and Excel-safe CSV exports.');
})().catch(error => { console.error(error); process.exitCode = 1; });
