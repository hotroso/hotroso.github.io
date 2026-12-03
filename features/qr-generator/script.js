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

    function drawRoundedRect(ctx, x, y, w, h, r) {
        const radius = Math.min(r, w / 2, h / 2);
        ctx.beginPath();
        ctx.moveTo(x + radius, y);
        ctx.arcTo(x + w, y, x + w, y + h, radius);
        ctx.arcTo(x + w, y + h, x, y + h, radius);
        ctx.arcTo(x, y + h, x, y, radius);
        ctx.arcTo(x, y, x + w, y, radius);
        ctx.closePath();
    }

    function drawQrToCanvas(qr, targetSize, fg, bg, logoOpts, border = 4) {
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

        if (logoOpts && logoOpts.img) {
            const qrAreaPx = qr.size * scale;
            const maxBox = Math.round(qrAreaPx * (logoOpts.ratio || 0.2));
            const img = logoOpts.img;
            const nw = img.naturalWidth || img.width || maxBox;
            const nh = img.naturalHeight || img.height || maxBox;
            const fit = Math.min(maxBox / nw, maxBox / nh);
            const dw = Math.max(1, Math.round(nw * fit));
            const dh = Math.max(1, Math.round(nh * fit));
            const dx = Math.round((px - dw) / 2);
            const dy = Math.round((px - dh) / 2);

            if (logoOpts.pad) {
                const padPx = Math.max(4, Math.round(maxBox * 0.14));
                const bx = dx - padPx;
                const by = dy - padPx;
                const bw = dw + padPx * 2;
                const bh = dh + padPx * 2;
                ctx.fillStyle = bg;
                drawRoundedRect(ctx, bx, by, bw, bh, Math.round(Math.min(bw, bh) * 0.18));
                ctx.fill();
            }

            ctx.save();
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
            drawRoundedRect(ctx, dx, dy, dw, dh, Math.round(Math.min(dw, dh) * 0.12));
            ctx.clip();
            ctx.drawImage(img, dx, dy, dw, dh);
            ctx.restore();
        }

        return canvas;
    }

    function buildQrSvg(qr, fg, bg, logoOpts, border = 4) {
        const size = qr.size + border * 2;
        const parts = [];
        for (let y = 0; y < qr.size; y++) {
            for (let x = 0; x < qr.size; x++) {
                if (qr.getModule(x, y)) {
                    parts.push(`M${x + border},${y + border}h1v1h-1z`);
                }
            }
        }
        let logoMarkup = '';
        if (logoOpts && logoOpts.dataUrl && logoOpts.img) {
            const maxBox = qr.size * (logoOpts.ratio || 0.2);
            const nw = logoOpts.img.naturalWidth || logoOpts.img.width || 1;
            const nh = logoOpts.img.naturalHeight || logoOpts.img.height || 1;
            const fit = Math.min(maxBox / nw, maxBox / nh);
            const dw = nw * fit;
            const dh = nh * fit;
            const dx = (size - dw) / 2;
            const dy = (size - dh) / 2;
            if (logoOpts.pad) {
                const pad = maxBox * 0.14;
                const rx = Math.min(dw + pad * 2, dh + pad * 2) * 0.18;
                logoMarkup += `  <rect x="${(dx - pad).toFixed(2)}" y="${(dy - pad).toFixed(2)}" width="${(dw + pad * 2).toFixed(2)}" height="${(dh + pad * 2).toFixed(2)}" rx="${rx.toFixed(2)}" fill="${bg}"/>\n`;
            }
            logoMarkup += `  <image x="${dx.toFixed(2)}" y="${dy.toFixed(2)}" width="${dw.toFixed(2)}" height="${dh.toFixed(2)}" href="${esc(logoOpts.dataUrl)}" preserveAspectRatio="xMidYMid meet"/>\n`;
        }
        return `<?xml version="1.0" encoding="UTF-8"?>\n` +
            `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges">\n` +
            `  <rect width="100%" height="100%" fill="${bg}"/>\n` +
            `  <path d="${parts.join('')}" fill="${fg}"/>\n` +
            logoMarkup +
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

            const logoFileInput = $('#qr-logo-file');
            const logoStatusEl = $('#qr-logo-status');
            const logoRemoveBtn = $('#qr-logo-remove');
            const logoControlsEl = $('#qr-logo-controls');
            const logoSizeInput = $('#qr-logo-size');
            const logoSizeVal = $('#qr-logo-size-val');
            const logoPadInput = $('#qr-logo-pad');

            let mode = 'text';
            let currentPage = 1;
            let active = true;
            let lastQr = null;
            let lastText = '';
            let logoImg = null;
            let logoDataUrl = '';

            const getLogoOpts = () => {
                if (!logoImg) return null;
                return {
                    img: logoImg,
                    dataUrl: logoDataUrl,
                    ratio: (parseInt(logoSizeInput?.value || '20', 10) || 20) / 100,
                    pad: logoPadInput ? logoPadInput.checked : true
                };
            };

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
                const canvas = drawQrToCanvas(qr, size, fg, bg, getLogoOpts(), 4);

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
                    const logoTag = logoImg ? ' · Logo' : '';
                    previewMetaEl.textContent = `Version ${qr.version} · ${qr.size}×${qr.size} modules · EC ${level}${logoTag} · ${bytes} bytes`;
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
                const svg = buildQrSvg(lastQr, fg, bg, getLogoOpts(), 4);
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

            logoFileInput?.addEventListener('change', () => {
                const file = logoFileInput.files && logoFileInput.files[0];
                if (!file) return;
                if (!file.type.startsWith('image/')) {
                    setError('Please choose a valid image file (PNG, JPG, SVG, WebP).');
                    logoFileInput.value = '';
                    return;
                }
                const reader = new FileReader();
                reader.onload = () => {
                    const dataUrl = String(reader.result || '');
                    const img = new Image();
                    img.onload = () => {
                        logoImg = img;
                        logoDataUrl = dataUrl;
                        logoStatusEl.textContent = file.name;
                        logoRemoveBtn.hidden = false;
                        logoControlsEl.hidden = false;
                        // Tự nâng lên mức H (30% recovery) để QR có logo luôn dễ quét
                        if (ecSelect && (ecSelect.value === 'L' || ecSelect.value === 'M')) {
                            ecSelect.value = 'H';
                        }
                        if (lastQr && lastText) generate({ skipConfirm: true });
                    };
                    img.onerror = () => setError('Could not load the selected logo image.');
                    img.src = dataUrl;
                };
                reader.readAsDataURL(file);
            });

            logoRemoveBtn?.addEventListener('click', () => {
                logoImg = null;
                logoDataUrl = '';
                logoFileInput.value = '';
                logoStatusEl.textContent = 'Optional (auto-uses EC Level H)';
                logoRemoveBtn.hidden = true;
                logoControlsEl.hidden = true;
                if (lastQr && lastText) generate({ skipConfirm: true });
            });

            logoSizeInput?.addEventListener('input', () => {
                if (logoSizeVal) logoSizeVal.textContent = logoSizeInput.value + '%';
                if (lastQr && lastText) generate({ skipConfirm: true });
            });

            logoPadInput?.addEventListener('change', () => {
                if (lastQr && lastText) generate({ skipConfirm: true });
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
