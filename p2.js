/* app: PDF indexing in the browser + search + boardview net analysis. */
(function(){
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

  function esc(s){ return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
  function rxEsc(s){ return String(s).replace(/[.*+?^${}()|[\]\\]/g,'\\$&'); }
  function hi(s, t){
    var out = esc(s);
    if (!t) return out;
    try { out = out.replace(new RegExp('('+rxEsc(t)+')','gi'), '<mark>$1</mark>'); } catch(e){}
    return out;
  }
  function norm(s){ return String(s).toUpperCase().replace(/[^A-Z0-9]/g,''); }
  function el(tag, cls, txt){ var d = document.createElement(tag); if (cls) d.className = cls; if (txt != null) d.textContent = txt; return d; }
  function mm(v){ return (v*0.0254).toFixed(1); }
  function isDesignator(q){ return /^[A-Z]{1,3}\d{1,4}$/.test(q.toUpperCase()) && !/^(QFN|DFN|SOT|BGA|SOP)/.test(q.toUpperCase()); }

  function setStatus(t){ $('status').innerHTML = t; }

  // ---------------- PDF ----------------
  async function loadPdf(file){
    $('out').innerHTML = '';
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
    renderPowerCard();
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
    if (kind === 'Landrex BDV (مشفّر نصيًا)'){
      try {
        S.bv = window.BVBDV.parse(bytes);
        S.bvName = file.name;
        S.pinNet = window.BVLib.pinNetIndex(S.bv);
        $('bvName').textContent = file.name + ' — ' + kind;
        setStatus('اتقرأ بصيغة ' + esc(kind) + ': ' + S.bv.count.comps + ' مكوّن · ' + S.bv.count.nets + ' نت · ' + S.bv.count.pins + ' رجل'
          + (S.bv.tp && S.bv.tp.length ? (' · ' + S.bv.tp.length + ' نقطة قياس') : '') + '. ' + esc(S.bv.unitNote || ''));
        refreshStatus(); $('searchcard').hidden = false; renderChips(); renderAiCard(); renderPowerCard();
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
        refreshStatus(); $('searchcard').hidden = false; renderChips(); renderAiCard(); renderPowerCard();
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
        refreshStatus(); $('searchcard').hidden = false; renderChips(); renderAiCard(); renderPowerCard();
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
      var why = (kind.indexOf('TestLink') === 0)
        ? 'الملف TestLink ثنائي ونصوصه مشفّرة، والقارئ بتاعه لسه مش مبني هنا.'
        : (kind.indexOf('BV (') === 0 ? 'ده ملف قاعدة بيانات Jet/Access اللي بيستخدمه برنامج BV، وقارئه مش مبني هنا.'
        : (kind.indexOf('CST') === 0 ? 'الملف CST ثنائي، وقارئه مش مبني هنا.'
        : (kind.indexOf('Allegro') === 0 ? 'الملف Allegro ثنائي، وقارئه مش مبني هنا.'
        : (kind === 'ZIP مضغوط' ? 'ده أرشيف مضغوط — فك الضغط الأول وبعدين حمّل الملف اللي جواه.'
        : (kind === 'ثنائي غير معروف' ? 'الملف ثنائي ومفيش فيه بصمة صيغة نعرفها (GENCAD أو BRDOUT أو BVR أو TestLink).'
        : 'اتشخّص كنص، بس مش GENCAD ولا BRDOUT ولا BVR.')))));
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
      renderPowerCard();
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
    var netHit = S.bv && S.bv.nets[q];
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

    if (netHit) out.appendChild(netPanel(q));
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
      // expected range: from the net name when it carries a voltage
      var v = window.BVLib.railVolts(row.net || '');
      if (v != null){
        var tol = v >= 10 ? 0.6 : (v >= 4 ? 0.15 : 0.1);
        row.lo = +(v-tol).toFixed(2); row.hi = +(v+tol).toFixed(2); row.rangeSrc = 'file';
      } else {
        row.lo = st.lo; row.hi = st.hi; row.rangeSrc = 'generic';
      }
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
    cv.addEventListener('mousedown', function(ev){ drag = {x:ev.clientX, y:ev.clientY}; cv.style.cursor = 'grabbing'; });
    window.addEventListener('mouseup', function(){ if (drag){ drag = null; cv.style.cursor = 'crosshair'; } });
    cv.addEventListener('mousemove', function(ev){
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
    h.textContent = 'تسلسل الباور — من معرفة الموديل';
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
    wrap.appendChild(el('div', null, title || 'التسلسل العام لأجهزة اللابتوب (من غير بيانات موديل)'));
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
      box.appendChild(el('div','muted','اكتب موديل البورد الأول، أو شوف التسلسل العام تحت.'));
      renderGenericSequence(box);
      stateLine('مفيش موديل مكتوب — عرضت التسلسل العام.');
      return;
    }
    var looks = /[A-Z]{2,4}[- ]?[A-Z0-9]{3,}/i.test(m) || /\d{3,}/.test(m);
    var head = el('div');
    head.style.cssText = 'margin-top:10px;border:1px solid #2a4a63;background:#0f2030;border-radius:9px;padding:8px 10px;font-size:13px';
    head.appendChild(el('b', null, 'الموديل اللي كتبته: ' + m));
    head.appendChild(el('div','muted', looks ? 'شكله رقم بورد — هجرب أشوف عنده حاجة.' : 'مش شكله رقم بورد معروف (زي LA-G891P أو NM-C101) — هعرض التسلسل العام.'));
    box.appendChild(head);
    stateLine('بجرّب الموديل: ' + m);
    renderGenericSequence(box, 'التسلسل العام — متاح على طول');
    if (!window.AI || !window.AI.hasKey()){
      var noKey = el('div');
      noKey.style.cssText = 'margin-top:10px;border:1px solid #6b5320;background:#1d1a10;border-radius:9px;padding:8px 10px;font-size:13px;color:#e8d9b5';
      noKey.textContent = 'مفيش اتصال موديل مضبوط (مفتاح من الإعدادات)، فمفيش اقتراح خاص بالموديل ده. اللي فوق هو التسلسل العام، وشغال من غير إنترنت.';
      box.appendChild(noKey);
      stateLine('عرضت التسلسل العام — مفيش مفتاح موديل.');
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
        stateLine('الموديل رجّع ' + rows.length + ' صف لـ ' + m + ' — فوق التسلسل العام.');
      } else {
        var raw = el('div','aiOut','ردّ الموديل (مش جدول مفهوم) — فوق التسلسل العام:\n\n' + text);
        raw.style.marginTop = '10px';
        box.appendChild(raw);
        stateLine('الموديل ردّ نص مش جدول — عرضته فوق التسلسل العام.');
      }
    } catch(e){
      wait.remove();
      var er = el('div');
      er.style.cssText = 'margin-top:10px;border:1px solid #6d2f2c;background:#22100f;border-radius:9px;padding:8px 10px;font-size:13px;color:#f87171';
      er.textContent = 'سؤال الموديل فشل: ' + window.AI.errText(e) + ' — اللي فوق هو التسلسل العام، وشغال.';
      box.appendChild(er);
      stateLine('سؤال الموديل فشل — التسلسل العام معروض.');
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
    var map = {file:'الملف', model:'الموديل', datasheet:'الداتاشيت', generic:'قالب عام'};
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
      renderPowerCard();
    } catch(e){
      setAiOut(window.AI.errText(e));
    }
    AUTO.busy = false;
    if (Object.keys(AUTO.q).length) AUTO.t = setTimeout(flushAuto, 1200);
  }

  /* expected value + three actions, saved against net+designator and kept after reload */
  function expectedBlock(ctx, onChange){
    var wrap = el('div');
    var cur = window.MEAS.getPoint(ctx.key) || {};
    var kind = cur.kind || ctx.kind || 'V';
    var line = el('div');
    line.style.cssText = 'font-size:12.5px;margin-bottom:4px';
    function paint(){
      line.innerHTML = '';
      var pt = window.MEAS.getPoint(ctx.key) || {};
      var exp = pt.expected || ctx.expected || '';
      var src = pt.expectedSrc || (ctx.expected ? ctx.expSrc : '') || '';
      line.appendChild(el('span','muted','المفروض: '));
      line.appendChild(el('b', null, exp || 'مش معروف'));
      if (src) line.appendChild(srcBadge(src));
      if (src === 'generic' || src === 'model'){
        var est = el('span','tag','تقدير');
        est.style.marginInlineStart = '5px';
        est.style.borderColor = '#6b5320'; est.style.color = '#e8d9b5';
        line.appendChild(est);
      }
      if (/VCORE|VCC_CORE|VDDCR|VCCGT|DDR|VDDQ/i.test(String(ctx.net || ''))){
        var varTag = el('span','tag','متغير — المدى تحذير مش حكم');
        varTag.style.marginInlineStart = '5px';
        varTag.style.borderColor = '#6b5320'; varTag.style.color = '#e8d9b5';
        line.appendChild(varTag);
      }
      if (isPulse(ctx.net)){
        var pTag = el('span','tag','نبضة — محتاج أوسيلوسكوب');
        pTag.style.marginInlineStart = '5px';
        pTag.style.borderColor = '#2a4a63'; pTag.style.color = '#9fc7e8';
        line.appendChild(pTag);
      }
      if (pt.srcName){
        line.appendChild(el('span','muted',' — ' + pt.srcName + (pt.page ? (' ص ' + pt.page) : '')));
        if (pt.srcUrl && /^https:\/\//i.test(pt.srcUrl)){
          var a = el('a', null, 'لينك');
          a.href = pt.srcUrl; a.target = '_blank'; a.rel = 'noreferrer';
          a.style.cssText = 'font-size:12px;margin-inline-start:6px;color:var(--brand2)';
          line.appendChild(a);
        }
      }
    }
    paint();
    var btns = el('div');
    btns.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;align-items:center';
    var kindSel = document.createElement('select');
    kindSel.style.cssText = 'padding:4px 7px;border-radius:7px;font-size:12px;background:#0c1116;color:var(--ink);border:1px solid var(--line)';
    [['V','جهد V'],['R','مقاومة للأرضي Ω'],['D','ديود V'],['C','استمرارية Ω'],['A','تيار A']].forEach(function(k){
      var o = document.createElement('option'); o.value = k[0]; o.textContent = k[1];
      if (k[0] === kind) o.selected = true;
      kindSel.appendChild(o);
    });
    kindSel.addEventListener('change', function(){
      var pt = window.MEAS.getPoint(ctx.key) || {};
      pt.kind = kindSel.value; pt.unit = window.MEAS.unitFor(kindSel.value);
      pt.net = ctx.net; pt.ref = ctx.ref; pt.pin = ctx.pin;
      window.MEAS.setPoint(ctx.key, pt);
      paint(); paintRes();
    });
    var inp = el('input');
    inp.type = 'text'; inp.placeholder = 'اكتب القراءة';
    inp.style.cssText = 'width:92px;padding:4px 7px;font-family:Consolas,monospace;direction:ltr;background:#0c1116;color:var(--ink);border:1px solid var(--line);border-radius:7px';
    var saved = window.MEAS.getPoint(ctx.key);
    if (saved && saved.value) inp.value = saved.value;
    inp.addEventListener('focus', function(){ if (window.BOARD) window.BOARD.setLastInput(inp); });
    function mk(label, fn){
      var b = el('button', null, label);
      b.style.cssText = 'padding:4px 9px;border-radius:7px;font-size:12px;font-weight:600;cursor:pointer;border:1px solid var(--line);background:#141a21;color:var(--ink)';
      b.addEventListener('click', fn);
      return b;
    }
    function setState(st, val){
      var pt = window.MEAS.getPoint(ctx.key) || {};
      pt.state = st;
      if (val !== undefined) pt.value = val;
      pt.net = ctx.net; pt.ref = ctx.ref; pt.pin = ctx.pin; pt.at = Date.now();
      if (ctx.stageKey) pt.stageKey = ctx.stageKey;
      if (!pt.expected && ctx.expected){ pt.expected = ctx.expected; pt.expectedSrc = ctx.expSrc; }
      window.MEAS.setPoint(ctx.key, pt);
      var label = st === 'present' ? 'موجود' : (st === 'missing' ? 'مش موجود' : ('قراءة ' + (val || '—')));
      var now = new Date();
      function two(n){ return (n < 10 ? '0' : '') + n; }
      conf.textContent = '✓ اتسجّل: ' + label + ' — ' + two(now.getHours()) + ':' + two(now.getMinutes());
      conf.style.display = 'inline-block';
      conf.style.borderColor = st === 'missing' ? '#6d2f2c' : '#1f6b45';
      conf.style.background = st === 'missing' ? '#22100f' : '#0d2018';
      conf.style.color = st === 'missing' ? '#f87171' : '#34d399';
      paint(); paintRes();
      if (onChange){ try { onChange(pt); } catch(e){} }
      if (window.__updateStuck){ try { window.__updateStuck(true); } catch(e){} }
    }
    btns.appendChild(kindSel);
    btns.appendChild(mk('موجود', function(){ setState('present'); }));
    btns.appendChild(mk('مش موجود', function(){ setState('missing'); }));
    btns.appendChild(inp);
    btns.appendChild(mk('حفظ القراءة', function(){ setState('value', inp.value.trim()); }));
    var dsBtn = mk('دور على الداتاشيت', function(){ datasheetLookup(ctx, paint, wrap); });
    dsBtn.style.borderColor = 'var(--brand)'; dsBtn.style.color = 'var(--brand2)';
    btns.appendChild(dsBtn);
    wrap.appendChild(line); wrap.appendChild(btns);
    var conf = el('div');
    conf.style.cssText = 'font-size:12px;margin-top:4px;display:inline-block;padding:2px 8px;border-radius:99px;'
      + 'border:1px solid #1f6b45;background:#0d2018;color:#34d399;font-weight:600';
    conf.style.display = 'none';
    var res = el('div','muted');
    res.style.cssText = 'font-size:12px;margin-top:3px';
    function paintRes(){
      var pt = window.MEAS.getPoint(ctx.key);
      if (!pt || !pt.state){ res.textContent = ''; return; }
      var unit = pt.unit || window.MEAS.unitFor(pt.kind || kind || 'V');
      var base = pt.state === 'present' ? 'مسجّل: موجود' : (pt.state === 'missing' ? 'مسجّل: مش موجود' : ('مسجّل: ' + (pt.value || '') + ' ' + unit));
      if (pt.state === 'value' && pt.value){
        var vv = window.MEAS.verdictFor(pt.kind || kind, pt.value, ctx.lo, ctx.hi);
        if (vv && vv.txt) base += ' — ' + vv.txt;
      }
      if (pt.ai){
        base += '\nالموديل: ' + (pt.ai.rulesOut ? ('بيلغي ' + pt.ai.rulesOut + ' — ') : '')
          + (pt.ai.staysSuspect ? ('الباقي مشتبه: ' + pt.ai.staysSuspect + ' — ') : '')
          + (pt.ai.next ? ('التالي: ' + pt.ai.next) : '');
      }
      res.textContent = base;
      res.style.whiteSpace = 'pre-wrap';
      res.style.color = pt.state === 'missing' ? '#f87171' : '#34d399';
    }
    paintRes();
    wrap.appendChild(conf);
    wrap.appendChild(res);
    return wrap;
  }

  function buildChecklistInto(td, r){
    td.innerHTML = '';
    if (!r.net){
      td.appendChild(el('div','muted','مفيش نت معروف للمرحلة دي، فمفيش نقاط فحص من الملف. استخدم قسم «معرفة الموديل» أو حمّل بوردفيو.'));
      return;
    }
    if (!S.bv){
      td.appendChild(el('div','muted','مفيش بوردفيو محمّل — نقاط الفحص بتحتاج البوردفيو عشان الإحداثيات والتوبولوجي.'));
      return;
    }
    var items = window.FAULT.rank(S.bv, S.pinNet, r.net);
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
    items = items.slice(0, 12);
    if (!items.length){
      td.appendChild(el('div','muted','مفيش عناصر على النت ده في البوردفيو.'));
      return;
    }
    var iso0 = isolationPoint(r.net);
    if (iso0){
      var il = el('div');
      il.style.cssText = 'margin:6px 0;border:1px solid #2a4a63;background:#0f2030;border-radius:8px;padding:7px 9px;font-size:13px';
      il.appendChild(el('b', null, 'افصل/قِس هنا أولاً: ' + iso0.ref + (iso0.pin ? (':' + iso0.pin) : '') + ' — ' + iso0.what + (iso0.value ? (' ' + iso0.value) : '')));
      il.appendChild(el('div','muted', iso0.why));
      td.appendChild(il);
    }
    var hd = el('div');
    hd.style.cssText = 'font-weight:600;font-size:13.5px;margin:4px 0 2px';
    hd.textContent = 'نقاط الفحص على ' + r.net + ' — الأرجح سببًا الأول';
    td.appendChild(el('div','muted','الترتيب ده طوبولوجي من الملف (التوالي والأرضي وخط التشغيل والجهة) — مش محسوب من قياسك. القياس بيعدّله لما تسجّله.'));
    td.appendChild(hd);
    var tb = el('table');
    tb.innerHTML = '<thead><tr><th>#</th><th>النوع</th><th>التصميم</th><th>القيمة</th><th>الإحداثيات</th><th>المفروض / قرارك</th><th>ليه</th></tr></thead>';
    var tbody = el('tbody');
    items.forEach(function(it, i){
      var tr = el('tr');
      tr.appendChild(el('td', null, String(i+1)));
      var tdKind = el('td');
      tdKind.appendChild(el('div', null, it.ar));
      if (it.iso){
        var isoT = el('span','tag','نقطة فصل');
        isoT.style.cssText = 'display:inline-block;margin-top:3px;border-color:#2a4a63;color:#9fc7e8;font-weight:700';
        isoT.title = 'افصل من هنا تفصل المصدر عن الحمل بدل ما تشيل IC';
        tdKind.appendChild(isoT);
      }
      var dis = el('span','tag', it.disasm ? 'يحتاج فك/قلب البورد' : 'بدون فك');
      dis.style.marginTop = '3px';
      dis.style.display = 'inline-block';
      dis.style.borderColor = it.disasm ? '#6d2f2c' : '#1f6b45';
      dis.style.color = it.disasm ? '#f87171' : '#34d399';
      tdKind.appendChild(dis);
      tr.appendChild(tdKind);
      var tdRef = el('td');
      tdRef.appendChild(designatorTag(it.ref, it.pin, td));
      tr.appendChild(tdRef);
      tr.appendChild(el('td','mono', it.value || it.other || '—'));
      tr.appendChild(el('td','mono', it.coords || '—'));
      var tdAct = el('td');
      var comp = (S.bv && S.bv.comp[it.ref]) || {};
      tdAct.appendChild(expectedBlock({
        key:pKey(r.net, it.ref, it.pin), net:r.net, ref:it.ref, pin:it.pin || '',
        expected:it.expected || '', expSrc:it.expSrc || '', part:comp.v || '', kind:it.kind || 'V'
      }, function(){ if (window.__updateStuck) window.__updateStuck(true); }));
      tr.appendChild(tdAct);
      var tdWhy = el('td','muted', it.why || '');
      if (it.caveat){ var cv = el('div','muted', it.caveat); cv.style.color = '#e8d9b5'; tdWhy.appendChild(cv); }
      tr.appendChild(tdWhy);
      tbody.appendChild(tr);
    });
    tb.appendChild(tbody);
    td.appendChild(tb);

    var prot = [];
    try { prot = (S.bv && r.net) ? window.FAULT.protections(S.bv, S.pinNet, r.net) : []; } catch(e){ prot = []; }
    if (prot.length){
      var pbox = el('div');
      pbox.style.cssText = 'margin-top:8px;border:1px solid #6b5320;background:#1d1a10;border-radius:8px;padding:8px 10px';
      pbox.appendChild(el('div', null, 'حمايات وضبط على النت ده — الإشارة الواقعة هنا غالبًا مش short على الباور:'));
      prot.forEach(function(pp){
        var l = el('div','muted');
        l.style.cssText = 'font-size:12.5px;margin-top:3px';
        l.textContent = '• ' + pp.ref + (pp.pin ? (':' + pp.pin) : '') + ' → ' + pp.net + (pp.value ? (' · ' + pp.value) : '') + ' — ' + pp.why;
        pbox.appendChild(l);
      });
      td.appendChild(pbox);
    }

    var aiRow = el('div');
    aiRow.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;margin-top:8px';
    function aiBtn(label, kind){
      var b = el('button', null, label);
      b.style.cssText = 'padding:7px 12px;border-radius:8px;border:1px solid var(--brand);background:#fff;color:var(--brand);cursor:pointer;font-size:12.5px;font-weight:600';
      b.addEventListener('click', function(ev){ ev.stopPropagation(); faultAi(r, kind, td); });
      return b;
    }
    var b1 = aiBtn('رتّب المشتبهين بالموديل', 'rank'); b1.title = 'بيبعت: اسم النت + المشتبهين من الملف + قراءتك';
    var b2 = aiBtn('اشرح قراءتي بالموديل', 'explain'); b2.title = 'بيبعت: النت + القراءة + المدى المتوقع';
    var b3 = aiBtn('اقترح الخطوة التالية بالموديل', 'next'); b3.title = 'بيبعت: النت + القراءة + آخر خطوة';
    aiRow.appendChild(b1); aiRow.appendChild(b2); aiRow.appendChild(b3);
    td.appendChild(aiRow);
  }

  async function faultAi(r, kind, host){
    if (!window.AI.hasKey()){
      var box0 = el('div');
      box0.style.cssText = 'font-size:12.5px;margin-top:6px;border:1px solid var(--line);border-radius:8px;padding:8px;background:#11161c';
      var items0 = (S.bv && r.net) ? window.FAULT.rank(S.bv, S.pinNet, r.net).slice(0, 8) : [];
      box0.appendChild(el('div', null, 'بدون مفتاح: ده الترتيب المحلي من الملف (' + (r.net || 'بدون نت') + ') — الأرجح الأول:'));
      items0.forEach(function(it, i){
        box0.appendChild(el('div','muted', (i+1) + ') ' + it.ref + (it.pin ? ':' + it.pin : '') + ' — ' + it.ar + (it.coords ? (' — ' + it.coords) : '')));
      });
      box0.appendChild(el('div','muted','لو عايز الموديل يشرح ويقرأ الداتاشيت، ضيف مفتاح في الإعدادات فوق.'));
      var comp0 = (S.bv && S.bv.comp[items0[0] ? items0[0].ref : '']) || {};
      box0.appendChild(searchLinks(comp0.v || '', S.pdfName || S.bvName || '', items0[0] ? items0[0].ref : ''));
      host.appendChild(box0);
      setAiOut('بدون مفتاح: الترتيب المحلي ظاهر تحت النت، واللينكات جاهزة للداتاشيت.');
      return;
    }
    var items = (S.bv && r.net) ? window.FAULT.rank(S.bv, S.pinNet, r.net) : [];
    var sus = items.map(function(it, i){
      return (i+1) + ') ' + it.ar + ' — ' + it.ref + (it.pin ? ':' + it.pin : '') + (it.value ? ' (' + it.value + ')' : '')
        + (it.coords ? ' — ' + it.coords : '') + (it.other ? ' — نت ' + it.other : '');
    }).join('\n');
    var pages = '';
    if (S.pages.length && r.net){
      var hits = [];
      S.pages.forEach(function(pg){ if (window.hasToken(pg.t, r.net)) hits.push(pg.p); });
      if (hits.length){
        var pg = S.pages.filter(function(x){ return x.p === hits[0]; })[0];
        pages = 'page ' + hits[0] + ' lines mentioning the rail:\n' + pg.t.split('\n').filter(function(l){ return l.toUpperCase().indexOf(String(r.net).toUpperCase()) >= 0; }).slice(0, 12).join('\n');
      }
    }
    var ctx = {
      net: r.net, stage: r.stage.ar, expected: r.lo + '–' + r.hi + ' V',
      reading: r.reading || '', suspects: sus || 'لا يوجد',
      bvSummary: S.bv ? (S.bv.count.comps + ' components, ' + S.bv.count.nets + ' nets, coords: ' + (S.bv.hasCoords ? 'yes' : 'no')) : '',
      pages: pages
    };
    var box = el('div','aiOut','بجيب ردّ الموديل…');
    box.style.borderColor = '#2a4a63';
    host.appendChild(box);
    try {
      var text = await window.AI.call(window.AI.buildFaultPrompt(kind, ctx));
      box.innerHTML = '<b>الموديل — اجتهاد، مش من الملف</b>\n\n' + esc(text);
    } catch(e){ box.textContent = window.AI.errText(e); }
  }

  /* visual fault path: stages as a flow, coloured by state */
  function flowState(r){
    var pt = window.MEAS.getPoint(stagePointKey(r.net, r.stage)) || {};
    if (pt.state === 'missing') return 'missing';
    if (pt.state === 'present') return 'passed';
    if (pt.state === 'value'){
      var v = parseFloat(String(pt.value).replace(',', '.'));
      if (!isNaN(v)) return (v >= r.lo && v <= r.hi) ? 'passed' : 'missing';
    }
    return 'unmeasured';
  }
  function paintFlow(){
    var host = $('powerflow');
    if (!host || !S.__rows) return;
    host.innerHTML = '';
    var rows = S.__rows;
    var stuckIdx = -1;
    rows.forEach(function(r, i){ if (stuckIdx < 0 && flowState(r) === 'missing') stuckIdx = i; });

    var bar = el('div');
    bar.style.cssText = 'display:flex;gap:6px;align-items:center;flex-wrap:wrap;direction:rtl;margin:2px 0 6px';
    rows.forEach(function(r, i){
      var st = flowState(r);
      var n = el('button');
      n.style.cssText = 'padding:8px 12px;border-radius:10px;font-size:12.5px;font-weight:700;cursor:pointer;border:2px solid;'
        + (st === 'passed' ? 'border-color:#1f6b45;background:#0d2018;color:#34d399'
          : st === 'missing' ? 'border-color:#8d3a34;background:#2a1210;color:#f87171'
          : 'border-color:#2b3644;background:#141a21;color:#93a1b0');
      if (i === stuckIdx) n.style.boxShadow = '0 0 0 3px rgba(248,180,0,.45)';
      if (stuckIdx >= 0 && i > stuckIdx) n.style.opacity = '.45';
      n.textContent = (i + 1) + '. ' + r.stage.ar;
      n.title = st === 'passed' ? 'عدّى' : (st === 'missing' ? 'واقف هنا' : 'لسه ما اتقاسش');
      n.addEventListener('click', function(){
        var trs = Array.from(document.querySelectorAll('#powercard tbody tr')).filter(function(x){ return x.children.length > 3; });
        var tr = trs[i];
        if (!tr) return;
        tr.children[1].click();
        tr.scrollIntoView({block:'center'});
      });
      bar.appendChild(n);
      if (i < rows.length - 1){
        var a = el('span', null, '←');
        a.style.cssText = 'color:' + (stuckIdx >= 0 && i < stuckIdx ? '#34d399' : '#39424d') + ';font-weight:700';
        bar.appendChild(a);
      }
    });
    host.appendChild(bar);

    var cap = el('div','muted');
    cap.style.cssText = 'font-size:12px;margin-bottom:10px';
    if (stuckIdx >= 0){
      var r0 = rows[stuckIdx];
      cap.textContent = 'العطل اتحصر عند ' + r0.stage.ar + (r0.net ? (' — ' + r0.net) : '') + '. المسار اللي قبله عدّى، واللي بعده لسه ما اتقاسش.';
      cap.style.color = '#e8d9b5';
    } else {
      cap.textContent = 'أخضر = عدّى، أحمر = واقف، رمادي = لسه ما اتقاسش. اضغط أي مرحلة تفتح نقاطها.';
    }
    host.appendChild(cap);
  }

  /* أول نقطة فصل على النت: وصلة 0Ω أو مكثف/ملف أو مقاومة حسّاس */
  function isolationPoint(net){
    if (!S.bv || !net) return null;
    var items = [];
    try { items = window.FAULT.rank(S.bv, S.pinNet, net); } catch(e){ items = []; }
    for (var i = 0; i < items.length; i++){
      if (items[i].iso){
        var it = items[i];
        return {ref:it.ref, pin:it.pin || '', what:(it.cat === 'inductor' ? 'ملف الفلتر' : (it.cat === 'jumper' ? 'وصلة 0Ω' : 'عنصر توالي/حسّاس')),
                value:it.value || '', why:'افصل من هنا تفصل المصدر عن الحمل قبل ما تشيل أي IC.'};
      }
    }
    try {
      var coil = window.FAULT.railCoil(S.bv, S.pinNet, net);
      if (coil && coil.ref) return {ref:coil.ref, pin:'', what:'ملف الفلتر', value:coil.value || '', why:'افصل من هنا تفصل المصدر عن الحمل قبل ما تشيل أي IC.'};
    } catch(e){}
    return null;
  }

  /* بورد جديد: القياسات بتاعة بورد تاني ما تظهرش، والحالة تبدأ فاضية */
  /* وضع القياس: يخفي الكروت الجانبية ويسبّب كارت الخطوة والخريطة، والزرار بيرجّع كل حاجة */
  var BENCH_KEY = 'schematic_bench_mode_v1';
  function benchOn(){
    try { var v = localStorage.getItem(BENCH_KEY); return v === null ? true : v === '1'; } catch(e){ return true; }
  }
  function applyBench(){
    var on = benchOn();
    ['workshop','aicard'].forEach(function(id){
      var e2 = $(id);
      if (!e2) return;
      e2.style.display = on ? 'none' : '';
    });
    var btnEl = $('benchToggle');
    if (btnEl) btnEl.textContent = on ? 'وضع القياس — اعرض كل حاجة' : 'وضع القياس — اختصر الشاشة';
  }
  function toggleBench(){
    try { localStorage.setItem(BENCH_KEY, benchOn() ? '0' : '1'); } catch(e){}
    applyBench();
  }

  function resetBoardScope(){
    S.stuck = null; S.stuckNet = ''; S.stuckStage = ''; S.stuckSuspects = [];
    S.__focusSig = '';
    SKIP = {};
    UNDO = [];
    try {
      if (window.MEAS && window.MEAS.setBoard) window.MEAS.setBoard(S.bvName || S.pdfName || '');
    } catch(e){}
    try { applyBench(); } catch(e){}
  }

  function syncStuckFromPoints(){
    if (S.stuck) return;                 // his explicit "أنا واقف هنا" wins
    var all = window.MEAS.allPoints ? window.MEAS.allPoints() : {};
    var hit = null;
    Object.keys(all).forEach(function(k){
      var p = all[k] || {};
      if (!p || p.state !== 'missing') return;
      if (!hit || (p.at || 0) > (hit.at || 0)) hit = p;
    });
    if (!hit) return;
    var st = null;
    STAGES.forEach(function(x){ if (!st && x.key === hit.stageKey) st = x; });
    S.stuckNet = hit.net || '';
    S.stuckStage = st ? st.ar : '';
    if (S.bv && hit.net){
      try { S.stuckSuspects = window.FAULT.rank(S.bv, S.pinNet, hit.net).slice(0, 5).map(function(x){ return x.ref; }); } catch(e){ S.stuckSuspects = []; }
    }
  }

  function renderPowerCard(){
    syncStuckFromPoints();
    if (window.WORKSHOP){
      window.WORKSHOP.refresh({
        model: (S.pdfName || S.bvName || ($('boardModelIn') && $('boardModelIn').value.trim()) || ''),
        readings: window.MEAS.items().map(function(it){
          var v = parseFloat(String(it.value).replace(',', '.'));
          return {label:it.label, net:it.net, ref:it.ref, pin:it.pin, value:it.value, unit:it.unit, lo:it.lo, hi:it.hi,
                  result:(it.lo != null && !isNaN(v)) ? ((v >= it.lo && v <= it.hi) ? 'داخل المدى' : 'خارج المدى') : ''};
        }),
        bv: S.bv,
        stuckNet: (S.stuckNet || ''),
        stuckStage: (S.stuckStage || ''),
        suspects: (S.stuckSuspects || [])
      });
    }
    var host = $('powercard');
    host.hidden = false;
    host.innerHTML = '';
    var lvl = powerLevel();
    var lv = LEVEL_TEXT[lvl];
    var bh = el('div');
    bh.style.cssText = 'border:1px solid ' + (lvl==='none' ? '#6d2f2c' : '#2a4a63') + ';background:' + (lvl==='none' ? '#22100f' : '#0f2030') + ';border-radius:9px;padding:9px 11px;margin-bottom:10px;font-size:13.5px';
    bh.innerHTML = '<b>' + esc(lv.t) + '</b><div class="muted">' + esc(lv.d) + '</div>';
    host.appendChild(bh);
    if (lvl === 'none'){ renderModelOnly(host); renderBoardCard(); return; }
    var sumBox = el('div');
    sumBox.id = 'stuckSummary';
    host.appendChild(sumBox);
    window.__updateStuck = function(force){
      paintFlow();
      try { renderNextCard(force); } catch(e){}
      sumBox.innerHTML = '';
      /* المرحلة المتوقفة = أول مرحلة قياسها الحقيقي بيقول بايظة (مش موجوة أو خارج المدى) */
      var rows0 = S.__rows || [];
      var failRow = null;
      for (var i0 = 0; i0 < rows0.length; i0++){
        if (stageVerdict(rows0[i0]) === 'fail'){ failRow = rows0[i0]; break; }
      }
      if (!failRow){
        if (!S.stuck){ S.stuckNet = ''; S.stuckStage = ''; S.stuckSuspects = []; }
        if (window.WORKSHOP) window.WORKSHOP.refresh({stuckStage:S.stuckStage || '', stuckNet:S.stuckNet || '', suspects:S.stuckSuspects || []});
        return;
      }
      var net = failRow.net || '';
      var sus = (S.bv && net) ? window.FAULT.rank(S.bv, S.pinNet, net).slice(0, 4) : [];
      if (!S.stuck){
        S.stuckNet = net;
        S.stuckStage = failRow.stage.ar;
        S.stuckSuspects = sus.slice(0, 5).map(function(x){ return x.ref; });
      }
      if (window.WORKSHOP) window.WORKSHOP.refresh({stuckStage:S.stuckStage || '', stuckNet:S.stuckNet || '', suspects:S.stuckSuspects || []});
      var box = el('div');
      box.style.cssText = 'border:1px solid #6d2f2c;background:#22100f;border-radius:9px;padding:9px 11px;margin-bottom:10px;font-size:13.5px';
      box.appendChild(el('div', null, 'المرحلة المتوقفة: ' + failRow.stage.ar + (net ? (' — ' + net) : '')));
      box.appendChild(el('div','muted','الخطوة التالية من المرحلة دي لوحدها: ' + failRow.stage.gen));
      var iso1 = isolationPoint(net);
      if (iso1){
        var il2 = el('div');
        il2.style.cssText = 'margin:4px 0;font-size:13px';
        il2.appendChild(el('b', null, 'افصل/قِس هنا أولاً: ' + iso1.ref + (iso1.pin ? (':' + iso1.pin) : '') + ' — ' + iso1.what + (iso1.value ? (' ' + iso1.value) : '')));
        il2.appendChild(el('div','muted', iso1.why));
        box.appendChild(il2);
      }
      if (sus.length){
        var line = el('div','muted','ابدأ بـ: ');
        sus.forEach(function(s2, i){
          if (i) line.appendChild(document.createTextNode(' ← '));
          var t = el('span','tag click', s2.ref + (s2.pin ? ':' + s2.pin : ''));
          t.addEventListener('click', function(){ if ($('q')) { $('q').value = s2.ref; S.__drawerNext = true; doSearch(); } });
          line.appendChild(t);
        });
        box.appendChild(line);
      }
      box.appendChild(el('div','muted','باقي المراحل لسه ما اتقاستش — مش محسوبة سليمة ولا بايظة.'));
      sumBox.appendChild(box);
    };
    window.__updateStuck();
    try { renderNextCard(true); } catch(e){}
    renderBoardCard();
    var built = buildStages();
    var rows = built.rows;
    S.__rows = rows;
    var mdet = el('details');
    mdet.style.marginTop = '12px';
    mdet.appendChild(el('summary', null, 'تسلسل من معرفة الموديل — لما الملف ما يغطيش المرحلة'));
    var mhost = el('div');
    mdet.appendChild(mhost);
    host.appendChild(mdet);
    try { renderModelSection(mhost); } catch(e){}

    var flowHost = el('div');
    flowHost.id = 'powerflow';
    host.appendChild(flowHost);
    setTimeout(function(){ paintFlow(); try { renderNextCard(true); } catch(e){} }, 0);

    // model rows (if any) merged in by net/rail name
    if (S.aiStages && S.aiStages.length){
      rows.forEach(function(r){
        var best = null;
        S.aiStages.forEach(function(a){
          if (best) return;
          var an = (a.net || a.rail || '').toUpperCase();
          if (r.net && an && (an === r.net.toUpperCase() || an.indexOf(r.net.toUpperCase()) >= 0 || r.net.toUpperCase().indexOf(an) >= 0)) best = a;
        });
        if (!best && r.stage.key){
          // fall back to matching the stage keyword in the model rail text
          S.aiStages.forEach(function(a){
            if (best) return;
            var an = (a.net || a.rail || '').toUpperCase();
            if (an.indexOf(r.stage.ar.toUpperCase()) >= 0) best = a;
          });
        }
        if (best) r.model = best;
      });
    }

    var h = el('div');
    h.style.cssText = 'font-weight:600;font-size:16px;margin-bottom:4px';
    h.textContent = 'تسلسل الباور — مرحلة بمرحلة';
    host.appendChild(h);
    host.appendChild(el('div','aiNote','كل صف: المرحلة، النت، المدى المتوقع، مكان القياس، قراءتك، والحكم. المصدر مكتوب على كل خانة: «الملف» يعني من البوردفيو/المخطط، «قالب عام» يعني قيمة افتراضية مش من الملف، «الموديل» يعني جايه من Gemini. لو الملف والموديل اختلفوا، الاتنين بيظهروا.'));

    var tb = el('table');
    tb.innerHTML = '<thead><tr><th>#</th><th>المرحلة</th><th>النت</th><th>المتوقع</th><th>مكان القياس</th><th>قراءتك</th><th>الحكم</th></tr></thead>';
    var tbody = el('tbody');
    rows.forEach(function(r, i){
      var tr = el('tr');

      tr.appendChild(el('td', null, String(i+1)));

      var tdStage = el('td');
      tdStage.innerHTML = '<b>' + esc(r.stage.ar) + '</b>'
        + (r.page ? '<div class="muted">صفحة ' + r.page + '</div>' : '');
      tr.appendChild(tdStage);

      var tdNet = el('td','mono', r.net || '—');
      if (r.model && r.model.net && r.net && r.model.net.toUpperCase() !== r.net.toUpperCase()){
        tdNet.innerHTML = '<span class="tag">' + esc(r.net) + '</span><div class="muted">الموديل: <span class="tag">' + esc(r.model.net) + '</span></div>';
      } else if (!r.net && r.model && r.model.net){
        tdNet.innerHTML = '<span class="tag">' + esc(r.model.net) + '</span><div class="muted">من الموديل</div>';
      }
      tr.appendChild(tdNet);

      var tdExp = el('td','mono');
      var exp = r.lo + '–' + r.hi + ' V';
      var expSrc = (r.rangeSrc === 'file') ? 'الملف' : 'قالب عام';
      var html = '<span>' + exp + '</span><div class="muted">' + expSrc + '</div>';
      if (r.model && r.model.expected && String(r.model.expected).replace(/\s/g,'') !== exp.replace(/\s/g,'')){
        html += '<div class="muted">الموديل: <span class="tag">' + esc(r.model.expected) + '</span></div>';
      }
      tdExp.innerHTML = html;
      tr.appendChild(tdExp);

      var tdPt = el('td');
      var pt = r.mp || null;
      var refTxt = (r.inf && r.inf.ic) ? r.inf.ic : (r.model && r.model.ref ? r.model.ref : '');
      var refSrc = (r.inf && r.inf.ic) ? 'الملف' : (r.model && r.model.ref ? 'الموديل' : '');
      if (pt && pt.kind === 'testpoint'){
        tdPt.innerHTML = '<span class="tag">' + esc(pt.name) + '</span>'
          + (pt.x != null ? '<div class="muted mono">X ' + pt.x + ' · Y ' + pt.y + ' mm · ' + (pt.side==='T'?'TOP':'BOTTOM') + '</div>' : '');
      } else if (pt){
        tdPt.innerHTML = '<span class="tag">' + esc(pt.ref) + ':' + esc(pt.pin) + '</span>'
          + (pt.x != null ? '<div class="muted mono">X ' + pt.x + ' · Y ' + pt.y + ' mm · ' + (pt.side==='T'?'TOP':'BOTTOM') + '</div>' : '');
      } else if (refTxt){
        tdPt.innerHTML = '<span class="tag">' + esc(refTxt) + '</span><div class="muted">' + refSrc + '</div>';
      } else {
        tdPt.innerHTML = '<span class="muted">قالب عام — مفيش طرف معروف</span>';
      }
      if (r.model && r.model.ref && refTxt && r.model.ref.toUpperCase() !== String(refTxt).toUpperCase()){
        tdPt.innerHTML += '<div class="muted">الموديل: <span class="tag">' + esc(r.model.ref) + (r.model.pin ? ':' + esc(r.model.pin) : '') + '</span></div>';
      }
      var actWrap = el('div');
      actWrap.style.cssText = 'margin-top:6px';
      actWrap.appendChild(expectedBlock({
        key:pKey(r.net, '', r.stage.key, r.stage.ar), net:r.net, ref:'', pin:'', stage:r.stage.ar, stageKey:r.stage.key,
        expected:(r.lo + '–' + r.hi + ' V'), expSrc:(r.rangeSrc === 'file' ? 'file' : 'generic'), kind:'V',
        part:'', suspects:(S.bv && r.net) ? window.FAULT.rank(S.bv, S.pinNet, r.net).slice(0,6).map(function(x){ return x.ref; }).join(',') : ''
      }, function(pt){
        paintVerdict();
        if (pt && pt.state === 'missing'){
          S.stuck = key; S.stuckNet = r.net || ''; S.stuckStage = r.stage.ar;
          S.stuckSuspects = (S.bv && r.net) ? window.FAULT.rank(S.bv, S.pinNet, r.net).slice(0, 5).map(function(x){ return x.ref; }) : [];
          if (window.WORKSHOP) window.WORKSHOP.refresh({stuckStage:S.stuckStage, stuckNet:S.stuckNet, suspects:S.stuckSuspects});
        }
      }));
      tdPt.appendChild(actWrap);
      tr.appendChild(tdPt);

      // reading
      var tdRead = el('td');
      var inp = document.createElement('input');
      inp.type = 'text'; inp.inputMode = 'decimal'; inp.placeholder = 'قراءة';
      inp.style.cssText = 'width:80px;padding:5px 7px;border:1px solid var(--line);border-radius:7px;font-family:Consolas,monospace;direction:ltr';
      var key = (r.net || r.stage.key) + '|' + r.stage.key;
      var saved = null;
      window.MEAS.items().forEach(function(it){ if ((it.net || '') === (r.net || '') && it.step === r.stage.key) saved = it; });
      if (saved && saved.value) inp.value = saved.value;
      inp.addEventListener('focus', function(){ if (window.BOARD) window.BOARD.setLastInput(inp); });
      inp.addEventListener('input', function(){ r.reading = inp.value; paintVerdict(); });
      inp.addEventListener('change', function(){
        var v = parseFloat(inp.value.replace(',', '.'));
        if (isNaN(v)) return;
        window.MEAS.add({label:r.stage.ar, net:r.net || '', ref:'', pin:'',
                         lo:r.lo, hi:r.hi, unit:'V', step:r.stage.key});
        var k2 = pKey(r.net, '', r.stage.key, r.stage.ar);
        window.MEAS.setValue(k2, inp.value);
        window.MEAS.render();
        paintVerdict();
        if (window.__updateStuck) window.__updateStuck();
      });
      tdRead.appendChild(inp);
      tr.appendChild(tdRead);

      var tdVerdict = el('td');
      var trD = document.createElement('tr');
      trD.hidden = true;
      var tdD = document.createElement('td');
      tdD.colSpan = 7;
      tdD.style.background = '#11161c';
      trD.appendChild(tdD);
      var builtChecklist = false;
      function openChecklist(){
        if (!builtChecklist){ buildChecklistInto(tdD, r); builtChecklist = true; }
        trD.hidden = false;
      }
      tdStage.style.cursor = 'pointer';
      tdStage.title = 'اضغط تفتح نقاط الفحص على النت ده';
      tdStage.addEventListener('click', function(){
        if (!builtChecklist){ buildChecklistInto(tdD, r); builtChecklist = true; }
        trD.hidden = !trD.hidden;
      });

      var stuckBtn = el('button', null, 'أنا واقف هنا');
      stuckBtn.style.cssText = 'margin-top:6px;padding:4px 9px;border-radius:7px;border:1px solid #b3261e;background:#fff;color:#b3261e;cursor:pointer;font-size:12px;font-weight:600';
      stuckBtn.addEventListener('click', function(ev){
        ev.stopPropagation();
        S.stuck = (S.stuck === key) ? null : key;
        S.stuckNet = (S.stuck === key) ? (r.net || '') : '';
        S.stuckStage = (S.stuck === key) ? r.stage.ar : '';
        S.stuckSuspects = (S.stuck === key && S.bv && r.net) ? window.FAULT.rank(S.bv, S.pinNet, r.net).slice(0, 5).map(function(x){ return x.ref; }) : [];
        if (window.WORKSHOP) window.WORKSHOP.refresh({stuckStage:S.stuckStage, stuckNet:S.stuckNet, suspects:S.stuckSuspects});
        openChecklist();
        paintVerdict();
        if (window.__updateStuck){ try { window.__updateStuck(true); } catch(e){} }
        if (S.stuck && trD.scrollIntoView) trD.scrollIntoView({block:'nearest'});
      });

      function suspectsLine(){
        if (!S.bv || !r.net) return null;
        var sus = window.FAULT.rank(S.bv, S.pinNet, r.net).slice(0, 3);
        if (!sus.length) return null;
        var line = el('div','muted','ابدأ بـ: ');
        sus.forEach(function(s2, i){
          if (i) line.appendChild(document.createTextNode(' ← '));
          line.appendChild(designatorTag(s2.ref, s2.pin, tdD));
        });
        return line;
      }
      function paintVerdict(){
        tdVerdict.innerHTML = '';
        var v = parseFloat(inp.value.replace(',', '.'));
        var stuck = (S.stuck === key);
        var pt = window.MEAS.getPoint(stagePointKey(r.net, r.stage)) || {};
        if (stuck) tdVerdict.appendChild(el('span','mpBadge bad','واقف هنا'));

        if (isPulse(r.net)){
          tdVerdict.appendChild(el('div','muted','ده إشارة نبضة/Digital — المتري مش كفاية، اقراها بأوسيلوسكوب.'));
        }
        if (pt.state === 'missing'){
          tdVerdict.appendChild(el('span','mpBadge bad','النت مش موجود'));
          tdVerdict.appendChild(el('div','muted','بيلغي: أي حمل أو مرحلة بعد النت ده ما ينفعش تشتغل قبل ما النت يرجع.'));
          tdVerdict.appendChild(el('div','muted','التالي: ' + r.stage.gen));
          var l1 = suspectsLine(); if (l1) tdVerdict.appendChild(l1);
        } else if (pt.state === 'present'){
          tdVerdict.appendChild(el('span','mpBadge ok','النت موجود'));
          tdVerdict.appendChild(el('div','muted','التالي: انتقل للمرحلة اللي بعدها، والنت ده يعتبر سليم لحد ما تقيسه تحت الحمل.'));
        } else if (!isNaN(v)){
          var ok = (v >= r.lo && v <= r.hi);
          tdVerdict.appendChild(el('span', 'mpBadge ' + (ok ? 'ok' : 'bad'), ok ? 'داخل المدى' : 'خارج المدى'));
          if (!ok){
            tdVerdict.appendChild(el('div','muted','التالي: ' + r.stage.gen));
            var l2 = suspectsLine(); if (l2) tdVerdict.appendChild(l2);
          }
        } else if (!stuck){
          tdVerdict.appendChild(el('span','muted','لسه ما اتقاستش'));
        }
        if (stuck){
          tdVerdict.appendChild(el('div','muted','التالي: ' + r.stage.gen));
          var l3 = suspectsLine(); if (l3) tdVerdict.appendChild(l3);
        }
        tdVerdict.appendChild(stuckBtn);
      }
      paintVerdict();
      tr.appendChild(tdVerdict);
      tbody.appendChild(tr);
      tbody.appendChild(trD);
    });
    tb.appendChild(tbody);
    host.appendChild(tb);

    var aiRow = el('div');
    aiRow.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:10px';
    var aiBtn = el('button', null, 'فسّر قراءاتي الآن');
    aiBtn.style.cssText = 'padding:8px 16px;border-radius:9px;border:0;background:var(--brand);color:#fff;cursor:pointer;font-weight:700;font-size:13px';
    aiBtn.addEventListener('click', function(){ interpretNow(); });
    aiRow.appendChild(aiBtn);
    aiRow.appendChild(el('span','muted','بيقرا كل النقط اللي عليها قراءة أو قرار، مرة واحدة، لما تدوس إنت.'));
    host.appendChild(aiRow);

    if (built.signals.length){
      var sh = el('div');
      sh.style.cssText = 'margin-top:12px;font-weight:600;font-size:14px';
      sh.textContent = 'إشارات مسماة ظهرت في المخطط';
      host.appendChild(sh);
      var ul = el('div');
      ul.style.cssText = 'margin-top:6px;display:flex;gap:6px;flex-wrap:wrap';
      built.signals.forEach(function(sg){
        var t = el('span','tag click', sg.name + ' · ص ' + sg.pages.join(','));
        t.addEventListener('click', function(){ $('q').value = sg.name; doSearch(); });
        ul.appendChild(t);
      });
      host.appendChild(ul);
    }
  }

  // ---------------- AI panel ----------------
  function renderAiCard(){
    var host = $('aicard');
    host.hidden = false;
    host.innerHTML = '';
    function inpCss(){ return 'padding:7px 10px;border:1px solid var(--line);border-radius:8px;font-size:13px;width:100%'; }
    function btn(label, primary, fn){
      var b = el('button', null, label);
      b.style.cssText = 'padding:7px 13px;border-radius:8px;cursor:pointer;font-size:12.5px;font-weight:600;'
        + (primary ? 'border:0;background:var(--brand);color:#fff' : 'border:1px solid var(--brand);background:#fff;color:var(--brand)');
      b.addEventListener('click', fn);
      return b;
    }

    var h = el('div');
    h.style.cssText = 'font-weight:600;font-size:16px;margin-bottom:4px';
    h.textContent = 'مساعد الموديل — بيسأل الموديل، مش بيقرا من الملف';
    host.appendChild(h);
    var disc = el('div');
    disc.style.cssText = 'border:1px solid #6b5320;background:#1d1a10;border-radius:8px;padding:8px 10px;margin-top:6px;font-size:12.5px;color:#e8d9b5';
    disc.textContent = 'ملفاتك وقراءاتك بتفضل في المتصفح — مفيش رفع تلقائي. كل زر من أزرار الموديل بيبعت النص المكتوب جنبه للمزوّد المختار بس، وأول مرة في كل جلسة بيظهرلك إيه اللي هيطلع وموافقة أو إلغاء.';
    host.appendChild(disc);
    host.appendChild(el('div','muted','الاتصالات بتتخزن في المتصفح ده بس، وكل اتصال بيتبعت لمزوّده هو. ما فيه مفتاح مضمّن في الأداة، وكل حاجة تانية شغالة من غيره. مفتاح كل مزوّد منفصل: مفتاح Llama مش هو مفتاح Gemini، وكل اتصال بيتحفظ بمفتاحه لوحده.'));

    var sends = el('details');
    sends.style.marginTop = '8px';
    sends.appendChild(el('summary', null, 'إيه اللي بيتبعت مع كل زر'));
    var sl = el('div','muted');
    sl.style.cssText = 'font-size:12.5px;line-height:1.7;margin-top:4px';
    sl.innerHTML = '• «اقترح تسلسل الباور بالموديل»: موجز البورد + أول صفحات من نص المخطط.<br>'
      + '• «رتّب المشتبهين بالموديل»: اسم النت + قائمة المشتبهين من الملف + قراءتك.<br>'
      + '• «اشرح قراءتي»: النت + القراءة + المدى المتوقع.<br>'
      + '• «اقترح الخطوة التالية»: النت + القراءة + آخر خطوة.<br>'
      + '• «اقترح المكوّن البايظ»: موجز البورد + كل قراءاتك + المشتبهين من الملف.<br>'
      + '• «دور على الداتاشيت»: رقم القطعة واسم النت.';
    sends.appendChild(sl);
    host.appendChild(sends);

    var list = window.AI.conns();
    var cur = window.AI.active();

    var r1 = el('div');
    r1.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;align-items:center';
    var sel = document.createElement('select');
    sel.id = 'aiConnSel';
    sel.style.cssText = 'padding:7px 10px;border:1px solid var(--line);border-radius:8px;min-width:280px;direction:ltr;font-family:Consolas,monospace';
    list.forEach(function(cc){
      var o = document.createElement('option');
      o.value = cc.id;
      o.textContent = (cc.label || cc.provider) + ' — ' + cc.provider + ' — ' + (cc.model || 'بدون موديل');
      if (cur && cc.id === cur.id) o.selected = true;
      sel.appendChild(o);
    });
    sel.addEventListener('change', function(){ window.AI.setActive(sel.value); renderAiCard(); });
    r1.appendChild(sel);
    /* مزوّدون جاهزون: كل واحد بعنوانه وموديله الافتراضي، والمفتاح بيتحفظ لكل اتصال لوحده */
    var PRESETS = [
      {label:'OpenRouter', base:'https://openrouter.ai/api/v1', model:'meta-llama/llama-3.3-70b-instruct', paid:'فيه موديلات مجانية ومدفوعة'},
      {label:'Groq', base:'https://api.groq.com/openai/v1', model:'llama-3.3-70b-versatile', paid:'مجاني بحدود'},
      {label:'DeepSeek', base:'https://api.deepseek.com/v1', model:'deepseek-chat', paid:'مدفوع (رصيد)'},
      {label:'Qwen (DashScope)', base:'https://dashscope-intl.aliyuncs.com/compatible-mode/v1', model:'qwen-plus', paid:'مدفوع/حدود مجانية'},
      {label:'Together', base:'https://api.together.xyz/v1', model:'meta-llama/Llama-3.3-70B-Instruct-Turbo', paid:'مدفوع (رصيد)'},
      {label:'Ollama (محلي)', base:'http://localhost:11434/v1', model:'llama3.1', paid:'محلي ومجاني — مفيش مفتاح'}
    ];
    var pRow = el('div');
    pRow.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;margin-top:8px;align-items:center';
    pRow.appendChild(el('span','muted','مزوّد جاهز:'));
    PRESETS.forEach(function(pr){
      var b0 = el('button', null, pr.label);
      b0.style.cssText = 'padding:5px 10px;border-radius:8px;border:1px solid var(--brand);background:#141a21;color:var(--brand2);font-size:12px;font-weight:700;cursor:pointer';
      b0.title = pr.base + ' · ' + pr.model + ' · ' + pr.paid;
      b0.addEventListener('click', function(){
        var list0 = window.AI.conns();
        var found = null;
        list0.forEach(function(cc){ if (!found && (cc.baseUrl || '') === pr.base) found = cc; });
        if (!found){
          window.AI.saveConn({label:pr.label, provider:'openai', baseUrl:pr.base, key:'', model:pr.model});
          list0 = window.AI.conns();
          list0.forEach(function(cc){ if (!found && (cc.baseUrl || '') === pr.base) found = cc; });
        }
        if (found) window.AI.setActive(found.id);
        setAiOut('اتصال ' + pr.label + ' اتضبط: ' + pr.base + ' · الموديل الافتراضي ' + pr.model + ' · ' + pr.paid
          + (pr.base.indexOf('localhost') === 0 ? ' — المتصفح بيمنع طلبات http من صفحة https، فـ Ollama بيشتغل من النسخة الأوفلاين أو من صفحة على localhost.' : '')
          + ' — المفتاح بيتحفظ للاتصال ده لوحده.');
        renderAiCard();
      });
      pRow.appendChild(b0);
    });
    host.appendChild(pRow);
    var paidNote = el('div','muted');
    paidNote.style.cssText = 'font-size:12px;margin-top:4px';
    paidNote.textContent = 'المدفوع: DeepSeek و Together و Qwen (رصيد) — المجاني بحدود: Groq و OpenRouter (موديلات free) — محلي بلا مفتاح: Ollama.';
    host.appendChild(paidNote);

    r1.appendChild(btn('+ اتصال جديد', false, function(){
      window.AI.saveConn({label:'اتصال جديد', provider:'openai', baseUrl:'https://api.openai.com/v1', key:''});
      setAiOut('اتصال جديد اتضاف — املأ بياناته واحفظه.');
      renderAiCard();
    }));
    host.appendChild(r1);

    var c = cur ? JSON.parse(JSON.stringify(cur)) : window.AI.geminiDefault();
    var grid = el('div');
    grid.style.cssText = 'display:grid;grid-template-columns:auto 1fr;gap:6px 10px;margin-top:10px;align-items:center';
    function field(label, input){ grid.appendChild(el('div','muted',label)); grid.appendChild(input); }

    var nameIn = el('input'); nameIn.value = c.label || ''; nameIn.placeholder = 'اسم الاتصال'; nameIn.style.cssText = inpCss();
    var provSel = document.createElement('select');
    [['gemini','Gemini (Google AI Studio)'],['openai','OpenAI-compatible (OpenAI, OpenRouter, Groq, Ollama…)']].forEach(function(pp){
      var o = document.createElement('option'); o.value = pp[0]; o.textContent = pp[1];
      if (c.provider === pp[0]) o.selected = true;
      provSel.appendChild(o);
    });
    provSel.style.cssText = inpCss();
    var baseIn = el('input'); baseIn.value = c.baseUrl || ''; baseIn.placeholder = 'https://...'; baseIn.style.cssText = inpCss() + 'direction:ltr;text-align:left';
    var existingKey = window.AI.keyOf ? window.AI.keyOf(c.id) : (c.key || '');
    var keyIn = el('input'); keyIn.type = 'password'; keyIn.value = existingKey || '';
    keyIn.placeholder = existingKey ? 'المفتاح محفوظ — سيبها فاضية لو مش عايز تغيّره' : 'API key';
    keyIn.style.cssText = inpCss() + 'direction:ltr;text-align:left';
    var remWrap = el('label');
    remWrap.style.cssText = 'display:flex;gap:6px;align-items:center;font-size:12.5px;margin-top:6px;color:#e8d9b5';
    var remIn = document.createElement('input');
    remIn.type = 'checkbox'; remIn.id = 'aiRememberKey'; remIn.checked = !!c.remember;
    remWrap.appendChild(remIn);
    remWrap.appendChild(document.createTextNode('احفظ المفتاح على الجهاز ده (الافتراضي: الجلسة بس — بيتنسى لما تقفل التاب)'));
    var modelWrap = el('div');
    modelWrap.style.cssText = 'display:flex;flex-direction:column;gap:6px';
    var modelNote = el('div','muted');
    var modelSel = document.createElement('select');
    modelSel.id = 'aiModelSel';
    modelSel.style.cssText = inpCss() + 'direction:ltr;text-align:left';
    modelSel.addEventListener('change', function(){
      if (!modelSel.value) return;
      var g3 = JSON.parse(JSON.stringify(window.AI.active() || c));
      g3.model = modelSel.value;
      window.AI.saveConn(g3);
      modelNote.textContent = 'الموديل المختار: ' + modelSel.value + ' — اتحفظ.'
        + (modelSel.options.length > 1 ? (' (المتاح: ' + modelSel.options.length + ')') : '');
      var f0 = document.getElementById('aiFlash');
      if (f0){ f0.textContent = 'تم حفظ الموديل: ' + modelSel.value; f0.style.color = '#34d399'; }
    });
    modelWrap.appendChild(modelNote); modelWrap.appendChild(modelSel);
    var keyWrap = el('div');
    keyWrap.appendChild(keyIn); keyWrap.appendChild(remWrap);
    field('الاسم', nameIn); field('المزوّد', provSel); field('عنوان الـ API (base URL)', baseIn); field('المفتاح', keyWrap); field('الموديل', modelWrap);
    host.appendChild(grid);

    /* model list: needed-first message without a key, auto-load with one */
    var saved = window.AI.active();
    function fillModels(ms, cc){
      modelSel.innerHTML = '';
      ms.forEach(function(m){
        var o = document.createElement('option');
        o.value = m; o.textContent = m + (/flash-lite|lite|mini|small/i.test(m) ? '  (رخيص/سريع)' : '');
        if (cc && m === cc.model) o.selected = true;
        modelSel.appendChild(o);
      });
      modelSel.hidden = false;
      var chosen = modelSel.value;
      if (!cc || !cc.model || ms.indexOf(cc.model) < 0){
        var pick = ms.filter(function(m){ return /flash-lite|lite|mini|small/i.test(m); })[0] || ms[0];
        modelSel.value = pick; chosen = pick;
        var g4 = JSON.parse(JSON.stringify(window.AI.active() || cc));
        g4.model = pick;
        window.AI.saveConn(g4);
      }
      modelNote.textContent = 'الموديلات المتاحة (' + ms.length + ') — المختار: ' + chosen;
    }
    async function loadModels(auto){
      var cc = window.AI.active();
      if (!cc || !cc.key){
        modelSel.hidden = true;
        modelNote.textContent = 'محتاج مفتاح الأول: الصق المفتاح في خانة «المفتاح» فوق، اضغط «حفظ الاتصال»، وبعدها قائمة الموديلات بتتحمّل لوحدها من المزوّد.';
        return;
      }
      if (window.MODEL_CACHE && window.MODEL_CACHE[cc.id + '|' + cc.provider + '|' + cc.baseUrl]){
        fillModels(window.MODEL_CACHE[cc.id + '|' + cc.provider + '|' + cc.baseUrl], cc);
        return;
      }
      modelNote.textContent = 'بجيب الموديلات المتاحة من ' + cc.provider + '…';
      try {
        var ms = await window.AI.listModels();
        if (!ms.length){ modelSel.hidden = true; modelNote.textContent = 'المزوّد رجّع قائمة موديلات فاضية — اضغط «تحديث قائمة الموديلات» تاني، أو راجع صلاحية المفتاح على المزوّد.'; return; }
        window.MODEL_CACHE = window.MODEL_CACHE || {};
        window.MODEL_CACHE[cc.id + '|' + cc.provider + '|' + cc.baseUrl] = ms;
        fillModels(ms, cc);
      } catch(e){
        /* keep the last saved model selectable instead of a text box */
        var last = (window.AI.active() || cc || {}).model || '';
        modelSel.innerHTML = '';
        if (last){
          var o2 = document.createElement('option');
          o2.value = last; o2.textContent = last + '  (آخر موديل محفوظ)';
          o2.selected = true;
          modelSel.appendChild(o2);
          modelSel.hidden = false;
        } else {
          modelSel.hidden = true;
        }
        modelNote.textContent = window.AI.errText(e) + (last ? ' — الموديل المحفوظ «' + last + '» لسه شغال.' : '');
      }
    }
    loadModels(!c.key ? false : true);
    if (!baseIn.value) baseIn.value = (provSel.value === 'gemini') ? window.AI.GEMINI_BASE : 'https://api.openai.com/v1';
    provSel.addEventListener('change', function(){
      if (provSel.value === 'gemini' && baseIn.value.indexOf('googleapis') < 0) baseIn.value = window.AI.GEMINI_BASE;
      if (provSel.value === 'openai' && baseIn.value.indexOf('googleapis') >= 0) baseIn.value = 'https://api.openai.com/v1';
    });

    var r2 = el('div');
    r2.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;margin-top:8px';
    r2.appendChild(btn('حفظ الاتصال', true, function(){
      var typedKey = keyIn.value.trim();
      var conn = {id:c.id, label:(nameIn.value.trim() || 'اتصال'), provider:provSel.value,
                  baseUrl:baseIn.value.trim(), key:(typedKey || existingKey || ''), remember:remIn.checked,
                  model:(modelSel.value || (c.model || ''))};
      if (!conn.baseUrl){ flash('محتاج عنوان الـ API (base URL) قبل الحفظ.', true); setAiOut('محتاج عنوان الـ API (base URL) قبل الحفظ.'); return; }
      try {
        window.AI.saveConn(conn);
        var msg = 'تم حفظ الاتصال «' + conn.label + '» — ' + conn.provider + ' / ' + (conn.model || 'بدون موديل')
          + (conn.key ? (remIn.checked ? ' — المفتاح محفوظ على الجهاز.' : ' — المفتاح للجلسة دي بس.') : ' — بدون مفتاح لحد الآن.');
        setAiOut(msg);
        renderAiCard();
        var f = document.getElementById('aiFlash');
        if (f){ f.textContent = msg; f.style.color = '#34d399'; }
      } catch(e){
        flash('فشل الحفظ: ' + e.message, true);
        setAiOut('فشل الحفظ: ' + e.message);
      }
    }));
    r2.appendChild(btn('تحديث قائمة الموديلات', false, async function(){
      window.MODEL_CACHE = {};
      await loadModels(true);
      setAiOut(modelNote.textContent + ' (طلبات النهاردة: ' + window.AI.callsToday() + ')');
    }));
    if (list.length > 1){
      r2.appendChild(btn('حذف الاتصال', false, function(){
        var nm = c.label || c.provider;
        window.AI.delConn(c.id);
        setAiOut('تم حذف الاتصال «' + nm + '».');
        renderAiCard();
        var f = document.getElementById('aiFlash');
        if (f){ f.textContent = 'تم حذف الاتصال «' + nm + '».'; f.style.color = '#34d399'; }
      }));
    }
    r2.appendChild(btn('مسح المفتاح', false, function(){
      var nm = c.label || c.provider;
      var g2 = JSON.parse(JSON.stringify(c));
      g2.key = '';
      window.AI.saveConn(g2);
      setAiOut('تم مسح المفتاح من الاتصال «' + nm + '» — باقي الإعدادات محفوظة.');
      renderAiCard();
      var f = document.getElementById('aiFlash');
      if (f){ f.textContent = 'تم مسح المفتاح من الاتصال «' + nm + '».'; f.style.color = '#34d399'; }
    }));
    host.appendChild(r2);

    var flashBox = el('div');
    flashBox.id = 'aiFlash';
    flashBox.style.cssText = 'margin-top:8px;font-size:13px;min-height:18px';
    host.appendChild(flashBox);
    function flash(msg, err){
      flashBox.textContent = msg;
      flashBox.style.color = err ? '#f87171' : '#34d399';
      clearTimeout(flashBox._t);
      flashBox._t = setTimeout(function(){ flashBox.textContent = ''; }, 7000);
    }

    var actions = el('div');
    actions.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;margin-top:12px';
    var seqBtn = btn('اقترح تسلسل الباور بالموديل', true, function(){ runAi('sequence', ''); });
    seqBtn.title = 'بيبعت: موجز البورد + أول صفحات من نص المخطط';
    actions.appendChild(seqBtn);
    host.appendChild(actions);

    var qrow = el('div');
    qrow.style.cssText = 'display:flex;gap:8px;margin-top:8px;flex-wrap:wrap';
    var q = el('input');
    q.type = 'text'; q.placeholder = 'اسأل عن البورد المحمّل… مثال: فين +3VALW وبيتولد من إيه؟';
    q.style.cssText = 'flex:1 1 300px;padding:9px 11px;border:1px solid var(--line);border-radius:8px';
    var ask = btn('اسأل', false, function(){ if (q.value.trim()) runAi('question', q.value.trim()); });
    q.addEventListener('keydown', function(e){ if (e.key === 'Enter' && q.value.trim()) runAi('question', q.value.trim()); });
    qrow.appendChild(q); qrow.appendChild(ask);
    var brief = el('button', null, 'اسأل إنستنكت (نسخ الموجز)');
    brief.style.cssText = 'padding:9px 18px;border-radius:8px;border:1px solid #0f4c81;background:#0f4c81;color:#fff;cursor:pointer;font-weight:600';
    brief.addEventListener('click', function(){ copyBrief(q.value.trim()); });
    qrow.appendChild(brief);
    host.appendChild(qrow);

    var out = el('div','aiOut');
    out.id = 'aiOut';
    out.textContent = 'ما فيه ردّ من الموديل لحد الآن.';
    host.appendChild(out);

    /* قسم الاتصال والمفتاح: مطوي افتراضيًا، وبيتفتكر حالته */
    try {
      var kids = Array.prototype.slice.call(host.children);
      var startIdx = kids.indexOf(r1);
      if (startIdx > 0){
        var det = document.createElement('details');
        det.id = 'aiConnSection';
        det.style.cssText = 'margin-top:8px;border:1px solid var(--line);border-radius:8px;padding:6px 10px';
        var sumEl = document.createElement('summary');
        sumEl.style.cssText = 'cursor:pointer;font-weight:700;font-size:13px';
        var setTxt = (cur && cur.key)
          ? ('مضبوط: ' + (cur.label || cur.provider) + ' · ' + (cur.model || 'بدون موديل'))
          : 'مش مضبوط — مفيش مفتاح';
        sumEl.textContent = 'الاتصال والمفتاح — ' + setTxt;
        det.appendChild(sumEl);
        for (var ii = startIdx; ii < kids.length; ii++) det.appendChild(kids[ii]);
        host.appendChild(det);
        var OPENKEY = 'schematic_ai_conn_open_v1';
        try { det.open = localStorage.getItem(OPENKEY) === '1'; } catch(e){ det.open = false; }
        det.addEventListener('toggle', function(){ try { localStorage.setItem(OPENKEY, det.open ? '1' : '0'); } catch(e){} });
        var keepOut = det.querySelector('#aiOut');
        if (keepOut) host.appendChild(keepOut);
      }
    } catch(e){}
  }

  function setAiOut(t){ var o = $('aiOut'); if (o) o.textContent = t; }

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
      L.push('تسلسل مستنتج من أطراف التشغيل (EN/VR_ON) — مش مؤكد:');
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
      } else if (S.bv && S.bv.nets[q]){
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
    box.appendChild(el('div','aiNote','ردّ الموديل اندمج في جدول تسلسل الباور فوق كعمود إضافي على كل صف (مكتوب عليه «الموديل»). ما استبدلش قيم الملف، والاختلافات ظاهرة في نفس الصف.'));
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
  if (window.WORKSHOP) window.WORKSHOP.refresh({readings:[], bv:null});
  if ($('benchToggle')) $('benchToggle').addEventListener('click', toggleBench);
  if ($('undoBtn')) $('undoBtn').addEventListener('click', function(){ undoLast(); });
  try { applyBench(); } catch(e){}
  hookDrop('dropPdf','filePdf', loadPdf);
  hookDrop('dropBv','fileBv', loadBv);
  $('go').addEventListener('click', doSearch);
  $('q').addEventListener('keydown', function(e){ if (e.key === 'Enter') doSearch(); });

  /* ===== وضع القياس: كارت «الخطوة التالية» + مسار العطل + لوحة المفاتيح + الصوت ===== */
  var SKIP = {};      // stageKey -> true: اتخطّت، ولسه «ما اتقاستش»
  var UNDO = [];      // [{key, prev}]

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
                expected:r.lo + '–' + r.hi + ' V', expSrc:r.rangeSrc || 'generic', key:stagePointKey(r.net, r.stage)};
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
              expected:r.lo + '–' + r.hi + ' V', expSrc:r.rangeSrc || 'generic',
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

  function undoLast(){
    var last = UNDO.pop();
    if (!last){ flash('مفيش حاجة أتراجع عنها.'); return; }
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
           expected:(r.lo + '–' + r.hi + ' V'), kind:(mp.kind === 'testpoint' ? 'نقطة قياس' : 'رجل مكوّن')});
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
      var head = el('div','muted','المفروض: ' + r.lo + '–' + r.hi + ' V · المصدر: ' + (r.rangeSrc === 'file' ? 'من اسم النت في الملف' : 'تقدير عام'));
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
        if (state === 'clear'){ window.MEAS.setPoint(sKey, {}); }
        else {
          var np = {state:state, net:r.net, at:Date.now(), stageKey:r.stage.key, kind:'V', unit:'V'};
          if (val !== undefined) np.value = val;
          np.expected = r.lo + '–' + r.hi + ' V'; np.expectedSrc = (r.rangeSrc === 'file' ? 'file' : 'generic');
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
      body.appendChild(el('div','muted','↑↓ تنقل · Enter خانة القراءة · Space «اتقاس» · اسحب الصف ترتّب · كليك يمين قائمة'));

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
          p4.state = 'present'; p4.net = r.net; p4.ref = it.ref; p4.pin = it.pin || ''; p4.at = Date.now();
          window.MEAS.setPoint(key, p4); paintV(); tone(true);
          stateLine('اتقاس: ' + it.ref + ' موجود'); if (window.__updateStuck){ try { window.__updateStuck(true); } catch(e){} }
        }));
        acts.appendChild(mini('مش موجود', function(){
          var p5 = window.MEAS.getPoint(key) || {};
          UNDO.push({key:key, prev: p5.state ? JSON.parse(JSON.stringify(p5)) : null});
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
    if (step.expSrc){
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
(function(){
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

  function esc(s){ return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
  function rxEsc(s){ return String(s).replace(/[.*+?^${}()|[\]\\]/g,'\\$&'); }
  function hi(s, t){
    var out = esc(s);
    if (!t) return out;
    try { out = out.replace(new RegExp('('+rxEsc(t)+')','gi'), '<mark>$1</mark>'); } catch(e){}
    return out;
  }
  function norm(s){ return String(s).toUpperCase().replace(/[^A-Z0-9]/g,''); }
  function el(tag, cls, txt){ var d = document.createElement(tag); if (cls) d.className = cls; if (txt != null) d.textContent = txt; return d; }
  function mm(v){ return (v*0.0254).toFixed(1); }
  function isDesignator(q){ return /^[A-Z]{1,3}\d{1,4}$/.test(q.toUpperCase()) && !/^(QFN|DFN|SOT|BGA|SOP)/.test(q.toUpperCase()); }

  function setStatus(t){ $('status').innerHTML = t; }

  // ---------------- PDF ----------------
  async function loadPdf(file){
    $('out').innerHTML = '';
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
    renderPowerCard();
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
    if (kind === 'Landrex BDV (مشفّر نصيًا)'){
      try {
        S.bv = window.BVBDV.parse(bytes);
        S.bvName = file.name;
        S.pinNet = window.BVLib.pinNetIndex(S.bv);
        $('bvName').textContent = file.name + ' — ' + kind;
        setStatus('اتقرأ بصيغة ' + esc(kind) + ': ' + S.bv.count.comps + ' مكوّن · ' + S.bv.count.nets + ' نت · ' + S.bv.count.pins + ' رجل'
          + (S.bv.tp && S.bv.tp.length ? (' · ' + S.bv.tp.length + ' نقطة قياس') : '') + '. ' + esc(S.bv.unitNote || ''));
        refreshStatus(); $('searchcard').hidden = false; renderChips(); renderAiCard(); renderPowerCard();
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
        refreshStatus(); $('searchcard').hidden = false; renderChips(); renderAiCard(); renderPowerCard();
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
        refreshStatus(); $('searchcard').hidden = false; renderChips(); renderAiCard(); renderPowerCard();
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
      var why = (kind.indexOf('TestLink') === 0)
        ? 'الملف TestLink ثنائي ونصوصه مشفّرة، والقارئ بتاعه لسه مش مبني هنا.'
        : (kind.indexOf('BV (') === 0 ? 'ده ملف قاعدة بيانات Jet/Access اللي بيستخدمه برنامج BV، وقارئه مش مبني هنا.'
        : (kind.indexOf('CST') === 0 ? 'الملف CST ثنائي، وقارئه مش مبني هنا.'
        : (kind.indexOf('Allegro') === 0 ? 'الملف Allegro ثنائي، وقارئه مش مبني هنا.'
        : (kind === 'ZIP مضغوط' ? 'ده أرشيف مضغوط — فك الضغط الأول وبعدين حمّل الملف اللي جواه.'
        : (kind === 'ثنائي غير معروف' ? 'الملف ثنائي ومفيش فيه بصمة صيغة نعرفها (GENCAD أو BRDOUT أو BVR أو TestLink).'
        : 'اتشخّص كنص، بس مش GENCAD ولا BRDOUT ولا BVR.')))));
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
      renderPowerCard();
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
    var netHit = S.bv && S.bv.nets[q];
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

    if (netHit) out.appendChild(netPanel(q));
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
      // expected range: from the net name when it carries a voltage
      var v = window.BVLib.railVolts(row.net || '');
      if (v != null){
        var tol = v >= 10 ? 0.6 : (v >= 4 ? 0.15 : 0.1);
        row.lo = +(v-tol).toFixed(2); row.hi = +(v+tol).toFixed(2); row.rangeSrc = 'file';
      } else {
        row.lo = st.lo; row.hi = st.hi; row.rangeSrc = 'generic';
      }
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
    cv.addEventListener('mousedown', function(ev){ drag = {x:ev.clientX, y:ev.clientY}; cv.style.cursor = 'grabbing'; });
    window.addEventListener('mouseup', function(){ if (drag){ drag = null; cv.style.cursor = 'crosshair'; } });
    cv.addEventListener('mousemove', function(ev){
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
    h.textContent = 'تسلسل الباور — من معرفة الموديل';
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
    wrap.appendChild(el('div', null, title || 'التسلسل العام لأجهزة اللابتوب (من غير بيانات موديل)'));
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
      box.appendChild(el('div','muted','اكتب موديل البورد الأول، أو شوف التسلسل العام تحت.'));
      renderGenericSequence(box);
      stateLine('مفيش موديل مكتوب — عرضت التسلسل العام.');
      return;
    }
    var looks = /[A-Z]{2,4}[- ]?[A-Z0-9]{3,}/i.test(m) || /\d{3,}/.test(m);
    var head = el('div');
    head.style.cssText = 'margin-top:10px;border:1px solid #2a4a63;background:#0f2030;border-radius:9px;padding:8px 10px;font-size:13px';
    head.appendChild(el('b', null, 'الموديل اللي كتبته: ' + m));
    head.appendChild(el('div','muted', looks ? 'شكله رقم بورد — هجرب أشوف عنده حاجة.' : 'مش شكله رقم بورد معروف (زي LA-G891P أو NM-C101) — هعرض التسلسل العام.'));
    box.appendChild(head);
    stateLine('بجرّب الموديل: ' + m);
    renderGenericSequence(box, 'التسلسل العام — متاح على طول');
    if (!window.AI || !window.AI.hasKey()){
      var noKey = el('div');
      noKey.style.cssText = 'margin-top:10px;border:1px solid #6b5320;background:#1d1a10;border-radius:9px;padding:8px 10px;font-size:13px;color:#e8d9b5';
      noKey.textContent = 'مفيش اتصال موديل مضبوط (مفتاح من الإعدادات)، فمفيش اقتراح خاص بالموديل ده. اللي فوق هو التسلسل العام، وشغال من غير إنترنت.';
      box.appendChild(noKey);
      stateLine('عرضت التسلسل العام — مفيش مفتاح موديل.');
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
        stateLine('الموديل رجّع ' + rows.length + ' صف لـ ' + m + ' — فوق التسلسل العام.');
      } else {
        var raw = el('div','aiOut','ردّ الموديل (مش جدول مفهوم) — فوق التسلسل العام:\n\n' + text);
        raw.style.marginTop = '10px';
        box.appendChild(raw);
        stateLine('الموديل ردّ نص مش جدول — عرضته فوق التسلسل العام.');
      }
    } catch(e){
      wait.remove();
      var er = el('div');
      er.style.cssText = 'margin-top:10px;border:1px solid #6d2f2c;background:#22100f;border-radius:9px;padding:8px 10px;font-size:13px;color:#f87171';
      er.textContent = 'سؤال الموديل فشل: ' + window.AI.errText(e) + ' — اللي فوق هو التسلسل العام، وشغال.';
      box.appendChild(er);
      stateLine('سؤال الموديل فشل — التسلسل العام معروض.');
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
    var map = {file:'الملف', model:'الموديل', datasheet:'الداتاشيت', generic:'قالب عام'};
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
      renderPowerCard();
    } catch(e){
      setAiOut(window.AI.errText(e));
    }
    AUTO.busy = false;
    if (Object.keys(AUTO.q).length) AUTO.t = setTimeout(flushAuto, 1200);
  }

  /* expected value + three actions, saved against net+designator and kept after reload */
  function expectedBlock(ctx, onChange){
    var wrap = el('div');
    var cur = window.MEAS.getPoint(ctx.key) || {};
    var kind = cur.kind || ctx.kind || 'V';
    var line = el('div');
    line.style.cssText = 'font-size:12.5px;margin-bottom:4px';
    function paint(){
      line.innerHTML = '';
      var pt = window.MEAS.getPoint(ctx.key) || {};
      var exp = pt.expected || ctx.expected || '';
      var src = pt.expectedSrc || (ctx.expected ? ctx.expSrc : '') || '';
      line.appendChild(el('span','muted','المفروض: '));
      line.appendChild(el('b', null, exp || 'مش معروف'));
      if (src) line.appendChild(srcBadge(src));
      if (src === 'generic' || src === 'model'){
        var est = el('span','tag','تقدير');
        est.style.marginInlineStart = '5px';
        est.style.borderColor = '#6b5320'; est.style.color = '#e8d9b5';
        line.appendChild(est);
      }
      if (/VCORE|VCC_CORE|VDDCR|VCCGT|DDR|VDDQ/i.test(String(ctx.net || ''))){
        var varTag = el('span','tag','متغير — المدى تحذير مش حكم');
        varTag.style.marginInlineStart = '5px';
        varTag.style.borderColor = '#6b5320'; varTag.style.color = '#e8d9b5';
        line.appendChild(varTag);
      }
      if (isPulse(ctx.net)){
        var pTag = el('span','tag','نبضة — محتاج أوسيلوسكوب');
        pTag.style.marginInlineStart = '5px';
        pTag.style.borderColor = '#2a4a63'; pTag.style.color = '#9fc7e8';
        line.appendChild(pTag);
      }
      if (pt.srcName){
        line.appendChild(el('span','muted',' — ' + pt.srcName + (pt.page ? (' ص ' + pt.page) : '')));
        if (pt.srcUrl && /^https:\/\//i.test(pt.srcUrl)){
          var a = el('a', null, 'لينك');
          a.href = pt.srcUrl; a.target = '_blank'; a.rel = 'noreferrer';
          a.style.cssText = 'font-size:12px;margin-inline-start:6px;color:var(--brand2)';
          line.appendChild(a);
        }
      }
    }
    paint();
    var btns = el('div');
    btns.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;align-items:center';
    var kindSel = document.createElement('select');
    kindSel.style.cssText = 'padding:4px 7px;border-radius:7px;font-size:12px;background:#0c1116;color:var(--ink);border:1px solid var(--line)';
    [['V','جهد V'],['R','مقاومة للأرضي Ω'],['D','ديود V'],['C','استمرارية Ω'],['A','تيار A']].forEach(function(k){
      var o = document.createElement('option'); o.value = k[0]; o.textContent = k[1];
      if (k[0] === kind) o.selected = true;
      kindSel.appendChild(o);
    });
    kindSel.addEventListener('change', function(){
      var pt = window.MEAS.getPoint(ctx.key) || {};
      pt.kind = kindSel.value; pt.unit = window.MEAS.unitFor(kindSel.value);
      pt.net = ctx.net; pt.ref = ctx.ref; pt.pin = ctx.pin;
      window.MEAS.setPoint(ctx.key, pt);
      paint(); paintRes();
    });
    var inp = el('input');
    inp.type = 'text'; inp.placeholder = 'اكتب القراءة';
    inp.style.cssText = 'width:92px;padding:4px 7px;font-family:Consolas,monospace;direction:ltr;background:#0c1116;color:var(--ink);border:1px solid var(--line);border-radius:7px';
    var saved = window.MEAS.getPoint(ctx.key);
    if (saved && saved.value) inp.value = saved.value;
    inp.addEventListener('focus', function(){ if (window.BOARD) window.BOARD.setLastInput(inp); });
    function mk(label, fn){
      var b = el('button', null, label);
      b.style.cssText = 'padding:4px 9px;border-radius:7px;font-size:12px;font-weight:600;cursor:pointer;border:1px solid var(--line);background:#141a21;color:var(--ink)';
      b.addEventListener('click', fn);
      return b;
    }
    function setState(st, val){
      var pt = window.MEAS.getPoint(ctx.key) || {};
      pt.state = st;
      if (val !== undefined) pt.value = val;
      pt.net = ctx.net; pt.ref = ctx.ref; pt.pin = ctx.pin; pt.at = Date.now();
      if (ctx.stageKey) pt.stageKey = ctx.stageKey;
      if (!pt.expected && ctx.expected){ pt.expected = ctx.expected; pt.expectedSrc = ctx.expSrc; }
      window.MEAS.setPoint(ctx.key, pt);
      var label = st === 'present' ? 'موجود' : (st === 'missing' ? 'مش موجود' : ('قراءة ' + (val || '—')));
      var now = new Date();
      function two(n){ return (n < 10 ? '0' : '') + n; }
      conf.textContent = '✓ اتسجّل: ' + label + ' — ' + two(now.getHours()) + ':' + two(now.getMinutes());
      conf.style.display = 'inline-block';
      conf.style.borderColor = st === 'missing' ? '#6d2f2c' : '#1f6b45';
      conf.style.background = st === 'missing' ? '#22100f' : '#0d2018';
      conf.style.color = st === 'missing' ? '#f87171' : '#34d399';
      paint(); paintRes();
      if (onChange){ try { onChange(pt); } catch(e){} }
      if (window.__updateStuck){ try { window.__updateStuck(true); } catch(e){} }
    }
    btns.appendChild(kindSel);
    btns.appendChild(mk('موجود', function(){ setState('present'); }));
    btns.appendChild(mk('مش موجود', function(){ setState('missing'); }));
    btns.appendChild(inp);
    btns.appendChild(mk('حفظ القراءة', function(){ setState('value', inp.value.trim()); }));
    var dsBtn = mk('دور على الداتاشيت', function(){ datasheetLookup(ctx, paint, wrap); });
    dsBtn.style.borderColor = 'var(--brand)'; dsBtn.style.color = 'var(--brand2)';
    btns.appendChild(dsBtn);
    wrap.appendChild(line); wrap.appendChild(btns);
    var conf = el('div');
    conf.style.cssText = 'font-size:12px;margin-top:4px;display:inline-block;padding:2px 8px;border-radius:99px;'
      + 'border:1px solid #1f6b45;background:#0d2018;color:#34d399;font-weight:600';
    conf.style.display = 'none';
    var res = el('div','muted');
    res.style.cssText = 'font-size:12px;margin-top:3px';
    function paintRes(){
      var pt = window.MEAS.getPoint(ctx.key);
      if (!pt || !pt.state){ res.textContent = ''; return; }
      var unit = pt.unit || window.MEAS.unitFor(pt.kind || kind || 'V');
      var base = pt.state === 'present' ? 'مسجّل: موجود' : (pt.state === 'missing' ? 'مسجّل: مش موجود' : ('مسجّل: ' + (pt.value || '') + ' ' + unit));
      if (pt.state === 'value' && pt.value){
        var vv = window.MEAS.verdictFor(pt.kind || kind, pt.value, ctx.lo, ctx.hi);
        if (vv && vv.txt) base += ' — ' + vv.txt;
      }
      if (pt.ai){
        base += '\nالموديل: ' + (pt.ai.rulesOut ? ('بيلغي ' + pt.ai.rulesOut + ' — ') : '')
          + (pt.ai.staysSuspect ? ('الباقي مشتبه: ' + pt.ai.staysSuspect + ' — ') : '')
          + (pt.ai.next ? ('التالي: ' + pt.ai.next) : '');
      }
      res.textContent = base;
      res.style.whiteSpace = 'pre-wrap';
      res.style.color = pt.state === 'missing' ? '#f87171' : '#34d399';
    }
    paintRes();
    wrap.appendChild(conf);
    wrap.appendChild(res);
    return wrap;
  }

  function buildChecklistInto(td, r){
    td.innerHTML = '';
    if (!r.net){
      td.appendChild(el('div','muted','مفيش نت معروف للمرحلة دي، فمفيش نقاط فحص من الملف. استخدم قسم «معرفة الموديل» أو حمّل بوردفيو.'));
      return;
    }
    if (!S.bv){
      td.appendChild(el('div','muted','مفيش بوردفيو محمّل — نقاط الفحص بتحتاج البوردفيو عشان الإحداثيات والتوبولوجي.'));
      return;
    }
    var items = window.FAULT.rank(S.bv, S.pinNet, r.net);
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
    items = items.slice(0, 12);
    if (!items.length){
      td.appendChild(el('div','muted','مفيش عناصر على النت ده في البوردفيو.'));
      return;
    }
    var iso0 = isolationPoint(r.net);
    if (iso0){
      var il = el('div');
      il.style.cssText = 'margin:6px 0;border:1px solid #2a4a63;background:#0f2030;border-radius:8px;padding:7px 9px;font-size:13px';
      il.appendChild(el('b', null, 'افصل/قِس هنا أولاً: ' + iso0.ref + (iso0.pin ? (':' + iso0.pin) : '') + ' — ' + iso0.what + (iso0.value ? (' ' + iso0.value) : '')));
      il.appendChild(el('div','muted', iso0.why));
      td.appendChild(il);
    }
    var hd = el('div');
    hd.style.cssText = 'font-weight:600;font-size:13.5px;margin:4px 0 2px';
    hd.textContent = 'نقاط الفحص على ' + r.net + ' — الأرجح سببًا الأول';
    td.appendChild(el('div','muted','الترتيب ده طوبولوجي من الملف (التوالي والأرضي وخط التشغيل والجهة) — مش محسوب من قياسك. القياس بيعدّله لما تسجّله.'));
    td.appendChild(hd);
    var tb = el('table');
    tb.innerHTML = '<thead><tr><th>#</th><th>النوع</th><th>التصميم</th><th>القيمة</th><th>الإحداثيات</th><th>المفروض / قرارك</th><th>ليه</th></tr></thead>';
    var tbody = el('tbody');
    items.forEach(function(it, i){
      var tr = el('tr');
      tr.appendChild(el('td', null, String(i+1)));
      var tdKind = el('td');
      tdKind.appendChild(el('div', null, it.ar));
      if (it.iso){
        var isoT = el('span','tag','نقطة فصل');
        isoT.style.cssText = 'display:inline-block;margin-top:3px;border-color:#2a4a63;color:#9fc7e8;font-weight:700';
        isoT.title = 'افصل من هنا تفصل المصدر عن الحمل بدل ما تشيل IC';
        tdKind.appendChild(isoT);
      }
      var dis = el('span','tag', it.disasm ? 'يحتاج فك/قلب البورد' : 'بدون فك');
      dis.style.marginTop = '3px';
      dis.style.display = 'inline-block';
      dis.style.borderColor = it.disasm ? '#6d2f2c' : '#1f6b45';
      dis.style.color = it.disasm ? '#f87171' : '#34d399';
      tdKind.appendChild(dis);
      tr.appendChild(tdKind);
      var tdRef = el('td');
      tdRef.appendChild(designatorTag(it.ref, it.pin, td));
      tr.appendChild(tdRef);
      tr.appendChild(el('td','mono', it.value || it.other || '—'));
      tr.appendChild(el('td','mono', it.coords || '—'));
      var tdAct = el('td');
      var comp = (S.bv && S.bv.comp[it.ref]) || {};
      tdAct.appendChild(expectedBlock({
        key:pKey(r.net, it.ref, it.pin), net:r.net, ref:it.ref, pin:it.pin || '',
        expected:it.expected || '', expSrc:it.expSrc || '', part:comp.v || '', kind:it.kind || 'V'
      }, function(){ if (window.__updateStuck) window.__updateStuck(true); }));
      tr.appendChild(tdAct);
      var tdWhy = el('td','muted', it.why || '');
      if (it.caveat){ var cv = el('div','muted', it.caveat); cv.style.color = '#e8d9b5'; tdWhy.appendChild(cv); }
      tr.appendChild(tdWhy);
      tbody.appendChild(tr);
    });
    tb.appendChild(tbody);
    td.appendChild(tb);

    var prot = [];
    try { prot = (S.bv && r.net) ? window.FAULT.protections(S.bv, S.pinNet, r.net) : []; } catch(e){ prot = []; }
    if (prot.length){
      var pbox = el('div');
      pbox.style.cssText = 'margin-top:8px;border:1px solid #6b5320;background:#1d1a10;border-radius:8px;padding:8px 10px';
      pbox.appendChild(el('div', null, 'حمايات وضبط على النت ده — الإشارة الواقعة هنا غالبًا مش short على الباور:'));
      prot.forEach(function(pp){
        var l = el('div','muted');
        l.style.cssText = 'font-size:12.5px;margin-top:3px';
        l.textContent = '• ' + pp.ref + (pp.pin ? (':' + pp.pin) : '') + ' → ' + pp.net + (pp.value ? (' · ' + pp.value) : '') + ' — ' + pp.why;
        pbox.appendChild(l);
      });
      td.appendChild(pbox);
    }

    var aiRow = el('div');
    aiRow.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;margin-top:8px';
    function aiBtn(label, kind){
      var b = el('button', null, label);
      b.style.cssText = 'padding:7px 12px;border-radius:8px;border:1px solid var(--brand);background:#fff;color:var(--brand);cursor:pointer;font-size:12.5px;font-weight:600';
      b.addEventListener('click', function(ev){ ev.stopPropagation(); faultAi(r, kind, td); });
      return b;
    }
    var b1 = aiBtn('رتّب المشتبهين بالموديل', 'rank'); b1.title = 'بيبعت: اسم النت + المشتبهين من الملف + قراءتك';
    var b2 = aiBtn('اشرح قراءتي بالموديل', 'explain'); b2.title = 'بيبعت: النت + القراءة + المدى المتوقع';
    var b3 = aiBtn('اقترح الخطوة التالية بالموديل', 'next'); b3.title = 'بيبعت: النت + القراءة + آخر خطوة';
    aiRow.appendChild(b1); aiRow.appendChild(b2); aiRow.appendChild(b3);
    td.appendChild(aiRow);
  }

  async function faultAi(r, kind, host){
    if (!window.AI.hasKey()){
      var box0 = el('div');
      box0.style.cssText = 'font-size:12.5px;margin-top:6px;border:1px solid var(--line);border-radius:8px;padding:8px;background:#11161c';
      var items0 = (S.bv && r.net) ? window.FAULT.rank(S.bv, S.pinNet, r.net).slice(0, 8) : [];
      box0.appendChild(el('div', null, 'بدون مفتاح: ده الترتيب المحلي من الملف (' + (r.net || 'بدون نت') + ') — الأرجح الأول:'));
      items0.forEach(function(it, i){
        box0.appendChild(el('div','muted', (i+1) + ') ' + it.ref + (it.pin ? ':' + it.pin : '') + ' — ' + it.ar + (it.coords ? (' — ' + it.coords) : '')));
      });
      box0.appendChild(el('div','muted','لو عايز الموديل يشرح ويقرأ الداتاشيت، ضيف مفتاح في الإعدادات فوق.'));
      var comp0 = (S.bv && S.bv.comp[items0[0] ? items0[0].ref : '']) || {};
      box0.appendChild(searchLinks(comp0.v || '', S.pdfName || S.bvName || '', items0[0] ? items0[0].ref : ''));
      host.appendChild(box0);
      setAiOut('بدون مفتاح: الترتيب المحلي ظاهر تحت النت، واللينكات جاهزة للداتاشيت.');
      return;
    }
    var items = (S.bv && r.net) ? window.FAULT.rank(S.bv, S.pinNet, r.net) : [];
    var sus = items.map(function(it, i){
      return (i+1) + ') ' + it.ar + ' — ' + it.ref + (it.pin ? ':' + it.pin : '') + (it.value ? ' (' + it.value + ')' : '')
        + (it.coords ? ' — ' + it.coords : '') + (it.other ? ' — نت ' + it.other : '');
    }).join('\n');
    var pages = '';
    if (S.pages.length && r.net){
      var hits = [];
      S.pages.forEach(function(pg){ if (window.hasToken(pg.t, r.net)) hits.push(pg.p); });
      if (hits.length){
        var pg = S.pages.filter(function(x){ return x.p === hits[0]; })[0];
        pages = 'page ' + hits[0] + ' lines mentioning the rail:\n' + pg.t.split('\n').filter(function(l){ return l.toUpperCase().indexOf(String(r.net).toUpperCase()) >= 0; }).slice(0, 12).join('\n');
      }
    }
    var ctx = {
      net: r.net, stage: r.stage.ar, expected: r.lo + '–' + r.hi + ' V',
      reading: r.reading || '', suspects: sus || 'لا يوجد',
      bvSummary: S.bv ? (S.bv.count.comps + ' components, ' + S.bv.count.nets + ' nets, coords: ' + (S.bv.hasCoords ? 'yes' : 'no')) : '',
      pages: pages
    };
    var box = el('div','aiOut','بجيب ردّ الموديل…');
    box.style.borderColor = '#2a4a63';
    host.appendChild(box);
    try {
      var text = await window.AI.call(window.AI.buildFaultPrompt(kind, ctx));
      box.innerHTML = '<b>الموديل — اجتهاد، مش من الملف</b>\n\n' + esc(text);
    } catch(e){ box.textContent = window.AI.errText(e); }
  }

  /* visual fault path: stages as a flow, coloured by state */
  function flowState(r){
    var pt = window.MEAS.getPoint(stagePointKey(r.net, r.stage)) || {};
    if (pt.state === 'missing') return 'missing';
    if (pt.state === 'present') return 'passed';
    if (pt.state === 'value'){
      var v = parseFloat(String(pt.value).replace(',', '.'));
      if (!isNaN(v)) return (v >= r.lo && v <= r.hi) ? 'passed' : 'missing';
    }
    return 'unmeasured';
  }
  function paintFlow(){
    var host = $('powerflow');
    if (!host || !S.__rows) return;
    host.innerHTML = '';
    var rows = S.__rows;
    var stuckIdx = -1;
    rows.forEach(function(r, i){ if (stuckIdx < 0 && flowState(r) === 'missing') stuckIdx = i; });

    var bar = el('div');
    bar.style.cssText = 'display:flex;gap:6px;align-items:center;flex-wrap:wrap;direction:rtl;margin:2px 0 6px';
    rows.forEach(function(r, i){
      var st = flowState(r);
      var n = el('button');
      n.style.cssText = 'padding:8px 12px;border-radius:10px;font-size:12.5px;font-weight:700;cursor:pointer;border:2px solid;'
        + (st === 'passed' ? 'border-color:#1f6b45;background:#0d2018;color:#34d399'
          : st === 'missing' ? 'border-color:#8d3a34;background:#2a1210;color:#f87171'
          : 'border-color:#2b3644;background:#141a21;color:#93a1b0');
      if (i === stuckIdx) n.style.boxShadow = '0 0 0 3px rgba(248,180,0,.45)';
      if (stuckIdx >= 0 && i > stuckIdx) n.style.opacity = '.45';
      n.textContent = (i + 1) + '. ' + r.stage.ar;
      n.title = st === 'passed' ? 'عدّى' : (st === 'missing' ? 'واقف هنا' : 'لسه ما اتقاسش');
      n.addEventListener('click', function(){
        var trs = Array.from(document.querySelectorAll('#powercard tbody tr')).filter(function(x){ return x.children.length > 3; });
        var tr = trs[i];
        if (!tr) return;
        tr.children[1].click();
        tr.scrollIntoView({block:'center'});
      });
      bar.appendChild(n);
      if (i < rows.length - 1){
        var a = el('span', null, '←');
        a.style.cssText = 'color:' + (stuckIdx >= 0 && i < stuckIdx ? '#34d399' : '#39424d') + ';font-weight:700';
        bar.appendChild(a);
      }
    });
    host.appendChild(bar);

    var cap = el('div','muted');
    cap.style.cssText = 'font-size:12px;margin-bottom:10px';
    if (stuckIdx >= 0){
      var r0 = rows[stuckIdx];
      cap.textContent = 'العطل اتحصر عند ' + r0.stage.ar + (r0.net ? (' — ' + r0.net) : '') + '. المسار اللي قبله عدّى، واللي بعده لسه ما اتقاسش.';
      cap.style.color = '#e8d9b5';
    } else {
      cap.textContent = 'أخضر = عدّى، أحمر = واقف، رمادي = لسه ما اتقاسش. اضغط أي مرحلة تفتح نقاطها.';
    }
    host.appendChild(cap);
  }

  /* أول نقطة فصل على النت: وصلة 0Ω أو مكثف/ملف أو مقاومة حسّاس */
  function isolationPoint(net){
    if (!S.bv || !net) return null;
    var items = [];
    try { items = window.FAULT.rank(S.bv, S.pinNet, net); } catch(e){ items = []; }
    for (var i = 0; i < items.length; i++){
      if (items[i].iso){
        var it = items[i];
        return {ref:it.ref, pin:it.pin || '', what:(it.cat === 'inductor' ? 'ملف الفلتر' : (it.cat === 'jumper' ? 'وصلة 0Ω' : 'عنصر توالي/حسّاس')),
                value:it.value || '', why:'افصل من هنا تفصل المصدر عن الحمل قبل ما تشيل أي IC.'};
      }
    }
    try {
      var coil = window.FAULT.railCoil(S.bv, S.pinNet, net);
      if (coil && coil.ref) return {ref:coil.ref, pin:'', what:'ملف الفلتر', value:coil.value || '', why:'افصل من هنا تفصل المصدر عن الحمل قبل ما تشيل أي IC.'};
    } catch(e){}
    return null;
  }

  /* بورد جديد: القياسات بتاعة بورد تاني ما تظهرش، والحالة تبدأ فاضية */
  /* وضع القياس: يخفي الكروت الجانبية ويسبّب كارت الخطوة والخريطة، والزرار بيرجّع كل حاجة */
  var BENCH_KEY = 'schematic_bench_mode_v1';
  function benchOn(){
    try { var v = localStorage.getItem(BENCH_KEY); return v === null ? true : v === '1'; } catch(e){ return true; }
  }
  function applyBench(){
    var on = benchOn();
    ['workshop','aicard'].forEach(function(id){
      var e2 = $(id);
      if (!e2) return;
      e2.style.display = on ? 'none' : '';
    });
    var btnEl = $('benchToggle');
    if (btnEl) btnEl.textContent = on ? 'وضع القياس — اعرض كل حاجة' : 'وضع القياس — اختصر الشاشة';
  }
  function toggleBench(){
    try { localStorage.setItem(BENCH_KEY, benchOn() ? '0' : '1'); } catch(e){}
    applyBench();
  }

  function resetBoardScope(){
    S.stuck = null; S.stuckNet = ''; S.stuckStage = ''; S.stuckSuspects = [];
    S.__focusSig = '';
    SKIP = {};
    UNDO = [];
    try {
      if (window.MEAS && window.MEAS.setBoard) window.MEAS.setBoard(S.bvName || S.pdfName || '');
    } catch(e){}
    try { applyBench(); } catch(e){}
  }

  function syncStuckFromPoints(){
    if (S.stuck) return;                 // his explicit "أنا واقف هنا" wins
    var all = window.MEAS.allPoints ? window.MEAS.allPoints() : {};
    var hit = null;
    Object.keys(all).forEach(function(k){
      var p = all[k] || {};
      if (!p || p.state !== 'missing') return;
      if (!hit || (p.at || 0) > (hit.at || 0)) hit = p;
    });
    if (!hit) return;
    var st = null;
    STAGES.forEach(function(x){ if (!st && x.key === hit.stageKey) st = x; });
    S.stuckNet = hit.net || '';
    S.stuckStage = st ? st.ar : '';
    if (S.bv && hit.net){
      try { S.stuckSuspects = window.FAULT.rank(S.bv, S.pinNet, hit.net).slice(0, 5).map(function(x){ return x.ref; }); } catch(e){ S.stuckSuspects = []; }
    }
  }

  function renderPowerCard(){
    syncStuckFromPoints();
    if (window.WORKSHOP){
      window.WORKSHOP.refresh({
        model: (S.pdfName || S.bvName || ($('boardModelIn') && $('boardModelIn').value.trim()) || ''),
        readings: window.MEAS.items().map(function(it){
          var v = parseFloat(String(it.value).replace(',', '.'));
          return {label:it.label, net:it.net, ref:it.ref, pin:it.pin, value:it.value, unit:it.unit, lo:it.lo, hi:it.hi,
                  result:(it.lo != null && !isNaN(v)) ? ((v >= it.lo && v <= it.hi) ? 'داخل المدى' : 'خارج المدى') : ''};
        }),
        bv: S.bv,
        stuckNet: (S.stuckNet || ''),
        stuckStage: (S.stuckStage || ''),
        suspects: (S.stuckSuspects || [])
      });
    }
    var host = $('powercard');
    host.hidden = false;
    host.innerHTML = '';
    var lvl = powerLevel();
    var lv = LEVEL_TEXT[lvl];
    var bh = el('div');
    bh.style.cssText = 'border:1px solid ' + (lvl==='none' ? '#6d2f2c' : '#2a4a63') + ';background:' + (lvl==='none' ? '#22100f' : '#0f2030') + ';border-radius:9px;padding:9px 11px;margin-bottom:10px;font-size:13.5px';
    bh.innerHTML = '<b>' + esc(lv.t) + '</b><div class="muted">' + esc(lv.d) + '</div>';
    host.appendChild(bh);
    if (lvl === 'none'){ renderModelOnly(host); renderBoardCard(); return; }
    var sumBox = el('div');
    sumBox.id = 'stuckSummary';
    host.appendChild(sumBox);
    window.__updateStuck = function(force){
      paintFlow();
      try { renderNextCard(force); } catch(e){}
      sumBox.innerHTML = '';
      /* المرحلة المتوقفة = أول مرحلة قياسها الحقيقي بيقول بايظة (مش موجوة أو خارج المدى) */
      var rows0 = S.__rows || [];
      var failRow = null;
      for (var i0 = 0; i0 < rows0.length; i0++){
        if (stageVerdict(rows0[i0]) === 'fail'){ failRow = rows0[i0]; break; }
      }
      if (!failRow){
        if (!S.stuck){ S.stuckNet = ''; S.stuckStage = ''; S.stuckSuspects = []; }
        if (window.WORKSHOP) window.WORKSHOP.refresh({stuckStage:S.stuckStage || '', stuckNet:S.stuckNet || '', suspects:S.stuckSuspects || []});
        return;
      }
      var net = failRow.net || '';
      var sus = (S.bv && net) ? window.FAULT.rank(S.bv, S.pinNet, net).slice(0, 4) : [];
      if (!S.stuck){
        S.stuckNet = net;
        S.stuckStage = failRow.stage.ar;
        S.stuckSuspects = sus.slice(0, 5).map(function(x){ return x.ref; });
      }
      if (window.WORKSHOP) window.WORKSHOP.refresh({stuckStage:S.stuckStage || '', stuckNet:S.stuckNet || '', suspects:S.stuckSuspects || []});
      var box = el('div');
      box.style.cssText = 'border:1px solid #6d2f2c;background:#22100f;border-radius:9px;padding:9px 11px;margin-bottom:10px;font-size:13.5px';
      box.appendChild(el('div', null, 'المرحلة المتوقفة: ' + failRow.stage.ar + (net ? (' — ' + net) : '')));
      box.appendChild(el('div','muted','الخطوة التالية من المرحلة دي لوحدها: ' + failRow.stage.gen));
      var iso1 = isolationPoint(net);
      if (iso1){
        var il2 = el('div');
        il2.style.cssText = 'margin:4px 0;font-size:13px';
        il2.appendChild(el('b', null, 'افصل/قِس هنا أولاً: ' + iso1.ref + (iso1.pin ? (':' + iso1.pin) : '') + ' — ' + iso1.what + (iso1.value ? (' ' + iso1.value) : '')));
        il2.appendChild(el('div','muted', iso1.why));
        box.appendChild(il2);
      }
      if (sus.length){
        var line = el('div','muted','ابدأ بـ: ');
        sus.forEach(function(s2, i){
          if (i) line.appendChild(document.createTextNode(' ← '));
          var t = el('span','tag click', s2.ref + (s2.pin ? ':' + s2.pin : ''));
          t.addEventListener('click', function(){ if ($('q')) { $('q').value = s2.ref; S.__drawerNext = true; doSearch(); } });
          line.appendChild(t);
        });
        box.appendChild(line);
      }
      box.appendChild(el('div','muted','باقي المراحل لسه ما اتقاستش — مش محسوبة سليمة ولا بايظة.'));
      sumBox.appendChild(box);
    };
    window.__updateStuck();
    try { renderNextCard(true); } catch(e){}
    renderBoardCard();
    var built = buildStages();
    var rows = built.rows;
    S.__rows = rows;
    var mdet = el('details');
    mdet.style.marginTop = '12px';
    mdet.appendChild(el('summary', null, 'تسلسل من معرفة الموديل — لما الملف ما يغطيش المرحلة'));
    var mhost = el('div');
    mdet.appendChild(mhost);
    host.appendChild(mdet);
    try { renderModelSection(mhost); } catch(e){}

    var flowHost = el('div');
    flowHost.id = 'powerflow';
    host.appendChild(flowHost);
    setTimeout(function(){ paintFlow(); try { renderNextCard(true); } catch(e){} }, 0);

    // model rows (if any) merged in by net/rail name
    if (S.aiStages && S.aiStages.length){
      rows.forEach(function(r){
        var best = null;
        S.aiStages.forEach(function(a){
          if (best) return;
          var an = (a.net || a.rail || '').toUpperCase();
          if (r.net && an && (an === r.net.toUpperCase() || an.indexOf(r.net.toUpperCase()) >= 0 || r.net.toUpperCase().indexOf(an) >= 0)) best = a;
        });
        if (!best && r.stage.key){
          // fall back to matching the stage keyword in the model rail text
          S.aiStages.forEach(function(a){
            if (best) return;
            var an = (a.net || a.rail || '').toUpperCase();
            if (an.indexOf(r.stage.ar.toUpperCase()) >= 0) best = a;
          });
        }
        if (best) r.model = best;
      });
    }

    var h = el('div');
    h.style.cssText = 'font-weight:600;font-size:16px;margin-bottom:4px';
    h.textContent = 'تسلسل الباور — مرحلة بمرحلة';
    host.appendChild(h);
    host.appendChild(el('div','aiNote','كل صف: المرحلة، النت، المدى المتوقع، مكان القياس، قراءتك، والحكم. المصدر مكتوب على كل خانة: «الملف» يعني من البوردفيو/المخطط، «قالب عام» يعني قيمة افتراضية مش من الملف، «الموديل» يعني جايه من Gemini. لو الملف والموديل اختلفوا، الاتنين بيظهروا.'));

    var tb = el('table');
    tb.innerHTML = '<thead><tr><th>#</th><th>المرحلة</th><th>النت</th><th>المتوقع</th><th>مكان القياس</th><th>قراءتك</th><th>الحكم</th></tr></thead>';
    var tbody = el('tbody');
    rows.forEach(function(r, i){
      var tr = el('tr');

      tr.appendChild(el('td', null, String(i+1)));

      var tdStage = el('td');
      tdStage.innerHTML = '<b>' + esc(r.stage.ar) + '</b>'
        + (r.page ? '<div class="muted">صفحة ' + r.page + '</div>' : '');
      tr.appendChild(tdStage);

      var tdNet = el('td','mono', r.net || '—');
      if (r.model && r.model.net && r.net && r.model.net.toUpperCase() !== r.net.toUpperCase()){
        tdNet.innerHTML = '<span class="tag">' + esc(r.net) + '</span><div class="muted">الموديل: <span class="tag">' + esc(r.model.net) + '</span></div>';
      } else if (!r.net && r.model && r.model.net){
        tdNet.innerHTML = '<span class="tag">' + esc(r.model.net) + '</span><div class="muted">من الموديل</div>';
      }
      tr.appendChild(tdNet);

      var tdExp = el('td','mono');
      var exp = r.lo + '–' + r.hi + ' V';
      var expSrc = (r.rangeSrc === 'file') ? 'الملف' : 'قالب عام';
      var html = '<span>' + exp + '</span><div class="muted">' + expSrc + '</div>';
      if (r.model && r.model.expected && String(r.model.expected).replace(/\s/g,'') !== exp.replace(/\s/g,'')){
        html += '<div class="muted">الموديل: <span class="tag">' + esc(r.model.expected) + '</span></div>';
      }
      tdExp.innerHTML = html;
      tr.appendChild(tdExp);

      var tdPt = el('td');
      var pt = r.mp || null;
      var refTxt = (r.inf && r.inf.ic) ? r.inf.ic : (r.model && r.model.ref ? r.model.ref : '');
      var refSrc = (r.inf && r.inf.ic) ? 'الملف' : (r.model && r.model.ref ? 'الموديل' : '');
      if (pt && pt.kind === 'testpoint'){
        tdPt.innerHTML = '<span class="tag">' + esc(pt.name) + '</span>'
          + (pt.x != null ? '<div class="muted mono">X ' + pt.x + ' · Y ' + pt.y + ' mm · ' + (pt.side==='T'?'TOP':'BOTTOM') + '</div>' : '');
      } else if (pt){
        tdPt.innerHTML = '<span class="tag">' + esc(pt.ref) + ':' + esc(pt.pin) + '</span>'
          + (pt.x != null ? '<div class="muted mono">X ' + pt.x + ' · Y ' + pt.y + ' mm · ' + (pt.side==='T'?'TOP':'BOTTOM') + '</div>' : '');
      } else if (refTxt){
        tdPt.innerHTML = '<span class="tag">' + esc(refTxt) + '</span><div class="muted">' + refSrc + '</div>';
      } else {
        tdPt.innerHTML = '<span class="muted">قالب عام — مفيش طرف معروف</span>';
      }
      if (r.model && r.model.ref && refTxt && r.model.ref.toUpperCase() !== String(refTxt).toUpperCase()){
        tdPt.innerHTML += '<div class="muted">الموديل: <span class="tag">' + esc(r.model.ref) + (r.model.pin ? ':' + esc(r.model.pin) : '') + '</span></div>';
      }
      var actWrap = el('div');
      actWrap.style.cssText = 'margin-top:6px';
      actWrap.appendChild(expectedBlock({
        key:pKey(r.net, '', r.stage.key, r.stage.ar), net:r.net, ref:'', pin:'', stage:r.stage.ar, stageKey:r.stage.key,
        expected:(r.lo + '–' + r.hi + ' V'), expSrc:(r.rangeSrc === 'file' ? 'file' : 'generic'), kind:'V',
        part:'', suspects:(S.bv && r.net) ? window.FAULT.rank(S.bv, S.pinNet, r.net).slice(0,6).map(function(x){ return x.ref; }).join(',') : ''
      }, function(pt){
        paintVerdict();
        if (pt && pt.state === 'missing'){
          S.stuck = key; S.stuckNet = r.net || ''; S.stuckStage = r.stage.ar;
          S.stuckSuspects = (S.bv && r.net) ? window.FAULT.rank(S.bv, S.pinNet, r.net).slice(0, 5).map(function(x){ return x.ref; }) : [];
          if (window.WORKSHOP) window.WORKSHOP.refresh({stuckStage:S.stuckStage, stuckNet:S.stuckNet, suspects:S.stuckSuspects});
        }
      }));
      tdPt.appendChild(actWrap);
      tr.appendChild(tdPt);

      // reading
      var tdRead = el('td');
      var inp = document.createElement('input');
      inp.type = 'text'; inp.inputMode = 'decimal'; inp.placeholder = 'قراءة';
      inp.style.cssText = 'width:80px;padding:5px 7px;border:1px solid var(--line);border-radius:7px;font-family:Consolas,monospace;direction:ltr';
      var key = (r.net || r.stage.key) + '|' + r.stage.key;
      var saved = null;
      window.MEAS.items().forEach(function(it){ if ((it.net || '') === (r.net || '') && it.step === r.stage.key) saved = it; });
      if (saved && saved.value) inp.value = saved.value;
      inp.addEventListener('focus', function(){ if (window.BOARD) window.BOARD.setLastInput(inp); });
      inp.addEventListener('input', function(){ r.reading = inp.value; paintVerdict(); });
      inp.addEventListener('change', function(){
        var v = parseFloat(inp.value.replace(',', '.'));
        if (isNaN(v)) return;
        window.MEAS.add({label:r.stage.ar, net:r.net || '', ref:'', pin:'',
                         lo:r.lo, hi:r.hi, unit:'V', step:r.stage.key});
        var k2 = pKey(r.net, '', r.stage.key, r.stage.ar);
        window.MEAS.setValue(k2, inp.value);
        window.MEAS.render();
        paintVerdict();
        if (window.__updateStuck) window.__updateStuck();
      });
      tdRead.appendChild(inp);
      tr.appendChild(tdRead);

      var tdVerdict = el('td');
      var trD = document.createElement('tr');
      trD.hidden = true;
      var tdD = document.createElement('td');
      tdD.colSpan = 7;
      tdD.style.background = '#11161c';
      trD.appendChild(tdD);
      var builtChecklist = false;
      function openChecklist(){
        if (!builtChecklist){ buildChecklistInto(tdD, r); builtChecklist = true; }
        trD.hidden = false;
      }
      tdStage.style.cursor = 'pointer';
      tdStage.title = 'اضغط تفتح نقاط الفحص على النت ده';
      tdStage.addEventListener('click', function(){
        if (!builtChecklist){ buildChecklistInto(tdD, r); builtChecklist = true; }
        trD.hidden = !trD.hidden;
      });

      var stuckBtn = el('button', null, 'أنا واقف هنا');
      stuckBtn.style.cssText = 'margin-top:6px;padding:4px 9px;border-radius:7px;border:1px solid #b3261e;background:#fff;color:#b3261e;cursor:pointer;font-size:12px;font-weight:600';
      stuckBtn.addEventListener('click', function(ev){
        ev.stopPropagation();
        S.stuck = (S.stuck === key) ? null : key;
        S.stuckNet = (S.stuck === key) ? (r.net || '') : '';
        S.stuckStage = (S.stuck === key) ? r.stage.ar : '';
        S.stuckSuspects = (S.stuck === key && S.bv && r.net) ? window.FAULT.rank(S.bv, S.pinNet, r.net).slice(0, 5).map(function(x){ return x.ref; }) : [];
        if (window.WORKSHOP) window.WORKSHOP.refresh({stuckStage:S.stuckStage, stuckNet:S.stuckNet, suspects:S.stuckSuspects});
        openChecklist();
        paintVerdict();
        if (window.__updateStuck){ try { window.__updateStuck(true); } catch(e){} }
        if (S.stuck && trD.scrollIntoView) trD.scrollIntoView({block:'nearest'});
      });

      function suspectsLine(){
        if (!S.bv || !r.net) return null;
        var sus = window.FAULT.rank(S.bv, S.pinNet, r.net).slice(0, 3);
        if (!sus.length) return null;
        var line = el('div','muted','ابدأ بـ: ');
        sus.forEach(function(s2, i){
          if (i) line.appendChild(document.createTextNode(' ← '));
          line.appendChild(designatorTag(s2.ref, s2.pin, tdD));
        });
        return line;
      }
      function paintVerdict(){
        tdVerdict.innerHTML = '';
        var v = parseFloat(inp.value.replace(',', '.'));
        var stuck = (S.stuck === key);
        var pt = window.MEAS.getPoint(stagePointKey(r.net, r.stage)) || {};
        if (stuck) tdVerdict.appendChild(el('span','mpBadge bad','واقف هنا'));

        if (isPulse(r.net)){
          tdVerdict.appendChild(el('div','muted','ده إشارة نبضة/Digital — المتري مش كفاية، اقراها بأوسيلوسكوب.'));
        }
        if (pt.state === 'missing'){
          tdVerdict.appendChild(el('span','mpBadge bad','النت مش موجود'));
          tdVerdict.appendChild(el('div','muted','بيلغي: أي حمل أو مرحلة بعد النت ده ما ينفعش تشتغل قبل ما النت يرجع.'));
          tdVerdict.appendChild(el('div','muted','التالي: ' + r.stage.gen));
          var l1 = suspectsLine(); if (l1) tdVerdict.appendChild(l1);
        } else if (pt.state === 'present'){
          tdVerdict.appendChild(el('span','mpBadge ok','النت موجود'));
          tdVerdict.appendChild(el('div','muted','التالي: انتقل للمرحلة اللي بعدها، والنت ده يعتبر سليم لحد ما تقيسه تحت الحمل.'));
        } else if (!isNaN(v)){
          var ok = (v >= r.lo && v <= r.hi);
          tdVerdict.appendChild(el('span', 'mpBadge ' + (ok ? 'ok' : 'bad'), ok ? 'داخل المدى' : 'خارج المدى'));
          if (!ok){
            tdVerdict.appendChild(el('div','muted','التالي: ' + r.stage.gen));
            var l2 = suspectsLine(); if (l2) tdVerdict.appendChild(l2);
          }
        } else if (!stuck){
          tdVerdict.appendChild(el('span','muted','لسه ما اتقاستش'));
        }
        if (stuck){
          tdVerdict.appendChild(el('div','muted','التالي: ' + r.stage.gen));
          var l3 = suspectsLine(); if (l3) tdVerdict.appendChild(l3);
        }
        tdVerdict.appendChild(stuckBtn);
      }
      paintVerdict();
      tr.appendChild(tdVerdict);
      tbody.appendChild(tr);
      tbody.appendChild(trD);
    });
    tb.appendChild(tbody);
    host.appendChild(tb);

    var aiRow = el('div');
    aiRow.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:10px';
    var aiBtn = el('button', null, 'فسّر قراءاتي الآن');
    aiBtn.style.cssText = 'padding:8px 16px;border-radius:9px;border:0;background:var(--brand);color:#fff;cursor:pointer;font-weight:700;font-size:13px';
    aiBtn.addEventListener('click', function(){ interpretNow(); });
    aiRow.appendChild(aiBtn);
    aiRow.appendChild(el('span','muted','بيقرا كل النقط اللي عليها قراءة أو قرار، مرة واحدة، لما تدوس إنت.'));
    host.appendChild(aiRow);

    if (built.signals.length){
      var sh = el('div');
      sh.style.cssText = 'margin-top:12px;font-weight:600;font-size:14px';
      sh.textContent = 'إشارات مسماة ظهرت في المخطط';
      host.appendChild(sh);
      var ul = el('div');
      ul.style.cssText = 'margin-top:6px;display:flex;gap:6px;flex-wrap:wrap';
      built.signals.forEach(function(sg){
        var t = el('span','tag click', sg.name + ' · ص ' + sg.pages.join(','));
        t.addEventListener('click', function(){ $('q').value = sg.name; doSearch(); });
        ul.appendChild(t);
      });
      host.appendChild(ul);
    }
  }

  // ---------------- AI panel ----------------
  function renderAiCard(){
    var host = $('aicard');
    host.hidden = false;
    host.innerHTML = '';
    function inpCss(){ return 'padding:7px 10px;border:1px solid var(--line);border-radius:8px;font-size:13px;width:100%'; }
    function btn(label, primary, fn){
      var b = el('button', null, label);
      b.style.cssText = 'padding:7px 13px;border-radius:8px;cursor:pointer;font-size:12.5px;font-weight:600;'
        + (primary ? 'border:0;background:var(--brand);color:#fff' : 'border:1px solid var(--brand);background:#fff;color:var(--brand)');
      b.addEventListener('click', fn);
      return b;
    }

    var h = el('div');
    h.style.cssText = 'font-weight:600;font-size:16px;margin-bottom:4px';
    h.textContent = 'مساعد الموديل — بيسأل الموديل، مش بيقرا من الملف';
    host.appendChild(h);
    var disc = el('div');
    disc.style.cssText = 'border:1px solid #6b5320;background:#1d1a10;border-radius:8px;padding:8px 10px;margin-top:6px;font-size:12.5px;color:#e8d9b5';
    disc.textContent = 'ملفاتك وقراءاتك بتفضل في المتصفح — مفيش رفع تلقائي. كل زر من أزرار الموديل بيبعت النص المكتوب جنبه للمزوّد المختار بس، وأول مرة في كل جلسة بيظهرلك إيه اللي هيطلع وموافقة أو إلغاء.';
    host.appendChild(disc);
    host.appendChild(el('div','muted','الاتصالات بتتخزن في المتصفح ده بس، وكل اتصال بيتبعت لمزوّده هو. ما فيه مفتاح مضمّن في الأداة، وكل حاجة تانية شغالة من غيره. مفتاح كل مزوّد منفصل: مفتاح Llama مش هو مفتاح Gemini، وكل اتصال بيتحفظ بمفتاحه لوحده.'));

    var sends = el('details');
    sends.style.marginTop = '8px';
    sends.appendChild(el('summary', null, 'إيه اللي بيتبعت مع كل زر'));
    var sl = el('div','muted');
    sl.style.cssText = 'font-size:12.5px;line-height:1.7;margin-top:4px';
    sl.innerHTML = '• «اقترح تسلسل الباور بالموديل»: موجز البورد + أول صفحات من نص المخطط.<br>'
      + '• «رتّب المشتبهين بالموديل»: اسم النت + قائمة المشتبهين من الملف + قراءتك.<br>'
      + '• «اشرح قراءتي»: النت + القراءة + المدى المتوقع.<br>'
      + '• «اقترح الخطوة التالية»: النت + القراءة + آخر خطوة.<br>'
      + '• «اقترح المكوّن البايظ»: موجز البورد + كل قراءاتك + المشتبهين من الملف.<br>'
      + '• «دور على الداتاشيت»: رقم القطعة واسم النت.';
    sends.appendChild(sl);
    host.appendChild(sends);

    var list = window.AI.conns();
    var cur = window.AI.active();

    var r1 = el('div');
    r1.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;align-items:center';
    var sel = document.createElement('select');
    sel.id = 'aiConnSel';
    sel.style.cssText = 'padding:7px 10px;border:1px solid var(--line);border-radius:8px;min-width:280px;direction:ltr;font-family:Consolas,monospace';
    list.forEach(function(cc){
      var o = document.createElement('option');
      o.value = cc.id;
      o.textContent = (cc.label || cc.provider) + ' — ' + cc.provider + ' — ' + (cc.model || 'بدون موديل');
      if (cur && cc.id === cur.id) o.selected = true;
      sel.appendChild(o);
    });
    sel.addEventListener('change', function(){ window.AI.setActive(sel.value); renderAiCard(); });
    r1.appendChild(sel);
    /* مزوّدون جاهزون: كل واحد بعنوانه وموديله الافتراضي، والمفتاح بيتحفظ لكل اتصال لوحده */
    var PRESETS = [
      {label:'OpenRouter', base:'https://openrouter.ai/api/v1', model:'meta-llama/llama-3.3-70b-instruct', paid:'فيه موديلات مجانية ومدفوعة'},
      {label:'Groq', base:'https://api.groq.com/openai/v1', model:'llama-3.3-70b-versatile', paid:'مجاني بحدود'},
      {label:'DeepSeek', base:'https://api.deepseek.com/v1', model:'deepseek-chat', paid:'مدفوع (رصيد)'},
      {label:'Qwen (DashScope)', base:'https://dashscope-intl.aliyuncs.com/compatible-mode/v1', model:'qwen-plus', paid:'مدفوع/حدود مجانية'},
      {label:'Together', base:'https://api.together.xyz/v1', model:'meta-llama/Llama-3.3-70B-Instruct-Turbo', paid:'مدفوع (رصيد)'},
      {label:'Ollama (محلي)', base:'http://localhost:11434/v1', model:'llama3.1', paid:'محلي ومجاني — مفيش مفتاح'}
    ];
    var pRow = el('div');
    pRow.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;margin-top:8px;align-items:center';
    pRow.appendChild(el('span','muted','مزوّد جاهز:'));
    PRESETS.forEach(function(pr){
      var b0 = el('button', null, pr.label);
      b0.style.cssText = 'padding:5px 10px;border-radius:8px;border:1px solid var(--brand);background:#141a21;color:var(--brand2);font-size:12px;font-weight:700;cursor:pointer';
      b0.title = pr.base + ' · ' + pr.model + ' · ' + pr.paid;
      b0.addEventListener('click', function(){
        var list0 = window.AI.conns();
        var found = null;
        list0.forEach(function(cc){ if (!found && (cc.baseUrl || '') === pr.base) found = cc; });
        if (!found){
          window.AI.saveConn({label:pr.label, provider:'openai', baseUrl:pr.base, key:'', model:pr.model});
          list0 = window.AI.conns();
          list0.forEach(function(cc){ if (!found && (cc.baseUrl || '') === pr.base) found = cc; });
        }
        if (found) window.AI.setActive(found.id);
        setAiOut('اتصال ' + pr.label + ' اتضبط: ' + pr.base + ' · الموديل الافتراضي ' + pr.model + ' · ' + pr.paid
          + (pr.base.indexOf('localhost') === 0 ? ' — المتصفح بيمنع طلبات http من صفحة https، فـ Ollama بيشتغل من النسخة الأوفلاين أو من صفحة على localhost.' : '')
          + ' — المفتاح بيتحفظ للاتصال ده لوحده.');
        renderAiCard();
      });
      pRow.appendChild(b0);
    });
    host.appendChild(pRow);
    var paidNote = el('div','muted');
    paidNote.style.cssText = 'font-size:12px;margin-top:4px';
    paidNote.textContent = 'المدفوع: DeepSeek و Together و Qwen (رصيد) — المجاني بحدود: Groq و OpenRouter (موديلات free) — محلي بلا مفتاح: Ollama.';
    host.appendChild(paidNote);

    r1.appendChild(btn('+ اتصال جديد', false, function(){
      window.AI.saveConn({label:'اتصال جديد', provider:'openai', baseUrl:'https://api.openai.com/v1', key:''});
      setAiOut('اتصال جديد اتضاف — املأ بياناته واحفظه.');
      renderAiCard();
    }));
    host.appendChild(r1);

    var c = cur ? JSON.parse(JSON.stringify(cur)) : window.AI.geminiDefault();
    var grid = el('div');
    grid.style.cssText = 'display:grid;grid-template-columns:auto 1fr;gap:6px 10px;margin-top:10px;align-items:center';
    function field(label, input){ grid.appendChild(el('div','muted',label)); grid.appendChild(input); }

    var nameIn = el('input'); nameIn.value = c.label || ''; nameIn.placeholder = 'اسم الاتصال'; nameIn.style.cssText = inpCss();
    var provSel = document.createElement('select');
    [['gemini','Gemini (Google AI Studio)'],['openai','OpenAI-compatible (OpenAI, OpenRouter, Groq, Ollama…)']].forEach(function(pp){
      var o = document.createElement('option'); o.value = pp[0]; o.textContent = pp[1];
      if (c.provider === pp[0]) o.selected = true;
      provSel.appendChild(o);
    });
    provSel.style.cssText = inpCss();
    var baseIn = el('input'); baseIn.value = c.baseUrl || ''; baseIn.placeholder = 'https://...'; baseIn.style.cssText = inpCss() + 'direction:ltr;text-align:left';
    var existingKey = window.AI.keyOf ? window.AI.keyOf(c.id) : (c.key || '');
    var keyIn = el('input'); keyIn.type = 'password'; keyIn.value = existingKey || '';
    keyIn.placeholder = existingKey ? 'المفتاح محفوظ — سيبها فاضية لو مش عايز تغيّره' : 'API key';
    keyIn.style.cssText = inpCss() + 'direction:ltr;text-align:left';
    var remWrap = el('label');
    remWrap.style.cssText = 'display:flex;gap:6px;align-items:center;font-size:12.5px;margin-top:6px;color:#e8d9b5';
    var remIn = document.createElement('input');
    remIn.type = 'checkbox'; remIn.id = 'aiRememberKey'; remIn.checked = !!c.remember;
    remWrap.appendChild(remIn);
    remWrap.appendChild(document.createTextNode('احفظ المفتاح على الجهاز ده (الافتراضي: الجلسة بس — بيتنسى لما تقفل التاب)'));
    var modelWrap = el('div');
    modelWrap.style.cssText = 'display:flex;flex-direction:column;gap:6px';
    var modelNote = el('div','muted');
    var modelSel = document.createElement('select');
    modelSel.id = 'aiModelSel';
    modelSel.style.cssText = inpCss() + 'direction:ltr;text-align:left';
    modelSel.addEventListener('change', function(){
      if (!modelSel.value) return;
      var g3 = JSON.parse(JSON.stringify(window.AI.active() || c));
      g3.model = modelSel.value;
      window.AI.saveConn(g3);
      modelNote.textContent = 'الموديل المختار: ' + modelSel.value + ' — اتحفظ.'
        + (modelSel.options.length > 1 ? (' (المتاح: ' + modelSel.options.length + ')') : '');
      var f0 = document.getElementById('aiFlash');
      if (f0){ f0.textContent = 'تم حفظ الموديل: ' + modelSel.value; f0.style.color = '#34d399'; }
    });
    modelWrap.appendChild(modelNote); modelWrap.appendChild(modelSel);
    var keyWrap = el('div');
    keyWrap.appendChild(keyIn); keyWrap.appendChild(remWrap);
    field('الاسم', nameIn); field('المزوّد', provSel); field('عنوان الـ API (base URL)', baseIn); field('المفتاح', keyWrap); field('الموديل', modelWrap);
    host.appendChild(grid);

    /* model list: needed-first message without a key, auto-load with one */
    var saved = window.AI.active();
    function fillModels(ms, cc){
      modelSel.innerHTML = '';
      ms.forEach(function(m){
        var o = document.createElement('option');
        o.value = m; o.textContent = m + (/flash-lite|lite|mini|small/i.test(m) ? '  (رخيص/سريع)' : '');
        if (cc && m === cc.model) o.selected = true;
        modelSel.appendChild(o);
      });
      modelSel.hidden = false;
      var chosen = modelSel.value;
      if (!cc || !cc.model || ms.indexOf(cc.model) < 0){
        var pick = ms.filter(function(m){ return /flash-lite|lite|mini|small/i.test(m); })[0] || ms[0];
        modelSel.value = pick; chosen = pick;
        var g4 = JSON.parse(JSON.stringify(window.AI.active() || cc));
        g4.model = pick;
        window.AI.saveConn(g4);
      }
      modelNote.textContent = 'الموديلات المتاحة (' + ms.length + ') — المختار: ' + chosen;
    }
    async function loadModels(auto){
      var cc = window.AI.active();
      if (!cc || !cc.key){
        modelSel.hidden = true;
        modelNote.textContent = 'محتاج مفتاح الأول: الصق المفتاح في خانة «المفتاح» فوق، اضغط «حفظ الاتصال»، وبعدها قائمة الموديلات بتتحمّل لوحدها من المزوّد.';
        return;
      }
      if (window.MODEL_CACHE && window.MODEL_CACHE[cc.id + '|' + cc.provider + '|' + cc.baseUrl]){
        fillModels(window.MODEL_CACHE[cc.id + '|' + cc.provider + '|' + cc.baseUrl], cc);
        return;
      }
      modelNote.textContent = 'بجيب الموديلات المتاحة من ' + cc.provider + '…';
      try {
        var ms = await window.AI.listModels();
        if (!ms.length){ modelSel.hidden = true; modelNote.textContent = 'المزوّد رجّع قائمة موديلات فاضية — اضغط «تحديث قائمة الموديلات» تاني، أو راجع صلاحية المفتاح على المزوّد.'; return; }
        window.MODEL_CACHE = window.MODEL_CACHE || {};
        window.MODEL_CACHE[cc.id + '|' + cc.provider + '|' + cc.baseUrl] = ms;
        fillModels(ms, cc);
      } catch(e){
        /* keep the last saved model selectable instead of a text box */
        var last = (window.AI.active() || cc || {}).model || '';
        modelSel.innerHTML = '';
        if (last){
          var o2 = document.createElement('option');
          o2.value = last; o2.textContent = last + '  (آخر موديل محفوظ)';
          o2.selected = true;
          modelSel.appendChild(o2);
          modelSel.hidden = false;
        } else {
          modelSel.hidden = true;
        }
        modelNote.textContent = window.AI.errText(e) + (last ? ' — الموديل المحفوظ «' + last + '» لسه شغال.' : '');
      }
    }
    loadModels(!c.key ? false : true);
    if (!baseIn.value) baseIn.value = (provSel.value === 'gemini') ? window.AI.GEMINI_BASE : 'https://api.openai.com/v1';
    provSel.addEventListener('change', function(){
      if (provSel.value === 'gemini' && baseIn.value.indexOf('googleapis') < 0) baseIn.value = window.AI.GEMINI_BASE;
      if (provSel.value === 'openai' && baseIn.value.indexOf('googleapis') >= 0) baseIn.value = 'https://api.openai.com/v1';
    });

    var r2 = el('div');
    r2.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;margin-top:8px';
    r2.appendChild(btn('حفظ الاتصال', true, function(){
      var typedKey = keyIn.value.trim();
      var conn = {id:c.id, label:(nameIn.value.trim() || 'اتصال'), provider:provSel.value,
                  baseUrl:baseIn.value.trim(), key:(typedKey || existingKey || ''), remember:remIn.checked,
                  model:(modelSel.value || (c.model || ''))};
      if (!conn.baseUrl){ flash('محتاج عنوان الـ API (base URL) قبل الحفظ.', true); setAiOut('محتاج عنوان الـ API (base URL) قبل الحفظ.'); return; }
      try {
        window.AI.saveConn(conn);
        var msg = 'تم حفظ الاتصال «' + conn.label + '» — ' + conn.provider + ' / ' + (conn.model || 'بدون موديل')
          + (conn.key ? (remIn.checked ? ' — المفتاح محفوظ على الجهاز.' : ' — المفتاح للجلسة دي بس.') : ' — بدون مفتاح لحد الآن.');
        setAiOut(msg);
        renderAiCard();
        var f = document.getElementById('aiFlash');
        if (f){ f.textContent = msg; f.style.color = '#34d399'; }
      } catch(e){
        flash('فشل الحفظ: ' + e.message, true);
        setAiOut('فشل الحفظ: ' + e.message);
      }
    }));
    r2.appendChild(btn('تحديث قائمة الموديلات', false, async function(){
      window.MODEL_CACHE = {};
      await loadModels(true);
      setAiOut(modelNote.textContent + ' (طلبات النهاردة: ' + window.AI.callsToday() + ')');
    }));
    if (list.length > 1){
      r2.appendChild(btn('حذف الاتصال', false, function(){
        var nm = c.label || c.provider;
        window.AI.delConn(c.id);
        setAiOut('تم حذف الاتصال «' + nm + '».');
        renderAiCard();
        var f = document.getElementById('aiFlash');
        if (f){ f.textContent = 'تم حذف الاتصال «' + nm + '».'; f.style.color = '#34d399'; }
      }));
    }
    r2.appendChild(btn('مسح المفتاح', false, function(){
      var nm = c.label || c.provider;
      var g2 = JSON.parse(JSON.stringify(c));
      g2.key = '';
      window.AI.saveConn(g2);
      setAiOut('تم مسح المفتاح من الاتصال «' + nm + '» — باقي الإعدادات محفوظة.');
      renderAiCard();
      var f = document.getElementById('aiFlash');
      if (f){ f.textContent = 'تم مسح المفتاح من الاتصال «' + nm + '».'; f.style.color = '#34d399'; }
    }));
    host.appendChild(r2);

    var flashBox = el('div');
    flashBox.id = 'aiFlash';
    flashBox.style.cssText = 'margin-top:8px;font-size:13px;min-height:18px';
    host.appendChild(flashBox);
    function flash(msg, err){
      flashBox.textContent = msg;
      flashBox.style.color = err ? '#f87171' : '#34d399';
      clearTimeout(flashBox._t);
      flashBox._t = setTimeout(function(){ flashBox.textContent = ''; }, 7000);
    }

    var actions = el('div');
    actions.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;margin-top:12px';
    var seqBtn = btn('اقترح تسلسل الباور بالموديل', true, function(){ runAi('sequence', ''); });
    seqBtn.title = 'بيبعت: موجز البورد + أول صفحات من نص المخطط';
    actions.appendChild(seqBtn);
    host.appendChild(actions);

    var qrow = el('div');
    qrow.style.cssText = 'display:flex;gap:8px;margin-top:8px;flex-wrap:wrap';
    var q = el('input');
    q.type = 'text'; q.placeholder = 'اسأل عن البورد المحمّل… مثال: فين +3VALW وبيتولد من إيه؟';
    q.style.cssText = 'flex:1 1 300px;padding:9px 11px;border:1px solid var(--line);border-radius:8px';
    var ask = btn('اسأل', false, function(){ if (q.value.trim()) runAi('question', q.value.trim()); });
    q.addEventListener('keydown', function(e){ if (e.key === 'Enter' && q.value.trim()) runAi('question', q.value.trim()); });
    qrow.appendChild(q); qrow.appendChild(ask);
    var brief = el('button', null, 'اسأل إنستنكت (نسخ الموجز)');
    brief.style.cssText = 'padding:9px 18px;border-radius:8px;border:1px solid #0f4c81;background:#0f4c81;color:#fff;cursor:pointer;font-weight:600';
    brief.addEventListener('click', function(){ copyBrief(q.value.trim()); });
    qrow.appendChild(brief);
    host.appendChild(qrow);

    var out = el('div','aiOut');
    out.id = 'aiOut';
    out.textContent = 'ما فيه ردّ من الموديل لحد الآن.';
    host.appendChild(out);

    /* قسم الاتصال والمفتاح: مطوي افتراضيًا، وبيتفتكر حالته */
    try {
      var kids = Array.prototype.slice.call(host.children);
      var startIdx = kids.indexOf(r1);
      if (startIdx > 0){
        var det = document.createElement('details');
        det.id = 'aiConnSection';
        det.style.cssText = 'margin-top:8px;border:1px solid var(--line);border-radius:8px;padding:6px 10px';
        var sumEl = document.createElement('summary');
        sumEl.style.cssText = 'cursor:pointer;font-weight:700;font-size:13px';
        var setTxt = (cur && cur.key)
          ? ('مضبوط: ' + (cur.label || cur.provider) + ' · ' + (cur.model || 'بدون موديل'))
          : 'مش مضبوط — مفيش مفتاح';
        sumEl.textContent = 'الاتصال والمفتاح — ' + setTxt;
        det.appendChild(sumEl);
        for (var ii = startIdx; ii < kids.length; ii++) det.appendChild(kids[ii]);
        host.appendChild(det);
        var OPENKEY = 'schematic_ai_conn_open_v1';
        try { det.open = localStorage.getItem(OPENKEY) === '1'; } catch(e){ det.open = false; }
        det.addEventListener('toggle', function(){ try { localStorage.setItem(OPENKEY, det.open ? '1' : '0'); } catch(e){} });
        var keepOut = det.querySelector('#aiOut');
        if (keepOut) host.appendChild(keepOut);
      }
    } catch(e){}
  }

  function setAiOut(t){ var o = $('aiOut'); if (o) o.textContent = t; }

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
      L.push('تسلسل مستنتج من أطراف التشغيل (EN/VR_ON) — مش مؤكد:');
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
      } else if (S.bv && S.bv.nets[q]){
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
    box.appendChild(el('div','aiNote','ردّ الموديل اندمج في جدول تسلسل الباور فوق كعمود إضافي على كل صف (مكتوب عليه «الموديل»). ما استبدلش قيم الملف، والاختلافات ظاهرة في نفس الصف.'));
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
  if (window.WORKSHOP) window.WORKSHOP.refresh({readings:[], bv:null});
  if ($('benchToggle')) $('benchToggle').addEventListener('click', toggleBench);
  if ($('undoBtn')) $('undoBtn').addEventListener('click', function(){ undoLast(); });
  try { applyBench(); } catch(e){}
  hookDrop('dropPdf','filePdf', loadPdf);
  hookDrop('dropBv','fileBv', loadBv);
  $('go').addEventListener('click', doSearch);
  $('q').addEventListener('keydown', function(e){ if (e.key === 'Enter') doSearch(); });

  /* ===== وضع القياس: كارت «الخطوة التالية» + مسار العطل + لوحة المفاتيح + الصوت ===== */
  var SKIP = {};      // stageKey -> true: اتخطّت، ولسه «ما اتقاستش»
  var UNDO = [];      // [{key, prev}]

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
                expected:r.lo + '–' + r.hi + ' V', expSrc:r.rangeSrc || 'generic', key:stagePointKey(r.net, r.stage)};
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
              expected:r.lo + '–' + r.hi + ' V', expSrc:r.rangeSrc || 'generic',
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

  function undoLast(){
    var last = UNDO.pop();
    if (!last){ flash('مفيش حاجة أتراجع عنها.'); return; }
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
           expected:(r.lo + '–' + r.hi + ' V'), kind:(mp.kind === 'testpoint' ? 'نقطة قياس' : 'رجل مكوّن')});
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
      var head = el('div','muted','المفروض: ' + r.lo + '–' + r.hi + ' V · المصدر: ' + (r.rangeSrc === 'file' ? 'من اسم النت في الملف' : 'تقدير عام'));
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
        if (state === 'clear'){ window.MEAS.setPoint(sKey, {}); }
        else {
          var np = {state:state, net:r.net, at:Date.now(), stageKey:r.stage.key, kind:'V', unit:'V'};
          if (val !== undefined) np.value = val;
          np.expected = r.lo + '–' + r.hi + ' V'; np.expectedSrc = (r.rangeSrc === 'file' ? 'file' : 'generic');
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
      body.appendChild(el('div','muted','↑↓ تنقل · Enter خانة القراءة · Space «اتقاس» · اسحب الصف ترتّب · كليك يمين قائمة'));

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
          p4.state = 'present'; p4.net = r.net; p4.ref = it.ref; p4.pin = it.pin || ''; p4.at = Date.now();
          window.MEAS.setPoint(key, p4); paintV(); tone(true);
          stateLine('اتقاس: ' + it.ref + ' موجود'); if (window.__updateStuck){ try { window.__updateStuck(true); } catch(e){} }
        }));
        acts.appendChild(mini('مش موجود', function(){
          var p5 = window.MEAS.getPoint(key) || {};
          UNDO.push({key:key, prev: p5.state ? JSON.parse(JSON.stringify(p5)) : null});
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
    if (step.expSrc){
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
})();
