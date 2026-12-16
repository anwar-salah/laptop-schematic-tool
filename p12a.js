(function(){
  "use strict";
  var X = window.__APPX || (window.__APPX = {});
  if (!X.__call) X.__call = function(n, a){ var f = X[n]; if (typeof f !== "function") throw new Error("module missing: " + n); return f.apply(null, a); };
  function copyText(){ return X.__call("copyText", arguments); }
  function inRange(){ return X.__call("inRange", arguments); }
  function netOfComp(){ return X.__call("netOfComp", arguments); }
  function openDrawer(){ return X.__call("openDrawer", arguments); }
  function probeCard(){ return X.__call("probeCard", arguments); }
  function renderAiCard(){ return X.__call("renderAiCard", arguments); }
  function renderPowerCard(){ return X.__call("renderPowerCard", arguments); }
  function resetBoardScope(){ return X.__call("resetBoardScope", arguments); }
  function setAiOut(){ return X.__call("setAiOut", arguments); }
  function showMenu(){ return X.__call("showMenu", arguments); }
  function stateLine(){ return X.__call("stateLine", arguments); }
  function voiceCommand(){ return X.__call("voiceCommand", arguments); }
  "use strict";
  var S = {pages:[], pdfName:'', lines:[], bv:null, bvName:'', pinNet:{}};
  var $ = function(id){ return document.getElementById(id); };
  function waitPdfjs(){
    return new Promise(function(res, rej){
      var n = 0;
      (function tick(){
        if (window.pdfjsLib){
          try {
            pdfjsLib.GlobalWorkerOptions.workerSrc = (location.protocol === 'file:')
              ? 'vendor/pdf.worker.min.js'
              : 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/legacy/build/pdf.worker.min.js';
          } catch(e){}
          return res();
        }
        if (++n > 300) return rej(new Error('محرك PDF مش محمّل. افتح الصفحة وأنت متصل بالإنترنت، أو استخدم النسخة الأوفلاين.'));
        setTimeout(tick, 100);
      })();
    });
  }

  function seqCardRefresh(){ try { if (window.SEQCARD) window.SEQCARD.render(); } catch(e){} }
  function esc(s){ return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
  function rxEsc(s){ return String(s).replace(/[.*+?^${}()|[\]\\]/g,'\\$&'); }
  function hi(s, t){
    var out = esc(s);
    if (!t) return out;
    try { out = out.replace(new RegExp('('+rxEsc(t)+')','gi'), '<mark>$1</mark>'); } catch(e){}
    return out;
  }
  function norm(s){ return String(s).toUpperCase().replace(/[^A-Z0-9]/g,''); }

  /* أسماء النتس في البوردفيو حساسة لحالة الحرف — بنجيب الاسم الحقيقي من غير ما ندمج أسماء مختلفة */
  function ciNet(name){
    if (!S.bv || !S.bv.nets) return '';
    if (Object.prototype.hasOwnProperty.call(S.bv.nets, name)) return name;
    if (!S.__netCI){
      S.__netCI = {};
      Object.keys(S.bv.nets).forEach(function(n){ var l = String(n).toLowerCase(); if (!(l in S.__netCI)) S.__netCI[l] = n; });
    }
    return S.__netCI[String(name || '').toLowerCase()] || '';
  }
  window.__storageWarn = function(){
    try { stateLine('المتصفح رافض يحفظ البيانات — القياسات هتفضل في الصفحة بس ومش هتتحفظ بعد ما تقفلها.'); } catch(e){}
  };
  function el(tag, cls, txt){ var d = document.createElement(tag); if (cls) d.className = cls; if (txt != null) d.textContent = txt; return d; }
  function mm(v){ return (v*0.0254).toFixed(1); }
  function isDesignator(q){ return /^[A-Z]{1,3}\d{1,4}$/.test(q.toUpperCase()) && !/^(QFN|DFN|SOT|BGA|SOP)/.test(q.toUpperCase()); }

  function setStatus(t){ $('status').innerHTML = t; }

  // ---------------- PDF ----------------
  async function loadPdf(file){
    $('out').innerHTML = '';
    try { if (window.SEQCARD) window.SEQCARD.clear(); } catch(e){}
    $('barwrap').hidden = false;
    setStatus('جاري قراءة ' + esc(file.name) + ' …');
    var buf = await file.arrayBuffer();
    try { await waitPdfjs(); } catch(e){ setStatus('<b style="color:#b3261e">' + esc(e.message) + '</b>'); $('barwrap').hidden = true; return; }
    var pdf = await pdfjsLib.getDocument({data:buf, isEvalSupported:false}).promise;
    var pages = [];
    for (var i=1;i<=pdf.numPages;i++){
      var page = await pdf.getPage(i);
      var tc = await page.getTextContent();
      var lines = [], cur = '', lastY = null;
      for (var k=0;k<tc.items.length;k++){
        var it = tc.items[k];
        if (!it.str) continue;
        var y = it.transform[5];
        if (lastY === null || Math.abs(y - lastY) < 2.5){ cur += (cur ? ' ' : '') + it.str; }
        else { if (cur) lines.push(cur); cur = it.str; }
        lastY = y;
      }
      if (cur) lines.push(cur);
      pages.push({p:i, t:lines.join('\n')});
      $('bar').style.width = Math.round(i*100/pdf.numPages) + '%';
      setStatus('جاري فهرسة النص… صفحة ' + i + ' من ' + pdf.numPages);
    }
    S.pages = pages; S.pdfName = file.name; S.lines = [];
    resetBoardScope();
    pages.forEach(function(pg){
      pg.t.split('\n').filter(function(x){ return !!x; }).forEach(function(s){
        S.lines.push({p:pg.p, s:s, u:s.toUpperCase(), n:norm(s)});
      });
    });
    var chars = pages.reduce(function(a,pg){ return a + pg.t.length; }, 0);
    $('pdfName').textContent = file.name;
    $('barwrap').hidden = true;
    $('searchcard').hidden = false;
    refreshStatus();
    renderChips();
    renderPowerCard(); seqCardRefresh();
    renderAiCard();
    $('q').value = ''; $('q').focus();
  }

  function refreshStatus(){
    var bits = [];
    if (S.pages.length) bits.push('<b>مخطط:</b> ' + esc(S.pdfName) + ' — ' + S.pages.length + ' صفحة مفهرسة');
    if (S.bv) bits.push('<b>بوردفيو:</b> ' + esc(S.bvName) + ' — ' + S.bv.count.comps + ' مكوّن · ' + S.bv.count.nets + ' نت · ' + S.bv.count.pins + ' رجل'
      + (S.bv.hasCoords ? '' : ' (بدون إحداثيات)'));
    setStatus(bits.length ? bits.join(' &nbsp;|&nbsp; ') : 'ما فيه ملفات محمّلة لحد الآن.');
  }

  // ---------------- boardview ----------------
  async function loadBv(file){
    var buf = await file.arrayBuffer();
    var bytes = new Uint8Array(buf);
    var det = window.BVLib.identifyBytes(bytes);
    var kind = det.kind;
    var text = det.text || '';
    /* .fz has no byte signature of its own — name it from the extension, and say so */
    if (kind === 'ثنائي غير معروف' && /\.fz2?$/i.test(file.name || '')) kind = 'FZ (.fz، مشفّر RC6 — من الامتداد)';
    if (kind === 'CST (ثنائي)'){
      try {
        S.bv = window.BVCST.parse(bytes);
        S.bvName = file.name;
        S.pinNet = window.BVLib.pinNetIndex(S.bv);
        $('bvName').textContent = file.name + ' — ' + kind;
        setStatus('اتقرأ بصيغة ' + esc(kind) + ': ' + S.bv.count.comps + ' مكوّن · ' + S.bv.count.nets + ' نت · ' + S.bv.count.pins + ' رجل'
          + (S.bv.tp && S.bv.tp.length ? (' · ' + S.bv.tp.length + ' نقطة قياس') : '') + '. ' + esc(S.bv.unitNote || ''));
        refreshStatus(); $('searchcard').hidden = false; renderChips(); renderAiCard(); renderPowerCard(); seqCardRefresh();
        if ($('q').value.trim()) doSearch();
        stateLine('البوردفيو اتقرأ بصيغة ' + kind + '.');
        return;
      } catch(e){
        setStatus('الصيغة ' + esc(kind) + ' اتشخّصت، بس القراءة فشلت: ' + esc(e.message));
        return;
      }
    }
    if (kind === 'Landrex BDV (مشفّر نصيًا)'){
      try {
        S.bv = window.BVBDV.parse(bytes);
        S.bvName = file.name;
        S.pinNet = window.BVLib.pinNetIndex(S.bv);
        $('bvName').textContent = file.name + ' — ' + kind;
        setStatus('اتقرأ بصيغة ' + esc(kind) + ': ' + S.bv.count.comps + ' مكوّن · ' + S.bv.count.nets + ' نت · ' + S.bv.count.pins + ' رجل'
          + (S.bv.tp && S.bv.tp.length ? (' · ' + S.bv.tp.length + ' نقطة قياس') : '') + '. ' + esc(S.bv.unitNote || ''));
        refreshStatus(); $('searchcard').hidden = false; renderChips(); renderAiCard(); renderPowerCard(); seqCardRefresh();
        if ($('q').value.trim()) doSearch();
        stateLine('البوردفيو اتقرأ بصيغة ' + kind + '.');
        return;
      } catch(e){
        setStatus('الصيغة ' + esc(kind) + ' اتشخّصت، بس القراءة فشلت: ' + esc(e.message));
        return;
      }
    }
    if (kind === 'BVR نصي (BVRAW_FORMAT_1)'){
      try {
        S.bv = window.BVBVR.parse(text);
        S.bvName = file.name;
        S.pinNet = window.BVLib.pinNetIndex(S.bv);
        $('bvName').textContent = file.name + ' — ' + kind;
        setStatus('اتقرأ بصيغة ' + esc(kind) + ': ' + S.bv.count.comps + ' مكوّن · ' + S.bv.count.nets + ' نت · ' + S.bv.count.pins + ' رجل'
          + (S.bv.tp && S.bv.tp.length ? (' · ' + S.bv.tp.length + ' نقطة قياس') : '') + '.');
        refreshStatus(); $('searchcard').hidden = false; renderChips(); renderAiCard(); renderPowerCard(); seqCardRefresh();
        if ($('q').value.trim()) doSearch();
        stateLine('البوردفيو اتقرأ بصيغة ' + kind + '.');
        return;
      } catch(e){
        setStatus('الصيغة ' + esc(kind) + ' اتشخّصت، بس القراءة فشلت: ' + esc(e.message));
        return;
      }
    }
    if (kind === 'BRDOUT / Great Guo (نص)'){
      try {
        S.bv = window.BVGG.parse(text);
        S.bvName = file.name;
        S.pinNet = window.BVLib.pinNetIndex(S.bv);
        $('bvName').textContent = file.name + ' — ' + kind;
        setStatus('اتقرأ بصيغة ' + esc(kind) + ': ' + S.bv.count.comps + ' مكوّن · ' + S.bv.count.nets + ' نت · ' + S.bv.count.pins + ' رجل'
          + (S.bv.tp && S.bv.tp.length ? (' · ' + S.bv.tp.length + ' نقطة قياس') : '')
          + '. ' + esc(S.bv.unitNote || ''));
        refreshStatus(); $('searchcard').hidden = false; renderChips(); renderAiCard(); renderPowerCard(); seqCardRefresh();
        if ($('q').value.trim()) doSearch();
        stateLine('البوردفيو اتقرأ بصيغة ' + kind + '.');
        return;
      } catch(e){
        setStatus('الصيغة ' + esc(kind) + ' اتشخّصت، بس القراءة فشلت: ' + esc(e.message) + ' — اشتغل من المخطط PDF، أو حوّل الملف لـ GENCAD.');
        $('bvName').textContent = file.name + ' — ' + kind + ' (فشل)';
        var q1 = $('q'); if (q1){ q1.focus(); if (q1.select) q1.select(); }
        return;
      }
    }
    if (kind !== 'GENCAD'){
      $('bvName').textContent = file.name + ' — ' + kind;
      var fm = window.BVLib.formats();
      var why;
      if (kind.indexOf('TestLink') === 0) why = 'الملف TestLink ثنائي ونصوصه مشفّرة، والقارئ بتاعه لسه مش مبني هنا.';
      else if (kind.indexOf('BV (') === 0) why = 'ده ملف قاعدة بيانات Jet/Access اللي بيستخدمه برنامج BV، وقارئه مش مبني هنا.';
      else if (kind.indexOf('XZZPCB') >= 0) why = 'ده ملف Landrex XZZPCB (.pcb)، مشفّر DES بمفتاح خاص بكل ملف — بنشخّصه ومش بنقراه.';
      else if (kind.indexOf('FZ (') === 0) why = 'ده ملف FZ: مشفّر RC6 وبعده ضغط zlib، ومحتاج مفتاح الملف — بنشخّصه من الامتداد ومش بنقراه.';
      else if (kind.indexOf('Allegro') === 0) why = 'الملف Allegro ثنائي، وقارئه مش مبني هنا.';
      else if (kind === 'ZIP مضغوط') why = 'ده أرشيف مضغوط — فك الضغط الأول وبعدين حمّل الملف اللي جواه.';
      else if (kind === 'ثنائي غير معروف') why = 'الملف ثنائي ومفيش فيه بصمة صيغة نعرفها (GENCAD أو BRDOUT أو BVR أو BDV أو CST).';
      else why = 'اتشخّص كنص، بس مش GENCAD ولا BRDOUT ولا BVR.';
      setStatus('الصيغة اللي اتشخّصت: ' + esc(kind) + '. ' + why + ' بنقرا: ' + esc(fm.read.join('، ')) + '. مش بنقرا: '
        + esc(fm.notRead.join(' — ')) + '. الشغل هيكمل من المخطط PDF — ابحث بالنت أو برقم المكوّن من خانة البحث.');
      var qq = $('q');
      if (qq){ qq.focus(); if (qq.select) qq.select(); }
      return;
    }
    try {
      S.bv = window.BVLib.parseGenCAD(text);
      S.bvName = file.name;
      resetBoardScope();
      S.pinNet = window.BVLib.pinNetIndex(S.bv);
      $('bvName').textContent = file.name;
      refreshStatus();
      $('searchcard').hidden = false;
      renderChips();
      renderAiCard();
      renderPowerCard(); seqCardRefresh();
      if ($('q').value.trim()) doSearch();
    } catch(e){
      $('bvName').textContent = file.name;
      setStatus('فشل قراءة البوردفيو: ' + esc(e.message));
    }
  }

  // ---------------- chips ----------------
  function renderChips(){
    var host = $('chips'); host.innerHTML = '';
    var counts = {};
    S.lines.forEach(function(L){
      (L.s.match(/[+]?[A-Z0-9][A-Z0-9_+#.\-]{2,}/g) || []).forEach(function(t){
        if (!/[A-Z]/.test(t) || t.length < 4) return;
        counts[t] = (counts[t] || 0) + 1;
      });
    });
    var list = Object.keys(counts).filter(function(t){ return t.charAt(0) === '+' && counts[t] > 1; })
      .sort(function(a,b){ return counts[b]-counts[a]; }).slice(0,6);
    list.forEach(function(t){
      var c = el('span','chip', t);
      c.addEventListener('click', function(){ $('q').value = t; doSearch(); });
      host.appendChild(c);
    });
  }

  // ---------------- search ----------------
  function doSearch(){
    var q = $('q').value.trim();
    var out = $('out'); out.innerHTML = '';
    if (!q) return;
    if (!S.pages.length && !S.bv){ out.appendChild(msg('حمّل ملف PDF أو بوردفيو الأول.')); return; }

    var qu = q.toUpperCase(), qn = norm(q);
    var exact = [], near = [];
    var des = /^[A-Z]{1,3}\d{2,4}$/.test(qu);
    S.lines.forEach(function(L){
      if (des ? window.hasToken(L.s, q) : L.u.indexOf(qu) >= 0) exact.push(L);
      else if (!des && qn.length >= 4 && L.n.indexOf(qn) >= 0) near.push(L);
    });
    S.current = q;
    var netName = S.bv ? ciNet(q) : '';
    var netHit = netName ? S.bv.nets[netName] : null;
    var compHit = S.bv && S.bv.comp[q.toUpperCase()];

    var sum = el('div','sum');
    var bits = [];
    if (exact.length) bits.push('<bdi><b>' + exact.length + '</b> سطر</bdi> · <bdi><b>' + pagesOf(exact).length + '</b> صفحة</bdi>');
    if (near.length) bits.push('<bdi><b>' + near.length + '</b> سطر باسم قريب</bdi>');
    if (netHit) bits.push('نت في البوردفيو');
    if (compHit) bits.push('مكوّن في البوردفيو');
    sum.innerHTML = bits.length
      ? 'النتيجة لـ <b>' + esc(q) + '</b>: ' + bits.join(' · ')
      : 'لا نتائج لـ <b>' + esc(q) + '</b> في الملفات المحمّلة.';
    out.appendChild(sum);

    if (netHit) out.appendChild(netPanel(netName));
    if (compHit) out.appendChild(compCard(q.toUpperCase()));
    if (exact.length) renderPages(exact, q);
    if (near.length && (!exact.length || exact.length < 6)){
      var h = el('div','sum');
      h.innerHTML = 'أسماء <b>قريبة</b> (بدون + أو _) — مش نفس الاسم بالضرورة:';
      out.appendChild(h); renderPages(near, q);
    }
    if (!bits.length) out.appendChild(msg('جرّب جزء من الاسم أو رقم مكوّن.'));
  }

  function pagesOf(lines){
    var seen = {}, order = [];
    lines.forEach(function(L){ if (!seen[L.p]){ seen[L.p]=1; order.push(L.p); } });
    return order.sort(function(a,b){ return a-b; });
  }

  function renderPages(lines, q){
    var out = $('out'), map = {};
    lines.forEach(function(L){ (map[L.p] = map[L.p] || []).push(L); });
    pagesOf(lines).slice(0,40).forEach(function(p){
      var box = el('div','pg');
      var h = el('h3');
      h.innerHTML = '<span class="n">صفحة ' + p + '</span><span>' + map[p].length + ' سطر</span>';
      box.appendChild(h);
      map[p].slice(0,12).forEach(function(L){
        var d = el('div','ln'); d.innerHTML = hi(L.s, q); box.appendChild(d);
      });
      if (map[p].length > 12){
        var m = el('div','more','عرض بقية السطور (' + (map[p].length-12) + ')');
        m.addEventListener('click', function(){
          map[p].slice(12).forEach(function(L){ var d = el('div','ln'); d.innerHTML = hi(L.s, q); box.appendChild(d); });
          m.remove();
        });
        box.appendChild(m);
      }
      out.appendChild(box);
    });
    var n = pagesOf(lines).length;
    if (n > 40) out.appendChild(msg('عرضت أول 40 صفحة من أصل ' + n + ' صفحة.'));
    if (S.__drawerNext){
      S.__drawerNext = false;
      try { openDrawer(q, function(body){ while (out.firstChild) body.appendChild(out.firstChild); }); } catch(e){}
    }
  }

  // ---------------- net panel ----------------
  function netPanel(net){
    var bv = S.bv, a = window.BVLib.analyse(bv, S.pinNet, net);
    var box = el('div','card');
    var h = el('div');
    h.style.cssText = 'font-weight:600;font-size:16px;margin-bottom:2px';
    h.innerHTML = 'تحليل النت <span class="tag" style="font-size:14px">' + esc(net) + '</span> — <b>' + a.nodes.length + '</b> رجل';
    box.appendChild(h);

    var mp = window.BVLib.measurePoint(bv, net);
    if (mp){
      var mbox = el('div','okbox');
      if (mp.kind === 'testpoint'){
        mbox.innerHTML = '<b>نقطة القياس:</b> test point <span class="tag">' + esc(mp.name) + '</span> — ' + (mp.side === 'T' ? 'TOP' : 'BOTTOM')
          + '<br><span class="meas">X ' + mp.x + ' mm · Y ' + mp.y + ' mm</span>'
          + (mp.count > 1 ? '<br><span class="muted">في ' + mp.count + ' نقاط بنفس الاسم على البورد — دي أولها في الملف.</span>' : '');
      } else {
        mbox.innerHTML = '<b>نقطة القياس:</b> <span class="tag">' + esc(mp.ref) + '</span> رجل <span class="tag">' + esc(mp.pin) + '</span>'
          + (mp.value ? ' — ' + esc(mp.value) : '')
          + (mp.x != null ? '<br><span class="meas">X ' + mp.x + ' mm · Y ' + mp.y + ' mm · ' + (mp.side === 'T' ? 'TOP' : 'BOTTOM') + '</span>'
                          : '<br><span class="muted">بدون إحداثيات في هذا الملف</span>');
      }
      box.appendChild(mbox);
      var addBtn = el('button', null, 'أضف للقياسات');
      addBtn.style.cssText = 'margin-top:8px;padding:7px 14px;border-radius:8px;border:1px solid var(--brand);background:#fff;color:var(--brand);cursor:pointer;font-weight:600;font-size:13px';
      addBtn.addEventListener('click', function(){
        window.MEAS.add({label:'قياس ' + net, net:net, ref:(mp.kind==='testpoint'?mp.name:mp.ref), pin:(mp.pin||''),
                         lo:null, hi:null, unit:'V'});
      });
      box.appendChild(addBtn);
    }

    var g = el('div','grid');
    // series
    var s1 = el('div','an');
    var h1 = el('h5'); h1.appendChild(el('span',null,'عناصر التوالي')); h1.appendChild(el('span','cnt',String(a.series.length)));
    s1.appendChild(h1);
    if (a.series.length){
      var tb = el('table');
      tb.innerHTML = '<thead><tr><th>المكوّن</th><th>القيمة</th><th>النت التاني</th></tr></thead>';
      var tbody = el('tbody');
      a.series.slice(0,20).forEach(function(s){
        var tr = el('tr'), td = el('td');
        var tg = el('span','tag click', s.ref);
        tg.addEventListener('click', function(){ $('q').value = s.ref; doSearch(); });
        td.appendChild(tg); tr.appendChild(td);
        tr.appendChild(el('td','mono', s.v || '—'));
        var td3 = el('td'); var tn = el('span','tag click', s.to);
        tn.addEventListener('click', function(){ $('q').value = s.to; doSearch(); });
        td3.appendChild(tn); tr.appendChild(td3);
        tbody.appendChild(tr);
      });
      tb.appendChild(tbody); s1.appendChild(tb);
      if (a.series.length > 20) s1.appendChild(el('div','muted','… و ' + (a.series.length-20) + ' عنصر آخر'));
    } else s1.appendChild(el('div','muted','مفيش عنصر توالي.'));
    g.appendChild(s1);

    // ground
    var s2 = el('div','an');
    var h2 = el('h5'); h2.appendChild(el('span',null,'شورت للأرضي')); h2.appendChild(el('span','cnt',String(a.direct.length + a.caps.length)));
    s2.appendChild(h2);
    if (a.direct.length){
      var w = el('div','warnbox');
      w.innerHTML = '<b>عناصر غير مكثفات بين النت والأرضي:</b> <span style="direction:ltr;unicode-bidi:isolate">'
        + a.direct.slice(0,8).map(function(d){ return d.ref + ' (' + (d.v||'') + ')'; }).join(' · ') + '</span>';
      s2.appendChild(w);
    }
    if (a.caps.length){
      s2.appendChild(el('div','muted','مكثفات الأرضي (' + a.caps.length + ') — مرشّحي الشورت، ابدأ بأكبرها وأقربها لمصدر النت:'));
      var cd = el('div','muted', a.caps.slice(0,14).map(function(c){ return c.ref + ' ' + (c.v||''); }).join(' · ') + (a.caps.length>14?' …':''));
      cd.style.cssText = 'direction:ltr;text-align:left;margin-top:4px';
      s2.appendChild(cd);
    }
    if (!a.direct.length && !a.caps.length) s2.appendChild(el('div','muted','مفيش أي مكوّن بين النت والأرضي في الملف.'));
    g.appendChild(s2);

    // branches
    var s3 = el('div','an');
    var h3 = el('h5'); h3.appendChild(el('span',null,'الفروع (مسار DC)')); h3.appendChild(el('span','cnt',String(a.branches.length)));
    s3.appendChild(h3);
    if (a.branches.length){
      var ul = el('ul');
      a.branches.slice(0,12).forEach(function(b){
        var li = el('li');
        li.appendChild(el('span','tag', b.ref));
        li.appendChild(document.createTextNode(' ' + (b.v||'') + ' ← '));
        var tg = el('span','tag click', b.to);
        tg.addEventListener('click', function(){ $('q').value = b.to; doSearch(); });
        li.appendChild(tg);
        li.appendChild(document.createTextNode(' (' + ((bv.nets[b.to]||[]).length) + ' رجل)'));
        ul.appendChild(li);
      });
      s3.appendChild(ul);
    } else s3.appendChild(el('div','muted','مفيش فروع عبر ملف/فيوز/0Ω.'));
    if (a.rest.length) s3.appendChild(el('div','muted','+ ' + a.rest.length + ' مقاومة/مكثف توالي (مش مسار قدرة).'));
    g.appendChild(s3);

    // loads
    var s4 = el('div','an');
    var h4 = el('h5'); h4.appendChild(el('span',null,'الأحمال (أطراف IC)')); h4.appendChild(el('span','cnt',String(a.loads.length)));
    s4.appendChild(h4);
    if (a.loads.length){
      var ul2 = el('ul');
      a.loads.slice(0,12).forEach(function(l){
        var li = el('li');
        var tg = el('span','tag click', l.ref);
        tg.addEventListener('click', function(){ $('q').value = l.ref; doSearch(); });
        li.appendChild(tg);
        li.appendChild(document.createTextNode(' — ' + (l.v || 'بدون قيمة') + ' (' + l.pins + ' رجل)'));
        ul2.appendChild(li);
      });
      s4.appendChild(ul2);
    } else s4.appendChild(el('div','muted','مفيش IC على النت.'));
    s4.appendChild(el('div','muted','مكوّنات طرفين على النت: ' + a.passives));
    g.appendChild(s4);
    box.appendChild(g);

    // all pads
    var det = el('details');
    det.appendChild(el('summary', null, 'كل الأرجل على النت (' + a.nodes.length + ')'));
    var tb2 = el('table');
    tb2.innerHTML = '<thead><tr><th>المكوّن</th><th class="mono">الرجل</th><th>الوجه</th><th class="mono">X mm</th><th class="mono">Y mm</th><th>القيمة</th></tr></thead>';
    var tb2b = el('tbody');
    a.nodes.slice(0,200).forEach(function(nd){
      var c = bv.comp[nd[0]] || {n:{}, l:'T', v:''};
      var pin = c.n ? c.n[nd[1]] : null;
      var tr = el('tr'), td = el('td');
      var tg = el('span','tag click', nd[0]);
      tg.addEventListener('click', function(){ $('q').value = nd[0]; doSearch(); });
      td.appendChild(tg); tr.appendChild(td);
      tr.appendChild(el('td','mono', nd[1]));
      tr.appendChild(el('td', null, c.l === 'T' ? 'TOP' : 'BOTTOM'));
      tr.appendChild(el('td','mono', (pin && bv.hasCoords) ? mm(pin[0]) : '—'));
      tr.appendChild(el('td','mono', (pin && bv.hasCoords) ? mm(pin[1]) : '—'));
      tr.appendChild(el('td','mono', c.v || '—'));
      tb2b.appendChild(tr);
    });
    tb2.appendChild(tb2b); det.appendChild(tb2);
    box.appendChild(det);
    return box;
  }

  // ---------------- component card ----------------
  function compCard(ref){
    var bv = S.bv, c = bv && bv.comp[ref];
    var pages = [];
    S.pages.forEach(function(pg){ if (window.hasToken(pg.t, ref)) pages.push(pg.p); });
    var card = el('div','card');
    var t = el('div');
    t.style.cssText = 'font-weight:600;font-size:16px';
    t.innerHTML = '<span class="tag" style="font-size:14px">' + esc(ref) + '</span>';
    card.appendChild(t);
    var kv = el('div','kv');
    function row(k,v,mono){
      kv.appendChild(el('div',null,k));
      var d = el('div', null, v);
      if (mono) d.style.cssText = 'direction:ltr;text-align:left;font-family:Consolas,monospace';
      kv.appendChild(d);
    }
    if (c){
      row('القيمة', c.v || '—', true);
      row('الباكدج', c.p || '—', true);
      row('الوجه', c.l === 'T' ? 'TOP' : 'BOTTOM');
      row('الإحداثيات', bv.hasCoords ? ('X ' + mm(c.x) + ' mm · Y ' + mm(c.y) + ' mm') : 'الملف بدون إحداثيات', true);
      row('عدد الأرجل', String(Object.keys(c.n||{}).length));
    } else {
      row('البوردفيو', 'المكوّن مش موجود في ملف البوردفيو المحمّل');
    }
    row('صفحات المخطط', pages.length ? pages.join(', ') : 'لا ظهور في المخطط', true);
    card.appendChild(kv);

    if (c){
      var rows = [];
      Object.keys(bv.nets).forEach(function(net){
        bv.nets[net].forEach(function(nd){ if (nd[0] === ref) rows.push([net, nd[1]]); });
      });
      if (rows.length){
        var tb = el('table');
        tb.innerHTML = '<thead><tr><th>النت</th><th class="mono">الرجل</th></tr></thead>';
        var tbody = el('tbody');
        rows.slice(0,50).forEach(function(r){
          var tr = el('tr'), td = el('td');
          var a = el('span','tag click', r[0]);
          a.addEventListener('click', function(){ $('q').value = r[0]; doSearch(); });
          td.appendChild(a); tr.appendChild(td);
          tr.appendChild(el('td','mono', r[1]));
          tbody.appendChild(tr);
        });
        tb.appendChild(tbody); card.appendChild(tb);
        if (rows.length > 50) card.appendChild(el('div','muted','… و ' + (rows.length-50) + ' رجل أخرى'));
      }
    }
    return card;
  }

  function msg(t){ var d = el('div','card empty'); d.textContent = t; return d; }


  // ---------------- power sequence panel (file + inference + model) ----------------
  var STAGES = [
    {key:'vin',  ar:'جهد الدخل والحماية', net:/^\+?(VIN|DCIN|DC_IN|AD\+|B\+|PWR_SRC|V_ADP|ACIN|19V)/i, ex:/(CORE|PLL|PHASE|_SW|SENSE|PRIM|VCCIO|^VIN_?\d|_1VS)/i, lo:19, hi:20, gen:'راجع الشاحن والمقبس وحماية الدخل (موسفتات ومقاومة الحسّاس).'},
    {key:'acok', ar:'ACOK من الشاحن', net:/(ACOK|AC_DET|ACDET|DCIN_CHG)/i, lo:2.9, hi:3.4, gen:'راجع IC الشاحن ومقسّم ACDET ولحامه.'},
    {key:'alw3', ar:'+3VALW (دائم)', net:/(3VALW|3\.3V_ALW|3V_ALW|3VSUS|3V_ALWP)/i, lo:3.2, hi:3.4, gen:'راجع مولد 3V الدائم: EN، الملف، الفيدباك.'},
    {key:'alw5', ar:'+5VALW (دائم)', net:/(5VALW|5V_ALW|5VSUS|5V_ALWP)/i, lo:4.85, hi:5.15, gen:'راجع مولد 5V الدائم: EN، الملف، الفيدباك.'},
    {key:'ec',   ar:'تغذية الـ EC', net:/(VALW_EC|3V_EC|EC_VCC|VCC_EC|EC_3V)/i, ex:/(PLL|CORE|SENSE)/i, lo:3.2, hi:3.4, gen:'راجع مسار تغذية الـ EC ومفتاحه.'},
    {key:'slp4', ar:'SLP_S4#', net:/(SLP_S4|SUSC(?!LK))/i, lo:3.2, hi:3.4, gen:'الـ EC/PCH لا يطلق S4: راجع RSMRST وتغذية الـ EC.'},
    {key:'slp3', ar:'SLP_S3#', net:/(SLP_S3|SUSB)/i, lo:3.2, hi:3.4, gen:'راجع مسار التشغيل من الـ EC و VR_ON.'},
    {key:'vcore',ar:'VCORE', net:/(VCORE|VCC_CORE|VCCCORE|VDDCR_CPU|CPU_CORE)/i, lo:0.6, hi:1.1, gen:'راجع VR_ON ومراحل التغذية والملفات.'},
    {key:'plt',  ar:'PLTRST#', net:/(PLTRST|PLT_RST)/i, lo:3.2, hi:3.4, gen:'راجع SYS_PWROK / DRAM_PWROK ودائرة الـ EC.'}
  ];

  function pickNet(board, re, ex){
    var cands = [];
    function ok(n){ return !ex || !ex.test(n); }
    if (board.bv){
      Object.keys(board.bv.nets).forEach(function(n){
        if (re.test(n) && ok(n)) cands.push({net:n, nodes:(board.bv.nets[n]||[]).length, src:'file'});
      });
    }
    if (!cands.length && S.pages.length){
      var counts = {};
      S.lines.forEach(function(L){
        (L.s.match(/[+]?[A-Z0-9][A-Z0-9_+#.\-]{2,}/g) || []).forEach(function(t){
          if (re.test(t) && ok(t)) counts[t] = (counts[t]||0)+1;
        });
      });
      Object.keys(counts).forEach(function(n){ cands.push({net:n, nodes:counts[n], src:'file'}); });
    }
    cands.sort(function(a,b){ return b.nodes - a.nodes; });
    return cands[0] || null;
  }

  function pageOf(q){
    for (var i=0;i<S.pages.length;i++){
      if (window.hasToken(S.pages[i].t, q)) return S.pages[i].p;
    }
    return null;
  }

  function buildStages(){
    var pageLines = {};
    S.pages.forEach(function(pg){ pageLines[pg.p] = pg.t.split('\n').filter(function(x){ return !!x; }); });
    var inf = window.POWER.infer(S.bv, pageLines);
    var rows = [];
    STAGES.forEach(function(st){
      var hit = pickNet({bv:S.bv}, st.net, st.ex);
      var row = {stage:st, net:hit? hit.net : '', src:'file', model:null, inf:null};
      if (!hit) row.src = 'generic';
      // measure point from the boardview when we have one
      if (row.net && S.bv) row.mp = window.BVLib.measurePoint(S.bv, row.net);
      // matching inferred stage: an IC whose output rail matches this net family
      inf.stages.forEach(function(is){
        if (!row.inf && is.out && st.net.test(is.out)) row.inf = is;
      });
      row.page = row.net ? pageOf(row.net) : null;
      /* expected range: from this board's own file only.
         لو الملف مش مغطي المرحلة، مفيش رقم — بنقول «غير معروف» بدل ما نملأه من قالب عام. */
      var v = window.BVLib.railVolts(row.net || '');
      if (v != null){
        var tol = v >= 10 ? 0.6 : (v >= 4 ? 0.15 : 0.1);
        row.nominal = v;
        row.tol = tol;
        row.lo = +(v-tol).toFixed(2); row.hi = +(v+tol).toFixed(2);
        /* الاسم من الملف، لكن المدى نفسه محسوب — المخططات مش بتكتب ± غالبًا */
        row.rangeSrc = 'name';
      } else if (row.net){
        row.lo = null; row.hi = null; row.rangeSrc = 'unknown';   /* نت موجود بس مش باين منه جهد */
      } else {
        row.lo = null; row.hi = null; row.rangeSrc = 'unknown';   /* مفيش نت من الملف */
      }
      row.unknown = (row.rangeSrc === 'unknown');
      rows.push(row);
    });
    return {rows:rows, signals:inf.signals};
  }

  function renderBoardCard(){
    var host = $('boardcard');
    if (!host) return;
    if (!S.bv || !S.bv.hasCoords){
      host.hidden = false;
      host.innerHTML = '';
      var hh = el('div');
      hh.style.cssText = 'font-weight:700;font-size:16px;margin-bottom:4px';
      hh.textContent = 'رسم البورد';
      host.appendChild(hh);
      var fm2 = window.BVLib.formats();
      host.appendChild(el('div','muted','الرسم محتاج بوردفيو بإحداثيات. بنقرا: ' + fm2.read.join('، ') + '.'));
      host.appendChild(el('div','muted','مش بنقرا: ' + fm2.notRead.join(' — ') + '.'));
      if (S.bv && !S.bv.hasCoords) host.appendChild(el('div','muted','الملف المحمّل مفيهوش إحداثيات كفاية للرسم.'));
      return;
    }
    host.hidden = false;
    host.innerHTML = '';
    var h = el('div');
    h.style.cssText = 'font-weight:700;font-size:16px;margin-bottom:2px';
    h.textContent = 'رسم البورد';
    host.appendChild(h);
    host.appendChild(el('div','muted','النقط دي مواقع المكوّنات من ملف البوردفيو (TOP بلون أزرق، BOTTOM بلون دهبي)، والإطار المتقطّع هو مدى إحداثيات الرجول — مش شكل البورد الحقيقي. ما فيه دوران ولا أبعاد باكدج، فالمواقع تقريبية.'));

    var cv = document.createElement('canvas');
    cv.width = 980; cv.height = 420;
    cv.style.cssText = 'width:100%;max-width:980px;border:1px solid var(--line);border-radius:10px;margin-top:10px;cursor:crosshair;display:block';
    host.appendChild(cv);

    var row = el('div');
    row.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:8px';
    function b2(label, fn, primary){
      var b = el('button', null, label);
      b.style.cssText = 'padding:6px 12px;border-radius:8px;cursor:pointer;font-size:12.5px;font-weight:600;'
        + (primary ? 'border:0;background:var(--brand);color:#fff' : 'border:1px solid var(--brand);background:#141a21;color:var(--brand2)');
      b.addEventListener('click', fn);
      return b;
    }
    function redraw(){ window.BOARD.draw(cv, S.bv, S.current && S.bv.comp[S.current] ? S.current : '', function(ref){ if (ref){ $('q').value = ref; S.__drawerNext = true; doSearch(); } }); }
    function ptCoord(ref){
      if (!S.bv || !ref) return null;
      var c = S.bv.comp[ref];
      if (c && c.x != null) return {x:c.x, y:c.y, side:(c.l === 'B' ? 'B' : 'T')};
      return null;
    }
    function markersFor(){
      var out = [], step = S.__step;
      if (S.__stageView && S.__stageView.length){
        S.__stageView.forEach(function(pt, i){
          out.push({x:pt.x, y:pt.y, side:pt.side || 'T', state:(i === 0 ? 'cur' : 'next'), rank:(i + 1),
                    label:(pt.name || pt.ref || '') + (pt.expected ? (' · ' + pt.expected) : '')});
        });
        return out;
      }
      if (!S.bv || !step) return out;
      var cur = step.ref ? ptCoord(step.ref) : null;
      if (!cur && step.net){
        var mp = window.BVLib.measurePoint(S.bv, step.net);
        if (mp && mp.x != null) cur = {x:mp.x / 0.0254, y:mp.y / 0.0254, side:(mp.side === 'B' ? 'B' : 'T')};
      }
      if (cur) out.push({x:cur.x, y:cur.y, side:cur.side, state:'cur', label:(step.ref || step.net || '')});
      if (step.stage && step.net){
        var items = [];
        try { items = window.FAULT.rank(S.bv, S.pinNet, step.net); } catch(e){}
        var n = 2;
        for (var i = 0; i < items.length && n < 4; i++){
          var it = items[i];
          if (step.ref && it.ref === step.ref) continue;
          var pp = window.MEAS.getPoint(pKey(step.net, it.ref, it.pin || '')) || {};
          if (pp.state) continue;
          var cd = ptCoord(it.ref);
          if (!cd) continue;
          out.push({x:cd.x, y:cd.y, side:cd.side, state:'next', rank:n, label:it.ref});
          n++;
        }
      }
      var all = window.MEAS.allPoints();
      Object.keys(all).forEach(function(k){
        var pp2 = all[k];
        if (!pp2 || !pp2.state || !pp2.ref || pp2.net !== step.net) return;
        var c2 = ptCoord(pp2.ref);
        if (!c2) return;
        var ok = pp2.state === 'present' || (pp2.state === 'value' && inRange(step, pp2.value) === true);
        out.push({x:c2.x, y:c2.y, side:c2.side, state: ok ? 'done-ok' : 'done-bad', label:pp2.ref});
      });
      return out;
    }
    window.__focusNow = function(){
      var mk = [];
      try { mk = markersFor(); window.BOARD.setMarkers(mk); } catch(e){}
      var cur = null;
      mk.forEach(function(m){ if (!cur && m.state === 'cur') cur = m; });
      if (cur){
        try { window.BOARD.focusOn(cv, S.bv, cur.x, cur.y, cur.side, 2.4); } catch(e){}
        S.__focusSig = cur.label + '@' + Math.round(cur.x) + ',' + Math.round(cur.y);
      }
      redraw();
    };
    window.__redrawBoard = function(){
      cv.side = (S.__step && S.__step.side) ? S.__step.side : 'T';
      var mk = [];
      try { mk = markersFor(); window.BOARD.setMarkers(mk); } catch(e){}
      var cur = null;
      mk.forEach(function(m){ if (!cur && m.state === 'cur') cur = m; });
      var sig = cur ? (cur.label + '@' + Math.round(cur.x) + ',' + Math.round(cur.y)) : '';
      if (cur && sig !== S.__focusSig){
        /* نقطة جديدة: نزوّم ونوسّط عليها بدل ما تفضل برة الشاشة */
        S.__focusSig = sig;
        try { window.BOARD.focusOn(cv, S.bv, cur.x, cur.y, cur.side, 2.4); } catch(e){}
      }
      redraw();
    };
    row.appendChild(b2('تكبير +', function(){ window.BOARD.zoomBy(1.25); redraw(); }, false));
    row.appendChild(b2('تصغير −', function(){ window.BOARD.zoomBy(0.8); redraw(); }, false));
    row.appendChild(b2('إعادة الضبط', function(){ window.BOARD.reset(); redraw(); }, false));
    row.appendChild(b2('ركّز على النقطة', function(){
      if (window.__focusNow) window.__focusNow();
      else { window.BOARD.reset(); redraw(); }
    }, false));
    row.appendChild(b2('🎤 اسمع (قياس / التالي / اسم نت)', function(){ voiceCommand(); }, true));
    row.appendChild(b2('🎤 قراءة صوتية (عربي)', function(){ voice('ar-EG'); }, false));
    row.appendChild(b2('🎤 English', function(){ voice('en-US'); }, false));
    row.appendChild(b2('احفظ كمرجع بورد سليم', function(){ saveRef(); }, false));
    try { window.__redrawBoard(); } catch(e){}
    row.appendChild(b2('قارن بأقرب مرجع', function(){ cmpRef(); }, false));
    host.appendChild(row);
    var note = el('div','muted');
    note.style.cssText = 'font-size:12.5px;margin-top:6px;white-space:pre-wrap';
    host.appendChild(note);

    redraw();

    cv.addEventListener('mousemove', function(ev){
      var rc = cv.getBoundingClientRect();
      var ref2 = window.BOARD.nearest(cv, S.bv, ev.clientX - rc.left, ev.clientY - rc.top);
      if (ref2 !== S.__hoverRef){
        S.__hoverRef = ref2;
        try { window.BOARD.setHover(ref2); } catch(e){}
        redraw();
        var tip = $('probeTip');
        if (ref2){
          if (!tip){
            tip = el('div'); tip.id = 'probeTip';
            tip.style.cssText = 'position:absolute;z-index:75;background:#0c1116;border:1px solid #2a4a63;border-radius:7px;padding:4px 8px;font-size:12px;pointer-events:none;color:#e9eef4';
            document.body.appendChild(tip);
          }
          var nn = netOfComp(ref2);
          var lastR = '';
          var ap = window.MEAS.allPoints();
          Object.keys(ap).forEach(function(k){ if (ap[k] && ap[k].ref === ref2 && ap[k].value) lastR = ap[k].value + (ap[k].unit || ''); });
          tip.textContent = ref2 + (nn ? (' · ' + nn) : '') + (lastR ? (' · آخر قراءة ' + lastR) : ' · لسه ما اتقاسش');
          tip.style.left = (ev.pageX + 14) + 'px';
          tip.style.top = (ev.pageY + 10) + 'px';
          tip.hidden = false;
        } else if (tip) tip.hidden = true;
      } else if (ref2){
        var tip2 = $('probeTip');
        if (tip2){ tip2.style.left = (ev.pageX + 14) + 'px'; tip2.style.top = (ev.pageY + 10) + 'px'; }
      }
    });
    cv.addEventListener('mouseleave', function(){
      var tip3 = $('probeTip'); if (tip3) tip3.hidden = true;
      if (S.__hoverRef){ S.__hoverRef = ''; try { window.BOARD.setHover(''); } catch(e){} redraw(); }
    });
    cv.addEventListener('contextmenu', function(ev){
      ev.preventDefault();
      var rc2 = cv.getBoundingClientRect();
      var ref3 = window.BOARD.nearest(cv, S.bv, ev.clientX - rc2.left, ev.clientY - rc2.top);
      if (!ref3) return;
      var nn2 = netOfComp(ref3);
      showMenu([
        {label:'أضف قراءة…', fn:function(){ probeCard(ref3, ev.clientX, ev.clientY); }},
        {label:'انسخ اسم النت' + (nn2 ? (' (' + nn2 + ')') : ''), fn:function(){ copyText(nn2 || ref3); }},
        {label:'ركّز على البورد', fn:function(){ S.current = ref3; if (window.__focusNow) window.__focusNow(); }}
      ], ev.clientX, ev.clientY);
    });
    cv.addEventListener('click', function(ev){
      var r = cv.getBoundingClientRect();
      var x = (ev.clientX - r.left) * (cv.width / r.width);
      var y = (ev.clientY - r.top) * (cv.height / r.height);
      var ref = window.BOARD.nearest(cv, S.bv, x, y);
      if (ref){ probeCard(ref, ev.clientX, ev.clientY); stateLine('نقطة مجس على ' + ref + ' — اكتب القراءة هنا.'); }
      if (ref){ $('q').value = ref; doSearch(); }
      else note.textContent = 'مفيش مكوّن قريب من النقطة دي — جرّب تقرّب على نقطة تانية.';
    });
    cv.addEventListener('wheel', function(ev){
      ev.preventDefault();
      var r0 = cv.getBoundingClientRect();
      var cx = (ev.clientX - r0.left) * (cv.width / r0.width);
      var cy = (ev.clientY - r0.top) * (cv.height / r0.height);
      var z = window.BOARD.zoomAt(ev.deltaY < 0 ? 1.15 : 0.87, cx, cy, cv);
      redraw();
      note.textContent = 'تكبير ' + Math.round(z * 100) + '%';
    }, {passive:false});
    var drag = null;
    cv.addEventListener('pointerdown', function(ev){
      drag = {x:ev.clientX, y:ev.clientY};
      cv.style.cursor = 'grabbing';
      try { cv.setPointerCapture(ev.pointerId); } catch(e){}
    });
    cv.addEventListener('pointerup', function(ev){
      if (drag){ drag = null; cv.style.cursor = 'crosshair'; }
      try { cv.releasePointerCapture(ev.pointerId); } catch(e){}
    });
    cv.addEventListener('pointercancel', function(){ drag = null; cv.style.cursor = 'crosshair'; });
    cv.addEventListener('pointermove', function(ev){
      if (!drag) return;
      var r1 = cv.getBoundingClientRect();
      var k = cv.width / r1.width;
      window.BOARD.pan((ev.clientX - drag.x) * k, (ev.clientY - drag.y) * k);
      drag = {x:ev.clientX, y:ev.clientY};
      redraw();
    });

    function voice(lang){
      if (!window.BOARD.speechOk()){ note.textContent = 'المتصفح ده ما بيدعمش الإدخال الصوتي — اكتب القراءة بيدك.'; return; }
      note.textContent = 'الإدخال الصوتي محتاج إنترنت وميكروفون. بسمع…';
      window.BOARD.listen(lang, function(text, num){
        var inp = window.BOARD.getLastInput();
        note.textContent = 'سمعت: "' + text + '"' + (num != null ? (' → ' + num) : ' — ما لقيتش رقم في الكلام');
        if (inp && num != null){
          inp.value = num;
          inp.dispatchEvent(new Event('input', {bubbles:true}));
          inp.dispatchEvent(new Event('change', {bubbles:true}));
        } else if (!inp){
          note.textContent += ' — اضغط على خانة القراءة الأول عشان أعرف أحطها فين.';
        }
      }, function(st){ if (st) note.textContent = st; });
    }
    function saveRef(){
      var items = window.MEAS.items();
      if (!items.length){ note.textContent = 'ما فيه قراءات محفوظة تتحفظ كمرجع.'; return; }
      var model = (S.pdfName || S.bvName || '').replace(/\.(pdf|cad)$/i, '');
      var e = window.BOARD.saveFp(model, items.map(function(it){
        return {key:(it.net || '') + '|' + (it.ref || ''), label:it.label, net:it.net, ref:it.ref, value:it.value, unit:it.unit};
      }));
      note.textContent = e ? ('اتحفظ مرجع لـ ' + model + ' (' + items.length + ' قراءة).') : 'مش قادر أحفظ المرجع.';
    }
    function cmpRef(){
      var model = (S.pdfName || S.bvName || '').replace(/\.(pdf|cad)$/i, '');
      var items = window.MEAS.items();
      var res = window.BOARD.compareToNearest(model, items.map(function(it){
        return {key:(it.net || '') + '|' + (it.ref || ''), label:it.label, net:it.net, ref:it.ref, value:it.value, unit:it.unit};
      }));
      if (!res.ok){ note.textContent = res.why; return; }
      note.textContent = 'أقرب مرجع: ' + res.ref.at + ' — ' + res.matched + ' نقطة مشتركة من ' + res.total + '\n'
        + res.rows.slice(0, 8).map(function(r){ return r.label + ' (' + r.net + '): سليم ' + r.good + ' · عندك ' + r.mine + ' → ' + r.verdict; }).join('\n');
    }
  }

  function powerLevel(){
    if (S.pages.length && S.bv) return 'both';
    if (S.bv && !S.pages.length) return 'bv';
    if (S.pages.length && !S.bv) return 'pdf';
    return 'none';
  }

  var LEVEL_TEXT = {
    both: {t:'المستوى 1 — مخطط + بوردفيو', d:'أقوى استنتاج: النتس والإحداثيات من البوردفيو، والصفحات والإشارات من المخطط.'},
    bv:   {t:'المستوى 2 — بوردفيو بس', d:'المخطط مش محمّل. الاستنتاج من أسماء النتس وقيم المكوّنات والتوبولوجي في البوردفيو، ومفيش أرقام صفحات.'},
    pdf:  {t:'المستوى 2أ — مخطط بس', d:'مفيش بوردفيو، فمفيش إحداثيات ولا أطراف مكوّنات. الاستنتاج من نص المخطط بس.'},
    none: {t:'المستوى 3 — مفيش ملفات', d:'مفيش مخطط ولا بوردفيو. الاقتراح تحت من معرفة الموديل نفسه، غير مؤكد، ومفصول تمامًا عن أي قراءة من ملف.'}
  };

  function renderModelOnly(host){
    var h = el('div');
    h.style.cssText = 'font-weight:600;font-size:16px;margin-bottom:6px';
    h.textContent = 'مراحل من معرفة الموديل';
    host.appendChild(h);
    host.appendChild(el('div','muted','اكتب موديل البورد واضغط الزر. اللي يرجع من الموديل بيتحط في قسم لوحده تحت، ومكتوب عليه إنه غير مؤكد، ومش بيتخلط مع أي حاجة من ملف.'));

    renderModelSection(host);
  }

  function renderModelSection(host){
    var row = el('div');
    row.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;align-items:center';
    var inp = el('input');
    inp.id = 'boardModelIn';
    inp.type = 'text'; inp.placeholder = 'موديل البورد، مثال: Dell 5400 LA-G891P';
    inp.style.cssText = 'flex:1 1 280px;padding:9px 11px;border:1px solid var(--line);border-radius:8px;direction:ltr;text-align:left';
    var b = el('button', null, 'اقترح من معرفة الموديل');
    b.style.cssText = 'padding:9px 16px;border-radius:8px;border:0;background:var(--brand);color:#fff;cursor:pointer;font-weight:600;font-size:13.5px';
    b.addEventListener('click', function(){ modelSubmit(inp.value.trim()); });
    inp.addEventListener('keydown', function(e){ if (e.key === 'Enter'){ e.preventDefault(); modelSubmit(inp.value.trim()); } });
    row.appendChild(inp); row.appendChild(b);
    host.appendChild(row);

    var box = el('div');
    box.id = 'modelOnlyBox';
    host.appendChild(box);
  }

  /* التسلسل العام — موجود دايمًا، مش محتاج موديل ولا مفتاح */
  function renderGenericSequence(box, title){
    var wrap = el('div');
    wrap.style.cssText = 'margin-top:10px';
    wrap.appendChild(el('div', null, title || 'ترتيب فحص عام للمراحل (من غير بيانات موديل)'));
    var tb = el('table');
    tb.innerHTML = '<thead><tr><th>#</th><th>المرحلة</th><th>النت المتوقع</th><th>المفروض</th><th>لو فشلت</th></tr></thead>';
    var tbody = el('tbody');
    STAGES.forEach(function(st, i){
      var tr = el('tr');
      tr.appendChild(el('td', null, String(i + 1)));
      tr.appendChild(el('td', null, st.ar));
      tr.appendChild(el('td','mono', st.net.source.replace(/[\/^$]/g, '').replace(/\(\?:.*?\)/g, '').slice(0, 40)));
      tr.appendChild(el('td','mono', st.lo + '–' + st.hi + ' V'));
      tr.appendChild(el('td','muted', st.gen));
      tbody.appendChild(tr);
    });
    tb.appendChild(tbody);
    wrap.appendChild(tb);
    box.appendChild(wrap);
    return wrap;
  }

  async function modelSubmit(m){
    var box = $('modelOnlyBox');
    if (!box) return;
    box.innerHTML = '';
    if (!m){
      box.appendChild(el('div','muted','اكتب موديل البورد الأول، أو شوف ترتيب الفحص العام تحت.'));
      renderGenericSequence(box);
      stateLine('مفيش موديل مكتوب — عرضت ترتيب الفحص العام.');
      return;
    }
    var looks = /[A-Z]{2,4}[- ]?[A-Z0-9]{3,}/i.test(m) || /\d{3,}/.test(m);
    var head = el('div');
    head.style.cssText = 'margin-top:10px;border:1px solid #2a4a63;background:#0f2030;border-radius:9px;padding:8px 10px;font-size:13px';
    head.appendChild(el('b', null, 'الموديل اللي كتبته: ' + m));
    head.appendChild(el('div','muted', looks ? 'شكله رقم بورد — هجرب أشوف عنده حاجة.' : 'مش شكله رقم بورد معروف (زي LA-G891P أو NM-C101) — هعرض ترتيب الفحص العام.'));
    box.appendChild(head);
    stateLine('بجرّب الموديل: ' + m);
    renderGenericSequence(box, 'ترتيب الفحص العام — متاح على طول');
    if (!window.AI || !window.AI.hasKey()){
      var noKey = el('div');
      noKey.style.cssText = 'margin-top:10px;border:1px solid #6b5320;background:#1d1a10;border-radius:9px;padding:8px 10px;font-size:13px;color:#e8d9b5';
      noKey.textContent = 'مفيش اتصال موديل مضبوط (مفتاح من الإعدادات)، فمفيش اقتراح خاص بالموديل ده. اللي فوق هو ترتيب فحص عام، وشغال من غير إنترنت.';
      box.appendChild(noKey);
      stateLine('عرضت ترتيب الفحص العام — مفيش مفتاح موديل.');
      return;
    }
    var wait = el('div','muted','بسأل الموديل عن ' + m + '…');
    wait.style.marginTop = '10px';
    box.appendChild(wait);
    try {
      var text = await window.AI.call(window.AI.buildModelPrompt(m));
      wait.remove();
      var rows = null;
      try { var mm = text.match(/\[[\s\S]*\]/); if (mm) rows = JSON.parse(mm[0]); } catch(e){ rows = null; }
      if (rows && rows.length){
        var t2 = el('div');
        t2.style.cssText = 'margin-top:10px;font-weight:700';
        t2.textContent = 'اقتراح الموديل لـ ' + m + ' — غير مؤكد، مش من ملف:';
        box.appendChild(t2);
        var w2 = el('div');
        box.appendChild(w2);
        var keep = $('modelOnlyBox');
        renderModelRowsInto(w2, rows, text);
        stateLine('الموديل رجّع ' + rows.length + ' صف لـ ' + m + ' — فوق ترتيب الفحص العام.');
      } else {
        var raw = el('div','aiOut','ردّ الموديل (مش جدول مفهوم) — فوق ترتيب الفحص العام:\n\n' + text);
        raw.style.marginTop = '10px';
        box.appendChild(raw);
        stateLine('الموديل ردّ نص مش جدول — عرضته فوق ترتيب الفحص العام.');
      }
    } catch(e){
      wait.remove();
      var er = el('div');
      er.style.cssText = 'margin-top:10px;border:1px solid #6d2f2c;background:#22100f;border-radius:9px;padding:8px 10px;font-size:13px;color:#f87171';
      er.textContent = 'سؤال الموديل فشل: ' + window.AI.errText(e) + ' — اللي فوق هو ترتيب الفحص العام، وشغال.';
      box.appendChild(er);
      stateLine('سؤال الموديل فشل — ترتيب الفحص العام معروض.');
    }
  }

  function renderModelRowsInto(host, rows, rawText){
    if (!rows || !rows.length){ host.appendChild(el('div','aiOut', rawText || '')); return; }
    var tb = el('table');
    tb.innerHTML = '<thead><tr><th>#</th><th>المرحلة</th><th>النت</th><th>المتوقع</th><th>مكان القياس</th><th>الثقة</th><th>لو فشلت</th></tr></thead>';
    var tbody = el('tbody');
    rows.forEach(function(r, i){
      var tr = el('tr');
      tr.appendChild(el('td', null, String(r.stage || (i+1))));
      tr.appendChild(el('td', null, (r.stageName || r.rail || '—')));
      tr.appendChild(el('td','mono', r.net || '—'));
      tr.appendChild(el('td','mono', r.expected || '—'));
      var mp = [r.ref, r.pin].filter(function(x){ return x && String(x).toUpperCase() !== 'UNKNOWN'; }).join(':');
      tr.appendChild(el('td','mono', mp || r.measure || '—'));
      var conf = String(r.confidence || '').toLowerCase();
      var td = el('td');
      td.innerHTML = '<span class="mpBadge ' + (conf === 'high' ? 'ok' : '') + '">' + esc(conf === 'high' ? 'عالية' : (conf === 'low' ? 'ضعيفة' : (conf || 'غير مذكورة'))) + '</span>';
      tr.appendChild(td);
      tr.appendChild(el('td','muted', r.failures || '—'));
      tbody.appendChild(tr);
    });
    tb.appendChild(tbody);
    host.appendChild(tb);
  }

  function renderModelOnlyRows(rows, rawText){
    var box = $('modelOnlyBox');
    if (!box) return;
    box.innerHTML = '';
    var warn = el('div');
    warn.style.cssText = 'border:1px solid #6d2f2c;background:#22100f;border-radius:9px;padding:9px 11px;margin-top:12px;font-size:13.5px';
    warn.innerHTML = '<b>معرفة الموديل — غير مؤكدة</b><div class="muted">كل الصفوف دي من الموديل نفسه، مش من أي ملف. راجعها على البورد قبل ما تعتمد عليها.</div>';
    box.appendChild(warn);
    if (!rows || !rows.length){
      box.appendChild(el('div','aiOut', rawText || ''));
      return;
    }
    var tb = el('table');
    tb.innerHTML = '<thead><tr><th>#</th><th>المرحلة</th><th>النت</th><th>المتوقع</th><th>مكان القياس</th><th>الثقة</th><th>لو فشلت</th></tr></thead>';
    var tbody = el('tbody');
    rows.forEach(function(r, i){
      var tr = el('tr');
      tr.appendChild(el('td', null, String(r.stage || (i+1))));
      tr.appendChild(el('td', null, (r.stageName || r.rail || '—')));
      tr.appendChild(el('td','mono', r.net || '—'));
      tr.appendChild(el('td','mono', r.expected || '—'));
      var mp = [r.ref, r.pin].filter(function(x){ return x && String(x).toUpperCase() !== 'UNKNOWN'; }).join(':');
      tr.appendChild(el('td','mono', mp || r.measure || '—'));
      var conf = String(r.confidence || '').toLowerCase();
      var td = el('td');
      td.innerHTML = '<span class="mpBadge ' + (conf === 'high' ? 'ok' : '') + '">' + esc(conf === 'high' ? 'عالية' : (conf === 'low' ? 'ضعيفة' : (conf || 'غير مذكورة'))) + '</span>';
      tr.appendChild(td);
      tr.appendChild(el('td','muted', r.failures || '—'));
      tbody.appendChild(tr);
    });
    tb.appendChild(tbody);
    box.appendChild(tb);
  }

  function designatorTag(ref, pin, host){
    var t = el('span','tag click', ref + (pin ? ':' + pin : ''));
    t.addEventListener('click', function(ev){
      ev.stopPropagation();
      var box = el('div');
      box.style.cssText = 'margin-top:8px';
      if (S.bv && S.bv.comp[ref]) box.appendChild(compCard(ref));
      else box.appendChild(el('div','muted','المكوّن ' + ref + ' مش موجود في البوردفيو المحمّل.'));
      if (host) host.appendChild(box);
      if ($('q')) { $('q').value = ref; }
    });
    return t;
  }

  var PULSE_RE = /(PWRBTN|PWR_BTN|SLP_S[345]|RSMRST|ALL_SYS_PWRGD|PWROK|SYS_PWROK|PCH_PWROK|PWM|CLK|_CLK|PLTRST|PLT_RST|SUSC|SUSB|VR_ON|EN_|_EN)/i;
  function isPulse(net){ return PULSE_RE.test(String(net || '')); }

  function pKey(net, ref, pin, label){
    if (window.MEAS && window.MEAS.keyOf) return window.MEAS.keyOf({ref:ref || '', net:net || '', label:label || ''});
    return (ref || '') + '|' + (net || '') + '|' + (label || '');
  }

  function srcBadge(src){
    var map = {file:'الملف', name:'اسم النت من الملف', model:'الموديل', datasheet:'الداتاشيت', generic:'قالب عام', unknown:'غير معروف'};
    return el('span','tag', map[src] || 'مصدر غير معروف');
  }

  function searchLinks(part, model, ref){
    var box = el('div');
    box.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;margin-top:6px';
    function link(label, url){
      var a = el('a', null, label);
      a.href = url; a.target = '_blank'; a.rel = 'noreferrer';
      a.style.cssText = 'display:inline-block;padding:5px 10px;border-radius:7px;border:1px solid var(--brand);'
        + 'background:#141a21;color:var(--brand2);font-size:12px;font-weight:600;text-decoration:none';
      box.appendChild(a);
    }
    var q = encodeURIComponent;
    var isValueOnly = part && /^[\d._%\-\s]+$/.test(part);
    if (part && isValueOnly){
      link('قيمة ' + part + ' (بحث)', 'https://www.google.com/search?q=' + q(part + ' SMD resistor capacitor datasheet'));
    } else if (part){
      link('داتاشيت ' + part, 'https://www.google.com/search?q=' + q(part + ' datasheet pdf'));
      link('Octopart', 'https://octopart.com/search?q=' + q(part));
    }
    if (model){
      link('بحث: ' + (ref ? (ref + ' في ') : '') + model, 'https://www.google.com/search?q=' + q((ref ? ref + ' ' : '') + model + ' schematic pdf'));
    }
    if (!part && !model) link('بحث جوجل', 'https://www.google.com/search?q=' + q('laptop schematic pdf'));
    return box;
  }

  async function datasheetLookup(ctx, paint, host){
    var part = ctx.part || '';
    var out = el('div','muted','بدور على داتاشيت ' + (part || '(مفيش رقم مكوّن)') + '…');
    out.style.cssText = 'font-size:12px;margin-top:4px';
    host.appendChild(out);
    if (!part){ out.textContent = 'مفيش رقم مكوّن في البوردفيو عشان أدور بيه (خانة القيمة فاضية).'; return; }
    if (!window.AI.hasKey()){
      out.textContent = 'مفيش اتصال موديل — النسخة اللي بتقرأ القيمة لوحدها محتاجة مفتاح من الإعدادات. دوس على اللينك اللي تحت واقرأ الداتاشيت بنفسك:';
      out.style.color = '';
      host.appendChild(searchLinks(part, S.pdfName || S.bvName || '', ctx.ref));
      return;
    }
    try {
      var txt = await window.AI.callGrounded(window.AI.buildDatasheetPrompt(part, ctx.net, ctx.pin));
      var j = null;
      try { var m = txt.match(/\{[\s\S]*\}/); if (m) j = JSON.parse(m[0]); } catch(e){ j = null; }
      if (!j || !j.found || !j.expected){
        out.textContent = 'ما لقيتش رقم موثوق في داتاشيت لـ ' + part + ' — مش هخمّن. ' + ((j && j.note) || '');
        out.style.color = '#f87171';
        return;
      }
      var pt = window.MEAS.getPoint(ctx.key) || {};
      pt.expected = j.expected;
      pt.expectedSrc = /\[grounding\]/.test(txt) ? 'datasheet' : 'model';
      pt.srcName = j.sourceName || ''; pt.page = j.page || ''; pt.srcUrl = j.sourceUrl || '';
      pt.net = ctx.net; pt.ref = ctx.ref; pt.pin = ctx.pin;
      window.MEAS.setPoint(ctx.key, pt);
      out.textContent = 'من الداتاشيت: ' + j.expected + (j.what ? (' — ' + j.what) : '') + (j.sourceName ? (' — ' + j.sourceName) : '') + (j.page ? (' ص ' + j.page) : '');
      out.style.color = '#34d399';
      paint();
    } catch(e){ out.textContent = window.AI.errText(e); out.style.color = '#f87171'; }
  }

  /* one debounced AI call per burst of readings; never called without a connection */
  var AUTO = {q:{}, t:null, last:0, busy:false};
  function autoInterpret(ctx){
    if (!window.AI || !window.AI.hasKey()) return;
    AUTO.q[ctx.key] = ctx;
    clearTimeout(AUTO.t);
    AUTO.t = setTimeout(flushAuto, 1600);
  }
  async function interpretNow(){
    if (!window.AI || !window.AI.hasKey()){ setAiOut('التفسير بالموديل محتاج مفتاح من الإعدادات — كل الحساب المحلي شغال بدونه.'); return; }
    var all = window.MEAS.allPoints();
    var keys = Object.keys(all).filter(function(k){ return all[k] && all[k].state; });
    if (!keys.length){ setAiOut('ما فيه قراءات أو قرارات مسجّلة عشان أفسّرها.'); return; }
    var batch = keys.slice(0, 12).map(function(k){
      var p2 = all[k];
      return {key:k, net:p2.net || '', ref:p2.ref || '', pin:p2.pin || '',
              expected:p2.expected || '', state:p2.state, value:p2.value || ''};
    });
    AUTO.q = {};
    batch.forEach(function(b){ AUTO.q[b.key] = b; });
    AUTO.last = 0;
    await flushAuto();
  }

  async function flushAuto(){
    if (AUTO.busy){ AUTO.t = setTimeout(flushAuto, 2500); return; }
    var now = Date.now();
    if (now - AUTO.last < 8000){ AUTO.t = setTimeout(flushAuto, 8000 - (now - AUTO.last)); return; }
    var keys = Object.keys(AUTO.q);
    if (!keys.length) return;
    var batch = keys.map(function(k){ return AUTO.q[k]; });
    AUTO.q = {}; AUTO.busy = true; AUTO.last = now;
    setAiOut('الموديل بيقرأ القياس (' + batch.length + ' نقطة)…');
    try {
      var txt = await window.AI.call(window.AI.buildReadingPrompt(batch));
      var j = null;
      try { var m = txt.match(/\{[\s\S]*\}/); if (m) j = JSON.parse(m[0]); } catch(e){ j = null; }
      if (j && j.verdicts){
        j.verdicts.forEach(function(v){
          var pt = window.MEAS.getPoint(v.key);
          if (!pt) return;
          pt.ai = {rulesOut:v.rulesOut || '', staysSuspect:v.staysSuspect || '', next:v.next || ''};
          window.MEAS.setPoint(v.key, pt);
        });
      }
      var orderNet = (j && j.net) || '';
      if (!orderNet){
        var counts = {};
        batch.forEach(function(b){ if (b.net) counts[b.net] = (counts[b.net] || 0) + 1; });
        orderNet = Object.keys(counts).sort(function(a,b){ return counts[b] - counts[a]; })[0] || '';
      }
      if (j && j.order && j.order.length && orderNet) window.MEAS.setOrder(orderNet, j.order);
      setAiOut(j ? 'الموديل قرأ القياس — التفاصيل على كل نقطة، وترتيب المشتبهين اتحدّث.' : ('ردّ الموديل:\n\n' + txt));
      renderPowerCard(); seqCardRefresh();
    } catch(e){
      setAiOut(window.AI.errText(e));
    }
    AUTO.busy = false;
    if (Object.keys(AUTO.q).length) AUTO.t = setTimeout(flushAuto, 1200);
  }

  /* expected value + three actions, saved against net+designator and kept after reload */

  X.$ = $;
  X.AUTO = AUTO;
  X.LEVEL_TEXT = LEVEL_TEXT;
  X.PULSE_RE = PULSE_RE;
  X.S = S;
  X.STAGES = STAGES;
  X.autoInterpret = autoInterpret;
  X.buildStages = buildStages;
  X.ciNet = ciNet;
  X.compCard = compCard;
  X.datasheetLookup = datasheetLookup;
  X.designatorTag = designatorTag;
  X.doSearch = doSearch;
  X.el = el;
  X.esc = esc;
  X.flushAuto = flushAuto;
  X.hi = hi;
  X.interpretNow = interpretNow;
  X.isDesignator = isDesignator;
  X.isPulse = isPulse;
  X.loadBv = loadBv;
  X.loadPdf = loadPdf;
  X.mm = mm;
  X.modelSubmit = modelSubmit;
  X.msg = msg;
  X.netPanel = netPanel;
  X.norm = norm;
  X.pKey = pKey;
  X.pageOf = pageOf;
  X.pagesOf = pagesOf;
  X.pickNet = pickNet;
  X.powerLevel = powerLevel;
  X.refreshStatus = refreshStatus;
  X.renderBoardCard = renderBoardCard;
  X.renderChips = renderChips;
  X.renderGenericSequence = renderGenericSequence;
  X.renderModelOnly = renderModelOnly;
  X.renderModelOnlyRows = renderModelOnlyRows;
  X.renderModelRowsInto = renderModelRowsInto;
  X.renderModelSection = renderModelSection;
  X.renderPages = renderPages;
  X.rxEsc = rxEsc;
  X.searchLinks = searchLinks;
  X.setStatus = setStatus;
  X.srcBadge = srcBadge;
  X.waitPdfjs = waitPdfjs;
})();
