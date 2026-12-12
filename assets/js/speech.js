(() => {
    const controls = document.querySelector('.speech-controls');
    if (!controls) return;
    const pause = controls.querySelector('[data-speech-pause]');
    const stopButton = controls.querySelector('[data-speech-stop]');
    const status = controls.querySelector('[data-speech-status]');
    const speedLabel = document.createElement('label');
    speedLabel.textContent = 'ความเร็วอ่าน';
    Object.assign(speedLabel.style, { display: 'inline-flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' });
    const speedSelect = document.createElement('select');
    speedSelect.setAttribute('aria-label', 'ความเร็วอ่าน');
    speedSelect.dataset.speechRate = '';
    Object.assign(speedSelect.style, { font: 'inherit', minHeight: '44px', maxWidth: '100%' });
    for (const [value, label] of [[.75, 'ช้า 0.75 เท่า'], [.9, 'สบาย 0.9 เท่า'], [1, 'ปกติ 1 เท่า'], [1.25, 'เร็ว 1.25 เท่า'], [1.5, 'เร็วมาก 1.5 เท่า']]) {
        speedSelect.add(new Option(label, String(value), value === .9, value === .9));
    }
    speedLabel.append(speedSelect);
    controls.insertBefore(speedLabel, status);
    const speech = window.speechSynthesis;
    let generation = 0;
    let current = null;
    let paused = false;
    let audio = null;
    let rate = .9;
    let replay = null;

    function stop(message = '') {
        generation++;
        current = null;
        replay = null;
        paused = false;
        if (speech) speech.cancel();
        if (audio) {
            audio.onended = null;
            audio.onerror = null;
            audio.pause();
            audio.removeAttribute('src');
            audio.load();
            audio = null;
        }
        pause.disabled = true;
        stopButton.disabled = true;
        pause.textContent = 'พักเสียง';
        status.textContent = message;
    }

    function read(target, source) {
        stop();
        const sources = source ? [source] : target.dataset.audioSrc ? [target.dataset.audioSrc] : [...target.querySelectorAll('[data-audio-src]')].map(element => element.dataset.audioSrc);
        if (sources.length) {
            const token = generation;
            let index = 0;
            function nextAudio() {
                if (token !== generation) return;
                if (index === sources.length) { stop('อ่านจบแล้ว'); return; }
                audio = new Audio(sources[index++]);
                audio.playbackRate = rate;
                audio.onended = nextAudio;
                audio.onerror = () => { if (token === generation) stop('เปิดเสียงไม่สำเร็จ กรุณาตรวจการเชื่อมต่ออินเทอร์เน็ตแล้วกดฟังอีกครั้ง'); };
                audio.play().catch(() => { if (token === generation) stop('ยังเล่นเสียงไม่ได้ กรุณากดฟังอีกครั้ง'); });
            }
            pause.disabled = false;
            stopButton.disabled = false;
            status.textContent = 'กำลังอ่านให้ฟัง';
            nextAudio();
            return;
        }
        if (!speech || !('SpeechSynthesisUtterance' in window)) {
            status.textContent = 'เบราว์เซอร์นี้ยังไม่รองรับการอ่านเนื้อหา ลองเปิดด้วย Chrome หรือ Safari';
            return;
        }
        const voices = speech.getVoices().filter(voice => /^th(?:-|_|$)/i.test(voice.lang));
        const voice = voices.find(voice => voice.localService) || voices[0];
        if (!voice) {
            status.textContent = 'ยังไม่พบเสียงภาษาไทยในเครื่อง ลองเปิดด้วย Chrome หรือ Safari หรือติดตั้งเสียงภาษาไทยในการตั้งค่าอุปกรณ์ แล้วกดอ่านอีกครั้ง';
            return;
        }
        const copy = target.cloneNode(true);
        copy.querySelectorAll('script, style, button, input, select, textarea, iframe, [hidden], [aria-hidden="true"], [style*="display: none"], [style*="display:none"]').forEach(element => element.remove());
        const walker = document.createTreeWalker(copy, NodeFilter.SHOW_TEXT);
        const parts = [];
        while (walker.nextNode()) parts.push(walker.currentNode.textContent);
        const text = parts.join(' ').replace(/\s+/g, ' ').trim();
        if (!text) {
            status.textContent = 'ยังไม่มีข้อความให้อ่าน';
            return;
        }
        // Keep utterances short so long sections do not stall on mobile browsers.
        const chunks = [];
        let chunk = '';
        for (const { segment } of new Intl.Segmenter('th', { granularity: 'word' }).segment(text)) {
            if (chunk.length + segment.length > 180 && chunk) {
                chunks.push(chunk);
                chunk = '';
            }
            chunk += segment;
        }
        if (chunk.trim()) chunks.push(chunk);
        const token = generation;
        let index = 0;
        function next() {
            if (token !== generation) return;
            if (index === chunks.length) {
                stop('อ่านจบแล้ว');
                return;
            }
            current = new SpeechSynthesisUtterance(chunks[index]);
            const utterance = current;
            current.lang = 'th-TH';
            current.voice = voice;
            current.rate = rate;
            current.onend = () => {
                if (current !== utterance || token !== generation) return;
                index++;
                next();
            };
            current.onerror = () => {
                if (current === utterance && token === generation) stop('อ่านเสียงไม่สำเร็จ กรุณากดอ่านอีกครั้ง หรือลองเปิดในเบราว์เซอร์อื่น');
            };
            speech.speak(current);
        }
        pause.disabled = false;
        stopButton.disabled = false;
        status.textContent = 'กำลังอ่านให้ฟัง';
        replay = next;
        next();
    }

    speedSelect.addEventListener('change', () => {
        rate = Number(speedSelect.value);
        if (audio) audio.playbackRate = rate;
        else if (current && replay) {
            // shortcut: native speed changes repeat this chunk; track word boundaries if exact resume is needed.
            current.onend = null;
            current.onerror = null;
            current = null;
            speech.cancel();
            replay();
            if (paused) speech.pause();
            status.textContent = paused ? 'พักเสียงแล้ว' : 'เปลี่ยนความเร็วแล้ว เริ่มอ่านช่วงปัจจุบันอีกครั้ง';
        }
    });

    document.addEventListener('click', event => {
        const button = event.target.closest('[data-read-target]');
        if (!button || button.disabled) return;
        const target = document.querySelector(button.dataset.readTarget);
        if (target && !target.hidden) read(target, button.dataset.audioSrc);
    });
    pause.addEventListener('click', () => {
        if (!current && !audio) return;
        paused = !paused;
        if (audio) {
            if (paused) audio.pause();
            else audio.play().catch(() => stop('ยังเล่นเสียงไม่ได้ กรุณากดฟังอีกครั้ง'));
        } else if (paused) speech.pause();
        else speech.resume();
        pause.textContent = paused ? 'อ่านต่อ' : 'พักเสียง';
        status.textContent = paused ? 'พักเสียงแล้ว' : 'กำลังอ่านให้ฟัง';
    });
    stopButton.addEventListener('click', () => stop('หยุดเสียงแล้ว'));
    document.addEventListener('ncd:stop-speech', () => stop());
    document.addEventListener('ncd:speak', event => {
        const target = document.createElement('p');
        target.textContent = event.detail.text;
        read(target, event.detail.audioSrc);
    });
    window.addEventListener('pagehide', () => stop());
    if (speech) speech.addEventListener('voiceschanged', () => {
        if (!current && !audio && speech.getVoices().some(voice => /^th(?:-|_|$)/i.test(voice.lang))) {
            status.textContent = 'พร้อมอ่านภาษาไทย กดอ่านให้ฟังเพื่อเริ่ม';
        }
    });
})();
