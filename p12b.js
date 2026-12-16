(function(){
  "use strict";
  var X = window.__APPX || (window.__APPX = {});
  if (!X.__call) X.__call = function(n, a){ var f = X[n]; if (typeof f !== "function") throw new Error("module missing: " + n); return f.apply(null, a); };
  var $ = X.$;
  var LEVEL_TEXT = X.LEVEL_TEXT;
  var S = X.S;
  var STAGES = X.STAGES;
  var buildStages = X.buildStages;
  var datasheetLookup = X.datasheetLookup;
  var designatorTag = X.designatorTag;
  var doSearch = X.doSearch;
  var el = X.el;
  var esc = X.esc;
  var hi = X.hi;
  var interpretNow = X.interpretNow;
  var isPulse = X.isPulse;
  var mm = X.mm;
  var msg = X.msg;
  var pKey = X.pKey;
  var powerLevel = X.powerLevel;
  var renderBoardCard = X.renderBoardCard;
  var renderModelOnly = X.renderModelOnly;
  var renderModelSection = X.renderModelSection;
  var searchLinks = X.searchLinks;
  var srcBadge = X.srcBadge;
var UNDO = [];      // [{key, prev}]
var SKIP = {};      // stageKey -> true: اتخطّت، ولسه «ما اتقاستش»
  function copyBrief(){ return X.__call("copyBrief", arguments); }
  function flash(){ return X.__call("flash", arguments); }
  function renderNextCard(){ return X.__call("renderNextCard", arguments); }
  function runAi(){ return X.__call("runAi", arguments); }
  function stagePointKey(){ return X.__call("stagePointKey", arguments); }
  function stageVerdict(){ return X.__call("stageVerdict", arguments); }
  function updateUndoBtn(){ return X.__call("updateUndoBtn", arguments); }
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
    var disc = el('div','muted');
    disc.style.cssText = 'font-size:12px;margin-top:6px;line-height:1.6';
    disc.textContent = 'هيتبعت للموديل: اختار زر، والحقول اللي هتتبعت بالظبط هتظهر هنا قبل الإرسال.';
    var slot = el('div');
    slot.className = 'aiSlot';
    slot.style.cssText = 'margin-top:6px';
    var btns = [];
    ['rank','explain','next'].forEach(function(kind){
      var f = AI_FIELDS[kind];
      var b = el('button', null, f.label);
      b.style.cssText = 'padding:7px 12px;border-radius:8px;border:1px solid var(--brand);background:#fff;color:var(--brand);cursor:pointer;font-size:12.5px;font-weight:600';
      b.title = 'بيبعت: ' + f.ar;
      var show = function(){ disc.textContent = 'هيتبعت للموديل (' + f.label + '): ' + f.ar + '. مفيش أي حقل تاني بيتبعت.'; };
      b.addEventListener('mouseenter', show);
      b.addEventListener('focus', show);
      b.addEventListener('click', function(ev){ ev.stopPropagation(); show(); faultAi(r, kind, slot, btns); });
      btns.push(b);
      aiRow.appendChild(b);
    });
    td.appendChild(aiRow);
    td.appendChild(disc);
    td.appendChild(slot);
  }

  /* what each button is allowed to send — the disclosure line reads from here too */
  var AI_FIELDS = {
    rank:    {label:'رتّب المشتبهين بالموديل', ar:'اسم النت + المشتبهين من الملف + قراءتك', keys:['net','suspects','reading']},
    explain: {label:'اشرح قراءتي بالموديل', ar:'النت + القراءة + المدى المتوقع', keys:['net','reading','expected']},
    next:    {label:'اقترح الخطوة التالية بالموديل', ar:'النت + القراءة + آخر خطوة', keys:['net','reading','stage']}
  };

  async function faultAi(r, kind, slot, btns){
    var f = AI_FIELDS[kind];
    if (!f || !slot) return;
    if (btns && btns.length && btns[0].disabled) return; /* في الطلب — مفيش ضغط تاني */
    slot.innerHTML = ''; /* مكان نتيجة واحد للصف */
    function busy(on){
      (btns || []).forEach(function(b){ b.disabled = on; b.style.opacity = on ? '.55' : '1'; b.style.cursor = on ? 'wait' : 'pointer'; });
    }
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
      slot.appendChild(box0);
      setAiOut('بدون مفتاح: الترتيب المحلي ظاهر تحت النت، واللينكات جاهزة للداتاشيت.');
      return;
    }
    var full = {};
    full.net = r.net;
    full.stage = r.stage.ar;
    full.expected = (r.lo != null && r.hi != null) ? (r.lo + '–' + r.hi + ' V') : 'غير معروف';
    full.reading = r.reading || '';
    if (f.keys.indexOf('suspects') >= 0){
      var items = (S.bv && r.net) ? window.FAULT.rank(S.bv, S.pinNet, r.net) : [];
      full.suspects = items.map(function(it, i){
        return (i+1) + ') ' + it.ar + ' — ' + it.ref + (it.pin ? ':' + it.pin : '') + (it.value ? ' (' + it.value + ')' : '')
          + (it.coords ? ' — ' + it.coords : '') + (it.other ? ' — نت ' + it.other : '');
      }).join('\n') || 'لا يوجد';
    }
    var ctx = {};
    f.keys.forEach(function(k){ if (k in full) ctx[k] = full[k]; });

    var box = el('div','aiOut','بجيب ردّ الموديل…');
    box.style.borderColor = '#2a4a63';
    slot.appendChild(box);
    busy(true);
    try {
      var text = await window.AI.call(window.AI.buildFaultPrompt(kind, ctx));
      box.innerHTML = '<b>الموديل — اجتهاد، مش من الملف</b>\n\n' + esc(text);
    } catch(e){ box.textContent = window.AI.errText(e); }
    finally { busy(false); }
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
    S.__netCI = null;
    S.__focusSig = '';
    SKIP = {};
    UNDO = [];
    try { updateUndoBtn(); } catch(e){}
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
    mdet.appendChild(el('summary', null, 'مراحل من معرفة الموديل — لما الملف ما يغطيش المرحلة'));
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
    h.textContent = 'مراحل الفحص — ترتيب القياس';
    host.appendChild(h);
    host.appendChild(el('div','aiNote','الجدول ده ترتيب فحص للقياس، مش تسلسل الباور الرسمي للبوردة. كل صف: المرحلة، النت، المدى المتوقع، مكان القياس، قراءتك، والحكم. المصدر مكتوب على كل خانة: «الملف» يعني من البوردفيو/المخطط، «قالب عام» يعني قيمة افتراضية مش من الملف، «الموديل» يعني جايه من Gemini. لو الملف والموديل اختلفوا، الاتنين بيظهروا. لو الملف نفسه فيه ترتيب مكتوب، ده بيظهر في كارت «مقتطف ترتيب من نص الملف» فوق.'));

    /* تسلسل الباور نفسه مش في الملف: لينك بحث يدوي من رقم البورد العام بس — مش نتيجة من الأداة */
    (function(){
      var raw = S.pdfName || S.bvName || (($('boardModelIn') || {}).value || '');
      var m = String(raw || '').match(/(LA-[A-Z0-9]{3,7}|NM-[A-Z0-9]{3,7}|[A-Z]{2,4}-[A-Z0-9]{3,6})/i);
      var bid = m ? m[0].toUpperCase() : '';
      if (!bid) return;
      var box = el('div');
      box.style.cssText = 'margin:6px 0 12px';
      box.appendChild(el('div','muted','ترتيب المراحل والتوقيت مش مكتوبين في ملف البورد. لو عايز تدوّر بنفسك على تسلسل الباور للموديل ده:'));
      var a = el('a', null, 'بحث يدوي: ' + bid + ' power sequence');
      a.href = 'https://www.google.com/search?q=' + encodeURIComponent(bid + ' power sequence');
      a.target = '_blank'; a.rel = 'noreferrer';
      a.style.cssText = 'display:inline-block;margin-top:4px;padding:5px 10px;border-radius:7px;border:1px solid var(--brand);background:#141a21;color:var(--brand2);font-size:12px;font-weight:600;text-decoration:none';
      box.appendChild(a);
      box.appendChild(el('div','muted','ده بحث في تاب جديد باسم رقم البورد بس — مش نتيجة جاية من الأداة، وأي نتيجة لازم تتأكد منها بنفسك.'));
      host.appendChild(box);
    })();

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
      var exp = (r.lo == null || r.hi == null) ? 'غير معروف' : (r.lo + '–' + r.hi + ' V');
      var expSrc = (r.rangeSrc === 'name')
                 ? ('اسم النت من الملف' + (r.page ? (' — صفحة ' + r.page) : '') + (r.nominal != null ? (' · ' + r.nominal + ' V ± ' + r.tol + ' V محسوب') : ''))
                 : (r.rangeSrc === 'file' ? ('الملف' + (r.page ? (' — صفحة ' + r.page) : ''))
                 : (r.rangeSrc === 'unknown' ? 'مش من الملف — محتاج تأكيد' : 'قالب عام'));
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
        tdPt.innerHTML = '<span class="muted">مش من الملف — مفيش طرف معروف للقياس</span>';
      }
      if (r.model && r.model.ref && refTxt && r.model.ref.toUpperCase() !== String(refTxt).toUpperCase()){
        tdPt.innerHTML += '<div class="muted">الموديل: <span class="tag">' + esc(r.model.ref) + (r.model.pin ? ':' + esc(r.model.pin) : '') + '</span></div>';
      }
      var actWrap = el('div');
      actWrap.style.cssText = 'margin-top:6px';
      actWrap.appendChild(expectedBlock({
        key:pKey(r.net, '', r.stage.key, r.stage.ar), net:r.net, ref:'', pin:'', stage:r.stage.ar, stageKey:r.stage.key,
        expected:(r.lo == null || r.hi == null ? '' : (r.lo + '–' + r.hi + ' V')), expSrc:(r.rangeSrc === 'name' ? 'name' : (r.rangeSrc === 'file' ? 'file' : 'unknown')), kind:'V',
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
      inp.className = 'measInp';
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
          if (r.lo == null || r.hi == null){
            /* مفيش مدى من الملف — القراءة تتسجل، ومش بنحكم عليها ناجحة ولا بايظة */
            tdVerdict.appendChild(el('span','mpBadge','مسجّل'));
            tdVerdict.appendChild(el('div','muted','مفيش مدى معروف للمرحلة دي من ملف البورد — سجّلنا قراءتك بس مش بنحكم عليها.'));
          } else {
            var ok = (v >= r.lo && v <= r.hi);
            tdVerdict.appendChild(el('span', 'mpBadge ' + (ok ? 'ok' : 'bad'), ok ? 'داخل المدى' : 'خارج المدى'));
          }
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


  X.AI_FIELDS = AI_FIELDS;
  X.BENCH_KEY = BENCH_KEY;
  X.SKIP = SKIP;
  X.UNDO = UNDO;
  X.applyBench = applyBench;
  X.benchOn = benchOn;
  X.buildChecklistInto = buildChecklistInto;
  X.expectedBlock = expectedBlock;
  X.faultAi = faultAi;
  X.flowState = flowState;
  X.isolationPoint = isolationPoint;
  X.paintFlow = paintFlow;
  X.renderAiCard = renderAiCard;
  X.renderPowerCard = renderPowerCard;
  X.resetBoardScope = resetBoardScope;
  X.setAiOut = setAiOut;
  X.syncStuckFromPoints = syncStuckFromPoints;
  X.toggleBench = toggleBench;
})();
