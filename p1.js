/* BRDOUT / Great Guo text boardview parser (files that start with a vendor line then "BRDOUT:").
   Units are not declared in the file; one unit is one mil here, which matches the pin pitch seen in real files. */
window.BVGG = (function(){
  "use strict";

  function detect(text){
    if (!text) return false;
    var head = text.slice(0, 400);
    return head.indexOf('BRDOUT:') >= 0 && text.indexOf('PARTS:') >= 0 && text.indexOf('PINS:') >= 0;
  }

  function cleanNet(s){
    return String(s || '').replace(/^\d+%/, '').trim();
  }

  function parse(text){
    var lines = text.split(/\r?\n/);
    var nets = {}, comps = {}, tp = [];
    var netsByIdx = {}, netOrder = [];
    var i = 0, n = lines.length;

    /* sections are introduced by "NAME: count" headers */
    var idx = {};
    for (var k = 0; k < n; k++){
      var m = /^([A-Z]{2,8}):\s*(\d+)?/.exec(lines[k]);
      if (m) idx[m[1]] = {line:k, count: m[2] ? parseInt(m[2], 10) : 0};
    }
    if (!idx.NETS || !idx.PARTS || !idx.PINS) throw new Error('ملف BRDOUT ناقص: لازم NETS و PARTS و PINS.');

    /* NETS: idx name */
    var netIdxList = [];
    for (i = idx.NETS.line + 1; i < n; i++){
      if (i === (idx.PARTS ? idx.PARTS.line : n)) break;
      var ln = lines[i].trim();
      if (!ln) continue;
      var mm = /^(\d+)\s+(.+)$/.exec(ln);
      if (!mm) continue;
      var nm = cleanNet(mm[2]);
      netsByIdx[parseInt(mm[1], 10)] = nm;
      netIdxList.push(parseInt(mm[1], 10));
    }

    /* PARTS: 1%REF x1 y1 x2 y2 startPinIdx side */
    var parts = [];
    for (i = idx.PARTS.line + 1; i < n; i++){
      if (idx.PINS && i === idx.PINS.line) break;
      var p = lines[i].trim();
      if (!p) continue;
      var f = p.split(/\s+/);
      if (f.length < 7) continue;
      parts.push({
        ref: cleanNet(f[0]).replace(/^\d+%/, ''),
        x1: parseFloat(f[1]), y1: parseFloat(f[2]),
        x2: parseFloat(f[3]), y2: parseFloat(f[4]),
        start: parseInt(f[5], 10), side: f[6]
      });
    }

    /* PINS: x y netIdx side, consecutive per part */
    var pins = [];
    for (i = idx.PINS.line + 1; i < n; i++){
      if ((idx.NAILS && i === idx.NAILS.line)) break;
      var s = lines[i].trim();
      if (!s) continue;
      var g = s.split(/\s+/);
      if (g.length < 3) continue;
      pins.push({x: parseFloat(g[0]), y: parseFloat(g[1]), net: parseInt(g[2], 10), side: g[3]});
    }

    /* NAILS: idx x y netIdx side  (test points) */
    if (idx.NAILS){
      for (i = idx.NAILS.line + 1; i < n; i++){
        var t = lines[i].trim();
        if (!t) continue;
        var h = t.split(/\s+/);
        if (h.length < 4) continue;
        var netName = netsByIdx[parseInt(h[3], 10)];
        if (!netName) continue;
        tp.push({n: netName, x: parseFloat(h[1]), y: parseFloat(h[2]), l: (h[4] === '2' ? 'B' : 'T')});
      }
    }

    /* assemble components and nets */
    var pinCount = 0;
    parts.forEach(function(pt, pi){
      var next = (pi + 1 < parts.length) ? parts[pi + 1].start : pins.length;
      var start = isNaN(pt.start) ? 0 : pt.start;
      var own = pins.slice(start, next);
      var ref = pt.ref || ('P' + pi);
      var c = comps[ref] || {x:0, y:0, l:'T', r:0, shape:'', v:'', p:'', m:'', n:{}};
      c.x = (pt.x1 + pt.x2) / 2;
      c.y = (pt.y1 + pt.y2) / 2;
      c.l = (pt.side === '2') ? 'B' : 'T';
      own.forEach(function(pn, j){
        var pinNo = String(j + 1);
        if (!isNaN(pn.x) && !isNaN(pn.y)) c.n[pinNo] = [pn.x, pn.y];
        var netName = netsByIdx[pn.net];
        if (netName){
          if (!nets[netName]) nets[netName] = [];
          nets[netName].push([ref, pinNo]);
          pinCount++;
        }
      });
      comps[ref] = c;
    });

    var withCoords = 0;
    Object.keys(comps).forEach(function(r){ if (comps[r].x || comps[r].y) withCoords++; });

    return {
      comp: comps, nets: nets, tp: tp,
      count: {comps: Object.keys(comps).length, nets: Object.keys(nets).length, pins: pinCount},
      hasCoords: withCoords > 0,
      units: 'mil',
      unitNote: 'الملف مش مكتوب فيه وحدة القياس؛ افترضنا 1 = 1 mil لأن مسافات الرجلين بتطلع مضبوطة كده. الرسم والترتيب مضبوطين، وأرقام mm تقريبية.',
      format: 'BRDOUT / Great Guo (نص)'
    };
  }

  return {detect:detect, parse:parse};
})();

/* BVR text boardview: "BVRAW_FORMAT_1" with <<Layout>> / <<Nail>> / <<Pin>> sections.
   Pin rows: PART SIDE ID NAME X Y LAYER NET ; coordinates are inches. */
window.BVBVR = (function(){
  "use strict";
  function detect(text){
    if (!text) return false;
    return text.slice(0, 64).indexOf('BVRAW_FORMAT') >= 0 && text.indexOf('<<Pin>>') >= 0;
  }
  function parse(text){
    var lines = text.split(/\r?\n/);
    var comps = {}, nets = {}, tp = [], pinCount = 0;
    var sec = '', i, n = lines.length;
    for (i = 0; i < n; i++){
      var ln = lines[i].trim();
      if (!ln) continue;
      var h = /^<<([A-Za-z0-9_ ]+)>>$/.exec(ln);
      if (h){ sec = h[1].toLowerCase(); continue; }
      if (/^PART\s+SIDE\s+ID\s+NAME/.test(ln)) continue;
      if (/^PROBE\s+X\s+Y/.test(ln)) continue;
      if (/^X\s*,\s*Y/.test(ln)) continue;

      if (sec === 'pin'){
        var p = ln.split(/\s+/);
        if (p.length < 7) continue;
        var ref = p[0], side = (p[1] || '').indexOf('B') >= 0 ? 'B' : 'T';
        var pinName = p[3];
        var x = parseFloat(p[4]), y = parseFloat(p[5]);
        var net = p.slice(7).join(' ');
        if (isNaN(x) || isNaN(y)) continue;
        var c = comps[ref] || {x:0, y:0, l:side, r:0, shape:'', v:'', p:'', m:'', n:{}, _sx:0, _sy:0, _c:0};
        c._sx += x; c._sy += y; c._c++;
        c.x = c._sx / c._c; c.y = c._sy / c._c;
        c.l = side;
        c.n[pinName] = [x, y];
        comps[ref] = c;
        if (net && net !== 'NC'){
          if (!nets[net]) nets[net] = [];
          nets[net].push([ref, pinName]);
          pinCount++;
        }
      } else if (sec === 'nail'){
        var q = ln.split(/\s+/);
        if (q.length < 8) continue;
        var nx = parseFloat(q[1]), ny = parseFloat(q[2]);
        var nside = (q[5] || '').indexOf('B') >= 0 ? 'B' : 'T';
        var nnet = q.slice(7).join(' ');
        if (!isNaN(nx) && !isNaN(ny) && nnet) tp.push({n:nnet, x:nx, y:ny, l:nside});
      }
    }
    /* inches -> mils for the rest of the app */
    Object.keys(comps).forEach(function(r){
      var c = comps[r];
      c.x = c.x * 1000; c.y = c.y * 1000;
      Object.keys(c.n).forEach(function(k){ c.n[k] = [c.n[k][0] * 1000, c.n[k][1] * 1000]; });
      delete c._sx; delete c._sy; delete c._c;
    });
    tp.forEach(function(t){ t.x = t.x * 1000; t.y = t.y * 1000; });

    var withCoords = 0;
    Object.keys(comps).forEach(function(r){ if (comps[r].x || comps[r].y) withCoords++; });
    return {
      comp: comps, nets: nets, tp: tp,
      count: {comps: Object.keys(comps).length, nets: Object.keys(nets).length, pins: pinCount},
      hasCoords: withCoords > 0,
      units: 'mil',
      unitNote: 'الإحداثيات في الملف بالبوصة، اتحولت لـ mil.',
      format: 'BVR نصي (BVRAW_FORMAT_1)'
    };
  }
  return {detect:detect, parse:parse};
})();

