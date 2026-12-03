// Realtime Regex Tester with match highlighting, capture groups & replacement preview
(function () {
    const PRESETS = {
        email: {
            pattern: '([a-zA-Z0-9._%+-]+)@([a-zA-Z0-9.-]+\\.[a-zA-Z]{2,})',
            flags: 'gm',
            sample: 'Contact support@hotroso.github.io or admin@example.com.\nInvalid: user@.com'
        },
        vnphone: {
            pattern: '(?:\\+84|0)(?:3|5|7|8|9)\\d{8}\\b',
            flags: 'gm',
            sample: 'Hotline: 0912345678, CSKH: +84987654321, Zalo: 0356789123\nInvalid: 0123456'
        },
        url: {
            pattern: 'https?:\\/\\/[\\w.-]+(?:\\.[\\w\\.-]+)+[\\w\\-._~:/?#[\\]@!$&\'()*+,;=.]+',
            flags: 'gm',
            sample: 'Visit https://hotroso.github.io/encode/jwt/ or http://localhost:3000/api?v=1'
        },
        ipv4: {
            pattern: '\\b(?:(?:25[0-5]|2[0-4]\\d|1?\\d?\\d)\\.){3}(?:25[0-5]|2[0-4]\\d|1?\\d?\\d)\\b',
            flags: 'gm',
            sample: 'Servers: 192.168.1.1, 10.0.0.254, 8.8.8.8 (invalid: 999.1.2.3)'
        },
        date: {
            pattern: '(\\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\\d|3[01])',
            flags: 'gm',
            sample: 'Releases: 2026-12-03, 2026-01-15 (invalid: 2026-13-45)'
        },
        hex: {
            pattern: '#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\\b',
            flags: 'gm',
            sample: 'Primary: #3b82f6, Dark: #0f172a, Short: #fff, Alpha: #2563eb80'
        }
    };

    Tools.register('regex', {
        init(root) {
            const $ = (sel) => root.querySelector(sel);
            const patternEl = $('#rx-pattern');
            const flagsEl = $('#rx-flags');
            const textEl = $('#rx-text');
            const countEl = $('#rx-count');
            const errorEl = $('#rx-error');
            const highlightEl = $('#rx-highlight');
            const replaceEl = $('#rx-replace');
            const replacedOut = $('#rx-replaced-out');
            const matchesWrap = $('#rx-matches-wrap');
            const matchesBody = $('#rx-matches-body');

            const setError = (msg) => {
                errorEl.textContent = msg || '';
                errorEl.hidden = !msg;
            };

            const evaluate = () => {
                setError('');
                const pat = patternEl.value;
                const rawFlags = flagsEl.value.replace(/[^gimsuy]/g, '');
                const text = textEl.value;

                if (!pat) {
                    countEl.textContent = '0 matches';
                    highlightEl.textContent = text;
                    matchesWrap.hidden = true;
                    replacedOut.hidden = true;
                    return;
                }

                let re;
                try {
                    re = new RegExp(pat, rawFlags);
                } catch (e) {
                    setError('Invalid regex: ' + e.message);
                    countEl.textContent = 'Error';
                    highlightEl.textContent = text;
                    matchesWrap.hidden = true;
                    replacedOut.hidden = true;
                    return;
                }

                const matches = [];
                if (re.global || re.sticky) {
                    let m;
                    let guard = 0;
                    while ((m = re.exec(text)) !== null && guard < 1000) {
                        matches.push(m);
                        if (m[0].length === 0) re.lastIndex++;
                        guard++;
                    }
                } else {
                    const m = re.exec(text);
                    if (m) matches.push(m);
                }

                countEl.textContent = `${matches.length} ${matches.length === 1 ? 'match' : 'matches'}`;

                // Highlight preview
                highlightEl.innerHTML = '';
                let cursor = 0;
                const frag = document.createDocumentFragment();
                matches.forEach(m => {
                    if (m.index > cursor) {
                        frag.appendChild(document.createTextNode(text.slice(cursor, m.index)));
                    }
                    const mark = document.createElement('mark');
                    mark.textContent = m[0] || '∅';
                    frag.appendChild(mark);
                    cursor = m.index + m[0].length;
                });
                if (cursor < text.length) {
                    frag.appendChild(document.createTextNode(text.slice(cursor)));
                }
                highlightEl.appendChild(frag);

                // Match table
                matchesBody.innerHTML = '';
                if (matches.length) {
                    const tFrag = document.createDocumentFragment();
                    matches.slice(0, 100).forEach((m, idx) => {
                        const tr = document.createElement('tr');
                        const groups = m.slice(1).map((g, gi) => `$${gi + 1}=${g === undefined ? 'undefined' : JSON.stringify(g)}`).join(', ');
                        [String(idx + 1), m[0], String(m.index), groups || '—'].forEach(val => {
                            const td = document.createElement('td');
                            td.textContent = val;
                            tr.appendChild(td);
                        });
                        tFrag.appendChild(tr);
                    });
                    matchesBody.appendChild(tFrag);
                    matchesWrap.hidden = false;
                } else {
                    matchesWrap.hidden = true;
                }

                // Replace preview
                const rep = replaceEl.value;
                if (rep !== '') {
                    try {
                        replacedOut.textContent = text.replace(new RegExp(pat, rawFlags), rep);
                        replacedOut.hidden = false;
                    } catch {
                        replacedOut.hidden = true;
                    }
                } else {
                    replacedOut.hidden = true;
                }
            };

            [patternEl, flagsEl, textEl, replaceEl].forEach(el => el.addEventListener('input', evaluate));

            root.querySelectorAll('[data-rx-preset]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const p = PRESETS[btn.dataset.rxPreset];
                    if (!p) return;
                    patternEl.value = p.pattern;
                    flagsEl.value = p.flags;
                    textEl.value = p.sample;
                    evaluate();
                });
            });

            $('#rx-clear').addEventListener('click', () => {
                patternEl.value = '';
                textEl.value = '';
                replaceEl.value = '';
                evaluate();
                patternEl.focus();
            });

            $('#rx-copy-replaced').addEventListener('click', () => {
                if (replacedOut.hidden) {
                    UI.toast('Enter a replacement value first', 'info');
                    return;
                }
                UI.copy(replacedOut.textContent);
            });

            // Start with Email preset so users see live highlighting immediately
            patternEl.value = PRESETS.email.pattern;
            flagsEl.value = PRESETS.email.flags;
            textEl.value = PRESETS.email.sample;
            evaluate();
        }
    });
})();
