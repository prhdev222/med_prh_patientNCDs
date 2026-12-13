(() => {
  const get = id => document.getElementById(id);
  const status = get('status');
  let token = '', page = 1, totalPages = 1, applied = { from: '', to: '' };
  let reportRequest = null, exportRequest = null, passwordRequest = null;
  const number = new Intl.NumberFormat('th-TH', { maximumFractionDigits: 2 });
  const date = new Intl.DateTimeFormat('th-TH', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Bangkok' });

  function logout(message = 'ออกจากระบบแล้ว') {
    token = '';
    reportRequest?.abort();
    exportRequest?.abort();
    passwordRequest?.abort();
    get('dashboard').hidden = true;
    get('login').hidden = false;
    get('login').reset();
    get('filters').reset();
    get('change-password').reset();
    get('password-settings').open = false;
    get('password-status').textContent = '';
    for (const id of ['rows', 'levels', 'range', 'page-number', 'count', 'average', 'maximum', 'minimum']) get(id).replaceChildren();
    get('sign-in').disabled = false;
    status.textContent = message;
    get('password').focus();
  }

  function busy(value) {
    for (const id of ['sign-in', 'search', 'reset-filters', 'download', 'previous', 'next', 'save-password']) get(id).disabled = value;
    if (!value) { get('previous').disabled = page <= 1; get('next').disabled = page >= totalPages; }
  }

  function row(values) {
    const tr = document.createElement('tr');
    for (const value of values) {
      const td = document.createElement('td');
      if (value instanceof Node) td.append(value); else td.textContent = String(value);
      tr.append(td);
    }
    return tr;
  }

  async function loadReport(requestedPage = 1, filter = applied) {
    reportRequest?.abort();
    const controller = new AbortController();
    reportRequest = controller;
    const session = token;
    const timeout = setTimeout(() => controller.abort(), 25000);
    busy(true);
    status.textContent = 'กำลังอ่านข้อมูล…';
    try {
      const query = new URLSearchParams({ ...filter, page: requestedPage });
      const response = await fetch('/api/admin/report?' + query, { headers: { Authorization: 'Bearer ' + session }, signal: controller.signal, cache: 'no-store' });
      const data = await response.json();
      if (session !== token || reportRequest !== controller) return;
      if (response.status === 401) { logout(data.error); return; }
      if (!response.ok || !data.ok) throw new Error(data.error || 'ยังอ่านข้อมูลไม่ได้');
      applied = { ...filter };
      page = data.page;
      totalPages = Math.max(1, Math.ceil(data.summary.submission_count / data.pageSize));
      get('count').textContent = number.format(data.summary.submission_count);
      get('average').textContent = number.format(data.summary.average_score);
      get('maximum').textContent = number.format(data.summary.maximum_score);
      get('minimum').textContent = number.format(data.summary.minimum_score);
      get('levels').replaceChildren(...data.levels.map(level => row([level.level, number.format(level.submission_count), number.format(level.percentage) + '%'])));
      get('rows').replaceChildren(...data.rows.map(result => {
        const details = document.createElement('details');
        const summary = document.createElement('summary');
        summary.textContent = 'ดู 10 ข้อ';
        const answers = document.createElement('p');
        answers.textContent = JSON.parse(result.answers).map((answer, i) => `${i + 1}. ${'กขคง'[answer]}`).join(' · ');
        details.append(summary, answers);
        const consent = result.consent_version && result.consented_at ? `ยินยอมแล้ว · ${date.format(new Date(result.consented_at))} · ${result.consent_version}` : 'ไม่มีข้อมูล (รายการเดิม)';
        return row([date.format(new Date(result.created_at)), result.age, result.temple, `${result.score} / ${result.total}`, result.level, consent, details]);
      }));
      if (!data.rows.length) {
        const empty = row(['ยังไม่มีข้อมูลในช่วงวันที่นี้']);
        empty.firstChild.colSpan = 7;
        get('rows').append(empty);
      }
      get('range').textContent = filter.from || filter.to ? `ช่วงวันที่ ${filter.from || 'เริ่มเก็บข้อมูล'} ถึง ${filter.to || 'ล่าสุด'} ตามเวลาประเทศไทย` : 'แสดงข้อมูลทั้งหมด';
      get('page-number').textContent = `หน้า ${page} / ${totalPages} · หน้าละ ${data.pageSize} รายการ`;
      get('login').hidden = true;
      get('password').value = '';
      get('dashboard').hidden = false;
      status.textContent = 'อัปเดตข้อมูลแล้ว';
    } catch (error) {
      if (session !== token || reportRequest !== controller) return;
      status.textContent = error.name === 'AbortError' ? 'เชื่อมต่อนานเกินไป กรุณาลองอีกครั้ง' : 'อ่านข้อมูลไม่สำเร็จ: ' + error.message;
      if (!get('login').hidden) token = '';
    } finally {
      clearTimeout(timeout);
      if (reportRequest === controller) busy(false);
    }
  }

  get('login').addEventListener('submit', event => {
    event.preventDefault();
    token = get('password').value.trim();
    if (token) loadReport(1, { from: '', to: '' });
  });
  get('filters').addEventListener('submit', event => {
    event.preventDefault();
    loadReport(1, { from: get('from').value, to: get('to').value });
  });
  get('reset-filters').addEventListener('click', () => { get('filters').reset(); loadReport(1, { from: '', to: '' }); });
  get('previous').addEventListener('click', () => loadReport(page - 1));
  get('next').addEventListener('click', () => loadReport(page + 1));
  get('logout').addEventListener('click', () => logout());
  get('change-password').addEventListener('submit', async event => {
    event.preventDefault();
    const body = { currentPassword: get('current-password').value, newPassword: get('new-password').value, confirmPassword: get('confirm-password').value };
    const message = get('password-status');
    if (body.newPassword !== body.confirmPassword) { message.textContent = 'รหัสใหม่และการยืนยันไม่ตรงกัน'; return; }
    const controller = new AbortController();
    passwordRequest = controller;
    const session = token;
    const timeout = setTimeout(() => controller.abort(), 25000);
    busy(true);
    get('change-password').querySelectorAll('input').forEach(input => { input.disabled = true; });
    message.textContent = 'กำลังเปลี่ยนรหัส…';
    try {
      const response = await fetch('/api/admin/password', { method: 'POST', headers: { Authorization: 'Bearer ' + session, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: controller.signal, cache: 'no-store' });
      const data = await response.json();
      if (session !== token) return;
      if (response.status === 401) { logout(data.error); return; }
      if (!response.ok || !data.ok) { message.textContent = data.error || 'เปลี่ยนรหัสไม่สำเร็จ'; return; }
      logout('เปลี่ยนรหัสผู้ดูแลแล้ว กรุณาเข้าสู่ระบบด้วยรหัสใหม่ รหัสเดิมใช้ไม่ได้แล้ว');
    } catch (_) {
      if (session === token) message.textContent = 'ยังยืนยันการเปลี่ยนรหัสไม่ได้ กรุณาลองเข้าสู่ระบบด้วยรหัสใหม่ก่อนกดบันทึกซ้ำ';
    } finally {
      clearTimeout(timeout);
      get('change-password').querySelectorAll('input').forEach(input => { input.disabled = false; });
      if (passwordRequest === controller) busy(false);
    }
  });
  get('download').addEventListener('click', async () => {
    const controller = new AbortController();
    exportRequest = controller;
    const session = token;
    const timeout = setTimeout(() => controller.abort(), 25000);
    busy(true);
    status.textContent = 'กำลังเตรียม CSV…';
    try {
      const response = await fetch('/api/admin/export?' + new URLSearchParams(applied), { headers: { Authorization: 'Bearer ' + session }, signal: controller.signal, cache: 'no-store' });
      if (session !== token) return;
      if (!response.ok) {
        const data = await response.json();
        if (response.status === 401) { logout(data.error); return; }
        throw new Error(data.error || 'ดาวน์โหลดไม่สำเร็จ');
      }
      const blob = await response.blob();
      if (session !== token) return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `NCDs-${applied.from || 'ทั้งหมด'}-${applied.to || 'ล่าสุด'}.csv`;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      status.textContent = 'ดาวน์โหลด CSV แล้ว เปิดไฟล์ด้วย Excel ได้';
    } catch (error) {
      if (session === token) status.textContent = error.name === 'AbortError' ? 'ดาวน์โหลดนานเกินไป กรุณาเลือกช่วงวันที่แคบลงแล้วลองใหม่' : error.message;
    } finally {
      clearTimeout(timeout);
      if (exportRequest === controller) busy(false);
    }
  });
  window.addEventListener('pagehide', () => logout(''));
})();