/* Landrex BDV boardview (the "dd:1.3?,r?-=bb" files). Decoding follows the documented
   OpenBoardView approach: per-line substitution key starting at 0xA0, wrapped at 285.
   Then three text blocks: <<format.asc>>, <<pins.asc>>, <<nails.asc>>. Coordinates are inches. */
window.BVBDV = (function(){
  "use strict";
  var SIG = 'dd:1.3?,r?-=bb';

  function head64(bytes){
    var s = '', n = Math.min(bytes.length, 64);
    for (var i = 0; i < n; i++) s += String.fromCharCode(bytes[i]);
    return s;
  }
  function detect(bytes){
    var h = head64(bytes);
    return h.indexOf(SIG) >= 0;
  }

  function decode(bytes){
    var out = new Uint8Array(bytes.length), count = 0xa0;
    for (var i = 0; i < bytes.length; i++){
      if (bytes[i] === 0x0d && bytes[i + 1] === 0x0a) count++;
      var x = bytes[i];
      if (!(x === 0x0d || x === 0x0a || x === 0)) x = (count - x) & 0xff;
      if (count > 285) count = 159;
      out[i] = x;
    }
    try { return new TextDecoder('utf-8').decode(out); }
    catch(e){ return new TextDecoder('windows-1252').decode(out); }
  }

  function parse(bytes){
    var text = decode(bytes);
    var lines = text.split(/\r?\n/);
    var comps = {}, nets = {}, tp = [], pinCount = 0;
    var block = 0, curPart = null, partIdx = -1, parts = [];
    var i, n = lines.length;

    function tokens(s){
      return String(s || '').trim().split(/\s+/).filter(function(x){ return x !== ''; });
    }

    for (i = 0; i < n; i++){
      var line = lines[i];
      var t = String(line || '').replace(/^\s+/, '');
      if (!t) continue;
      if (t === '<<format.asc>>'){ block = 1; i += 8; continue; }
      if (t === '<<pins.asc>>'){ block = 2; i += 8; continue; }
      if (t === '<<nails.asc>>'){ block = 3; i += 7; continue; }

      if (block === 2){
        var f = tokens(t);
        if (t.indexOf('Part') === 0){
          /* Part <name> <(T)|(B)> */
          var name = f[1] || ('P' + (partIdx + 1));
          var side = (f[2] || '').indexOf('B') >= 0 ? 'B' : 'T';
          curPart = {x:0, y:0, l:side, r:0, shape:'', v:'', p:'', m:'', n:{}, _sx:0, _sy:0, _c:0};
          comps[name] = curPart;
          parts.push(name);
          partIdx++;
        } else if (curPart && f.length >= 6){
          /* id name x y layer net probe */
          var pinName = f[1];
          var px = parseFloat(f[2]), py = parseFloat(f[3]);
          var net = f[5];
          if (!isNaN(px) && !isNaN(py)){
            curPart.n[pinName] = [px * 1000, py * 1000];
            curPart._sx += px * 1000; curPart._sy += py * 1000; curPart._c++;
            curPart.x = curPart._sx / curPart._c;
            curPart.y = curPart._sy / curPart._c;
          }
          if (net && net !== 'NC'){
            if (!nets[net]) nets[net] = [];
            nets[net].push([parts[partIdx], pinName]);
            pinCount++;
          }
        }
      } else if (block === 3){
        var g = tokens(t.slice(1));
        /* probe x y type grid loc netid net */
        var nx = parseFloat(g[1]), ny = parseFloat(g[2]);
        var loc = g[4] || '';
        var nnet = g[6] || g[5] || '';
        if (!isNaN(nx) && !isNaN(ny) && nnet) tp.push({n:nnet, x:nx * 1000, y:ny * 1000, l:(loc.indexOf('B') >= 0 ? 'B' : 'T')});
      }
    }

    Object.keys(comps).forEach(function(r){ delete comps[r]._sx; delete comps[r]._sy; delete comps[r]._c; });
    var withCoords = 0;
    Object.keys(comps).forEach(function(r){ if (comps[r].x || comps[r].y) withCoords++; });
    if (!Object.keys(comps).length) throw new Error('اتفك التشفير لكن مفيش أجزاء مفهومة — الملف ممكن يكون نسخة مختلفة من الصيغة.');
    return {
      comp: comps, nets: nets, tp: tp,
      count: {comps: Object.keys(comps).length, nets: Object.keys(nets).length, pins: pinCount},
      hasCoords: withCoords > 0, units:'mil',
      unitNote:'الإحداثيات بالبوصة، اتحولت لـ mil. النص اتفك بمفتاح BDV المعروف.',
      format: 'Landrex BDV (مشفّر نصيًا)'
    };
  }
  return {detect:detect, parse:parse, decode:decode};
})();

/* CST boardview (the binary format that ends with a "CPad" pin section).
   Structure follows the documented OpenBoardView reader: little-endian shorts,
   a part table, a net name table, then the CPad pin table. Coordinates in mils. */
window.BVCST = (function(){
  "use strict";

  function i16(b, o){ return ((b[o] | (b[o + 1] << 8)) << 16) >> 16; }
  function str(b, o, len){
    var s = '';
    for (var i = 0; i < len && o + i < b.length; i++){
      var c = b[o + i];
      if (!c) break;
      s += String.fromCharCode(c);
    }
    return s;
  }
  function indexOfTag(b, tag, from){
    var n = b.length - tag.length;
    for (var i = from || 0; i <= n; i++){
      var ok = true;
      for (var j = 0; j < tag.length; j++){ if (b[i + j] !== tag.charCodeAt(j)){ ok = false; break; } }
      if (ok) return i;
    }
    return -1;
  }

  function detect(bytes){
    var b = bytes;
    if (!b || b.length < 32) return false;
    if (indexOfTag(b, 'CDevice', 0) < 0 || indexOfTag(b, 'CDevice', 0) > 24) return false;
    return indexOfTag(b, 'CPad', 0) >= 0;
  }

  function parse(bytes){
    var b = bytes;
    if (!detect(b)) throw new Error('مش ملف CST معروف.');
    var numParts = i16(b, 0);
    if (!(numParts > 0 && numParts < 20000)) throw new Error('عدد الأجزاء في الترويسة غير منطقي.');
    var p = 6;
    var secLen = i16(b, p); p += 2;
    var secName = str(b, p, secLen); p += secLen;

    var comps = {}, parts = [], i, nl, nm, layer;
    for (i = 0; i < numParts; i++){
      nl = b[p]; p += 1;
      nm = str(b, p, nl); p += nl;
      p += 4;
      layer = b[p]; p += 1;
      p += 6;
      if (!nm) nm = 'P' + (i + 1);
      var side = (layer === 0x01) ? 'B' : 'T';
      comps[nm] = {x: 0, y: 0, l: side, r: 0, shape: '', v: '', p: '', m: '', n: {}, _sx: 0, _sy: 0, _c: 0};
      parts.push(nm);
    }

    /* net table: the count sits in the last two bytes of the part block, the
       names start at the next byte. The first entry is usually an empty name. */
    var numNets = i16(b, p - 2);
    if (!(numNets > 0 && numNets < 100000)) throw new Error('عدد النتات في الترويسة غير منطقي.');
    var netNames = [], nl2, name2;
    for (i = 0; i < numNets; i++){
      nl2 = b[p]; p += 1;
      name2 = str(b, p, nl2);
      netNames.push(name2);
      p += nl2;
    }

    /* CPad section: 8-byte header (pin count in the first two bytes), the tag, then the pins */
    var cp = indexOfTag(b, 'CPad', p);
    if (cp < 0) throw new Error('مفيش قسم CPad في الملف.');
    p = cp - 8;
    var numPins = i16(b, p);
    if (!(numPins > 0 && numPins < 2000000)) throw new Error('عدد الأرجل في قسم CPad غير منطقي.');
    p += 12;

    var nets = {}, pinCount = 0, unknown = 0, xs = [], ys = [];
    for (i = 0; i < numPins; i++){
      if (p + 16 > b.length) break;
      var partId = i16(b, p); p += 2;
      var probe = i16(b, p); p += 2;
      var netId = i16(b, p); p += 2;
      var x = i16(b, p); p += 2;
      var y = i16(b, p); p += 2;
      p += 2; /* shape id */
      p += 4; /* unused */
      var cname = (partId >= 0 && parts[partId]) ? parts[partId] : null;
      var net = (netId >= 0 && netId < netNames.length) ? netNames[netId] : '';
      var pinName = String(probe);
      if (cname){
        var c = comps[cname];
        c.n[pinName] = [x, y];
        c._sx += x; c._sy += y; c._c++;
        c.x = c._sx / c._c; c.y = c._sy / c._c;
      } else {
        unknown++;
      }
      xs.push(x); ys.push(y);
      if (net && net !== 'NC'){
        if (!nets[net]) nets[net] = [];
        if (cname) nets[net].push([cname, pinName]);
        pinCount++;
      }
    }

    Object.keys(comps).forEach(function(r){ delete comps[r]._sx; delete comps[r]._sy; delete comps[r]._c; });
    var withCoords = 0;
    Object.keys(comps).forEach(function(r){ if (comps[r].x || comps[r].y) withCoords++; });
    if (!Object.keys(comps).length || !pinCount) throw new Error('اتقرأ الهيدر لكن مفيش أرجل مفهومة.');
    var span = xs.length ? (Math.max.apply(null, xs) - Math.min.apply(null, xs)) : 0;
    return {
      comp: comps, nets: nets, tp: [],
      count: {comps: Object.keys(comps).length, nets: Object.keys(nets).length, pins: pinCount},
      hasCoords: withCoords > 0, units: 'mil',
      unitNote: 'الإحداثيات بالـ mil زي ما هي في الملف. الملف مش فيه قسم نقاط قياس (' + (unknown ? unknown + ' رجل بدون مكوّن. ' : '') + 'عرض اللوح ' + Math.round(span) + ' mil).',
      format: 'CST (ثنائي)'
    };
  }

  return {detect: detect, parse: parse};
})();

