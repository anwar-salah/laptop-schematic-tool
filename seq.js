/* SEQ — local-only extraction of explicit ordered power-on sequence evidence
   from schematic PDF text.

   Contract:
   - Runs entirely on text the browser already extracted (S.pages: [{p, t}]).
   - No network, no model, no inference. Every step carries its page number and
     the verbatim line it came from.
   - If the file does not state an order explicitly, the result is found:false.
     There is no fallback ordering and no template filling.
*/
(function (root) {
  'use strict';

  var ARROW_RE = /(?:→|->|=>|⇒|⟶|»)/;

  function norm(s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); }

  /* ---------------------------------------------------------------- headings */
  /* "POWER ON SEQUENCE", "Power-up sequence", "POWER SEQUENCING", "Rail sequence",
     "Startup sequence", "تسلسل الباور" ... but not "power supply" alone. */
  var HEAD_RE = new RegExp(
    '(?:power[\\s\\-_]*(?:on|up|good|rail|supply)?[\\s\\-_]*(?:sequence|sequencing|order))' +
    '|(?:(?:start[\\s\\-]?up|boot|bring[\\s\\-]?up)[\\s\\-_]*(?:sequence|order))' +
    '|(?:rail[\\s\\-_]*(?:sequence|order))' +
    '|(?:تسلسل\\s*(?:ال)?(?:باور|تشغيل|إقلاع|اقلاع))', 'i');

  function isTocLine(line) {
    return /\.{3,}\s*\d{1,3}\s*$/.test(line) || /\.\s\d{1,3}\s*$/.test(line);
  }
  function tocTarget(line) {
    var m = /(\d{1,3})\s*$/.exec(line);
    return m ? parseInt(m[1], 10) : null;
  }
  function headingScore(line) {
    var t = norm(line);
    if (!t || t.length > 64) return 0;
    var words = t.split(' ').length;
    if (words > 8) return 0;
    if (words > 4 && /[.;]\s+\S/.test(t)) return 0;       // running prose
    if (isTocLine(t)) return 0;                            // table-of-contents entry
    var sc = 1;
    if (t === t.toUpperCase()) sc += 1;
    if (/:$/.test(t)) sc += 1;
    if (words <= 5) sc += 1;
    return sc;
  }

  /* ------------------------------------------------------------ net / signal */
  var STOP = { THE: 1, AND: 1, FOR: 1, STEP: 1, STEPS: 1, FROM: 1, WITH: 1, THEN: 1,
               WHEN: 1, AFTER: 1, BEFORE: 1, MUST: 1, THIS: 1, THAT: 1, TURN: 1, ON: 1,
               OFF: 1, POWER: 1, SEQUENCE: 1, ORDER: 1, RAIL: 1, VOLTAGE: 1, SIGNAL: 1,
               PAGE: 1, NOTE: 1, NOTES: 1, SEE: 1, SHEET: 1, REV: 1, DATE: 1 };

  function isNetToken(t) {
    if (!t) return false;
    var u = t.toUpperCase();
    if (STOP[u]) return false;
    if (/^\+[A-Z0-9]/.test(u)) return true;                       // +VIN, +3VALW
    if (/#/.test(u) && /^[A-Z]/.test(u)) return true;             // SLP_S3#, PLTRST#
    if (/(VALW|VCORE|VCCCORE|VCC|VDD|VSS|VDDCR|SUS|SLP_|PLTRST|PWRGD|PWROK|RSMRST|VR_ON|EC_ON|VIN|DCIN|ACOK|AC_DET|ACDET|ALW|SYS_PWRGD|PWR_SRC)/.test(u)) return true;
    return false;
  }
  function isRefToken(t) {
    return /^(?:PU|PQ|PL|PR|PC|PD|PJ|SW|J|U|Q|R|C|L)\d{1,4}$/i.test(t);
  }
  function tokens(text) {
    return String(text || '').split(/[^A-Za-z0-9+#_]+/).filter(Boolean);
  }
  function netsIn(text) {
    var out = [];
    tokens(text).forEach(function (t) { if (isNetToken(t) && out.indexOf(t.toUpperCase()) < 0) out.push(t.toUpperCase()); });
    return out;
  }
  function refsIn(text) {
    var out = [];
    tokens(text).forEach(function (t) { if (isRefToken(t) && out.indexOf(t.toUpperCase()) < 0) out.push(t.toUpperCase()); });
    return out;
  }

  /* ---------------------------------------------------------------- step rows */
  var NUM_RE = /^\s*(\d{1,2})\s*[.)\-–—:]\s*(.+)$/;
  var STEPW_RE = /^\s*(?:step|stage|phase|خطوة|مرحلة)\s*(\d{1,2})\s*[:\-.]?\s*(.+)$/i;
  var CIRC_RE = /^\s*([①②③④⑤⑥⑦⑧⑨⑩])\s*(.+)$/;
  var CIRC = '①②③④⑤⑥⑦⑧⑨⑩';

  function stepOfLine(raw) {
    var t = norm(raw);
    if (!t) return null;
    var m = NUM_RE.exec(raw);
    if (m && !/^\d/.test(m[2].trim())) return { n: parseInt(m[1], 10), body: norm(m[2]) };
    m = STEPW_RE.exec(raw);
    if (m) return { n: parseInt(m[1], 10), body: norm(m[2]) };
    m = CIRC_RE.exec(raw);
    if (m) return { n: CIRC.indexOf(m[1]) + 1, body: norm(m[2]) };
    return null;
  }

  /* a row whose order number sits in some other column (flattened tables) */
  function rowStep(raw) {
    var toks = norm(raw).split(' ');
    for (var i = 0; i < toks.length; i++) {
      var m = /^(\d{1,2})[.)]?$/.exec(toks[i]);
      if (!m) continue;
      var n = parseInt(m[1], 10);
      if (n < 1 || n > 20) continue;
      var rest = toks.slice(0, i).concat(toks.slice(i + 1)).join(' ');
      if (netsIn(rest).length) return { n: n, body: norm(rest) };
    }
    return null;
  }

  function hasNet(text) { return netsIn(text).length > 0; }

  /* a numbered list of measurements under a "power sequence" heading is not a
     power-up order; flag it instead of presenting it as one */
  var MEASURE_RE = /^\s*(measure|check|test|verify|probe|inspect|قِس|قس|اختبر|تحقق|راجع)\b/i;

  /* a wrapped line continues a step only when it reads like text, not like a
     new note, heading or footnote */
  function isContinuation(t) {
    if (!t || /^[-•*]/.test(t)) return false;
    if (/^(NOTE|NOTES|SEE|REF|REFER|WARNING|CAUTION|SHEET|PAGE)\b/i.test(t)) return false;
    if (/^[a-z,;)]/.test(t)) return true;
    if (/^[+]?[A-Z0-9][A-Z0-9_+#.\-]*\s+[a-z]/.test(t) && /[a-z]/.test(t)) return true;
    return false;
  }

  /* --------------------------------------------------------------- collection */
  function collectNumbered(lines, startIdx, expectFirst) {
    var steps = [], gaps = [], last = 0, misses = 0, cut = false;
    for (var k = startIdx + 1; k < lines.length && k < startIdx + 90; k++) {
      var raw = lines[k].text, t = norm(raw);
      if (!t) { if (steps.length && ++misses >= 3) break; continue; }
      if (steps.length && HEAD_RE.test(t) && headingScore(t) >= 3) break;

      var st = stepOfLine(raw);
      if (st) {
        if (!steps.length) {
          var wanted = (expectFirst == null) ? null : expectFirst;
          if (wanted != null ? st.n !== wanted : st.n > 3) { misses++; continue; }
        }
        if (steps.length && st.n <= last) { cut = true; break; }       // another list started
        steps.push({ n: st.n, text: st.body, quote: t, line: lines[k].i, kind: 'numbered' });
        if (steps.length > 1 && st.n > last + 1) gaps.push({ after: last, missing: st.n - last - 1 });
        last = st.n; misses = 0;
        continue;
      }
      if (steps.length && misses < 2 && isContinuation(t)) {            // wrapped continuation
        steps[steps.length - 1].text += ' ' + t;
        steps[steps.length - 1].quote += ' ' + t;
        misses++;
        continue;
      }
      if (steps.length && ++misses >= 3) break;
    }
    return { steps: steps, gaps: gaps, cut: cut };
  }

  function collectTable(lines, anchorIdx) {
    /* header: order/step/# plus rail/net/voltage/signal, within 8 lines of anchor */
    var hi = -1;
    for (var k = Math.max(0, anchorIdx - 8); k <= Math.min(lines.length - 1, anchorIdx + 3); k++) {
      var u = norm(lines[k].text).toUpperCase();
      if (/(^|\b)(ORDER|STEP|SEQ|SEQ\.|SEQUENCE|NO\.?)(\b|$)/.test(u) && /(RAIL|NET|SIGNAL|ENABLED)/.test(u)) { hi = k; break; }
    }
    if (hi < 0) return { steps: [], gaps: [] };
    var steps = [], last = 0, misses = 0;
    for (var j = hi + 1; j < lines.length && j < hi + 40; j++) {
      var raw = lines[j].text;
      var st = rowStep(raw);
      if (!st) { if (steps.length && ++misses >= 2) break; continue; }
      if (!steps.length && st.n > 3) break;               // not the top of an order column
      if (steps.length && st.n <= last) break;
      steps.push({ n: st.n, text: st.body, quote: norm(raw), line: lines[j].i, kind: 'table' });
      last = st.n; misses = 0;
    }
    return { steps: steps, gaps: [] };
  }

  function arrowChain(line) {
    if (!ARROW_RE.test(line)) return null;
    var parts = line.split(/\s*(?:→|->|=>|⇒|⟶|»)\s*/).map(norm).filter(Boolean);
    if (parts.length < 3) return null;
    if (parts[0].indexOf(':') >= 0) {
      var tail = parts[0].slice(parts[0].lastIndexOf(':') + 1).trim();
      if (tail && netsIn(tail).length) parts[0] = tail;
    }
    var withNet = parts.filter(function (p) { return netsIn(p).length; }).length;
    if (withNet < 2) return null;
    return parts;
  }

  /* explicit ordering stated in running text: "1.2-V rail must power on first,
     then the 1.8-V rail, and finally the 3.3-V rail" */
  var CUE_RE = /(\bthen\b|\bfollowed by\b|\bin the order\b|\bin this order\b|\bfinally\b)/i;

  function voltageTokens(text) {
    var out = [], m, re = /(\d+(?:\.\d+)?)\s*-?\s*V\b/g;
    while ((m = re.exec(text))) out.push(m[1] + 'V');
    return out;
  }

  function joinSentences(lines, from, to) {
    var text = '', start = null;
    for (var i = Math.max(0, from); i < Math.min(lines.length, to); i++) {
      var t = norm(lines[i].text);
      if (!t) continue;
      if (start === null) start = lines[i].i;
      text += (text ? ' ' : '') + t;
    }
    if (!text) return [];
    /* split into real sentences so one sentence's cue cannot borrow the next
       sentence's rail names */
    return text.replace(/([.!?])\s+/g, '$1\u0001').split('\u0001')
      .map(function (x) { return norm(x); })
      .filter(Boolean)
      .map(function (x) { return { text: x, line: start }; });
  }

  function proseChain(sentence) {
    if (!CUE_RE.test(sentence)) return null;
    var parts = sentence.split(/\s*(?:,|;|\bthen\b|\bfollowed by\b|\bin the order\b|\bin this order\b|\bfinally\b|\bfirst\b|:|→|->)\s*/i).filter(Boolean);
    var items = [];
    parts.forEach(function (p) {
      var n = netsIn(p), v = voltageTokens(p);
      if (n.length) n.forEach(function (x) { items.push(x); });
      else if (v.length) v.forEach(function (x) { items.push(x); });
    });
    var uniq = [];
    items.forEach(function (x) { if (uniq.indexOf(x) < 0) uniq.push(x); });
    return uniq.length >= 2 ? uniq : null;
  }

  function findProse(pages, anchors) {
    var windows = [];
    if (anchors.length) {
      anchors.forEach(function (a) { windows.push({ page: a.page, lines: a.lines, from: a.line, to: a.line + 14, anchorText: a.text }); });
    } else {
      pages.forEach(function (pg) {
        var lines = String(pg.t || '').split('\n').filter(function (x) { return !!x.trim(); })
          .map(function (text, i) { return { i: i, text: text }; });
        windows.push({ page: pg.p, lines: lines, from: 0, to: lines.length, anchorText: '' });
      });
    }
    for (var w = 0; w < windows.length; w++) {
      var win = windows[w];
      var sents = joinSentences(win.lines, win.from, win.to);
      for (var i = 0; i < sents.length; i++) {
        var st = sents[i];
        if (!/(sequenc|order|power[\s\-]?up|start[\s\-]?up|power[\s\-]?on)/i.test(st.text)) continue;
        var chain = proseChain(st.text);
        if (!chain || chain.length < 2) continue;
        var q = st.text;
        if (q.length > 400) {
          var cut = q.indexOf('. ');
          q = cut > 40 ? q.slice(0, cut + 1) : q.slice(0, 400);
        }
        return {
          page: win.page,
          anchorText: win.anchorText,
          quote: q,
          steps: chain.map(function (x, ix) {
            return { n: ix + 1, text: x, quote: st.text, line: st.line, page: win.page, kind: 'prose' };
          })
        };
      }
    }
    return null;
  }

  function boardIdsIn(text) {
    var out = [], m, re = /(?:LA|NM|DA|MA|MB|NB|BA)-[A-Z0-9]{3,8}/gi;
    while ((m = re.exec(String(text || '')))) {
      var id = m[0].toUpperCase();
      if (out.indexOf(id) < 0) out.push(id);
    }
    return out;
  }

  /* -------------------------------------------------------------------- scan */
  function scanPages(pages, opts) {
    opts = opts || {};
    var fileIds = (opts.fileBoardIds || []).map(function (x) { return String(x).toUpperCase(); });
    var mentions = [], anchors = [], tocPointers = [];

    pages.forEach(function (pg) {
      var lines = String(pg.t || '').split('\n').filter(function (x) { return !!x.trim(); })
        .map(function (text, i) { return { i: i, text: text }; });
      lines.forEach(function (L) {
        if (!HEAD_RE.test(L.text)) return;
        if (isTocLine(L.text)) { tocPointers.push({ page: pg.p, text: norm(L.text), target: tocTarget(L.text) }); return; }
        var sc = headingScore(L.text);
        if (ARROW_RE.test(L.text)) sc = Math.max(sc, 3);   /* a chain line is its own anchor */
        if (sc >= 2) anchors.push({ page: pg.p, line: L.i, text: norm(L.text), score: sc, lines: lines, pageObj: pg });
        else mentions.push({ page: pg.p, line: L.i, text: norm(L.text) });
      });
    });

    /* follow a table-of-contents pointer only to the page it names */
    if (!anchors.length && tocPointers.length) {
      tocPointers.forEach(function (tp) {
        if (!tp.target) return;
        var pg = pages.filter(function (p) { return p.p === tp.target; })[0];
        if (!pg) return;
        var lines = String(pg.t || '').split('\n').filter(function (x) { return !!x.trim(); })
          .map(function (text, i) { return { i: i, text: text }; });
        lines.forEach(function (L) {
          if (HEAD_RE.test(L.text) && headingScore(L.text) >= 2) {
            anchors.push({ page: pg.p, line: L.i, text: norm(L.text), score: headingScore(L.text), lines: lines, pageObj: pg, viaToc: tp.text });
          }
        });
      });
    }

    var result = {
      found: false, kind: null, confidence: null, steps: [], gaps: [], mentions: mentions,
      tocPointers: tocPointers, anchors: anchors.map(function (a) { return { page: a.page, text: a.text }; }),
      sectionIds: [], fileIds: fileIds, mismatch: false, refused: null, engine: 'local-text'
    };
    var best = null;
    anchors.forEach(function (a) {
      var num = collectNumbered(a.lines, a.line);
      var tab = num.steps.length >= 3 ? { steps: [], gaps: [] } : collectTable(a.lines, a.line);
      var cand = num.steps.length >= 3 ? num : tab;
      var kind = num.steps.length >= 3 ? 'numbered' : (tab.steps.length >= 3 ? 'table' : null);
      if (!cand.steps.length) {
        /* arrow chain inside the section window */
        for (var k = a.line; k < Math.min(a.lines.length, a.line + 12); k++) {
          var parts = arrowChain(a.lines[k].text);
          if (parts) {
            cand = { steps: parts.map(function (p, ix) { return { n: ix + 1, text: p, quote: norm(a.lines[k].text), line: a.lines[k].i, kind: 'arrow' }; }), gaps: [] };
            kind = 'arrow';
            break;
          }
        }
      }
      if (cand.steps.length && (!best || cand.steps.length > best.steps.length)) {
        best = { anchor: a, steps: cand.steps, gaps: cand.gaps, kind: kind, cut: !!cand.cut };
      }
    });

    function acceptable(b) {
      if (!b || !b.steps.length) return false;
      var wn = b.steps.filter(function (s) { return hasNet(s.text); }).length;
      return wn >= Math.ceil(b.steps.length / 2);
    }
    if (best && !acceptable(best)) {
      result.rejectedCandidate = { kind: best.kind, steps: best.steps.length,
                                   first: best.steps[0].text.slice(0, 60) };
      best = null;
    }
    if (!best) {
      var pr = findProse(pages, anchors);
      if (pr) {
        best = { anchor: { page: pr.page, text: pr.anchorText }, steps: pr.steps, gaps: [], kind: 'prose' };
        result.proseQuote = pr.quote;
      }
    }
    if (!best) {
      result.refused = !anchors.length
        ? (mentions.length ? 'sequence-mentioned-but-not-stated' : 'no-sequence-section')
        : (result.rejectedCandidate ? 'steps-are-not-power-steps' : 'heading-without-ordered-steps');
      return result;
    }

    /* every step must carry the rail/signal vocabulary; a numbered procedure
       that is not about power is refused instead of shown as a sequence */
    var withNet = best.steps.filter(function (s) { return hasNet(s.text); }).length;
    if (best.kind !== 'prose' && withNet < Math.ceil(best.steps.length / 2)) {
      result.refused = 'steps-are-not-power-steps';
      return result;
    }

    /* a numbered list may continue on the next sheet: follow it only while the
       numbers keep counting */
    if (best.kind === 'numbered') {
      var lastN = best.steps[best.steps.length - 1].n;
      var nextPg = pages.filter(function (p) { return p.p === best.anchor.page + 1; })[0];
      if (nextPg) {
        var nLines = String(nextPg.t || '').split('\n').filter(function (x) { return !!x.trim(); })
          .map(function (text, i) { return { i: i, text: text }; });
        var ext = collectNumbered(nLines, -1, lastN + 1);
        if (ext.steps.length && ext.steps[0].n === lastN + 1) {
          ext.steps.forEach(function (s) { s.page = nextPg.p; best.steps.push(s); });
          best.gaps = best.gaps.concat(ext.gaps);
        }
      }
    }

    withNet = best.steps.filter(function (s) { return hasNet(s.text); }).length;

    result.kind = best.kind;
    result.steps = best.steps.map(function (s) {
      return { n: s.n, text: s.text, quote: s.quote, page: s.page || best.anchor.page, line: s.line,
               nets: netsIn(s.text), signals: netsIn(s.text).filter(function (x) { return /#/.test(x) || /SLP_|PLTRST|PWRGD|PWROK|RSMRST|ACOK|VR_ON|EC_ON/.test(x); }),
               refs: refsIn(s.text) };
    });
    result.gaps = best.gaps;
    result.anchor = { page: best.anchor.page, text: best.anchor.text, viaToc: best.anchor.viaToc || null };

    /* board identity: never apply another board's sequence */
    var idText = [best.anchor.text].concat(best.steps.map(function (s) { return s.quote; })).join(' ');
    result.sectionIds = boardIdsIn(idText);
    if (result.sectionIds.length && fileIds.length &&
        !result.sectionIds.some(function (id) { return fileIds.indexOf(id) >= 0; })) {
      result.mismatch = true;
      result.refused = 'section-is-another-board';
      result.otherBoardSteps = result.steps;   /* kept for the report only */
      result.steps = [];
      result.kind = null;
      result.confidence = null;
      result.found = false;
      return result;
    }

    var measSteps = result.steps.filter(function (s) { return MEASURE_RE.test(s.text); }).length;
    if (measSteps >= Math.ceil(result.steps.length / 2)) result.looksLikeChecklist = true;

    var contiguous = result.gaps.length === 0;
    result.found = true;
    if (best.cut) result.truncated = true;
    result.confidence = (best.kind === 'prose' || best.cut || result.looksLikeChecklist) ? 'low' :
      (best.kind !== 'arrow' && contiguous && result.steps.length >= 4 && withNet === result.steps.length && best.anchor.score >= 3) ? 'high' :
      (best.kind !== 'arrow' && contiguous && result.steps.length >= 3) ? 'medium' : 'low';
    return result;
  }

  /* map an extracted sequence onto the app's stage table: which stages the file
     itself evidences, in the file's own order, with page references. */
  function orderByFile(seq, stages) {
    if (!seq || !seq.found) return { ordered: [], unmatched: [], covered: 0, total: (stages || []).length };
    var used = {}, ordered = [], unmatched = [];
    seq.steps.forEach(function (s) {
      var nets = s.nets.concat(s.signals), hits = [];
      (stages || []).forEach(function (st) {
        if (used[st.key]) return;
        for (var i = 0; i < nets.length; i++) { if (st.net.test(nets[i])) { hits.push(st); break; } }
      });
      if (hits.length) {
        hits.forEach(function (st) {
          used[st.key] = 1;
          ordered.push({ key: st.key, ar: st.ar, page: s.page, step: s.n, nets: s.nets, quote: s.quote });
        });
      } else {
        unmatched.push({ step: s.n, page: s.page, text: s.text, nets: s.nets });
      }
    });
    return { ordered: ordered, unmatched: unmatched, covered: ordered.length, total: (stages || []).length };
  }

  var API = { scanPages: scanPages, orderByFile: orderByFile, boardIdsIn: boardIdsIn, netsIn: netsIn,
              headingScore: headingScore, _internal: { collectNumbered: collectNumbered, arrowChain: arrowChain, stepOfLine: stepOfLine } };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  root.SEQ = API;
})(typeof window !== 'undefined' ? window : globalThis);
