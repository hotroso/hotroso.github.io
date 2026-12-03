// 5-Field Cron Expression Parser, Explainer & Next Run Calculator (Zero dependencies)
(function () {
    const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
    const DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
    const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const MONTH_NAMES = ['', 'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

    function replaceNames(str, names, offset) {
        return str.toUpperCase().replace(/[A-Z]{3}/g, (m) => {
            const idx = names.indexOf(m);
            return idx >= 0 ? String(idx + offset) : m;
        });
    }

    function parseField(raw, min, max, { names, nameOffset = 0, wrapSeven = false } = {}) {
        const cleaned = names ? replaceNames(raw.trim(), names, nameOffset) : raw.trim();
        if (!cleaned) throw new Error('Empty field');
        const values = new Set();

        for (const part of cleaned.split(',')) {
            const [rangePart, stepPart] = part.split('/');
            if (part.split('/').length > 2) throw new Error(`Invalid syntax "${part}"`);
            const step = stepPart !== undefined ? Number(stepPart) : 1;
            if (!Number.isInteger(step) || step <= 0) throw new Error(`Invalid step "${stepPart}"`);

            let start, end;
            if (rangePart === '*') {
                start = min;
                end = max;
            } else if (rangePart.includes('-')) {
                const [a, b] = rangePart.split('-').map(Number);
                if (!Number.isInteger(a) || !Number.isInteger(b)) throw new Error(`Invalid range "${rangePart}"`);
                start = a;
                end = b;
            } else {
                const n = Number(rangePart);
                if (!Number.isInteger(n)) throw new Error(`Invalid value "${rangePart}"`);
                start = n;
                end = stepPart !== undefined ? max : n;
            }

            const maxAllowed = wrapSeven ? 7 : max;
            if (start < min || end > maxAllowed || start > end) {
                throw new Error(`Value out of range (${min}-${max}): "${part}"`);
            }
            for (let v = start; v <= end; v += step) {
                values.add(wrapSeven && v === 7 ? 0 : v);
            }
        }
        return { raw: raw.trim(), isWild: cleaned === '*', values: [...values].sort((a, b) => a - b), set: values };
    }

    function describeField(field, unit, labelMap) {
        if (field.isWild) return `Every ${unit}`;
        if (field.raw.startsWith('*/')) return `Every ${field.raw.slice(2)} ${unit}s`;
        const vals = field.values.map(v => (labelMap ? labelMap[v] : String(v)));
        if (vals.length <= 6) return vals.join(', ');
        return `${vals.slice(0, 4).join(', ')} … (${vals.length} values)`;
    }

    function buildHumanSentence(minF, hrF, domF, monF, dowF) {
        const pad = (n) => String(n).padStart(2, '0');
        let timePart;
        if (minF.isWild && hrF.isWild) {
            timePart = 'Every minute';
        } else if (minF.raw.startsWith('*/') && hrF.isWild) {
            timePart = `Every ${minF.raw.slice(2)} minutes`;
        } else if (minF.values.length === 1 && hrF.isWild) {
            timePart = `At minute ${minF.values[0]} past every hour`;
        } else if (minF.values.length === 1 && hrF.values.length === 1) {
            timePart = `At ${pad(hrF.values[0])}:${pad(minF.values[0])}`;
        } else if (minF.raw.startsWith('*/')) {
            timePart = `Every ${minF.raw.slice(2)} minutes during hour(s) ${describeField(hrF, 'hour')}`;
        } else {
            timePart = `At minute(s) ${describeField(minF, 'minute')} of hour(s) ${describeField(hrF, 'hour')}`;
        }

        const clauses = [timePart];
        if (!domF.isWild) clauses.push(`on day ${describeField(domF, 'day')} of the month`);
        if (!monF.isWild) clauses.push(`in ${describeField(monF, 'month', MONTH_NAMES)}`);
        if (!dowF.isWild) clauses.push(`on ${describeField(dowF, 'weekday', DAY_NAMES)}`);
        return clauses.join(' ') + '.';
    }

    function computeNextRuns(minF, hrF, domF, monF, dowF, count = 8) {
        const runs = [];
        const d = new Date();
        d.setSeconds(0, 0);
        d.setMinutes(d.getMinutes() + 1);

        const maxIter = 525600 * 2; // up to 2 years of minutes
        for (let i = 0; i < maxIter && runs.length < count; i++) {
            const month = d.getMonth() + 1;
            if (!monF.set.has(month)) {
                d.setMonth(d.getMonth() + 1, 1);
                d.setHours(0, 0, 0, 0);
                continue;
            }
            const domMatch = domF.set.has(d.getDate());
            const dowMatch = dowF.set.has(d.getDay());
            const dayOk = (domF.isWild && dowF.isWild)
                ? true
                : (!domF.isWild && !dowF.isWild)
                    ? (domMatch || dowMatch)
                    : (domMatch && dowMatch);
            if (!dayOk) {
                d.setDate(d.getDate() + 1);
                d.setHours(0, 0, 0, 0);
                continue;
            }
            if (!hrF.set.has(d.getHours())) {
                d.setHours(d.getHours() + 1, 0, 0, 0);
                continue;
            }
            if (!minF.set.has(d.getMinutes())) {
                d.setMinutes(d.getMinutes() + 1, 0, 0);
                continue;
            }
            runs.push(new Date(d.getTime()));
            d.setMinutes(d.getMinutes() + 1, 0, 0);
        }
        return runs;
    }

    Tools.register('cron', {
        init(root) {
            const $ = (sel) => root.querySelector(sel);
            const inputEl = $('#cron-input');
            const errorEl = $('#cron-error');
            const summaryEl = $('#cron-summary');
            const humanEl = $('#cron-human');
            const fieldsEl = $('#cron-fields');
            const runsWrap = $('#cron-runs');
            const runsBody = $('#cron-runs-body');

            const evaluate = () => {
                errorEl.hidden = true;
                const raw = inputEl.value.trim();
                const parts = raw.split(/\s+/).filter(Boolean);
                if (parts.length !== 5) {
                    errorEl.textContent = `Expected 5 space-separated fields (minute hour day-of-month month day-of-week), got ${parts.length}.`;
                    errorEl.hidden = false;
                    summaryEl.hidden = true;
                    runsWrap.hidden = true;
                    return;
                }

                try {
                    const minF = parseField(parts[0], 0, 59);
                    const hrF = parseField(parts[1], 0, 23);
                    const domF = parseField(parts[2], 1, 31);
                    const monF = parseField(parts[3], 1, 12, { names: MONTHS, nameOffset: 1 });
                    const dowF = parseField(parts[4], 0, 6, { names: DAYS, nameOffset: 0, wrapSeven: true });

                    humanEl.textContent = buildHumanSentence(minF, hrF, domF, monF, dowF);

                    const meta = [
                        ['Minute', minF, describeField(minF, 'minute')],
                        ['Hour', hrF, describeField(hrF, 'hour')],
                        ['Day (Month)', domF, describeField(domF, 'day')],
                        ['Month', monF, describeField(monF, 'month', MONTH_NAMES)],
                        ['Day (Week)', dowF, describeField(dowF, 'day', DAY_NAMES)]
                    ];
                    fieldsEl.innerHTML = '';
                    meta.forEach(([name, f, desc]) => {
                        const card = document.createElement('div');
                        card.className = 'cron-field-card';
                        card.innerHTML = `<div class="cron-field-name"></div><div class="cron-field-raw"></div><div class="cron-field-desc"></div>`;
                        card.children[0].textContent = name;
                        card.children[1].textContent = f.raw;
                        card.children[2].textContent = desc;
                        fieldsEl.appendChild(card);
                    });
                    summaryEl.hidden = false;

                    const runs = computeNextRuns(minF, hrF, domF, monF, dowF, 8);
                    runsBody.innerHTML = '';
                    runs.forEach((dt, idx) => {
                        const tr = document.createElement('tr');
                        [String(idx + 1), dt.toLocaleString(), dt.toISOString()].forEach(val => {
                            const td = document.createElement('td');
                            td.textContent = val;
                            tr.appendChild(td);
                        });
                        runsBody.appendChild(tr);
                    });
                    runsWrap.hidden = runs.length === 0;
                } catch (err) {
                    errorEl.textContent = 'Invalid cron expression: ' + err.message;
                    errorEl.hidden = false;
                    summaryEl.hidden = true;
                    runsWrap.hidden = true;
                }
            };

            inputEl.addEventListener('input', evaluate);
            $('#cron-copy').addEventListener('click', () => UI.copy(inputEl.value.trim()));
            root.querySelectorAll('[data-cron]').forEach(btn => {
                btn.addEventListener('click', () => {
                    inputEl.value = btn.dataset.cron;
                    evaluate();
                });
            });

            evaluate();
        }
    });
})();
