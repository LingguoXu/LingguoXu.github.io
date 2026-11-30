/* LUCID review copy (tools/build_review.py; Lin, 30 Nov 2026). Each page of the copy is encrypted (AES-GCM); the key
   comes from the password (PBKDF2-SHA256) on index.html and is kept in this browser (localStorage) until "Lock". A page
   opened without the key goes to index.html, and back to the page once the password is in. */
(function () {
    var KEY = 'lucidReview.key';

    function bytes(b64) {
        var s = atob(b64), u = new Uint8Array(s.length);
        for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
        return u;
    }
    function text(u) {
        var s = '';
        for (var i = 0; i < u.length; i++) s += String.fromCharCode(u[i]);
        return btoa(s);
    }
    function toIndex() {
        var here = location.pathname.split('/').pop() || '';
        location.replace('index.html' + (here && here !== 'index.html' ? '?next=' + encodeURIComponent(here) : ''));
    }

    window.RV_derive = function (password, salt, iter) {
        return crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits'])
            .then(function (base) {
                return crypto.subtle.deriveBits({ name: 'PBKDF2', salt: bytes(salt), iterations: iter, hash: 'SHA-256' },
                    base, 256);
            })
            .then(function (bits) { return new Uint8Array(bits); });
    };
    window.RV_decrypt = function (raw, blob) {
        var d = bytes(blob);
        return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt'])
            .then(function (k) { return crypto.subtle.decrypt({ name: 'AES-GCM', iv: d.slice(0, 12) }, k, d.slice(12)); })
            .then(function (pt) { return new TextDecoder().decode(pt); });
    };
    window.RV_store = function (build, raw) { localStorage.setItem(KEY, JSON.stringify({ build: build, raw: text(raw) })); };
    window.RV_stored = function (build) {
        try {
            var o = JSON.parse(localStorage.getItem(KEY) || 'null');
            return o && o.build === build ? bytes(o.raw) : null;
        } catch (e) { return null; }
    };
    window.RV_lock = function () { localStorage.removeItem(KEY); };

    window.RV_open = function (build, blob) {
        var wait = document.getElementById('rv-wait');
        if (!window.crypto || !crypto.subtle) {
            if (wait) wait.textContent = 'This browser cannot open the review copy: it needs a secure (https) address.';
            return;
        }
        var raw = RV_stored(build);
        if (!raw) { toIndex(); return; }
        RV_decrypt(raw, blob).then(function (html) {
            // only once the shell has loaded: a write while its parser runs would add to it, not replace it
            function swap() { document.open(); document.write(html); document.close(); }
            if (document.readyState === 'complete') setTimeout(swap, 0);
            else window.addEventListener('load', function () { setTimeout(swap, 0); });
        }, toIndex);
    };
})();
