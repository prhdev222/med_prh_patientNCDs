// The build prepends the shared quiz logic and the admin handler.
const origins = new Set(['https://ncd-prh-quiz.pages.dev', 'https://prhdev222.github.io']);

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    if (path.startsWith('/api/admin/')) return handleAdmin(request, env);
    if (!path.startsWith('/api/')) return env.ASSETS.fetch(request);
    const origin = request.headers.get('Origin');
    const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', Vary: 'Origin' };
    const allowed = origin === url.origin || origins.has(origin);
    if (allowed) headers['Access-Control-Allow-Origin'] = origin;
    const reply = (body, status = 200) => Response.json(body, { status, headers });
    if (origin && !allowed) return reply({ ok: false, error: 'ไม่อนุญาตให้ส่งจากเว็บไซต์นี้' }, 403);
    if (!['/api/quiz', '/api/health'].includes(path)) return reply({ ok: false }, 404);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: {
      ...headers, 'Access-Control-Allow-Methods': 'POST, GET, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type',
    } });
    if (path === '/api/health' && request.method === 'GET') {
      try {
        await env.DB.prepare('SELECT id FROM submissions LIMIT 1').all();
        return reply({ ok: true });
      } catch (_) { return reply({ ok: false }, 503); }
    }
    if (path !== '/api/quiz' || request.method !== 'POST') return reply({ ok: false, error: 'วิธีส่งข้อมูลไม่ถูกต้อง' }, 405);
    let payload;
    try {
      const reader = request.body?.getReader();
      if (!reader) return reply({ ok: false, error: 'ไม่พบคำตอบ' }, 400);
      const chunks = [];
      let size = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 8192) {
          await reader.cancel();
          return reply({ ok: false, error: 'ข้อมูลที่ส่งมีขนาดเกินกำหนด' }, 413);
        }
        chunks.push(value);
      }
      const bytes = new Uint8Array(size);
      let offset = 0;
      for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
      payload = JSON.parse(new TextDecoder().decode(bytes));
    } catch (_) { return reply({ ok: false, error: 'รูปแบบข้อมูลไม่ถูกต้อง กรุณาเปิดแบบทดสอบใหม่' }, 400); }
    if (payload?.version !== QUIZ_VERSION) return reply({ ok: false, error: 'แบบทดสอบมีการอัปเดต กรุณาเปิดหน้าแบบทดสอบใหม่' }, 409);
    if (payload.consent !== true) return reply({ ok: false, error: 'กรุณาอ่านและติ๊กยินยอมให้เก็บข้อมูลก่อนเริ่มแบบทดสอบ' }, 400);
    if (payload.consentVersion !== CONSENT_VERSION) return reply({ ok: false, error: 'ข้อความความยินยอมมีการอัปเดต กรุณาเปิดหน้าแบบทดสอบใหม่' }, 409);
    let temple;
    try { temple = validate_(payload); }
    catch (_) { return reply({ ok: false, error: 'กรุณาตรวจอายุ 1–120 ปี ชื่อวัด และคำตอบให้ครบทั้ง 10 ข้อ' }, 400); }
    const result = grade_(payload.answers);
    const answers = JSON.stringify(payload.answers);
    try {
      const [, saved] = await env.DB.batch([
        env.DB.prepare(`INSERT INTO submissions (id, version, age, temple, answers, score, total, level, consent_version, consented_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING`)
          .bind(payload.id, payload.version, payload.age, temple, answers, result.score, result.total, result.level, CONSENT_VERSION, new Date().toISOString()),
        env.DB.prepare('SELECT version, age, temple, answers, consent_version FROM submissions WHERE id = ?').bind(payload.id),
      ]);
      const row = saved.results[0];
      if (!row) throw new Error('Write not confirmed');
      if (row.version !== payload.version || row.age !== payload.age || row.temple !== temple || row.answers !== answers || row.consent_version !== payload.consentVersion) {
        return reply({ ok: false, error: 'รหัสการส่งนี้ถูกใช้แล้ว กรุณาเริ่มแบบทดสอบใหม่' }, 409);
      }
      return reply({ ok: true, result });
    } catch (error) {
      console.error('D1 quiz write could not be confirmed', error.message);
      return reply({ ok: false, error: 'ฐานข้อมูลยังไม่พร้อม กรุณารอสักครู่แล้วกดส่งอีกครั้ง' }, 503);
    }
  },
};
