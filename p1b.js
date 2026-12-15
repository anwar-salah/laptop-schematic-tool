/* Workshop: fault log, good-vs-faulty comparison, injection helper, customer report. Browser only. */
window.WORKSHOP = (function(){
  "use strict";
  var LOG = 'schematic_fault_log_v1';
  var SET = 'schematic_workshop_settings_v1';

  function readLog(){ try { return JSON.parse(localStorage.getItem(LOG) || '[]'); } catch(e){ return []; } }
  function writeLog(a){ try { localStorage.setItem(LOG, JSON.stringify(a)); } catch(e){} }
  function settings(){ try { return JSON.parse(localStorage.getItem(SET) || '{}'); } catch(e){ return {}; } }
  function saveSettings(o){ try { localStorage.setItem(SET, JSON.stringify(o)); } catch(e){} }

  function el(tag, cls, txt){ var d = document.createElement(tag); if (cls) d.className = cls; if (txt != null) d.textContent = txt; return d; }
  function esc(s){ return String(s == null ? '' : s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
  function stamp(){ var d = new Date(); function p(n){ return (n<10?'0':'') + n; }
    return d.getFullYear() + '-' + p(d.getMonth()+1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()); }

  function addEntry(e){
    var a = readLog();
    e.id = 'f' + Date.now().toString(36);
    e.at = e.at || stamp();
    a.unshift(e);
    writeLog(a);
    return e;
  }
  function delEntry(id){ writeLog(readLog().filter(function(x){ return x.id !== id; })); }
  function entries(model){
    var a = readLog();
    if (!model) return a;
    var q = String(model).toUpperCase();
    return a.filter(function(x){ return String(x.model || '').toUpperCase().indexOf(q) >= 0 || q.indexOf(String(x.model || '').toUpperCase()) >= 0; });
  }
  function commonFaults(model){
    var rows = entries(model), by = {};
    rows.forEach(function(r){
      var k = (r.replaced || r.symptom || 'غير مذكور').trim();
      if (!k) return;
      by[k] = by[k] || {key:k, n:0, last:''};
      by[k].n++;
      if (r.at > by[k].last) by[k].last = r.at;
    });
    return Object.keys(by).map(function(k){ return by[k]; }).sort(function(a,b){ return b.n - a.n; }).slice(0, 8);
  }

  /* --- comparison --- */
  function compare(known, faulty, type){
    var k = parseFloat(String(known).replace(',', '.')), f = parseFloat(String(faulty).replace(',', '.'));
    if (isNaN(k) || isNaN(f)) return null;
    var diff = +(f - k).toFixed(3);
    var pct = k ? +((diff / k) * 100).toFixed(1) : null;
    var lim = type === 'ohm' ? 30 : type === 'diode' ? 10 : 5;   // % limits per measurement type
    var same = pct === null ? diff === 0 : Math.abs(pct) <= lim;
    return {known:k, faulty:f, diff:diff, pct:pct, same:same, limit:lim,
            verdict: same ? 'قريب من السليم' : (diff < 0 ? 'أقل من السليم' : 'أعلى من السليم')};
  }

  /* --- injection helper: computed from the rail's own data, never a guess --- */
  function injection(netName, expectedText, bv){
    var vNom = null, src = '';
    try { if (window.BVLib && window.BVLib.railVolts) vNom = window.BVLib.railVolts(netName); } catch(e){ vNom = null; }
    if (vNom != null){ src = 'اسم النت (' + netName + ')'; }
    if (vNom == null){
      var m = /(\d+(?:\.\d+)?)\s*V/.exec(String(netName || ''));
      if (m){ vNom = parseFloat(m[1]); if (vNom === 3) vNom = 3.3; if (vNom === 5) vNom = 5.0; src = 'اسم النت (' + netName + ')'; }
    }
    if (vNom == null && expectedText){
      var r = /(\d+(?:\.\d+)?)\s*[–-]\s*(\d+(?:\.\d+)?)/.exec(String(expectedText));
      if (r){ vNom = +(((parseFloat(r[1]) + parseFloat(r[2])) / 2).toFixed(2)); src = 'المدى المتوقع للمرحلة (' + expectedText + ')'; }
    }
    if (vNom == null) return {ok:false, why:'مفيش جهد اسمي معروف للنت ده من الملف ولا من اسمه — مش هحسب رقم من عندي. اكتب الجهد الاسمي أو حدّد المرحلة من جدول تسلسل الباور.'};
    var vInj = Math.min(1.0, Math.max(0.5, +(vNom * 0.3).toFixed(1)));
    var parts = [], caps = 0, loads = 0;
    if (bv && bv.nets && bv.nets[netName]){
      var nodes = bv.nets[netName];
      nodes.forEach(function(nd){
        var c = bv.comp[nd[0]];
        if (!c) return;
        var pins = Object.keys(c.n || {}).length;
        if (pins >= 8){ loads++; if (parts.length < 8) parts.push(nd[0] + ' (IC ' + (c.v || '') + ')'); }
        else if (pins === 2){ caps++; if (parts.length < 8) parts.push(nd[0] + ' (' + (c.v || '') + ')'); }
      });
    }
    return {
      ok:true, vNom:vNom, vNomSrc:src, vInj:vInj,
      iLimit:1.0,
      parts:parts, caps:caps, loads:loads, nodes:(bv && bv.nets && bv.nets[netName]) ? bv.nets[netName].length : 0,
      why:[
        'الجهد الاسمي ' + vNom + ' V مأخوذ من ' + src + '.',
        'جهد الحقن المقترح = 30% من الاسمي بحد أقصى 1.0 V = ' + vInj + ' V (ابدأ بأقل، وارفع بالتدريج وأنت بتراقب التيار).',
        'حد التيار ابدأ بـ 1.0 A: ده أقل من أي حمل تشغيلي على النت، ولو فيه short حقيقي التيار هيقف عند الحد فما يحرقش المسار.',
        'ما تعديش الجهد الاسمي (' + vNom + ' V) في أي حال — فوق كده بتبدأ تشغّل أطراف مش المفروض تشتغل.',
        'على النت: ' + caps + ' مكثف/عنصر ثنائي و' + loads + ' حمل IC — افصل الحمل الأكبر واحد واحد وانت شايف التيار بينزل ولا لأ.'
      ]
    };
  }

  /* --- customer report --- */
  function reportHtml(entry, techName){
    var rows = (entry.readings || []).map(function(r){
      return '<tr><td>' + esc(r.label || '') + '</td><td class="mono">' + esc(r.net || '') + '</td><td class="mono">'
        + esc(r.ref || '') + '</td><td class="mono">' + esc((r.value || '') + ' ' + (r.unit || '')) + '</td><td class="mono">'
        + esc(r.expected || '') + '</td><td>' + esc(r.result || '') + '</td></tr>';
    }).join('');
    return '<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>تقرير — ' + esc(entry.model || '') + '</title>'
      + '<style>'
      + 'body{font-family:"Segoe UI",Tahoma,Arial,sans-serif;color:#111;margin:28px;line-height:1.7}'
      + 'h1{font-size:20px;margin:0 0 4px}h2{font-size:15px;margin:22px 0 6px;border-bottom:1px solid #ccc;padding-bottom:4px}'
      + 'table{width:100%;border-collapse:collapse;font-size:12.5px;margin-top:6px}'
      + 'th,td{border:1px solid #bbb;padding:6px 8px;text-align:right}.mono{font-family:Consolas,monospace;direction:ltr;text-align:left}'
      + '.meta{font-size:13px;color:#444}.sig{margin-top:36px;display:flex;justify-content:space-between;font-size:13px}'
      + '@media print{body{margin:12mm}}'
      + '</style></head><body>'
      + '<h1>تقرير صيانة بورد لابتوب</h1>'
      + '<div class="meta">' + esc(entry.model || '') + ' — ' + esc(entry.at || '') + '</div>'
      + '<h2>الشكوى والعطل</h2>'
      + '<div>' + esc(entry.symptom || '—') + '</div>'
      + '<h2>القراءات</h2>'
      + '<table><thead><tr><th>المرحلة</th><th>النت</th><th>النقطة</th><th>القراءة</th><th>المتوقع</th><th>الحكم</th></tr></thead><tbody>'
      + (rows || '<tr><td colspan="6">لا توجد قراءات مسجّلة</td></tr>')
      + '</tbody></table>'
      + (entry.stuckStage ? ('<h2>المرحلة المتوقفة</h2><div>' + esc(entry.stuckStage) + (entry.stuckNet ? (' — <span class="mono">' + esc(entry.stuckNet) + '</span>') : '') + '</div>') : '')
      + ((entry.suspects && entry.suspects.length) ? ('<h2>المشتبهون وقت الإصلاح</h2><div class="mono">' + esc(entry.suspects.join(', ')) + '</div>') : '')
      + ((entry.notes && entry.notes.length) ? ('<h2>ملاحظات</h2><div>' + esc(entry.notes.join(' · ')) + '</div>') : '')
      + '<h2>الجزء المستبدل والنتيجة</h2>'
      + '<div>' + esc(entry.replaced || '—') + '</div>'
      + '<div class="meta">النتيجة: ' + esc(entry.outcome || '—') + '</div>'
      + '<div class="sig"><span>الفني: ' + esc(techName || '________________') + '</span><span>التوقيع: ________________</span></div>'
      + '</body></html>';
  }

  function openReport(entry, techName){
    var w = window.open('', '_blank');
    if (!w) return false;
    w.document.write(reportHtml(entry, techName));
    w.document.close();
    setTimeout(function(){ try { w.focus(); w.print(); } catch(e){} }, 350);
    return true;
  }

  /* --- UI --- */
  function card(title, open){
    var d = document.createElement('details');
    if (open) d.open = true;
    var s = document.createElement('summary');
    s.textContent = title;
    s.style.cssText = 'cursor:pointer;font-weight:700;font-size:15px;padding:4px 0';
    d.appendChild(s);
    return d;
  }
  function row(children){
    var r = el('div');
    r.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:8px';
    children.forEach(function(c){ r.appendChild(c); });
    return r;
  }
  function input(ph, val, w){
    var i = el('input');
    i.placeholder = ph; if (val != null) i.value = val;
    i.style.cssText = 'padding:7px 10px;border:1px solid var(--line);border-radius:8px;background:#0c1116;color:var(--ink);font-size:13px;'
      + (w ? ('flex:0 0 ' + w) : 'flex:1 1 200px');
    return i;
  }
  function button(label, primary, fn){
    var b = el('button', null, label);
    b.style.cssText = 'padding:7px 13px;border-radius:8px;cursor:pointer;font-size:12.5px;font-weight:700;'
      + (primary ? 'border:0;background:var(--brand);color:#fff' : 'border:1px solid var(--brand);background:#141a21;color:var(--brand2)');
    b.addEventListener('click', fn);
    return b;
  }
  function msg(host){ var m = el('div','muted'); m.style.cssText = 'font-size:12.5px;margin-top:6px;min-height:16px'; host.appendChild(m); return m; }

  var CTX = {model:'', readings:[], bv:null, stuckNet:'', expected:'', stuckStage:'', suspects:[]};
  var UI = null;
  var LIB_KEY = 'schematic_reflib_v1';
  function libRead(){ try { var o = JSON.parse(localStorage.getItem(LIB_KEY) || '{}'); return (o && typeof o === 'object') ? o : {}; } catch(e){ return {}; } }
  function libWrite(o){ try { localStorage.setItem(LIB_KEY, JSON.stringify(o)); } catch(e){} }
  /* رقم البورد مش اسم الملف: LA-G891P / NM-C101 / LA-D704P */
  function boardNoFrom(txt){
    var m = String(txt || '').match(/(LA-[A-Z0-9]{3,7}|NM-[A-Z0-9]{3,7}|[A-Z]{2,4}-[A-Z0-9]{3,6})/i);
    return m ? m[0].toUpperCase() : '';
  }
  function libBoardNo(){
    var typed = UI && UI.board ? String(UI.board.value || '').trim() : '';
    if (typed) return boardNoFrom(typed) || typed.toUpperCase();
    return boardNoFrom(CTX.model || '');
  }
  function libSave(){
    var key = libBoardNo();
    var m = UI && UI.libMsg;
    if (!key){ if (m){ m.textContent = 'اكتب رقم البورد الأول (مثال: LA-G891P).'; m.style.color = '#f87171'; } return; }
    var rd = liveReadings();
    if (!rd.length){ if (m){ m.textContent = 'مفيش قياسات مسجّلة تحفظها.'; m.style.color = '#f87171'; } return; }
    var lib = libRead();
    var e = lib[key] || {board:key, readings:[], at:0, model:''};
    var seen = {};
    e.readings.forEach(function(r){ seen[(r.net || '') + '|' + (r.ref || '') + '|' + (r.pin || '')] = r; });
    rd.forEach(function(r){
      var k = (r.net || '') + '|' + (r.ref || '') + '|' + (r.pin || '');
      var cur = seen[k] || {};
      seen[k] = {net:r.net, ref:r.ref, pin:r.pin, value:r.value, unit:r.unit, lo:r.lo, hi:r.hi, result:r.result, at:Date.now(), prev: cur.value || ''};
    });
    e.readings = Object.keys(seen).map(function(k){ return seen[k]; });
    e.at = Date.now();
    e.model = CTX.model || e.model || '';
    lib[key] = e;
    libWrite(lib);
    if (m){ m.textContent = 'اتحفظت ' + e.readings.length + ' قراءة تحت ' + key + '.'; m.style.color = '#34d399'; }
    if (UI && UI.paintLib) UI.paintLib();
  }
  function libExport(){
    var lib = libRead();
    var blob = new Blob([JSON.stringify({v:1, exported:new Date().toISOString(), boards:lib}, null, 2)], {type:'application/json'});
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'reference-measurements-' + new Date().toISOString().slice(0, 10) + '.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function(){ URL.revokeObjectURL(a.href); }, 3000);
  }
  function libImport(file, done){
    var fr = new FileReader();
    fr.onload = function(){
      try {
        var data = JSON.parse(String(fr.result || '{}'));
        var incoming = data.boards || data;
        var lib = libRead(), n = 0;
        Object.keys(incoming).forEach(function(k){
          var src = incoming[k];
          if (!src || !src.readings) return;
          var key = boardNoFrom(k) || String(k).toUpperCase();
          var e = lib[key] || {board:key, readings:[], at:0, model:src.model || ''};
          var seen = {};
          e.readings.forEach(function(r){ seen[(r.net || '') + '|' + (r.ref || '') + '|' + (r.pin || '')] = r; });
          src.readings.forEach(function(r){
            seen[(r.net || '') + '|' + (r.ref || '') + '|' + (r.pin || '')] = r;
          });
          e.readings = Object.keys(seen).map(function(x){ return seen[x]; });
          e.at = Date.now();
          lib[key] = e;
          n++;
        });
        libWrite(lib);
        if (done) done(n);
      } catch(e){ if (done) done(-1); }
    };
    fr.readAsText(file);
  }

  function setAuto(inp, val){
    if (!inp) return;
    if (inp.value === '' || inp.value === inp.dataset.auto){ inp.value = val || ''; inp.dataset.auto = inp.value; }
  }

  function autoSymText(){
    return CTX.stuckStage ? ('المرحلة المتوقفة: ' + CTX.stuckStage + (CTX.stuckNet ? (' — ' + CTX.stuckNet) : '')) : '';
  }
  function autoRepText(){
    return (CTX.suspects && CTX.suspects.length) ? CTX.suspects.slice(0, 3).join(', ') : '';
  }

  function liveReadings(){
    if (!window.MEAS) return CTX.readings || [];
    return window.MEAS.items().map(function(it){
      var v = parseFloat(String(it.value).replace(',', '.'));
      return {label:it.label, net:it.net, ref:it.ref, pin:it.pin, value:it.value, unit:it.unit, lo:it.lo, hi:it.hi,
              result:(it.lo != null && !isNaN(v)) ? ((v >= it.lo && v <= it.hi) ? 'داخل المدى' : 'خارج المدى') : ''};
    });
  }

  function render(host){
    host.innerHTML = '';
    var h = el('div');
    h.style.cssText = 'font-weight:700;font-size:16px;margin-bottom:2px';
    h.textContent = 'الورشة';
    host.appendChild(h);
    host.appendChild(el('div','muted','سجل الأعطال، المقارنة ببورد سليم، مساعد الحقن، وتقرير العميل — كله في المتصفح.'));

    /* 1. fault log */
    var d1 = card('1. سجل الأعطال', true);
    var body1 = el('div');
    var modelIn = input('موديل البورد', CTX.model || '', '');
    var symIn = input('الشكوى/العطل', autoSymText(), '');
    var repIn = input('الجزء اللي استبدلته (مرشّح من المشتبهين)', autoRepText(), '');
    symIn.dataset.auto = symIn.value;
    repIn.dataset.auto = repIn.value;
    var noteIn = input('ملاحظة على العطل (اختياري)', '', '');
    var outIn = input('النتيجة (اتصلح / لسه / عميل رفض)', '', '');
    var m1 = msg(body1);
    body1.appendChild(row([modelIn]));
    body1.appendChild(row([symIn]));
    body1.appendChild(row([repIn, outIn]));
    body1.appendChild(row([noteIn]));
    body1.appendChild(row([
      button('سجّل العطل', true, function(){
        if (!modelIn.value.trim()){ m1.textContent = 'اكتب موديل البورد الأول.'; m1.style.color = '#f87171'; return; }
        if (!symIn.value.trim()){ m1.textContent = 'اكتب الشكوى.'; m1.style.color = '#f87171'; return; }
        var rd = liveReadings().map(function(r){
          return {label:r.label, net:r.net, ref:(r.ref || '') + (r.pin ? ':' + r.pin : ''), value:r.value, unit:r.unit,
                  expected:(r.lo != null ? (r.lo + '–' + r.hi + ' ' + r.unit) : ''), result:r.result || ''};
        });
        var e = addEntry({model:modelIn.value.trim(), symptom:symIn.value.trim(), replaced:repIn.value.trim(),
                          outcome:outIn.value.trim(), note:noteIn.value.trim(), stuckStage:CTX.stuckStage || '',
                          stuckNet:CTX.stuckNet || '', suspects:(CTX.suspects || []).slice(0, 5), readings:rd, at:stamp()});
        m1.textContent = 'اتسجّل عطل جديد لـ ' + e.model + ' (' + rd.length + ' قراءة).';
        m1.style.color = '#34d399';
        paintList(); paintCommon();
      })
    ]));
    var listBox = el('div');
    var commonBox = el('div');
    body1.appendChild(commonBox);
    body1.appendChild(listBox);
    body1.appendChild(row([
      button('تصدير السجل TXT', false, function(){
        var a = readLog();
        if (!a.length){ m1.textContent = 'السجل فاضي.'; m1.style.color = '#f87171'; return; }
        var txt = a.map(function(r){
          return [r.at, r.model, r.symptom, 'مستبدل: ' + (r.replaced || '-'), 'نتيجة: ' + (r.outcome || '-'),
                  (r.readings || []).map(function(x){ return x.label + ' ' + (x.net || '') + '=' + x.value + x.unit; }).join('; ')].join(' | ');
        }).join('\n');
        var blob = new Blob([txt], {type:'text/plain;charset=utf-8'});
        var aEl = document.createElement('a');
        aEl.href = URL.createObjectURL(blob); aEl.download = 'fault-log.txt';
        document.body.appendChild(aEl); aEl.click();
        setTimeout(function(){ URL.revokeObjectURL(aEl.href); aEl.remove(); }, 1200);
        m1.textContent = 'تم تصدير ' + a.length + ' عطل.'; m1.style.color = '#34d399';
      }),
      button('مسح السجل كله', false, function(){
        if (!confirm('تحذف كل سجل الأعطال؟')) return;
        writeLog([]); paintList(); paintCommon();
        m1.textContent = 'اتمسح السجل.'; m1.style.color = '#34d399';
      })
    ]));
    function paintCommon(){
      commonBox.innerHTML = '';
      var cf = commonFaults((modelIn.value || '').trim() || CTX.model);
      if (!cf.length) return;
      var t = el('div');
      t.style.cssText = 'margin-top:10px;font-weight:600;font-size:13.5px';
      t.textContent = 'أكثر الأعطال تكرارًا في ' + (((modelIn.value || '').trim()) || CTX.model) + ':';
      commonBox.appendChild(t);
      var ul = el('div');
      ul.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;margin-top:6px';
      cf.forEach(function(c){
        var b = el('span','tag', c.key + ' ×' + c.n);
        ul.appendChild(b);
      });
      commonBox.appendChild(ul);
    }
    function paintList(){
      listBox.innerHTML = '';
      var a = readLog().slice(0, 8);
      if (!a.length){ listBox.appendChild(el('div','muted','مفيش أعطال مسجّلة لحد الآن.')); return; }
      var tb = el('table');
      tb.innerHTML = '<thead><tr><th>التاريخ</th><th>الموديل</th><th>الشكوى</th><th>المستبدل</th><th>النتيجة</th><th>ملاحظات</th><th></th></tr></thead>';
      var tbody = el('tbody');
      a.forEach(function(r){
        var tr = el('tr');
        tr.appendChild(el('td','mono', r.at || ''));
        tr.appendChild(el('td', null, r.model || ''));
        tr.appendChild(el('td', null, r.symptom || ''));
        tr.appendChild(el('td', null, r.replaced || '—'));
        tr.appendChild(el('td', null, r.outcome || '—'));
        var notes = (r.notes || []).slice();
        if (r.note) notes.unshift(r.note);
        var tdN = el('td','muted', notes.length ? notes.join(' · ') : '—');
        tr.appendChild(tdN);
        var td = el('td');
        td.appendChild(button('تقرير', false, function(){ openReport(r, settings().techName || ''); }));
        td.appendChild(button('+ ملاحظة', false, function(){
          var t = prompt('ملاحظة تتضاف للسجل:');
          if (!t || !t.trim()) return;
          var a2 = readLog();
          for (var i2=0;i2<a2.length;i2++){
            if (a2[i2].id === r.id){
              a2[i2].notes = (a2[i2].notes || []);
              a2[i2].notes.push(stamp().slice(0,10) + ': ' + t.trim());
            }
          }
          writeLog(a2); paintList();
          m1.textContent = 'اتضافت الملاحظة.'; m1.style.color = '#34d399';
        }));
        tr.appendChild(td);
        tbody.appendChild(tr);
      });
      tb.appendChild(tbody);
      listBox.appendChild(tb);
    }
    paintList(); paintCommon();
    d1.appendChild(body1);
    host.appendChild(d1);

    /* 2. comparison */
    var d2 = card('2. مقارنة: بورد سليم مقابل البورد المعطوب', false);
    var b2 = el('div');
    var knownIn = input('قراءة البورد السليم', '', '150px');
    var faultyIn = input('قراءة البورد المعطوب', '', '150px');
    var typeSel = document.createElement('select');
    typeSel.style.cssText = 'padding:7px 10px;border-radius:8px;background:#0c1116;color:var(--ink);border:1px solid var(--line)';
    [['v','جهد V (±5%)'],['diode','ديود (±10%)'],['ohm','مقاومة Ω (±30%)']].forEach(function(o){
      var op = document.createElement('option'); op.value = o[0]; op.textContent = o[1]; typeSel.appendChild(op);
    });
    var m2 = msg(b2);
    b2.appendChild(row([knownIn, faultyIn, typeSel, button('قارن', true, function(){
      var r = compare(knownIn.value, faultyIn.value, typeSel.value);
      if (!r){ m2.textContent = 'اكتب الرقمين الأول.'; m2.style.color = '#f87171'; return; }
      m2.textContent = 'الفرق: ' + r.diff + (r.pct != null ? (' (' + r.pct + '%)') : '') + ' — ' + r.verdict
        + ' · حد النوع ده ±' + r.limit + '%';
      m2.style.color = r.same ? '#34d399' : '#f87171';
    })]));
    d2.appendChild(b2);
    host.appendChild(d2);

    /* 3. injection */
    var d3 = card('3. مساعد الحقن (rail مشتبه short)', false);
    var b3 = el('div');
    var netIn = input('اسم النت المشتبه (مثال: +3.3V_ALW)', CTX.stuckNet || '', '');
    var expIn = input('المدى المتوقع (اختياري)', CTX.expected || '', '200px');
    var m3 = el('div');
    m3.style.cssText = 'font-size:13px;margin-top:8px;white-space:pre-wrap';
    b3.appendChild(row([netIn, expIn, button('احسب الحقن', true, function(){
      var res = injection(netIn.value.trim(), expIn.value.trim(), CTX.bv);
      m3.innerHTML = '';
      if (!res.ok){ m3.textContent = res.why; m3.style.color = '#f87171'; return; }
      var head = el('div');
      head.innerHTML = '<b>ابدأ بـ ' + res.vInj + ' V وحد تيار ' + res.iLimit.toFixed(1) + ' A</b>';
      head.style.color = '#34d399';
      m3.appendChild(head);
      res.why.forEach(function(w){ var l = el('div','muted', '• ' + w); l.style.marginTop = '3px'; m3.appendChild(l); });
      if (res.parts.length){
        var p = el('div','muted', 'المكوّنات على النت: ' + res.parts.join(', ') + (res.nodes > res.parts.length ? (' … (' + res.nodes + ' رجل إجمالًا)') : ''));
        p.style.marginTop = '4px';
        m3.appendChild(p);
      }
    })]));
    b3.appendChild(m3);
    d3.appendChild(b3);
    host.appendChild(d3);

    /* 4. customer report */
    var d4 = card('4. تقرير العميل (طباعة/PDF)', false);
    var b4 = el('div');
    var st = settings();
    var techIn = input('اسمك على التقرير', st.techName || '', '220px');
    var m4 = msg(b4);
    b4.appendChild(row([techIn, button('احفظ الاسم', false, function(){
      var s2 = settings(); s2.techName = techIn.value.trim(); saveSettings(s2);
      m4.textContent = 'تم حفظ الاسم: ' + (s2.techName || '(فاضي)'); m4.style.color = '#34d399';
    })]));
    b4.appendChild(row([button('تقرير من القراءات الحالية', true, function(){
      var rd = liveReadings().map(function(r){
        return {label:r.label, net:r.net, ref:(r.ref || '') + (r.pin ? ':' + r.pin : ''), value:r.value, unit:r.unit,
                expected:(r.lo != null ? (r.lo + '–' + r.hi + ' ' + r.unit) : ''), result:r.result || ''};
      });
      var ok = openReport({model:CTX.model || 'بورد بدون ملف', symptom:symIn.value.trim(), replaced:repIn.value.trim(),
                           outcome:outIn.value.trim(), readings:rd, at:stamp()}, techIn.value.trim());
      m4.textContent = ok ? 'فتحت التقرير — اضغط طباعة/حفظ PDF من نافذة الطباعة.' : 'المتصفح منع فتح نافذة التقرير — اسمح بالنوافذ المنبثقة.';
      m4.style.color = ok ? '#34d399' : '#f87171';
    })]));
    d4.appendChild(b4);
    host.appendChild(d4);

    /* 5. backup / restore (never includes API keys) */
    var d5 = card('5. نسخة احتياطية واستعادة (بدون مفاتيح)', false);
    var b5 = el('div');
    var SAFE = /^schematic_(?!ai_|gemini_)/;
    var m5 = msg(b5);
    var fi = document.createElement('input');
    fi.type = 'file'; fi.accept = '.json';
    fi.style.cssText = 'font-size:12px;color:var(--muted)';
    fi.onchange = function(){
      var f0 = fi.files && fi.files[0];
      if (!f0) return;
      f0.text().then(function(t){
        var o = JSON.parse(t), n = 0;
        Object.keys(o).forEach(function(k){ if (SAFE.test(k)){ localStorage.setItem(k, o[k]); n++; } });
        m5.textContent = 'اترجّع ' + n + ' مفتاح — الصفحة هتعيد التحميل.';
        m5.style.color = '#34d399';
        setTimeout(function(){ location.reload(); }, 900);
      }).catch(function(e){ m5.textContent = 'الملف مش JSON سليم: ' + e.message; m5.style.color = '#f87171'; });
    };
    b5.appendChild(row([
      button('نسخة احتياطية', true, function(){
        var o = {};
        Object.keys(localStorage).forEach(function(k){ if (SAFE.test(k)) o[k] = localStorage.getItem(k); });
        var a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([JSON.stringify(o)], {type:'application/json'}));
        a.download = 'workshop-backup-' + stamp().replace(/[: ]/g,'-') + '.json';
        document.body.appendChild(a); a.click();
        setTimeout(function(){ URL.revokeObjectURL(a.href); a.remove(); }, 1200);
        m5.textContent = 'اتعملت نسخة بـ ' + Object.keys(o).length + ' مفتاح (من غير أي مفتاح API).';
        m5.style.color = '#34d399';
      }),
      fi
    ]));
    b5.appendChild(m5);
    d5.appendChild(b5);
    host.appendChild(d5);

    /* 6. مكتبة مراجع القياسات */
    var d6 = card('6. مكتبة مراجع القياسات', false);
    var b6 = el('div');
    b6.appendChild(el('div','muted','مرجع لكل موديل/رقم بورد، بيتصدّر ويتستورد JSON — عشان تقارن قرايتك بقراءة جهاز شغال.'));
    var boardIn = input('رقم البورد (مثال: LA-G891P أو NM-C101)', boardNoFrom(CTX.model || ''), '');
    b6.appendChild(row([boardIn]));
    var m6 = msg(b6);
    var libBody = el('div');
    function paintLib(){
      libBody.innerHTML = '';
      var lib = libRead();
      var keys = Object.keys(lib);
      if (!keys.length){ libBody.appendChild(el('div','muted','مفيش مراجع محفوظة لسه.')); return; }
      keys.sort().forEach(function(k){
        var e2 = lib[k];
        var box = el('div');
        box.style.cssText = 'border:1px solid var(--line);border-radius:8px;padding:7px 9px;margin-top:6px;font-size:12.5px';
        var h = el('div');
        h.style.cssText = 'font-weight:700';
        h.textContent = k + ' — ' + e2.readings.length + ' قراءة' + (e2.model ? (' · ' + e2.model) : '');
        box.appendChild(h);
        (e2.readings || []).slice(0, 8).forEach(function(r){
          var l = el('div','muted');
          l.style.cssText = 'font-family:Consolas,monospace;direction:ltr;font-size:12px';
          l.textContent = (r.net || '—') + '  ' + (r.ref || '') + (r.pin ? (':' + r.pin) : '') + ' = ' + (r.value || '') + (r.unit || '') + (r.result ? ('  (' + r.result + ')') : '');
          box.appendChild(l);
        });
        libBody.appendChild(box);
      });
    }
    paintLib();
    var impIn = document.createElement('input');
    impIn.type = 'file'; impIn.accept = '.json,application/json'; impIn.style.display = 'none';
    impIn.addEventListener('change', function(){
      if (!impIn.files || !impIn.files[0]) return;
      libImport(impIn.files[0], function(n){
        m6.textContent = (n > 0) ? ('اتضاف ' + n + ' بورد للمكتبة.') : 'الملف مش مقروء أو مفيهوش مراجع.';
        m6.style.color = (n > 0) ? '#34d399' : '#f87171';
        paintLib();
      });
      impIn.value = '';
    });
    b6.appendChild(row([
      button('احفظ قياسات الجهاز ده كمرجع', true, libSave),
      button('تصدير JSON', false, libExport),
      button('استيراد JSON', false, function(){ impIn.click(); })
    ]));
    b6.appendChild(impIn);
    b6.appendChild(libBody);
    d6.appendChild(b6);
    host.appendChild(d6);

    [modelIn, netIn, expIn].forEach(function(i){ i.dataset.auto = i.value; });
    boardIn.dataset.auto = boardIn.value;
    UI = {model:modelIn, net:netIn, exp:expIn, sym:symIn, rep:repIn, board:boardIn, libMsg:m6, paintLib:paintLib, paintCommon:paintCommon};
  }

  function refresh(ctx){
    if (ctx){
      if (ctx.model != null) CTX.model = ctx.model;
      if (ctx.readings) CTX.readings = ctx.readings;
      if (ctx.bv !== undefined) CTX.bv = ctx.bv;
      if (ctx.stuckNet != null) CTX.stuckNet = ctx.stuckNet;
      if (ctx.expected != null) CTX.expected = ctx.expected;
      if (ctx.stuckStage != null) CTX.stuckStage = ctx.stuckStage;
      if (ctx.suspects) CTX.suspects = ctx.suspects;
    }
    var host = document.getElementById('workshop');
    if (!host) return;
    if (!UI){ render(host); return; }
    setAuto(UI.model, CTX.model);
    setAuto(UI.net, CTX.stuckNet);
    setAuto(UI.exp, CTX.expected);
    setAuto(UI.sym, autoSymText());
    setAuto(UI.rep, autoRepText());
    setAuto(UI.board, boardNoFrom(CTX.model || ''));
    try { UI.paintCommon(); } catch(e){}
  }

  return {refresh:refresh, addEntry:addEntry, entries:entries, commonFaults:commonFaults, compare:compare,
          injection:injection, reportHtml:reportHtml, openReport:openReport, settings:settings};
})();

/* Board drawing, measurement fingerprints, voice input, least-disassembly ordering. */
window.BOARD = (function(){
  "use strict";
  var FP = 'schematic_fingerprints_v1';
  var view = {zoom:1, ox:0, oy:0, bv:null, hi:'', cb:null};
  function setView(z, ox, oy){
    if (z != null) view.zoom = Math.min(10, Math.max(0.4, z));
    if (ox != null) view.ox = ox;
    if (oy != null) view.oy = oy;
  }
  function zoomBy(f){ setView(view.zoom * f, view.ox, view.oy); return view.zoom; }
  function zoomAt(f, cx, cy, canvas){
    var z0 = view.zoom;
    setView(z0 * f, view.ox, view.oy);
    if (canvas && canvas._px){
      // keep the point under the cursor fixed
      var s0 = canvas._s || 1, s1 = s0 * (view.zoom / z0);
      var k = (view.zoom / z0);
      view.ox = cx - (cx - view.ox) * k;
      view.oy = cy - (cy - view.oy) * k;
    }
    return view.zoom;
  }
  function pan(dx, dy){ view.ox += dx; view.oy += dy; }
  function reset(){ view.zoom = 1; view.ox = 0; view.oy = 0; }
  function getView(){ return {zoom:view.zoom, ox:view.ox, oy:view.oy}; }
  var lastInput = null;
  var markers = [];
  var hoverRef = '';
  function setHover(ref){ hoverRef = ref || ''; }
  function setMarkers(list){ markers = (list || []).filter(function(m){ return m && m.x != null; }); }
  function getMarkers(){ return markers; }

  function el(t, c, x){ var d = document.createElement(t); if (c) d.className = c; if (x != null) d.textContent = x; return d; }
  function mm(v){ return (v * 0.0254); }

  function bbox(bv){
    var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, n = 0;
    Object.keys(bv.comp || {}).forEach(function(ref){
      var c = bv.comp[ref];
      if (c.x == null) return;
      n++;
      if (c.x < x0) x0 = c.x; if (c.x > x1) x1 = c.x;
      if (c.y < y0) y0 = c.y; if (c.y > y1) y1 = c.y;
    });
    if (!n) return null;
    return {x0:x0, y0:y0, x1:x1, y1:y1, w:(x1-x0)||1, h:(y1-y0)||1};
  }

  function draw(canvas, bv, hi, cb){
    if (!canvas || !bv || !bv.hasCoords) return false;
    var bb = bbox(bv);
    if (!bb) return false;
    var ctx = canvas.getContext('2d');
    var W = canvas.width, H = canvas.height;
    var pad = 24;
    var side = canvas.side || 'T';
    var s = Math.min((W - pad*2) / bb.w, (H - pad*2) / bb.h) * view.zoom;
    function bx(x){ return pad + (side === 'B' ? bb.x1 - x : x - bb.x0) * s; }
    function by(y){ return H - pad - (y - bb.y0) * s; }
    function px(x){ return bx(x) + view.ox; }
    function py(y){ return by(y) + view.oy; }

    ctx.fillStyle = '#07090c';
    ctx.fillRect(0, 0, W, H);
    /* الصفحة RTL، فـ start معناها يمين — نثبّت المحاذاة شمال للكتابة على الرسم */
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';

    /* board area: the extent of the component placement, not the real outline */
    ctx.strokeStyle = '#2b3644';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(Math.min(px(bb.x0), px(bb.x1)), py(bb.y1), bb.w * s, bb.h * s);
    ctx.setLineDash([]);

    var refs = Object.keys(bv.comp);
    ctx.fillStyle = '#39505f';
    refs.forEach(function(ref){
      var c = bv.comp[ref];
      if (c.x == null) return;
      if ((c.l === 'B' ? 'B' : 'T') !== side) return;
      var x = px(c.x), y = py(c.y);
      ctx.fillStyle = c.l === 'B' ? '#8a6a20' : '#2f4d5e';
      ctx.fillRect(x - 1, y - 1, 2, 2);
    });

    (bv.tp || []).forEach(function(t){
      if ((t.l === 'B' ? 'B' : 'T') !== side) return;
      var x = px(t.x), y = py(t.y);
      ctx.strokeStyle = '#3f6f8f';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(x, y, 2.2, 0, 6.284); ctx.stroke();
    });

    /* الوجه الحالي بخط كبير */
    ctx.save();
    ctx.fillStyle = 'rgba(7,9,12,.85)';
    ctx.fillRect(6, 6, 118, 30);
    ctx.fillStyle = '#9fc7e8';
    ctx.font = 'bold 18px Consolas, monospace';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(side === 'B' ? 'BOTTOM' : 'TOP', 12, 23);
    ctx.restore();

    /* معالم: الـ ICs الكبيرة والكونكتورات بأسمائها، من حدود رجولها */
    var LAND = /^(PU|U|PQ|Q|PL|L|PJ|J|CN|CON|PJP|JP)\d/;
    Object.keys(bv.comp).forEach(function(ref){
      var c = bv.comp[ref];
      if (!c || c.x == null) return;
      if ((c.l === 'B' ? 'B' : 'T') !== side) return;
      if (!LAND.test(ref)) return;
      var pins = Object.keys(c.n || {}).map(function(k){ return c.n[k]; }).filter(function(a){ return a && a.length >= 2; });
      if (pins.length < 8) return;
      var xs = pins.map(function(a){ return px(a[0]); }), ys = pins.map(function(a){ return py(a[1]); });
      var x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs);
      var y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys);
      if (x1 - x0 < 14 || y1 - y0 < 14) return;
      ctx.strokeStyle = '#2a4a63'; ctx.lineWidth = 1;
      ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
      ctx.fillStyle = '#5b7b93'; ctx.font = '10px Consolas, monospace';
      ctx.fillText(ref, x0 + 2, y0 - 3);
    });

    /* علامات القياس: الحالية كبيرة، الجاية مرقّمة، واللي اتقاس ✓ أو ✗ */
    markers.forEach(function(m){
      if ((m.side === 'B' ? 'B' : 'T') !== side) return;
      var x = px(m.x), y = py(m.y);
      var col = m.state === 'done-ok' ? '#34d399' : m.state === 'done-bad' ? '#f87171' : (m.state === 'cur' ? '#f8b400' : '#9fc7e8');
      ctx.save();
      if (m.state === 'cur'){
        ctx.fillStyle = col;
        ctx.beginPath(); ctx.arc(x, y, 7, 0, 6.284); ctx.fill();
        ctx.strokeStyle = col; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(x, y, 14, 0, 6.284); ctx.stroke();
      } else if (m.state === 'next'){
        ctx.fillStyle = '#0c1116'; ctx.strokeStyle = col; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(x, y, 9, 0, 6.284); ctx.fill(); ctx.stroke();
        ctx.fillStyle = col; ctx.font = 'bold 11px Consolas, monospace';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(String(m.rank || ''), x, y);
        ctx.textAlign = 'start'; ctx.textBaseline = 'alphabetic';
      } else {
        ctx.fillStyle = col; ctx.font = 'bold 15px Consolas, monospace';
        ctx.fillText(m.state === 'done-ok' ? '✓' : '✗', x - 5, y + 5);
      }
      if (m.label){
        ctx.fillStyle = '#e9eef4'; ctx.font = '11px Consolas, monospace';
        var lx = Math.max(4, Math.min(W - 170, x + 13));
        var ly = Math.max(14, Math.min(H - 6, y + 15));
        ctx.fillText(m.label, lx, ly);
      }
      ctx.restore();
    });

    if (hoverRef && bv.comp[hoverRef] && bv.comp[hoverRef].x != null){
      var hv = bv.comp[hoverRef];
      ctx.save();
      ctx.strokeStyle = '#9fc7e8'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(px(hv.x), py(hv.y), 11, 0, 6.284); ctx.stroke();
      ctx.fillStyle = '#9fc7e8'; ctx.font = '11px Consolas, monospace'; ctx.textAlign = 'left';
      ctx.fillText(hoverRef, px(hv.x) + 14, py(hv.y) - 10);
      ctx.restore();
    }

    if (hi && bv.comp[hi] && bv.comp[hi].x != null){
      var c = bv.comp[hi], x = px(c.x), y = py(c.y);
      ctx.fillStyle = '#f8b400';
      ctx.beginPath(); ctx.arc(x, y, 5, 0, 6.284); ctx.fill();
      ctx.strokeStyle = '#f8b400'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(x, y, 9, 0, 6.284); ctx.stroke();
      ctx.fillStyle = '#e9eef4';
      ctx.font = '12px Consolas, monospace';
      ctx.fillText(hi + '  X ' + mm(c.x).toFixed(1) + ' Y ' + mm(c.y).toFixed(1) + ' mm ' + (c.l === 'B' ? 'BOTTOM' : 'TOP'), x + 12, y - 8);
    }
    view.bv = bv; view.cb = cb;
    canvas._px = px; canvas._py = py; canvas._bb = bb; canvas._s = s;
    return true;
  }

  /* يزوّم ويوسّط الرسم على نقطة معيّنة، ويلفّ الوجه لو محتاج */
  function focusOn(canvas, bv, x, y, side, zoom){
    if (!canvas || !bv || x == null) return false;
    var bb = bbox(bv);
    if (!bb) return false;
    var W = canvas.width, H = canvas.height, pad = 24;
    var sd = (side === 'B') ? 'B' : 'T';
    canvas.side = sd;
    view.zoom = Math.min(6, Math.max(1.4, zoom || 2.4));
    var s = Math.min((W - pad*2) / bb.w, (H - pad*2) / bb.h) * view.zoom;
    var bxv = pad + ((sd === 'B' ? bb.x1 - x : x - bb.x0) * s);
    var byv = H - pad - ((y - bb.y0) * s);
    view.ox = W/2 - bxv;
    view.oy = H/2 - byv;
    return true;
  }

  function nearest(canvas, bv, cx, cy){
    if (!canvas._px) return null;
    var best = null, bd = 1e9;
    Object.keys(bv.comp).forEach(function(ref){
      var c = bv.comp[ref];
      if (c.x == null) return;
      var dx = canvas._px(c.x) - cx, dy = canvas._py(c.y) - cy;
      var d = Math.sqrt(dx*dx + dy*dy);
      if (d < bd){ bd = d; best = ref; }
    });
    return (bd <= 14) ? best : null;
  }

  /* ---------- measurement fingerprints ---------- */
  function readFp(){ try { return JSON.parse(localStorage.getItem(FP) || '[]'); } catch(e){ return []; } }
  function writeFp(a){ try { localStorage.setItem(FP, JSON.stringify(a)); } catch(e){} }
  function saveFp(model, readings){
    if (!model || !readings || !readings.length) return null;
    var a = readFp();
    var e = {id:'r' + Date.now().toString(36), model:String(model), at:new Date().toISOString().slice(0,16).replace('T',' '), readings:readings};
    a.unshift(e); writeFp(a);
    return e;
  }
  function refsFor(model){
    var q = String(model || '').toUpperCase();
    return readFp().filter(function(e){ return String(e.model).toUpperCase() === q || String(e.model).toUpperCase().indexOf(q) >= 0; });
  }
  function compareToNearest(model, readings){
    var refs = refsFor(model);
    if (!refs.length) return {ok:false, why:'مفيش مرجع محفوظ للموديل ده — احفظ قراءات بورد سليم الأول.'};
    var byKey = {};
    (readings || []).forEach(function(r){ byKey[r.key || (r.net + '|' + r.ref)] = r; });
    var best = null;
    refs.forEach(function(e){
      var hit = 0;
      e.readings.forEach(function(r){ if (byKey[r.key || (r.net + '|' + r.ref)]) hit++; });
      if (!best || hit > best.hit) best = {ref:e, hit:hit};
    });
    var rows = [];
    best.ref.readings.forEach(function(r){
      var mine = byKey[r.key || (r.net + '|' + r.ref)];
      if (!mine) return;
      var a = parseFloat(String(r.value).replace(',', '.')), b = parseFloat(String(mine.value).replace(',', '.'));
      if (isNaN(a) || isNaN(b)) return;
      var d = +(b - a).toFixed(3);
      rows.push({label:r.label || r.net, net:r.net, ref:r.ref, good:a, mine:b, diff:d,
                 verdict: Math.abs(d) <= 0.05 ? 'مطابق' : (Math.abs(d) >= 0.3 ? 'مختلف — مشتبه' : 'فرق صغير')});
    });
    return {ok:true, ref:best.ref, matched:rows.length, total:best.ref.readings.length, rows:rows};
  }

  /* ---------- voice input ---------- */
  var rec = null, listening = false;
  function speechOk(){ return !!(window.SpeechRecognition || window.webkitSpeechRecognition); }
  function toNumber(text){
    var map = {'٠':'0','١':'1','٢':'2','٣':'3','٤':'4','٥':'5','٦':'6','٧':'7','٨':'8','٩':'9','٫':'.','،':'.'};
    var t = String(text || '').replace(/[٠-٩٫،]/g, function(ch){ return map[ch] || ch; });
    var words = {'صفر':'0','واحد':'1','اثنين':'2','اتنين':'2','ثلاثة':'3','تلاتة':'3','أربعة':'4','اربعة':'4','خمسة':'5','ستة':'6','سبعة':'7','تمانية':'8','ثمانية':'8','تسعة':'9','عشرة':'10','zero':'0','one':'1','two':'2','three':'3','four':'4','five':'5','six':'6','seven':'7','eight':'8','nine':'9','ten':'10','point':'','نقطة':''};
    var m = t.match(/-?\d+(?:\.\d+)?/);
    if (m) return parseFloat(m[0]);
    var found = null;
    t.toLowerCase().split(/\s+/).forEach(function(w){
      if (found == null && words[w] != null && words[w] !== '') found = parseFloat(words[w]);
    });
    return found;
  }
  function listen(lang, onResult, onState){
    if (!speechOk()){ onState('المتصفح ده ما بيدعمش الإدخال الصوتي — اكتب القراءة بيدك.'); return false; }
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    rec = new SR();
    rec.lang = lang || 'ar-EG';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    listening = true;
    rec.onresult = function(ev){
      var txt = ev.results[0][0].transcript;
      onResult(txt, toNumber(txt));
    };
    rec.onerror = function(ev){ onState('الصوت وقع: ' + (ev.error || '') + ' — محتاج إنترنت وميكروفون، واكتب القراءة لو حصل.'); listening = false; };
    rec.onend = function(){ listening = false; onState(''); };
    try { rec.start(); onState('بسمع… قول القراءة.'); } catch(e){ onState('ما قدرتش أبدأ الاستماع: ' + e.message); }
    return true;
  }
  function stopListen(){ if (rec){ try { rec.stop(); } catch(e){} } listening = false; }
  function setLastInput(inp){ lastInput = inp; }
  function getLastInput(){ return lastInput; }

  return {draw:draw, setMarkers:setMarkers, setHover:setHover, focusOn:focusOn, getMarkers:getMarkers, nearest:nearest, zoomBy:zoomBy, zoomAt:zoomAt, pan:pan, reset:reset, setView:setView, getView:getView, bbox:bbox, saveFp:saveFp, refsFor:refsFor, compareToNearest:compareToNearest,
          listen:listen, stopListen:stopListen, speechOk:speechOk, setLastInput:setLastInput, getLastInput:getLastInput,
          toNumber:toNumber, mm:mm};
})();

