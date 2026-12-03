// JWT Decoder, Inspector & HMAC Signer (100% client-side via Web Crypto API)
(function () {
    const HMAC_ALG = {
        HS256: 'SHA-256',
        HS384: 'SHA-384',
        HS512: 'SHA-512'
    };

    const encoder = new TextEncoder();
    const decoder = new TextDecoder();

    function base64UrlToBytes(b64url) {
        let s = String(b64url || '').replace(/-/g, '+').replace(/_/g, '/');
        while (s.length % 4) s += '=';
        const bin = atob(s);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return bytes;
    }

    function bytesToBase64Url(bytes) {
        let bin = '';
        for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
        return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }

    function decodeBase64UrlJson(part, label) {
        try {
            const text = decoder.decode(base64UrlToBytes(part));
            return JSON.parse(text);
        } catch {
            throw new Error(`Invalid JWT ${label}: must be valid Base64URL-encoded JSON.`);
        }
    }

    function encodeBase64UrlJson(obj) {
        return bytesToBase64Url(encoder.encode(JSON.stringify(obj)));
    }

    function getSecretBytes(secret, isBase64) {
        if (!isBase64) return encoder.encode(secret);
        return base64UrlToBytes(secret.trim());
    }

    async function hmacSign(alg, signingInput, secret, isBase64) {
        const hash = HMAC_ALG[alg];
        if (!hash) throw new Error(`Unsupported signing algorithm "${alg}". Supported in browser: HS256, HS384, HS512.`);
        if (!window.crypto || !crypto.subtle) {
            throw new Error('Web Crypto API is unavailable in this browser context (requires HTTPS or localhost).');
        }
        const keyBytes = getSecretBytes(secret, isBase64);
        const key = await crypto.subtle.importKey(
            'raw',
            keyBytes,
            { name: 'HMAC', hash: { name: hash } },
            false,
            ['sign']
        );
        const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(signingInput));
        return bytesToBase64Url(new Uint8Array(sig));
    }

    function constantTimeEqual(a, b) {
        if (a.length !== b.length) return false;
        let diff = 0;
        for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
        return diff === 0;
    }

    function formatRelative(secondsDiff) {
        const abs = Math.abs(Math.round(secondsDiff));
        if (abs < 60) return `${abs}s`;
        if (abs < 3600) return `${Math.floor(abs / 60)}m`;
        if (abs < 86400) return `${Math.floor(abs / 3600)}h ${Math.floor((abs % 3600) / 60)}m`;
        return `${Math.floor(abs / 86400)}d`;
    }

    function formatUnixTime(sec) {
        if (typeof sec !== 'number' || !Number.isFinite(sec)) return String(sec);
        const d = new Date(sec * 1000);
        return `${d.toLocaleString()} (${d.toISOString()})`;
    }

    Tools.register('jwt', {
        init(root) {
            const $ = (sel) => root.querySelector(sel);
            const tokenEl = $('#jwt-token');
            const tokenMetaEl = $('#jwt-token-meta');
            const headerEl = $('#jwt-header');
            const payloadEl = $('#jwt-payload');
            const secretEl = $('#jwt-secret');
            const secretB64El = $('#jwt-secret-b64');
            const errorEl = $('#jwt-error');
            const statusBarEl = $('#jwt-status-bar');
            const algBadgeEl = $('#jwt-alg-badge');
            const expBadgeEl = $('#jwt-exp-badge');
            const sigBadgeEl = $('#jwt-sig-badge');
            const claimsWrapEl = $('#jwt-claims');
            const claimsListEl = $('#jwt-claims-list');

            let verifySeq = 0;

            const setError = (msg) => {
                errorEl.textContent = msg || '';
                errorEl.hidden = !msg;
            };

            const setBadge = (el, text, kind = '') => {
                el.textContent = text;
                el.className = 'jwt-badge' + (kind ? ' ' + kind : '');
                el.hidden = !text;
            };

            const updateTokenMeta = () => {
                tokenMetaEl.textContent = `${tokenEl.value.trim().length.toLocaleString('en-US')} chars`;
            };

            const renderClaims = (payload) => {
                claimsListEl.innerHTML = '';
                if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
                    claimsWrapEl.hidden = true;
                    return;
                }

                const rows = [];
                const timeLabels = { iat: 'Issued At (iat)', nbf: 'Not Before (nbf)', exp: 'Expires At (exp)' };
                const textLabels = { iss: 'Issuer (iss)', sub: 'Subject (sub)', aud: 'Audience (aud)', jti: 'JWT ID (jti)' };

                for (const [key, label] of Object.entries(textLabels)) {
                    if (key in payload) {
                        const val = Array.isArray(payload[key]) ? payload[key].join(', ') : String(payload[key]);
                        rows.push([label, val]);
                    }
                }
                for (const [key, label] of Object.entries(timeLabels)) {
                    if (typeof payload[key] === 'number') {
                        rows.push([label, formatUnixTime(payload[key])]);
                    }
                }

                if (!rows.length) {
                    claimsWrapEl.hidden = true;
                    return;
                }

                rows.forEach(([k, v]) => {
                    const dt = document.createElement('dt');
                    dt.textContent = k;
                    const dd = document.createElement('dd');
                    dd.textContent = v;
                    claimsListEl.append(dt, dd);
                });
                claimsWrapEl.hidden = false;
            };

            const updateTimeBadge = (payload) => {
                const now = Math.floor(Date.now() / 1000);
                if (payload && typeof payload.nbf === 'number' && payload.nbf > now) {
                    setBadge(expBadgeEl, `⏳ Not valid for ${formatRelative(payload.nbf - now)}`, 'warn');
                } else if (payload && typeof payload.exp === 'number') {
                    const diff = payload.exp - now;
                    if (diff <= 0) {
                        setBadge(expBadgeEl, `⌛ Expired ${formatRelative(diff)} ago`, 'bad');
                    } else {
                        setBadge(expBadgeEl, `🕒 Valid (expires in ${formatRelative(diff)})`, 'ok');
                    }
                } else {
                    setBadge(expBadgeEl, '');
                }
            };

            const verifyCurrentToken = async (parts, header) => {
                const seq = ++verifySeq;
                const alg = header && header.alg ? String(header.alg) : 'none';
                const secret = secretEl.value;

                if (alg === 'none') {
                    setBadge(sigBadgeEl, '⚠️ Unsecured token (alg: none)', 'warn');
                    return;
                }
                if (!HMAC_ALG[alg]) {
                    setBadge(sigBadgeEl, `ℹ️ ${alg} decoded (HMAC verify supports HS256/384/512)`, '');
                    return;
                }
                if (!secret) {
                    setBadge(sigBadgeEl, '🔑 Enter secret to verify signature', '');
                    return;
                }
                try {
                    const expected = await hmacSign(alg, `${parts[0]}.${parts[1]}`, secret, secretB64El.checked);
                    if (seq !== verifySeq) return;
                    if (constantTimeEqual(expected, parts[2])) {
                        setBadge(sigBadgeEl, '✅ Signature verified', 'ok');
                    } else {
                        setBadge(sigBadgeEl, '❌ Invalid signature', 'bad');
                    }
                } catch (err) {
                    if (seq !== verifySeq) return;
                    setBadge(sigBadgeEl, `⚠️ ${err.message}`, 'warn');
                }
            };

            const decodeToken = async ({ silentEmpty = false } = {}) => {
                setError('');
                updateTokenMeta();
                const raw = tokenEl.value.trim().replace(/^Bearer\s+/i, '');
                if (!raw) {
                    statusBarEl.hidden = true;
                    claimsWrapEl.hidden = true;
                    if (!silentEmpty) setError('Please paste a JWT token to decode.');
                    return;
                }

                const parts = raw.split('.');
                if (parts.length !== 3) {
                    statusBarEl.hidden = true;
                    claimsWrapEl.hidden = true;
                    setError(`Invalid JWT format: expected 3 dot-separated parts (header.payload.signature), got ${parts.length}.`);
                    return;
                }

                try {
                    const header = decodeBase64UrlJson(parts[0], 'header');
                    const payload = decodeBase64UrlJson(parts[1], 'payload');

                    headerEl.value = JSON.stringify(header, null, 2);
                    payloadEl.value = JSON.stringify(payload, null, 2);

                    statusBarEl.hidden = false;
                    setBadge(algBadgeEl, `alg: ${header.alg || 'none'}`);
                    updateTimeBadge(payload);
                    renderClaims(payload);
                    await verifyCurrentToken(parts, header);
                } catch (err) {
                    statusBarEl.hidden = true;
                    claimsWrapEl.hidden = true;
                    setError(err.message || String(err));
                }
            };

            const signToken = async () => {
                setError('');
                let header, payload;
                try {
                    header = JSON.parse(headerEl.value.trim() || '{"alg":"HS256","typ":"JWT"}');
                } catch (e) {
                    setError('Header is not valid JSON: ' + e.message);
                    headerEl.focus();
                    return;
                }
                try {
                    payload = JSON.parse(payloadEl.value.trim() || '{}');
                } catch (e) {
                    setError('Payload is not valid JSON: ' + e.message);
                    payloadEl.focus();
                    return;
                }

                const alg = String(header.alg || 'HS256');
                header.alg = alg;
                if (!header.typ) header.typ = 'JWT';

                const secret = secretEl.value;
                if (alg !== 'none' && !secret) {
                    setError(`Please enter a secret key to sign with ${alg}.`);
                    secretEl.focus();
                    return;
                }

                try {
                    const p0 = encodeBase64UrlJson(header);
                    const p1 = encodeBase64UrlJson(payload);
                    const sig = alg === 'none'
                        ? ''
                        : await hmacSign(alg, `${p0}.${p1}`, secret, secretB64El.checked);
                    const jwt = `${p0}.${p1}.${sig}`;
                    tokenEl.value = jwt;
                    headerEl.value = JSON.stringify(header, null, 2);
                    payloadEl.value = JSON.stringify(payload, null, 2);
                    updateTokenMeta();

                    statusBarEl.hidden = false;
                    setBadge(algBadgeEl, `alg: ${alg}`);
                    updateTimeBadge(payload);
                    renderClaims(payload);
                    setBadge(
                        sigBadgeEl,
                        alg === 'none' ? '⚠️ Unsecured token (alg: none)' : '✅ Signed & verified',
                        alg === 'none' ? 'warn' : 'ok'
                    );
                    UI.toast('JWT generated');
                } catch (err) {
                    setError(err.message || String(err));
                }
            };

            const loadExample = async () => {
                const now = Math.floor(Date.now() / 1000);
                const sampleHeader = { alg: 'HS256', typ: 'JWT' };
                const samplePayload = {
                    sub: '1234567890',
                    name: 'Digital Solutions Support',
                    role: 'developer',
                    iss: 'hotroso.github.io',
                    iat: now,
                    exp: now + 3600
                };
                headerEl.value = JSON.stringify(sampleHeader, null, 2);
                payloadEl.value = JSON.stringify(samplePayload, null, 2);
                secretEl.value = 'my-super-secret-key';
                secretB64El.checked = false;
                await signToken();
            };

            const clearAll = () => {
                tokenEl.value = '';
                headerEl.value = '';
                payloadEl.value = '';
                secretEl.value = '';
                secretB64El.checked = false;
                setError('');
                statusBarEl.hidden = true;
                claimsWrapEl.hidden = true;
                updateTokenMeta();
                tokenEl.focus();
            };

            tokenEl.addEventListener('input', () => decodeToken({ silentEmpty: true }));
            secretEl.addEventListener('input', () => {
                if (tokenEl.value.trim()) decodeToken({ silentEmpty: true });
            });
            secretB64El.addEventListener('change', () => {
                if (tokenEl.value.trim()) decodeToken({ silentEmpty: true });
            });

            $('#jwt-decode-btn').addEventListener('click', () => decodeToken({ silentEmpty: false }));
            $('#jwt-sign-btn').addEventListener('click', signToken);
            $('#jwt-example-btn').addEventListener('click', loadExample);
            $('#jwt-clear-btn').addEventListener('click', clearAll);

            $('#jwt-copy-token').addEventListener('click', () => UI.copy(tokenEl.value.trim()));
            $('#jwt-copy-header').addEventListener('click', () => UI.copy(headerEl.value));
            $('#jwt-copy-payload').addEventListener('click', () => UI.copy(payloadEl.value));

            tokenEl.addEventListener('keydown', (e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                    e.preventDefault();
                    decodeToken({ silentEmpty: false });
                }
            });
            [headerEl, payloadEl, secretEl].forEach(el => {
                el.addEventListener('keydown', (e) => {
                    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                        e.preventDefault();
                        signToken();
                    }
                });
            });

            updateTokenMeta();
        }
    });
})();
