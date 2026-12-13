async function handleAdmin(request, env) {
  const url = new URL(request.url);
  const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
  const reply = (body, status = 200) => Response.json(body, { status, headers });
  const changingPassword = url.pathname === '/api/admin/password';
  if (!['/api/admin/report', '/api/admin/export', '/api/admin/password'].includes(url.pathname)) return reply({ ok: false }, 404);
  if (request.method !== (changingPassword ? 'POST' : 'GET')) return reply({ ok: false }, 405);
  const origin = request.headers.get('Origin');
  if (origin && origin !== url.origin) return reply({ ok: false, error: 'กรุณาเปิดจากหน้า Admin ของเว็บไซต์นี้' }, 403);
  if (!env.ADMIN_TOKEN || env.ADMIN_TOKEN.length < 32) return reply({ ok: false, error: 'ผู้ดูแลยังไม่ได้ตั้งค่ารหัสเข้าใช้งาน' }, 503);
  const token = /^Bearer ([\x21-\x7e]{12,128})$/.exec(request.headers.get('Authorization') || '')?.[1];
  if (!token) return reply({ ok: false, error: 'กรุณากรอกรหัสผู้ดูแล' }, 401);
  const encoder = new TextEncoder();
  const hex = bytes => [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, '0')).join('');
  const hmac = await crypto.subtle.importKey('raw', encoder.encode(env.ADMIN_TOKEN), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sign = value => crypto.subtle.sign('HMAC', hmac, encoder.encode(value));
  async function passwordHash(password, salt) {
    const peppered = await sign('admin-password:' + password);
    const key = await crypto.subtle.importKey('raw', peppered, 'PBKDF2', false, ['deriveBits']);
    // Workers caps PBKDF2 at 100,000 iterations; the separate secret also peppers the password.
    return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', iterations: 100000, salt: encoder.encode(salt) }, key, 256));
  }
  let current;
  try {
    const failureKey = hex(await sign('admin-ip:' + (request.headers.get('CF-Connecting-IP') || 'local')));
    const now = Math.floor(Date.now() / 1000);
    const [credentials, failures] = await env.DB.batch([
      env.DB.prepare('SELECT salt, password_hash FROM admin_credentials WHERE id = 1'),
      env.DB.prepare('SELECT attempts, window_start FROM admin_auth_failures WHERE key = ?').bind(failureKey),
    ]);
    current = credentials.results[0];
    const failure = failures.results[0];
    if (failure && failure.window_start > now - 600 && failure.attempts >= 10) return reply({ ok: false, error: 'ลองรหัสผิดหลายครั้ง กรุณารอ 10 นาทีแล้วลองใหม่' }, 429);
    const expected = current ? current.password_hash : hex(await crypto.subtle.digest('SHA-256', encoder.encode(env.ADMIN_TOKEN)));
    const supplied = current ? await passwordHash(token, current.salt) : hex(await crypto.subtle.digest('SHA-256', encoder.encode(token)));
    let difference = expected.length ^ supplied.length;
    for (let i = 0; i < expected.length; i++) difference |= expected.charCodeAt(i) ^ supplied.charCodeAt(i);
    if (difference) {
      await env.DB.batch([
        env.DB.prepare(`INSERT INTO admin_auth_failures (key, attempts, window_start) VALUES (?, 1, ?)
          ON CONFLICT(key) DO UPDATE SET attempts = CASE WHEN window_start <= ? THEN 1 ELSE attempts + 1 END,
          window_start = CASE WHEN window_start <= ? THEN excluded.window_start ELSE window_start END`).bind(failureKey, now, now - 600, now - 600),
        env.DB.prepare('DELETE FROM admin_auth_failures WHERE window_start < ?').bind(now - 86400),
      ]);
      return reply({ ok: false, error: 'รหัสผู้ดูแลไม่ถูกต้อง' }, 401);
    }
    if (failure) await env.DB.prepare('DELETE FROM admin_auth_failures WHERE key = ?').bind(failureKey).all();
  } catch (error) {
    console.error('Admin authentication failed', error.message);
    return reply({ ok: false, error: 'ยังตรวจสอบรหัสไม่ได้ กรุณาลองอีกครั้ง' }, 503);
  }

  if (changingPassword) {
    let body;
    try {
      const reader = request.body?.getReader();
      const decoder = new TextDecoder();
      let text = '', size = 0;
      if (!reader) return reply({ ok: false, error: 'กรุณากรอกรหัสให้ครบ' }, 400);
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 2048) { await reader.cancel(); return reply({ ok: false, error: 'ข้อมูลมีขนาดเกินกำหนด' }, 413); }
        text += decoder.decode(value, { stream: true });
      }
      body = JSON.parse(text + decoder.decode());
    } catch (_) { return reply({ ok: false, error: 'รูปแบบข้อมูลไม่ถูกต้อง' }, 400); }
    if (body?.currentPassword !== token) return reply({ ok: false, error: 'รหัสเดิมไม่ถูกต้อง' }, 400);
    if (typeof body.newPassword !== 'string' || !/^[\x21-\x7e]{12,128}$/.test(body.newPassword)) return reply({ ok: false, error: 'รหัสใหม่ต้องมีภาษาอังกฤษ ตัวเลข หรือสัญลักษณ์ 12–128 ตัว และไม่มีช่องว่าง' }, 400);
    if (body.newPassword !== body.confirmPassword) return reply({ ok: false, error: 'รหัสใหม่และการยืนยันไม่ตรงกัน' }, 400);
    if (body.newPassword === token) return reply({ ok: false, error: 'กรุณาใช้รหัสใหม่ที่ต่างจากรหัสเดิม' }, 400);
    try {
      const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
      const hash = await passwordHash(body.newPassword, salt);
      const query = current
        ? env.DB.prepare('UPDATE admin_credentials SET salt = ?, password_hash = ? WHERE id = 1 AND salt = ? AND password_hash = ? RETURNING id').bind(salt, hash, current.salt, current.password_hash)
        : env.DB.prepare('INSERT INTO admin_credentials (id, salt, password_hash) VALUES (1, ?, ?) ON CONFLICT(id) DO NOTHING RETURNING id').bind(salt, hash);
      if (!(await query.all()).results.length) return reply({ ok: false, error: 'รหัสถูกเปลี่ยนจากอีกหน้าต่างแล้ว กรุณาเข้าสู่ระบบใหม่' }, 409);
      return reply({ ok: true });
    } catch (error) {
      console.error('Admin password change failed', error.message);
      return reply({ ok: false, error: 'ยังเปลี่ยนรหัสไม่ได้ กรุณาลองอีกครั้ง' }, 503);
    }
  }

  const from = url.searchParams.get('from') || '';
  const to = url.searchParams.get('to') || '';
  for (const date of [from, to]) {
    if (date && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date)) {
      return reply({ ok: false, error: 'วันที่ไม่ถูกต้อง' }, 400);
    }
  }
  if (from && to && from > to) return reply({ ok: false, error: 'วันที่เริ่มต้นต้องไม่เกินวันที่สิ้นสุด' }, 400);
  const conditions = [], values = [];
  if (from) { conditions.push('created_at >= ?'); values.push(new Date(from + 'T00:00:00+07:00').toISOString()); }
  if (to) { conditions.push('created_at < ?'); values.push(new Date(Date.parse(to + 'T00:00:00+07:00') + 86400000).toISOString()); }
  const where = conditions.length ? ' WHERE ' + conditions.join(' AND ') : '';
  const columns = 'created_at, age, temple, score, total, level, answers, consent_version, consented_at';
  try {
    if (url.pathname === '/api/admin/export') {
      const result = await env.DB.prepare(`SELECT ${columns} FROM submissions${where} ORDER BY created_at DESC, id DESC LIMIT 10001`).bind(...values).all();
      if (result.results.length > 10000) return reply({ ok: false, error: 'เกิน 10,000 รายการ กรุณาเลือกช่วงวันที่ให้แคบลงก่อนดาวน์โหลด' }, 413);
      const cell = value => {
        let text = String(value ?? '');
        if (/^[\s\uFEFF]*[=+\-@]/.test(text)) text = "'" + text;
        return '"' + text.replaceAll('"', '""') + '"';
      };
      const thaiTime = value => value ? new Date(Date.parse(value) + 7 * 3600000).toISOString().slice(0, 19).replace('T', ' ') : '';
      const rows = [['วันเวลา (ประเทศไทย)', 'อายุ (ปี)', 'ชื่อวัด', 'คะแนน', 'คะแนนเต็ม', 'ระดับผลคะแนน', 'ความยินยอม', 'รุ่นข้อความยินยอม', 'เวลาบันทึกความยินยอม (ประเทศไทย)', ...Array.from({ length: 10 }, (_, i) => `ข้อ ${i + 1}`)]];
      for (const row of result.results) {
        rows.push([thaiTime(row.created_at), row.age, row.temple, row.score, row.total, row.level, row.consent_version && row.consented_at ? 'ยินยอมแล้ว' : 'ไม่มีข้อมูล (รายการเดิม)', row.consent_version, thaiTime(row.consented_at), ...JSON.parse(row.answers).map(answer => 'กขคง'[answer])]);
      }
      return new Response('\uFEFF' + rows.map(row => row.map(cell).join(',')).join('\r\n'), { headers: {
        ...headers, 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="ncd-results.csv"',
      } });
    }
    const page = Number(url.searchParams.get('page') || '1');
    if (!Number.isInteger(page) || page < 1 || page > 1000000) return reply({ ok: false, error: 'เลขหน้าไม่ถูกต้อง' }, 400);
    const pageSize = 100;
    const [summaryResult, levelsResult, rowsResult] = await env.DB.batch([
      env.DB.prepare(`SELECT count(*) AS submission_count, round(coalesce(avg(score), 0), 2) AS average_score,
        coalesce(min(score), 0) AS minimum_score, coalesce(max(score), 0) AS maximum_score FROM submissions${where}`).bind(...values),
      env.DB.prepare(`SELECT level, count(*) AS submission_count FROM submissions${where} GROUP BY level`).bind(...values),
      env.DB.prepare(`SELECT ${columns} FROM submissions${where} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`).bind(...values, pageSize, (page - 1) * pageSize),
    ]);
    const summary = summaryResult.results[0];
    const levels = ['ดีเยี่ยม', 'ดี', 'พอใช้', 'ควรทบทวน'].map(level => {
      const count = levelsResult.results.find(row => row.level === level)?.submission_count || 0;
      return { level, submission_count: count, percentage: summary.submission_count ? Math.round(count * 1000 / summary.submission_count) / 10 : 0 };
    });
    return reply({ ok: true, summary, levels, rows: rowsResult.results, page, pageSize });
  } catch (error) {
    console.error('D1 admin read failed', error.message);
    return reply({ ok: false, error: 'ยังอ่านข้อมูลไม่ได้ กรุณาลองอีกครั้ง' }, 503);
  }
}
