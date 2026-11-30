/*
 * widgets.js — shared screen elements.
 *   LUCID.switchList(table, onChange)
 *                             a decision table with single switching (Oprea's rule): a click on a row sets
 *                             the switch; a click on Set A takes Set A down to that row and Set B below it,
 *                             a click on Set B takes Set B from that row down and Set A above it. Nothing is
 *                             chosen until the first click. Used by P (radio table) and S (buttons in the
 *                             conversation).
 *   LUCID.setField(name, v)   set (or create) a hidden input in #form
 *   .pg-note (tasks/_note.html): Enter in it does nothing, so it never sends the page
 */
(function () {
    'use strict';

    /* rows: <tr data-j="0.."> with an A control (.a) and a B control (.b). s = number of rows
       taking Set A. */
    function switchList(table, onChange) {
        var rows = table.querySelectorAll('tr[data-j]'), s = null, clicks = 0;
        function paint() {
            rows.forEach(function (tr, j) {
                var a = j < s, on = s !== null;
                tr.classList.toggle('sel-a', on && a);
                tr.classList.toggle('sel-b', on && !a);
                var ra = tr.querySelector('input.a'), rb = tr.querySelector('input.b');
                if (ra) ra.checked = on && a;
                if (rb) rb.checked = on && !a;
                var ba = tr.querySelector('button.a'), bb = tr.querySelector('button.b');
                if (ba) ba.classList.toggle('on', on && a);
                if (bb) bb.classList.toggle('on', on && !a);
            });
        }
        table.addEventListener('click', function (e) {
            if (table.classList.contains('done')) return;
            var el = e.target.closest('.a, .b');
            if (!el) return;
            var tr = el.closest('tr[data-j]');
            var j = parseInt(tr.getAttribute('data-j'), 10);
            s = el.classList.contains('a') ? j + 1 : j;
            clicks++;
            paint();
            if (window.Trace) window.Trace.log('pl_click', { row: j, side: el.classList.contains('a') ? 'A' : 'B', s: s });
            if (onChange) onChange(s, clicks);
        });
        return { get: function () { return s; }, clicks: function () { return clicks; },
                 lock: function () { table.classList.add('done'); } };
    }

    function setField(name, value) {
        var form = document.getElementById('form');
        var inp = form.querySelector('input[name="' + name + '"]');
        if (!inp) { inp = document.createElement('input'); inp.type = 'hidden'; inp.name = name; form.appendChild(inp); }
        inp.value = value;
    }

    document.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && e.target && e.target.closest && e.target.closest('.pg-note')) e.preventDefault();
    }, true);

    window.LUCID = { switchList: switchList, setField: setField };
})();