/* Multi-provider AI panel. Connections live in this browser (localStorage) and are sent only to their own provider. */
window.AI = (function(){
  "use strict";
  var CONN_STORE = 'schematic_ai_conns_v1';
  var KEY_SESSION = 'schematic_ai_keys_session_v1';
  var KEY_LOCAL = 'schematic_ai_keys_local_v1';
  var CONSENT = 'schematic_ai_consent_v1';
  var ACTIVE_STORE = 'schematic_ai_active_v1';
  var COUNT_STORE = 'schematic_ai_calls_v1';
  var OLD_KEY = 'schematic_gemini_key_v1';
  var OLD_MODEL = 'schematic_gemini_model_v1';

  var GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta';
  var DEFAULT_MODEL = 'gemini-3.1-flash-lite';
  var SUGGESTED = ['gemini-3.1-flash-lite','gemini-3.5-flash-lite','gemini-2.5-flash-lite','gemini-2.0-flash-lite','gemini-3.8-flash'];

  function readKeys(where){
    try { return JSON.parse((where === 'local' ? localStorage : sessionStorage).getItem(where === 'local' ? KEY_LOCAL : KEY_SESSION) || '{}'); }
    catch(e){ return {}; }
  }
  function writeKeys(where, obj){
    try { (where === 'local' ? localStorage : sessionStorage).setItem(where === 'local' ? KEY_LOCAL : KEY_SESSION, JSON.stringify(obj)); } catch(e){}
  }
  /* الاتصالات بتتحفظ من غير مفاتيح؛ المفتاح في الجلسة بس، ولو طلب صراحةً يتحفظ على الجهاز */
  function read(){
    try {
      var list = JSON.parse(localStorage.getItem(CONN_STORE) || '[]');
      return (list || []).map(function(c){ var o = {}; Object.keys(c).forEach(function(k){ if (k !== 'key') o[k] = c[k]; }); return o; });
    } catch(e){ return []; }
  }
  function write(list){
    try {
      localStorage.setItem(CONN_STORE, JSON.stringify((list || []).map(function(c){
        var o = {}; Object.keys(c).forEach(function(k){ if (k !== 'key') o[k] = c[k]; }); return o;
      })));
    } catch(e){}
  }
  function keyOf(id){
    if (!id) return '';
    var ks = readKeys('session'), kl = readKeys('local');
    return ks[id] || kl[id] || '';
  }
  function setKey(id, key, remember){
    if (!id) return;
    var ks = readKeys('session');
    if (key){ ks[id] = key; } else { delete ks[id]; }
    writeKeys('session', ks);
    var kl = readKeys('local');
    if (key && remember){ kl[id] = key; } else { delete kl[id]; }
    writeKeys('local', kl);
  }

  function newId(){ return 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2,6); }

  function geminiDefault(){
    return {id:'gemini-default', label:'Gemini', provider:'gemini', baseUrl:GEMINI_BASE, key:'', model:DEFAULT_MODEL};
  }

  /* one-time migration from the old single Gemini key */
  function conns(){
    var list = read();
    if (!list.length){
      var k = '';
      try { k = localStorage.getItem(OLD_KEY) || ''; } catch(e){}
      var m = DEFAULT_MODEL;
      try { m = localStorage.getItem(OLD_MODEL) || DEFAULT_MODEL; } catch(e){}
      var g = geminiDefault();
      g.model = m;
      list = [g];
      write(list);
      if (k){ setKey(g.id, k, false); try { localStorage.removeItem(OLD_KEY); } catch(e){} }
    }
    return list;
  }

  function activeId(){
    try {
      var id = localStorage.getItem(ACTIVE_STORE);
      if (id && conns().some(function(c){ return c.id === id; })) return id;
    } catch(e){}
    var first = conns()[0];
    return first ? first.id : '';
  }
  function setActive(id){ try { localStorage.setItem(ACTIVE_STORE, id); } catch(e){} }

  function active(){
    var list = conns(), id = activeId();
    var c = null;
    for (var i=0;i<list.length;i++) if (list[i].id === id) c = list[i];
    if (!c) c = list[0] || null;
    if (c){ c = JSON.parse(JSON.stringify(c)); c.key = keyOf(c.id); }
    return c;
  }

  function saveConn(c){
    var list = conns();
    if (!c.id) c.id = newId();
    var key = c.key, remember = !!c.remember;
    var clean = {}; Object.keys(c).forEach(function(k){ if (k !== 'key') clean[k] = c[k]; });
    var found = false;
    for (var i=0;i<list.length;i++) if (list[i].id === clean.id){ list[i] = clean; found = true; }
    if (!found) list.push(clean);
    if (key !== undefined) setKey(clean.id, key, remember);
    write(list);
    setActive(c.id);
    return c;
  }
  function delConn(id){
    setKey(id, '', false);
    var list = conns().filter(function(c){ return c.id !== id; });
    if (!list.length) list = [geminiDefault()];
    write(list);
    if (activeId() === id) setActive(list[0].id);
  }

  function today(){ var d = new Date(); return d.getFullYear()+'-'+(d.getMonth()+1)+'-'+d.getDate(); }
  function callsToday(){
    try { var c = JSON.parse(localStorage.getItem(COUNT_STORE)||'{}'); return (c.day===today()? c.n : 0); } catch(e){ return 0; }
  }
  function bumpCalls(){
    try {
      var c = JSON.parse(localStorage.getItem(COUNT_STORE)||'{}');
      if (c.day !== today()) c = {day:today(), n:0};
      c.n = (c.n||0)+1;
      localStorage.setItem(COUNT_STORE, JSON.stringify(c));
    } catch(e){}
  }

  function hasKey(){ var c = active(); return !!(c && c.key); }

  function base(c){
    var b = (c.baseUrl || (c.provider === 'gemini' ? GEMINI_BASE : '')).replace(/\/+$/, '');
    return b;
  }

  function summarise(bv, pages){
    var out = [];
    if (bv){
      out.push('BOARDVIEW (GENCAD): ' + bv.count.comps + ' components, ' + bv.count.nets + ' nets, ' + bv.count.pins + ' pins, coordinates: ' + (bv.hasCoords ? 'yes' : 'no'));
      var rails = Object.keys(bv.nets).filter(function(n){ return n.charAt(0) === '+'; })
        .sort(function(a,b){ return bv.nets[b].length - bv.nets[a].length; }).slice(0,40);
      out.push('TOP RAILS (name: pad count):');
      rails.forEach(function(n){ out.push('  ' + n + ': ' + bv.nets[n].length); });
    }
    if (pages && pages.length) out.push('SCHEMATIC PAGES: ' + pages.length);
    return out.join('\n');
  }

  /* only the pages that mention the net or designator under question */
  function schematicText(pages, budget, terms){
    budget = budget || 60000;
    var list = pages || [];
    if (terms && terms.length){
      var up = terms.map(function(t){ return String(t || '').toUpperCase(); }).filter(Boolean);
      var hit = list.filter(function(pg){
        var t = String(pg.t || '').toUpperCase();
        return up.some(function(w){ return t.indexOf(w) >= 0; });
      });
      if (hit.length) list = hit;
    }
    var parts = [], used = 0;
    for (var i=0;i<list.length;i++){
      var t = '--- PAGE ' + list[i].p + ' ---\n' + list[i].t + '\n';
      if (used + t.length > budget) break;
      parts.push(t); used += t.length;
    }
    return parts.join('\n');
  }

  function buildPrompt(kind, question, bv, pages){
    var head = 'You are helping a laptop board-repair technician. Answer only from the material below. '
      + 'If something is not in the material, say so instead of inventing it.\n\n';
    var terms = [];
    if (question){ terms.push(question); }
    var body = summarise(bv, pages) + '\n\nSCHEMATIC TEXT (only the pages that mention the question, if any):\n'
      + schematicText(pages || [], 60000, terms);
    var ask;
    if (kind === 'sequence'){
      ask = 'TASK: produce the power-up sequence for this board as JSON only, no prose, no markdown fences.\n'
        + 'Format: [{"stage":1,"rail":"...","net":"...","ref":"...","pin":"...","expected":"3.3 V","measure":"...","failures":"..."}]\n'
        + 'Stages must follow the board: VIN and protection, charger, always-on rails, EC, SLP_S4#, SLP_S3#, VCORE, PLTRST#. '
        + 'Use real designators and net names from the material. Use "GENERIC" in a field when the material does not give it.';
    } else {
      ask = 'QUESTION FROM THE TECHNICIAN: ' + question + '\n\nAnswer in Arabic, technical terms in English, and cite the page number(s) you used.';
    }
    return head + body + '\n\n' + ask;
  }

  function buildModelPrompt(boardModel){
    return 'You are helping a laptop board-repair technician who has NO schematic and NO boardview for this board.\n'
      + 'BOARD MODEL: ' + boardModel + '\n\n'
      + 'TASK: from your own knowledge of this board model and of typical laptop power sequencing, produce the power-up sequence as JSON only, no prose, no markdown fences.\n'
      + 'Format: [{"stage":1,"stageName":"...","rail":"...","net":"...","ref":"...","pin":"...","expected":"3.3 V","measure":"...","failures":"...","confidence":"high|low"}]\n'
      + 'Rules: use "UNKNOWN" for any designator, net name or pin you are not sure about. Never invent a page number or a test-point coordinate. '
      + 'Set confidence to "high" only for generic sequencing rules that apply to nearly every board; use "low" for anything specific to this model you are unsure of.';
  }

  /* the fields each button is allowed to send — enforced here too, so an older
     caller that hands over more fields cannot leak them */
  var FAULT_FIELDS = {
    rank:    ['net','suspects','reading'],
    explain: ['net','reading','expected'],
    next:    ['net','reading','stage']
  };
  function allowedFaultCtx(kind, ctx){
    var allow = FAULT_FIELDS[kind];
    if (!allow) return {};
    var out = {};
    allow.forEach(function(k){ if (ctx && k in ctx) out[k] = ctx[k]; });
    return out;
  }

  function buildFaultPrompt(kind, rawCtx){
    var ctx = allowedFaultCtx(kind, rawCtx);
    var head = 'You are helping a laptop board-repair technician. Ground every answer in the material below. '
      + 'If something is not in the material, say it is not in the file instead of inventing it.\n\n';
    /* only the fields the caller actually put in ctx — nothing else is sent */
    var lines = [];
    if ('net' in ctx) lines.push('RAIL: ' + (ctx.net || 'غير معروف'));
    if ('stage' in ctx) lines.push('STAGE: ' + (ctx.stage || ''));
    if ('expected' in ctx) lines.push('EXPECTED: ' + (ctx.expected || ''));
    if ('reading' in ctx) lines.push('HIS READING: ' + (ctx.reading || 'لم يكتب قراءة'));
    if ('bvSummary' in ctx) lines.push('BOARDVIEW: ' + (ctx.bvSummary || 'لا يوجد بوردفيو محمّل'));
    if ('suspects' in ctx) lines.push('RANKED SUSPECTS FROM THE FILE:\n' + (ctx.suspects || 'لا يوجد'));
    if ('pages' in ctx && ctx.pages) lines.push('SCHEMATIC EXCERPT:\n' + ctx.pages);
    var body = lines.join('\n') + '\n';
    var ask;
    if (kind === 'rank') ask = 'TASK: re-rank these suspect points by how likely each one is to be the cause of this reading. '
      + 'Answer in Arabic with technical terms in English, as a short numbered list: designator, what to measure, and the value you expect. '
      + 'You may reorder or add a point, but say clearly when a point is your own judgement and not from the file.';
    else if (kind === 'explain') ask = 'TASK: explain what this reading means on this rail, in Arabic with technical terms in English, in 4 lines max, then one line starting with "الخطوة التالية:".';
    else ask = 'TASK: propose the next measurement step for this rail, in Arabic with technical terms in English, in 3 lines max.';
    return head + body + '\n' + ask;
  }

  function buildComponentGuessPrompt(ctx){
    var head = 'You are helping a laptop board-repair technician find the faulty component. '
      + 'Everything under FILE DATA comes from his schematic/boardview. Everything you conclude is your own judgement and must be labelled as such.\n\n';
    var body = 'RAIL: ' + (ctx.net || 'غير معروف') + '\n'
      + 'STAGE: ' + (ctx.stage || '') + '\n'
      + 'EXPECTED ON THIS RAIL: ' + (ctx.expected || '') + '\n'
      + 'BOARDVIEW: ' + (ctx.bvSummary || 'لا يوجد بوردفيو') + '\n'
      + 'HIS READINGS SO FAR:\n' + (ctx.reading || 'لسه ما قاسش') + '\n'
      + 'SUSPECTS RANKED FROM THE FILE (this order is the file order, do not claim it is yours):\n' + (ctx.suspects || 'لا يوجد') + '\n';
    var ask = 'TASK: give your best guess at the faulty component. Answer in Arabic with technical terms in English: '
      + 'a numbered ranking of at most 3 designators, each with (a) the designator and pin, (b) why you picked it, '
      + '(c) the measurement that would confirm or rule it out, and the value you expect. '
      + 'End with one line starting with "حدود الاجتهاد:" saying what you could not check.';
    return head + body + '\n' + ask;
  }

  function buildDatasheetPrompt(part, net, pin){
    return 'Find the manufacturer datasheet for the part number "' + (part || '') + '".\n'
      + 'Board context: the part sits on net ' + (net || 'unknown') + (pin ? (' at pin ' + pin) : '') + '.\n\n'
      + 'TASK: state the expected voltage or range for that pin/rail as the datasheet specifies it. Answer as JSON only, no prose:\n'
      + '{"found":true|false,"expected":"3.3 V","what":"VCC pin supply range","sourceName":"<datasheet title>","sourceUrl":"<link>","page":"12","confidence":"high|low","note":"..."}\n'
      + 'Rules: search the web when you can. Never invent a number: if you cannot confirm it from a real datasheet, return {"found":false,"note":"<why>"}. '
      + 'Put the datasheet link you actually used in sourceUrl.';
  }

  function buildReadingPrompt(batch){
    var lines = batch.map(function(b, i){
      return (i+1) + ') key=' + b.key + ' | rail=' + (b.net || '?') + ' | point=' + (b.ref || b.stage || '?')
        + (b.pin ? (':' + b.pin) : '') + ' | expected=' + (b.expected || 'غير معروف')
        + ' | recorded=' + (b.state === 'present' ? 'موجود' : b.state === 'missing' ? 'مش موجود' : ('قراءة ' + (b.value || '')))
        + (b.suspects ? (' | suspects=' + b.suspects) : '');
    }).join('\n');
    return 'You are helping a laptop board-repair technician interpret measurements. Ground every answer in the material below; '
      + 'if something is not in the material, say so instead of inventing it.\n\n'
      + 'MEASUREMENTS RECORDED:\n' + lines + '\n\n'
      + 'TASK: for each measurement say (1) what it rules out, (2) what stays suspect, (3) the next measurement to take. '
      + 'Then re-order the suspect designators of that rail, most likely cause first. '
      + 'Answer in Arabic with technical terms in English, as JSON only, no prose:\n'
      + '{"net":"<rail>","verdicts":[{"key":"<the key above>","rulesOut":"...","staysSuspect":"...","next":"..."}],"order":["REF1","REF2"]}';
  }

  function httpErr(res, msg, model){
    if (res.status === 404) return new Error('NO_MODEL: ' + (model || '') + ' — ' + msg);
    if (res.status === 400 || res.status === 401 || res.status === 403) return new Error('BAD_KEY: ' + msg);
    if (res.status === 429) return new Error('QUOTA: ' + msg);
    return new Error('HTTP_' + res.status + ': ' + msg);
  }

  async function listModels(){
    var c = active();
    if (!c || !c.key) throw new Error('NO_KEY');
    var res, url;
    if (c.provider === 'gemini'){
      url = base(c) + '/models?pageSize=200';
      try { res = await fetch(url, {headers:{'x-goog-api-key': c.key}}); } catch(e){ throw new Error('NETWORK'); }
      if (!res.ok){ var m=''; try { var j = await res.json(); m = (j.error && j.error.message) || ''; } catch(e){} throw httpErr(res, m, c.model); }
      var data = await res.json();
      return (data.models || []).filter(function(x){ return (x.supportedGenerationMethods||[]).indexOf('generateContent') >= 0; })
        .map(function(x){ return String(x.name||'').replace(/^models\//,''); });
    }
    url = base(c) + '/models';
    try { res = await fetch(url, {headers:{'Authorization':'Bearer ' + c.key}}); } catch(e){ throw new Error('NETWORK'); }
    if (!res.ok){ var m2=''; try { var j2 = await res.json(); m2 = (j2.error && (j2.error.message||j2.error)) || ''; } catch(e){} throw httpErr(res, String(m2), c.model); }
    var d2 = await res.json();
    var arr = d2.data || d2.models || [];
    return arr.map(function(x){ return String(x.id || x.name || ''); }).filter(function(x){ return !!x; });
  }

  /* موافقة الإرسال: مرة واحدة في الجلسة لكل مزوّد، بتقول إيه اللي بيطلع */
  function consented(provider){
    try { var c = JSON.parse(sessionStorage.getItem(CONSENT) || '{}'); return !!c[provider]; } catch(e){ return false; }
  }
  function markConsented(provider){
    try { var c = JSON.parse(sessionStorage.getItem(CONSENT) || '{}'); c[provider] = Date.now(); sessionStorage.setItem(CONSENT, JSON.stringify(c)); } catch(e){}
  }
  function gate(provider, label, categories){
    return new Promise(function(resolve){
      var old = document.getElementById('aiGate');
      if (old) old.remove();
      var d = document.createElement('div');
      d.id = 'aiGate';
      d.style.cssText = 'position:fixed;inset-inline:0;bottom:44px;z-index:90;margin:0 auto;max-width:620px;background:#0f2030;'
        + 'border:1px solid #2a4a63;border-radius:10px;padding:10px 12px;font-size:13px;box-shadow:0 10px 30px rgba(0,0,0,.5)';
      var h = document.createElement('div');
      h.style.cssText = 'font-weight:700;margin-bottom:4px';
      h.textContent = 'قبل ما نبعت: ' + (label || provider);
      d.appendChild(h);
      var p1 = document.createElement('div');
      p1.className = 'muted';
      p1.textContent = 'اللي هيطلع للمزوّد (' + (label || provider) + '): ' + categories + '.';
      d.appendChild(p1);
      var p2 = document.createElement('div');
      p2.className = 'muted';
      p2.textContent = 'ملفاتك وقراءاتك بتفضل في المتصفح؛ الإرسال بيحصل بس لما تضغط زر من أزرار الموديل، وبيتبعت النص المكتوب جنب الزر.';
      d.appendChild(p2);
      var row = document.createElement('div');
      row.style.cssText = 'display:flex;gap:8px;margin-top:8px';
      function mk(label2, primary, fn){
        var b = document.createElement('button');
        b.textContent = label2;
        b.style.cssText = 'padding:6px 12px;border-radius:8px;font-size:12.5px;font-weight:700;cursor:pointer;'
          + (primary ? 'border:0;background:var(--brand);color:#fff' : 'border:1px solid var(--line);background:#141a21;color:var(--ink)');
        b.addEventListener('click', fn);
        return b;
      }
      row.appendChild(mk('أرسل (' + (label || provider) + ')', true, function(){ markConsented(provider); d.remove(); resolve(true); }));
      row.appendChild(mk('إلغاء', false, function(){ d.remove(); resolve(false); }));
      d.appendChild(row);
      document.body.appendChild(d);
    });
  }

  async function callGrounded(text){
    var c = active();
    if (!c || !c.key) throw new Error('NO_KEY');
    if (c.provider !== 'gemini') return await call(text);
    var res;
    try {
      res = await fetch(base(c) + '/models/' + encodeURIComponent(c.model) + ':generateContent', {
        method:'POST',
        headers:{'Content-Type':'application/json','x-goog-api-key': c.key},
        body: JSON.stringify({contents:[{parts:[{text:text}]}], tools:[{google_search:{}}], generationConfig:{temperature:0.1, maxOutputTokens:2048}})
      });
    } catch(e){ throw new Error('NETWORK'); }
    if (!res.ok){ var m=''; try { var j = await res.json(); m = (j.error && j.error.message) || ''; } catch(e){} throw httpErr(res, m, c.model); }
    var data = await res.json();
    var cand = (data.candidates && data.candidates[0]) || {};
    var parts = (cand.content && cand.content.parts) || [];
    var out = parts.map(function(p){ return p.text || ''; }).join('\n').trim();
    var links = [];
    var gm = cand.groundingMetadata || {};
    (gm.groundingChunks || []).forEach(function(ch){ if (ch.web && ch.web.uri) links.push(ch.web.uri); });
    bumpCalls();
    return out + (links.length ? ('\n[grounding] ' + links.slice(0,3).join(' ')) : '');
  }

  var CATS = 'أسماء النتات والمكوّنات، القراءات اللي كتبتها، والنص المستخرج من المخطط';
  async function call(text, categories){
    var c = active();
    if (!c || !c.key) throw new Error('NO_KEY');
    if (!c.model) throw new Error('NO_MODEL: (فاضي) — اكتب اسم الموديل في الإعدادات');
    if (!consented(c.provider)){
      var ok = await gate(c.provider, c.label || c.provider, categories || CATS);
      if (!ok) throw new Error('CANCELLED');
    }
    var res, body;
    if (c.provider === 'gemini'){
      try {
        res = await fetch(base(c) + '/models/' + encodeURIComponent(c.model) + ':generateContent', {
          method:'POST',
          headers:{'Content-Type':'application/json','x-goog-api-key': c.key},
          body: JSON.stringify({contents:[{parts:[{text:text}]}], generationConfig:{temperature:0.2, maxOutputTokens:4096}})
        });
      } catch(e){ throw new Error('NETWORK'); }
      if (!res.ok){ var m=''; try { var j = await res.json(); m = (j.error && j.error.message) || ''; } catch(e){} throw httpErr(res, m, c.model); }
      var data = await res.json();
      var cand = data.candidates && data.candidates[0];
      var parts = (cand && cand.content && cand.content.parts) || [];
      bumpCalls();
      return parts.map(function(p){ return p.text || ''; }).join('\n').trim();
    }
    /* OpenAI-compatible: POST {base}/chat/completions */
    try {
      res = await fetch(base(c) + '/chat/completions', {
        method:'POST',
        headers:{'Content-Type':'application/json','Authorization':'Bearer ' + c.key},
        body: JSON.stringify({model:c.model, temperature:0.2, messages:[{role:'user', content:text}]})
      });
    } catch(e){ throw new Error('NETWORK'); }
    if (!res.ok){ var m2=''; try { var j2 = await res.json(); m2 = (j2.error && (j2.error.message || j2.error)) || ''; } catch(e){} throw httpErr(res, String(m2), c.model); }
    var d2 = await res.json();
    var ch = d2.choices && d2.choices[0];
    var content = (ch && ch.message && ch.message.content) || (ch && ch.text) || '';
    bumpCalls();
    return String(content).trim();
  }

  function errText(e){
    if (e && /CANCELLED/.test(String(e.message || e))) return 'ألغيت الإرسال — مفيش حاجة طلعت للمزوّد.';
    var m = String(e && e.message || e);
    if (m.indexOf('NO_KEY') === 0) return 'ما فيه مفتاح محفوظ للاتصال المختار. ضيف المفتاح في الإعدادات — باقي الأداة شغالة عادي بدونه.';
    if (m.indexOf('BAD_KEY') === 0) return 'المفتاح مرفوض أو مش مفعّل للموديل ده عند المزوّد. راجع المفتاح وعنوان الـ endpoint.';
    if (m.indexOf('NO_MODEL') === 0) return 'الموديل مش متاح على الاتصال ده. اضغط «تحقق من الموديلات المتاحة» واختار واحد، أو اكتب اسم الموديل الصح. (' + m.slice(10, 90) + ')';
    if (m.indexOf('QUOTA') === 0) return 'تجاوزت حصة الاستخدام أو حدود الدقيقة على المفتاح ده. استنى أو غيّر الاتصال.';
    if (m.indexOf('NETWORK') === 0) return 'ما قدرتش أوصل لمزوّد الموديل (شبكة، حجب، أو عنوان endpoint غلط).';
    return 'خطأ من الخدمة: ' + m;
  }

  return {conns:conns, active:active, activeId:activeId, setActive:setActive, saveConn:saveConn, delConn:delConn, keyOf:keyOf, setKey:setKey,
          newId:newId, geminiDefault:geminiDefault, GEMINI_BASE:GEMINI_BASE,
          hasKey:hasKey, call:call, listModels:listModels, buildPrompt:buildPrompt, buildModelPrompt:buildModelPrompt,
          buildFaultPrompt:buildFaultPrompt, buildComponentGuessPrompt:buildComponentGuessPrompt, buildDatasheetPrompt:buildDatasheetPrompt, buildReadingPrompt:buildReadingPrompt, callGrounded:callGrounded, summarise:summarise, errText:errText,
          SUGGESTED:SUGGESTED, DEFAULT_MODEL:DEFAULT_MODEL, callsToday:callsToday};
})();
