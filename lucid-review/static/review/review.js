/* LUCID review copy (tools/build_review.py; Lin, 30 Nov 2026): the Comment button at the top right of every page, and
   its panel. The reviewer picks the part of the page a comment is about (a paragraph, a question, one of Casey's
   messages, a reply) by clicking it, or leaves a comment on the whole page. Each comment keeps the version (static
   page or LUCID page), the page, the part's text, the time and the reviewer's name, nothing else. Comments are kept in
   this browser (localStorage), download as a CSV file, and, when the copy was built with an endpoint, are also sent to
   it (tools/review/collector.gs). Everything here sits in a shadow DOM, apart from review.css's room for the bar. */
(function () {
    var R = window.REVIEW || {};
    var STORE = 'lucidReview.comments', NAME = 'lucidReview.name';
    var GUIDE = (window.js_vars && js_vars.guide && js_vars.guide.name) || 'Casey';
    var picking = false, picked = null, editing = null, cur = 'page';
    var DRAFT = 'lucidReview.draft.' + R.file;

    // ── storage ───────────────────────────────────────────────────────────
    function all() {
        try { return JSON.parse(localStorage.getItem(STORE) || '[]'); } catch (e) { return []; }
    }
    function keep(list) { localStorage.setItem(STORE, JSON.stringify(list)); }
    function live(list) { return list.filter(function (c) { return !c.deleted; }); }
    function name() { return localStorage.getItem(NAME) || ''; }
    function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
    function stamp(d) {
        d = d || new Date();
        var off = -d.getTimezoneOffset(), p = function (n) { return (n < 10 ? '0' : '') + n; };
        return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' +
            p(d.getMinutes()) + ':' + p(d.getSeconds()) + ' ' + (off >= 0 ? '+' : '-') + p(Math.floor(Math.abs(off) / 60)) +
            ':' + p(Math.abs(off) % 60);
    }

    // ── sending (only with an endpoint) ───────────────────────────────────
    function unsent(c) { return R.endpoint && (!c.sent || c.sent < c.updated); }
    function send() {
        if (!R.endpoint || !window.fetch) return;
        var list = all(), out = list.filter(unsent);
        if (!out.length) return;
        var body = JSON.stringify(out.map(function (c) {
            var o = {};
            for (var k in c) if (c.hasOwnProperty(k) && k !== 'sent') o[k] = c[k];
            return o;
        }));
        fetch(R.endpoint, { method: 'POST', mode: 'no-cors', keepalive: true,
                            headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: body })
            .then(function () {
                var now = all(), ids = {};
                out.forEach(function (c) { ids[c.id] = c.updated; });
                now.forEach(function (c) { if (ids[c.id] === c.updated) c.sent = c.updated; });
                keep(now.filter(function (c) { return !(c.deleted && c.sent >= c.updated); }));
                render();
            }, function () { render(); });
    }

    // ── which part of the page ─────────────────────────────────────────────
    var S_FIRST = '.q-set, .msg, .icard.ask, .reply, .theme-pick, .facts li, .bb-pane p, .bb-pane li, .bb-tab, .numask';
    var S_REST = '.icard p, .icard li, .icard h4, .icard h5, .icard, .sys, .chat-head, .need, .facts, p, li, table';
    var P_FIRST = '._formfield, tr.grid-row, tr.grid-stem, .otree-form-errors';
    var P_REST = 'img, table, p, li, h1, h2, h3, h4, h5, h6, label, .alert, .book, button';

    function candidate(el) {
        if (!el || el.nodeType !== 1 || el === host || el === document.body || el === document.documentElement) return null;
        var chat = !!el.closest('.lucid.chat');
        var c = el.closest(chat ? S_FIRST : P_FIRST) || el.closest(chat ? S_REST : P_REST);
        return c && c !== document.body ? c : null;
    }
    function kindOf(el) {
        var m = function (s) { return el.matches(s); };
        if (m('.msg.me')) return 'Participant’s reply';
        if (m('.msg.qcard')) return 'Question card';
        if (m('.q-set')) return 'Question';
        if (m('.msg.photo')) return 'Photo';
        if (m('.msg')) return GUIDE + '’s message';
        if (m('.reply, button')) return 'Button';
        if (m('.numask')) return 'Answer box';
        if (m('.theme-pick')) return 'Colour choice';
        if (m('.facts li')) return 'Key fact';
        if (m('.bb-pane p, .bb-pane li, .bb-tab')) return 'Information tab';
        if (m('.icard.ask, ._formfield')) return 'Question';
        if (m('tr.grid-row, tr.grid-stem')) return 'Question (row)';
        if (m('.otree-form-errors, .alert')) return 'Message';
        if (m('.sys')) return 'Divider line';
        if (m('.chat-head')) return 'Header';
        if (m('.need')) return 'Hint';
        if (m('img')) return 'Image';
        if (m('table')) return 'Table';
        if (m('h1, h2, h3, h4, h5, h6')) return 'Heading';
        if (m('li')) return 'List item';
        if (m('label')) return 'Label';
        if (m('p')) return 'Paragraph';
        return 'Part of the page';
    }
    function textOf(el) {
        if (el.tagName === 'IMG') return el.alt || (el.getAttribute('src') || '').split('/').pop();
        var t = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
        if (!t && el.querySelector('img')) t = '[image] ' + (el.querySelector('img').alt || '');
        return t.slice(0, 1500);
    }
    function refOf(el) {
        if (el.matches('.msg')) {
            var msgs = Array.prototype.slice.call(document.querySelectorAll('#chat-inner .msg'));
            return 'message ' + (msgs.indexOf(el) + 1) + ' on the page';
        }
        return '';
    }
    function find(c) {      // the part a saved comment is about, if it is on the screen now
        if (!c.section_text) return null;
        var head = c.section_text.slice(0, 80), best = null;
        var els = document.querySelectorAll(R.chat ? S_FIRST + ',' + S_REST : P_FIRST + ',' + P_REST);
        for (var i = 0; i < els.length; i++) {
            if (host.contains(els[i])) continue;
            if (kindOf(els[i]) === c.section_kind && textOf(els[i]).slice(0, 80) === head) { best = els[i]; break; }
        }
        return best;
    }

    // ── the bar and the panel ─────────────────────────────────────────────
    var host = document.createElement('div');
    host.id = 'rv-host';
    host.setAttribute('style', 'position:fixed;top:0;left:0;right:0;height:46px;z-index:2147483000;');
    var root = host.attachShadow({ mode: 'open' });
    root.innerHTML = '<style>' + [
        ':host{all:initial}',
        '*{box-sizing:border-box;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}',
        'button{font:inherit;cursor:pointer}',
        '.bar{position:fixed;top:0;left:0;right:0;height:46px;display:flex;align-items:center;gap:.5rem;padding:0 .6rem 0 .8rem;',
        '  background:#1f2a37;color:#e8edf3;font-size:14px;box-shadow:0 1px 4px rgba(0,0,0,.25)}',
        '.where{flex:1 1 auto;min-width:0;display:flex;align-items:center;gap:.55rem;white-space:nowrap;overflow:hidden}',
        '.badge{font-size:11px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;background:#f2c94c;color:#1f2a37;',
        '  border-radius:4px;padding:2px 6px;flex:0 0 auto}',
        '.ver{font-weight:700;flex:0 0 auto}.pg{color:#aeb9c6;flex:0 0 auto}',
        '.lbl{color:#cfd7e1;overflow:hidden;text-overflow:ellipsis;min-width:0}',
        '.bbtn{flex:0 0 auto;height:32px;border-radius:7px;border:1px solid #4b5b6e;background:transparent;color:#e8edf3;padding:0 .7rem}',
        '.cbtn{background:#f2c94c;color:#1f2a37;border-color:#f2c94c;font-weight:700;display:flex;align-items:center;gap:.4rem}',
        '.cbtn .n{background:#1f2a37;color:#f2c94c;border-radius:999px;font-size:12px;min-width:20px;height:20px;line-height:20px;',
        '  text-align:center;padding:0 5px}',
        '.cbtn .n:empty{display:none}',
        '.tip{position:fixed;top:46px;left:0;max-width:calc(100vw - 420px);min-width:min(100vw,300px);background:#f2c94c;color:#1f2a37;',
        '  font-size:14px;font-weight:600;padding:.5rem .8rem;display:flex;gap:.8rem;align-items:center;border-radius:0 0 10px 0;',
        '  box-shadow:0 2px 6px rgba(0,0,0,.2)}',
        '.tip button{border:1px solid #1f2a37;background:#fff;border-radius:6px;padding:.2rem .7rem}',
        '.hl{position:fixed;pointer-events:none;border:3px solid #e0a800;background:rgba(242,201,76,.18);border-radius:6px;',
        '  transition:all .06s}',
        '.panel{position:fixed;top:46px;right:0;bottom:0;width:min(410px,100vw);background:#fff;color:#1f2a37;font-size:14px;',
        '  box-shadow:-3px 0 14px rgba(0,0,0,.18);display:flex;flex-direction:column}',
        '[hidden]{display:none!important}',
        '.ph{display:flex;align-items:center;border-bottom:1px solid #e3e8ee;padding:0 .3rem 0 .5rem}',
        '.tabs{flex:1;display:flex}',
        '.tabs button{border:0;background:none;padding:.75rem .6rem;color:#5b6b7d;border-bottom:3px solid transparent;font-weight:600}',
        '.tabs button.on{color:#1f2a37;border-bottom-color:#e0a800}',
        '.x{border:0;background:none;font-size:22px;line-height:1;padding:.3rem .6rem;color:#5b6b7d}',
        '.body{flex:1;overflow-y:auto;padding:.9rem 1rem 1.2rem}',
        '.who{color:#5b6b7d;margin-bottom:.7rem}',
        '.who input{font:inherit;padding:.3rem .45rem;border:1px solid #c5ced8;border-radius:6px;width:12rem;max-width:60%}',
        '.link{border:0;background:none;color:#1d5fa8;padding:0;text-decoration:underline}',
        '.sec{border:1px solid #e3e8ee;border-radius:8px;padding:.6rem .7rem;margin-bottom:.7rem;background:#f8fafc}',
        '.sec-h{font-weight:700;margin-bottom:.35rem}',
        '.kind{font-size:12px;font-weight:700;color:#8a6d00;text-transform:uppercase;letter-spacing:.03em}',
        '.quote{margin:.25rem 0 .1rem;color:#334;border-left:3px solid #e0a800;padding-left:.5rem;max-height:7.5em;overflow:auto;',
        '  white-space:pre-wrap;word-break:break-word}',
        '.btns{display:flex;flex-wrap:wrap;gap:.5rem;align-items:center;margin-top:.5rem}',
        '.pick{border:1px solid #1f2a37;background:#fff;border-radius:7px;padding:.4rem .75rem;font-weight:600}',
        'textarea{width:100%;min-height:7.5rem;font:inherit;padding:.55rem .6rem;border:1px solid #c5ced8;border-radius:8px;resize:vertical}',
        '.primary{background:#1f2a37;color:#fff;border:0;border-radius:7px;padding:.5rem .9rem;font-weight:600}',
        '.primary:disabled{opacity:.45;cursor:default}',
        '.status{color:#2f7a3d;font-size:13px}',
        'h4{margin:1.2rem 0 .5rem;font-size:14px}',
        'ol{list-style:none;margin:0;padding:0}',
        '.item{border:1px solid #e3e8ee;border-radius:8px;padding:.55rem .65rem;margin-bottom:.55rem}',
        '.item .c{white-space:pre-wrap;word-break:break-word;margin:.3rem 0}',
        '.item .meta{font-size:12px;color:#6b7a8b;display:flex;gap:.7rem;flex-wrap:wrap;align-items:center}',
        '.item .quote{font-size:13px;max-height:4.6em}',
        '.empty{color:#6b7a8b}',
        '.note{color:#5b6b7d;font-size:13px;margin:.5rem 0}',
        '.grp{margin:.9rem 0 .4rem;font-weight:700}',
        '.pl a{display:flex;gap:.5rem;padding:.45rem .5rem;border-radius:6px;color:#1f2a37;text-decoration:none}',
        '.pl a:hover{background:#f2f5f8}.pl a.cur{background:#fff6d6;font-weight:700}',
        '.pl .no{color:#8a97a6;min-width:1.8rem;text-align:right}.pl .t{flex:1}.pl .k{color:#8a6d00;font-size:12px}',
        '@media (max-width:640px){',
        '  .lbl{display:none}.pg{font-size:13px}.badge{display:none}.bbtn{padding:0 .55rem}',
        '  .panel{top:auto;height:78vh;width:100vw;border-radius:12px 12px 0 0;box-shadow:0 -3px 14px rgba(0,0,0,.2)}',
        '}'
    ].join('\n') + '</style>' +
        '<div class="bar" role="region" aria-label="Review copy">' +
        '  <div class="where"><span class="badge">Review copy</span><span class="ver"></span><span class="pg"></span>' +
        '  <span class="lbl"></span></div>' +
        '  <button type="button" class="bbtn pages-btn">Pages</button>' +
        '  <button type="button" class="bbtn cbtn" aria-haspopup="dialog">Comment <span class="n"></span></button>' +
        '</div>' +
        '<div class="tip" hidden><span class="tip-t">Click the part of the page you mean.</span>' +
        '  <button type="button" class="tip-x">Cancel</button></div>' +
        '<div class="hl" hidden></div>' +
        '<aside class="panel" hidden role="dialog" aria-label="Comments">' +
        '  <div class="ph"><nav class="tabs">' +
        '    <button type="button" data-tab="page" class="on">This page</button>' +
        '    <button type="button" data-tab="all">All comments</button>' +
        '    <button type="button" data-tab="pages">Pages</button></nav>' +
        '    <button type="button" class="x" aria-label="Close">×</button></div>' +
        '  <div class="body">' +
        '    <section data-pane="page">' +
        '      <div class="who"></div>' +
        '      <div class="sec"><div class="sec-h">Which part of the page?</div><div class="sec-show"></div>' +
        '        <div class="btns"><button type="button" class="pick">Pick a part of the page</button>' +
        '        <button type="button" class="link whole">The whole page</button></div></div>' +
        '      <textarea class="txt" placeholder="Your comment"></textarea>' +
        '      <div class="btns"><button type="button" class="primary save">Save comment</button>' +
        '        <button type="button" class="link cancel" hidden>Cancel editing</button><span class="status" aria-live="polite"></span></div>' +
        '      <h4>Comments on this page</h4><ol class="list"></ol>' +
        '    </section>' +
        '    <section data-pane="all" hidden><div class="sum"></div>' +
        '      <div class="btns"><button type="button" class="primary dl">Download all comments (CSV)</button>' +
        '        <button type="button" class="link resend" hidden>Send again</button></div>' +
        '      <div class="note how"></div><div class="groups"></div></section>' +
        '    <section data-pane="pages" hidden><ol class="pl"></ol>' +
        '      <p class="note"><a class="link other" href="#"></a> · <a class="link" href="index.html">Start page</a></p></section>' +
        '  </div>' +
        '</aside>';
    var $ = function (s) { return root.querySelector(s); };
    var panel = $('.panel'), hl = $('.hl'), tip = $('.tip'), txt = $('.txt');

    $('.ver').textContent = R.version || '';
    $('.pg').textContent = 'page ' + R.n + ' of ' + R.total;
    $('.lbl').textContent = R.label || '';
    $('.lbl').title = R.label || '';

    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
        });
    }
    function short(s, n) { s = s || ''; return s.length > n ? s.slice(0, n - 1) + '…' : s; }

    function tab(t) {
        cur = t;
        root.querySelectorAll('.tabs button').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-tab') === t); });
        root.querySelectorAll('[data-pane]').forEach(function (p) { p.hidden = p.getAttribute('data-pane') !== t; });
        render();
    }
    function open(t) {
        panel.hidden = false;
        document.documentElement.classList.add('rv-panel');
        tab(t || 'page');
        if ((t || 'page') === 'page' && !name()) { var i = root.querySelector('.who input'); if (i) i.focus(); }
    }
    function close() { panel.hidden = true; document.documentElement.classList.remove('rv-panel'); stopPick(); showHL(null); }

    // ── picking a part of the page ────────────────────────────────────────
    var hovered = null, follow = null;
    function place(el) {
        if (!el) return;
        var r = el.getBoundingClientRect();
        hl.style.left = (r.left - 4) + 'px';
        hl.style.top = (r.top - 4) + 'px';
        hl.style.width = (r.width + 8) + 'px';
        hl.style.height = (r.height + 8) + 'px';
    }
    function showHL(el) {
        follow = el;
        hl.hidden = !el;
        place(el);
    }
    window.addEventListener('scroll', function () { if (follow) place(follow); }, true);
    window.addEventListener('resize', function () { if (follow) place(follow); });

    function startPick() {
        picking = true;
        tip.hidden = false;
        if (window.innerWidth <= 640) panel.hidden = true;
        $('.tip-t').textContent = (window.matchMedia && matchMedia('(hover: none)').matches ? 'Tap' : 'Click') +
            ' the part of the page you mean.';
    }
    function stopPick() {
        picking = false;
        tip.hidden = true;
        hovered = null;
        showHL(picked && picked.el && document.contains(picked.el) ? picked.el : null);
    }
    function choose(el) {
        picked = { el: el, kind: kindOf(el), text: textOf(el), ref: refOf(el) };
        stopPick();
        panel.hidden = false;
        tab('page');
        showHL(el);
        txt.focus();
    }
    function inUI(e) { return e.composedPath && e.composedPath().indexOf(host) >= 0; }
    ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'touchstart', 'touchend', 'dblclick'].forEach(function (t) {
        window.addEventListener(t, function (e) {
            if (!picking || inUI(e)) return;
            e.stopPropagation();
            if (t.indexOf('touch') < 0 && t !== 'pointerdown' && t !== 'pointerup') e.preventDefault();
        }, true);
    });
    window.addEventListener('click', function (e) {
        if (!picking || inUI(e)) return;
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        var c = candidate(e.target);
        if (c) choose(c);
    }, true);
    window.addEventListener('mousemove', function (e) {
        if (!picking || inUI(e)) return;
        var c = candidate(e.target);
        if (c !== hovered) { hovered = c; showHL(c); }
    }, true);
    window.addEventListener('keydown', function (e) {
        if (e.key !== 'Escape') return;
        if (picking) { stopPick(); panel.hidden = false; }
        else if (!panel.hidden) close();
    }, true);

    // ── saving ────────────────────────────────────────────────────────────
    function setName(v) { localStorage.setItem(NAME, v.trim()); }
    function save() {
        var t = txt.value.trim();
        if (!t) { txt.focus(); return; }
        var ni = root.querySelector('.who input');
        if (ni) {
            if (!ni.value.trim()) { ni.focus(); flash('Please type your name first.', true); return; }
            setName(ni.value);
        }
        var list = all(), now = stamp();
        if (editing) {
            list.forEach(function (c) { if (c.id === editing) { c.comment = t; c.updated = now; c.reviewer = name(); } });
        } else {
            var p = picked || { kind: 'Whole page', text: '', ref: '' };
            list.push({ id: uid(), reviewer: name(), version: R.version, page_no: R.n, page_of: R.total, page: R.label,
                        page_code: R.code, page_file: R.file, section_kind: p.kind, section_ref: p.ref,
                        section_text: p.text, comment: t, created: now, updated: now });
        }
        keep(list);
        txt.value = '';
        sessionStorage.removeItem(DRAFT);
        editing = null;
        picked = null;
        showHL(null);
        flash('Saved.');
        render();
        send();
    }
    function flash(msg, bad) {
        var s = $('.status');
        s.textContent = msg;
        s.style.color = bad ? '#b3261e' : '';
        clearTimeout(flash.t);
        flash.t = setTimeout(function () { s.textContent = ''; }, 3500);
    }
    function edit(id) {
        var c = all().filter(function (x) { return x.id === id; })[0];
        if (!c) return;
        editing = id;
        picked = null;
        txt.value = c.comment;
        open('page');
        txt.focus();
        var el = find(c);
        showHL(el);
        if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
    function remove(id) {
        if (!confirm('Delete this comment?')) return;
        var list = all(), now = stamp();
        list.forEach(function (c) { if (c.id === id) { c.deleted = true; c.updated = now; } });
        keep(R.endpoint ? list : list.filter(function (c) { return c.id !== id; }));
        if (editing === id) { editing = null; txt.value = ''; }
        render();
        send();
    }

    // ── CSV ───────────────────────────────────────────────────────────────
    var COLS = ['reviewer', 'version', 'page_no', 'page_of', 'page', 'page_code', 'section_kind', 'section_ref',
                'section_text', 'comment', 'created', 'updated', 'id'];
    function csv() {
        var rows = [COLS.join(',')];
        sorted(live(all())).forEach(function (c) {
            rows.push(COLS.map(function (k) {
                var v = c[k] == null ? '' : String(c[k]);
                if (/^[=+\-@]/.test(v)) v = "'" + v;
                return '"' + v.replace(/"/g, '""') + '"';
            }).join(','));
        });
        var blob = new Blob(['﻿' + rows.join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' });
        var a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'LUCID-review-comments-' + stamp().slice(0, 10) + '.csv';
        document.body.appendChild(a);
        a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    }
    function sorted(list) {
        return list.slice().sort(function (a, b) {
            return (a.version > b.version) - (a.version < b.version) || a.page_no - b.page_no ||
                (a.created > b.created) - (a.created < b.created);
        });
    }

    // ── rendering ─────────────────────────────────────────────────────────
    function itemHTML(c, withPage) {
        return '<li class="item" data-id="' + esc(c.id) + '">' +
            (withPage ? '<div class="kind"><a class="link go" href="' + esc(c.page_file) + '">Page ' + c.page_no + ': ' +
                esc(short(c.page, 70)) + '</a></div>' : '') +
            '<div class="kind">' + esc(c.section_kind) + (c.section_ref ? ' · ' + esc(c.section_ref) : '') + '</div>' +
            (c.section_text ? '<div class="quote">' + esc(short(c.section_text, 400)) + '</div>' : '') +
            '<div class="c">' + esc(c.comment) + '</div>' +
            '<div class="meta"><span>' + esc(c.reviewer) + ', ' + esc(c.updated.slice(0, 16)) + '</span>' +
            (R.endpoint ? '<span>' + (unsent(c) ? 'not sent yet' : 'sent to Lin ✓') + '</span>' : '') +
            (c.page_file === R.file ? '<button type="button" class="link ed">Edit</button>' +
                '<button type="button" class="link del">Delete</button>' : '') + '</div></li>';
    }
    function render() {
        var list = live(all()), mine = list.filter(function (c) { return c.page_file === R.file; });
        $('.cbtn .n').textContent = mine.length ? String(mine.length) : '';
        var nm = name(), typing = root.activeElement && root.activeElement.matches('.nm');
        if (!typing) $('.who').innerHTML = nm && !$('.who').getAttribute('data-renaming')
            ? 'Commenting as <b>' + esc(nm) + '</b> · <button type="button" class="link rename">change</button>'
            : '<label>Your name: <input type="text" class="nm" value="' + esc(nm) + '" autocomplete="name"></label>';
        var show = $('.sec-show');
        if (editing) {
            var c = list.filter(function (x) { return x.id === editing; })[0] || {};
            show.innerHTML = '<div class="kind">Editing: ' + esc(c.section_kind) + '</div>' +
                (c.section_text ? '<div class="quote">' + esc(short(c.section_text, 500)) + '</div>' : '');
        } else if (picked) {
            show.innerHTML = '<div class="kind">' + esc(picked.kind) + (picked.ref ? ' · ' + esc(picked.ref) : '') + '</div>' +
                '<div class="quote">' + esc(short(picked.text, 500)) + '</div>';
        } else {
            show.innerHTML = '<div class="kind">The whole page</div>';
        }
        $('.pick').textContent = picked ? 'Pick another part' : 'Pick a part of the page';
        $('.whole').hidden = !picked;
        $('.cancel').hidden = !editing;
        $('.save').textContent = editing ? 'Save changes' : 'Save comment';
        $('.list').innerHTML = mine.length ? sorted(mine).map(function (c) { return itemHTML(c, false); }).join('')
            : '<li class="empty">No comments on this page yet.</li>';
        // all comments
        var n = list.length, pending = list.filter(unsent).length + all().filter(function (c) { return c.deleted && unsent(c); }).length;
        $('.sum').innerHTML = '<p>' + (n ? n + ' comment' + (n === 1 ? '' : 's') + ' in this browser.' : 'No comments yet.') + '</p>';
        $('.how').textContent = R.endpoint
            ? (pending ? pending + ' change' + (pending === 1 ? ' is' : 's are') + ' waiting to be sent to Lin; they go when the connection allows.'
                       : 'Each comment is also sent to Lin when you save it.') + ' The CSV file is a copy for you.'
            : 'Comments are kept in this browser only. When you are done, please download the file and email it to Lin.';
        $('.resend').hidden = !(R.endpoint && pending);
        var html = '', last = '';
        sorted(list).forEach(function (c) {
            if (c.version !== last) { html += '<div class="grp">' + esc(c.version) + '</div>'; last = c.version; }
            html += '<ol>' + itemHTML(c, true) + '</ol>';
        });
        $('.groups').innerHTML = html;
        // pages
        var counts = {};
        list.forEach(function (c) { if (c.version === R.version) counts[c.page_file] = (counts[c.page_file] || 0) + 1; });
        $('.pl').innerHTML = (R.pages || []).map(function (p, i) {
            return '<li><a href="' + esc(p.file) + '"' + (p.file === R.file ? ' class="cur"' : '') + '><span class="no">' + (i + 1) +
                '</span><span class="t">' + esc(p.label) + '</span><span class="k">' +
                (counts[p.file] ? counts[p.file] + ' ✎' : '') + '</span></a></li>';
        }).join('');
        var other = $('.other');
        other.textContent = 'Go to the ' + (R.other || 'other version');
        other.href = (R.cond === 'P' ? 'S' : 'P') + '-01.html';
    }

    root.addEventListener('click', function (e) {
        var t = e.target.closest ? e.target.closest('button, a') : null;
        if (!t) return;
        if (t.matches('.cbtn')) { if (panel.hidden || cur !== 'page') open('page'); else close(); }
        else if (t.matches('.pages-btn')) { if (panel.hidden || cur !== 'pages') open('pages'); else close(); }
        else if (t.matches('.x')) close();
        else if (t.matches('.tabs button')) tab(t.getAttribute('data-tab'));
        else if (t.matches('.pick')) startPick();
        else if (t.matches('.tip-x')) { stopPick(); panel.hidden = false; }
        else if (t.matches('.whole')) { picked = null; showHL(null); render(); }
        else if (t.matches('.save')) save();
        else if (t.matches('.cancel')) { editing = null; txt.value = ''; showHL(null); render(); }
        else if (t.matches('.rename')) { $('.who').setAttribute('data-renaming', '1'); render(); $('.who input').focus(); }
        else if (t.matches('.ed')) edit(t.closest('.item').getAttribute('data-id'));
        else if (t.matches('.del')) remove(t.closest('.item').getAttribute('data-id'));
        else if (t.matches('.dl')) csv();
        else if (t.matches('.resend')) send();
    });
    root.addEventListener('change', function (e) {
        if (e.target.matches('.nm') && e.target.value.trim()) {
            setName(e.target.value);
            $('.who').removeAttribute('data-renaming');
            render();
        }
    });
    root.addEventListener('mouseover', function (e) {
        var it = e.target.closest && e.target.closest('.item');
        if (!it || picking) return;
        var c = all().filter(function (x) { return x.id === it.getAttribute('data-id'); })[0];
        if (c && c.page_file === R.file) showHL(find(c) || (picked && picked.el) || null);
    });
    // keys typed in the panel stay in the panel (the pages listen for keys of their own)
    ['keydown', 'keypress', 'keyup'].forEach(function (t) {
        root.addEventListener(t, function (e) { if (e.key !== 'Escape') e.stopPropagation(); });
    });
    txt.addEventListener('input', function () { if (!editing) sessionStorage.setItem(DRAFT, txt.value); });

    function mount() {
        document.documentElement.classList.add('rv-on');
        document.body.appendChild(host);
        var d = sessionStorage.getItem(DRAFT);
        if (d) { txt.value = d; open('page'); }
        render();
        send();
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
    else mount();
    // the last page: what to do with the comments, and the button to download them (Lin, 1 Dec 2026: "the instruction
    // and download comment button should be on the final page's screen")
    (function endBox() {
        var RR = window.REVIEW || {};
        if (!RR.total || RR.n !== RR.total) return;
        function put() {
            if (document.getElementById('rv-end')) return;
            var d = document.createElement('div');
            d.id = 'rv-end';
            d.style.cssText = 'max-width:40rem;margin:1rem auto;padding:1rem 1.25rem;border:2px solid #f2c94c;border-radius:10px;' +
                'background:#fffbea;font:16px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;color:#222;position:relative;z-index:5';
            d.innerHTML = '<p style="margin:0 0 .6rem;font-weight:700">This is the last page. Thank you for reviewing!</p>' +
                '<p style="margin:0 0 .8rem">Your comments are kept in this browser only. Please download them and email the file to Lin.</p>' +
                '<button type="button" id="rv-end-dl" style="font:inherit;font-weight:700;padding:.5rem 1rem;border:0;border-radius:8px;' +
                'background:#f2c94c;color:#222;cursor:pointer">Download my comments</button> <span id="rv-end-n" style="margin-left:.5rem;color:#555"></span>';
            document.body.insertBefore(d, document.body.firstChild);
            var n = live(all()).length;
            document.getElementById('rv-end-n').textContent = n + (n === 1 ? ' comment' : ' comments');
            document.getElementById('rv-end-dl').addEventListener('click', function () { csv(); });
        }
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', put); else put();
    })();
})();

/* The right answers, marked in green for the reviewer (review only; Lin, 30 Nov 2026: "Provide the answers for
   comprehension questions at the comprehension questions page so they can pass this page easily"). window.REVIEW.keys
   (tools/build_review.py answer_keys, from tasks/content.py) holds each comprehension question by its field and words
   and each practice question by its words; P's practice keys also come from the capture (REVIEW.control). Marks:
   P's radio labels and S's answer buttons get the class rv-right (review.css); a number gets a note under its box;
   S's practice answers in the footer are marked while their question is the last message. Nothing is picked or
   filled in for the reviewer. */
(function () {
    var R = window.REVIEW || {}, KEYS = R.keys || [];
    if (!KEYS.length && !R.control) return;
    function norm(s) { return (s || '').replace(/\s+/g, ' ').replace(/^\d+\.\s+/, '').trim(); }
    var byField = {}, byQ = {}, checks = [];
    KEYS.forEach(function (k) {
        if (k.field) byField[k.field] = k;
        if (k.kind === 'check') checks.push(k); else byQ[norm(k.q)] = k;
    });
    function note(after, text) {
        if (!after || (after.nextElementSibling && after.nextElementSibling.classList.contains('rv-key'))) return;
        var d = document.createElement('div');
        d.className = 'rv-key';
        d.textContent = 'Right answer: ' + text;
        after.parentNode.insertBefore(d, after.nextSibling);
    }
    function right(el) { if (el && !el.classList.contains('rv-right')) el.classList.add('rv-right'); }
    function radio(name, value) {          // P: the label of the radio with this value
        var r = document.querySelector('input[type=radio][name="' + name + '"][value="' + value + '"]');
        if (!r) return false;
        right((r.id && document.querySelector('label[for="' + r.id + '"]')) || r.closest('.form-check') || r.parentElement);
        return true;
    }
    function mark() {
        // P: the comprehension questions by field, and the practice questions by the captured key
        Object.keys(byField).forEach(function (f) {
            var k = byField[f], inp = document.querySelector('input[name="' + f + '"]');
            // not S's hidden answer fields (their notes made a column of right answers at the side; Lin, 1 Dec 2026:
            // "remove the right answer panel on right side of the page, you already have it under the questions")
            if (!inp || inp.closest('.chat-shell') || inp.type === 'hidden') return;
            if (inp.type === 'radio') radio(f, k.code); else note(inp, k.a);
        });
        if (R.control) Object.keys(R.control).forEach(function (n) { radio(n, R.control[n].correct); });
        // S: question cards (one question, or the page of questions in S's look), by field or by the question's words
        document.querySelectorAll('.chat-shell .msg.qcard').forEach(function (card) {
            var k = byField[card.getAttribute('data-f')], qt = card.querySelector('.q-text');
            if (!k && qt) k = byQ[norm(qt.textContent)];
            if (!k) return;
            if (k.kind === 'number') note(card.querySelector('.numask') || card.querySelector('input'), k.a);
            else right(card.querySelector('.q-opts .reply[data-log="' + k.code + '"]'));
        });
        // S: a practice question, asked by Casey, answered with the footer's buttons
        var msgs = document.querySelectorAll('#chat-inner .msg:not(.me)'), last = msgs[msgs.length - 1];
        var said = last ? norm(last.textContent) : '';
        checks.forEach(function (k) {
            if (said.indexOf(norm(k.q)) < 0) return;
            document.querySelectorAll('#rmain .reply.answer').forEach(function (b) {
                if (norm(b.textContent) === norm(k.a)) right(b);
            });
        });
    }
    function start() {
        mark();
        new MutationObserver(function () { mark(); }).observe(document.body, { childList: true, subtree: true });
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
})();
