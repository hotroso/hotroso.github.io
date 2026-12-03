// Line-by-line Diff Checker (LCS with trim optimization, optional JSON normalization)
(function () {
    function normLine(line, ignoreWs, ignoreCase) {
        let s = line;
        if (ignoreWs) s = s.trim().replace(/\s+/g, ' ');
        if (ignoreCase) s = s.toLowerCase();
        return s;
    }

    function computeLineDiff(aLines, bLines, ignoreWs, ignoreCase) {
        const aNorm = aLines.map(l => normLine(l, ignoreWs, ignoreCase));
        const bNorm = bLines.map(l => normLine(l, ignoreWs, ignoreCase));

        // Trim common prefix and suffix for speed on large files
        let start = 0;
        while (start < aLines.length && start < bLines.length && aNorm[start] === bNorm[start]) start++;

        let endA = aLines.length - 1;
        let endB = bLines.length - 1;
        while (endA >= start && endB >= start && aNorm[endA] === bNorm[endB]) {
            endA--;
            endB--;
        }

        const result = [];
        for (let i = 0; i < start; i++) {
            result.push({ type: 'eq', aNo: i + 1, bNo: i + 1, text: bLines[i] });
        }

        const n = endA - start + 1;
        const m = endB - start + 1;

        if (n > 0 && m > 0 && n * m <= 2_500_000) {
            const dp = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
            for (let i = n - 1; i >= 0; i--) {
                const row = dp[i];
                const next = dp[i + 1];
                for (let j = m - 1; j >= 0; j--) {
                    if (aNorm[start + i] === bNorm[start + j]) {
                        row[j] = next[j + 1] + 1;
                    } else {
                        row[j] = next[j] >= row[j + 1] ? next[j] : row[j + 1];
                    }
                }
            }
            let i = 0, j = 0;
            while (i < n && j < m) {
                if (aNorm[start + i] === bNorm[start + j]) {
                    result.push({ type: 'eq', aNo: start + i + 1, bNo: start + j + 1, text: bLines[start + j] });
                    i++;
                    j++;
                } else if (dp[i + 1][j] >= dp[i][j + 1]) {
                    result.push({ type: 'del', aNo: start + i + 1, bNo: '', text: aLines[start + i] });
                    i++;
                } else {
                    result.push({ type: 'add', aNo: '', bNo: start + j + 1, text: bLines[start + j] });
                    j++;
                }
            }
            while (i < n) {
                result.push({ type: 'del', aNo: start + i + 1, bNo: '', text: aLines[start + i] });
                i++;
            }
            while (j < m) {
                result.push({ type: 'add', aNo: '', bNo: start + j + 1, text: bLines[start + j] });
                j++;
            }
        } else {
            for (let i = start; i <= endA; i++) {
                result.push({ type: 'del', aNo: i + 1, bNo: '', text: aLines[i] });
            }
            for (let j = start; j <= endB; j++) {
                result.push({ type: 'add', aNo: '', bNo: j + 1, text: bLines[j] });
            }
        }

        const suffixLen = aLines.length - 1 - endA;
        for (let k = 0; k < suffixLen; k++) {
            const ai = endA + 1 + k;
            const bi = endB + 1 + k;
            result.push({ type: 'eq', aNo: ai + 1, bNo: bi + 1, text: bLines[bi] });
        }

        return result;
    }

    function sortJsonKeys(val) {
        if (Array.isArray(val)) return val.map(sortJsonKeys);
        if (val && typeof val === 'object') {
            return Object.keys(val).sort().reduce((acc, k) => {
                acc[k] = sortJsonKeys(val[k]);
                return acc;
            }, {});
        }
        return val;
    }

    Tools.register('diff', {
        init(root) {
            const $ = (sel) => root.querySelector(sel);
            const leftEl = $('#diff-left');
            const rightEl = $('#diff-right');
            const leftMeta = $('#diff-left-meta');
            const rightMeta = $('#diff-right-meta');
            const ignoreWs = $('#diff-ignore-ws');
            const ignoreCase = $('#diff-ignore-case');
            const formatJson = $('#diff-format-json');
            const errorEl = $('#diff-error');
            const outWrap = $('#diff-output-wrap');
            const summaryEl = $('#diff-summary');
            const tbody = $('#diff-tbody');

            const setError = (msg) => {
                errorEl.textContent = msg || '';
                errorEl.hidden = !msg;
            };

            const updateCounts = () => {
                const l = leftEl.value ? leftEl.value.split(/\r?\n/).length : 0;
                const r = rightEl.value ? rightEl.value.split(/\r?\n/).length : 0;
                leftMeta.textContent = `${l} lines`;
                rightMeta.textContent = `${r} lines`;
            };

            const runDiff = () => {
                setError('');
                let leftText = leftEl.value;
                let rightText = rightEl.value;

                if (!leftText && !rightText) {
                    setError('Please enter text in Original and Modified boxes.');
                    outWrap.hidden = true;
                    return;
                }

                if (formatJson.checked) {
                    try {
                        leftText = JSON.stringify(sortJsonKeys(JSON.parse(leftText)), null, 2);
                    } catch (e) {
                        setError('Original is not valid JSON: ' + e.message);
                        return;
                    }
                    try {
                        rightText = JSON.stringify(sortJsonKeys(JSON.parse(rightText)), null, 2);
                    } catch (e) {
                        setError('Modified is not valid JSON: ' + e.message);
                        return;
                    }
                }

                const aLines = leftText === '' ? [] : leftText.split(/\r?\n/);
                const bLines = rightText === '' ? [] : rightText.split(/\r?\n/);
                const diff = computeLineDiff(aLines, bLines, ignoreWs.checked, ignoreCase.checked);

                let added = 0, removed = 0, unchanged = 0;
                const frag = document.createDocumentFragment();
                diff.forEach(item => {
                    if (item.type === 'add') added++;
                    else if (item.type === 'del') removed++;
                    else unchanged++;

                    const tr = document.createElement('tr');
                    if (item.type === 'add') tr.className = 'diff-row-add';
                    else if (item.type === 'del') tr.className = 'diff-row-del';

                    const tdA = document.createElement('td');
                    tdA.className = 'diff-ln';
                    tdA.textContent = item.aNo;

                    const tdB = document.createElement('td');
                    tdB.className = 'diff-ln';
                    tdB.textContent = item.bNo;

                    const tdSign = document.createElement('td');
                    tdSign.className = 'diff-sign';
                    tdSign.textContent = item.type === 'add' ? '+' : item.type === 'del' ? '−' : ' ';

                    const tdText = document.createElement('td');
                    tdText.textContent = item.text;

                    tr.append(tdA, tdB, tdSign, tdText);
                    frag.appendChild(tr);
                });

                tbody.innerHTML = '';
                tbody.appendChild(frag);

                if (added === 0 && removed === 0) {
                    summaryEl.innerHTML = `<span class="diff-stat-add">✅ Identical (${unchanged} lines)</span>`;
                } else {
                    summaryEl.innerHTML = `
                        <span class="diff-stat-add">+${added} added</span>
                        <span class="diff-stat-del">−${removed} removed</span>
                        <span class="diff-stat-same">${unchanged} unchanged</span>
                    `;
                }
                outWrap.hidden = false;
            };

            $('#diff-compare').addEventListener('click', runDiff);
            $('#diff-swap').addEventListener('click', () => {
                const tmp = leftEl.value;
                leftEl.value = rightEl.value;
                rightEl.value = tmp;
                updateCounts();
                if (!outWrap.hidden) runDiff();
            });
            $('#diff-example').addEventListener('click', () => {
                leftEl.value = JSON.stringify({
                    name: 'hotroso-devtools',
                    version: '1.0.0',
                    theme: 'dark',
                    tools: ['qr-generator', 'base64', 'json-formatter']
                }, null, 2);
                rightEl.value = JSON.stringify({
                    name: 'hotroso-devtools',
                    version: '2.0.0',
                    theme: 'light',
                    tools: ['qr-generator', 'base64', 'jwt', 'json-formatter', 'diff']
                }, null, 2);
                updateCounts();
                runDiff();
            });
            $('#diff-clear').addEventListener('click', () => {
                leftEl.value = '';
                rightEl.value = '';
                setError('');
                outWrap.hidden = true;
                updateCounts();
                leftEl.focus();
            });

            [leftEl, rightEl].forEach(el => {
                el.addEventListener('input', updateCounts);
                el.addEventListener('keydown', (e) => {
                    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                        e.preventDefault();
                        runDiff();
                    }
                });
            });
            [ignoreWs, ignoreCase, formatJson].forEach(el => {
                el.addEventListener('change', () => {
                    if (!outWrap.hidden) runDiff();
                });
            });

            updateCounts();
        }
    });
})();
