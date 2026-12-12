async function handleAdmin(request, env) {
  const url = new URL(request.url);
  const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
  const reply = (body, status = 200) => Response.json(body, { status, headers });
  if (!['/api/admin/report', '/api/admin/export'].includes(url.pathname)) return reply({ ok: false }, 404);
  if (request.method !== 'GET') return reply({ ok: false }, 405);
  const origin = request.headers.get('Origin');
  if (origin && origin !== url.origin) return reply({ ok: false, error: 'กรุณาเปิดจากหน้า Admin ของเว็บไซต์นี้' }, 403);
  if (!env.ADMIN_TOKEN || env.ADMIN_TOKEN.length < 32) return reply({ ok: false, error: 'ผู้ดูแลยังไม่ได้ตั้งค่ารหัสเข้าใช้งาน' }, 503);
  const token = /^Bearer ([A-Za-z0-9_-]{32,128})$/.exec(request.headers.get('Authorization') || '')?.[1];
  if (!token) return reply({ ok: false, error: 'กรุณากรอกรหัสผู้ดูแล' }, 401);
  const encoder = new TextEncoder();
  const [expected, supplied] = await Promise.all([env.ADMIN_TOKEN, token].map(value => crypto.subtle.digest('SHA-256', encoder.encode(value))));
  const expectedBytes = new Uint8Array(expected), suppliedBytes = new Uint8Array(supplied);
  let difference = 0;
  for (let i = 0; i < expectedBytes.length; i++) difference |= expectedBytes[i] ^ suppliedBytes[i];
  if (difference) return reply({ ok: false, error: 'รหัสผู้ดูแลไม่ถูกต้อง' }, 401);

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
  const columns = 'created_at, age, temple, score, total, level, answers';
  try {
    if (url.pathname === '/api/admin/export') {
      const result = await env.DB.prepare(`SELECT ${columns} FROM submissions${where} ORDER BY created_at DESC, id DESC LIMIT 10001`).bind(...values).all();
      if (result.results.length > 10000) return reply({ ok: false, error: 'เกิน 10,000 รายการ กรุณาเลือกช่วงวันที่ให้แคบลงก่อนดาวน์โหลด' }, 413);
      const cell = value => {
        let text = String(value ?? '');
        if (/^[\s\uFEFF]*[=+\-@]/.test(text)) text = "'" + text;
        return '"' + text.replaceAll('"', '""') + '"';
      };
      const rows = [['วันเวลา (ประเทศไทย)', 'อายุ (ปี)', 'ชื่อวัด', 'คะแนน', 'คะแนนเต็ม', 'ระดับผลคะแนน', ...Array.from({ length: 10 }, (_, i) => `ข้อ ${i + 1}`)]];
      for (const row of result.results) {
        const thaiTime = new Date(Date.parse(row.created_at) + 7 * 3600000).toISOString().slice(0, 19).replace('T', ' ');
        rows.push([thaiTime, row.age, row.temple, row.score, row.total, row.level, ...JSON.parse(row.answers).map(answer => 'กขคง'[answer])]);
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
