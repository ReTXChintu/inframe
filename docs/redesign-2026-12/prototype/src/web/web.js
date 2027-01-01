
/* the web app keeps the phone's data, words and actions, and lays them out for a wide screen */
class Component extends Phone {
  D() {
    return Object.assign(super.D(), {
      W: 1440, H: 1100, side: true, vdir: 1, comp: false, over: false, dups: false, codeC: false,
      ad: { url: 'https://faces.example.com', key: 'example-key-4471-abcd', head: 'X-Api-Key', secs: '30', strict: 50, gid: '482913-example.apps.example.com', gsec: 'example-client-secret', host: 'smtp.example.com', port: '587', tls: false, user: 'hello@example.com', pass: 'example-password', from: 'InFrame <hello@example.com>' },
      adS: {}, adShow: {}, adT: '', adR: false
    });
  }
  componentDidMount() {
    super.componentDidMount(); const m = () => { const r = this.rootEl; if (!r) return; const w = r.offsetWidth, h = r.offsetHeight, s = this.S(); if (w && (w !== s.W || h !== s.H)) this.setState({ W: w, H: h }); };
    m(); if (typeof ResizeObserver !== 'undefined' && this.rootEl) { this.ro = new ResizeObserver(m); this.ro.observe(this.rootEl); }
  }
  componentWillUnmount() { if (this.ro) this.ro.disconnect(); super.componentWillUnmount(); }
  wide() { return this.S().W > 900; }
  scale() { const e = this.rootEl, r = e ? e.getBoundingClientRect() : null; return r && r.width ? { k: r.width / e.offsetWidth, x: r.left, y: r.top } : { k: 1, x: 0, y: 0 }; }
  av(n) { return n === 'Meera' ? { src: 'img/meera.jpg', ini: '', n: n } : super.av(n); }
  top0() { this.setState({ comp: false }, () => { if (this.pgEl) this.pgEl.scrollTop = 0; }); }
  nav(to, x) { super.nav(to, x); this.top0(); }
  back() { super.back(); this.top0(); }
  saved(n) { this.say(n === 1 ? 'Downloading the full-size photo' : 'Making a zip of ' + n + ' photos. It downloads by itself'); }

  // ---------- rows that always fill the width, with some photos stacked in pairs ----------
  just(list, off, W, T) {
    const tk = []; let i = 0, k = 0; const n = list.length, wide = W > 700;
    while (i < n) {
      const a = list[i], b = list[i + 1];
      if (wide && n > 3 && b && (k + off) % 3 === 1) { tk.push({ p: [a, b], r: 1 / (1 / a.ar + 1 / b.ar) }); i += 2; } else { tk.push({ p: [a], r: a.ar }); i++; }
      k++;
    }
    const m = tk.length, best = [0], cut = [0];
    for (let j = 1; j <= m; j++) {
      best[j] = 1e9; let sum = 0;
      for (let q = j - 1; q >= 0; q--) { sum += tk[q].r; const h = W / sum, d = h / T - 1, last = j === m, c = best[q] + (d > 0 ? d * d * (last ? 1.1 : 1.6) : d * d * 3.2); if (c < best[j]) { best[j] = c; cut[j] = q; } }
    }
    const out = []; let j = m; while (j > 0) { out.unshift(tk.slice(cut[j], j)); j = cut[j]; }
    return out.map((t) => { const sum = t.reduce((a, x) => a + x.r, 0); return { t: t, sum: sum }; });
  }
  jrows(list, off, W, T, mk) {
    return this.just(list, off, W, T).map((r) => ({ a: Math.round(r.sum * 1000) / 1000, m: Math.round(r.sum * T * 1.55) + 'px', t: r.t.map((x) => ({ f: Math.round(x.r * 1000) / 1000, p: x.p.map((p) => mk(p, x.p.length > 1 ? 1 / p.ar : 1)) })) }));
  }
  // the same rows as plain boxes, for the pile that settles into a grid
  boxes(list, W, H) {
    const n = list.length, g = 8; let bestR = 2, bd = 1e9; const split = (r) => { const o = []; for (let i = 0; i < r; i++) o.push(list.slice(Math.round(i * n / r), Math.round((i + 1) * n / r))); return o.filter((x) => x.length); };
    for (let r = 1; r <= Math.min(6, n); r++) { const h = split(r).reduce((a, x) => a + W / x.reduce((q, p) => q + p.ar, 0), 0); const d = Math.abs(h - H); if (d < bd) { bd = d; bestR = r; } }
    const R = split(bestR), hs = R.map((x) => W / x.reduce((q, p) => q + p.ar, 0)), k = (H - g * (R.length - 1)) / hs.reduce((a, b) => a + b, 0), out = []; let y = 0;
    R.forEach((x, i) => { const h = hs[i] * k, sum = x.reduce((q, p) => q + p.ar, 0), iw = W - g * (x.length - 1); let l = 0; x.forEach((p) => { const w = iw * p.ar / sum; out.push([Math.round(l), Math.round(y), Math.round(w), Math.round(h)]); l += w + g; }); y += h + g; });
    return out;
  }

