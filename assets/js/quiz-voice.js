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

    function stop() {
        const previous = active;
        active = null;
        clearTimeout(timer);
        if (activeButton) activeButton.textContent = '🎤 พูดตอบข้อนี้';
        activeButton = null;
        if (previous) previous.abort();
    }

    function speak(text, file) {
        document.dispatchEvent(new CustomEvent('ncd:speak', { detail: { text, audioSrc: form.dataset.audioBase + file } }));
    }

    if (!Recognition || !allowed) {
        form.querySelectorAll('[data-voice-answer]').forEach(button => { button.disabled = true; });
        status.textContent = !allowed
            ? (window.self !== window.top ? 'หน้านี้ไม่อนุญาตไมโครโฟน กดเปิดหน้าแบบทดสอบสำหรับตอบด้วยเสียงด้านล่าง' : 'หน้านี้ไม่อนุญาตไมโครโฟน กรุณาตรวจสิทธิ์ไมโครโฟนในเบราว์เซอร์')
            : 'เบราว์เซอร์นี้ยังไม่รองรับการพูดตอบ ลองเปิดด้วย Chrome หรือให้ผู้ช่วยกดเลือกคำตอบ';
    }

    document.addEventListener('click', event => {
        const button = event.target.closest('[data-voice-answer]');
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
        status.textContent = `กำลังฟังคำตอบข้อ ${Number(button.dataset.voiceAnswer) + 1} พูดว่า ข้อ ก ข้อ ข ข้อ ค หรือ ข้อ ง`;
        let received = false;
        recognition.onresult = event => {
            if (active !== recognition) return;
            received = true;
            const transcript = event.results[0][0].transcript;
            const normalized = transcript.toLowerCase().replace(/[\s.!?ฯ]+/g, '')
                .replace(/(?:ครับ|ค่ะ|คะ)$/, '').replace(/^(?:ขอเลือก|ตอบว่า|ตอบ|เลือก)?(?:ตัวเลือกที่|ตัวเลือก|ข้อ)?/, '');
            const answer = aliases.findIndex(group => group.includes(normalized));
            const confidence = event.results[0][0].confidence;
            stop();
            if (answer < 0 || (confidence > 0 && confidence < .6)) {
                status.textContent = `ได้ยินว่า “${transcript}” ยังไม่ได้เลือกคำตอบ กรุณาพูดเพียงข้อ ก ข้อ ข ข้อ ค หรือ ข้อ ง`;
                speak('ยังฟังคำตอบไม่ชัด กรุณาพูดตอบใหม่', 'answer-unclear.mp3');
                return;
            }
            const radio = form.querySelector(`input[name="q${button.dataset.voiceAnswer}"][value="${answer}"]`);
            if (!radio || radio.disabled) return;
            radio.checked = true;
            radio.dispatchEvent(new Event('change', { bubbles: true }));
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
        speak(status.textContent, `answer-${radio.value}.mp3`);
    });
    document.addEventListener('ncd:stop-speech', stop);
    document.addEventListener('click', event => { if (event.target.closest('[data-read-target]')) stop(); });
    window.addEventListener('pagehide', stop);
})();
