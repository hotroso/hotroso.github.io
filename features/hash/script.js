// Hash & HMAC Generator (MD5 pure JS RFC 1321 + SHA-1/256/384/512 & HMAC via Web Crypto API)
(function () {
    const encoder = new TextEncoder();

    function toHex(bytes, upper) {
        let out = '';
        for (let i = 0; i < bytes.length; i++) {
            out += bytes[i].toString(16).padStart(2, '0');
        }
        return upper ? out.toUpperCase() : out;
    }

    // Pure-JS RFC 1321 MD5 (UTF-8 Uint8Array -> 16-byte Uint8Array)
    function md5Bytes(inputBytes) {
        const len = inputBytes.length;
        const bitLen = len * 8;
        const paddedLen = (((len + 8) >> 6) + 1) << 6;
        const buf = new Uint8Array(paddedLen);
        buf.set(inputBytes);
        buf[len] = 0x80;

        const view = new DataView(buf.buffer);
        view.setUint32(paddedLen - 8, bitLen >>> 0, true);
        view.setUint32(paddedLen - 4, Math.floor(bitLen / 0x100000000) >>> 0, true);

        const s = [
            7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
            5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
            4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
            6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21
        ];
        const K = new Uint32Array(64);
        for (let i = 0; i < 64; i++) {
            K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0;
        }

        let a0 = 0x67452301;
        let b0 = 0xefcdab89;
        let c0 = 0x98badcfe;
        let d0 = 0x10325476;

        const M = new Uint32Array(16);
        for (let offset = 0; offset < paddedLen; offset += 64) {
            for (let j = 0; j < 16; j++) M[j] = view.getUint32(offset + j * 4, true);

            let A = a0, B = b0, C = c0, D = d0;
            for (let i = 0; i < 64; i++) {
                let F, g;
                if (i < 16) {
                    F = (B & C) | (~B & D);
                    g = i;
                } else if (i < 32) {
                    F = (D & B) | (~D & C);
                    g = (5 * i + 1) & 15;
                } else if (i < 48) {
                    F = B ^ C ^ D;
                    g = (3 * i + 5) & 15;
                } else {
                    F = C ^ (B | ~D);
                    g = (7 * i) & 15;
                }
                const sum = (A + F + K[i] + M[g]) >>> 0;
                A = D;
                D = C;
                C = B;
                B = (B + ((sum << s[i]) | (sum >>> (32 - s[i])))) >>> 0;
            }
            a0 = (a0 + A) >>> 0;
            b0 = (b0 + B) >>> 0;
            c0 = (c0 + C) >>> 0;
            d0 = (d0 + D) >>> 0;
        }

        const out = new Uint8Array(16);
        const ov = new DataView(out.buffer);
        ov.setUint32(0, a0, true);
        ov.setUint32(4, b0, true);
        ov.setUint32(8, c0, true);
        ov.setUint32(12, d0, true);
        return out;
    }

    function hmacMd5Bytes(keyBytes, msgBytes) {
        const block = 64;
        let k = keyBytes.length > block ? md5Bytes(keyBytes) : keyBytes;
        const oPad = new Uint8Array(block + 16);
        const iPad = new Uint8Array(block + msgBytes.length);
        for (let i = 0; i < block; i++) {
            const b = i < k.length ? k[i] : 0;
            oPad[i] = b ^ 0x5c;
            iPad[i] = b ^ 0x36;
        }
        iPad.set(msgBytes, block);
        oPad.set(md5Bytes(iPad), block);
        return md5Bytes(oPad);
    }

    async function webCryptoHash(alg, dataBytes, secretBytes) {
        if (!window.crypto || !crypto.subtle) return null;
        if (secretBytes) {
            const key = await crypto.subtle.importKey('raw', secretBytes, { name: 'HMAC', hash: { name: alg } }, false, ['sign']);
            const sig = await crypto.subtle.sign('HMAC', key, dataBytes);
            return new Uint8Array(sig);
        }
        const digest = await crypto.subtle.digest(alg, dataBytes);
        return new Uint8Array(digest);
    }

    Tools.register('hash', {
        init(root) {
            const $ = (sel) => root.querySelector(sel);
            const inputEl = $('#hash-input');
            const metaEl = $('#hash-input-meta');
            const secretEl = $('#hash-secret');
            const upperEl = $('#hash-upper');

            const outEls = {
                md5: $('#hash-md5'),
                sha1: $('#hash-sha1'),
                sha256: $('#hash-sha256'),
                sha384: $('#hash-sha384'),
                sha512: $('#hash-sha512')
            };

            const labelEls = {
                md5: root.querySelector('[data-alg="MD5"] .hash-alg'),
                sha1: $('#hash-label-sha1'),
                sha256: $('#hash-label-sha256'),
                sha384: $('#hash-label-sha384'),
                sha512: $('#hash-label-sha512')
            };

            let seq = 0;

            const compute = async () => {
                const runId = ++seq;
                const text = inputEl.value;
                const dataBytes = encoder.encode(text);
                metaEl.textContent = `${text.length.toLocaleString('en-US')} chars · ${dataBytes.length.toLocaleString('en-US')} bytes`;

                const secret = secretEl.value;
                const isHmac = secret.length > 0;
                const upper = upperEl.checked;
                const prefix = isHmac ? 'HMAC-' : '';

                labelEls.md5.textContent = prefix + 'MD5';
                labelEls.sha1.textContent = prefix + 'SHA-1';
                labelEls.sha256.textContent = prefix + 'SHA-256';
                labelEls.sha384.textContent = prefix + 'SHA-384';
                labelEls.sha512.textContent = prefix + 'SHA-512';

                if (!text) {
                    Object.values(outEls).forEach(el => { el.textContent = '—'; });
                    return;
                }

                const secretBytes = isHmac ? encoder.encode(secret) : null;
                outEls.md5.textContent = toHex(isHmac ? hmacMd5Bytes(secretBytes, dataBytes) : md5Bytes(dataBytes), upper);

                const [s1, s256, s384, s512] = await Promise.all([
                    webCryptoHash('SHA-1', dataBytes, secretBytes),
                    webCryptoHash('SHA-256', dataBytes, secretBytes),
                    webCryptoHash('SHA-384', dataBytes, secretBytes),
                    webCryptoHash('SHA-512', dataBytes, secretBytes)
                ]);
                if (runId !== seq) return;

                outEls.sha1.textContent = s1 ? toHex(s1, upper) : 'Requires HTTPS';
                outEls.sha256.textContent = s256 ? toHex(s256, upper) : 'Requires HTTPS';
                outEls.sha384.textContent = s384 ? toHex(s384, upper) : 'Requires HTTPS';
                outEls.sha512.textContent = s512 ? toHex(s512, upper) : 'Requires HTTPS';
            };

            inputEl.addEventListener('input', compute);
            secretEl.addEventListener('input', compute);
            upperEl.addEventListener('change', compute);

            $('#hash-paste').addEventListener('click', async () => {
                try {
                    const clip = await navigator.clipboard.readText();
                    if (clip) {
                        inputEl.value = clip;
                        compute();
                        UI.toast('Pasted');
                    }
                } catch {
                    UI.toast('Press Ctrl+V to paste', 'info');
                    inputEl.focus();
                }
            });

            $('#hash-example').addEventListener('click', () => {
                inputEl.value = 'Hello hotroso.github.io!';
                secretEl.value = '';
                compute();
            });

            $('#hash-clear').addEventListener('click', () => {
                inputEl.value = '';
                secretEl.value = '';
                compute();
                inputEl.focus();
            });

            root.addEventListener('click', (e) => {
                const btn = e.target.closest('[data-copy-id]');
                if (!btn) return;
                const el = document.getElementById(btn.dataset.copyId);
                const val = el ? el.textContent : '';
                if (!val || val === '—') {
                    UI.toast('Nothing to copy yet', 'info');
                    return;
                }
                UI.copy(val);
            });

            compute();
        }
    });
})();
