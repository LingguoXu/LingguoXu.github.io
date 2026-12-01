/*
 * chat.js — S, LUCID's scripted conversation (LUCID_study1_SONA.md §2; Lin's notes of 24 Oct 2026).
 *
 * Everything in a task happens in the conversation, over several pages:
 *   mode 'part'      one section of the instructions per page; the participant chooses the next section
 *                    at the end of each page; control questions are asked in the section, with a retry
 *                    and the explanation until answered correctly; the section's key facts are always
 *                    shown before the page changes
 *   mode 'questions' the comprehension questions, one at a time, no feedback, then the estimate of one's own score
 *                    (V.conf) where P's page has it. Closed book as on P's page, or open book (V.book: Study 1's
 *                    Task 1, whose pages show the benefits and harms above the questions)
 *   mode 'ask'       Study 1's other questions (Task 1's decision and engagement items, Task 2's choice of plan):
 *                    P's lead and table, then the items one at a time
 *   mode 'bdm' | 'mir' | 'pgg'  the decisions
 *   mode 'result'    the result
 * Content comes from tasks/content.py through js_vars; P shows the same text as stock oTree pages.
 * Role playing (Lin, 28 Oct 2026): on every page the guide talks to the participant in the task's role
 * (V.role: the decision-maker, the chooser, the seller), with the role P's text states; G holds the defaults.
 * Everything is written in advance: no free text, no AI, no "typing…" cue. Earlier turns stay readable
 * (Lin, 30 Nov 2026; blurred from 29 Oct), and the current turn moves to the top of the screen, where the eye
 * starts (Lin, 29 Oct 2026; follow below). Replies: main choices in the first
 * row, side choices smaller in the second. Every message, reply, retry and choice is logged verbatim
 * (streamed through Trace and submitted in s_page_log).
 * The participant's own turns (Lin, 29 Oct 2026): the guide never sends more than three messages in a
 * row. In between, the participant says some of P's sentences in their own words ("So …?", "Does that
 * mean …?", content.py 'me'), which the guide confirms, says a sentence's key point back after the guide
 * ('back', Study 1; Lin, 11 Nov 2026), or asks a short question that states nothing ('ask', 'ask_ex',
 * K.SAYS). tools/s_script.py models these pages for the checker and the timing model: keep it in step.
 * There is no "Say that again": what was said is still on the screen.
 * Study 1 (V.qcards; the Fable review of 11 Nov 2026): a question and its answers are one card in the
 * conversation; a tap picks an answer and Send, in the footer, sends it, so that an answer can change until it
 * is sent, as on P's page before Next. Lin, 11 Nov 2026: "ask the question one by one, in the same page".
 */
