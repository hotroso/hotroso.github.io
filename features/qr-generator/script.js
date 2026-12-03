// QR Generator – Nayuki qrcodegen, 2-column workbench, Text/WiFi/vCard templates, PNG & SVG export
(function () {
    const CLIENT_KEY = 'qr_client_id';
    const MAX_RECOMMENDED = 900;
    const utf8Encoder = new TextEncoder();

    function getClientId() {
        let id = localStorage.getItem(CLIENT_KEY);
        if (!id) {
            id = 'cid_' + Date.now() + '_' + Math.random().toString(36).slice(2, 9);
            localStorage.setItem(CLIENT_KEY, id);
        }
        return id;
    }

    function esc(s) {
        return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function escWifi(s) {
        return String(s || '').replace(/([\\;,:"])/g, '\\$1');
    }

    function estimateBytes(text) {
        return utf8Encoder.encode(String(text || '')).length;
    }

    function toCorrectLevel(level) {
        const Ecc = qrcodegen.QrCode.Ecc;
        const map = { L: Ecc.LOW, M: Ecc.MEDIUM, Q: Ecc.QUARTILE, H: Ecc.HIGH };
        return map[level] ?? Ecc.MEDIUM;
    }

    function drawQrToCanvas(qr, targetSize, fg, bg, border = 4) {
        const totalModules = qr.size + border * 2;
        const scale = Math.max(4, Math.ceil(targetSize / totalModules));
        const px = totalModules * scale;

        const canvas = document.createElement('canvas');
        canvas.width = px;
        canvas.height = px;
        canvas.setAttribute('role', 'img');
        canvas.setAttribute('aria-label', 'Generated QR code');

        const ctx = canvas.getContext('2d');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, px, px);
        ctx.fillStyle = fg;
        for (let y = 0; y < qr.size; y++) {
            for (let x = 0; x < qr.size; x++) {
                if (qr.getModule(x, y)) {
                    ctx.fillRect((x + border) * scale, (y + border) * scale, scale, scale);
                }
            }
        }
        return canvas;
    }

    function buildQrSvg(qr, fg, bg, border = 4) {
        const size = qr.size + border * 2;
        const parts = [];
        for (let y = 0; y < qr.size; y++) {
            for (let x = 0; x < qr.size; x++) {
                if (qr.getModule(x, y)) {
                    parts.push(`M${x + border},${y + border}h1v1h-1z`);
                }
            }
        }
        return `<?xml version="1.0" encoding="UTF-8"?>\n` +
            `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges">\n` +
            `  <rect width="100%" height="100%" fill="${bg}"/>\n` +
            `  <path d="${parts.join('')}" fill="${fg}"/>\n` +
            `</svg>\n`;
    }

    Tools.register('qr-generator', {
        init(root) {
            const $ = (sel) => root.querySelector(sel);
            const input = $('#qr-content');
            const form = $('#qr-generation-form');
            const countEl = $('#countchars');
            const byteEl = $('#byte-estimate');
            const errorEl = $('#qr-error');
            const qrBox = $('#qr-code');
            const placeholderEl = $('#qr-placeholder');
            const previewMetaEl = $('#qr-preview-meta');
            const downloadWrap = $('#qr-download-actions');
            const downloadPngBtn = $('#qr-download');
            const downloadSvgBtn = $('#qr-download-svg');
            const ecSelect = $('#qr-ec-level');
            const sizeSelect = $('#qr-size');
            const fgInput = $('#qr-fg-color');
            const bgInput = $('#qr-bg-color');
            const scanList = $('#qr-scan-list');
            const tableWrap = $('#scan-table-wrap');
            const pagination = $('#scan-pagination');

            const wifiSsid = $('#qr-wifi-ssid');
            const wifiPass = $('#qr-wifi-pass');
            const wifiAuth = $('#qr-wifi-auth');
            const wifiHidden = $('#qr-wifi-hidden');

            const vcName = $('#qr-vc-name');
            const vcPhone = $('#qr-vc-phone');
            const vcEmail = $('#qr-vc-email');
            const vcOrg = $('#qr-vc-org');
            const vcUrl = $('#qr-vc-url');

            let mode = 'text';
            let currentPage = 1;
            let active = true;
            let lastQr = null;
            let lastText = '';

            const setError = (msg) => {
                errorEl.textContent = msg || '';
                errorEl.hidden = !msg;
            };

            const updateCount = () => {
                const text = input.value;
                countEl.textContent = text.length.toLocaleString('en-US');
                if (byteEl) {
                    const bytes = estimateBytes(text);
                    byteEl.textContent = '~' + bytes.toLocaleString('en-US') + ' bytes';
                }
            };

            const switchMode = (nextMode) => {
                mode = nextMode;
                root.querySelectorAll('.qr-mode-tab').forEach(btn => {
                    const isAct = btn.dataset.qrMode === nextMode;
                    btn.classList.toggle('active', isAct);
                    btn.setAttribute('aria-selected', String(isAct));
                });
                root.querySelectorAll('.qr-mode-panel').forEach(panel => {
                    panel.hidden = panel.dataset.qrPanel !== nextMode;
                });
                setError('');
            };

            root.querySelectorAll('.qr-mode-tab').forEach(btn => {
                btn.addEventListener('click', () => switchMode(btn.dataset.qrMode));
            });

            const buildPayload = () => {
                if (mode === 'wifi') {
                    const ssid = wifiSsid.value.trim();
                    if (!ssid) throw new Error('Please enter the WiFi network name (SSID).');
                    const auth = wifiAuth.value;
                    const pass = auth === 'nopass' ? '' : wifiPass.value;
                    const hidden = wifiHidden.checked ? 'H:true;' : '';
                    return `WIFI:T:${auth};S:${escWifi(ssid)};P:${escWifi(pass)};${hidden};`;
                }
                if (mode === 'vcard') {
                    const name = vcName.value.trim();
                    const phone = vcPhone.value.trim();
                    const email = vcEmail.value.trim();
                    const org = vcOrg.value.trim();
                    const url = vcUrl.value.trim();
                    if (!name && !phone && !email) {
                        throw new Error('Please enter at least a name, phone number, or email.');
                    }
                    const lines = ['BEGIN:VCARD', 'VERSION:3.0'];
                    if (name) {
                        lines.push(`FN:${name}`);
                        lines.push(`N:${name};;;;`);
                    }
                    if (org) lines.push(`ORG:${org}`);
                    if (phone) lines.push(`TEL:${phone}`);
                    if (email) lines.push(`EMAIL:${email}`);
                    if (url) lines.push(`URL:${url}`);
                    lines.push('END:VCARD');
                    return lines.join('\n');
                }
                const text = input.value.trim();
                if (!text) throw new Error('Please enter some content.');
                return text;
            };

            function tryRender(text, level) {
                const qr = qrcodegen.QrCode.encodeText(text, toCorrectLevel(level));
                const size = parseInt(sizeSelect?.value || '400', 10) || 400;
                const fg = fgInput?.value || '#000000';
                const bg = bgInput?.value || '#ffffff';
                const canvas = drawQrToCanvas(qr, size, fg, bg, 4);

                qrBox.innerHTML = '';
                qrBox.appendChild(canvas);
                qrBox.style.background = bg;
                qrBox.hidden = false;
                if (placeholderEl) placeholderEl.hidden = true;
                if (downloadWrap) downloadWrap.hidden = false;

                lastQr = qr;
                lastText = text;
                if (previewMetaEl) {
                    const bytes = estimateBytes(text);
                    previewMetaEl.textContent = `Version ${qr.version} · ${qr.size}×${qr.size} modules · EC ${level} · ${bytes} bytes`;
                    previewMetaEl.hidden = false;
                }
                return true;
            }

            function renderWithFallback(text, preferredLevel) {
                const order = ['H', 'Q', 'M', 'L'];
                const startIdx = order.indexOf(preferredLevel);
                const tryOrder = startIdx >= 0 ? order.slice(startIdx) : ['M', 'L'];

                let lastError = null;
                for (const level of tryOrder) {
                    try {
                        tryRender(text, level);
                        if (level !== preferredLevel) {
                            setError(`Content is a bit long for level ${preferredLevel}; switched to ${level} so the QR could be generated.`);
                        }
                        return level;
                    } catch (e) {
                        lastError = e;
                        const msg = (e && e.message) ? String(e.message) : '';
                        if (!/data too long|too long data|code length overflow|data length/i.test(msg)) {
                            throw e;
                        }
                    }
                }
                throw lastError || new Error('Data too long');
            }

            function generate({ skipConfirm = false } = {}) {
                setError('');
                let text;
                try {
                    text = buildPayload();
                } catch (e) {
                    setError(e.message);
                    return;
                }

                if (typeof qrcodegen === 'undefined' || !qrcodegen.QrCode) {
                    setError('QR library is not ready yet. Please reload the page.');
                    return;
                }

                const preferred = (ecSelect && ecSelect.value) || 'M';
                const bytes = estimateBytes(text);

                if (!skipConfirm && (text.length > MAX_RECOMMENDED || bytes > 1200)) {
                    const ok = confirm(
                        `Content is quite long (~${bytes} bytes). The QR will be dense and may be hard to scan on some devices.\n\nContinue anyway?`
                    );
                    if (!ok) return;
                }

                try {
                    renderWithFallback(text, preferred);
                } catch (e) {
                    qrBox.hidden = true;
                    if (placeholderEl) placeholderEl.hidden = false;
                    if (downloadWrap) downloadWrap.hidden = true;
                    if (previewMetaEl) previewMetaEl.hidden = true;
                    lastQr = null;
                    const msg = (e && e.message) ? String(e.message) : '';
                    if (/data too long|too long data|code length overflow/i.test(msg)) {
                        setError('Content is too long for a QR code (max 2,953 bytes even at Level L). Please shorten it and try again.');
                    } else {
                        console.warn('QR generate error:', e);
                        setError('Could not generate QR code. Try again or shorten the content.');
                    }
                    return;
                }

                if (Auth.isLoggedIn()) sendToServer(text).then(() => loadScanList(1));
            }

            function downloadPng() {
                const canvas = qrBox.querySelector('canvas');
                if (!canvas) return;
                const a = document.createElement('a');
                a.href = canvas.toDataURL('image/png');
                a.download = 'qr-code.png';
                document.body.appendChild(a);
                a.click();
                a.remove();
            }

            function downloadSvg() {
                if (!lastQr) return;
                const fg = fgInput?.value || '#000000';
                const bg = bgInput?.value || '#ffffff';
                const svg = buildQrSvg(lastQr, fg, bg, 4);
                const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = 'qr-code.svg';
                document.body.appendChild(a);
                a.click();
                a.remove();
                setTimeout(() => URL.revokeObjectURL(url), 1000);
            }

            async function sendToServer(qrContent) {
                try {
                    const ctrl = new AbortController();
                    const timer = setTimeout(() => ctrl.abort(), 5000);
                    await Auth.authFetch('/qr/save', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        signal: ctrl.signal,
                        body: JSON.stringify({
                            client_id: getClientId(),
                            qr_content: qrContent,
                            user_agent: navigator.userAgent,
                            referer: document.referrer,
                            language: navigator.language,
                            screen: screen.width + 'x' + screen.height,
                            timezone: Intl.DateTimeFormat().resolvedOptions().timeZone
                        })
                    });
                    clearTimeout(timer);
                } catch (e) {
                    console.warn('Save failed', e);
                }
            }

            async function loadScanList(page) {
                if (!active || !Auth.isLoggedIn()) return;
                currentPage = page;
                try {
                    const ctrl = new AbortController();
                    const timer = setTimeout(() => ctrl.abort(), 5000);
                    const res = await Auth.authFetch('/qr/list?page=' + page, { signal: ctrl.signal });
                    clearTimeout(timer);
                    const json = await res.json();
                    if (!active) return;
                    renderTable(json);
                } catch (e) {
                    console.warn('Load list failed', e);
                    if (!active) return;
                    tableWrap.innerHTML = '<p class="text-danger">Could not load the list.</p>';
                    pagination.innerHTML = '';
                }
                scanList.hidden = false;
            }

            function renderTable(json) {
                if (!json.data || json.data.length === 0) {
                    tableWrap.innerHTML = '<p class="text-muted">No data yet.</p>';
                    pagination.innerHTML = '';
                    return;
                }
                tableWrap.innerHTML = `<div class="table-wrap"><table class="scan-table">
                    <thead><tr><th>#</th><th>QR content</th><th>Time</th></tr></thead>
                    <tbody>${json.data.map((r, i) => `<tr>
                        <td>${(currentPage - 1) * json.per_page + i + 1}</td>
                        <td class="qr-content-cell" title="${esc(r.qr_content)}">${esc(r.qr_content.length > 60 ? r.qr_content.slice(0, 60) + '…' : r.qr_content)}</td>
                        <td>${esc(r.created_at)}</td>
                    </tr>`).join('')}</tbody>
                </table></div>`;

                if (json.total_pages <= 1) {
                    pagination.innerHTML = '';
                    return;
                }
                let btns = '';
                for (let p = 1; p <= json.total_pages; p++) {
                    btns += `<button type="button" class="pg-btn${p === currentPage ? ' active' : ''}" data-page="${p}"${p === currentPage ? ' aria-current="page"' : ''}>${p}</button>`;
                }
                pagination.innerHTML = btns;
            }

            form.addEventListener('submit', (e) => {
                e.preventDefault();
                generate();
            });
            input.addEventListener('input', () => {
                setError('');
                updateCount();
            });
            form.addEventListener('keydown', (e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                    e.preventDefault();
                    generate();
                }
            });

            [ecSelect, sizeSelect, fgInput, bgInput].forEach(el => {
                el?.addEventListener('change', () => {
                    if (lastQr && lastText) generate({ skipConfirm: true });
                });
            });

            downloadPngBtn.addEventListener('click', downloadPng);
            downloadSvgBtn.addEventListener('click', downloadSvg);

            $('#qr-example').addEventListener('click', () => {
                if (mode === 'wifi') {
                    wifiSsid.value = 'CoffeeShop_Free_WiFi';
                    wifiPass.value = 'welcome2026';
                    wifiAuth.value = 'WPA';
                    wifiHidden.checked = false;
                } else if (mode === 'vcard') {
                    vcName.value = 'Digital Solutions Support';
                    vcPhone.value = '+84 901 234 567';
                    vcEmail.value = 'support@hotroso.github.io';
                    vcOrg.value = 'Hotroso DevTools';
                    vcUrl.value = 'https://hotroso.github.io';
                } else {
                    input.value = 'https://hotroso.github.io';
                    updateCount();
                }
                generate({ skipConfirm: true });
            });

            $('#qr-clear').addEventListener('click', () => {
                input.value = '';
                wifiSsid.value = '';
                wifiPass.value = '';
                wifiHidden.checked = false;
                vcName.value = '';
                vcPhone.value = '';
                vcEmail.value = '';
                vcOrg.value = '';
                vcUrl.value = '';
                updateCount();
                setError('');
                qrBox.innerHTML = '';
                qrBox.hidden = true;
                if (placeholderEl) placeholderEl.hidden = false;
                if (downloadWrap) downloadWrap.hidden = true;
                if (previewMetaEl) previewMetaEl.hidden = true;
                lastQr = null;
                lastText = '';
            });

            pagination.addEventListener('click', (e) => {
                const btn = e.target.closest('.pg-btn');
                if (btn) loadScanList(+btn.dataset.page);
            });

            const onLogin = () => loadScanList(1);
            const onLogout = () => { scanList.hidden = true; };
            document.addEventListener('auth:login', onLogin);
            document.addEventListener('auth:logout', onLogout);

            if (Auth.isLoggedIn()) loadScanList(1);
            updateCount();

            return () => {
                active = false;
                document.removeEventListener('auth:login', onLogin);
                document.removeEventListener('auth:logout', onLogout);
            };
        }
    });
})();
