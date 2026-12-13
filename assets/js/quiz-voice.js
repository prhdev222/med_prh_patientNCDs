(() => {
    const form = document.getElementById('quiz-form');
    if (!form) return;
    const status = document.getElementById('voice-status');
    const link = document.getElementById('voice-page');
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    const policy = document.permissionsPolicy || document.featurePolicy;
    const allowed = window.self === window.top && (!policy || policy.allowsFeature('microphone'));
    link.hidden = window.self === window.top;
    let active = null;
    let activeButton = null;
    let timer = null;
    const letters = ['ก', 'ข', 'ค', 'ง'];
    const aliases = [['ก', 'กอ', 'กไก่', 'กอไก่', 'ไก่', 'a', 'เอ', '1', 'หนึ่ง'], ['ข', 'ขอ', 'ขไข่', 'ขอไข่', 'ไข่', 'b', 'บี', '2', 'สอง'], ['ค', 'คอ', 'คควาย', 'คอควาย', 'ควาย', 'c', 'ซี', '3', 'สาม'], ['ง', 'งอ', 'งงู', 'งองู', 'งู', 'd', 'ดี', '4', 'สี่']];
    const ones = ['', 'หนึ่ง', 'สอง', 'สาม', 'สี่', 'ห้า', 'หก', 'เจ็ด', 'แปด', 'เก้า'];
    const ages = new Map();
    for (let age = 1; age <= 120; age++) {
        const rest = age % 100, tens = Math.floor(rest / 10), unit = rest % 10;
        const word = (age >= 100 ? 'หนึ่งร้อย' : '') + (tens ? (tens === 1 ? '' : tens === 2 ? 'ยี่' : ones[tens]) + 'สิบ' : '') + (unit === 1 && (tens || age > 100) ? 'เอ็ด' : ones[unit]);
        ages.set(word, age);
    }
    for (const [field, label] of [['age', 'อายุ'], ['temple', 'ชื่อวัด']]) {
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.voiceField = field;
        button.dataset.voiceLabel = `🎤 พูด${label}`;
        button.textContent = button.dataset.voiceLabel;
        button.setAttribute('aria-controls', field);
        form.querySelector(`#${field}`).after(button);
    }
    const consent = form.querySelector('#consent');
    const personalFields = form.querySelector('#personal-fields');
    function updateConsent() {
        if (!consent || !personalFields) return;
        const accepted = consent.checked;
        personalFields.hidden = !accepted;
        personalFields.querySelectorAll('input').forEach(input => { input.disabled = !accepted; if (!accepted) input.value = ''; });
        personalFields.querySelectorAll('[data-voice-field]').forEach(button => { button.disabled = !accepted || !Recognition || !allowed; });
        next.disabled = !accepted;
        document.dispatchEvent(new Event('ncd:stop-speech'));
    }
    const panes = [form.querySelector('.participant'), ...form.querySelectorAll('#questions > fieldset')];
    const submit = form.querySelector('[type="submit"]');
    const progress = document.createElement('p');
    progress.id = 'quiz-progress';
    progress.tabIndex = -1;
    progress.setAttribute('aria-live', 'polite');
    const previous = document.createElement('button');
    previous.type = 'button';
    previous.id = 'quiz-previous';
    previous.textContent = '← ย้อนกลับ';
    const next = document.createElement('button');
    next.type = 'button';
    next.id = 'quiz-next';
    const navigation = document.createElement('div');
    Object.assign(navigation.style, { display: 'flex', flexWrap: 'wrap', gap: '8px', margin: '20px 0' });
    navigation.append(previous, next, submit);
    form.prepend(progress);
    form.append(navigation);
    const introduction = document.createElement('p');
    introduction.textContent = consent ? 'อ่านความยินยอมและติ๊กยินยอมก่อนกรอกอายุและชื่อวัด แล้วกดเริ่มทำแบบทดสอบ ตอบทีละข้อและกดถัดไป ข้อสุดท้ายจึงกดส่งคำตอบ' : 'กรอกอายุและชื่อวัด แล้วกดเริ่มทำแบบทดสอบ ตอบทีละข้อและกดถัดไป ข้อสุดท้ายจึงกดส่งคำตอบ';
    introduction.dataset.audioSrc = form.dataset.audioBase + 'intro.mp3';
    panes[0].querySelector('legend').after(introduction);
    panes[0].id = 'quiz-participant';
    let step = 0;

    function showStep(index, focus = true) {
        document.dispatchEvent(new Event('ncd:stop-speech'));
        step = index;
        panes.forEach((pane, i) => {
            pane.hidden = i !== step;
            pane.querySelectorAll('input').forEach(input => { input.required = i === step; });
        });
        progress.textContent = step ? `ข้อ ${step} จาก ${panes.length - 1}` : consent ? 'ก่อนเริ่ม: อ่านความยินยอมและกรอกข้อมูล' : 'ก่อนเริ่ม: กรอกอายุและชื่อวัด';
        previous.hidden = step === 0;
        next.hidden = step === panes.length - 1;
        next.textContent = step === 0 ? 'เริ่มทำแบบทดสอบ →' : 'ข้อถัดไป →';
        submit.hidden = step !== panes.length - 1;
        const listen = document.querySelector('.speech-controls [data-read-target]');
        listen.dataset.readTarget = `#${panes[step].id}`;
        listen.textContent = step ? `🔊 ฟังข้อ ${step}` : '🔊 ฟังวิธีทำ';
        if (focus) {
            if (allowed && Recognition) status.textContent = step ? 'เลือกคำตอบแล้วกดข้อถัดไป หรือกดพูดตอบข้อนี้' : 'กรอกอายุและชื่อวัด แล้วกดเริ่มทำแบบทดสอบ';
            progress.focus({ preventScroll: true });
            progress.scrollIntoView({ block: 'start' });
        }
    }

    function forward() {
        if (step === 0) form.querySelector('#temple').value = form.querySelector('#temple').value.trim();
        const invalid = panes[step].querySelector('input:invalid');
        if (invalid) {
            status.textContent = step ? 'กรุณาเลือกคำตอบข้อนี้ก่อนกดถัดไป' : 'กรุณากรอกอายุและชื่อวัดให้ครบ';
            invalid.reportValidity();
            return;
        }
        if (step < panes.length - 1) showStep(step + 1);
    }

    previous.addEventListener('click', () => { if (step > 0) showStep(step - 1); });
    next.addEventListener('click', forward);
    form.addEventListener('submit', event => {
        if (step < panes.length - 1) {
            event.preventDefault();
            event.stopImmediatePropagation();
            forward();
            return;
        }
        const missing = panes.findIndex((pane, i) => i > 0 && !pane.querySelector('input:checked'));
        if (missing > 0) {
            event.preventDefault();
            event.stopImmediatePropagation();
            showStep(missing);
            return;
        }
        previous.disabled = true;
        next.disabled = true;
    }, true);
    showStep(0, false);
    if (consent) {
        consent.checked = false;
        consent.addEventListener('change', updateConsent);
        updateConsent();
    }

    function stop() {
        const previous = active;
        active = null;
        clearTimeout(timer);
        if (activeButton) activeButton.textContent = activeButton.dataset.voiceLabel || '🎤 พูดตอบข้อนี้';
        activeButton = null;
        if (previous) previous.abort();
    }

    function speak(text, file) {
        document.dispatchEvent(new CustomEvent('ncd:speak', { detail: { text, audioSrc: file ? form.dataset.audioBase + file : undefined } }));
    }

    if (!Recognition || !allowed) {
        form.querySelectorAll('[data-voice-answer], [data-voice-field]').forEach(button => { button.disabled = true; });
        status.textContent = !allowed
            ? (window.self !== window.top ? 'หน้านี้ไม่อนุญาตไมโครโฟน กดเปิดหน้าแบบทดสอบสำหรับตอบด้วยเสียงด้านล่าง' : 'หน้านี้ไม่อนุญาตไมโครโฟน กรุณาตรวจสิทธิ์ไมโครโฟนในเบราว์เซอร์')
            : 'เบราว์เซอร์นี้ยังไม่รองรับการพูดตอบ ลองเปิดด้วย Chrome หรือให้ผู้ช่วยกดเลือกคำตอบ';
    }

    document.addEventListener('click', event => {
        const button = event.target.closest('[data-voice-answer], [data-voice-field]');
        if (!button || button.disabled || !Recognition || !allowed) return;
        if (activeButton === button) { active.stop(); return; }
        stop();
        document.dispatchEvent(new Event('ncd:stop-speech'));
        const recognition = new Recognition();
        recognition.lang = 'th-TH';
        recognition.continuous = false;
        recognition.interimResults = false;
        recognition.maxAlternatives = 1;
        active = recognition;
        activeButton = button;
        button.textContent = '⏹ หยุดรับเสียง';
        const field = button.dataset.voiceField;
        status.textContent = field ? (field === 'age' ? 'กำลังฟังอายุ เช่น อายุเจ็ดสิบปี' : 'กำลังฟังชื่อวัด เช่น วัดเทพลีลา') : `กำลังฟังคำตอบข้อ ${Number(button.dataset.voiceAnswer) + 1} พูดว่า ข้อ ก ข้อ ข ข้อ ค หรือ ข้อ ง`;
        let received = false;
        recognition.onresult = event => {
            if (active !== recognition) return;
            received = true;
            const transcript = event.results[0][0].transcript;
            const confidence = event.results[0][0].confidence;
            if (field) {
                stop();
                const input = form.querySelector(`#${field}`);
                if (input.disabled || panes[0].hidden) return;
                let value = transcript.trim().replace(/(?:ครับ|ค่ะ|คะ)[.!?\s]*$/, '').trim().replace(/[.!?ฯ]+$/, '').trim();
                if (field === 'age') {
                    value = value.replace(/[๐-๙]/g, digit => '๐๑๒๓๔๕๖๗๘๙'.indexOf(digit)).replace(/\s+/g, '')
                        .replace(/^(?:อาตมาอายุ|ผมอายุ|อายุ)/, '').replace(/ปี[.!?]*$/, '').replace(/^ร้อย/, 'หนึ่งร้อย');
                    value = /^\d{1,3}$/.test(value) ? Number(value) : ages.get(value);
                } else {
                    value = value.replace(/^(?:ชื่อวัด|สังกัดวัด|วัดชื่อ)\s*(?:วัด)?/, 'วัด').trim();
                }
                const valid = field === 'age' ? Number.isInteger(value) && value >= 1 && value <= 120 : value.length > 0 && value.length <= 120 && !/[\u0000-\u001f\u007f]/.test(value);
                if (!valid || (confidence > 0 && confidence < .6)) {
                    status.textContent = field === 'age' ? 'ยังฟังอายุไม่ชัด กรุณาพูดอายุ 1–120 ปีอีกครั้ง หรือพิมพ์ในช่อง' : 'ยังฟังชื่อวัดไม่ชัด กรุณาพูดใหม่ หรือพิมพ์ในช่อง';
                    speak(status.textContent);
                    return;
                }
                input.value = String(value);
                input.dispatchEvent(new Event('input', { bubbles: true }));
                input.dispatchEvent(new Event('change', { bubbles: true }));
                input.focus();
                status.textContent = (field === 'age' ? `กรอกอายุ ${value} ปีแล้ว` : `กรอกชื่อวัด ${value} แล้ว`) + ' กรุณาตรวจสอบ แก้ไขได้ก่อนกดเริ่มทำแบบทดสอบ';
                speak(status.textContent);
                return;
            }
            const normalized = transcript.toLowerCase().replace(/[\s.!?ฯ]+/g, '')
                .replace(/(?:ครับ|ค่ะ|คะ)$/, '').replace(/^(?:ขอเลือก|ตอบว่า|ตอบ|เลือก)?(?:ตัวเลือกที่|ตัวเลือก|ข้อ)?/, '');
            const answer = aliases.findIndex(group => group.includes(normalized));
            stop();
            if (answer < 0 || (confidence > 0 && confidence < .6)) {
                status.textContent = `ได้ยินว่า “${transcript}” ยังไม่ได้เลือกคำตอบ กรุณาพูดเพียงข้อ ก ข้อ ข ข้อ ค หรือ ข้อ ง`;
                speak('ยังฟังคำตอบไม่ชัด กรุณาพูดตอบใหม่', 'answer-unclear.mp3');
                return;
            }
            const radio = form.querySelector(`input[name="q${button.dataset.voiceAnswer}"][value="${answer}"]`);
            if (!radio || radio.disabled) return;
            radio.checked = true;
            radio.dispatchEvent(new CustomEvent('change', { bubbles: true, detail: { voiceAnswer: true } }));
        };
        recognition.onerror = () => {
            if (active !== recognition) return;
            stop();
            status.textContent = 'รับเสียงไม่ได้ กรุณาตรวจสิทธิ์ไมโครโฟนและอินเทอร์เน็ต หรือลองเปิดด้วย Chrome';
            speak('ยังรับคำตอบเสียงไม่ได้ กรุณาตรวจสิทธิ์ไมโครโฟน', 'microphone-error.mp3');
        };
        recognition.onend = () => {
            if (active !== recognition) return;
            stop();
            if (!received) {
                status.textContent = 'ยังไม่ได้รับคำตอบ กดพูดตอบอีกครั้ง หรือกดเลือกคำตอบบนหน้าจอ';
                speak('ยังไม่ได้รับคำตอบ กรุณาพูดตอบใหม่', 'answer-unclear.mp3');
            }
        };
        try {
            recognition.start();
            timer = setTimeout(() => { if (active === recognition) recognition.stop(); }, 12000);
        } catch (_) { recognition.onerror(); }
    });

    form.addEventListener('change', event => {
        const radio = event.target;
        if (radio.type !== 'radio' || !radio.closest('#questions')) return;
        stop();
        status.textContent = `เลือกข้อ ${letters[Number(radio.value)]} สำหรับคำถามที่ ${Number(radio.name.slice(1)) + 1} แล้ว ยังไม่ได้ส่งแบบทดสอบ`;
        if (event.detail?.voiceAnswer) speak(status.textContent, `answer-${radio.value}.mp3`);
        else document.dispatchEvent(new Event('ncd:stop-speech'));
    });
    document.addEventListener('ncd:stop-speech', stop);
    document.addEventListener('click', event => { if (event.target.closest('[data-read-target]')) stop(); });
    window.addEventListener('pagehide', stop);
})();
