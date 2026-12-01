/* LUCID review copy (tools/build_review.py): stands in for the oTree server on every page. Loaded first, after
   window.REVIEW (the page's place in the walk, and P's practice keys).
   - Next goes to the next page of the walk; nothing is sent or recorded (liveSend does nothing).
   - The practice questions (P's page, and S's page of cards: SControl) are checked here, with the server's own message
     after a wrong answer, as often as needed.
   - S: the colours chosen on an earlier page, and the reply that ended the previous page, carry over as on the server. */
(function () {
    var R = window.REVIEW || {};
    var THEME = 'lucidReview.theme', PREV = 'lucidReview.prev.';

    window.liveSend = function () {};

    // as oTree's live.js: Enter in a box of the page's form does not send the page
    document.addEventListener('keypress', function (e) {
        var t = e.target;
        if (e.key === 'Enter' && t && t.tagName === 'INPUT' && t.form && t.form.id === 'form') e.preventDefault();
    }, true);

    function value(form, name) {
        var on = form.querySelector('input[name="' + name + '"]:checked');
        if (on) return on.value;
        var el = form.elements[name];
        return el && typeof el.value === 'string' && el.value !== '' ? el.value : null;
    }

    function practiceOK(form) {
        var C = R.control, ok = true;
        document.querySelectorAll('.rv-err').forEach(function (e) { e.remove(); });
        Object.keys(C).forEach(function (n) {
            var c = C[n];
            if (String(value(form, n)) === String(c.correct)) return;
            ok = false;
            var r = form.querySelector('input[name="' + n + '"]'), box = r && r.closest('._formfield, .s-ctl');
            if (!box) return;
            var tmp = document.createElement('div');
            tmp.innerHTML = c.error;
            var err = tmp.firstElementChild;
            err.classList.add('rv-err');
            var where = c.parent === 'controls' ? box.querySelector('.controls') : box;
            (where || box).appendChild(err);
        });
        if (!ok && R.control_top) {
            var tmp = document.createElement('div');
            tmp.innerHTML = R.control_top;
            var top = tmp.firstElementChild;
            top.classList.add('rv-err');
            form.insertBefore(top, form.firstChild);
        }
        if (!ok) window.scrollTo(0, 0);
        return ok;
    }

    function go(form) {
        if (R.control && !practiceOK(form)) return;
        var th = form.querySelector('[name="s_theme"]');
        if (th && th.value) localStorage.setItem(THEME, th.value);
        if (R.chat && R.next) {
            var me = document.querySelectorAll('#chat-inner .msg.me');
            if (me.length) sessionStorage.setItem(PREV + R.next, me[me.length - 1].innerText.replace(/\s+/g, ' ').trim().slice(0, 120));
        }
        if (R.next) location.href = R.next;
    }

    var nativeSubmit = HTMLFormElement.prototype.submit;
    HTMLFormElement.prototype.submit = function () {
        if (this.id === 'form') return go(this);
        return nativeSubmit.call(this);
    };
    document.addEventListener('submit', function (e) {
        if (!e.target || e.target.id !== 'form') return;
        e.preventDefault();
        e.stopPropagation();
        go(e.target);
    }, true);

    // S: run before chat.js reads js_vars
    window.RV_patch = function (V) {
        if (!V) return;
        var t = localStorage.getItem(THEME);
        if (t && V.theme) V.theme = t;
        var pr = sessionStorage.getItem(PREV + R.file);
        if (pr !== null && V.prev_reply) V.prev_reply = pr;
        // review copy only (Lin, 1 Dec 2026: "just make the information appear at once, box by box ... not line by
        // line, to save time"): every message of Casey's appears whole, one after another; the study is unchanged
        V.reveal = 'marked';
        Object.keys(V.sections || {}).forEach(function (k) {
            ((V.sections[k] || {}).beats || []).forEach(function (b) { if (b) b.s_slow = []; });
        });
    };
    document.addEventListener('DOMContentLoaded', function () {
        var t = localStorage.getItem(THEME), el = document.querySelector('.lucid.chat');
        if (t && el) el.className = el.className.replace(/\btheme-[\w-]+/g, '').replace(/\s+/g, ' ').trim() + ' theme-' + t;
    });
})();
