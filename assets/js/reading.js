(() => {
    const root = document.documentElement;
    const systemTheme = window.matchMedia('(prefers-color-scheme: dark)');
    let size = 100;
    let theme = null;
    try {
        const savedSize = Number(localStorage.getItem('ncd-text-size'));
        if ([100, 125, 150].includes(savedSize)) size = savedSize;
        const savedTheme = localStorage.getItem('ncd-theme');
        if (['light', 'dark'].includes(savedTheme)) theme = savedTheme;
    } catch (_) { /* Storage may be unavailable in private browsers. */ }

    function apply() {
        root.style.fontSize = `${size}%`;
        root.dataset.theme = theme || (systemTheme.matches ? 'dark' : 'light');
        const output = document.getElementById('text-size');
        if (!output) return;
        output.textContent = `${size}%`;
        document.getElementById('text-smaller').disabled = size === 100;
        document.getElementById('text-larger').disabled = size === 150;
        document.getElementById('theme-toggle').setAttribute('aria-pressed', String(root.dataset.theme === 'dark'));
    }

    function save() {
        apply();
        try {
            localStorage.setItem('ncd-text-size', String(size));
            if (theme) localStorage.setItem('ncd-theme', theme);
        } catch (_) { /* Controls still work without persistence. */ }
    }

    apply();
    systemTheme.addEventListener('change', apply);
    document.addEventListener('DOMContentLoaded', () => {
        apply();
        document.getElementById('text-smaller').addEventListener('click', () => {
            size = Math.max(100, size - 25);
            save();
        });
        document.getElementById('text-larger').addEventListener('click', () => {
            size = Math.min(150, size + 25);
            save();
        });
        document.getElementById('text-reset').addEventListener('click', () => {
            size = 100;
            save();
        });
        document.getElementById('theme-toggle').addEventListener('click', () => {
            theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
            save();
        });
    });
})();
