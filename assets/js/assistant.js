(() => {
    const launcher = document.getElementById('assistant-launcher');
    const panel = document.getElementById('site-assistant');
    const question = document.getElementById('assistant-question');
    const answers = document.getElementById('assistant-answers');
    const segmenter = new Intl.Segmenter('th', { granularity: 'word' });
    const stopWords = new Set(['อะไร', 'อย่างไร', 'ยังไง', 'ไหม', 'มั้ย', 'คะ', 'ค่ะ', 'ครับ', 'นะ', 'หน่อย', 'ช่วย', 'ขอ', 'ถาม', 'อยาก', 'รู้', 'เรื่อง', 'เกี่ยวกับ', 'คือ', 'เป็น', 'การ', 'ที่', 'มี', 'ของ', 'และ', 'ใน', 'ได้', 'ต้อง', 'จะ', 'ไป', 'ดู', 'พา', 'ให้', 'ทำ', 'เท่าไหร่', 'เท่าไร']);
    const diseaseTopics = {
        diabetes: ['เบาหวาน', 'diabetes'],
        hypertension: ['ความดัน', 'hypertension'],
        obesity: ['โรคอ้วน', 'obesity'],
        lipid: ['ไขมันในเลือด', 'dyslipidemia'],
        metabolic: ['metabolic', 'เมตาบอลิก'],
    };
    const entries = [...document.querySelectorAll('.content-section h3, .content-section h4, .content-section p, .content-section li')]
        .filter(element => !element.closest('.result') && !element.querySelector('p, li'))
        .map(element => ({
            element,
            section: element.closest('.content-section'),
            text: element.textContent.replace(/\s+/g, ' ').trim(),
        }));

    function open() {
        panel.hidden = false;
        launcher.setAttribute('aria-expanded', 'true');
        question.focus();
    }

    function close(returnFocus = true) {
        panel.hidden = true;
        launcher.setAttribute('aria-expanded', 'false');
        if (returnFocus) launcher.focus();
    }

    launcher.addEventListener('click', () => panel.hidden ? open() : close());
    document.getElementById('assistant-close').addEventListener('click', () => close());
    panel.addEventListener('keydown', event => {
        if (event.key === 'Escape') close();
    });

    function search(query) {
        question.value = query;
        const sections = Object.entries(diseaseTopics)
            .filter(([, words]) => words.some(word => query.toLowerCase().includes(word)))
            .map(([id]) => id);
        let keywords = query.toLowerCase();
        for (const id of sections) {
            for (const word of diseaseTopics[id]) keywords = keywords.replaceAll(word, ' ');
        }
        const terms = [...new Set([...segmenter.segment(keywords)]
            .filter(part => part.isWordLike && part.segment.length > 1 && !stopWords.has(part.segment))
            .map(part => part.segment))];
        const matches = entries.filter(entry => !sections.length || sections.includes(entry.section.id)).map(entry => ({
            ...entry,
            score: terms.length ? terms.reduce((score, term) => {
                const inTitle = entry.section.querySelector('h2').textContent.toLowerCase().includes(term);
                return score + (entry.text.toLowerCase().includes(term) ? 3 : inTitle ? 1 : 0) + (inTitle ? .25 : 0);
            }, 0) : (sections.length ? 1 : 0),
        })).filter(entry => entry.score > 0).sort((a, b) => b.score - a.score);

        answers.replaceChildren();
        const status = document.createElement('p');
        status.textContent = matches.length
            ? `ข้อความในเว็บที่เกี่ยวข้องกับ “${query}”`
            : 'ยังไม่พบข้อมูลที่ตรงกับคำถามในเว็บนี้ ลองระบุหัวข้อ เช่น เบาหวาน ความดัน นับคาร์บ หรือ BMI';
        answers.append(status);
        const seen = new Set();
        for (const entry of matches) {
            if (seen.has(entry.text)) continue;
            seen.add(entry.text);
            const card = document.createElement('article');
            const title = document.createElement('h3');
            title.textContent = entry.section.querySelector('h2').textContent;
            const quote = document.createElement('blockquote');
            quote.textContent = entry.text;
            const go = document.createElement('button');
            go.type = 'button';
            go.textContent = 'พาไปอ่านตรงนี้ →';
            go.addEventListener('click', () => {
                showSection(entry.section.id);
                close(false);
                entry.element.tabIndex = -1;
                entry.element.focus({ preventScroll: true });
                entry.element.scrollIntoView({ block: 'center' });
            });
            card.append(title, quote, go);
            answers.append(card);
            if (seen.size === 3) break;
        }
        answers.scrollTop = 0;
    }

    document.getElementById('assistant-form').addEventListener('submit', event => {
        event.preventDefault();
        const query = question.value.trim();
        if (query) search(query);
    });
    document.querySelectorAll('[data-assistant-query]').forEach(button => {
        button.addEventListener('click', () => search(button.dataset.assistantQuery));
    });
})();
