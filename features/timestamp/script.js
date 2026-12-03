// Unix Timestamp / Epoch Converter
(function () {
    function formatRelative(msDiff) {
        const absSec = Math.round(Math.abs(msDiff) / 1000);
        const suffix = msDiff >= 0 ? 'from now' : 'ago';
        if (absSec < 5) return 'just now';
        if (absSec < 60) return `${absSec}s ${suffix}`;
        if (absSec < 3600) return `${Math.floor(absSec / 60)}m ${suffix}`;
        if (absSec < 86400) return `${Math.floor(absSec / 3600)}h ${Math.floor((absSec % 3600) / 60)}m ${suffix}`;
        return `${Math.floor(absSec / 86400)}d ${suffix}`;
    }

    function toLocalInputValue(d) {
        const pad = (n) => String(n).padStart(2, '0');
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
    }

    function formatTz(d, tz) {
        try {
            return new Intl.DateTimeFormat('en-GB', {
                timeZone: tz,
                year: 'numeric', month: '2-digit', day: '2-digit',
                hour: '2-digit', minute: '2-digit', second: '2-digit',
                hour12: false
            }).format(d);
        } catch {
            return d.toLocaleString();
        }
    }

    function renderRows(dl, rows) {
        dl.innerHTML = '';
        rows.forEach(([label, val, copyable]) => {
            const dt = document.createElement('dt');
            dt.textContent = label;
            const dd = document.createElement('dd');
            const span = document.createElement('span');
            span.textContent = val;
            dd.appendChild(span);
            if (copyable) {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'btn btn-sm btn-outline';
                btn.textContent = '📋';
                btn.title = 'Copy ' + label;
                btn.addEventListener('click', () => UI.copy(val));
                dd.appendChild(btn);
            }
            dl.append(dt, dd);
        });
    }

    Tools.register('timestamp', {
        init(root) {
            const $ = (sel) => root.querySelector(sel);
            const nowSecEl = $('#ts-now-sec');
            const nowMsEl = $('#ts-now-ms');
            const pauseBtn = $('#ts-pause');
            const tsInput = $('#ts-input');
            const err1 = $('#ts-err-1');
            const dateOut = $('#ts-date-out');
            const dateInput = $('#ts-date-input');
            const isoInput = $('#ts-iso-input');
            const err2 = $('#ts-err-2');
            const epochOut = $('#ts-epoch-out');

            let paused = false;

            const tick = () => {
                if (paused) return;
                const now = Date.now();
                nowSecEl.textContent = String(Math.floor(now / 1000));
                nowMsEl.textContent = String(now);
            };
            tick();
            const timer = setInterval(tick, 1000);

            pauseBtn.addEventListener('click', () => {
                paused = !paused;
                pauseBtn.textContent = paused ? '▶ Resume' : '⏸ Pause';
                if (!paused) tick();
            });

            $('#ts-copy-now-sec').addEventListener('click', () => UI.copy(nowSecEl.textContent));
            $('#ts-copy-now-ms').addEventListener('click', () => UI.copy(nowMsEl.textContent));

            const convertFromTimestamp = () => {
                err1.hidden = true;
                const raw = tsInput.value.trim();
                if (!raw) {
                    dateOut.innerHTML = '';
                    return;
                }
                const num = Number(raw);
                if (!Number.isFinite(num)) {
                    err1.textContent = 'Please enter a valid numeric Unix timestamp.';
                    err1.hidden = false;
                    dateOut.innerHTML = '';
                    return;
                }
                const isMs = Math.abs(num) >= 1e12;
                const ms = isMs ? num : num * 1000;
                const d = new Date(ms);
                if (Number.isNaN(d.getTime())) {
                    err1.textContent = 'Timestamp out of valid Date range.';
                    err1.hidden = false;
                    dateOut.innerHTML = '';
                    return;
                }
                renderRows(dateOut, [
                    ['Detected unit', isMs ? 'Milliseconds (ms)' : 'Seconds (s)', false],
                    ['ISO 8601 (UTC)', d.toISOString(), true],
                    ['UTC', d.toUTCString(), true],
                    ['Local time', d.toLocaleString(), true],
                    ['Vietnam (UTC+7)', formatTz(d, 'Asia/Ho_Chi_Minh') + ' +07:00', true],
                    ['Relative', formatRelative(d.getTime() - Date.now()), false]
                ]);
            };

            const renderDateToEpoch = (d) => {
                err2.hidden = true;
                if (!d || Number.isNaN(d.getTime())) {
                    err2.textContent = 'Invalid date/time format.';
                    err2.hidden = false;
                    epochOut.innerHTML = '';
                    return;
                }
                const ms = d.getTime();
                const sec = Math.floor(ms / 1000);
                renderRows(epochOut, [
                    ['Unix (seconds)', String(sec), true],
                    ['Unix (milliseconds)', String(ms), true],
                    ['ISO 8601 (UTC)', d.toISOString(), true],
                    ['Relative', formatRelative(ms - Date.now()), false]
                ]);
            };

            tsInput.addEventListener('input', convertFromTimestamp);
            $('#ts-use-now').addEventListener('click', () => {
                tsInput.value = String(Math.floor(Date.now() / 1000));
                convertFromTimestamp();
            });

            dateInput.addEventListener('input', () => {
                if (!dateInput.value) return;
                const d = new Date(dateInput.value);
                if (!Number.isNaN(d.getTime())) {
                    isoInput.value = d.toISOString();
                    renderDateToEpoch(d);
                }
            });

            isoInput.addEventListener('input', () => {
                const raw = isoInput.value.trim();
                if (!raw) {
                    epochOut.innerHTML = '';
                    err2.hidden = true;
                    return;
                }
                const d = new Date(raw);
                renderDateToEpoch(d);
                if (!Number.isNaN(d.getTime())) dateInput.value = toLocalInputValue(d);
            });

            // Initialize with current time
            const initNow = new Date();
            tsInput.value = String(Math.floor(initNow.getTime() / 1000));
            dateInput.value = toLocalInputValue(initNow);
            isoInput.value = initNow.toISOString();
            convertFromTimestamp();
            renderDateToEpoch(initNow);

            return () => clearInterval(timer);
        }
    });
})();