(function () {
    'use strict';

    var V = window.js_vars, G = V.guide, SAY = V.says, P = V.pace;
    /* the guide's line for this task's role, or the default */
    function R(key) { return (V.role && V.role[key]) || G[key]; }
    function roleLines(key, prefix) { return lines((V.role && V.role[key]) || [], prefix); }
    /* The story (Study 1; Lin, 12 Nov 2026): the guide plays a role, and the participant's replies are lines in it.
       content.py gives its turns as { c: the guide says }, { you: the participant's reply } or { card: html }.
       An empty card (the photo when brick_text.PHOTO is False) is left out, not shown as an empty message. */
    var story = !!(V.role && V.role.story);
    function scriptUnits(arr, prefix) {
        var out = [];
        (arr || []).forEach(function (u, k) {
            var id = prefix + ':' + k;
            if (u.hasOwnProperty('you')) out.push({ kind: 'ask', label: u.you, id: id });
            else if (u.hasOwnProperty('card')) {
                if (u.card) out.push({ kind: 'guide', html: u.card, id: id, wide: true, cls: u.cls || 'card' });
            } else out.push({ kind: 'guide', html: u.c, id: id });
        });
        return out;
    }
    var inner, scroller, spacer, rmain, rside, factsBox, factsList, factsToggle, shell;
    var log = [], t0 = Date.now(), lastSpeaker = null, nFacts = 0, shownFacts = {};
    var turnStart = null, newTurn = true;    // the first message of the current turn (pastAll starts a new one)

    function L(ev, d) {
        var rec = { ev: ev, t: Date.now() - t0 };
        d = d || {};
        for (var k in d) if (d.hasOwnProperty(k)) rec[k] = d[k];
        log.push(rec);
        if (window.Trace) window.Trace.log('chat', rec);
    }
    function plain(html) { var d = document.createElement('div'); d.innerHTML = html; return d.textContent || ''; }
    function esc(text) { var d = document.createElement('div'); d.textContent = text; return d.innerHTML; }
    function field(name, value) { document.getElementById('f-' + name).value = value; }

    /* Where the eye starts (Lin, 29 Oct 2026): the current turn sits at the top of the screen, with the
       earlier turns above it, out of view (scroll up to read them). The guide's new messages appear under it.
       Once the turn is taller than the screen, the newest message is shown in full; a card that is taller
       than the screen (a price list, a long example) is shown from its top, with the line that introduces it.
       The spacer below the conversation makes room for this when the turn is short. Scrolls made here are
       marked for tracker.js, which tags them auto. */
    function follow(instant) {
        if (V.form) return;              // a page of questions (runForm) stays where the participant scrolls it
        setTimeout(function () {
            var last = inner.lastElementChild;
            if (!last) return;
            var H = scroller.clientHeight, m = 12;
            var end = last.offsetTop + last.offsetHeight + (parseFloat(getComputedStyle(scroller).paddingBottom) || 0);
            var anchor = last, prev = last.previousElementSibling;
            // a card is shown with the guide's line just before it (not with an earlier card)
            if (last.classList.contains('wide') && prev && prev.classList.contains('msg') && !prev.classList.contains('wide') &&
                !prev.classList.contains('me') && !prev.classList.contains('past')) anchor = prev;
            var top = (turnStart && turnStart !== inner.firstElementChild) ? turnStart.offsetTop : 0;
            var target = Math.max(0, top - m, Math.min(anchor.offsetTop - m, end - H));
            spacer.style.height = Math.max(0, Math.ceil(target + H - end)) + 'px';
            window.LUCID_autoscroll = Date.now() + 800;
            if (scroller.scrollTo) scroller.scrollTo({ top: target, behavior: instant ? 'auto' : 'smooth' });
            else scroller.scrollTop = target;
        }, 0);
    }
    function mark(el) { if (newTurn) { turnStart = el; newTurn = false; } }

    /* ── messages ── */
    function bubble(html, who, wide, cls) {
        var row = document.createElement('div');
        row.className = 'msg' + (who === 'me' ? ' me' : '') + (wide ? ' wide' : '') + (who !== lastSpeaker ? ' first' : '') +
            (cls ? ' ' + cls : '');
        if (who !== 'me') row.innerHTML = '<div class="avatar">' + G.initial + '</div>';
        var b = document.createElement('div');
        b.className = 'bubble';
        b.innerHTML = html;
        row.appendChild(b);
        inner.appendChild(row);
        mark(row);
        lastSpeaker = who;
        follow();
        return row;
    }
    function sys(text) {
        var d = document.createElement('div');
        d.className = 'sys';
        d.textContent = text;
        inner.appendChild(d);
        mark(d);
        lastSpeaker = null;
        L('sys', { text: text });
        follow();
    }
    /* A new turn: everything before the participant's reply is marked past (it stays as it was: Lin, 30 Nov 2026),
       and the reply starts the new turn at the top of the screen (follow). */
    function pastAll() {
        inner.querySelectorAll('.msg:not(.past), .sys:not(.past)').forEach(function (r) { r.classList.add('past'); });
        newTurn = true;
    }

    /* The guide's messages one at a time (chat.js say()), a line at a time (Lin, 30 Nov 2026: "use the method we
       reveal line by line ... which is faster"; letter by letter from 18 Nov, at Life-year 1-5's pace; P is PACE in
       tasks/__init__.py): a message's bubble fades in, its text starts P.lead ms later and comes a line at a time,
       each line as it wraps on this screen fading in whole over P.line_fade ms; a line starts when the text before it
       would have come at P.cps characters a second (64, twice the 32 letters a second of 18 Nov), and the message
       ends P.edge ms after its text would have ended at that rate; the next comes P.gap ms later. A wide message (a
       card, a table, the photo, a question card) appears whole and ends P.edge ms after it appears. Marked key lines
       get an extra pause (P.emph) when this participant's pause flag is on. done runs P.before_replies ms after the
       last message ends. The bubble has its full size from the start, so nothing below it moves. Where the task's
       V.reveal is 'marked' (Task 2; Lin, 19 Nov 2026: the slow reveal "only ... for selected messages that are deemed
       important and when they are first mentioned"), only an item marked slow (content.py s_slow, the first time it
       is said) comes a line at a time; every other message appears whole, as a card does. An item: { html, id, emph,
       slow, wide, cls (classes for its row: 'card', 'photo'), show (called with the row once it is on the screen) }.
       timing/estimate_timing.py replays this pace. */
    function lineSpans(el) {
        // the text's characters in reading order, each in a span of its own (a run of white space in one), hidden
        var nodes = [], out = [], w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null), n;
        while ((n = w.nextNode())) nodes.push(n);
        nodes.forEach(function (t) {
            if (!/\S/.test(t.nodeValue)) return;     // white space between blocks: nothing to show (and no span in a table)
            var parts = t.nodeValue.match(/\s+|\S/g);
            var frag = document.createDocumentFragment();
            parts.forEach(function (ch) {
                var s = document.createElement('span');
                s.className = 'fc';
                s.textContent = ch;
                s.style.opacity = '0';
                frag.appendChild(s);
                out.push(s);
            });
            t.parentNode.replaceChild(frag, t);
        });
        return out;
    }
    function reveal(b, done) {
        var cs = lineSpans(b), N = cs.length, lines = [], top = null;
        // the lines as the text wraps here, measured with every character in place (hidden, so the layout is final)
        cs.forEach(function (s, i) {
            var t = s.getBoundingClientRect().top;
            if (top === null || Math.abs(t - top) > 6) { lines.push({ first: i, spans: [] }); top = t; }
            lines[lines.length - 1].spans.push(s);
        });
        setTimeout(function () {
            var t0 = Date.now(), k = 0, end = N / P.cps * 1000 + P.edge;
            (function step() {
                var ms = Date.now() - t0;
                for (var j = k; j < lines.length; j++) {
                    var start = lines[j].first / P.cps * 1000;
                    if (ms < start) break;
                    var o = Math.min(1, (ms - start) / P.line_fade);
                    lines[j].spans.forEach(function (x) { x.style.opacity = o >= 1 ? '' : String(o); });
                    if (o >= 1 && j === k) k++;
                }
                if (ms < end) { requestAnimationFrame(step); return; }
                // back to plain text, so the tracker and a screen reader see the message as before
                cs.forEach(function (x) { if (x.parentNode) x.parentNode.replaceChild(document.createTextNode(x.textContent), x); });
                b.normalize();
                done();
            })();
        }, P.lead);
    }
    function say(items, done) {
        var i = 0;
        function next(first) {
            if (i >= items.length) { if (done) setTimeout(done, P.before_replies); return; }
            var it = items[i++];
            if (typeof it === 'string') it = { html: it };
            var paused = !!(it.emph && V.pause);
            setTimeout(function () {
                var row = bubble(it.html, 'guide', it.wide, it.cls);
                L('msg', { id: it.id || '', html: it.html, emph: !!it.emph, paused: paused });
                if (it.show) it.show(row);
                var after = function () { if (i < items.length) setTimeout(next, P.gap); else next(); };
                if (it.wide || (V.reveal === 'marked' && !it.slow)) setTimeout(after, P.edge);
                else reveal(row.querySelector('.bubble'), after);
            }, (first ? P.first_gap : 0) + (paused ? P.emph : 0));
        }
        next(true);
    }
    function lines(arr, prefix) {
        return (arr || []).map(function (h, j) { return { html: h, id: prefix + ':' + j }; });
    }

    /* ── replies: main row and side row ── */
    function clearReplies() { rmain.innerHTML = ''; rside.innerHTML = ''; rmain.className = 'rmain'; }
    function ask(opts, cb, kind) {
        clearReplies();
        var shownAt = Date.now();
        if (opts.some(function (o) { return o.answer; })) rmain.classList.add('answers');
        opts.forEach(function (o) {
            var b = document.createElement('button');
            b.type = 'button';
            b.className = 'reply' + (o.side ? ' side' : '') + (o.answer ? ' answer' : '') + (o.say ? ' say' : '');
            b.innerHTML = o.label;
            b.setAttribute('data-log', String(o.value));
            if (o.disabled) b.disabled = true;
            b.addEventListener('click', function () {
                if (o.onClick) { o.onClick(b); return; }
                clearReplies();
                pastAll();
                bubble(o.label, 'me');
                var rec = { kind: kind || '', value: o.value, label: plain(o.label), rt_ms: Date.now() - shownAt,
                            offered: opts.map(function (x) { return x.value; }) };
                for (var k in (o.log || {})) if (o.log.hasOwnProperty(k)) rec[k] = o.log[k];
                L('reply', rec);
                setTimeout(function () { cb(o.value); }, P.after_click);
            });
            (o.side ? rside : rmain).appendChild(b);
        });
        follow();
        return rmain;
    }
    /* A number typed into an empty box (no default), as on P's pages. */
    function askNumber(cfg, cb, kind) {
        clearReplies();
        var shownAt = Date.now();
        rmain.innerHTML = '<div class="numask"><input type="number" inputmode="decimal" min="' + cfg.min + '" max="' +
            cfg.max + '" step="' + cfg.step + '" aria-label="' + (cfg.label || 'Your answer') + '">' +
            '<span class="unit">' + (cfg.unit || '') + '</span><button type="button" class="reply">Send</button>' +
            '<div class="err"></div></div>';
        var inp = rmain.querySelector('input'), err = rmain.querySelector('.err');
        function send() {
            var raw = inp.value.trim(), v = Number(raw);
            var steps = (v - cfg.min) / cfg.step;
            if (raw === '' || isNaN(v) || v < cfg.min || v > cfg.max || Math.abs(steps - Math.round(steps)) > 1e-9) {
                err.textContent = cfg.error;
                L('number_invalid', { kind: kind || '', raw: raw });
                return;
            }
            clearReplies();
            pastAll();
            bubble(cfg.echo(v), 'me');
            L('number', { kind: kind || '', value: v, rt_ms: Date.now() - shownAt });
            setTimeout(function () { cb(v); }, P.after_click);
        }
        rmain.querySelector('button').addEventListener('click', send);
        inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); send(); } });
        setTimeout(function () { inp.focus(); }, 50);
        follow();
    }

    /* ── a question card (Study 1): the question and its answers in the conversation, Send in the footer ──
       it: { id, q, kind ('choice' | 'number'), options, codes, min, max, row (answers side by side) }.
       A tap picks an answer (and can change it); Send sends it; the card then stays as it was, locked.
       cb(the stored value: the option's code, or the number). Every pick is logged (pick), and the reply with
       the picks it took. */
    function askCard(it, cb, kind) {
        var picked = null, picks = 0, shownAt = null, inp = null, err = null, send = null, card = null;
        var body = it.kind === 'number' ?
            '<div class="numask"><input type="number" inputmode="numeric" min="' + it.min + '" max="' + it.max +
            '" step="1" aria-label="Your answer"><div class="err"></div></div>' :
            it.options.map(function (o, j) {
                return '<button type="button" class="reply answer" data-j="' + j + '" data-log="' + it.codes[j] + '">' + o + '</button>';
            }).join('');
        // a row of short answers (A to D, 0 to 5) stays a row on a phone; worded ones go one under another (chat.css)
        var short = it.kind !== 'number' && it.options.every(function (o) { return plain(o).trim().length <= 3; });
        var html = '<div class="q-text">' + it.q + '</div><div class="q-opts' + (it.row ? ' row' : '') +
            (it.row && short ? ' short' : '') + '">' + body + '</div>';
        clearReplies();
        say([{ html: html, id: 'q:' + it.id, wide: true, cls: 'card qcard', show: wire }], null);
        function wire(row) {
            card = row;
            shownAt = Date.now();
            ask([{ label: 'Send', value: 'send', disabled: true, onClick: done }], null, kind);
            send = rmain.querySelector('button');
            if (it.kind === 'number') {
                inp = card.querySelector('input');
                err = card.querySelector('.err');
                inp.addEventListener('input', function () { send.disabled = inp.value.trim() === ''; err.textContent = ''; });
                inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); done(); } });
                setTimeout(function () { inp.focus({ preventScroll: true }); }, 50);
                return;
            }
            card.querySelectorAll('.q-opts .reply').forEach(function (b) {
                b.addEventListener('click', function () {
                    if (card.classList.contains('locked')) return;
                    var j = Number(b.getAttribute('data-j'));
                    card.querySelectorAll('.q-opts .reply').forEach(function (x) { x.classList.toggle('on', x === b); });
                    picked = j;
                    picks++;
                    send.disabled = false;
                    L('pick', { kind: kind || '', id: it.id, value: it.codes[j], rt_ms: Date.now() - shownAt });
                });
            });
        }
        function done() {
            var value, label;
            if (it.kind === 'number') {
                var raw = inp.value.trim(), v = Number(raw);
                if (raw === '' || isNaN(v) || v < it.min || v > it.max || v !== Math.round(v)) {
                    err.textContent = 'Please enter a whole number from ' + it.min + ' to ' + it.max.toLocaleString('en') + '.';
                    L('number_invalid', { kind: kind || '', id: it.id, raw: raw });
                    return;
                }
                value = v;
                label = String(v);
                inp.disabled = true;
            } else {
                if (picked === null) return;
                value = it.codes[picked];
                label = plain(it.options[picked]);
            }
            card.classList.add('locked');
            card.querySelectorAll('.q-opts .reply').forEach(function (x) { x.disabled = true; });
            clearReplies();
            pastAll();
            L('reply', { kind: kind || '', id: it.id, value: value, label: label, rt_ms: Date.now() - shownAt, picks: picks });
            setTimeout(function () { cb(value); }, P.after_click);
        }
    }

    /* ── a card of several questions (Task 2's sets of three; Lin, 21 Nov 2026): each question with its answers,
       one under another, and one Send in the footer, which stays off until every question has an answer. A pick
       can be changed until Send; the card then stays as it was, locked. Every pick is logged (pick), and the reply
       with every answer and the picks it took. cb(the stored values, in the order of the questions) ── */
    function setCard(list, cb, kind) {
        var vals = list.map(function () { return null; }), picks = 0, shownAt = null, send = null, card = null;
        function complete() { return vals.every(function (v) { return v !== null; }); }
        var html = list.map(function (it, k) {
            return '<div class="q-set" data-k="' + k + '"><div class="q-text">' + it.q + '</div><div class="q-opts">' +
                it.options.map(function (o, j) {
                    return '<button type="button" class="reply answer" data-j="' + j + '" data-log="' + it.codes[j] + '">' + o + '</button>';
                }).join('') + '</div></div>';
        }).join('');
        var ids = list.map(function (it) { return it.id; }).join(',');
        clearReplies();
        say([{ html: html, id: 'q:' + ids, wide: true, cls: 'card qcard setcard', show: wire }], null);
        function wire(row) {
            card = row;
            shownAt = Date.now();
            ask([{ label: 'Send', value: 'send', disabled: true, onClick: done }], null, kind);
            send = rmain.querySelector('button');
            card.querySelectorAll('.q-set').forEach(function (qs) {
                var k = Number(qs.getAttribute('data-k')), it = list[k];
                qs.querySelectorAll('.q-opts .reply').forEach(function (b) {
                    b.addEventListener('click', function () {
                        if (card.classList.contains('locked')) return;
                        var j = Number(b.getAttribute('data-j'));
                        qs.querySelectorAll('.q-opts .reply').forEach(function (x) { x.classList.toggle('on', x === b); });
                        vals[k] = j;
                        picks++;
                        send.disabled = !complete();
                        L('pick', { kind: kind || '', id: it.id, value: it.codes[j], rt_ms: Date.now() - shownAt });
                    });
                });
            });
        }
        function done() {
            if (!complete()) return;
            card.classList.add('locked');
            card.querySelectorAll('.q-opts .reply').forEach(function (x) { x.disabled = true; });
            clearReplies();
            pastAll();
            var values = list.map(function (it, k) { return it.codes[vals[k]]; });
            L('reply', { kind: kind || '', id: ids, value: values, rt_ms: Date.now() - shownAt, picks: picks,
                         label: list.map(function (it, k) { return plain(it.options[vals[k]]); }).join(' · ') });
            setTimeout(function () { cb(values); }, P.after_click);
        }
    }

    /* ── a grid card (Study 1: Task 1's engagement items, the same instrument as their grid on P's page; Lin,
       12 Nov 2026): the items as rows, in the order given, and the scale as columns, in one card. On a phone each
       item's text sits above its row of answers (chat.css). Send in the footer stays off until every row has an
       answer; a pick can be changed until Send. Every pick is logged (pick); the reply holds every answer and the
       picks it took. cb({ field: the stored value }) ── */
    function gridCard(items, scale, cb, kind, lead) {
        var vals = {}, picks = 0, shownAt = null, send = null, card = null;
        function complete() { return items.every(function (it) { return vals.hasOwnProperty(it.field); }); }
        var head = '<div class="g-head" aria-hidden="true"><span class="g-label"></span>' +
            scale.map(function (c) { return '<span>' + c.label + '</span>'; }).join('') + '</div>';
        var rows = items.map(function (it) {
            // form="lucid-grid" (no such form): the radios stay out of the page's form; chat.js stores the answers
            return '<div class="g-row" role="radiogroup" aria-label="' + attr(it.q) + '" data-f="' + it.field + '">' +
                '<div class="g-label">' + it.q + '</div>' + scale.map(function (c) {
                    return '<label class="g-cell"><input type="radio" form="lucid-grid" name="g_' + it.field +
                        '" data-code="' + c.code + '" aria-label="' + attr(c.label) + '"></label>';
                }).join('') + '</div>';
        }).join('');
        function attr(html) { return esc(plain(html)).replace(/"/g, '&quot;'); }
        clearReplies();
        say([{ html: (lead ? '<div class="q-text g-lead">' + lead + '</div>' : '') +
                     '<div class="q-grid" style="--n:' + scale.length + '">' + head + rows + '</div>',
               id: 'grid:' + items.map(function (it) { return it.field; }).join(','),
               wide: true, cls: 'card qcard gridcard', show: wire }], null);
        function wire(row) {
            card = row;
            shownAt = Date.now();
            ask([{ label: 'Send', value: 'send', disabled: true, onClick: done }], null, kind);
            send = rmain.querySelector('button');
            card.querySelectorAll('.g-row input').forEach(function (r) {
                r.addEventListener('change', function () {
                    if (card.classList.contains('locked')) return;
                    var f = r.closest('.g-row').getAttribute('data-f');
                    vals[f] = Number(r.getAttribute('data-code'));
                    picks++;
                    send.disabled = !complete();
                    L('pick', { kind: kind || '', id: f, value: vals[f], rt_ms: Date.now() - shownAt });
                });
            });
        }
        function done() {
            if (!complete()) return;
            card.classList.add('locked');
            card.querySelectorAll('.g-row input').forEach(function (x) { x.disabled = true; });
            clearReplies();
            pastAll();
            var label = items.map(function (it) {
                return plain(scale.filter(function (c) { return Number(c.code) === vals[it.field]; })[0].label);
            }).join(' · ');
            L('reply', { kind: kind || '', id: 'grid', value: vals, label: label, rt_ms: Date.now() - shownAt, picks: picks });
            setTimeout(function () { cb(vals); }, P.after_click);
        }
    }

    /* ── the participant's turns between the guide's messages ──
          A unit is { kind: 'guide', html } (a message from the guide), { kind: 'me', label } (a line of P's text
          in the participant's words; the guide confirms it), { kind: 'back', label } (the key point of the guide's
          line just said, said back; the guide confirms it) or { kind: 'ask', label } (a short question that
          states nothing; the guide goes on). done(true) if the last unit was the participant's line. */
    var nConfirm = 0;
    function mine(u) { return u.kind === 'me' || u.kind === 'back'; }
    function playUnits(units, done) {
        var i = 0;
        function next() {
            var batch = [];
            while (i < units.length && units[i].kind === 'guide') batch.push(units[i++]);
            if (batch.length) say(batch, turn); else turn();
        }
        function turn() {
            if (i >= units.length) { done(units.length > 0 && mine(units[units.length - 1])); return; }
            var u = units[i++], paused = !!(u.emph && V.pause);
            // a key line the participant says gets the same extra pause as when the guide says it
            setTimeout(function () {
                ask([{ label: u.label, value: u.id, say: true, log: mine(u) ? { emph: !!u.emph, paused: paused } : null }],
                    function () {
                        if (!mine(u)) { next(); return; }
                        say([{ html: G.confirm[nConfirm++ % G.confirm.length], id: 'confirm:' + u.id }], next);
                    }, u.kind);
            }, paused ? P.emph : 0);
        }
        next();
    }
    function guideUnits(items) { return items.map(function (it) { it.kind = 'guide'; return it; }); }

    /* ── key facts: side panel (persistent) and cards in the conversation ── */
    function addFacts(list, animate) {
        list.forEach(function (f) {
            if (shownFacts[f]) return;
            shownFacts[f] = true;
            nFacts++;
            var li = document.createElement('li');
            li.className = (animate ? 'new' : '') + (/<(table|div)\b/.test(f) ? ' rich' : '');
            li.innerHTML = f;
            factsList.appendChild(li);
        });
        factsBox.querySelector('.empty').style.display = nFacts ? 'none' : '';
        factsToggle.textContent = V.panel.title + ' (' + nFacts + ')';
    }
    function factsCard(title, list) {
        return '<div class="ex-card facts-card"><div class="ex-title">' + title + '</div><ul>' +
            list.map(function (f) { return '<li>' + f + '</li>'; }).join('') + '</ul></div>';
    }
    /* the panel's button (a narrow screen, where the panel is closed) shows that something was added to it */
    function bump(el) {
        el.classList.remove('bump');
        void el.offsetWidth;
        el.classList.add('bump');
    }

    function submit(extra) {
        L('submit', {});
        var k;
        extra = extra || {};
        for (k in extra) if (extra.hasOwnProperty(k)) field(k, extra[k]);
        field('s_page_log', JSON.stringify(log));
        document.getElementById('form').submit();
    }

    /* ── page design choice (first conversation page of the study) ── */
    function greet(done) {
        if (!V.task_first) { done(); return; }
        if (V.task_line !== false) sys('Task ' + V.n + ': ' + V.title);      // no 'of 2' (Lin, 19 Nov 2026)
        if (!V.first_of_study) { say(lines(R('hello_again'), 'hello_again'), done); return; }
        if (V.role && V.role.opening) {      // the story: the guide's lines and the participant's replies, then the colours
            playUnits(scriptUnits(V.role.opening, 'open'), function () {
                say([{ html: R('first_theme'), id: 'first_theme' }], themes);
            });
            return;
        }
        say(lines(R('first_hello'), 'hello'), function () {
            ask([{ label: SAY.first_ask, value: 'first_ask', say: true }], function () {
                say([{ html: G.first_theme, id: 'first_theme' }], themes);
            }, 'ask');
        });
        /* Three colour buttons and Confirm under them (Lin, 29 Oct 2026): each click tries that colour on the
           whole page; only Confirm makes the choice final. Every try is logged (theme_try). */
        function themes() {
            clearReplies();
            rmain.innerHTML = '<div class="theme-pick"><div class="themes"></div></div>';
            var pick = rmain.firstChild, holder = pick.firstChild, shownAt = Date.now(), chosen = null, tried = [];
            var ok = document.createElement('button');
            ok.type = 'button';
            ok.className = 'reply';
            ok.textContent = 'Confirm';
            ok.disabled = true;
            ok.setAttribute('data-log', 'theme_confirm');
            V.themes.forEach(function (th) {
                var b = document.createElement('button');
                b.type = 'button';
                b.className = 'swatch ' + th.id;
                b.textContent = th.label;
                b.setAttribute('data-log', th.id);
                b.addEventListener('click', function () {
                    V.themes.forEach(function (x) { shell.classList.remove('theme-' + x.id); });
                    shell.classList.add('theme-' + th.id);
                    holder.querySelectorAll('.swatch').forEach(function (s) { s.classList.toggle('on', s === b); });
                    chosen = th;
                    tried.push(th.id);
                    ok.disabled = false;
                    L('theme_try', { theme: th.id, rt_ms: Date.now() - shownAt });
                });
                holder.appendChild(b);
            });
            ok.addEventListener('click', function () {
                if (!chosen) return;
                clearReplies();
                field('s_theme', chosen.id);
                pastAll();
                bubble(chosen.label, 'me');
                L('theme', { theme: chosen.id, rt_ms: Date.now() - shownAt, n_tried: tried.length, tried: tried });
                setTimeout(function () { say(lines(R('after_theme'), 'after_theme'), done); }, P.after_click);
            });
            pick.appendChild(ok);
            follow();
        }
    }

    /* ── mode 'part': one section of the instructions ── */
    function runPart() {
        var S = V.sections, played = V.played.slice(), current = V.current;
        function title(id) { return S[id].s_title || S[id].title; }
        function available() {
            var done = played.concat(current ? [current] : []).concat(V.covered_before);
            return V.stage_sections.filter(function (id) {
                return done.indexOf(id) < 0 && S[id].requires.every(function (r) {
                    return done.indexOf(r) >= 0 || V.stage_sections.indexOf(r) < 0;
                });
            });
        }
        function nExamples(id) { return S[id].beats.reduce(function (n, b) { return n + b.examples.length; }, 0); }

        /* a beat as units: the guide's lines and examples, with the participant's turns from content.py
           (me: says line j in their own words; back: says line j's key point after the guide; ask / ask_ex: a
           question before line j / example j), then the beat's tables (s_cards, Study 1), each after its question */
        function beatUnits(sec, bi, first, replay) {
            var beat = sec.beats[bi], u = [];
            if (first && sec.figure && !sec.s_no_figure) u.push({ kind: 'guide', html: sec.figure, id: sec.id + ':figure', wide: true, cls: 'photo' });
            if (first) sec.s_pre.forEach(function (h, j) { u.push({ kind: 'guide', html: h, id: sec.id + ':pre:' + j }); });
            beat.lines.forEach(function (h, j) {
                var id = sec.id + ':' + bi + ':' + j, emph = beat.emphasis.indexOf(j) >= 0;
                if (beat.ask[j]) u.push({ kind: 'ask', label: beat.ask[j], id: id + ':ask' });
                // the story: these turns in place of P's sentence (an empty list: it is carried elsewhere, or left out)
                if (beat.s_as && beat.s_as[j]) { u = u.concat(scriptUnits(beat.s_as[j], id + ':as')); return; }
                if (beat.me[j]) { u.push({ kind: 'me', label: beat.me[j], id: id, emph: emph }); return; }
                // slow: shown letter by letter where the task marks it (V.reveal 'marked'), the first time only
                u.push({ kind: 'guide', html: h, id: id, emph: emph, slow: !replay && beat.s_slow.indexOf(j) >= 0 });
                if (beat.back[j]) u.push({ kind: 'back', label: beat.back[j], id: id + ':back' });
            });
            u = u.concat(exampleUnits(sec, bi));
            beat.s_cards.forEach(function (c, k) {
                var id = sec.id + ':' + bi + ':card' + k;
                if (c.ask) u.push({ kind: 'ask', label: c.ask, id: id + ':ask' });
                u.push({ kind: 'guide', html: c.html, id: id, wide: true, cls: 'card' });
            });
            return u;
        }
        function exampleUnits(sec, bi) {
            var beat = sec.beats[bi], u = [];
            beat.examples.forEach(function (h, j) {
                var id = sec.id + ':' + bi + ':ex' + j;
                if (beat.ask_ex[j]) u.push({ kind: 'ask', label: beat.ask_ex[j], id: id + ':ask' });
                u.push({ kind: 'guide', html: h, id: id, wide: true });
            });
            return u;
        }
        /* The beats in order; where the section lets the participant choose (s_choice: Task 1's benefits and harms),
           the guide asks which comes first when the pair comes up, and the participant's question before the other
           one ('then') takes the place of "Got it, go on" after the first. A replay (always a part from an earlier page)
           asks again. */
        function playSection(id, done, replay) {
            var sec = S[id], ch = sec.s_choice, bi = 0;
            L(replay ? 'part_again' : 'part_start', { part: id });
            function nextBeat() {
                if (bi >= sec.beats.length) { afterBeats(); return; }
                if (ch && bi === ch.beats[0]) { choose(); return; }
                var b = bi++;
                playBeat(b, b === 0 && !replay, null, nextBeat);
            }
            function choose() {
                var pair = ch.beats;
                function inOrder(order) {
                    bi = Math.max(pair[0], pair[1]) + 1;
                    playBeat(order[0], false, ch.then[pair.indexOf(order[1])], function () {
                        playBeat(order[1], false, null, nextBeat);
                    });
                }
                say([{ html: ch.q, id: id + ':choice' }], function () {
                    ask(pair.map(function (b, n) { return { label: ch.labels[n], value: b }; }), function (b) {
                        L('order', { part: id, first: b });
                        inOrder([b, pair[1 - pair.indexOf(b)]]);
                    }, 'order');
                });
            }
            // a beat that ends with the participant's own line needs no "Got it" after it
            function playBeat(b, first, then, after) {
                var go = sec.beats[b].go;       // the story: the reply after this beat ('' = "Got it, go on"; null = none)
                playUnits(beatUnits(sec, b, first, replay), function (said) {
                    if (said && !then) { after(); return; }
                    if (!then && go === null) { after(); return; }
                    ask([{ label: then || go || SAY.go_on, value: then ? 'then' : 'next', say: !!(then || go) }], after,
                        then ? 'ask' : 'beat');
                });
            }
            function afterBeats() {
                if (replay) { done(); return; }
                var checks = sec.checks.slice(), first = true;
                // the role's check_intro before the task's first practice question only, where the role says so
                // (check_intro_once: Task 2; Lin, 19 Nov 2026: "You also ask too many, may I check something with you?")
                var asked = !!(V.role && V.role.check_intro_once) && played.concat(V.covered_before || []).some(function (p) {
                    return S[p] && S[p].checks.length > 0;
                });
                (function nextCheck() {
                    if (!checks.length) { done(); return; }
                    runCheck(checks.shift(), sec.check_pre, first && !asked, nextCheck);
                    first = false;
                })();
            }
            nextBeat();
        }
        /* pre: what the section's questions are about (a table); it comes again with each question, since the
           earlier turns are blurred. tools/s_script.py keeps these messages in step. */
        function runCheck(id, pre, first, done) {
            var c = V.checks[id], attempt = 0;
            function question(lead, tag) {
                var q = pre ? [{ html: pre, id: 'check_pre:' + id, wide: true }] : [];
                return q.concat([{ html: lead + c.q, id: tag + ':' + id }]);
            }
            say(question(first ? R('check_intro') + ' ' : '', 'check'), ask1);
            function ask1() {
                attempt++;
                ask(c.options.map(function (o, i) { return { label: o, value: i, answer: true }; }), function (i) {
                    var ok = (i === c.correct);
                    L('check', { id: id, attempt: attempt, answer: i, correct: ok });
                    if (ok) { say([{ html: c.right, id: 'check_right:' + id }], done); return; }
                    say([{ html: R('not_quite') + ' ' + c.explain, id: 'check_explain:' + id }]
                        .concat(question(R('try_again') + ' ', 'check_retry')), ask1);
                }, 'check:' + id);
            }
        }
        function showExamples(id, done) {
            var units = [];
            S[id].beats.forEach(function (b, bi) { units = units.concat(exampleUnits(S[id], bi)); });
            L('example_again', { part: id });
            playUnits(units, function () { done(); });
        }
        function sideOptions() {
            var o = [], n = nExamples(current);
            if (n) o.push({ label: n > 1 ? 'Show the examples again' : 'Show the example again', value: 'example:' + current, side: true });
            if (played.length) {
                var prev = played[played.length - 1];
                o.push({ label: S[prev].s_again ? 'Could you go over ' + S[prev].s_again + ' again?' : 'See “' + title(prev) + '” again',
                         value: 'again:' + prev, side: true });
            }
            return o;
        }
        function doSide(v, back) {
            var k = v.split(':')[0], id = v.split(':')[1];
            if (k === 'again') { playSection(id, back, true); return; }
            showExamples(id, back);
        }
        /* the section's key facts: a list (v3) in the conversation and in the panel; a key-facts card (facts_card,
           Study 1's Task 2) in the panel only, not in the conversation (Lin, 12 Nov 2026) */
        function afterSection() {
            // the panel's item for a card: the same string as content.panel_facts
            var sec = S[current], items = sec.facts.concat(sec.facts_card ? ['<h4>' + title(current) + '</h4>' + sec.facts_card] : []);
            L('part_done', { part: current });
            var then = V.last ? endMenu : menuNext;
            if (!items.length) { then(); return; }
            addFacts(items, true);
            if (sec.facts_card) { bump(factsToggle); then(); return; }
            say([{ html: factsCard(G.facts_part, sec.facts), id: 'facts:' + current, wide: true }], then);
        }
        function menuNext() {
            var av = available().slice(0, 3);
            // the story: no line where one part comes next, and its button is the participant's reply that opens it
            var line = story ? (av.length > 1 ? R('menu_choice') : '') : R('menu_next');
            function buttons() {
                ask(av.map(function (id) {
                    return { label: (story && av.length === 1 && S[id].s_open) || title(id), value: 'part:' + id };
                }).concat(sideOptions()), function (v) {
                    if (v.indexOf('part:') === 0) { submit({ s_played: current, s_next: v.split(':')[1] }); return; }
                    doSide(v, menuNext);
                }, 'menu');
            }
            if (line) say([{ html: line, id: 'menu' }], buttons); else setTimeout(buttons, P.before_replies);
        }
        function endMenu() {
            var line = story ? (V.role.all_done || '') : R('all_done');       // the story: a line only where it has one
            function buttons() {
                ask([{ label: (story && V.role.end_label) || V.end_label, value: 'go' }].concat(sideOptions()), function (v) {
                    if (v === 'go') {
                        var outro = V.stage_last_of_task ? lines(V.s_outro, 'outro') : [];
                        if (outro.length) say(outro, function () { submit({ s_played: current, s_next: '' }); });
                        else submit({ s_played: current, s_next: '' });
                        return;
                    }
                    doSide(v, endMenu);
                }, 'end');
            }
            if (line) say([{ html: line, id: 'all_done' }], buttons); else setTimeout(buttons, P.before_replies);
        }
        function start() {
            if (current) { playSection(current, afterSection); return; }
            // the story: where one part can come first, it starts by itself, with no menu
            if (story && available().length === 1) { current = available()[0]; playSection(current, afterSection); return; }
            say([{ html: R(available().length > 1 ? 'menu_first' : 'menu_only'), id: 'menu_first' }], function () {
                ask(available().slice(0, 3).map(function (id) { return { label: title(id), value: 'part:' + id }; }),
                    function (v) { current = v.split(':')[1]; playSection(current, afterSection); }, 'menu');
            });
        }
        greet(function () {
            // a page after the first: where it is (no task title where P shows none: Study 1's Task 1)
            var stage = V.stage_title || (V.task_line === false ? '' : V.title), of = 'section ' + (V.j + 1) + ' of ' + V.n_parts;
            if (!V.task_first) {
                if (story) { start(); return; }       // the story has no divider lines
                if (V.n_parts > 1) sys(stage ? stage + ' · ' + of : of.charAt(0).toUpperCase() + of.slice(1));
                else if (stage) sys(stage);
                start();
                return;
            }
            if (!story && V.n_parts > 1 && V.stage_title) sys(V.stage_title);
            // the task's opening: the role, the participant's question, and the task in one sentence (P's lead);
            // a task whose P has no lead (Study 1) goes straight to the first section
            say(lines(V.s_intro, 'intro'), function () {
                if (!V.lead) { start(); return; }
                ask([{ label: R('ask_lead'), value: 'ask_lead', say: true }], function () {
                    say([{ html: V.lead, id: 'lead' }], start);
                }, 'ask');
            });
        });
    }

    /* ── mode 'questions': the comprehension questions, closed book as in P (the key facts are hidden), or
          open book where P's page shows text above them (V.book: beside the conversation, or in the bar under the
          header on a narrow screen; Lin, 30 Nov 2026: not again in a card at the top). Or a page of questions in S's
          look without the guide (V.form: Task 2; runForm) ── */
    function runQuestions() {
        if (V.form) { runForm(); return; }
        var items = V.items;
        if (!V.book) shell.classList.add('closed-book');
        if (V.intro && !story) sys('Questions about this task');
        var TH = R('q_thanks'), pageEnd = (V.role && V.role.page_end) || 'Continue';
        var pre = (V.role && V.role.q_pre) ? [{ html: V.role.q_pre, id: 'q_pre' }] : [];
        // the story: the line before the questions may be several messages, and differ on a later page
        if (V.intro) [].concat((V.h > 0 && V.role && V.role.q_intro_again) || R('q_intro')).forEach(function (h, k) {
            pre.push({ html: String(h).replace('{n}', String(items.length)), id: 'q_intro' + (k ? ':' + k : '') });
        });
        // the questions n at a time, each set on one card (V.set: Task 2's three; Lin, 21 Nov 2026), or one at a time
        say(pre, function () { if (V.qcards && V.set) nextSet(0); else next(0); });
        function num(i) { return V.numbered ? (V.first + i) + '. ' : ''; }
        /* between two sets, the role's line for the next (q_set_next), or, before a last question alone, q_last
           ("Thank you. Here is the final question.": Lin); after the page's last set, the line before the
           confidence question (q_done), or the thanks */
        function nextSet(i) {
            var chunk = items.slice(i, i + V.set);
            setCard(chunk.map(function (it, k) {
                return { id: it.id, q: num(i + k) + it.q, options: it.options, codes: it.codes };
            }), function (values) {
                chunk.forEach(function (it, k) {
                    field(it.field, values[k]);
                    L('heldout', { id: it.id, answer: values[k] });
                });
                var j = i + chunk.length;
                if (j < items.length) {
                    var last = items.length - j === 1;
                    say([{ html: last ? V.role.q_last : V.role.q_set_next, id: last ? 'q_last' : 'q_set_next' }],
                        function () { nextSet(j); });
                    return;
                }
                if (V.conf) { say([{ html: R('q_done'), id: 'q_done' }], confidence); return; }
                say([{ html: TH[0], id: 'q_ack' }], function () {
                    ask([{ label: pageEnd, value: 'go' }], function () { submit(); });
                });
            }, 'heldout');
        }
        function next(i) {
            if (i >= items.length) {
                if (V.conf) { say([{ html: R('q_done'), id: 'q_done' }], confidence); return; }
                ask([{ label: pageEnd, value: 'go' }], function () { submit(); });
                return;
            }
            var it = items[i], q = num(i) + it.q;
            function answered(v) {
                field(it.field, v);
                L('heldout', { id: it.id, answer: v });
                say([{ html: TH[i % TH.length], id: 'q_ack' }], function () { next(i + 1); });
            }
            if (V.qcards) {
                askCard({ id: it.id, q: q, kind: it.kind, options: it.options, codes: it.codes, min: it.min, max: it.max },
                        answered, 'heldout');
                return;
            }
            say([{ html: q, id: 'q:' + it.id }], function () {
                ask(it.options.map(function (o, j) { return { label: o, value: it.codes[j], answer: true }; }), answered, 'heldout');
            });
        }
        /* the participant's estimate of their own score: the same question as at the end of P's page */
        function confidence() {
            var c = V.conf;
            function answered(v) {
                field(c.field, v);
                L('confidence', { value: v });
                say([{ html: TH[0], id: 'conf_ack' }], function () {
                    ask([{ label: pageEnd, value: 'go' }], function () { submit(); });
                });
            }
            if (V.qcards) {
                askCard({ id: 'conf', q: c.q, kind: 'choice', options: c.options, codes: c.options.map(Number), row: true },
                        answered, 'confidence');
                return;
            }
            say([{ html: c.q, id: 'conf' }], function () {
                ask(c.options.map(function (o, j) { return { label: o, value: j, answer: true }; }), answered, 'confidence');
            });
        }
    }

    /* ── a page of questions in S's look, without the guide (V.form: Task 2's ten; Lin, 30 Nov 2026: "Let's do the
          comprehension questions for the healthcare plan, similar to the static page, on the single page, not one
          by one during the conversation. The conversation is mainly to explain the healthcare plans"): P's pages,
          P's order and numbers, P's words above the questions (the task line, the title, the count line), each
          question a card with its answers, then the confidence question where P's page has it. Closed book, all on
          the page at once. Next, in the footer, stays off until every question has an answer, and an answer can
          change until then, as on P's page. Every pick is logged (pick); Next logs every answer (heldout,
          confidence, then one reply with them all) and sends the page. ── */
    function runForm() {
        shell.classList.add('survey', 'formpage', 'closed-book');
        var list = V.items.map(function (it, i) {
            return { id: it.id, field: it.field, q: (V.numbered ? (V.first + i) + '. ' : '') + it.q, kind: it.kind,
                     options: it.options, codes: it.codes, min: it.min, max: it.max };
        });
        if (V.conf) list.push({ id: 'conf', field: V.conf.field, q: V.conf.q, kind: 'choice', options: V.conf.options,
                                codes: V.conf.options.map(Number), row: true, conf: true });
        var vals = {}, picks = 0, shownAt = Date.now(), nextBtn, need;
        function complete() { return list.every(function (it) { return vals.hasOwnProperty(it.field); }); }
        function update() { nextBtn.disabled = !complete(); need.style.visibility = complete() ? 'hidden' : 'visible'; }
        function card(html, cls) {
            var row = document.createElement('div');
            row.className = 'msg wide card ' + cls;
            row.innerHTML = '<div class="bubble">' + html + '</div>';
            inner.appendChild(row);
            return row;
        }
        card('<div class="card-head">' + (V.task_line !== false ? '<div class="card-eyebrow">Task ' + V.n + ': ' + V.title +
             '</div>' : '') + '<div class="card-title">' + V.form_title + '</div></div>' +
             (V.form_intro || V.count_line ? '<div class="card-body">' + (V.form_intro ? '<p>' + V.form_intro + '</p>' : '') +
              (V.count_line ? '<p>' + V.count_line + '</p>' : '') + '</div>' : ''), 'form-head');
        list.forEach(function (it) {
            var short = it.kind !== 'number' && it.options.every(function (o) { return plain(o).trim().length <= 3; });
            var body = it.kind === 'number' ?
                '<div class="numask"><input type="number" inputmode="numeric" min="' + it.min + '" max="' + it.max +
                '" step="1" aria-label="Your answer"><div class="err"></div></div>' :
                it.options.map(function (o, j) {
                    return '<button type="button" class="reply answer" data-j="' + j + '" data-log="' + it.codes[j] + '">' + o + '</button>';
                }).join('');
            var row = card('<div class="q-text">' + it.q + '</div><div class="q-opts' + (it.row ? ' row' : '') +
                           (it.row && short ? ' short' : '') + '">' + body + '</div>', 'qcard formq');
            row.setAttribute('data-f', it.field);
            if (it.kind === 'number') {
                var inp = row.querySelector('input');
                inp.addEventListener('input', function () {
                    var raw = inp.value.trim(), v = Number(raw);
                    if (raw !== '' && !isNaN(v) && v >= it.min && v <= it.max && v === Math.round(v)) vals[it.field] = v;
                    else delete vals[it.field];
                    update();
                });
                return;
            }
            row.querySelectorAll('.q-opts .reply').forEach(function (b) {
                b.addEventListener('click', function () {
                    var j = Number(b.getAttribute('data-j'));
                    row.querySelectorAll('.q-opts .reply').forEach(function (x) { x.classList.toggle('on', x === b); });
                    vals[it.field] = it.codes[j];
                    picks++;
                    L('pick', { kind: it.conf ? 'confidence' : 'heldout', id: it.id, value: it.codes[j], rt_ms: Date.now() - shownAt });
                    update();
                });
            });
        });
        clearReplies();
        nextBtn = document.createElement('button');
        nextBtn.type = 'button';
        nextBtn.className = 'reply';
        nextBtn.textContent = 'Next';
        nextBtn.setAttribute('data-log', 'send');
        nextBtn.addEventListener('click', done);
        rmain.appendChild(nextBtn);
        need = document.createElement('div');
        need.className = 'need';
        need.textContent = 'Please answer every question on this page.';
        rside.appendChild(need);
        update();
        scroller.scrollTop = 0;
        function done() {
            if (!complete()) return;
            list.forEach(function (it) {
                field(it.field, vals[it.field]);
                if (it.conf) L('confidence', { value: vals[it.field] });
                else L('heldout', { id: it.id, answer: vals[it.field] });
            });
            L('reply', { kind: 'heldout', id: list.map(function (it) { return it.id; }).join(','), picks: picks,
                         value: list.map(function (it) { return vals[it.field]; }), rt_ms: Date.now() - shownAt });
            nextBtn.disabled = true;
            submit();
        }
    }

    /* ── mode 'ask' (Study 1): P's lead one sentence per message, with the participant's turns (s_me, s_ask), P's
          table, then each item as a question card, in P's order; or, where P shows the items as one grid (Task 1's
          engagement items, in the order drawn for this participant), one grid card (V.grid) ── */
    function runAsk() {
        shell.classList.add('closed-book');
        var TH = R('q_thanks'), i = 0;
        // a page in another style, without the guide, like a survey after a call (Lin, 12 Nov 2026): the lead is in the card
        if (V.survey) { shell.classList.add('survey'); grid(); return; }
        if (V.sys_line && !story) sys(V.sys_line);
        var lb = V.lead_beat, units = scriptUnits((V.s_pre || []).map(function (h) { return { c: h }; }), 'ask_pre');
        lb.lines.forEach(function (h, j) {
            if (lb.ask[j]) units.push({ kind: 'ask', label: lb.ask[j], id: 'lead:' + j + ':ask' });
            units.push(lb.me[j] ? { kind: 'me', label: lb.me[j], id: 'lead:' + j } : { kind: 'guide', html: h, id: 'lead:' + j });
        });
        if (V.table) units.push({ kind: 'guide', html: V.table, id: 'table', wide: true, cls: 'card table-card' });
        playUnits(units, function () { if (V.grid) grid(); else next(); });
        function grid() {
            gridCard(V.items, V.scale, function (vals) {
                V.items.forEach(function (it) {
                    field(it.field, vals[it.field]);
                    L('ask_item', { field: it.field, answer: vals[it.field] });
                });
                if (V.survey) { submit(); return; }
                say([{ html: TH[0], id: 'ask_ack' }], function () { i = V.items.length; next(); });
            }, 'ask_item', V.survey ? V.lead_text : '');
        }
        function next() {
            if (i >= V.items.length) {
                // the story: the guide's lines after the last answer, and the reply that ends the page
                var end = function () { ask([{ label: V.s_end || 'Continue', value: 'go' }], function () { submit(); }); };
                if (V.s_done && V.s_done.length) say(lines(V.s_done, 'ask_done'), end); else end();
                return;
            }
            var it = V.items[i];
            askCard({ id: it.field, q: it.q, kind: 'choice', options: it.options, codes: it.codes, row: V.horizontal },
                    function (v) {
                        field(it.field, v);
                        L('ask_item', { field: it.field, answer: v });
                        say([{ html: V.s_ack || TH[i % TH.length], id: 'ask_ack' }], function () { i++; next(); });
                    }, 'ask_item');
        }
    }

    /* ── mode 'bdm' ── */
    function runBdm() {
        sys('Your decisions');
        var r = 1;
        (function round() {
            if (r > V.rounds) {
                say([{ html: R('d_done'), id: 'd_done' }], function () { ask([{ label: 'See your result', value: 'go' }], function () { submit(); }); });
                return;
            }
            sys('Round ' + r + ' of ' + V.rounds);
            var opening = r === 1 ? roleLines('d_intro', 'd_intro') : [];
            say(opening.concat(lines(V.lines, 'bdm')), function () {
                askNumber({ min: 0, max: V.max, step: V.step, unit: V.unit_word, label: 'Your selling price',
                            error: V.error, echo: function (v) { return 'My selling price: ' + V.fmt.replace('{v}', V.unit === 'GBP' ? v.toFixed(2) : v); } },
                    function (v) { field('bdm_in' + r, v); r++; round(); }, 'bdm');
            });
        })();
    }

    /* ── mode 'mir': one part (block) of tables, each with what P's page for it says (Oprea 2024) ── */
    function listCard(it) {
        var rows = '';
        it.rows.forEach(function (r, j) {
            rows += '<tr data-j="' + j + '"><td class="n">' + (j + 1) + '</td>' +
                '<td><button type="button" class="a">' + r.a + '</button></td><td class="gap"></td>' +
                '<td><button type="button" class="b"><span>' + r.b1 + '</span><span>' + r.b2 + '</span></button></td></tr>';
        });
        return '<div class="mir-initial">' + V.initial_label + ' ' + it.initial + '</div><ul class="mir-notes"><li>' + V.ask +
            '</li><li>' + V.count + '</li><li>' + V.rule + '</li></ul><table class="pl"><thead><tr><th></th><th>Set A</th><th></th>' +
            '<th>Set B</th></tr><tr><th>Row</th><th>100 boxes</th><th></th><th class="two"><span>' + it.n1 + ' boxes</span><span>' +
            it.n2 + ' boxes</span></th></tr></thead><tbody>' + rows + '</tbody></table><div class="sets-note">' + V.note + '</div>';
    }
    function runMir() {
        sys('Part ' + (V.block + 1) + ' of 2: your decisions');
        var detail = [], i = 0;
        say(roleLines('d_intro', 'd_intro'), function () {
            ask([{ label: SAY.first_table, value: 'first_table', say: true }], item, 'ask');
        });
        function item() {
            if (i >= V.items.length) {
                field('mir_block', JSON.stringify(detail));
                say([{ html: R('d_done'), id: 'd_done' }], function () {
                    ask([{ label: V.last_block ? 'See your result' : 'Continue', value: 'go' }], function () { submit(); });
                });
                return;
            }
            var it = V.items[i];
            say([{ html: 'Table ' + (it.pos + 1) + ' of ' + V.n_total + '.', id: 'table:' + it.pos }], function () {
                var cardHtml = listCard(it), card = bubble(cardHtml, 'guide', true);
                L('list', { id: 'table_card:' + it.pos, html: cardHtml });
                var shownAt = Date.now(), sw;
                var confirm = ask([{ label: 'Confirm', value: 'confirm', disabled: true, onClick: function () {
                    var s = sw.get();
                    if (s === null) return;
                    sw.lock();
                    clearReplies();
                    pastAll();
                    var echo = s === 0 ? 'Set B in every row' : (s === V.n_rows ? 'Set A in every row' :
                        'I switch to Set B at row ' + (s + 1));
                    bubble(echo, 'me');
                    detail.push({ pos: it.pos, s: s, dt_ms: Date.now() - shownAt, clicks: sw.clicks() });
                    L('mir', { pos: it.pos, s: s });
                    i++;
                    setTimeout(item, P.after_click);
                } }], null, 'mir');
                sw = window.LUCID.switchList(card.querySelector('table.pl'), function () {
                    confirm.querySelector('button').disabled = false;
                });
            });
        }
    }

    /* ── mode 'pgg' ── */
    function tokens(n) { return n + (Number(n) === 1 ? ' token' : ' tokens'); }
    function runPgg() {
        sys('Your decisions');
        var table = {};
        say(roleLines('d_intro', 'd_intro').concat(lines(V.first_lines, 'first')), function () {
            askNumber({ min: 0, max: V.endow, step: 1, unit: 'tokens', label: 'Your contribution', error: V.error,
                        echo: function (v) { return 'I put in ' + tokens(v); } },
                function (v) { field('pgg_contrib', v); say(lines(V.table_lines, 'table'), function () { row(0); }); }, 'pgg_contrib');
        });
        function row(k) {
            if (k >= V.levels.length) { review(); return; }
            var x = V.levels[k];
            say([{ html: V.row_label.replace('{x} tokens', tokens(x)), id: 'row:' + x }], function () {
                askNumber({ min: 0, max: V.endow, step: 1, unit: 'tokens', label: 'Row for ' + x, error: V.error,
                            echo: function (v) { return 'I put in ' + tokens(v); } },
                    function (v) { table[x] = v; row(k + 1); }, 'pgg_row');
            });
        }
        function review() {
            var body = V.levels.map(function (x) { return '<tr><td>' + x + '</td><td><b>' + table[x] + '</b></td></tr>'; }).join('');
            say([{ html: 'Here is your table.', id: 'review' },
                 { html: '<table class="ctab"><thead><tr><th>' + V.table_head + '</th><th>You put in</th></tr>' +
                         '</thead><tbody>' + body + '</tbody></table>', id: 'review_table', wide: true }], function () {
                ask([{ label: 'Yes, this is my table', value: 'ok' }, { label: 'Fill in the table again', value: 'redo', side: true }],
                    function (v) {
                        if (v === 'redo') { table = {}; L('pgg_redo', {}); say([{ html: 'Then let\'s go through it again.', id: 'redo' }], function () { row(0); }); return; }
                        field('pgg_table', JSON.stringify(table));
                        say([{ html: R('d_done'), id: 'd_done' }], function () { ask([{ label: 'See your result', value: 'go' }], function () { submit(); }); });
                    }, 'pgg_review');
            });
        }
    }

    /* ── mode 'result' ── */
    /* n of the guide's messages in runs of at most three, as even as possible (tools/s_script.py chunk_sizes) */
    function chunkSizes(n) {
        var c = Math.ceil(n / 3), base = Math.floor(n / c), extra = n % c, out = [];
        for (var k = 0; k < c; k++) out.push(base + (k < extra ? 1 : 0));
        return out;
    }
    function runResult() {
        sys('Your result');
        var items = guideUnits([{ html: R('r_intro'), id: 'r_intro' }].concat(V.lines.map(function (h, j) {
            return { html: h, id: 'r:' + j, wide: h.indexOf('<table') >= 0 };
        })));
        // the participant's questions (V.r_asks) split the result into runs of at most three messages
        var units = [], at = 0;
        chunkSizes(items.length).forEach(function (n, c) {
            if (c > 0) units.push({ kind: 'ask', label: V.r_asks[c - 1] || SAY.go_on, id: 'r_ask:' + c });
            units = units.concat(items.slice(at, at + n));
            at += n;
        });
        playUnits(units, function () {
            ask([{ label: V.last ? 'Continue' : 'Continue to the next task', value: 'go' }], function () { submit(); });
        });
    }

    /* ── the panel beside the conversation: the key facts (V.panel.kind 'facts'), the text P's page shows above
          its questions (open book, 'book': always open on a wide screen; on a narrow one, a bar under the header
          with a tab for each paragraph), or none (V.panel null) ── */
    function setUpPanel() {
        var pn = V.panel;
        if (!pn) { shell.classList.add('no-panel'); return; }
        factsBox.querySelector('h3').textContent = pn.title;
        if (pn.kind !== 'book') {
            if (pn.empty) factsBox.querySelector('.empty').textContent = pn.empty;
            addFacts(V.facts_before || [], false);
            return;
        }
        shell.classList.add('open-book');
        factsBox.classList.add('book');
        factsBox.innerHTML = '<h3>' + esc(pn.title) + '</h3>' + pn.tabs.map(function (t) { return t.html; }).join('');
        var bar = document.createElement('div');
        bar.className = 'bookbar';
        bar.innerHTML = '<div class="bb-row"><span class="bb-label">' + esc(pn.title) + '</span>' +
            pn.tabs.map(function (t, j) { return '<button type="button" class="bb-tab" data-j="' + j + '">' + esc(t.label) + '</button>'; }).join('') +
            '</div><div class="bb-pane"></div>';
        var cs = shell.querySelector('.chat-shell');
        cs.insertBefore(bar, cs.querySelector('.chat-body'));
        var pane = bar.querySelector('.bb-pane'), openJ = null;
        bar.querySelectorAll('.bb-tab').forEach(function (b) {
            b.addEventListener('click', function () {
                var j = Number(b.getAttribute('data-j'));
                openJ = openJ === j ? null : j;
                bar.classList.toggle('open', openJ !== null);
                bar.querySelectorAll('.bb-tab').forEach(function (x) { x.classList.toggle('on', Number(x.getAttribute('data-j')) === openJ); });
                pane.innerHTML = openJ === null ? '' : pn.tabs[j].html;
                L('book_tab', { tab: j, open: openJ !== null });
                follow(true);
            });
        });
    }

    document.documentElement.classList.add('chat-page');
    document.addEventListener('DOMContentLoaded', function () {
        shell = document.querySelector('.lucid');
        if (V.qcards) shell.classList.add('study1');
        inner = document.getElementById('chat-inner');
        scroller = document.getElementById('chat-scroll');
        spacer = document.createElement('div');
        spacer.className = 'chat-spacer';
        scroller.appendChild(spacer);
        window.addEventListener('resize', function () { follow(true); });
        rmain = document.getElementById('rmain');
        rside = document.getElementById('rside');
        factsBox = document.getElementById('facts');
        factsList = document.getElementById('facts-list');
        factsToggle = document.getElementById('facts-toggle');
        setUpPanel();
        // a panel beside the conversation, which the closed-book pages do not have: the shell is wider by it (chat.css
        // .side), so that the bars line up with the content (Lin, 12 Nov 2026)
        shell.classList.toggle('side', !!V.panel && V.mode !== 'ask' && !(V.mode === 'questions' && !V.book));
        factsToggle.addEventListener('click', function () {
            var open = !factsBox.classList.contains('open');
            factsBox.classList.toggle('open', open);
            L('facts_panel', { open: open });
        });
        // earlier turns are not blurred (Lin, 30 Nov 2026), so there is nothing to open: s_n_peek stays 0
        L('start', { mode: V.mode, task: V.task, pause: !!V.pause, theme: V.theme });
        // A new page continues the conversation: it opens with the reply that ended the previous page.
        if (V.prev_reply && !(V.mode === 'part' && V.task_first) && !V.survey && !V.form) bubble(esc(V.prev_reply), 'me');
        ({ part: runPart, questions: runQuestions, ask: runAsk, bdm: runBdm, mir: runMir, pgg: runPgg, result: runResult })[V.mode]();
    });
})();
