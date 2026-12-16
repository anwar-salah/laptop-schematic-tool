(function(){
  "use strict";
  var X = window.__APPX || (window.__APPX = {});
  if (!X.__call) X.__call = function(n, a){ var f = X[n]; if (typeof f !== "function") throw new Error("module missing: " + n); return f.apply(null, a); };
  var $ = X.$;
  var S = X.S;
  var SKIP = X.SKIP;
  var UNDO = X.UNDO;
  var applyBench = X.applyBench;
  var ciNet = X.ciNet;
  var doSearch = X.doSearch;
  var el = X.el;
  var esc = X.esc;
  var hi = X.hi;
  var isolationPoint = X.isolationPoint;
  var loadBv = X.loadBv;
  var loadPdf = X.loadPdf;
  var mm = X.mm;
  var msg = X.msg;
  var pKey = X.pKey;
  var renderAiCard = X.renderAiCard;
  var renderBoardCard = X.renderBoardCard;
  var renderModelOnlyRows = X.renderModelOnlyRows;
  var renderPowerCard = X.renderPowerCard;
  var setAiOut = X.setAiOut;
  var setStatus = X.setStatus;
  var toggleBench = X.toggleBench;
  function buildBrief(question){
    var L = [];
    var typedModel = ($('boardModelIn') && $('boardModelIn').value.trim()) || '';
    L.push('موجز بورد لابتوب — ' + (S.pdfName || (S.bvName ? 'بوردفيو بدون مخطط' : (typedModel || 'بدون ملفات'))));
    if (typedModel) L.push('موديل مكتوب: ' + typedModel);
    if (!S.pages.length && !S.bv) L.push('ملاحظة: مفيش ملفات محمّلة — الموجز ده من غير قراءة أي ملف.');
    if (S.bvName) L.push('بوردفيو: ' + S.bvName + ' (' + S.bv.count.comps + ' مكوّن، ' + S.bv.count.nets + ' نت' + (S.bv.hasCoords ? '' : '، بدون إحداثيات') + ')');
    if (S.pages.length) L.push('صفحات المخطط المفهرسة: ' + S.pages.length);

    if (S.bv){
      var rails = Object.keys(S.bv.nets).filter(function(n){ return n.charAt(0) === '+'; })
        .sort(function(a,b){ return S.bv.nets[b].length - S.bv.nets[a].length; }).slice(0,10);
      if (rails.length) L.push('أهم النتس: ' + rails.join(', '));
    }

    var pageLines = {};
    S.pages.forEach(function(pg){ pageLines[pg.p] = pg.t.split('\n').filter(function(x){ return !!x; }); });
    var inf = window.POWER.infer(S.bv, pageLines);
    if (inf.stages.length){
      L.push('');
      L.push('مراحل مستنتجة من أطراف التشغيل (EN/VR_ON) — مش مؤكد:');
      inf.stages.slice(0,8).forEach(function(st, i){
        L.push(' ' + (i+1) + ') ' + st.ic + ' — طرف ' + (st.enable||'؟') + ' → ' + (st.out||'؟') + (st.page ? ' (ص ' + st.page + ')' : ''));
      });
    }
    if (inf.signals.length){
      L.push('إشارات ظهرت: ' + inf.signals.slice(0,8).map(function(s2){ return s2.name; }).join(', '));
    }

    var q = S.current || '';
    if (q){
      L.push('');
      L.push('الشيء اللي بصيت عليه دلوقتي: ' + q);
      var c = S.bv && S.bv.comp[q.toUpperCase()];
      if (c){
        var pins = Object.keys(c.n || {}).length;
        L.push('  مكوّن: ' + (c.v || 'بدون قيمة') + ' — ' + (c.p || 'باكدج غير معروف') + ' — ' + pins + ' رجل — وجه ' + (c.l === 'T' ? 'TOP' : 'BOTTOM')
          + (S.bv.hasCoords ? ' — X ' + mm(c.x) + ' / Y ' + mm(c.y) + ' mm' : ''));
        var nets = [];
        Object.keys(S.bv.nets).forEach(function(net){
          S.bv.nets[net].forEach(function(nd){ if (nd[0] === q.toUpperCase()) nets.push(net + ':' + nd[1]); });
        });
        if (nets.length) L.push('  نتسه: ' + nets.slice(0,10).join(', '));
      } else if (S.bv && ciNet(q)){
        var a = window.BVLib.analyse(S.bv, S.pinNet, q);
        var mp = window.BVLib.measurePoint(S.bv, q);
        L.push('  نت: ' + a.nodes.length + ' رجل — توالي ' + a.series.length + ' — مكثفات أرضي ' + a.caps.length + ' — أحمال IC ' + a.loads.length);
        if (mp) L.push('  نقطة قياس: ' + (mp.kind === 'testpoint' ? ('test point ' + mp.name) : (mp.ref + ':' + mp.pin)) + (mp.x != null ? (' — X ' + mp.x + ' / Y ' + mp.y + ' mm ' + (mp.side === 'T' ? 'TOP' : 'BOTTOM')) : ''));
      }
      var pagesHit = [];
      S.pages.forEach(function(pg){ if (window.hasToken(pg.t, q)) pagesHit.push(pg.p); });
      if (pagesHit.length) L.push('  صفحات المخطط: ' + pagesHit.slice(0,8).join(', '));
    }

    var ms = window.MEAS.items();
    if (ms.length){
      L.push('');
      L.push('قياسات سجّلتها:');
      ms.slice(0,10).forEach(function(it){
        var v = parseFloat(String(it.value).replace(',', '.'));
        var ok = (it.lo != null && !isNaN(v)) ? ((v >= it.lo && v <= it.hi) ? 'داخل المدى' : 'خارج المدى') : '';
        L.push('  ' + (it.ref || it.net) + ' ' + (it.net ? '[' + it.net + '] ' : '') + (it.value || '—') + ' ' + it.unit
          + (it.lo != null ? ' (المتوقع ' + it.lo + '-' + it.hi + ')' : '') + (ok ? ' → ' + ok : ''));
      });
    }

    L.push('');
    L.push('سؤالي: ' + (question || '—'));
    return L.join('\n');
  }

  function copyBrief(question){
    var text = buildBrief(question);
    function fallback(){
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;left:10px;bottom:10px;width:520px;height:220px;z-index:99';
      document.body.appendChild(ta); ta.focus(); ta.select();
      setAiOut('انسخ النص الظاهر تحت (Ctrl+C) والصقه في المحادثة.\n\n' + text);
    }
    if (navigator.clipboard && navigator.clipboard.writeText){
      navigator.clipboard.writeText(text).then(function(){
        setAiOut('تم نسخ الموجز (' + text.length + ' حرف). الصقه في المحادثة مع سؤالك.\n\n' + text);
        var f = document.getElementById('aiFlash');
        if (f){ f.textContent = 'تم نسخ الموجز (' + text.length + ' حرف) — الصقه في المحادثة.'; f.style.color = '#34d399'; }
      }).catch(function(){ fallback(); var f = document.getElementById('aiFlash'); if (f){ f.textContent = 'المتصفح رفض النسخ التلقائي — النص ظاهر تحت، انسخه يدويًا.'; f.style.color = '#f87171'; } });
    } else fallback();
  }

  async function runAi(kind, question){
    if (!S.pages.length && !S.bv && kind !== 'modelonly'){ setAiOut('حمّل ملف مخطط أو بوردفيو الأول، أو استخدم قسم «معرفة الموديل» تحت.'); return; }
    setAiOut('جاري سؤال الموديل…');
    var prompt = (kind === 'modelonly')
      ? window.AI.buildModelPrompt(question)
      : window.AI.buildPrompt(kind, question, S.bv, S.pages);
    try {
      var text = await window.AI.call(prompt);
      if (kind === 'modelonly'){
        var moRows = null;
        try { var mm = text.match(/\[[\s\S]*\]/); if (mm) moRows = JSON.parse(mm[0]); } catch(e){ moRows = null; }
        renderModelOnlyRows(moRows, text);
        setAiOut('رجّع الموديل ' + (moRows && moRows.length ? moRows.length + ' صف' : 'ردّ نصي') + ' — في قسم «معرفة الموديل» تحت، منفصل عن أي قراءة من ملف.');
      } else if (kind === 'sequence'){
        var rows = null;
        try {
          var m = text.match(/\[[\s\S]*\]/);
          if (m) rows = JSON.parse(m[0]);
        } catch(e){ rows = null; }
        if (rows && rows.length) renderAiSequence(rows, text);
        else setAiOut('ردّ الموديل (مش JSON مفهوم):\n\n' + text);
      } else {
        setAiOut('ردّ الموديل (مصدره الموديل، مش الملف):\n\n' + text);
      }
    } catch(e){
      setAiOut(window.AI.errText(e));
    }
  }

  function renderAiSequence(rows, raw){
    S.aiStages = rows;
    renderPowerCard();
    var host = $('aicard');
    var box = $('aiCompare');
    if (box) box.remove();
    box = el('div'); box.id = 'aiCompare'; box.style.marginTop = '12px';
    box.appendChild(el('div','aiNote','ردّ الموديل اندمج في جدول مراحل الفحص فوق كعمود إضافي على كل صف (مكتوب عليه «الموديل»). ما استبدلش قيم الملف، والاختلافات ظاهرة في نفس الصف.'));
    var det = el('details');
    det.appendChild(el('summary', null, 'الردّ الكامل من الموديل'));
    det.appendChild(el('div','aiOut', raw));
    box.appendChild(det);
    host.appendChild(box);
  }

  // ---------------- wiring ----------------
  function hookDrop(zoneId, inputId, handler){
    var zone = $(zoneId), input = $(inputId);
    zone.addEventListener('click', function(){ input.click(); });
    input.addEventListener('change', function(){
      if (input.files && input.files[0]) handler(input.files[0]).catch(showErr);
    });
    ['dragenter','dragover'].forEach(function(ev){ zone.addEventListener(ev, function(e){ e.preventDefault(); zone.classList.add('over'); }); });
    ['dragleave','drop'].forEach(function(ev){ zone.addEventListener(ev, function(e){ e.preventDefault(); zone.classList.remove('over'); }); });
    zone.addEventListener('drop', function(e){
      var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) handler(f).catch(showErr);
    });
  }
  renderAiCard();
  renderPowerCard();
  renderBoardCard();
  (function(){
    var f = document.querySelector('.mpFoot');
    if (!f || !window.MEAS) return;
    var b = document.createElement('button');
    b.textContent = 'جهاز جديد';
    b.title = 'يبدأ شغل على جهاز تاني — القياسات والقرارات بتتحفظ تحت رقم الجهاز';
    b.addEventListener('click', function(){ window.MEAS.newJob(); });
    f.appendChild(b);
    var tag = document.createElement('div');
    tag.style.cssText = 'flex:1 1 100%;font-size:11.5px;color:#93a1b0;text-align:center';
    tag.textContent = 'الجهاز: ' + window.MEAS.jobName();
    f.appendChild(tag);
  })();
  /* ===== شاشتين: الورشة (القياس) والإعدادات (الاتصال وخيارات متقدمة) ===== */
  (function viewsInit(){
    var main = document.querySelector('main');
    var bench = $('viewBench'), settings = $('viewSettings');
    if (!main || !bench || !settings) return;
    var nav = document.createElement('div');
    nav.id = 'viewnav';
    nav.style.cssText = 'display:flex;gap:8px;align-items:center;margin:0 0 10px';
    function mkBtn(label, fn){
      var b = document.createElement('button');
      b.textContent = label;
      b.style.cssText = 'padding:7px 14px;border-radius:9px;border:1px solid var(--brand);background:#141a21;color:var(--brand2);font-size:13px;font-weight:700;cursor:pointer';
      b.addEventListener('click', fn);
      return b;
    }
    var bBench = mkBtn('الورشة', function(){ go('bench'); });
    var bSet = mkBtn('الإعدادات', function(){ go('settings'); });
    nav.appendChild(bBench); nav.appendChild(bSet);
    main.insertBefore(nav, main.firstChild);

    var moved = [];   /* [{node, parent, next}] */
    function go(which){
      var toSettings = (which === 'settings');
      if (toSettings){
        ['aicard','workshop'].forEach(function(id){
          var n = $(id);
          if (n && !moved.some(function(m){ return m.node === n; })){
            moved.push({node:n, parent:n.parentNode, next:n.nextSibling, wasHidden:n.hidden, wasDisp:n.style.display});
            settings.appendChild(n);
            n.hidden = false;      /* الإعدادات لازم تبان حتى من غير ملف */
            n.style.display = '';  /* وضع القياس بيخفي الكروت دي — في الإعدادات بتظهر */
          }
        });
        if (!settings.querySelector('.setIntro')){
          var intro = document.createElement('div');
          intro.className = 'card setIntro';
          intro.innerHTML = '<b>الإعدادات</b><div class="muted">اتصال الموديل (المزوّد والموديل والمفتاح) وخيارات متقدمة زي سجل الورشة ومكتبة القيم. القياس في «الورشة» شغال من غير ما تفتح الصفحة دي.</div>';
          settings.insertBefore(intro, settings.firstChild);
        }
      } else {
        moved.forEach(function(m){
          if (m.next && m.next.parentNode === m.parent) m.parent.insertBefore(m.node, m.next);
          else m.parent.appendChild(m.node);
          m.node.hidden = m.wasHidden;
          m.node.style.display = m.wasDisp;
        });
        moved = [];
      }
      if (toSettings){ try { renderAiCard(); } catch(e){} }
      bench.hidden = toSettings;
      settings.hidden = !toSettings;
      bBench.style.opacity = toSettings ? '.6' : '1';
      bSet.style.opacity = toSettings ? '1' : '.6';
      try { stateLine(toSettings ? 'الإعدادات — الاتصال والخيارات المتقدمة. القياس في «الورشة».' : 'رجعت للورشة — الملفات والقراءات زي ما هي.'); } catch(e){}
      try { if (!toSettings) renderNextCard(true); } catch(e){}
    }
    window.__goView = go;
    go('bench');
  })();

  if (window.WORKSHOP) window.WORKSHOP.refresh({readings:[], bv:null});
  if ($('benchToggle')) $('benchToggle').addEventListener('click', toggleBench);
  if ($('undoBtn')) $('undoBtn').addEventListener('click', function(){ undoLast(); });
  try { updateUndoBtn(); } catch(e){}
  try { applyBench(); } catch(e){}
  hookDrop('dropPdf','filePdf', loadPdf);
  hookDrop('dropBv','fileBv', loadBv);
  $('go').addEventListener('click', doSearch);
  $('q').addEventListener('keydown', function(e){ if (e.key === 'Enter') doSearch(); });

  /* ===== وضع القياس: كارت «الخطوة التالية» + مسار العطل + لوحة المفاتيح + الصوت ===== */

  function tone(ok){
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!tone.ac) tone.ac = new AC();
      var ac = tone.ac;
      var o = ac.createOscillator(), g = ac.createGain();
      o.connect(g); g.connect(ac.destination);
      o.type = 'sine';
      o.frequency.value = ok ? 880 : 200;
      var t0 = ac.currentTime;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.14, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + (ok ? 0.15 : 0.34));
      o.start(t0); o.stop(t0 + (ok ? 0.18 : 0.36));
    } catch(e){}
  }

  function stagePointKey(net, st){ return pKey(net || '', '', st.key, st.ar); }
  function stagePt(r){ return window.MEAS.getPoint(stagePointKey(r.net, r.stage)) || {}; }

  function stageVerdict(r){
    if (SKIP[r.stage.key]) return 'skipped';
    var pt = stagePt(r);
    if (pt.state === 'missing') return 'fail';
    if (pt.state === 'present') return 'pass';
    if (pt.state === 'value'){
      var v = parseFloat(String(pt.value).replace(',', '.'));
      if (!isNaN(v)) return (v >= r.lo && v <= r.hi) ? 'pass' : 'fail';
    }
    return 'todo';
  }

  function inRange(step, val){
    var v = parseFloat(String(val).replace(',', '.'));
    if (isNaN(v) || !step.stage) return null;
    if (step.stage.lo == null) return null;
    return (v >= step.stage.lo && v <= step.stage.hi);
  }

  /* مدى متوقع للعرض: من غير أرقام لما المدى مش معروف */
  function expRange(r){ return (r && r.lo != null && r.hi != null) ? (r.lo + '–' + r.hi + ' V') : ''; }

  function computeStep(){
    var rows = S.__rows || [];
    if (!rows.length) return null;
    var i, r;
    for (i = 0; i < rows.length; i++){
      r = rows[i];
      if (SKIP[r.stage.key]) continue;
      if (stageVerdict(r) !== 'fail') continue;
      var items = [];
      if (S.bv && r.net){ try { items = window.FAULT.rank(S.bv, S.pinNet, r.net).slice(0, 12); } catch(e){ items = []; } }
      var done = 0, left = 0;
      for (var j = 0; j < items.length; j++){
        var it = items[j];
        var k = pKey(r.net, it.ref, it.pin || '');
        var p = window.MEAS.getPoint(k) || {};
        if (p.state){ done++; continue; }
        left++;
        var comp = (S.bv && S.bv.comp[it.ref]) || {};
        return {kind:'suspect', stage:r, idx:i, net:r.net, ref:it.ref, pin:it.pin || '',
                side:comp.l || '', part:comp.v || '', expected:it.expected || '', expSrc:it.expSrc || '',
                why:it.why || '', key:k, done:done, total:items.length};
      }
      if (!items.length){
        return {kind:'stage-only', stage:r, idx:i, net:r.net, ref:'', pin:'', side:'',
                expected:expRange(r), expSrc:r.rangeSrc || 'generic', key:stagePointKey(r.net, r.stage)};
      }
      return {kind:'stage-clear', stage:r, idx:i, net:r.net, ref:'', pin:'', side:'',
              expected:'', expSrc:'', why:'كل المشتبهين (' + items.length + ') اتقاسوا ومفيش واحد منهم باين عيب. راجع القياسات، أو اقلب البورد، أو سجّل «مش موجود» على المرحلة نفسها لو النت غايب.',
              key:pKey(r.net, '', r.stage.key, r.stage.ar)};
    }
    for (i = 0; i < rows.length; i++){
      r = rows[i];
      if (SKIP[r.stage.key]) continue;
      if (stageVerdict(r) !== 'todo') continue;
      var mp = r.mp || {};
      return {kind:'stage', stage:r, idx:i, net:r.net,
              ref:(mp.kind === 'testpoint' ? mp.name : (mp.ref || '')),
              pin:mp.pin || '', side:mp.side || '',
              expected:expRange(r), expSrc:r.rangeSrc || 'generic',
              why:r.stage.gen, key:stagePointKey(r.net, r.stage)};
    }
    return null;
  }

  function pathLine(rows, step){
    var bar = el('div');
    bar.style.cssText = 'display:flex;gap:4px;align-items:center;flex-wrap:wrap;direction:rtl;margin-bottom:8px';
    var sym = {pass:'✓', fail:'✗', skipped:'–', todo:'○'};
    rows.forEach(function(r, i){
      var v = stageVerdict(r);
      var chip = el('button');
      chip.style.cssText = 'padding:4px 8px;border-radius:8px;font-size:12px;font-weight:700;cursor:pointer;border:1px solid;background:#0f141a;'
        + (v === 'pass' ? 'border-color:#1f6b45;color:#34d399'
          : v === 'fail' ? 'border-color:#8d3a34;color:#f87171'
          : v === 'skipped' ? 'border-color:#4a5563;color:#93a1b0'
          : 'border-color:#2b3644;color:#93a1b0');
      if (step && step.idx === i) chip.style.boxShadow = '0 0 0 2px rgba(248,180,0,.5)';
      chip.textContent = sym[v] + ' ' + r.stage.ar;
      chip.title = v === 'pass' ? 'عدّى' : v === 'fail' ? 'واقف' : v === 'skipped' ? 'اتخطّت — لسه ما اتقاستش' : 'لسه ما اتقاسش';
      chip.addEventListener('click', function(){ openStageDrawer(r); });
      bar.appendChild(chip);
      if (i < rows.length - 1){
        var a = el('span', null, '←');
        a.style.cssText = 'color:#39424d;font-weight:700';
        bar.appendChild(a);
      }
    });
    return bar;
  }

  function sideBadge(side){
    var s = String(side || '').toUpperCase();
    var t = el('span', 'tag', s === 'B' ? 'BOTTOM' : (s === 'T' ? 'TOP' : 'الوجه مش معروف'));
    t.style.cssText = 'margin-inline-start:6px;font-weight:700;' + (s === 'B' ? 'border-color:#6b5320;color:#e8d9b5' : '');
    return t;
  }

  function rec(step, state, val){
    var pt = window.MEAS.getPoint(step.key) || {};
    UNDO.push({key:step.key, prev: pt.state ? JSON.parse(JSON.stringify(pt)) : null});
    updateUndoBtn();
    if (UNDO.length > 80) UNDO.shift();
    var np = {state:state, net:step.net, ref:step.ref, pin:step.pin, at:Date.now()};
    if (pt.kind) np.kind = pt.kind; else np.kind = 'V';
    np.unit = window.MEAS.unitFor(np.kind);
    if (pt.expected){ np.expected = pt.expected; np.expectedSrc = pt.expectedSrc; }
    else if (step.expected){ np.expected = step.expected; np.expectedSrc = step.expSrc; }
    if (step.stage) np.stageKey = step.stage.stage.key;
    if (val !== undefined) np.value = val;
    window.MEAS.setPoint(step.key, np);
    var ok = state === 'present' ? true : (state === 'missing' ? false : (inRange(step, val) === false ? false : true));
    tone(ok);
    stateLine((state === 'present' ? 'سجّلت: موجود' : (state === 'missing' ? 'سجّلت: مش موجود' : ('سجّلت ' + val)))
      + ' على ' + (step.ref || step.net || step.stage.stage.ar));
    if (window.__updateStuck){ try { window.__updateStuck(true); } catch(e){} }
  }

  function updateUndoBtn(){
    var b = $('undoBtn');
    if (!b) return;
    var empty = !UNDO.length;
    b.disabled = empty;
    b.style.opacity = empty ? '.5' : '1';
    b.style.cursor = empty ? 'default' : 'pointer';
    b.title = empty ? 'مفيش حاجة تتراجع عنها لسه' : 'تراجع عن آخر قرار أو قراءة';
  }

  function undoLast(){
    var last = UNDO.pop();
    updateUndoBtn();
    if (!last){ flash('مفيش حاجة أتراجع عنها.'); stateLine('مفيش حاجة تتراجع عنها لسه.'); return; }
    window.MEAS.setPoint(last.key, last.prev || {});
    tone(true);
    stateLine('تراجعت عن آخر تغيير.');
    if (window.__updateStuck){ try { window.__updateStuck(true); } catch(e){} }
  }

  function renderSuggestions(host){
    if (!host) return;
    var list = S.__suggest || [];
    var keep = host.querySelector('.sugList');
    if (keep) keep.remove();
    if (!list.length) return;
    var wrap = el('div');
    wrap.className = 'sugList';
    wrap.style.cssText = 'margin-top:8px;border:1px solid #6b5320;border-radius:8px;padding:8px;background:#141a21';
    wrap.appendChild(el('div','muted','اقتراحات الموديل اللي قبلتها — مش بتغيّر ترتيب المشتبهين من الملف:'));
    list.forEach(function(sg){
      var line = el('div');
      line.style.cssText = 'font-size:12.5px;margin-top:4px;white-space:pre-wrap';
      line.textContent = '• ' + sg.net + ': ' + sg.text.slice(0, 400);
      wrap.appendChild(line);
    });
    host.appendChild(wrap);
  }

  async function askModel(step){
    var host = $('nextSuggest');
    if (!host) return;
    host.innerHTML = '';
    if (!window.AI || !window.AI.hasKey()){
      var m = el('div');
      m.style.cssText = 'font-size:12.5px;margin-top:8px;color:#e8d9b5;border:1px solid #6b5320;background:#1d1a10;border-radius:8px;padding:8px';
      m.textContent = 'مفيش اتصال موديل مضبوط، فمفيش اقتراح. حط مفتاح من «الإعدادات» الأول. الاقتراح ما بيشتغلش لوحده — بيتبعت بس لما تضغط الزرار ده.';
      host.appendChild(m);
      return;
    }
    var items = [];
    if (S.bv && step.net){ try { items = window.FAULT.rank(S.bv, S.pinNet, step.net).slice(0, 8); } catch(e){ items = []; } }
    var readings = window.MEAS.items().map(function(it){
      return (it.net || '') + ' ' + (it.ref || '') + (it.pin ? (':' + it.pin) : '') + ' = ' + (it.value || '') + (it.unit || '');
    }).join('\n');
    var ctx = {
      net: step.net || '', stage: step.stage ? step.stage.stage.ar : '', expected: step.expected || '',
      reading: readings || '', bvSummary: S.bv ? (S.bv.count.comps + ' components, ' + S.bv.count.nets + ' nets') : '',
      suspects: items.map(function(it, i){ return (i + 1) + ') ' + it.ref + (it.pin ? (':' + it.pin) : '') + ' — ' + it.ar; }).join('\n')
    };
    var wait = el('div','muted','بستشير الموديل…');
    wait.style.marginTop = '8px';
    host.appendChild(wait);
    try {
      var text = await window.AI.call(window.AI.buildComponentGuessPrompt(ctx));
      host.innerHTML = '';
      var card = el('div');
      card.style.cssText = 'margin-top:8px;border:1px dashed #6b5320;background:#1d1a10;border-radius:8px;padding:9px 11px;font-size:12.5px';
      var hd = el('div');
      hd.style.cssText = 'font-weight:700;color:#e8d9b5;margin-bottom:4px';
      hd.textContent = 'اجتهاد الموديل — مش قياس ومش من الملف';
      card.appendChild(hd);
      var body = el('div');
      body.style.cssText = 'white-space:pre-wrap';
      body.textContent = text;
      card.appendChild(body);
      var acts = el('div');
      acts.style.cssText = 'display:flex;gap:8px;margin-top:8px';
      function mk2(label, fn){
        var b = el('button', null, label);
        b.style.cssText = 'padding:5px 10px;border-radius:7px;border:1px solid var(--line);background:#141a21;color:var(--ink);font-size:12.5px;cursor:pointer';
        b.addEventListener('click', fn);
        return b;
      }
      acts.appendChild(mk2('سجّله كاقتراح', function(){
        S.__suggest = S.__suggest || [];
        S.__suggest.push({net:step.net || '', text:text, at:Date.now()});
        card.remove();
        renderSuggestions(host);
      }));
      acts.appendChild(mk2('تجاهل', function(){ card.remove(); }));
      card.appendChild(acts);
      host.appendChild(card);
      renderSuggestions(host);
    } catch(e){
      host.innerHTML = '';
      var er = el('div','muted');
      er.style.marginTop = '8px';
      er.textContent = window.AI.errText(e);
      host.appendChild(er);
    }
  }

  var flashMsg = '';
  function flash(t){ flashMsg = t; var f = $('nextFlash'); if (f) f.textContent = t; }

  function skipStage(step){
    if (!step || !step.stage) return;
    SKIP[step.stage.stage.key] = true;
    flash('اتخطّت ' + step.stage.stage.ar + ' — لسه محسوبة «ما اتقاستش»، مش سليمة.');
    if (window.__updateStuck){ try { window.__updateStuck(true); } catch(e){} }
  }

  /* نقاط المرحلة: نقطة قياس النت + الرجل المسمّاة + نقطة الفصل */
  function stagePoints(r){
    var out = [], seen = {};
    if (!S.bv || !r || !r.net) return out;
    function add(p){
      if (!p || p.x == null) return;
      var k = (p.ref || p.name || '') + '|' + (p.pin || '');
      if (seen[k]) return;
      seen[k] = 1;
      out.push(p);
    }
    var mp = null;
    try { mp = window.BVLib.measurePoint(S.bv, r.net); } catch(e){ mp = null; }
    if (mp){
      add({name:(mp.kind === 'testpoint' ? mp.name : (mp.ref + (mp.pin ? (':' + mp.pin) : ''))),
           ref:(mp.kind === 'testpoint' ? '' : mp.ref), pin:(mp.pin || ''),
           net:r.net, side:(mp.side || ''), x:mp.x / 0.0254, y:mp.y / 0.0254,
           expected:expRange(r), kind:(mp.kind === 'testpoint' ? 'نقطة قياس' : 'رجل مكوّن')});
    }
    var iso = isolationPoint(r.net);
    if (iso){
      var c = S.bv.comp[iso.ref];
      if (c && c.x != null) add({name:iso.ref, ref:iso.ref, pin:iso.pin || '', net:r.net,
        side:(c.l === 'B' ? 'B' : 'T'), x:c.x, y:c.y,
        expected:(iso.what + (iso.value ? (' ' + iso.value) : '') + ' — 0Ω'), kind:'نقطة فصل'});
    }
    return out;
  }

  function markStagePoints(pts){
    S.__stageView = pts && pts.length ? pts : null;
    if (window.__redrawBoard) window.__redrawBoard();
    if (pts && pts.length){
      var cv = document.querySelector('#boardcard canvas');
      if (cv && window.BOARD) { try { window.BOARD.focusOn(cv, S.bv, pts[0].x, pts[0].y, pts[0].side, 2.2); window.__redrawBoard(); } catch(e){} }
      stateLine('عرضت ' + pts.length + ' نقطة على البورد لمرحلة ' + (pts[0].net || '') + '.');
    }
  }
  window.__clearStageView = function(){ S.__stageView = null; if (window.__redrawBoard) window.__redrawBoard(); };

  function openStageDrawer(r){
    openDrawer('مرحلة: ' + r.stage.ar + (r.net ? (' — ' + r.net) : ''), function(body){
      if (!r.net){ body.appendChild(el('div','muted','مفيش نت معروف للمرحلة دي.')); return; }
      var items = (S.bv ? window.FAULT.rank(S.bv, S.pinNet, r.net).slice(0, 12) : []);
      var ord = window.MEAS.getOrder(r.net);
      if (ord && ord.length){
        items.sort(function(a, b2){
          var ia = ord.indexOf(a.ref), ib = ord.indexOf(b2.ref);
          if (ia < 0 && ib < 0) return 0;
          if (ia < 0) return 1;
          if (ib < 0) return -1;
          return ia - ib;
        });
      }
      var head = el('div','muted','المفروض: ' + (expRange(r) || 'غير معروف') + ' · المصدر: ' + (r.rangeSrc === 'file' ? 'من اسم النت في الملف' : (expRange(r) ? 'تقدير عام' : 'مفيش مدى من الملف')));
      body.appendChild(head);

      /* قياس المرحلة نفسها: يتسجّل ويتعدّل ويتمسح في أي وقت، حتى لو التدفق عدّاها */
      var sKey = stagePointKey(r.net, r.stage);
      var sBox = el('div');
      sBox.style.cssText = 'margin:8px 0;border:1px solid #2a4a63;background:#0f2030;border-radius:8px;padding:8px 10px';
      sBox.appendChild(el('b', null,'قياس المرحلة: ' + r.stage.ar + (r.net ? (' — ' + r.net) : '')));
      var sNow = el('div','muted');
      var sIn = document.createElement('input');
      sIn.type = 'text'; sIn.placeholder = 'قراءة المرحلة'; sIn.autocomplete = 'off';
      sIn.style.cssText = 'width:92px;padding:5px 8px;border-radius:7px;border:1px solid var(--line);background:#0c1116;color:var(--ink);font-family:Consolas,monospace;direction:ltr;margin-top:6px';
      function paintStage(){
        var sp = window.MEAS.getPoint(sKey) || {};
        if (sp.value) sIn.value = sp.value;
        if (sp.state === 'present'){ sNow.textContent = 'مسجّل: النت موجود'; sNow.style.color = '#34d399'; }
        else if (sp.state === 'missing'){ sNow.textContent = 'مسجّل: النت مش موجود'; sNow.style.color = '#f87171'; }
        else if (sp.state === 'value'){
          var v = parseFloat(String(sp.value).replace(',', '.'));
          var ok = !isNaN(v) && v >= r.lo && v <= r.hi;
          sNow.textContent = 'مسجّل: ' + sp.value + ' V' + (isNaN(v) ? '' : (ok ? ' — داخل المدى' : ' — خارج المدى'));
          sNow.style.color = ok ? '#34d399' : '#f87171';
        } else { sNow.textContent = 'لسه ما اتقاستش — تسجّلها هنا في أي وقت'; sNow.style.color = '#93a1b0'; }

      }
      paintStage();
      function stageRec(state, val){
        var prev = window.MEAS.getPoint(sKey);
        UNDO.push({key:sKey, prev: prev && prev.state ? JSON.parse(JSON.stringify(prev)) : null});
    updateUndoBtn();
        if (state === 'clear'){ window.MEAS.setPoint(sKey, {}); }
        else {
          var np = {state:state, net:r.net, at:Date.now(), stageKey:r.stage.key, kind:'V', unit:'V'};
          if (val !== undefined) np.value = val;
          np.expected = expRange(r); np.expectedSrc = (r.rangeSrc === 'name' ? 'name' : (r.rangeSrc === 'file' ? 'file' : 'unknown'));
          window.MEAS.setPoint(sKey, np);
        }
        paintStage();
        stateLine(state === 'clear' ? ('مسحت قياس ' + r.stage.ar) : ('سجّلت قياس ' + r.stage.ar + (val !== undefined ? (' = ' + val) : (state === 'present' ? ' (موجود)' : ' (مش موجود)'))));
        if (window.__updateStuck){ try { window.__updateStuck(true); } catch(e){} }
      }
      sBox.appendChild(sNow);
      sBox.appendChild(sIn);
      var sRow = el('div');
      sRow.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;margin-top:6px';
      function sb(label, fn){
        var b2 = el('button', null, label);
        b2.style.cssText = 'padding:4px 9px;border-radius:7px;border:1px solid var(--line);background:#141a21;color:var(--ink);font-size:12px;cursor:pointer';
        b2.addEventListener('click', fn);
        return b2;
      }
      sRow.appendChild(sb('سجّل القراءة', function(){
        var v = sIn.value.trim();
        if (!v){ stateLine('اكتب قراءة المرحلة الأول.'); return; }
        stageRec('value', v);
      }));
      sRow.appendChild(sb('النت موجود', function(){ stageRec('present'); }));
      sRow.appendChild(sb('النت مش موجود', function(){ stageRec('missing'); }));
      sRow.appendChild(sb('امسح القراءة', function(){ stageRec('clear'); }));
      sIn.addEventListener('keydown', function(ev){
        if (ev.key === 'Enter'){ ev.preventDefault(); var v = sIn.value.trim(); if (v) stageRec('value', v); }
        ev.stopPropagation();
      });
      sBox.appendChild(sRow);
      body.appendChild(sBox);
      var isoD = isolationPoint(r.net);
      if (isoD){
        var ilD = el('div');
        ilD.style.cssText = 'margin:6px 0;border:1px solid #2a4a63;background:#0f2030;border-radius:8px;padding:7px 9px';
        ilD.appendChild(el('b', null, 'افصل/قِس هنا أولاً: ' + isoD.ref + (isoD.pin ? (':' + isoD.pin) : '') + ' — ' + isoD.what + (isoD.value ? (' ' + isoD.value) : '')));
        ilD.appendChild(el('div','muted', isoD.why));
        body.appendChild(ilD);
      }

      /* جدول نقاط المرحلة + تعليمها على البورد */
      var pts = stagePoints(r);
      var pDet = document.createElement('details');
      pDet.id = 'stagePointsBox';
      pDet.style.cssText = 'margin:8px 0;border:1px solid var(--line);border-radius:8px;padding:6px 10px';
      var pSum = document.createElement('summary');
      pSum.style.cssText = 'cursor:pointer;font-weight:700;font-size:13px';
      pSum.textContent = 'نقاط المرحلة — ' + (pts.length ? (pts.length + ' نقطة: ' + pts.map(function(p){ return p.name; }).join('، ')) : 'مفيش نقاط على البورد للمرحلة دي');
      pDet.appendChild(pSum);
      var pBody = el('div');
      if (!pts.length){
        pBody.appendChild(el('div','muted','المرحلة دي ملهاش نقطة على البورد اللي محمّل: مفيش نقطة قياس على النت، ومفيش رجل معروفة. استخدم البحث أو حمّل بوردفيو تاني.'));
      } else {
        var tb = el('table');
        tb.innerHTML = '<thead><tr><th>النقطة</th><th>النت</th><th>المكوّن:الرجل</th><th>الوجه</th><th>المفروض</th><th></th></tr></thead>';
        var tbody = el('tbody');
        pts.forEach(function(pt, i){
          var tr = el('tr');
          tr.style.cursor = 'pointer';
          tr.appendChild(el('td', null, pt.kind || ''));
          tr.appendChild(el('td','mono', pt.net || ''));
          tr.appendChild(el('td','mono', (pt.ref || '—') + (pt.pin ? (':' + pt.pin) : '')));
          tr.appendChild(el('td', null, pt.side === 'B' ? 'BOTTOM' : (pt.side === 'T' ? 'TOP' : '—')));
          tr.appendChild(el('td','mono', pt.expected || '—'));
          var tdBtn = el('td');
          var bC = el('button', null, 'ركّز');
          bC.style.cssText = 'padding:3px 9px;border-radius:7px;border:1px solid var(--line);background:#141a21;color:var(--ink);font-size:12px;cursor:pointer';
          bC.addEventListener('click', function(ev){
            ev.stopPropagation();
            var cv = document.querySelector('#boardcard canvas');
            if (cv && window.BOARD){ try { window.BOARD.focusOn(cv, S.bv, pt.x, pt.y, pt.side, 2.6); window.__redrawBoard(); } catch(e){} }
            stateLine('ركّزت على ' + (pt.name || pt.ref));
          });
          tdBtn.appendChild(bC);
          tr.appendChild(tdBtn);
          tr.addEventListener('click', function(){
            var cv = document.querySelector('#boardcard canvas');
            if (cv && window.BOARD){ try { window.BOARD.focusOn(cv, S.bv, pt.x, pt.y, pt.side, 2.6); window.__redrawBoard(); } catch(e){} }
            stateLine('النقطة: ' + (pt.name || pt.ref) + ' — ' + (pt.expected || ''));
          });
          tbody.appendChild(tr);
        });
        tb.appendChild(tbody);
        pBody.appendChild(tb);
      }
      pDet.appendChild(pBody);
      body.appendChild(pDet);
      var PKEY = 'schematic_stage_points_open_v1';
      try { pDet.open = localStorage.getItem(PKEY) !== '0'; } catch(e){ pDet.open = true; }
      pDet.addEventListener('toggle', function(){ try { localStorage.setItem(PKEY, pDet.open ? '1' : '0'); } catch(e){} });
      try { markStagePoints(pts); } catch(e){}
      body.appendChild(el('div','muted','↑↓ تنقل · Enter خانة القراءة · Space «اتقاس» · m قفزة لخانة القياس · اسحب الصف ترتّب · كليك يمين قائمة'));

      var list = el('div');
      list.tabIndex = 0;
      list.style.cssText = 'outline:none';
      body.appendChild(list);
      var focusIdx = 0, rows = [];

      function persistOrder(){
        window.MEAS.setOrder(r.net, rows.map(function(x){ return x.ref; }));
        stateLine('ترتيب المشتبهين على ' + r.net + ' اتغيّر — محفوظ.');
      }
      function markHint(){
        rows.forEach(function(x, i){
          x.el.style.outline = (i === focusIdx) ? '2px solid #2a4a63' : 'none';
          x.hint.style.display = (i === focusIdx) ? 'block' : 'none';
        });
      }
      items.forEach(function(it, i){
        var row = el('div');
        row.style.cssText = 'border-bottom:1px solid var(--line);padding:6px 0;font-size:13px;cursor:grab';
        row.draggable = true;
        row.dataset.ref = it.ref;
        var top = el('div');
        top.appendChild(el('b', null, (i + 1) + '. ' + it.ref + (it.pin ? (':' + it.pin) : '')));
        if (it.iso){
          var tg = el('span','tag','نقطة فصل');
          tg.style.cssText = 'margin-inline-start:6px;border-color:#2a4a63;color:#9fc7e8';
          top.appendChild(tg);
        }
        top.appendChild(el('span','muted',' — ' + it.ar + (it.value ? (' · ' + it.value) : '')));
        row.appendChild(top);
        if (it.expected) row.appendChild(el('div','muted','المفروض: ' + it.expected));

        var key = pKey(r.net, it.ref, it.pin || '');
        var pt = window.MEAS.getPoint(key) || {};
        var inp = document.createElement('input');
        inp.type = 'text'; inp.placeholder = 'قراءة'; inp.autocomplete = 'off';
        inp.style.cssText = 'width:76px;padding:4px 7px;border-radius:7px;border:1px solid var(--line);background:#0c1116;color:var(--ink);font-family:Consolas,monospace;direction:ltr;margin-top:4px';
        if (pt.value) inp.value = pt.value;
        var vd = el('span','muted');
        vd.style.marginInlineStart = '6px';
        function paintV(){
          var p2 = window.MEAS.getPoint(key) || {};
          if (p2.state === 'present'){ vd.textContent = 'موجود ✓'; vd.style.color = '#34d399'; }
          else if (p2.state === 'missing'){ vd.textContent = 'مش موجود ✗'; vd.style.color = '#f87171'; }
          else if (p2.state === 'value'){
            var vv = window.MEAS.verdictFor(p2.kind || it.kind || 'V', p2.value, it.lo, it.hi);
            vd.textContent = (p2.value || '') + ' ' + (p2.unit || '') + (vv && vv.txt ? (' — ' + vv.txt) : '');
            vd.style.color = (vv && vv.cls === 'bad') ? '#f87171' : '#34d399';
          } else { vd.textContent = 'لسه ما اتقاسش'; vd.style.color = '#93a1b0'; }
        }
        paintV();
        function save(){
          var v = inp.value.trim();
          if (!v) return;
          var p3 = window.MEAS.getPoint(key) || {};
          UNDO.push({key:key, prev: p3.state ? JSON.parse(JSON.stringify(p3)) : null});
    updateUndoBtn();
          p3.state = 'value'; p3.value = v; p3.net = r.net; p3.ref = it.ref; p3.pin = it.pin || '';
          p3.kind = p3.kind || it.kind || 'V'; p3.unit = window.MEAS.unitFor(p3.kind);
          if (!p3.expected && it.expected){ p3.expected = it.expected; p3.expectedSrc = it.expSrc; }
          p3.at = Date.now();
          window.MEAS.setPoint(key, p3);
          paintV();
          stateLine('سجّلت ' + v + ' على ' + it.ref + ' (' + r.net + ')');
          if (window.__updateStuck){ try { window.__updateStuck(true); } catch(e){} }
        }
        inp.addEventListener('change', save);
        inp.addEventListener('keydown', function(ev){
          if (ev.key === 'Enter'){ ev.preventDefault(); save(); }
          ev.stopPropagation();
        });
        var acts = el('div');
        acts.style.cssText = 'display:flex;gap:6px;align-items:center;margin-top:4px;flex-wrap:wrap';
        acts.appendChild(inp);
        function mini(label, fn){
          var b = el('button', null, label);
          b.style.cssText = 'padding:3px 8px;border-radius:6px;border:1px solid var(--line);background:#141a21;color:var(--ink);font-size:11.5px;cursor:pointer';
          b.addEventListener('click', function(ev){ ev.stopPropagation(); fn(); });
          return b;
        }
        acts.appendChild(mini('موجود', function(){
          var p4 = window.MEAS.getPoint(key) || {};
          UNDO.push({key:key, prev: p4.state ? JSON.parse(JSON.stringify(p4)) : null});
    updateUndoBtn();
          p4.state = 'present'; p4.net = r.net; p4.ref = it.ref; p4.pin = it.pin || ''; p4.at = Date.now();
          window.MEAS.setPoint(key, p4); paintV(); tone(true);
          stateLine('اتقاس: ' + it.ref + ' موجود'); if (window.__updateStuck){ try { window.__updateStuck(true); } catch(e){} }
        }));
        acts.appendChild(mini('مش موجود', function(){
          var p5 = window.MEAS.getPoint(key) || {};
          UNDO.push({key:key, prev: p5.state ? JSON.parse(JSON.stringify(p5)) : null});
    updateUndoBtn();
          p5.state = 'missing'; p5.net = r.net; p5.ref = it.ref; p5.pin = it.pin || ''; p5.at = Date.now();
          window.MEAS.setPoint(key, p5); paintV(); tone(false);
          stateLine('اتقاس: ' + it.ref + ' مش موجود'); if (window.__updateStuck){ try { window.__updateStuck(true); } catch(e){} }
        }));
        acts.appendChild(vd);
        row.appendChild(acts);
        var hint = el('div','muted','Enter يحفظ القراءة · Space «اتقاس» · ↑↓ تنقل');
        hint.style.cssText = 'display:none;font-size:11.5px;margin-top:3px;color:#9fc7e8';
        row.appendChild(hint);

        row.addEventListener('click', function(){ focusIdx = rows.indexOf(rec0); markHint(); });
        row.addEventListener('contextmenu', function(ev){
          ev.preventDefault();
          showMenu([
            {label:'أضف قراءة…', fn:function(){ inp.focus(); }},
            {label:'انسخ اسم النت', fn:function(){ copyText(r.net); }},
            {label:'ركّز على البورد', fn:function(){ S.current = it.ref; if (window.__focusNow) window.__focusNow(); }},
            {label:'امسح القراءة', fn:function(){ window.MEAS.setPoint(key, {}); paintV(); stateLine('مسحت قراءة ' + it.ref); if (window.__updateStuck){ try { window.__updateStuck(true); } catch(e){} } }}
          ], ev.clientX, ev.clientY);
        });
        row.addEventListener('dragstart', function(ev){ ev.dataTransfer.setData('text/plain', it.ref); row.style.opacity = '.5'; });
        row.addEventListener('dragend', function(){ row.style.opacity = ''; });
        row.addEventListener('dragover', function(ev){ ev.preventDefault(); });
        row.addEventListener('drop', function(ev){
          ev.preventDefault();
          var fromRef = ev.dataTransfer.getData('text/plain');
          if (!fromRef || fromRef === it.ref) return;
          var fromI = -1;
          rows.forEach(function(x, k){ if (x.ref === fromRef) fromI = k; });
          if (fromI < 0) return;
          var moved = rows.splice(fromI, 1)[0];
          var toI = rows.indexOf(rec0);
          rows.splice(toI, 0, moved);
          rows.forEach(function(x){ list.insertBefore(x.el, null); });
          persistOrder();
          markHint();
        });
        var rec0 = {ref:it.ref, el:row, hint:hint, inp:inp};
        rows.push(rec0);
        list.appendChild(row);
      });

      list.addEventListener('keydown', function(ev){
        if (ev.target && ev.target.tagName === 'INPUT') return;
        if (ev.key === 'ArrowDown'){ ev.preventDefault(); focusIdx = Math.min(rows.length - 1, focusIdx + 1); markHint(); }
        else if (ev.key === 'ArrowUp'){ ev.preventDefault(); focusIdx = Math.max(0, focusIdx - 1); markHint(); }
        else if (ev.key === 'Enter'){ ev.preventDefault(); if (rows[focusIdx]) rows[focusIdx].inp.focus(); }
        else if (ev.key === ' '){ ev.preventDefault(); if (rows[focusIdx]){ var b0 = rows[focusIdx].el.querySelectorAll('button')[0]; if (b0) b0.click(); } }
      });
      markHint();
      list.focus();

      var pr = [];
      try { pr = window.FAULT.protections(S.bv, S.pinNet, r.net); } catch(e){ pr = []; }
      if (pr.length){
        body.appendChild(el('div','muted','حمايات وضبط — إشارة واقعة هنا مش شرطها short على الباور:'));
        pr.forEach(function(pp){
          var l = el('div','muted','• ' + pp.ref + (pp.pin ? (':' + pp.pin) : '') + ' → ' + pp.net + ' — ' + pp.why);
          l.style.fontSize = '12.5px';
          body.appendChild(l);
        });
      }
    });
  }

  function openDrawer(title, buildFn){
    var d = $('drawer');
    if (!d) return;
    d.hidden = false;
    var t = $('drawerTitle'); if (t) t.textContent = title || '';
    var b = $('drawerBody'); if (!b) return;
    b.innerHTML = '';
    buildFn(b);
  }

  function renderNextCard(force){
    var host = $('nextcard');
    if (!host) return;
    var rows = S.__rows || [];
    if (!rows.length){ host.hidden = true; host.innerHTML = ''; return; }
    // ما نعيدش بناء الكارت وإحنا بنكتب جواه
    if (!force && host.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return;
    host.hidden = false;
    host.innerHTML = '';
    var step = computeStep();
    if (step){
      var savedKind = (window.MEAS.getPoint(step.key) || {}).kind || 'V';
      step.mkind = savedKind;
      if ((savedKind === 'R' || savedKind === 'D') && step.stage && step.net && S.bv){
        var coil = null;
        try { coil = window.FAULT.railCoil(S.bv, S.pinNet, step.net); } catch(e){}
        if (coil && coil.ref && coil.ref !== step.ref){
          step.secondary = (coil.reg ? (coil.reg.ref + ':' + coil.reg.pin) : (step.ref ? (step.ref + (step.pin ? (':' + step.pin) : '')) : ''));
          step.ref = coil.ref; step.pin = coil.pin || ''; step.side = coil.side || '';
          step.part = coil.value || '';
          step.coilWhy = 'قياس ' + (savedKind === 'R' ? 'المقاومة للأرضي' : 'الديود') + ' على الملف ' + coil.ref
            + ' (ملف الفلتر على النت) — مش على رجل الـ IC. رجل المولد تبقى نقطة ثانوية'
            + (step.secondary ? (' (' + step.secondary + ')') : '') + '.';
          step.key = pKey(step.net, coil.ref, coil.pin || '');
        }
      }
    }
    S.__step = step;
    host.appendChild(pathLine(rows, step));
    if (!step){
      var done = el('div');
      done.style.cssText = 'border:1px solid #1f6b45;background:#0d2018;border-radius:9px;padding:10px 12px;font-size:14px;color:#34d399;font-weight:700';
      done.textContent = 'كل المراحل عدّت بالقياسات اللي مسجّلة. لو الجهاز لسه بايظ، العيب مش في تسلسل البور — التالي: راجع الموديل أو اقلب البورد على المشتبهين.';
      host.appendChild(done);
      return;
    }

    var box = el('div');
    box.style.cssText = 'border:1px solid #2a4a63;background:#0f2030;border-radius:10px;padding:10px 12px';
    var h1 = el('div');
    h1.style.cssText = 'font-size:15px;font-weight:700;margin-bottom:3px;unicode-bidi:isolate';
    h1.textContent = step.stage.stage.ar + (step.net ? (' · ' + step.net) : '');
    box.appendChild(h1);

    if (step.ref || step.pin){
      var h2 = el('div');
      h2.style.cssText = 'font-size:14px;margin-bottom:3px;unicode-bidi:isolate';
      h2.appendChild(el('b', null, step.ref || '—'));
      if (step.pin) h2.appendChild(el('span','muted',' رجل ' + step.pin));
      if (step.part) h2.appendChild(el('span','muted',' · ' + step.part));
      h2.appendChild(sideBadge(step.side));
      box.appendChild(h2);
    } else {
      box.appendChild(el('div','muted','نقطة القياس من الملف: ' + (step.net || 'مش معروفة')));
    }

    var exp = el('div');
    exp.style.cssText = 'font-size:13px;margin-bottom:6px';
    exp.appendChild(el('span','muted','المفروض: '));
    exp.appendChild(el('b', null, step.expected || 'مش معروف'));
    if (step.expSrc && step.expected){
      var srcT = el('span','tag', step.expSrc === 'file' ? 'من الملف' : (step.expSrc === 'datasheet' ? 'داتاشيت' : (step.expSrc === 'model' ? 'تقدير موديل' : 'تقدير عام')));
      srcT.style.marginInlineStart = '6px';
      exp.appendChild(srcT);
    }
    box.appendChild(exp);

    if (step.coilWhy){
      var cw = el('div');
      cw.style.cssText = 'font-size:12.5px;color:#9fc7e8;margin-bottom:6px';
      cw.textContent = step.coilWhy;
      box.appendChild(cw);
    }
    var rowK = el('div');
    rowK.style.cssText = 'display:flex;gap:6px;align-items:center;margin-bottom:6px;font-size:12.5px';
    rowK.appendChild(el('span','muted','نوع القياس:'));
    var ksel = document.createElement('select');
    ksel.style.cssText = 'padding:4px 7px;border-radius:7px;font-size:12.5px;background:#0c1116;color:var(--ink);border:1px solid var(--line)';
    [['V','جهد V'],['R','مقاومة للأرضي Ω'],['D','ديود V'],['C','استمرارية Ω'],['A','تيار A']].forEach(function(kk){
      var o = document.createElement('option'); o.value = kk[0]; o.textContent = kk[1];
      if (kk[0] === (step.mkind || 'V')) o.selected = true;
      ksel.appendChild(o);
    });
    ksel.addEventListener('change', function(){
      var cur = window.MEAS.getPoint(step.key) || {};
      cur.kind = ksel.value; cur.unit = window.MEAS.unitFor(ksel.value);
      if (step.net) cur.net = step.net;
      window.MEAS.setPoint(step.key, cur);
      renderNextCard(true);
    });
    rowK.appendChild(ksel);
    if (step.coilWhy) rowK.appendChild(el('span','muted','— الجهد بيفضل على نقطة القياس أو رجل الـ IC زي ما هو.'));
    box.appendChild(rowK);

    var rowIn = el('div');
    rowIn.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;align-items:center';
    var inp = el('input');
    inp.id = 'nextInput';
    inp.type = 'text';
    inp.placeholder = 'قراءتك';
    inp.autocomplete = 'off';
    inp.style.cssText = 'width:110px;padding:7px 9px;font-family:Consolas,monospace;direction:ltr;font-size:14px;background:#0c1116;color:var(--ink);border:1px solid var(--line);border-radius:8px';
    var saved = window.MEAS.getPoint(step.key);
    if (saved && saved.value) inp.value = saved.value;
    function mk(label, fn, primary){
      var b = el('button', null, label);
      b.style.cssText = 'padding:8px 12px;border-radius:8px;font-size:13px;font-weight:700;cursor:pointer;'
        + (primary ? 'border:0;background:var(--brand);color:#fff' : 'border:1px solid var(--line);background:#141a21;color:var(--ink)');
      b.addEventListener('click', fn);
      return b;
    }
    function commitValue(){
      var v = inp.value.trim();
      if (!v){ flash('اكتب القراءة الأول، أو اضغط «موجود» / «تخطي».'); inp.focus(); return; }
      rec(step, 'value', v);
    }
    rowIn.appendChild(inp);
    rowIn.appendChild(mk('سجّل (Enter)', commitValue, true));
    rowIn.appendChild(mk('موجود (P)', function(){ rec(step, 'present'); }));
    rowIn.appendChild(mk('مش موجود', function(){ rec(step, 'missing'); }));
    rowIn.appendChild(mk('تخطي (S)', function(){ skipStage(step); }));
    rowIn.appendChild(mk('تراجع (Z)', undoLast));
    inp.addEventListener('keydown', function(ev){
      if (ev.key === 'Enter'){ ev.preventDefault(); commitValue(); }
      if (ev.key === 'Escape'){ inp.blur(); }
    });
    box.appendChild(rowIn);

    var sugRow = el('div');
    sugRow.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:8px';
    var gbtn = el('button', null, 'اقترح المكوّن البايظ');
    gbtn.style.cssText = 'padding:7px 12px;border-radius:8px;border:1px solid #6b5320;background:#1d1a10;color:#e8d9b5;font-size:12.5px;font-weight:700;cursor:pointer';
    gbtn.addEventListener('click', function(){ askModel(step); });
    sugRow.appendChild(gbtn);
    sugRow.appendChild(el('span','muted','اجتهاد الموديل — بيتبعت بس لما تضغط، ومش بيغيّر ترتيب المشتبهين من الملف.'));
    box.appendChild(sugRow);
    var sugHost = el('div');
    sugHost.id = 'nextSuggest';
    box.appendChild(sugHost);
    renderSuggestions(sugHost);

    if (step.why){
      var why = el('div','muted');
      why.style.cssText = 'font-size:12.5px;margin-top:6px';
      why.textContent = step.why;
      box.appendChild(why);
    }
    if (step.kind === 'suspect'){
      box.appendChild(el('div','muted','مشتبه ' + (step.done + 1) + ' من ' + step.total + ' على النت ده — مرتّبين من الملف، مش من قياسك.'));
    }
    var fl = el('div');
    fl.id = 'nextFlash';
    fl.style.cssText = 'font-size:12.5px;margin-top:6px;color:#e8d9b5;min-height:16px';
    fl.textContent = flashMsg;
    box.appendChild(fl);
    host.appendChild(box);

    if (window.__redrawBoard){ try { window.__redrawBoard(); } catch(e){} }
  }

  document.addEventListener('keydown', function(ev){
    var t0 = ev.target;
    var typing0 = t0 && (t0.tagName === 'INPUT' || t0.tagName === 'TEXTAREA' || t0.tagName === 'SELECT' || t0.isContentEditable);
    if (ev.key === 'Escape'){
      var dr = $('drawer');
      if (dr && !dr.hidden){ dr.hidden = true; if (window.__clearStageView) window.__clearStageView(); if (t0 && t0.blur) t0.blur(); return; }
    }
    if ((ev.key === '/' && !typing0) || (String(ev.key).toLowerCase() === 'k' && (ev.ctrlKey || ev.metaKey))){
      ev.preventDefault();
      var qq = $('q');
      if (qq){ qq.focus(); if (qq.select) qq.select(); }
      return;
    }
    var step = S.__step;
    if (!step) return;
    var t = ev.target;
    var typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
    if (typing && !(t.id === 'nextInput')) return;
    var k = String(ev.key || '').toLowerCase();
    if (ev.key === 'Enter' && t && t.id === 'nextInput') return; // الكارت بيعالجه لوحده
    if (ev.key === 'Enter'){ ev.preventDefault(); var i2 = $('nextInput'); if (i2){ i2.focus(); } return; }
    /* اختصارات القياس مالهاش دعوة بمفاتيح النظام: Ctrl/Cmd/Alt + حرف ما تسجّلش ولا تتراجع */
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (k === 'm'){
      /* اختصار: روح لخانة القياس الحالية — آخر خانة استخدمتها، أو أول خانة فاضية، أو كارت الخطوة */
      ev.preventDefault();
      var lastIn = (window.BOARD && window.BOARD.getLastInput) ? window.BOARD.getLastInput() : null;
      var target = null;
      if (lastIn && document.body.contains(lastIn)) target = lastIn;
      if (!target){
        var all = document.querySelectorAll('#powercard input.measInp');
        for (var mi = 0; mi < all.length; mi++){ if (!String(all[mi].value || '').trim()){ target = all[mi]; break; } }
        if (!target && all.length) target = all[all.length - 1];
      }
      if (!target) target = $('nextInput');
      if (target && target.focus){
        target.focus();
        if (target.select) target.select();
        stateLine('روحت لخانة القياس — اكتب القراءة، وEnter يسجّل.');
      } else {
        stateLine('مفيش خانة قياس ظاهرة دلوقتي — افتح كارت الباور أو كارت الخطوة الأول.');
      }
      return;
    }
    if (k === 'p'){ ev.preventDefault(); rec(step, 'present'); }
    else if (k === 's'){ ev.preventDefault(); skipStage(step); }
    else if (k === 'z'){ ev.preventDefault(); undoLast(); }
  });

  /* ===== تعامل مباشر: نقطة مجس بالنقر، حالة أسفل الشاشة، قائمة يمين، صوت ===== */
  function stateLine(msg){
    var t = $('stateText');
    if (t) t.textContent = msg;
  }
  function speak(text){
    try {
      if (!window.speechSynthesis) { stateLine('المتصفح ده ما بيدعمش النطق.'); return; }
      var u = new SpeechSynthesisUtterance(String(text || ''));
      u.lang = 'ar-EG';
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(u);
    } catch(e){}
  }
  function copyText(txt){
    try {
      if (navigator.clipboard && navigator.clipboard.writeText){
        navigator.clipboard.writeText(txt);
      } else {
        var ta = document.createElement('textarea');
        ta.value = txt; document.body.appendChild(ta); ta.select();
        document.execCommand('copy'); ta.remove();
      }
      stateLine('اتنسخ: ' + txt);
    } catch(e){ stateLine('مش قادر أنسخ: ' + txt); }
  }
  function netOfComp(ref){
    if (!S.bv || !ref) return '';
    var nets = S.bv.nets || {};
    var found = '';
    Object.keys(nets).forEach(function(n){
      if (found) return;
      (nets[n] || []).forEach(function(nd){ if (!found && nd[0] === ref) found = n; });
    });
    return found;
  }
  function probeCard(ref, cx, cy){
    var host = $('probeCard');
    if (!host) return;
    var net = netOfComp(ref);
    var last = '';
    Object.keys(window.MEAS.allPoints()).forEach(function(k){
      var p = window.MEAS.allPoints()[k];
      if (p && p.ref === ref && p.value) last = p.value + (p.unit || '');
    });
    host.innerHTML = '';
    host.hidden = false;
    var h = el('div');
    h.style.cssText = 'font-weight:700;unicode-bidi:isolate';
    h.textContent = ref + (net ? (' · ' + net) : '');
    host.appendChild(h);
    if (last) host.appendChild(el('div','muted','آخر قراءة: ' + last));
    var inp = document.createElement('input');
    inp.type = 'text'; inp.placeholder = 'قراءة'; inp.autocomplete = 'off';
    host.appendChild(inp);
    var rowB = el('div');
    function b3(label, fn){
      var b = el('button', null, label);
      b.addEventListener('click', fn);
      return b;
    }
    rowB.appendChild(b3('سجّل', function(){
      var v = inp.value.trim();
      if (!v){ stateLine('اكتب القراءة الأول.'); return; }
      var key = pKey(net, ref, '');
      var p = window.MEAS.getPoint(key) || {};
      UNDO.push({key:key, prev: p.state ? JSON.parse(JSON.stringify(p)) : null});
    updateUndoBtn();
      p.state = 'value'; p.value = v; p.net = net; p.ref = ref; p.kind = p.kind || 'V';
      p.unit = window.MEAS.unitFor(p.kind); p.at = Date.now();
      window.MEAS.setPoint(key, p);
      var st = S.__step;
      tone(st ? (inRange(st, v) !== false) : true);
      stateLine('سجّلت ' + v + ' على ' + ref + (net ? (' (' + net + ')') : ''));
      host.hidden = true;
      if (window.__updateStuck){ try { window.__updateStuck(true); } catch(e){} }
    }));
    rowB.appendChild(b3('إلغاء', function(){ host.hidden = true; }));
    host.appendChild(rowB);
    host.style.left = Math.max(8, Math.min(window.innerWidth - 230, (cx || 100))) + 'px';
    host.style.top = Math.max(8, (window.scrollY + (cy || 100)) - 20) + 'px';
    inp.focus();
    inp.addEventListener('keydown', function(ev){
      if (ev.key === 'Enter'){ ev.preventDefault(); rowB.firstChild.click(); }
      if (ev.key === 'Escape'){ host.hidden = true; }
    });
  }

  function showMenu(items, cx, cy){
    var m = $('ctxMenu');
    if (!m) return;
    m.innerHTML = '';
    items.forEach(function(it){
      var d = el('div', null, it.label);
      d.addEventListener('click', function(){ m.hidden = true; it.fn(); });
      m.appendChild(d);
    });
    m.hidden = false;
    m.style.left = Math.min(window.innerWidth - 190, cx) + 'px';
    m.style.top = (window.scrollY + cy) + 'px';
  }
  document.addEventListener('click', function(ev){
    var m = $('ctxMenu');
    if (m && !m.hidden && !m.contains(ev.target)) m.hidden = true;
    var pc = $('probeCard');
    if (pc && !pc.hidden && !pc.contains(ev.target) && !(ev.target.tagName === 'CANVAS')) pc.hidden = true;
  });

  /* الأوامر الصوتية: رقم = قياس على الخطوة المفتوحة، «التالي» = ينطق الخطوة، اسم نت = بحث */
  function voiceCommand(){
    if (!window.BOARD.speechOk()){ stateLine('المتصفح ده ما بيدعمش الإدخال الصوتي.'); return; }
    stateLine('بسمع… قول قراءة، أو «التالي»، أو اسم نت.');
    window.BOARD.listen('ar-EG', function(text, num){
      var t = String(text || '').trim();
      stateLine('سمعت: "' + t + '"');
      var step = S.__step;
      if (num != null && step){
        rec(step, 'value', String(num));
        stateLine('سمعت "' + t + '" → سجّلت ' + num + ' على ' + (step.ref || step.net));
        return;
      }
      if (/(التالي|اللي بعده|الخطوة الجاية|next)/i.test(t)){
        var st2 = S.__step;
        if (!st2){ speak('مفيش خطوة مفتوحة.'); return; }
        var line = 'الخطوة الجاية: ' + (st2.stage ? st2.stage.stage.ar + '. ' : '')
          + (st2.ref ? ('المكوّن ' + st2.ref + (st2.pin ? (' رجل ' + st2.pin) : '') + '. ') : '')
          + (st2.expected ? ('المفروض ' + st2.expected + '. ') : '') + (st2.why || '');
        speak(line);
        stateLine('بنطق الخطوة الجاية.');
        return;
      }
      var qq = String(t).toUpperCase().replace(/\s+/g, '');
      var hitNet = '';
      if (S.bv && S.bv.nets){
        Object.keys(S.bv.nets).forEach(function(n){
          if (hitNet) return;
          var nn = n.toUpperCase().replace(/[^A-Z0-9]/g, '');
          if (nn && (qq.indexOf(nn) >= 0 || nn.indexOf(qq) >= 0)) hitNet = n;
        });
      }
      var target = hitNet || t;
      if (target && $('q')){
        $('q').value = target;
        S.__drawerNext = false;
        doSearch();
        stateLine('ببحث عن ' + target);
      }
    }, function(st){ if (st) stateLine(st); });
  }

  function showErr(err){ setStatus('فشل التحميل: ' + esc(err && err.message ? err.message : err)); $('barwrap').hidden = true; }

  X.SKIP = SKIP;
  X.UNDO = UNDO;
  X.askModel = askModel;
  X.buildBrief = buildBrief;
  X.computeStep = computeStep;
  X.copyBrief = copyBrief;
  X.copyText = copyText;
  X.flash = flash;
  X.flashMsg = flashMsg;
  X.hookDrop = hookDrop;
  X.inRange = inRange;
  X.markStagePoints = markStagePoints;
  X.netOfComp = netOfComp;
  X.openDrawer = openDrawer;
  X.openStageDrawer = openStageDrawer;
  X.pathLine = pathLine;
  X.probeCard = probeCard;
  X.rec = rec;
  X.renderAiSequence = renderAiSequence;
  X.renderNextCard = renderNextCard;
  X.renderSuggestions = renderSuggestions;
  X.runAi = runAi;
  X.showErr = showErr;
  X.showMenu = showMenu;
  X.sideBadge = sideBadge;
  X.skipStage = skipStage;
  X.speak = speak;
  X.stagePointKey = stagePointKey;
  X.stagePoints = stagePoints;
  X.stagePt = stagePt;
  X.stageVerdict = stageVerdict;
  X.stateLine = stateLine;
  X.tone = tone;
  X.undoLast = undoLast;
  X.updateUndoBtn = updateUndoBtn;
  X.voiceCommand = voiceCommand;
})();