/* GENCAD boardview parser + net analysis. Runs fully in the browser. */
window.hasToken = function(text, token){
  var t = String(token == null ? '' : token).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (!t) return false;
  return new RegExp('(^|[^A-Z0-9_])' + t + '(?![A-Z0-9_])', 'i').test(String(text || ''));
};
window.BVLib = (function(){
  "use strict";

  /* rail voltage from a net name: +3VALW -> 3.3, +1V8 -> 1.8, signal names -> null */
  function railVolts(net){
    var u = String(net || '').toUpperCase();
    if (/(^|_)(EN|PG|PGOOD|PWRGD|SENSE|FB|PHASE|BOOT|SW)(_|#|$)/.test(u)) return null;
    var m = /(\d+)V(\d+)/.exec(u);                       // 1V8, 3V3, 1V05
    if (m) return parseFloat(m[1] + '.' + m[2]);
    m = /(\d+(?:\.\d+)?)\s*V/.exec(u);
    if (m){
      var v = parseFloat(m[1]);
      if (v === 3) return 3.3;                            // 3VALW / 3V_ALW are 3.3 V rails
      if (v === 5) return 5.0;
      return v;
    }
    return null;
  }

  function section(lines, name){
    var out = [], on = false;
    for (var i=0;i<lines.length;i++){
      var s = lines[i].trim();
      if (s === '$'+name){ on = true; continue; }
      if (s === '$END'+name){ on = false; continue; }
      if (on) out.push(s);
    }
    return out;
  }

  // returns {comp, nets, tp, hasCoords, format} or throws with a readable reason
  function parseGenCAD(text){
    if (text.indexOf('$HEADER') < 0 || text.indexOf('$COMPONENTS') < 0){
      throw new Error('الملف مش GENCAD: مفيش $HEADER أو $COMPONENTS جواه.');
    }
    var lines = text.split('\n');

    /* units: never guess. UNITS <UNIT> <N> */
    function unitToMil(){
      var u = section(lines,'HEADER').filter(function(x){ return /^UNITS\s/i.test(x); })[0];
      if (!u) return null;
      var p = u.toUpperCase().split(/\s+/), n = parseFloat(p[2]);
      var fixed = {INCH:1000, THOU:1, MM:39.3701, MM100:0.393701};
      if (fixed[p[1]]) return fixed[p[1]];
      if (!(n > 0)) return null;
      if (p[1] === 'USER') return 1000 / n;
      if (p[1] === 'USERMM') return 39.3701 / n;
      if (p[1] === 'USERCM') return 393.701 / n;
      return null;
    }
    var K = unitToMil();
    if (!K) throw new Error('وحدة الإحداثيات (UNITS) مش معروفة في الهيدر — مش هخمّن، والإحداثيات مش موثوقة.');
    function cv(x){ return (parseFloat(x) || 0) * K; }

    var shapes = {}, cur = null;
    section(lines,'SHAPES').forEach(function(s){
      if (s.indexOf('SHAPE ') === 0){
        cur = s.split(/\s+/).slice(1).join(' ').replace(/^"|"$/g,'');
        shapes[cur] = [];
      } else if (s.indexOf('PIN ') === 0 && cur){
        var p = s.split(/\s+/);
        var x = parseFloat(p[3]), y = parseFloat(p[4]);
        if (!isNaN(x) && !isNaN(y)) shapes[cur].push({n:p[1], x:cv(p[3]), y:cv(p[4])});
      }
    });

    var comps = {}; cur = null;
    section(lines,'COMPONENTS').forEach(function(s){
      if (s.indexOf('COMPONENT ') === 0){
        cur = s.split(/\s+/).slice(1).join(' ').replace(/^"|"$/g,'');
        comps[cur] = {x:0,y:0,l:'T',r:0,shape:'',v:'',p:'',m:''};
        return;
      }
      if (!cur) return;
      var p = s.split(/\s+/);
      if (s.indexOf('PLACE') === 0 && p.length >= 3){ comps[cur].x = cv(p[1]); comps[cur].y = cv(p[2]); }
      else if (s.indexOf('LAYER') === 0 && p.length >= 2){ comps[cur].l = p[1].charAt(0); }
      else if (s.indexOf('ROTATION') === 0 && p.length >= 2){ comps[cur].r = parseFloat(p[1])||0; }
      else if (s.indexOf('SHAPE') === 0 && p.length >= 2){ comps[cur].shape = p[1].replace(/"/g,''); comps[cur].m = p.slice(2).join(' ').toUpperCase(); }
      else if (s.indexOf('COMP_PACKAGE') >= 0){ comps[cur].p = (s.split('"')[s.split('"').length-2]||'').slice(0,40); }
      else if (s.indexOf('"VALUE"') >= 0){ comps[cur].v = (s.split('"')[s.split('"').length-2]||'').slice(0,60); }
    });

    var nets = {}, ncur = null;
    section(lines,'SIGNALS').forEach(function(s){
      if (s.indexOf('SIGNAL ') === 0){
        ncur = s.split(/\s+/).slice(1).join(' ').replace(/^"|"$/g,'');
        if (!nets[ncur]) nets[ncur] = [];
      } else if (s.indexOf('NODE ') === 0 && ncur){
        var p = s.split(/\s+/);
        if (p.length >= 3) nets[ncur].push([p[1], p[2]]);
      }
    });

    var tp = [];
    section(lines,'TESTPINS').forEach(function(s){
      if (s.indexOf('TESTPIN ') !== 0) return;
      var p = s.split(/\s+/);
      if (p.length >= 5){
        var x = parseFloat(p[2]), y = parseFloat(p[3]);
        if (!isNaN(x) && !isNaN(y)) tp.push({n:p[4], x:cv(p[2]), y:cv(p[3]), l:(p[p.length-1]||'TOP').charAt(0)});
      }
    });

    var comp = {}, minx = 1e9, maxx = -1e9, miny = 1e9, maxy = -1e9, npins = 0;
    Object.keys(comps).forEach(function(ref){
      var c = comps[ref], pins = {}, sh = shapes[c.shape] || [];
      var a = c.r * Math.PI/180, cos = Math.cos(a), sin = Math.sin(a);
      sh.forEach(function(pn){
        var lx = /MIRRORY/.test(c.m || '') ? -pn.x : pn.x;
        var ly = /MIRRORX/.test(c.m || '') ? -pn.y : pn.y;
        var x = c.x + lx*cos - ly*sin;
        var y = c.y + lx*sin + ly*cos;
        pins[pn.n] = [Math.round(x*10)/10, Math.round(y*10)/10];
        npins++;
        if (x < minx) minx = x; if (x > maxx) maxx = x;
        if (y < miny) miny = y; if (y > maxy) maxy = y;
      });
      comp[ref] = {x:Math.round(c.x*10)/10, y:Math.round(c.y*10)/10, l:c.l, v:c.v, p:c.p, n:pins};
    });

    /* GENCAD coordinates are in mils; a real board is far wider than 500 mil.
       If a file uses mm instead, the span test still passes for any real board,
       so we only reject files with almost no placed pins. */
    var spanX = Math.abs(maxx - minx), spanY = Math.abs(maxy - miny);
    var hasCoords = npins > 50 && (spanX > 500 || spanY > 500);
    var count = {comps:Object.keys(comp).length, nets:Object.keys(nets).length, pins:npins, tp:tp.length};
    return {comp:comp, nets:nets, tp:tp, hasCoords:hasCoords, count:count, format:'GENCAD'};
  }

  // identify a non-GENCAD boardview so we can say honestly what it is
  var FORMATS = {
    read: ['GENCAD نصي (.cad، .txt) — مقروء ومتحقق على ملفات حقيقية',
           'BRDOUT / Great Guo نصي (.GR و .brd نصي) — مقروء ومتحقق على ملفات حقيقية',
           'BVR نصي (BVRAW_FORMAT_1) — مقروء ومتحقق على ملف حقيقي',
           'Landrex BDV (dd:1.3، مشفّر نصيًا) — مقروء ومتحقق على ملف حقيقي',
           'CST ثنائي (قسم CPad) — مقروء ومتحقق على ملف حقيقي'],
    notRead: ['TestLink (.tvw) — بنشخّصه، لكن نصوصه متعمّاة ومش مقروءة',
              'Landrex XZZPCB (.pcb) — بنشخّصه، ومشفّر DES بمفتاح خاص بكل ملف',
              'FZ (.fz / .fz2) — مشفّر RC6 + ضغط zlib، ومحتاج مفتاح الملف',
              'Allegro (.brd ثنائي) و BV (.bv قاعدة بيانات Access) — بنشخّصهم ومش مقروءين',
              'Gerber (.gr كطبقات) — رسومات طبقات، مش بوردفيو']
  };
  function formats(){ return FORMATS; }
  /* detect from the bytes, not the extension */
  function decodeText(bytes){
    try { return new TextDecoder('utf-8', {fatal:true}).decode(bytes); }
    catch(e){ try { return new TextDecoder('windows-1252').decode(bytes); } catch(e2){ return ''; } }
  }
  function identifyBytes(bytes){
    if (!bytes || !bytes.length) return {kind:'ملف فاضي', text:''};
    if (bytes[0] === 0x50 && bytes[1] === 0x4B && bytes[2] === 0x03) return {kind:'ZIP مضغوط', text:''};
    var lim = Math.min(bytes.length, 65536), head = '';
    for (var i = 0; i < lim; i++) head += String.fromCharCode(bytes[i]);
    if (head.indexOf('$HEADER') >= 0) return {kind:'GENCAD', text:decodeText(bytes)};
    if (head.indexOf('SILKSCREEN_TOP') >= 0 || head.indexOf('SILKSCREEN_BOTTOM') >= 0) return {kind:'TestLink (.tvw، ثنائي)', text:''};
    if (head.indexOf('BVRAW_FORMAT') >= 0){
      var full2 = decodeText(bytes);
      if (full2.indexOf('<<Pin>>') >= 0) return {kind:'BVR نصي (BVRAW_FORMAT_1)', text:full2};
    }
    if (head.indexOf('BRDOUT:') >= 0){
      var full = decodeText(bytes);
      if (full.indexOf('PARTS:') >= 0 && full.indexOf('PINS:') >= 0) return {kind:'BRDOUT / Great Guo (نص)', text:full};
    }
    /* بصمات ثنائية اتأكدنا منها على ملفات حقيقية (مش تخمين من الامتداد) */
    if (head.indexOf('dd:1.3?,r?-=bb') >= 0) return {kind:'Landrex BDV (مشفّر نصيًا)', text:''};
    if (head.indexOf('Standard Jet DB') >= 0) return {kind:'BV (قاعدة بيانات Jet/Access، ثنائي)', text:''};
    if (head.indexOf('CDevice') >= 0) return {kind:'CST (ثنائي)', text:''};
    /* Landrex XZZPCB: first 6 bytes XOR the byte at 0x10 give the tag "XZZPCB" */
    if (bytes.length > 0x11){
      var xk = bytes[0x10], tag = '';
      for (var xi = 0; xi < 6; xi++) tag += String.fromCharCode(bytes[xi] ^ xk);
      if (tag === 'XZZPCB') return {kind:'Landrex XZZPCB (.pcb، مشفّر DES)', text:''};
    }
    if (bytes[0] === 0x04 && bytes[1] === 0x15 && bytes[2] === 0x13) return {kind:'Allegro (.brd ثنائي)', text:''};
    if (bytes[0] === 0x13 && bytes[1] === 0x4F) return {kind:'TestLink (.tvw، ثنائي)', text:''};
    var printable = 0, n = Math.min(bytes.length, 4096);
    for (var j = 0; j < n; j++){ var b = bytes[j]; if (b === 9 || b === 10 || b === 13 || (b >= 32 && b < 127) || b >= 160) printable++; }
    if (n && printable / n > 0.9) return {kind:'نص غير معروف', text:decodeText(bytes)};
    return {kind:'ثنائي غير معروف', text:''};
  }

  function identify(text){
    var head = text.slice(0, 200);
    if (head.indexOf('BRDOUT:') >= 0 || head.indexOf('GREAT_GUO') >= 0) return 'BRDOUT / Great Guo (نص)';
    if (head.indexOf('$HEADER') >= 0) return 'GENCAD';
    if (/^PK/.test(text.slice(0,2))) return 'ملف مضغوط أو ثنائي';
    return 'صيغة غير معروفة';
  }

  function pinNetIndex(bv){
    var m = {};
    Object.keys(bv.nets).forEach(function(net){
      bv.nets[net].forEach(function(nd){ m[nd[0]+'|'+nd[1]] = net; });
    });
    return m;
  }

  function family(ref){
    var pre = String(ref).replace(/[0-9]+$/,'').toUpperCase();
    var ch = pre.charAt(0);
    if (ch === 'P' && pre.length > 1) ch = pre.charAt(1);
    if (ch === 'C') return 'cap';
    if (ch === 'R') return 'res';
    if (ch === 'L') return 'ind';
    if (ch === 'F') return 'fuse';
    if (ch === 'D') return 'diode';
    if (ch === 'Q') return 'trans';
    if (ch === 'U' || ch === 'I') return 'ic';
    if (ch === 'J') return 'conn';
    return 'other';
  }
  function isZeroOhm(ref, v){
    if (family(ref) === 'cap') return false;
    return /^0(?:\.0+)?\s*(?:R0*|Ω|OHMS?)?(?=$|[_\s\/,\u060C])/i.test(String(v || ''));
  }
  function classify(ref, value){
    var v = String(value || '');
    var f = family(ref);
    if (f === 'cap' || f === 'ind' || f === 'fuse') return f;
    if (/[UNP]F/i.test(v)) return 'cap';            // 0.1U, 22UF_20%
    if (/[UN]H/i.test(v)) return 'ind';
    if (/%/.test(v)) return 'res';                  // 22UF_20% already caught above
    if (f !== 'other') return f;
    return 'other';
  }
  function isGnd(n){ return /(^|_)(GND|AGND|DGND|VSS|GNDP|GNDS)($|_)/i.test(n); }

  function analyse(bv, pinNet, net){
    var nodes = bv.nets[net] || [];
    var series = [], caps = [], direct = [], loads = [], passives = 0, seen = {};
    nodes.forEach(function(nd){
      var ref = nd[0], pin = nd[1], c = bv.comp[ref];
      if (!c) return;
      var pins = Object.keys(c.n || {});
      if (pins.length >= 8){
        if (!seen['L'+ref]){ seen['L'+ref] = 1; loads.push({ref:ref, v:c.v, pins:pins.length}); }
        return;
      }
      if (pins.length !== 2) return;
      passives++;
      var other = (pins[0] === pin) ? pins[1] : (pins[1] === pin ? pins[0] : null);
      if (!other) return;
      var onet = pinNet[ref+'|'+other];
      if (!onet || onet === net) return;
      var zero = isZeroOhm(ref, c.v);
      var kind = classify(ref, c.v);
      if (isGnd(onet)){
        if (kind === 'cap') caps.push({ref:ref, v:c.v});
        else direct.push({ref:ref, v:c.v, zero:zero, to:onet});
      } else {
        series.push({ref:ref, v:c.v, to:onet, zero:zero, kind:kind});
      }
    });
    return {
      nodes:nodes, series:series, caps:caps, direct:direct, loads:loads, passives:passives,
      branches: series.filter(function(s){ return s.kind === 'ind' || s.kind === 'fuse' || s.zero; }),
      rest: series.filter(function(s){ return s.kind !== 'ind' && s.kind !== 'fuse' && !s.zero; })
    };
  }

  /* rail that actually leaves the IC: pin -> phase net -> inductor -> output rail */
  function regulatorOutputs(bv, pinNet, ref){
    var out = [];
    var c = bv.comp[ref];
    if (!c) return out;
    Object.keys(c.n || {}).forEach(function(pin){
      var ph = pinNet[ref + '|' + pin];
      if (!ph || isGnd(ph)) return;
      (bv.nets[ph] || []).forEach(function(nd){
        var c2 = bv.comp[nd[0]];
        if (!c2 || family(nd[0]) !== 'ind') return;
        var pins = Object.keys(c2.n || {});
        if (pins.length !== 2) return;
        var other = (pins[0] === nd[1]) ? pins[1] : pins[0];
        var to = pinNet[nd[0] + '|' + other];
        if (to && to !== ph && !isGnd(to) && out.indexOf(to) < 0) out.push(to);
      });
    });
    return out;
  }

  function measurePoint(bv, net){
    var nq = net.toUpperCase().replace(/[^A-Z0-9]/g,'');
    var exact = null, near = null;
    (bv.tp||[]).forEach(function(t){
      var tn = t.n.toUpperCase().replace(/[^A-Z0-9]/g,'');
      if (tn === nq){ if (!exact) exact = t; return; }
      var m = /^(.+?)_(F|L|FU|P|TP|TEST|R|S)$/.exec(t.n.toUpperCase());
      if (!near && m && m[1].replace(/[^A-Z0-9]/g,'') === nq) near = t;
    });
    var hit = exact || near;
    if (hit){
      var same = (bv.tp||[]).filter(function(t){ return t.n === hit.n; }).length;
      return {kind:'testpoint', name:hit.n, x:+(hit.x*0.0254).toFixed(1), y:+(hit.y*0.0254).toFixed(1), side:hit.l, count:same};
    }
    var nodes = bv.nets[net] || [];
    if (!nodes.length) return null;
    var pick = nodes.filter(function(nd){ return /^PL|^FL/.test(nd[0]); })[0]
            || nodes.filter(function(nd){ return /^PU|^U/.test(nd[0]); })[0] || nodes[0];
    var c = bv.comp[pick[0]];
    if (!c || !c.n || !c.n[pick[1]]) return {kind:'pin', ref:pick[0], pin:pick[1], value:(c && c.v)||''};
    var xy = c.n[pick[1]];
    return {kind:'pin', ref:pick[0], pin:pick[1], value:c.v, x:+(xy[0]*0.0254).toFixed(1), y:+(xy[1]*0.0254).toFixed(1), side:c.l};
  }

  return {parseGenCAD:parseGenCAD, identify:identify, identifyBytes:identifyBytes, decodeText:decodeText, pinNetIndex:pinNetIndex,
          analyse:analyse, measurePoint:measurePoint, classify:classify, family:family, isGnd:isGnd, formats:formats,
          railVolts:railVolts, isZeroOhm:isZeroOhm, regulatorOutputs:regulatorOutputs};
})();

/* inferred power sequence from enable pins + named signals (no AI) */
window.POWER = (function(){
  "use strict";

  var ENABLE_RE = /(^|_)(EN|ENLDO|EN_LDO|VR_ON|PWR_EN|PWREN|ENABLE|ALWON|RUN_ON|SUS_ON|SUSC|SUSB|EC_ON)(_|#|$)/i;
  var ALW_RE = /(VALW|_ALW|VDD_ALW|3VSUS|5VSUS|ALWP)/i;
  var S4_RE = /(SLP_S4|SUSC(?!LK))/i;
  var S3_RE = /(SLP_S3|SUSB|RUN_ON|_RUN)/i;
  var VCORE_RE = /(VCORE|VCC_CORE|VCCCORE|VDDCR_CPU|CPU_CORE)/i;
  var PLT_RE = /(PLTRST|PLT_RST)/i;
  var SIGNALS = ['PWRBTN#','SLP_S4#','SLP_S3#','SLP_S5#','SLP_SUS#','ALL_SYS_PWRGD','PLTRST#','VR_ON','EC_ON','RSMRST#','SUSC#','SUSB#','PWROK','SYS_PWROK','PCH_PWROK'];

  var REG_RE = /(^|_)(EN|ENLDO|EN_LDO|VR_ON|PWR_EN|PWREN|ENABLE|ALWON|RUN_ON|SUS_ON|SUSC|SUSB|EC_ON|FB|SW|BOOT|BST|VCC|VIN|PVCC)(_|#|$)/i;
  function wordHit(line, word){ return window.hasToken(line, word); }
  function isRegulator(ref, c){
    var pins = Object.keys(c.n || {});
    var named = 0;
    pins.forEach(function(pn){
      var net = (c.n[pn] || '');
      if (REG_RE.test(pn)) named++;
    });
    var desig = /^(PU|U|IC|VR|Q)/i.test(ref) ? 1 : 0;
    var small = pins.length <= 64 ? 1 : 0;     // CPU/PCH have hundreds of pins
    return named * 2 + desig + small;
  }
  function railScore(net){
    if (VCORE_RE.test(net)) return 90;
    if (PLT_RE.test(net)) return 95;
    if (S3_RE.test(net)) return 40;
    if (S4_RE.test(net)) return 30;
    if (ALW_RE.test(net)) return 10;
    if (net.charAt(0) === '+') return 50;
    return 70;
  }

  function infer(bv, pageLines){
    var stages = [], signals = [];
    var seen = {};

    if (bv){
      var pinNet = window.BVLib.pinNetIndex(bv);
      Object.keys(bv.comp).forEach(function(ref){
        var c = bv.comp[ref];
        var pins = Object.keys(c.n || {});
        if (pins.length < 8) return;                       // only ICs
        var nets = {};
        Object.keys(bv.nets).forEach(function(net){
          bv.nets[net].forEach(function(nd){ if (nd[0] === ref) nets[net] = 1; });
        });
        var netList = Object.keys(nets);
        var enables = netList.filter(function(n){ return ENABLE_RE.test(n); });
        if (!enables.length) return;
        // output rail: follow the inductor from the IC, not the biggest rail on it
        var outs = window.BVLib.regulatorOutputs(bv, pinNet, ref);
        if (!outs.length){
          outs = netList.filter(function(n){ return n.charAt(0) === '+' && enables.indexOf(n) < 0; })
            .sort(function(a,b){ return (bv.nets[b]||[]).length - (bv.nets[a]||[]).length; }).slice(0, 1);
        }
        var key = ref + '|' + enables[0];
        if (seen[key]) return;
        seen[key] = 1;
        outs.forEach(function(out){
          stages.push({ic:ref, value:(c.v||''), enable:enables.join(' / '), out:out,
                       nodes:(bv.nets[out]||[]).length, inferred:true,
                       score:isRegulator(ref, c) - (pins.length > 200 ? 6 : 0)});
        });
      });
    }

    // one row per output rail: prefer the regulator, not the big load on that rail
    var byRail = {};
    stages.forEach(function(st){
      var k = st.out || ('?' + st.ic);
      if (!byRail[k] || (st.score || 0) > (byRail[k].score || 0)) byRail[k] = st;
    });
    stages = Object.keys(byRail).map(function(k){ return byRail[k]; });

    // order by rail kind, then by node count
    stages.sort(function(a,b){
      var d = railScore(a.out) - railScore(b.out);
      if (d) return d;
      return b.nodes - a.nodes;
    });

    // page for each IC from the schematic text
    if (pageLines){
      var pageNums = Object.keys(pageLines).map(Number).sort(function(a,b){ return a - b; });
      stages.forEach(function(s){
        for (var i=0;i<pageNums.length;i++){
          var p = pageNums[i];
          if (pageLines[p].some(function(l){ return wordHit(l, s.ic); })){ s.page = p; break; }
        }
      });
    }

    if (pageLines){
      SIGNALS.forEach(function(sig){
        var pages = [];
        Object.keys(pageLines).map(Number).sort(function(a,b){ return a - b; }).forEach(function(p){
          if (pageLines[p].some(function(l){ return wordHit(l, sig); })) pages.push(Number(p));
        });
        if (pages.length) signals.push({name:sig, pages:pages.sort(function(a,b){return a-b;}).slice(0,6)});
      });
    }
    return {stages:stages, signals:signals};
  }

  return {infer:infer, SIGNALS:SIGNALS, ENABLE_RE:ENABLE_RE};
})();

/* measurements panel: always visible, saved in the browser, exportable */
window.MEAS = (function(){
  "use strict";
  var KEY = 'schematic_measurements_v1';   // legacy key, kept for the one-time migration
  var items = [];
  var JOB = (function(){
    try {
      var j = localStorage.getItem('schematic_job_v1') || '';
      return j;
    } catch(e){ return ''; }
  })();
  function jobId(){
    if (JOB) return JOB;
    var j = (prompt('رقم الإيصال أو سيريال الجهاز (كل قياساتك هتتحفظ تحت الرقم ده):') || '').trim();
    JOB = j || 'default';
    try { localStorage.setItem('schematic_job_v1', JOB); } catch(e){}
    return JOB;
  }
  function newJob(){
    var j = (prompt('رقم الإيصال أو سيريال الجهاز الجديد:') || '').trim();
    if (!j) return;
    JOB = j;
    try { localStorage.setItem('schematic_job_v1', JOB); } catch(e){}
    location.reload();
  }
  function jobName(){ return JOB || 'default'; }
  var SCOPE = '';   /* اسم البورد الحالي: القياسات ما تختلطش بين بوردين */
  function scopeSuffix(){ return SCOPE ? ('::' + SCOPE) : ''; }
  function POINT_KEY(){ return 'schematic_points_v1::' + jobName() + scopeSuffix(); }
  function ORDER_KEY(){ return 'schematic_rank_order_v1::' + jobName() + scopeSuffix(); }
  function ITEMS_KEY(){ return 'schematic_measurements_v1::' + jobName() + scopeSuffix(); }
  function setBoard(name){
    var n = String(name || '').replace(/[\\/:*?"<>|]/g, '_').slice(0, 80);
    if (n === SCOPE) return false;
    SCOPE = n;
    loadPoints();
    items = load();
    return true;
  }
  var orders = {};
  var points = {};
  function loadPoints(){ try { points = JSON.parse(localStorage.getItem(POINT_KEY()) || '{}'); } catch(e){ points = {}; }
    try { orders = JSON.parse(localStorage.getItem(ORDER_KEY()) || '{}'); } catch(e){ orders = {}; } }
  function savePoints(){ try { localStorage.setItem(POINT_KEY(), JSON.stringify(points)); } catch(e){ warnStorage(); } }
  function setPoint(k, o){ points[k] = o; savePoints(); }
  function getPoint(k){ return points[k] || null; }
  function setOrder(net, arr){ orders[net] = arr; try { localStorage.setItem(ORDER_KEY(), JSON.stringify(orders)); } catch(e){} }
  function getOrder(net){ return orders[net] || null; }

  function load(){
    var raw = null;
    try { raw = localStorage.getItem(ITEMS_KEY()); } catch(e){}
    if (raw == null){
      /* one-time migration from the old fixed key */
      try {
        raw = localStorage.getItem(KEY);
        if (raw != null){ try { localStorage.setItem(ITEMS_KEY(), raw); } catch(e){} }
      } catch(e){}
    }
    try { items = JSON.parse(raw || '[]'); } catch(e){ items = []; }
    if (!Array.isArray(items)) items = [];
    return items;
  }
  function warnStorage(){
    try { if (window.__storageWarn) window.__storageWarn(); } catch(e){}
  }
  function save(){
    try { localStorage.setItem(ITEMS_KEY(), JSON.stringify(items)); }
    catch(e){ warnStorage(); }
  }
  function esc(s){ return String(s == null ? '' : s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
  function keyOf(it){ return (it.ref || '') + '|' + (it.net || '') + '|' + (it.label || ''); }

  // expected range from a rail name when it carries a voltage (+3.3V_ALW -> 3.2-3.4 V)
  var KIND_UNIT = {V:'V', R:'Ω', D:'V', C:'Ω', A:'A'};
  function unitFor(kind){ return KIND_UNIT[kind] || 'V'; }
  /* verdict per measurement kind, not volts only */
  function verdictFor(kind, value, lo, hi){
    var v = parseFloat(String(value).replace(',', '.'));
    if (isNaN(v)) return {cls:'', txt:'—'};
    if (kind === 'R'){
      if (lo != null && hi != null) return (v >= lo && v <= hi) ? {cls:'ok', txt:'داخل المدى'} : {cls:'bad', txt:'خارج المدى'};
      return v >= 1000 ? {cls:'ok', txt:'مقاومة عالية (سليم)'} : {cls:'bad', txt:'مقاومة منخفضة — مشتبه short'};
    }
    if (kind === 'C') return v <= 2 ? {cls:'ok', txt:'استمرارية موجودة'} : {cls:'bad', txt:'مفيش استمرارية'};
    if (kind === 'D') return (v >= 0.25 && v <= 0.85) ? {cls:'ok', txt:'وصلة ديود طبيعية'} : {cls:'bad', txt:'قراءة ديود غير طبيعية'};
    if (kind === 'A') return (lo != null && hi != null) ? ((v >= lo && v <= hi) ? {cls:'ok', txt:'داخل المدى'} : {cls:'bad', txt:'خارج المدى'}) : {cls:'', txt:'—'};
    return (lo != null && hi != null) ? ((v >= lo && v <= hi) ? {cls:'ok', txt:'داخل المدى'} : {cls:'bad', txt:'خارج المدى'}) : {cls:'', txt:'—'};
  }
  function rangeFromName(net){
    /* اسم النت هو المصدر: +3VALW = 3.3 V و +1V8 = 1.8 V، وإشارات زي EN/PG/FB مش جهد */
    var v = null;
    try { if (window.BVLib && window.BVLib.railVolts) v = window.BVLib.railVolts(net); } catch(e){ v = null; }
    if (v == null){
      var m = /(\d+(?:\.\d+)?)\s*V/.exec(String(net || ''));
      if (!m) return null;
      v = parseFloat(m[1]);
      if (v === 3) v = 3.3;
      if (v === 5) v = 5.0;
    }
    if (!(v > 0)) return null;
    var tol = v >= 10 ? 0.6 : (v >= 4 ? 0.15 : 0.1);
    return {lo:+(v-tol).toFixed(2), hi:+(v+tol).toFixed(2), unit:'V', from:'name'};
  }

  function add(it){
    // it: {label, net, ref, pin, lo, hi, unit, step}
    if (!it || (!it.net && !it.ref)) return;
    var kindNow = it.kind || 'V';
    if ((it.lo == null || it.hi == null) && kindNow === 'V'){
      /* مدى الجهد من اسم النت للجهد بس — مش للمقاومة ولا الاستمرارية ولا الديود */
      var r = rangeFromName(it.net);
      if (r){ it.lo = r.lo; it.hi = r.hi; it.unit = it.unit || r.unit; it.fromName = true; }
    }
    var k = keyOf(it);
    var found = null;
    for (var i=0;i<items.length;i++){ if (keyOf(items[i]) === k) found = items[i]; }
    if (found){
      found.lo = it.lo; found.hi = it.hi; found.unit = it.unit || unitFor(it.kind || found.kind || 'V'); found.pin = it.pin || found.pin;
      if (it.kind) found.kind = it.kind;
      if (it.value != null && it.value !== '') found.value = it.value;
    } else {
      items.push({label:it.label||it.net||it.ref, net:it.net||'', ref:it.ref||'', pin:it.pin||'',
                  lo:(it.lo==null?null:it.lo), hi:(it.hi==null?null:it.hi), unit:it.unit || unitFor(it.kind || 'V'),
                  kind:it.kind || 'V',
                  value:(it.value==null?'':it.value), step:it.step||'', ts:Date.now()});
    }
    save(); render();
  }
  function setValue(k, v){
    for (var i=0;i<items.length;i++){
      if (keyOf(items[i]) === k){ items[i].value = v; items[i].ts = Date.now(); }
    }
    save(); render();
  }
  function remove(k){
    items = items.filter(function(x){ return keyOf(x) !== k; });
    save(); render();
  }
  function verdict(it){
    var v = parseFloat(String(it.value).replace(',', '.'));
    if (isNaN(v)) return {cls:'', txt:''};
    if (it.lo == null || it.hi == null) return {cls:'', txt:'مسجّل'};
    return (v >= it.lo && v <= it.hi) ? {cls:'ok', txt:'داخل المدى'} : {cls:'bad', txt:'خارج المدى'};
  }

  function render(){
    var host = document.getElementById('mpList');
    if (!host) return;
    host.innerHTML = '';
    document.getElementById('mpCount').textContent = items.length;
    ['mpExportTxt','mpExportCsv','mpClear'].forEach(function(id){
      var btn = document.getElementById(id);
      if (!btn) return;
      var off = items.length === 0;
      btn.disabled = off;
      btn.title = off ? 'مفيش قياسات تصدّرها أو تمسحها' : '';
      btn.style.opacity = off ? '.45' : '';
      btn.style.cursor = off ? 'not-allowed' : 'pointer';
    });
    if (!items.length){
      var e = document.createElement('div');
      e.className = 'mpEmpty';
      e.textContent = 'لسه ما فيه قياسات. القياس بيتسجّل بعد ما تحمّل المخطط PDF أو البوردفيو — من غير ملف مفيش نقاط قياس، بس ترتيب فحص عام للمراحل.';
      host.appendChild(e);
      return;
    }
    items.forEach(function(it){
      var k = keyOf(it);
      var row = document.createElement('div');
      row.className = 'mpRow';
      var head = document.createElement('div');
      head.className = 'mpHead';
      head.innerHTML = '<span class="mpLabel">' + esc(it.label) + '</span>';
      var del = document.createElement('button');
      del.className = 'mpDel'; del.textContent = '×'; del.title = 'حذف';
      del.addEventListener('click', function(){ remove(k); });
      head.appendChild(del);
      row.appendChild(head);
      var meta = document.createElement('div');
      meta.className = 'mpMeta';
      meta.innerHTML = (it.net ? '<span class="tag">' + esc(it.net) + '</span> ' : '')
        + (it.ref ? '<span class="tag">' + esc(it.ref) + (it.pin ? ':' + esc(it.pin) : '') + '</span> ' : '')
        + (it.lo != null ? '<bdi>المتوقع ' + it.lo + '–' + it.hi + ' ' + esc(it.unit) + '</bdi>' : '<bdi>بدون مدى محدد</bdi>');
      row.appendChild(meta);
      var line = document.createElement('div');
      line.className = 'mpInput';
      var inp = document.createElement('input');
      inp.type = 'text'; inp.inputMode = 'decimal'; inp.placeholder = 'قراءتك';
      inp.value = it.value || '';
      inp.addEventListener('change', function(){ setValue(k, inp.value); });
      inp.addEventListener('keydown', function(e){ if (e.key === 'Enter') setValue(k, inp.value); });
      var v = verdict(it);
      var badge = document.createElement('span');
      badge.className = 'mpBadge ' + v.cls;
      badge.textContent = v.txt;
      line.appendChild(inp); line.appendChild(badge);
      row.appendChild(line);
      host.appendChild(row);
    });
  }

  function stamp(){
    var d = new Date();
    function p(n){ return (n<10?'0':'') + n; }
    return d.getFullYear() + '-' + p(d.getMonth()+1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }
  function asTxt(){
    var out = ['قياسات — ' + stamp(), '============================'];
    items.forEach(function(it){
      var v = verdict(it);
      out.push([it.label, it.net, it.ref + (it.pin ? ':' + it.pin : ''), it.value + ' ' + it.unit,
                (it.lo != null ? it.lo + '-' + it.hi + ' ' + it.unit : '-'), v.txt].join(' | '));
    });
    return out.join('\n') + '\n';
  }
  function asCsv(){
    function q(s){ return '"' + String(s == null ? '' : s).replace(/"/g, '""') + '"'; }
    var rows = [['label','net','ref','pin','reading','unit','min','max','result','saved'].map(q).join(',')];
    items.forEach(function(it){
      var v = verdict(it);
      rows.push([it.label, it.net, it.ref, it.pin, it.value, it.unit,
                 (it.lo==null?'':it.lo), (it.hi==null?'':it.hi), v.txt,
                 new Date(it.ts||Date.now()).toISOString()].map(q).join(','));
    });
    return '\uFEFF' + rows.join('\n') + '\n';
  }
  function download(text, name, mime){
    var blob = new Blob([text], {type: mime || 'text/plain;charset=utf-8'});
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function(){ URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  }
  function mpMsg(t, err){
    var m = document.getElementById('mpMsg');
    if (!m) return;
    m.textContent = t;
    m.style.color = err ? '#f87171' : '#34d399';
    clearTimeout(m._t);
    m._t = setTimeout(function(){ m.textContent = ''; }, 6000);
  }
  function exportTxt(){
    if (!items.length){ mpMsg('ما فيه قياسات تتصدّر.', true); return; }
    var name = 'measurements-' + stamp().replace(/[: ]/g,'-') + '.txt';
    try { download(asTxt(), name); mpMsg('تم تصدير ' + items.length + ' قياس في ' + name, false); }
    catch(e){ mpMsg('فشل التصدير: ' + e.message, true); }
  }
  function exportCsv(){
    if (!items.length){ mpMsg('ما فيه قياسات تتصدّر.', true); return; }
    var name = 'measurements-' + stamp().replace(/[: ]/g,'-') + '.csv';
    try { download(asCsv(), name, 'text/csv;charset=utf-8'); mpMsg('تم تصدير ' + items.length + ' قياس في ' + name, false); }
    catch(e){ mpMsg('فشل التصدير: ' + e.message, true); }
  }
  function clearAll(){
    if (!items.length){ mpMsg('ما فيه قياسات تتحذف.', true); return; }
    if (confirm('تحذف كل القياسات المسجّلة؟')){ var n = items.length; items = []; save(); render(); mpMsg('تم مسح ' + n + ' قياس.', false); }
  }

  load();
  loadPoints();
  document.addEventListener('DOMContentLoaded', function(){
    render();
    var b;
    if ((b = document.getElementById('mpExportTxt'))) b.addEventListener('click', exportTxt);
    if ((b = document.getElementById('mpExportCsv'))) b.addEventListener('click', exportCsv);
    if ((b = document.getElementById('mpClear'))) b.addEventListener('click', clearAll);
    var panel = document.getElementById('mpanel');
    function saveCollapsed(on){ try { localStorage.setItem('schematic_mpanel_collapsed_v1', on ? '1' : '0'); } catch(e){} }
    if (panel){
      var pref = null;
      try { pref = localStorage.getItem('schematic_mpanel_collapsed_v1'); } catch(e){}
      /* على الموبايل تبدأ مقفولة — وفيها زرار يفتحها والقراءات زي ما هي */
      var startCollapsed = (pref === null) ? (window.innerWidth <= 900) : (pref === '1');
      if (startCollapsed) panel.classList.add('collapsed');
    }
    if ((b = document.getElementById('mpToggle'))) b.addEventListener('click', function(){
      var on = panel.classList.toggle('collapsed');
      saveCollapsed(on);
    });
  });

  return {add:add, render:render, items:function(){ return items; },
          setPoint:setPoint, getPoint:getPoint, setBoard:setBoard, board:function(){ return SCOPE; }, keyOf:keyOf, setValue:setValue, newJob:newJob, jobName:jobName, verdictFor:verdictFor, unitFor:unitFor, allPoints:function(){ return points; },
          setOrder:setOrder, getOrder:getOrder};
})();

/* Ranked suspect checklist for one rail, from the boardview topology. */
window.FAULT = (function(){
  "use strict";

  function isGnd(n){
    if (window.BVLib && window.BVLib.isGnd) return window.BVLib.isGnd(n);
    return /(^|[^A-Z0-9])(GND|AGND|PGND|DGND|VSS)/i.test(String(n || ''));
  }
  function tok(net){
    return String(net||'').toUpperCase().replace(/^[+]/, '').replace(/[^A-Z0-9]/g, '');
  }

  function sideOf(bv, ref){
    var c = bv.comp[ref];
    if (!c) return '';
    return c.l === 'B' ? 'B' : 'T';
  }
  function coords(bv, ref){
    var c = bv.comp[ref];
    if (!c) return '';
    if (c.x == null) return '';
    return 'X ' + (c.x*0.0254).toFixed(1) + ' · Y ' + (c.y*0.0254).toFixed(1) + ' mm · ' + (c.l === 'T' ? 'TOP' : 'BOTTOM');
  }

  function findEnables(bv, pinNet, net){
    var found = [];
    Object.keys(bv.comp || {}).forEach(function(ref){
      var pins = Object.keys(bv.comp[ref].n || {});
      if (pins.length < 8) return;
      var outs = window.BVLib.regulatorOutputs(bv, pinNet, ref);
      if (outs.indexOf(net) < 0) return;
      var seen = {};
      pins.forEach(function(pin){
        var n = pinNet[ref + '|' + pin];
        if (!n || n === net || seen[n] || !window.POWER.ENABLE_RE.test(n)) return;
        seen[n] = 1;
        found.push({net:n, ref:ref, pin:pin});
      });
    });
    return found;
  }

  /* Ranked list of what to re-check on a rail, most likely cause first. */
  function rank(bv, pinNet, net){
    var items = [];
    if (!bv || !net || !bv.nets[net]) return items;
    var a = window.BVLib.analyse(bv, pinNet, net);

    a.series.forEach(function(s, i){
      var zero = s.zero || /^0(_|R|\b)/i.test(s.v || '');
      var iso = zero || s.kind === 'ind' || /m(Ω|ohm)|0R|0_0|0_/i.test(s.v || '') || /(CS|SENSE|RS)\d/i.test(s.ref);
      items.push({
        cat: zero ? 'jumper' : (s.kind === 'ind' ? 'inductor' : 'series'),
        iso: iso,
        ar: zero ? 'وصلة/مقاومة صفر أوم في مسار النت' : (s.kind === 'ind' ? 'ملف في مسار النت' : 'عنصر توالي في مسار النت'),
        ref: s.ref, value: s.v || '', other: s.to,
        coords: coords(bv, s.ref),
        expected: '0 Ω (continuity)', expSrc: 'file', kind: 'C',
        why: zero ? 'وصلة صفر أوم: لو مفتوحة النت ما يوصلش خالص. قيس continuity على الطرفين.'
                 : 'عنصر في التوالي: مقاومة عالية أو مفتوح يخلي الجهد يقع تحت الحمل.',
        w: 100 - i * 2
      });
    });

    findEnables(bv, pinNet, net).forEach(function(en){
      items.push({
        cat: 'enable', kind: 'V', ar: 'خط التشغيل (enable) اللي بيشغل مولد النت',
        ref: en.ref, pin: en.pin, other: en.net,
        coords: coords(bv, en.ref),
        expected: '', expSrc: '', unitKind: 'V',
        why: 'المولد ما بيطلعش جهد قبل ما الـ enable يوصل. لو الخط ' + en.net + ' واقف على 0، العيب قبل النت نفسه.',
        w: 88
      });
    });

    a.caps.forEach(function(c, i){
      items.push({
        cat: 'cap', ar: 'مكثف على النت للأرضي (مشتبه short)',
        ref: c.ref, value: c.v || '', other: 'GND',
        coords: coords(bv, c.ref),
        expected: 'مقاومة للأرضي عالية (مش short)', expSrc: 'generic', kind: 'R',
        why: 'مكثف مضروب أو مسرّب بيسحب النت لتحت. افصل طرف واحد وقيس، أو قيس مقاومة النت للأرضي.',
        w: 70 - i * 2
      });
    });

    a.direct.forEach(function(d, i){
      items.push({
        cat: 'gnd', ar: 'عنصر بين النت والأرضي',
        ref: d.ref, value: d.v || '', other: d.to,
        coords: coords(bv, d.ref),
        expected: 'مقاومة كبيرة (مش 0)', expSrc: 'generic', kind: 'R',
        why: 'لو قيمته صفر أو مقاومته صغيرة، ده short مباشر على النت.',
        w: 80 - i * 2
      });
    });

    a.loads.forEach(function(l, i){
      items.push({
        cat: 'load', ar: 'حمل على النت (IC)',
        ref: l.ref, value: l.v || '', pin: l.pins + ' رجل',
        coords: coords(bv, l.ref),
        expected: '', expSrc: '',
        why: 'لو النت واقع بعد ما تفصل الحمل، الـ IC نفسه هو اللي بيسحب.',
        w: 45 - i * 3
      });
    });

    var mp = window.BVLib.measurePoint(bv, net);
    if (mp){
      items.push({
        cat: 'point', ar: 'آخر نقطة قياس معروفة',
        ref: mp.kind === 'testpoint' ? mp.name : mp.ref, pin: mp.pin || '',
        coords: mp.x != null ? ('X ' + mp.x + ' · Y ' + mp.y + ' mm · ' + (mp.side === 'T' ? 'TOP' : 'BOTTOM')) : '',
        expected: '', expSrc: '',
        why: 'ابدأ من هنا عشان تعرف الجهد واقف عند النت نفسه ولا ضاع في المسار.',
        w: 30
      });
    }

    items.forEach(function(it){
      var sd = (it.cat === 'point' && /BOTTOM/.test(it.coords || '')) ? 'B' : (it.ref ? sideOf(bv, it.ref) : '');
      it.side = sd;
      it.disasm = (sd === 'B');
      /* a name match on an enable line is a possibility, not a certainty */
      if (it.cat === 'enable') it.caveat = 'الـ enable ده مطابق بالاسم — احتمال، مش تأكيد؛ أكّده من دائرة المولد نفسها.';
    });
    items.sort(function(x, y){
      if (x.disasm !== y.disasm) return x.disasm ? 1 : -1;
      return y.w - x.w;
    });
    return items;
  }

  /* الملف (الفلتر) على النت — نقطة القياس الصح للمقاومة والديود */
  function railCoil(bv, pinNet, net){
    if (!bv || !net || !bv.nets[net]) return null;
    var a = window.BVLib.analyse(bv, pinNet, net);
    var coil = (a.series || []).filter(function(s){ return s.kind === 'ind' && /^(PL|L|FL)/i.test(s.ref); })[0]
            || (a.series || []).filter(function(s){ return /^(PL|L)/i.test(s.ref); })[0];
    var ref = coil ? coil.ref : null;
    if (!ref){
      var nodes = bv.nets[net] || [];
      for (var i = 0; i < nodes.length; i++){
        if (/^(PL|L)\d/i.test(nodes[i][0])){ ref = nodes[i][0]; break; }
      }
    }
    if (!ref) return null;
    var c = bv.comp[ref] || {};
    /* النقطة الثانوية: رجل المولد (IC كبير) اللي على نفس النت */
    var reg = null;
    (bv.nets[net] || []).forEach(function(nd){
      if (reg) return;
      var cc = bv.comp[nd[0]] || {};
      if (Object.keys(cc.n || {}).length < 8) return;
      if (!/^(PU|PQ|U|Q)/i.test(nd[0])) return;
      reg = {ref:nd[0], pin:String(nd[1]), value:cc.v || ''};
    });
    return {ref:ref, pin:'', value:c.v || '', x:c.x, y:c.y, side:(c.l === 'B' ? 'B' : 'T'), reg:reg};
  }

  /* دوائر الحماية والضبط المرتبطة بالنت: ACDET / OVP / OCP / ILIM */
  function protections(bv, pinNet, net){
    var out = [];
    if (!bv || !net || !bv.nets[net]) return out;
    var seen = {};
    (bv.nets[net] || []).forEach(function(nd){
      var c = bv.comp[nd[0]];
      if (!c) return;
      Object.keys(c.n || {}).forEach(function(p){
        var n = pinNet[nd[0] + '|' + p];
        if (!n || n === net) return;
        if (!/(ACDET|OVP|OCP|PROT|ILIM|DCIN_OV|ACOK|VADP_DET)/i.test(n)) return;
        var k = nd[0] + '|' + n;
        if (seen[k]) return;
        seen[k] = 1;
        out.push({ref:nd[0], pin:p, net:n, value:c.v || '',
          why:'دائرة حماية/ضبط: ' + n + ' — لو الإشارة دي واقعة، العيب في الحماية أو المقسّم، ومش بالضرورة short على الباور.'});
      });
    });
    return out.slice(0, 6);
  }

  return {rank:rank, railCoil:railCoil, protections:protections, isGnd:isGnd, coords:coords};
})();
