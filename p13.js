/* p13 — بطاقة مستقلة تعرض ترتيب الباور اللي مكتوب في الملف نفسه.
   دليل فقط: مش بتغيّر ترتيب مراحل القياس، ومش بتحكم على أي قراءة.
   كل خطوة بتيجي بنصها من صفحة معيّنة، ولو مفيش ترتيب مكتوب مفيش أي ترتيب بديل. */
(function () {
  "use strict";
  var X = window.__APPX || (window.__APPX = {});
  var $ = function (id) { return document.getElementById(id); };
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  function el(tag, cls, txt) {
    var d = document.createElement(tag);
    if (cls) d.className = cls;
    if (txt != null) d.textContent = txt;
    return d;
  }

  var KIND = { numbered: 'قائمة مرقّمة', table: 'جدول', arrow: 'سلسلة أسهم', prose: 'جملة في نص الملف' };
  var CONF = { high: 'ثقة عالية', medium: 'ثقة متوسطة', low: 'ثقة منخفضة' };
  var WHY = {
    'no-sequence-section': 'مفيش قسم تسلسل باور مكتوب في صفحات الملف.',
    'sequence-mentioned-but-not-stated': 'كلمة التسلسل مذكورة، بس الترتيب نفسه مش مكتوب.',
    'heading-without-ordered-steps': 'فيه عنوان تسلسل، بس مفيش خطوات مرتّبة تحته.',
    'steps-are-not-power-steps': 'فيه قايمة مرقّمة تحت العنوان، بس مش خطوات باور — مش هتتعرض كتسلسل.',
    'section-is-another-board': 'قسم التسلسل اللي في الملف مكتوب لرقم بوردة تاني، فمش هيتعرض على البوردة دي.'
  };

  function fileIds() {
    var S = X.S || {};
    var typed = ($('boardModelIn') && $('boardModelIn').value) || '';
    var raw = [S.pdfName || '', S.bvName || '', typed].join(' ');
    return window.SEQ.boardIdsIn(raw);
  }

  function clear() {
    var h = $('seqcard');
    if (h) { h.hidden = true; h.innerHTML = ''; }
  }

  function searchLink(bid) {
    var box = el('div');
    box.style.cssText = 'margin-top:8px';
    var a = el('a', null, 'بحث يدوي: ' + bid + ' power sequence');
    a.href = 'https://www.google.com/search?q=' + encodeURIComponent(bid + ' power sequence');
    a.target = '_blank'; a.rel = 'noreferrer';
    a.style.cssText = 'display:inline-block;padding:5px 10px;border-radius:7px;border:1px solid var(--brand);background:#141a21;color:var(--brand2);font-size:12px;font-weight:600;text-decoration:none';
    box.appendChild(a);
    box.appendChild(el('div', 'muted', 'ده بحث في تاب جديد باسم رقم البوردة بس — مش نتيجة جاية من الأداة، وأي نتيجة لازم تتأكد منها بنفسك.'));
    return box;
  }

  function render() {
    var S = X.S || {};
    var host = $('seqcard');
    if (!host) return;
    if (!S.pages || !S.pages.length) { clear(); return; }
    var seq;
    try { seq = window.SEQ.scanPages(S.pages, { fileBoardIds: fileIds() }); }
    catch (e) { clear(); return; }

    host.innerHTML = '';
    host.hidden = false;

    var head = el('div');
    head.style.cssText = 'display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:2px';
    head.appendChild(el('b', null, 'مقتطف ترتيب من نص الملف'));
    var tag = el('span', 'tag', 'من نص الصفحات · محلي · بدون إنترنت');
    tag.style.cssText = 'font-size:11.5px';
    head.appendChild(tag);
    host.appendChild(head);
    host.appendChild(el('div', 'muted', 'نص مستخرج من صفحات الملف زي ما هو — مش تسلسل رسمي معتمد.'));

    if (!seq.found) {
      var bad = el('div', 'warnbox');
      bad.appendChild(el('div', null, 'مفيش ترتيب باور مكتوب في الملف.'));
      bad.appendChild(el('div', 'muted', WHY[seq.refused] || 'الملف مش بيعرض ترتيب خطوات.'));
      bad.appendChild(el('div', 'muted', 'مفيش أي ترتيب بديل متولّد من الأداة.'));
      host.appendChild(bad);
      var ids = fileIds();
      /* the power card already carries the same manual search link when it can
         read a board id — do not show it twice on one screen */
      var dup = document.querySelector('#powercard a[href*="google.com/search"]');
      if (ids.length && !dup) host.appendChild(searchLink(ids[0]));
      else if (ids.length && dup) host.appendChild(el('div', 'muted', 'البحث اليدوي موجود في كارت تسلسل الباور — مش نتيجة من الأداة.'));
      return;
    }

    var note = el('div');
    note.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;margin:8px 0 4px';
    var kb = el('span', 'tag', KIND[seq.kind] || seq.kind);
    var cb = el('span', 'tag', CONF[seq.confidence] || seq.confidence);
    var pb = el('span', 'tag', 'صفحة ' + seq.anchor.page);
    [kb, cb, pb].forEach(function (b) { b.style.fontSize = '11.5px'; note.appendChild(b); });
    host.appendChild(note);

    var ids2 = fileIds();
    var idLine = el('div', 'muted');
    if (seq.sectionIds && seq.sectionIds.length && ids2.length) {
      idLine.textContent = 'نفس رقم البوردة: ' + seq.sectionIds[0] + ' — الرقم من اسم الملف ومن نص القسم.';
    } else if (ids2.length) {
      idLine.textContent = 'رقم البوردة (' + ids2[0] + ') من اسم الملف، بس القسم نفسه مش مكتوب فيه رقم — الهوية والمراجعة مش متأكدين.';
    } else {
      idLine.textContent = 'مفيش رقم بوردة في اسم الملف — الهوية والمراجعة مش متأكدين.';
    }
    host.appendChild(idLine);

    var incomplete = !!(seq.truncated || (seq.gaps && seq.gaps.length) || seq.confidence === 'low');
    if (incomplete) {
      var w = el('div', 'warnbox');
      var why = [];
      if (seq.gaps && seq.gaps.length) why.push('الترقيم فيه فجوة بعد الخطوة ' + seq.gaps[0].after);
      if (seq.truncated) why.push('القايمة اتقطعت (قايمة تانية بدأت في نفس الصفحة)');
      if (seq.confidence === 'low') why.push('الترتيب مش متأكد');
      if (seq.looksLikeChecklist) why.push('الخطوات مكتوبة كتعليمات قياس (Measure/Check)، مش ترتيب تشغيل');
      w.textContent = 'الترتيب ناقص أو مش متأكد: ' + why.join(' · ') + '. ده مش التسلسل الرسمي للبوردة.';
      host.appendChild(w);
    }

    var tb = el('table');
    tb.innerHTML = '<thead><tr><th>#</th><th>الخطوة — نص الملف</th><th>النت</th><th>صفحة</th></tr></thead>';
    var tbody = el('tbody');
    seq.steps.forEach(function (s) {
      var tr = el('tr');
      tr.appendChild(el('td', null, String(s.n)));
      var tdTxt = el('td');
      tdTxt.setAttribute('dir', 'ltr');
      tdTxt.style.cssText = 'text-align:left;unicode-bidi:isolate;font-size:12.5px';
      tdTxt.textContent = s.text;
      tr.appendChild(tdTxt);
      var tdNet = el('td', 'mono');
      tdNet.style.fontSize = '11.5px';
      tdNet.textContent = (s.nets || []).join(' ') || '—';
      tr.appendChild(tdNet);
      tr.appendChild(el('td', null, String(s.page)));
      tbody.appendChild(tr);
    });
    tb.appendChild(tbody);
    host.appendChild(tb);

    host.appendChild(el('div', 'muted', 'ده نص الملف زي ما هو، وكل خطوة جنبها صفحتها. الكارت مش بيغيّر ترتيب مراحل القياس، ومش بيحكم على أي قراءة، ومش بيعتبر الترتيب ده تسلسل رسمي معتمد.'));
  }

  /* the typed board model can confirm identity after the file is already loaded */
  document.addEventListener('input', function (e) {
    if (e.target && e.target.id === 'boardModelIn') render();
  });

  window.SEQCARD = { render: render, clear: clear };
})();