  // ---------- viewer ----------
  AR(p) { return p.z > 1 ? p.ar : ({ band: 1.37, gate: 1.38, sleepy: 1.48, sweets: 1.56, breakfast: 1.08, shack: 1.05, pomfret: 1.06, thali: 1.07 }[p.f] || 1); }
  vbox(p) {
    const s = this.S(), wide = s.W > 900, sw = s.W - (wide && s.side ? 348 : 0), top = wide ? 74 : 66, bot = wide ? 104 : 142, aw = sw - (wide ? 190 : 0), ah = s.H - top - bot, r = this.AR(p);
    const w = Math.round(Math.min(aw, ah * r)), h = Math.round(w / r); return { x: Math.round((sw - w) / 2), y: Math.round(top + (ah - h) / 2), w: w, h: h, sw: sw };
  }
  grow(r, out, done) {
    const b = this.viewEl ? this.viewEl.querySelector('[data-cur]') : null, fin = () => { if (done) done(); };
    if (!b || !r || this.rm() || !b.animate) { fin(); return; }
    const a = { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px', borderRadius: '12px' }, z = { left: b.style.left, top: b.style.top, width: b.style.width, height: b.style.height, borderRadius: '6px' };
    b.animate(out ? [z, a] : [a, z], { duration: out ? 250 : 380, easing: 'cubic-bezier(.2,.9,.25,1)', fill: out ? 'forwards' : 'none' });
    if (out) { const bg = this.viewEl.querySelector('[data-vbg]'); if (bg && bg.animate) bg.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 240, fill: 'forwards' }); this.wait('vclose', 245, fin); }
  }
  open(ids, i, el, ev) { const from = el ? this.rectOf(el) : null; this.setState({ vw: { ids: ids, i: i, ev: ev }, bare: false, burst: 0, vplay: false, vt: 0, alert: null, vdir: 0, side: this.S().W > 900 && this.S().side }, () => { if (this.viewEl) this.viewEl.focus({ preventScroll: true }); this.grow(from, false); }); }
  closeView() {
    const s = this.S(); if (!s.vw) return; this.halt('vid'); const id = s.vw.ids[s.vw.i], done = () => this.setState({ vw: null, vplay: false, bare: false });
    const el = this.pgEl ? [...this.pgEl.querySelectorAll('[data-pid]')].find((x) => x.getAttribute('data-pid') === id) : null;
    if (el && !this.rm()) { const r = this.rectOf(el); if (r.y > -r.h * 0.6 && r.y < s.H) { this.setState({ bare: true }); this.grow(r, true, done); return; } }
    done();
  }
  goPhoto(d) { const s = this.S(); if (!s.vw) return; const n = s.vw.i + d; if (n < 0 || n >= s.vw.ids.length) return; this.halt('vid'); this.setState({ vw: Object.assign({}, s.vw, { i: n }), vdir: d, burst: 0, vplay: false, vt: 0 }); }

  renderVals() {
    const s = this.S(), v = super.renderVals(), I = this.IC(), set = (o) => this.setState(o), E = this.EVS(s), POS = this.POS(), ALT = this.ALT(), wide = s.W > 900, sc = s.screen, me = s.selfie;
    const num = (n) => Number(n).toLocaleString('en-IN'), pl = (n, a, b) => num(n) + ' ' + (n === 1 ? a : b || a + 's'), pct = (x) => Math.round(x * 100) / 100;
    const e = E[s.ev] || E.goa || E.zoya || Object.keys(E).map((k) => E[k])[0] || { chs: [], by: {}, people: [], favs: [], n: '', dates: '', all: 0 };
    const goa = E.goa, wd = E.wedding, dd = E.dadi, dw = E.diwali, picking = s.picking && (sc === 'event' || sc === 'you'), CW = s.W - (wide ? 56 : 32);
    const evOf = (id) => Object.keys(E).find((k) => this.find(E[k], id)) || 'goa';
    if (!this.setPg) {
      this.setPg = (x) => { this.pgEl = x; this.evEl = x; }; this.setBar = (x) => { this.barEl = x; }; this.setRl = (x) => { this.rlEl = x; };
      this.setOv = (x) => { if (x && this.ovEl !== x) x.focus({ preventScroll: true }); this.ovEl = x; };
    }
    const w = { setPg: this.setPg, setBar: this.setBar, setRl: this.setRl, setOv: this.setOv, wide: wide, small: !wide };
    const look = s.look || (this.props || {}).scheme || 'pop';

    // ----- shell -----
    const N = [['events', 'Events', I.prints], ['you', 'You', I.me], ['people', 'People', I.users], ['admin', 'Admin', I.lock]], root = ['you', 'people', 'admin', 'me', 'notifs'].indexOf(sc) >= 0 ? sc : 'events';
    w.nav = N.map((t) => ({ l: t[1], d: t[2], cls: 'tnb' + (root === t[0] ? ' on' : ''), cur: root === t[0] ? 'page' : 'false', go: () => this.nav(t[0]) }));
    w.addGo = () => { const id = sc === 'event' && E[s.ev] ? s.ev : goa ? 'goa' : 'wedding'; this.addTo(id, E); };
    w.homeGo = () => this.nav('events'); w.meGo = () => this.nav('me'); w.meRing = root === 'me' ? 'var(--p)' : 'transparent';
    w.isAdmin = sc === 'admin'; w.isMe = sc === 'me' || sc === 'notifs'; w.noBar = !picking;
    w.isEvents = sc === 'events';

    // ----- photo tiles -----
    const tog = (id) => { const x = Object.assign({}, this.S().sel); if (x[id]) delete x[id]; else x[id] = 1; this.lastSel = id; this.setState({ sel: x, picking: Object.keys(x).length > 0 || this.S().picking }); };
    const range = (ids, id) => { const a = ids.indexOf(this.lastSel), b = ids.indexOf(id); if (a < 0) { tog(id); return; } const x = Object.assign({}, this.S().sel); ids.slice(Math.min(a, b), Math.max(a, b) + 1).forEach((i) => { x[i] = 1; }); this.lastSel = id; this.setState({ sel: x, picking: true }); };
    const tile = (p, f, ids, ev, dl) => {
      const on = picking && !!s.sel[p.id], fav = !!s.fav[p.id], who = p.by === 'Riya' ? 'you' : p.by;
      return {
        key: p.id, id: p.id, f: pct(f), src: p.src, pos: p.pos, z: p.z, alt: p.alt, v: p.v || '', fav: fav, on: on, dev: p.n ? 'dev' : '', dl: (p.n ? dl : 0) + 'ms', cls: 'wt' + (on ? ' on' : '') + (picking ? ' pk' : ''), tk: on ? 'tick on' : 'tick', hc: fav ? 'hb on' : 'hb',
        lab: (p.v ? 'Video' : 'Photo') + ' by ' + who + (p.t ? ', ' + p.t : '') + '. ' + p.alt, tl: on ? 'Take out of your choice' : 'Choose this one', hl: fav ? 'Remove from favourites' : 'Add to favourites',
        tap: (x) => { if (this.lpd) { this.lpd = false; return; } if (picking) { if (x.shiftKey) range(ids, p.id); else tog(p.id); } else this.open(ids, ids.indexOf(p.id), x.currentTarget, ev); },
        down: (x) => { this.lpd = false; if (picking || x.pointerType === 'mouse') return; this.wait('lp', 450, () => { this.lpd = true; this.lastSel = p.id; this.setState({ picking: true, sel: { [p.id]: 1 } }); }); }, up: () => this.halt('lp'),
        tog: (x) => { if (x.shiftKey && picking) range(ids, p.id); else tog(p.id); }, heart: () => this.heart(p.id)
      };
    };

    // ----- events home -----
    const tue = goa ? goa.chs[3] : null, gIds = tue ? tue.ph.map((p) => p.id) : [];
    const spot = wide ? [['g3', 2, 13, 25, -8], ['g4', 45, 21, 25, 5], ['g2', 67.500, 6, 29, 8], ['g1', 20, 5, 30.500, -2]] : [['g3', 0, 14, 37, -9], ['g2', 61, 10, 37, 8], ['g1', 26, 8, 47, -2]];
    w.hp = spot.map((q, i) => { const p = tue && tue.ph.find((x) => x.id === q[0]); return p ? { id: p.id, src: p.src, pos: p.pos, alt: p.alt, lab: 'Open: ' + p.alt, x: q[1], y: q[2], w: q[3], r: q[4], dl: i * 110 + 'ms', dl2: 300 + i * 330 + 'ms', tap: (x) => this.open(gIds, gIds.indexOf(p.id), x.currentTarget, 'goa') } : null; }).filter(Boolean);
    w.days = [['Sat 23', 'sat'], ['Sun 24', 'sun'], ['Mon 25', 'mon'], ['Tue 26', 'tue'], ['Wed 27', ''], ['Thu 28', '']].map((d, i) => { const c = goa && d[1] ? goa.chs.find((x) => x.k === d[1]) : null; return { d: i === 3 ? 'Today' : d[0], t: c ? c.t : 'Still to come', n: c ? num(c.p + c.v) : '', o: c ? 1 : 0.72, bg: c ? (look === 'night' ? 'var(--p)' : 'var(--ht)') : 'var(--hk)', a: c ? c.t + ', ' + (c.p + c.v) + ' photos and videos' : d[0] + ', still to come', go: () => { this.nav('event', { ev: 'goa', filter: 'all' }); if (c) this.wait('jump', 60, () => this.jumpTo(c.k, false)); } }; });
    w.goaAdd = () => this.addTo('goa', E);
    w.albs = wd ? ['haldi', 'mehndi', 'sangeet', 'baraat', 'varmala'].map((k) => wd.chs.find((c) => c.k === k)).filter(Boolean).map((c) => ({ t: c.t, n: num(c.p + c.v), src: c.ph[c.k === 'baraat' ? 1 : 0].src, pos: c.ph[c.k === 'baraat' ? 1 : 0].pos, a: 'Open ' + c.t, go: () => this.nav('event', { ev: 'wedding', filter: 'a:' + c.k }) })) : [];
    w.wedAvs = wd ? ['Meera'].concat(wd.people.filter((n) => n !== 'Meera')).slice(0, 5).map((n) => this.av(n)) : [];
    w.wedL = wd ? wd.dates + ', ' + num(wd.p) + ' photos from 48 people' : ''; w.wedMe = wd && me ? "You're in " + wd.me : '';
    w.invL = 'Sunday, 8 November 2026. 212 photos so far.'; w.showDadi = !!dd;
    w.trioC = v.invited && v.hasZoya && dd ? '' : 'grid-template-columns: repeat(auto-fit,minmax(min(100%,340px),1fr))';
    w.dadiL = dd ? num(dd.p) + ' photos' + (me ? ", and you're in " + dd.me : '') : '';

    // ----- event page -----
    const f = s.filter, alb = f.indexOf('a:') === 0 ? f.slice(2) : '', cf = alb ? 'all' : f, newest = (s.sort[e.id] || e.sort) === 'new';
    let chs = e.chs.filter((c) => !alb || c.k === alb); if (newest) chs = chs.slice().reverse();
    const cnt = (c) => (cf === 'me' ? c.me : cf === 'maa' ? c.maa : cf === 'mine' ? c.mine : cf === 'fav' ? this.ALLPH(c).filter((p) => this.pass(p, 'fav', s)).length : c.p + c.v);
    const vis = chs.map((c) => { const all = this.ALLPH(c).filter((p) => this.pass(p, cf, s)), open = !!s.expand[e.id + c.k] || cf === 'fav' || !!alb; let list = open ? all : c.ph.filter((p) => this.pass(p, cf, s)); if (list.length < 3) list = all.slice(0, 5); return { c: c, list: list, all: all, n: cnt(c), open: open }; }).filter((x) => x.n > 0 && x.list.length);
    const evIds = [].concat(...vis.map((x) => x.list.map((p) => p.id))), PW = wide ? CW - (s.W > 1180 ? 240 : 200) : CW, TH = wide ? 292 : 196;
    let nn = 0;
    const evC = vis.map((x, i) => {
      const c = x.c, who = { me: ' of you', maa: ' of Maa', mine: ' from you', fav: ' you love' }[cf], line = cf === 'all' ? pl(c.p, 'photo') + (c.v ? ', ' + pl(c.v, 'video') : '') : num(x.n) + who, today = e.id === 'goa' && c.k === 'tue';
      return { key: c.k, k: c.k, t: c.t, line: (today ? 'Today' : c.d) + ' · ' + line, fresh: cf === 'all' && c.justNow ? c.justNow + ' just added by you' : cf === 'all' && c.fresh ? c.fresh + ' new since lunch' : '', rows: this.jrows(x.list, i % 3, PW, TH, (p, fl) => tile(p, fl, evIds, e.id, 100 + (nn++) * 150)), avs: cf === 'all' ? c.by.slice(0, 4).map((n) => this.av(n)) : null, top: c.top.replace(', ', ' added '), more: cf !== 'fav' && !alb && x.n > x.list.length && x.all.length > x.list.length ? 'Show all ' + num(x.n) : cf !== 'fav' && !alb && s.expand[e.id + c.k] ? 'Show fewer' : '', sample: x.open && x.n > x.list.length ? 'This preview has ' + x.list.length + ' of the ' + num(x.n) + '.' : '', toggle: () => this.merge('expand', { [e.id + c.k]: !s.expand[e.id + c.k] }) };
    });
    const chI = Math.min(s.chI, Math.max(0, vis.length - 1)), IH = 68;
    const fut = e.id === 'goa' && f === 'all' ? [['27', 'Wed 27'], ['28', 'Thu 28']] : [];
    const rows = vis.map((x, i) => ({ key: x.c.k, img: x.list[0].src, pos: x.list[0].pos, t: x.c.t, s: (e.id === 'goa' ? (x.c.k === 'tue' ? 'Today' : x.c.d.slice(0, 6)) + ', ' : '') + num(x.n), fg: i === chI ? 'var(--pt)' : 'var(--ink)', sf: i === chI ? 'var(--pt)' : 'var(--sub)', a: 'Go to ' + x.c.t, on: i === chI, fgn: i === chI ? 'var(--pk)' : 'var(--sub)', chip: i === chI ? 'chip on' : 'chip', go: () => { if (this.rlm) return; this.jumpTo(x.c.k, true); set({ chI: i }); } }));
    const rlAt = (x) => { const r = this.rlEl.getBoundingClientRect(); return Math.max(0, Math.min(vis.length - 1, Math.floor((x.clientY - r.top) / (r.height / vis.length)))); };
    const contrib = Object.keys(e.by).filter((n) => e.by[n] > 0).sort((a, b) => e.by[b] - e.by[a]).slice(0, 6), mx = e.by[contrib[0]] || 1;
    const filters = v.ev.filters.map((x) => Object.assign({}, x, { go: () => { x.go(); this.setState({ chI: 0 }, () => this.toBar()); } }));
    const eSide = v.ev || {}; w.evhC = 'evh in1' + (eSide.findMe || eSide.inIt || eSide.recap || eSide.lookingMe ? '' : ' two');
    w.ev = {
      past: !v.ev.live,      chs: evC, rail: rows, railOn: rows.length > 1, hy: chI * IH, fut: fut.map((x) => ({ n: x[0], t: 'Still to come', s: x[1] })), who: contrib.map((n) => Object.assign(this.av(n), { n: n === 'Riya' ? 'You' : n, v: num(e.by[n]), w: Math.round(e.by[n] / mx * 100) + '%' })), railT: e.albums ? 'Albums' : 'Days', filters: filters, fcls: filters.length > 8 ? 'fl fade' : 'fl', comp: s.comp && wide, cover: v.ev.cover,
      minis: v.ev.minis.map((p, i) => Object.assign({}, p, { x: (e.id === 'wedding' ? [6, 34, 62] : [0, 28, 57])[i], y: (e.id === 'wedding' ? [12, 4, 14] : [20, 7, 22])[i], w: e.id === 'wedding' ? 31 : 43, r: [-8, 2, 9][i], dl: i * 90 + 'ms', dl2: 200 + i * 200 + 'ms' })), only: ['me', 'maa', 'mine', 'fav'].indexOf(f) >= 0 ? { me: 'Just the ones you are in', maa: 'Just the ones Maa is in', mine: 'Just the ones you added', fav: 'Your favourites. Nobody else sees this list.' }[f] : ''
    };
    w.rd = (x) => { this.rdg = { y: x.clientY, m: false }; }; w.rm = (x) => { const g = this.rdg; if (!g || !x.buttons) { this.rdg = null; return; } if (!g.m && Math.abs(x.clientY - g.y) < 9) return; g.m = true; this.rlm = true; const i = rlAt(x); if (i !== this.S().chI) { this.jumpTo(vis[i].c.k, false); set({ chI: i }); } }; w.ru = () => { this.rdg = null; this.wait('rlm', 40, () => { this.rlm = false; }); };
    w.onPg = (x) => {
      this.halt('lp'); if (sc !== 'event') return; const el = x.currentTarget, st = this.S(), o = {}, comp = !!this.barEl && el.scrollTop > this.barEl.offsetTop - 4 && el.scrollTop > 200; if (comp !== st.comp) o.comp = comp;
      if (Date.now() - (this.jT || 0) > 750) { const q = this.scale(), t = el.getBoundingClientRect().top; let i = 0; [...el.querySelectorAll('[data-ch]')].forEach((c, j) => { if ((c.getBoundingClientRect().top - t) / q.k < 340) i = j; }); if (el.scrollTop + el.clientHeight > el.scrollHeight - 8) i = Math.max(0, vis.length - 1); if (i !== st.chI) o.chI = i; }
      if (Object.keys(o).length) set(o);
    };
    w.steps = v.ev.steps; w.blanks = [{ x: 8, y: 12, r: -9, l: '' }, { x: 63, y: 9, r: 8, l: '' }, { x: 33, y: 5, r: -2, l: 'The first photo goes here' }];

    // ----- choosing -----
    const ids = sc === 'you' ? [] : evIds;
    w.selActs = v.selActs.map((a) => Object.assign({}, a, { l: a.l === 'Save to phone' ? 'Save as zip' : a.l }));

    // ----- you -----
    const who = v.whoRow.find((x) => x.on), wId = who && s.fam.some((x) => x.id === s.who) ? s.who : 'riya', fk = wId === 'riya' ? 'me' : wId === 'maa' ? 'maa' : '';
    const myE = [goa, wd, dd, dw].filter(Boolean).map((q) => ({ e: q, n: fk ? q[fk] : 0 })).filter((x) => x.n > 0), YW = wide ? CW - 324 : CW;
    const take = (q) => [].concat(...q.chs.slice().reverse().map((c) => { const a = (fk === 'maa' ? this.ALLPH(c) : c.ph).filter((p) => this.pass(p, fk, s)); return a.length ? a : this.ALLPH(c).filter((p) => this.pass(p, fk, s)).slice(0, 1); }));
    const fr = wId === 'riya' && tue && s.youBy === 'event' && !picking ? tue.ph.filter((p) => p.me && !s.del[p.id]).slice(0, 4) : [], frI = fr.map((p) => p.id);
    const yl = myE.map((x) => ({ x: x, list: take(x.e).filter((p) => frI.indexOf(p.id) < 0).slice(0, s.youBy === 'event' ? 8 : 99) })), yIds = [].concat(...yl.map((y) => y.list.map((p) => p.id)));
    const still = (p) => Object.assign({}, p, { n: 0 });
    const fresh = fr.length ? this.jrows(fr, 2, YW, wide ? 330 : 220, (p, fl) => tile(Object.assign({}, p, { n: 1 }), fl, frI, 'goa', 200 + frI.indexOf(p.id) * 330)) : null;
    w.you = {
      fresh: fresh, secs: (s.youBy === 'event' ? yl.map((y, i) => ({ t: y.x.e.n, s: y.x.e.dates, n: num(y.x.n), go: () => this.nav('event', { ev: y.x.e.id, filter: fk }), rows: this.jrows(y.list.map(still), i, YW, wide ? 270 : 180, (p, fl) => tile(p, fl, yIds, y.x.e.id, 0)) })) : [{ t: '', s: '', n: '', go: () => { }, rows: this.jrows([].concat(...yl.map((y) => y.list)).map(still), 1, YW, wide ? 250 : 170, (p, fl) => tile(p, fl, yIds, evOf(p.id), 0)) }]).filter((q) => q.rows.length),
      where: myE.map((x) => ({ n: x.e.n, v: num(x.n), w: Math.round(x.n / Math.max(1, ...myE.map((q) => q.n)) * 100) + '%', go: () => this.nav('event', { ev: x.e.id, filter: fk }) })), src: who ? who.src : '', ini: who ? who.ini : '', pos: wId === 'riya' ? '60% 42%' : '50% 24%', z: wId === 'riya' ? 1.4 : 1.1, h: wId === 'riya' ? 'Photos of you' : 'Photos of ' + (who ? who.l : ''), memory: v.you.memory
    };
    const allIds = () => { const o = {}; (sc === 'you' ? yIds : evIds).forEach((i) => { o[i] = 1; }); set({ sel: o, picking: true }); }; w.selAll = allIds;

    // ----- people -----
    const facesOf = (k) => [goa, wd, dd].filter(Boolean).reduce((a, q) => a.concat(q.chs.slice().reverse().reduce((b, c) => b.concat(this.ALLPH(c).filter((p) => p[k] && !s.del[p.id] && p.id.indexOf('~') < 0 && p.z < 1.7)), [])), []);
    const strip = (k, n) => { const l = facesOf(k).slice(0, n).map(still), li = l.map((p) => p.id); return this.jrows(l, 0, CW, wide ? 210 : 170, (p, fl) => tile(p, fl, li, evOf(p.id), 0)).slice(0, 1); };
    w.meStrip = me && sc === 'people' ? strip('me', wide ? 7 : 2) : []; w.hasStrip = w.meStrip.length > 0; w.youGo = () => this.nav('you', { who: 'riya' });
    w.selfFile = () => { this.startSelfie('riya', { file: true }); };
    w.fam = v.famRows.map((x, i) => Object.assign({}, x, { file: () => this.startSelfie(s.fam[i].id, { file: true }) }));

    // ----- adding -----
    const G = this.GAL(), ch = G.filter((g) => s.pick[g.i]), upE = E[s.upEv] || goa || e, isD = (g) => g.dup && upE === goa, dupN = ch.filter(isD).length, sent = s.dups ? ch : ch.filter((g) => !isD(g)), room = upE && !upE.own ? 300 - (upE.by.Riya || 0) : 0;
    const drop = () => { const x = {}; G.forEach((g) => { x[g.i] = true; }); set({ pick: x, over: false, dups: false }); };
    w.ad = {
      gc: 'adg in1' + (ch.length ? '' : ' fillh'), cv: upE.coverP ? upE.coverP.src : 'img/shack.jpg', cvp: upE.coverP ? upE.coverP.pos : POS.shack, cvl: upE.p ? 'Yours join the ' + num(upE.p) + ' already in ' + upE.n : 'Yours will be the first in ' + (upE.n || ''),
      over: s.over, bd: s.over ? 'var(--p)' : 'var(--line)', bg: s.over ? 'var(--soft)' : 'var(--card)', z: s.over ? 'scale(1.012)' : 'none', t: s.over ? 'Let go to add them' : 'Drop photos and videos here', enter: (x) => { if (x.preventDefault) x.preventDefault(); if (!this.S().over) set({ over: true }); }, leave: () => set({ over: false }), drop: (x) => { if (x.preventDefault) x.preventDefault(); drop(); }, pick: drop,
      has: ch.length > 0, empty: !ch.length, l: pl(ch.length, 'file') + ' chosen', tiles: ch.map((g) => ({ key: 'c' + g.i, src: g.src, pos: g.pos, z: g.z, v: g.v, o: isD(g) && !s.dups ? 0.4 : 1, dup: isD(g) ? 'Already here' : '', a: 'Take out file ' + (g.i + 1), x: () => { const q = Object.assign({}, this.S().pick); delete q[g.i]; set({ pick: q }); } })), clear: () => set({ pick: {} }),
      dup: dupN > 0, dupT: dupN + (dupN === 1 ? ' is' : ' are') + ' already in ' + (upE.n || ''), dupS: s.dups ? 'They will be added again.' : 'Same name, size and date. We skip them.', dupB: s.dups ? 'Skip them' : 'Add them anyway', dupGo: () => set({ dups: !s.dups }),
      goL: sent.length ? 'Add ' + pl(sent.length, 'file') : 'Nothing new to add', goC: 'btn' + (sent.length ? '' : ' off'), go: () => { if (!sent.length) { this.say('These are all here already'); return; } if (room && sent.length > room) { this.say('You can add ' + room + ' more here. Take some out'); return; } if (this.pgEl) this.pgEl.scrollTop = 0; this.beginUp(sent); }, hint: 'They go to ' + (upE.own ? 'your ' + (upE.store === 'mega' ? 'MEGA' : 'Google Drive') : (upE.host || 'the host') + "'s storage") + ' at full size.',
      evs: [goa, E.zoya, wd, dd, dw].concat(s.made.map((m) => E[m.id])).filter(Boolean).map((q) => ({ n: q.n, s: q.canAdd ? (q.state === 'live' ? 'Happening now' : q.dates) : 'Needs a place for photos', img: q.coverP ? q.coverP.src : '', pos: q.coverP ? q.coverP.pos : '', no: !q.coverP, on: s.upEv === q.id, bc: s.upEv === q.id ? 'var(--p)' : 'var(--line)', go: () => { if (q.canAdd) set({ upEv: q.id, upAlb: '' }); else this.sheet('store', { ev: q.id, back: 'up' }); } }))
    };
    const u = s.up || { list: [], t: 0, ev: 'goa', fin: false }, uN = u.list.length, FW = wide ? 280 : 168, mid = Math.max(0, Math.min(Math.max(0, uN - 1), u.fin ? uN - 1.6 : u.t / 2 - 3)), span = Math.ceil(s.W / FW / 2) + 1, eU = E[u.ev] || {}, safe = eU.own ? (eU.store === 'mega' ? 'Safe in MEGA' : 'Safe in Drive') : 'Safe with ' + (eU.host || 'the host');
    const FR = []; for (let i = Math.max(0, Math.floor(mid) - span * (u.fin ? 2 : 1)); i < Math.min(uN, Math.floor(mid) + span + 1); i++) {
      const g = u.list[i], a = u.fin ? 99 : u.t - i * 2, ff = (u.fail || {})[i], bad = !!ff && ff.st !== 'ok' && a >= 5, st = a < 0 ? 0 : a < 4 ? 1 : a < 7 ? 2 : a < 10 ? 3 : 4;
      FR.push({ key: 'f' + i, x: i * FW, w: FW - 12, src: g.src, pos: g.pos, z: g.z, bad: bad, fl: bad ? 'saturate(.1) brightness(.6)' : ['saturate(0) brightness(1.5) contrast(.45) opacity(.45)', 'saturate(.1) brightness(1.45) contrast(.55)', 'saturate(.45) brightness(1.2) contrast(.8)', 'saturate(.75) brightness(1.08) contrast(.92)', 'none'][st], look: st === 3 && !g.v && !bad, ok: st === 4 && !bad, l: bad ? "Didn't go" : g.v && st >= 3 ? 'Done' : ['Next up', 'Sending', safe, 'Looking for faces', 'Done'][st], c: bad ? '#FFB3C6' : st === 4 ? '#8FE3B8' : st === 0 ? '#C9AEB6' : '#FFFFFF', me: st === 4 && !bad && g.me && me ? "You're in it" : '' });
    }
    const nF = Object.keys(u.fail || {}).filter((i) => ['no', 'go'].indexOf(u.fail[i].st) >= 0).length;
    w.up = { failT: nF > 1 ? 'These need another go' : nF ? 'This one needs another go' : 'All sorted', frames: FR, x: Math.round(u.fin && uN * FW > s.W ? s.W - (wide ? 16 : 4) - uN * FW : s.W / 2 - FW / 2 - mid * FW), fh: wide ? 310 : 180, tk: [['Sending', 'On its way from this computer'], [safe, 'The full-size file is in the folder'], ['Looking for faces', 'So people find themselves'], ['Done', 'Everyone can see it']].map((x, i) => ({ t: x[0], s: x[1], n: i + 1 })) };

    // ----- settings, me -----
    w.setBack = () => this.back(); w.evGo = () => this.nav('event', { stack: ['events'] });
    const nk = v.nRows; w.nt = nk.map((n) => n);
    w.rows = [{ l: 'Your account', s: 'The same sign-in as SpendLog and Trippin. Change your password there.', d: I.user, go: () => this.say('Opens your sign-in page') }, { l: 'Get the phone app', s: 'Adds photos in the background and tells you when you are in new ones.', d: I.phone, go: () => this.say('Downloading the Android app') }];
    w.nPrev = v.nPrev; w.addAcc = () => this.sheet('mega', {});

    const seenF = {}, cl = sc === 'settings' && e.own && e.chs.length ? [].concat(...e.chs.map((c) => c.ph)).filter((p) => !p.v && p.z === 1 && !s.del[p.id] && !seenF[p.f] && (seenF[p.f] = 1)) : [];
    const curS = e.coverP ? e.coverP.src : ''; cl.sort((a, b) => (b.src === curS) - (a.src === curS));
    w.memC = e.own ? 'col' : 'col mw';
    w.covs = cl.length > 1 ? cl.slice(0, 8).map((p) => { const on = p.src === curS; return { src: p.src, pos: p.pos, on: on, b: on ? '4px' : '0', a: 'Use as cover: ' + p.alt, go: () => { this.merge('cov', { [e.id]: p.id }); this.say('This is the cover now'); } }; }) : null;
    // ----- admin -----
    const A = s.ad, setA = (k, x) => set({ ad: Object.assign({}, A, { [k]: x }), adS: Object.assign({}, s.adS, { [{ url: 'f', key: 'f', head: 'f', secs: 'f', strict: 'f', gid: 'g', gsec: 'g' }[k] || 'm']: 1 }) });
    const tf = (k) => ({ v: A[k], on: (x) => setA(k, x.target.value) }), sec = (k, n) => { const o = !!s.adShow[k]; return { v: A[k], on: (x) => setA(k, x.target.value), type: o ? 'text' : 'password', l: o ? 'Hide password' : 'Show password', d: o ? I.eyeoff : I.eye, go: () => this.merge('adShow', { [k]: !o }) }; };
    const sv = (k) => ({ c: 'btn grow' + (s.adS[k] ? '' : ' off'), l: s.adS[k] ? 'Save changes' : 'Saved', go: () => { if (!s.adS[k]) { this.say('Nothing to save yet'); return; } this.merge('adS', { [k]: 0 }); this.say('Saved. It works from now on'); } });
    const st = A.strict / 100;
    w.adm = {
      cnt: [['People', 212, 'who signed in'], ['Events', 38, '4 happening now'], ['Photos and videos', 18420, '1,102 this week'], ['Faces found', 61207, 'across all photos'], ['Storage accounts', 29, '24 Drive, 5 MEGA'], ['Did not go through', s.adR ? 0 : 3, s.adR ? 'All fine' : 'Try them again']].map((x, i) => ({ l: x[0], n: num(x[1]), s: x[2], c: i === 5 && !s.adR ? 'var(--bad)' : 'var(--ink)', bt: i === 5 && !s.adR, pt: !(i === 5 && !s.adR), go: () => { set({ adR: true }); this.say('Trying 3 photos again'); } })),
      url: tf('url'), key: sec('key'), head: tf('head'), secs: tf('secs'), strict: { v: A.strict, on: (x) => setA('strict', +x.target.value) }, strictL: st < 0.42 ? 'Finds more, some may be wrong' : st < 0.6 ? 'Balanced' : 'Very sure, may miss some', im: [['me-laugh', 70], ['me-petals', 62], ['me-jalebi', 52], ['me-group', 42], ['me-fort', 34]].map((x) => ({ src: 'img/' + x[0] + '.jpg', pos: POS[x[0]], o: A.strict <= x[1] ? 1 : 0.22 })), test: () => { set({ adT: 'wait' }); this.wait('adt', 1300, () => this.setState({ adT: 'ok' })); }, testL: s.adT === 'wait' ? 'Testing' : 'Test it', testOk: s.adT === 'ok',
      gid: tf('gid'), gsec: sec('gsec'), copy: () => this.say('Return address copied'), host: tf('host'), port: tf('port'), user: tf('user'), pass: sec('pass'), from: tf('from'), tls: { on: A.tls, sw: A.tls ? 'sw on' : 'sw', go: () => setA('tls', !A.tls) }, mailT: () => this.say('Test email sent to riya.s@example.com'), f: sv('f'), g: sv('g'), m: sv('m')
    };

    // ----- viewer -----
    const V = s.vw, vE = V ? E[evOf(V.ids[V.i])] || e : e, vp = V ? this.find(vE, V.ids[V.i]) : null, bx = vp ? this.vbox(vp) : { x: 0, y: 0, w: 0, h: 0, sw: s.W };
    const key = (x) => { const k = x.key; if (x.target && /INPUT/.test(x.target.tagName)) return; if (k === 'ArrowRight') this.goPhoto(1); else if (k === 'ArrowLeft') this.goPhoto(-1); else if (k === 'Escape') this.closeView(); else return; if (x.preventDefault) x.preventDefault(); };
    w.vw = {
      key: key, k: vp ? [{ key: vp.id, src: vp.src, alt: vp.alt, pos: vp.z > 1 ? vp.pos : '50% 50%', z: vp.z, vid: vp.v || '', x: bx.x, y: bx.y, w: bx.w, h: bx.h, an: s.vdir > 0 ? 'vin1 .26s cubic-bezier(.2,.9,.3,1)' : s.vdir < 0 ? 'vin2 .26s cubic-bezier(.2,.9,.3,1)' : 'none' }] : [], sw: bx.sw, ay: Math.round(s.H / 2 - 48), ar: s.W - bx.sw + 22, side: s.side, tog: () => set({ side: !s.side }), fx: Math.round(bx.sw / 2 - 31 - (V ? V.i : 0) * 62), pos: V ? V.i + 1 + ' of ' + V.ids.length : '', strip: v.vw.strip,
      canCov: !!vp && vE.own && !vp.v, isCov: !!vp && s.cov[vE.id] === vp.id, covL: vp && s.cov[vE.id] === vp.id ? 'This is the cover' : 'Use as the event cover', cov: () => { const was = s.cov[vE.id]; this.merge('cov', { [vE.id]: vp.id }); this.say('This is the cover now', () => { this.merge('cov', { [vE.id]: was }); set({ toast: null }); }); }, canDel: !!vp && (vE.own || vp.by === 'Riya'), del: () => this.askDelete([vp.id], vE), evGo: () => { this.setState({ vw: null }); this.nav('event', { ev: vE.id, filter: 'all', stack: ['events'] }); }, wO: V && V.i > 0 ? 1 : 0.3, nO: V && V.i < V.ids.length - 1 ? 1 : 0.3,
      down: (x) => { this.sw = { x: x.clientX, y: x.clientY }; }, up: (x) => { const g = this.sw; this.sw = null; if (!g) return; const dx = x.clientX - g.x, dy = x.clientY - g.y; if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) this.goPhoto(dx < 0 ? 1 : -1); else if (dy > 110) this.closeView(); }
    };

    // ----- drawers -----
    const sk = s.sheet; w.shC = 'shw' + (s.shOut ? ' out' : ''); w.shK = sk === 'ask' ? 'dlg' : 'drw'; w.shKey = (x) => { if (x.key === 'Escape') this.shut(); };
    w.codeL = s.codeC ? 'Copied' : 'Copy code'; w.copyCode = () => { set({ codeC: true }); this.wait('cc', 2200, () => this.setState({ codeC: false })); };

    // ----- found you -----
    const F = s.sf, self = !F || F.who === 'riya', tot = F ? this.sfTotal(F) : 0;
    if (F) {
      const L = (self ? [['me-laugh', 1.25], ['me-dance', 0.95], ['me-petals', 1], ['me-bride', 1.05], ['me-jalebi', 0.95], ['me-garland', 1.1], ['me-group', 1.4], ['me-laugh', 1, 1.6], ['me-dance', 0.85, 1.5], ['me-bride', 1, 1.5, '26% 36%'], ['me-petals', 1.1, 1.5], ['me-garland', 0.9, 1.6]] : [['me-garland', 1.2], ['me-group', 1.4], ['me-garland', 1, 1.7, '78% 24%'], ['me-group', 0.9, 1.8, '80% 48%'], ['me-garland', 1.1, 1.35, '70% 45%']]).map((q) => ({ f: q[0], ar: q[1], z: q[2] || 1, pos: q[3] || POS[q[0]] }));
      const grid = F.ph === 'grid', x0 = wide ? Math.round(s.W * 0.36) : 16, y0 = wide ? 40 : 150, rw = s.W - x0 - (wide ? 40 : 16), rh = s.H - y0 - (wide ? 40 : 158), BX = this.boxes(L, rw, rh), pw = wide ? Math.min(290, rw * 0.32) : 168, ph = pw / 0.84;
      const PP = [[0.04, 0.05, -9], [0.62, 0.02, 7], [0.33, 0.1, -3], [0.02, 0.55, 8], [0.66, 0.52, -7], [0.34, 0.6, 5], [0.17, 0.3, 10], [0.5, 0.3, -6], [0.1, 0.62, -5], [0.52, 0.62, 9], [0.28, 0.02, 12], [0.44, 0.36, 2]], n = grid ? L.length : Math.ceil(F.n / Math.max(1, tot) * L.length);
      w.pr = L.slice(0, n).map((q, i) => { const p = PP[i], b = BX[i]; return { key: 'p' + i, src: 'img/' + q.f + '.jpg', alt: ALT[q.f], pos: q.pos, z: q.z, x: x0 + Math.round(grid ? b[0] : p[0] * (rw - pw) / 0.68), y: y0 + Math.round(grid ? b[1] : p[1] * (rh - ph) / 0.64), w: Math.round(grid ? b[2] : pw), h: Math.round(grid ? b[3] : ph), r: grid ? 0 : p[2], pad: grid ? '0px' : '10px 10px 30px', rad: grid ? '12px' : '8px', ir: grid ? '12px' : '4px', sh: grid ? 'none' : '0 12px 30px rgba(38,9,15,.32)', td: grid ? i * 35 + 'ms' : '0ms' }; });
    } else w.pr = [];
    w.sfFile = !!(F && F.file); w.sfT = F && F.file ? (self ? 'Use a photo you have' : v.sf.t) : v.sf.t; w.sfB1 = F && F.file ? 'Use this photo' : 'Take the photo'; w.sfB2 = F && F.file ? 'Use the camera instead' : 'Choose a photo file'; w.sfSw = () => set({ sf: Object.assign({}, F, { file: !(F && F.file) }) }); w.sfKey = (x) => { if (x.key === 'Escape') v.sf.close(); };

    w.str = v.sf.str.concat(v.sf.str.map((q) => Object.assign({}, q)));
    // ----- recap -----
    const ri = s.rec, hr = v.rc.hrs, hm = Math.max(1, ...hr.map((h) => h.h)); const P = (a) => a.map((q, i) => ({ key: 'k' + i + q[0], src: 'img/' + q[0] + '.jpg', pos: POS[q[0]], x: q[1], y: q[2], w: q[3], r: q[4], dl: i * 90 + 'ms', dl2: 150 + i * 150 + 'ms' }));
    w.rc = {
      key: (x) => { if (x.key === 'ArrowRight') this.goRec(ri + 1); else if (x.key === 'ArrowLeft') this.goRec(ri - 1); else if (x.key === 'Escape') v.rc.close(); }, wall: P([['haldi', 2, 2, 27, -7], ['baraat', 36, 0, 27, 4], ['varmala', 70, 3, 28, 8], ['mehndi', 5, 34, 26, 6], ['sangeet', 37, 31, 28, -5], ['me-bride', 70, 36, 27, -8], ['dinner', 18, 63, 27, 5], ['me-group', 54, 64, 28, -4]]), pile: P([['me-petals', 3, 6, 34, -9], ['me-dance', 62, 3, 34, 8], ['me-group', 6, 46, 34, 7], ['me-bride', 60, 47, 34, -7], ['me-garland', 33, 50, 34, 3], ['me-jalebi', 32, 1, 34, -2], ['me-laugh', 31, 25, 37, 4]]),
      hrs: hr.map((h) => Object.assign({}, h, { p: Math.round(h.h / hm * 100) + '%' })), pod: v.rc.pod.map((p) => Object.assign({}, p, this.av(p.n), { n: p.n, p: Math.round(p.v / 214 * 84 + 12) + '%' })), pB: ri > 0, nB: ri < 5, prev: () => this.goRec(ri - 1), next: () => this.goRec(ri + 1)
    };
    w.wel = P([['me-petals', 0, 7, 34, -9], ['me-boat', 64, 6, 34, 9], ['sangeet', 4, 50, 34, 6], ['me-garland', 64, 52, 34, -8], ['jump', 33, 54, 34, -4], ['gang', 30, 6, 39, 3]]);
    w.neBack = () => { set({ ne: null }); this.back(); }; w.jnBack = () => { set({ jPh: 'ask', jErr: '', code: '' }); this.back(); };
    const ok = v.ne.name.trim().length > 1; w.neGo = () => { if (!ok) { this.say('Give it a name first'); return; } this.setState({ ne: Object.assign({ name: '', kind: 'Trip', a: '', b: '', m: 1, store: '' }, s.ne || {}, { step: 3 }) }, () => { super.renderVals().ne.go(); this.top0(); }); }; w.neC = 'btn' + (ok ? '' : ' off'); w.neL = s.ne && s.ne.store ? 'Create event' : 'Create it, pick storage later';
    w.jn = () => { v.jn.join(); this.top0(); }; w.jnR = () => { v.acceptInv(); this.top0(); }; w.meH = sc === 'me' || sc === 'notifs';
    w.pill = !!s.up && (!s.up.fin || Object.keys(s.up.fail || {}).some((i) => s.up.fail[i].st === 'no' && s.up.fail[i].r !== 'big')) && sc !== 'add' && !V && ri < 0 && !s.sf && !picking; w.tb = wide ? 24 : picking ? 100 : 88;
    return Object.assign(v, { rootCls: v.rootCls + ' web', w: w });
  }
  addTo(id, E) { const x = E[id], s = this.S(); if (s.up && !s.up.fin) { this.nav('add'); return; } if (x && !x.canAdd) { this.sheet('store', { ev: id }); return; } this.nav('add', { upEv: id, upAlb: '', pick: {}, up: null, dups: false }); }
  toBar() { const p = this.pgEl, b = this.barEl; if (p && b && p.scrollTop > this.barTop()) p.scrollTop = this.barTop(); }
  barTop() { const h = this.pgEl ? this.pgEl.querySelector('[data-evh]') : null; return h ? h.offsetTop + h.offsetHeight + 6 : 0; }
  jumpTo(k, smooth) {
    const p = this.pgEl; if (!p) return; const t = [...p.querySelectorAll('[data-ch]')].find((x) => x.getAttribute('data-ch') === k); if (!t) return; const L = [...p.querySelectorAll('[data-ch]')]; this.setState({ chI: L.indexOf(t) });
    const q = this.scale().k, y = p.scrollTop + (t.getBoundingClientRect().top - p.getBoundingClientRect().top) / q - (this.wide() ? 78 : 118); this.jT = Date.now(); p.scrollTo({ top: y, behavior: smooth && !this.rm() ? 'smooth' : 'auto' });
  }
}
