class Component extends DCLogic {
  IC() { return /*ICONS*/; }
  D() {
    return {
      look: '', logo: 'B', screen: 'events', stack: [], ev: 'goa', filter: 'all', sort: { goa: 'new' }, expand: {}, compact: false, chI: 0,
      fav: { g1: 1, s2: 1, h1: 1, sg5: 1 }, del: {}, sel: {}, picking: false, vw: null, bare: false, burst: 0, vplay: false, vt: 0,
      sheet: '', sx: {}, shOut: false, toast: null, alert: null, alerted: false,
      selfie: true, who: 'riya', youBy: 'event', fam: [{ id: 'maa', n: 'Maa', r: 'Mother', src: 'maa', has: true }], sf: null, name: 'Riya Sharma',
      joined: false, invite: true, left: {}, gone: {}, made: [], store: { goa: 'drive', dadi: 'drive', wedding: 'host', diwali: 'host' }, acc: { drive: true, mega: false },
      cov: {}, names: {}, sw: {}, lim: {}, limF: { goa: 300 }, roles: { goaAarav: 'Co-host' }, kicked: {}, albs: {},
      pick: {}, gAlb: 'Recents', upEv: 'goa', upAlb: '', up: null, added: {}, shareN: 24, wifi: false, rec: -1, recN: 0, recHold: false,
      nt: { me: true, add: true, join: true, inv: true, trip: true, recap: true, year: true, fav: true, full: true, up: false }, nSee: 'me', nFlip: 0,
      ne: null, code: '', jErr: '', jPh: 'ask', mail: '', mailRole: 'Guest', mailErr: '', copied: false, typed: '', nmV: '', nmRel: '',
      soFold: 'new', soLink: '', soPick: '', mgMail: '', mgPw: '', mgShow: false, upd: 0
    };
  }
  S() { return Object.assign(this.D(), this.state || {}); }
  rm() { return typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches; }
  componentDidMount() { this.wait('alert', 6500, () => { const s = this.S(); if (!s.alerted && s.screen === 'events' && !s.sheet && !s.vw && !s.sf && s.rec < 0) this.ring('me'); }); }
  componentWillUnmount() { const T = this.TM || {}; Object.keys(T).forEach((k) => { clearTimeout(T[k]); clearInterval(T[k]); }); }
  wait(k, ms, fn) { this.TM = this.TM || {}; clearTimeout(this.TM[k]); clearInterval(this.TM[k]); this.TM[k] = setTimeout(fn, ms); }
  every(k, ms, fn) { this.TM = this.TM || {}; clearTimeout(this.TM[k]); clearInterval(this.TM[k]); this.TM[k] = setInterval(fn, ms); }
  halt(k) { if (this.TM) { clearTimeout(this.TM[k]); clearInterval(this.TM[k]); } }
  merge(key, o) { const s = this.S(), n = {}; n[key] = Object.assign({}, s[key], o); this.setState(n); }
  say(m, undo) { this.setState({ toast: { m: m, undo: undo || null } }); this.wait('toast', undo ? 5200 : 2800, () => this.setState({ toast: null })); }
  nav(to, extra) {
    const s = this.S(); this.halt('lp'); this.chips();
    const root = ['events', 'you', 'people', 'me'].indexOf(to) >= 0;
    this.setState(Object.assign({ screen: to, stack: root ? [] : (s.screen === to ? s.stack : s.stack.concat([s.screen])), picking: false, sel: {}, compact: false, chI: 0, sheet: '', alert: null }, extra || {}));
  }
  // bring the chosen chip into view in every sideways row
  chips() { this.wait('chips', 90, () => { if (!this.rootEl) return; this.rootEl.querySelectorAll('.xs .chip.on').forEach((b) => { const r = b.parentElement, x = b.offsetLeft - r.offsetLeft; if (x < r.scrollLeft + 12 || x + b.offsetWidth > r.scrollLeft + r.clientWidth - 12) r.scrollTo({ left: Math.max(0, x - (r.clientWidth - b.offsetWidth) / 2), behavior: this.rm() ? 'auto' : 'smooth' }); }); }); }
  back() { const s = this.S(), st = s.stack.slice(); let to = st.pop() || 'events'; this.setState({ stack: st, screen: to, picking: false, sel: {}, compact: false, chI: 0, sheet: '' }); }
  sheet(k, x) { this.halt('sheet'); this.setState({ sheet: k, sx: x || {}, shOut: false }); }
  shut() { if (!this.S().sheet) return; this.setState({ shOut: true }); this.wait('sheet', this.rm() ? 0 : 170, () => this.setState({ sheet: '', shOut: false, sx: {} })); }
  ring(k) { this.setState({ alert: k, alerted: true }); this.wait('ring', 6000, () => this.setState({ alert: null })); }

  // ---------- photos ----------
  POS() {
    return { jump: '50% 62%', gang: '50% 42%', shack: '50% 60%', 'me-cafe': '50% 32%', 'me-boat': '48% 32%', 'me-agonda': '58% 38%', 'me-fort': '58% 72%', 'me-bride': '50% 38%', 'me-dance': '52% 34%', 'me-laugh': '50% 32%', 'me-jalebi': '45% 32%', 'me-petals': '50% 38%', 'me-garland': '50% 32%', 'me-group': '46% 58%', 'me-dadi': '50% 30%', haldi: '50% 42%', mehndi: '50% 48%', baraat: '48% 45%', varmala: '50% 62%', dadi: '55% 32%', sparklers: '48% 62%', dinner: '50% 62%', scooter: '52% 68%', lunch: '50% 55%', breakfast: '48% 65%', thali: '50% 52%', pomfret: '50% 50%', gate: '50% 50%', band: '50% 40%', sangeet: '50% 45%', sleepy: '35% 55%', sweets: '50% 60%' };
  }
  ALT() {
    return { jump: 'Three friends jumping on the beach at sunset', gang: 'The whole group squeezed into a selfie', shack: 'Two cane chairs looking out to sea at dusk', 'me-cafe': 'Riya laughing over pancakes and coffee', 'me-boat': 'Riya smiling in a wooden boat', 'me-agonda': 'Riya on the beach at sunset', 'me-fort': 'Riya walking along the fort wall by the sea', 'me-bride': 'Riya with the bride', 'me-dance': 'Riya dancing in an orange saree', 'me-laugh': 'Riya laughing in a green kurta', 'me-jalebi': 'Riya eating a very syrupy jalebi', 'me-petals': 'Riya throwing petals in the air', 'me-garland': 'Riya and Maa with marigold garlands', 'me-group': 'The family lined up on stage', 'me-dadi': 'Riya hugging Dadi', haldi: 'The bride laughing during haldi', mehndi: 'Hands covered in mehndi holding marigolds', baraat: 'The groom arriving on a horse with dancers', varmala: 'The couple with garlands at sunset', dadi: 'Dadi laughing with two grandchildren', sparklers: 'Guests holding up sparklers at night', dinner: 'A long dinner table under string lights', scooter: 'Two friends on a scooter under palm trees', lunch: 'Friends at lunch under a thatched roof', breakfast: 'A smoothie bowl, coffee and figs', thali: 'A fish thali on a banana leaf', pomfret: 'Fried fish with lime', gate: 'A mandap covered in marigolds', band: 'The band with drums in red', sangeet: 'Friends dancing at the sangeet', sleepy: 'A small child asleep on a sofa', sweets: 'Trays of sweets' };
  }
  ph(id, f, ar, by, t, x) {
    const isMe = f.indexOf('me-') === 0 || f === 'gang';
    return Object.assign({ id: id, f: f, src: 'img/' + f + '.jpg', ar: ar, by: by, t: t, pos: this.POS()[f] || '50% 50%', z: 1, alt: this.ALT()[f] || 'Photo', me: isMe, maa: f === 'me-garland' || f === 'me-group' }, x || {});
  }
  BASE() {
    if (this._base) return this._base;
    const p = (...a) => this.ph(...a), no = { me: false };
    const goa = {
      id: 'goa', n: 'Goa with the gang', kind: 'Trip', state: 'live', own: true, dates: '23–28 Jan 2027', cover: 'gang', people: ['Riya', 'Aarav', 'Meera', 'Kabir', 'Zoya'], pn: 5, trippin: true, sort: 'new', code: 'GOAG-2327',
      by: { Aarav: 47, Riya: 38, Zoya: 32, Meera: 21, Kabir: 16 },
      chs: [
        { k: 'sat', t: 'Palolem and Agonda', d: 'Sat 23 Jan', l: '23', s: 'Sat', p: 42, v: 2, me: 9, maa: 0, mine: 12, top: 'Aarav, 16', by: ['Aarav', 'Riya', 'Zoya'], ph: [
          p('s1', 'me-agonda', 1.32, 'Zoya', '6:31 pm'), p('s2', 'me-boat', 1.02, 'Aarav', '3:12 pm'), p('s3', 'breakfast', 0.8, 'Riya', '9:20 am'), p('s4', 'me-agonda', 0.86, 'Riya', '6:36 pm', { z: 2.3, pos: '3% 18%', me: false, alt: 'Palm trees against the sunset' }), p('s5', 'me-boat', 1.05, 'Meera', '3:20 pm', { z: 1.55, me: false, v: '0:21', alt: 'Riya laughing on the boat' }), p('s6', 'breakfast', 0.8, 'Zoya', '9:22 am', { z: 1.9, pos: '76% 34%', alt: 'A glass of coffee' })] },
        { k: 'sun', t: 'Benaulim', d: 'Sun 24 Jan', l: '24', s: 'Sun', p: 31, v: 1, me: 6, maa: 0, mine: 8, top: 'Meera, 11', by: ['Meera', 'Riya', 'Kabir'], ph: [
          p('n1', 'lunch', 1.05, 'Kabir', '1:40 pm'), p('n2', 'thali', 0.84, 'Riya', '1:22 pm'), p('n3', 'gang', 1.36, 'Meera', '5:48 pm', { z: 1.5, pos: '42% 34%', alt: 'Close-up of the group laughing' }), p('n4', 'pomfret', 1, 'Meera', '1:25 pm'), p('n5', 'lunch', 1.2, 'Riya', '1:44 pm', { z: 1.9, pos: '48% 92%', alt: 'The lunch table up close' })] },
        { k: 'mon', t: 'Vagator', d: 'Mon 25 Jan', l: '25', s: 'Mon', p: 45, v: 2, me: 10, maa: 0, mine: 11, top: 'Aarav, 19', by: ['Aarav', 'Zoya', 'Riya'], ph: [
          p('m1', 'scooter', 0.9, 'Kabir', '10:05 am'), p('m2', 'me-fort', 1.1, 'Zoya', '5:12 pm'), p('m3', 'me-fort', 1.36, 'Aarav', '5:20 pm', { z: 2, pos: '30% 38%', me: false, alt: 'The fort above the sea' }), p('m4', 'scooter', 1.1, 'Zoya', '10:06 am', { z: 1.9, pos: '53% 66%', v: '0:14', alt: 'Riding past on the scooter' }), p('m5', 'me-fort', 0.8, 'Aarav', '5:14 pm', { z: 2, pos: '66% 82%', alt: 'Riya and a friend on the fort path' })] },
        { k: 'tue', t: 'Arambol', d: 'Tue 26 Jan', l: '26', s: 'Today', p: 30, v: 1, me: 6, maa: 0, mine: 7, top: 'Zoya, 14', by: ['Zoya', 'Aarav', 'Kabir', 'Riya'], fresh: 12, ph: [
          p('g1', 'jump', 1.34, 'Zoya', '6:21 pm', { n: 1 }), p('g2', 'gang', 1.02, 'Aarav', '5:05 pm', { n: 1 }), p('g3', 'shack', 0.8, 'Zoya', '6:02 pm', { n: 1 }), p('g4', 'me-cafe', 0.9, 'Aarav', '3:40 pm', { n: 1 }), p('g5', 'jump', 1.05, 'Kabir', '6:24 pm', { n: 1, z: 1.75, pos: '50% 100%', alt: 'Reflections on the wet sand' }), p('g6', 'me-cafe', 0.82, 'Zoya', '3:42 pm', { n: 1, z: 1.65, pos: '52% 28%', alt: 'Riya laughing, up close' })] }
      ]
    };
    const wed = {
      id: 'wedding', n: "Meera & Dev's wedding", kind: 'Wedding', state: 'over', own: false, host: 'Meera', dates: '11–13 Dec 2026', cover: 'varmala', people: ['Meera', 'Aarav', 'Zoya', 'Naina', 'Maa', 'Kabir'], pn: 48, sort: 'old', code: 'MEER-DEV7', albums: true,
      by: { Aarav: 214, Zoya: 187, Kabir: 141, Riya: 52, Meera: 38, Maa: 26 },
      chs: [
        { k: 'haldi', t: 'Haldi', d: 'Fri 11 Dec', l: 'Haldi', p: 212, v: 4, me: 8, maa: 3, mine: 9, top: 'Zoya, 61', by: ['Zoya', 'Aarav', 'Maa'], ph: [p('h1', 'haldi', 1.2, 'Zoya', '10:42 am'), p('h2', 'me-petals', 0.9, 'Aarav', '11:05 am'), p('h3', 'sweets', 1.15, 'Riya', '10:10 am')] },
        { k: 'mehndi', t: 'Mehndi', d: 'Fri 11 Dec', l: 'Mehndi', p: 168, v: 2, me: 5, maa: 2, mine: 7, top: 'Zoya, 48', by: ['Zoya', 'Riya', 'Aarav'], ph: [p('mh1', 'mehndi', 0.92, 'Zoya', '5:15 pm'), p('mh2', 'me-garland', 1.05, 'Aarav', '6:02 pm'), p('mh3', 'me-garland', 1, 'Zoya', '6:04 pm', { z: 1.75, pos: '84% 22%', me: false, alt: 'Maa smiling at the garlands' }), p('mh4', 'mehndi', 1.3, 'Riya', '5:20 pm', { z: 1.7, pos: '50% 50%', alt: 'Marigolds in painted hands' })] },
        { k: 'sangeet', t: 'Sangeet', d: 'Sat 12 Dec', l: 'Sangeet', p: 389, v: 14, me: 19, maa: 6, mine: 21, top: 'Aarav, 96', by: ['Aarav', 'Kabir', 'Zoya', 'Riya'], ph: [p('sg1', 'me-laugh', 1.3, 'Aarav', '9:14 pm'), p('sg2', 'sangeet', 1.1, 'Kabir', '8:36 pm'), p('sg3', 'dinner', 0.85, 'Zoya', '10:20 pm'), p('sg4', 'sangeet', 0.8, 'Kabir', '8:40 pm', { z: 1.9, pos: '56% 40%', v: '0:32', alt: 'Dancing, up close' }), p('sg5', 'me-jalebi', 0.95, 'Zoya', '10:48 pm'), p('sg6', 'me-laugh', 0.85, 'Kabir', '9:15 pm', { z: 1.6 })] },
        { k: 'baraat', t: 'Baraat', d: 'Sun 13 Dec', l: 'Baraat', p: 231, v: 11, me: 4, maa: 3, mine: 6, top: 'Kabir, 57', by: ['Kabir', 'Aarav', 'Zoya'], ph: [p('b1', 'me-dance', 0.9, 'Kabir', '6:12 pm'), p('b2', 'baraat', 1.05, 'Aarav', '6:20 pm'), p('b3', 'band', 1.4, 'Zoya', '6:05 pm', { v: '0:48' })] },
        { k: 'varmala', t: 'Varmala', d: 'Sun 13 Dec', l: 'Varmala', p: 268, v: 5, me: 10, maa: 5, mine: 9, top: 'Aarav, 71', by: ['Aarav', 'Zoya', 'Maa'], ph: [p('v1', 'varmala', 1.2, 'Aarav', '7:02 pm'), p('v2', 'gate', 1.15, 'Riya', '4:30 pm'), p('v3', 'me-bride', 0.92, 'Zoya', '9:40 pm'), p('v4', 'me-group', 1.25, 'Kabir', '8:55 pm'), p('v5', 'sparklers', 0.9, 'Zoya', '11:52 pm')] },
        { k: 'later', t: 'Added later', d: 'Files with no date', l: 'Later', p: 16, v: 0, me: 1, maa: 0, mine: 0, top: 'Maa, 16', by: ['Maa'], ph: [p('l1', 'dinner', 1.2, 'Maa', '', { z: 1.7, pos: '45% 85%', alt: 'Plates on the dinner table' }), p('l2', 'sweets', 1, 'Maa', '', { z: 1.6, pos: '85% 80%', alt: 'Gulab jamuns up close' })] }
      ]
    };
    const dadi = {
      id: 'dadi', n: "Dadi's 80th", kind: 'Party', state: 'over', own: true, dates: 'Mon, 26 Jan 2026', cover: 'dadi', people: ['Riya', 'Maa', 'Kabir'], pn: 21, sort: 'old', code: 'DADI-8026',
      by: { Maa: 41, Riya: 33, Kabir: 22 },
      chs: [{ k: 'day', t: 'A day at home', d: 'Mon 26 Jan 2026', l: 'All day', p: 96, v: 0, me: 14, maa: 0, mine: 33, top: 'Maa, 41', by: ['Maa', 'Riya', 'Kabir'], ph: [p('d1', 'dadi', 1.25, 'Kabir', '4:15 pm'), p('d2', 'me-dadi', 0.95, 'Maa', '4:40 pm', { maa: false }), p('d3', 'sleepy', 1.3, 'Riya', '5:30 pm')] }]
    };
    const diw = {
      id: 'diwali', n: "Diwali at Kabir's", kind: 'Party', state: 'over', own: false, host: 'Kabir', dates: 'Sun, 8 Nov 2026', cover: 'sparklers', people: ['Kabir', 'Aarav', 'Zoya', 'Riya'], pn: 15, sort: 'old', code: 'DIWA-KAB5',
      by: { Kabir: 128, Zoya: 60, Aarav: 24, Riya: 0 },
      chs: [{ k: 'night', t: 'The whole night', d: 'Sun 8 Nov', l: 'All night', p: 212, v: 0, me: 0, maa: 0, mine: 0, top: 'Kabir, 128', by: ['Kabir', 'Zoya', 'Aarav'], ph: [p('dw1', 'sparklers', 1.2, 'Kabir', '9:10 pm'), p('dw2', 'sweets', 1.2, 'Zoya', '7:30 pm'), p('dw3', 'dinner', 0.9, 'Kabir', '8:45 pm')] }]
    };
    const zoya = { id: 'zoya', n: 'Zoya turns 25', kind: 'Party', state: 'next', own: true, dates: 'Saturday, 6 February 2027', left: '11 days to go', people: ['Riya', 'Zoya'], pn: 2, sort: 'new', code: 'ZOYA-2525', by: { Riya: 0 }, chs: [] };
    this._base = { goa: goa, wedding: wed, dadi: dadi, diwali: diw, zoya: zoya };
    return this._base;
  }
  // every event as it is now: names, covers, added and deleted photos
  EVS(s) {
    const B = this.BASE(), out = {};
    const all = Object.keys(B).map((k) => B[k]).concat(s.made);
    all.forEach((b) => {
      if (s.gone[b.id] || (b.id === 'diwali' && !s.joined)) return;
      const e = Object.assign({}, b, { n: s.names[b.id] || b.n, chs: b.chs.slice(), by: Object.assign({}, b.by) });
      const ad = s.added[b.id];
      if (ad) {
        e.by.Riya = (e.by.Riya || 0) + ad.n;
        let i = e.chs.findIndex((c) => c.k === ad.ch); if (i < 0) i = e.chs.length - 1;
        if (i < 0) { e.chs.push({ k: 'added', t: 'First photos', d: 'Tue 26 Jan', l: 'Today', p: 0, v: 0, me: 0, maa: 0, mine: 0, top: 'You, ' + ad.n, by: ['Riya'], ph: [] }); i = 0; }
        const c = e.chs[i]; e.chs[i] = Object.assign({}, c, { p: c.p + ad.n - ad.v, v: c.v + ad.v, me: c.me + ad.me, mine: c.mine + ad.n, justNow: ad.n, top: c.mine + ad.n >= +c.top.split(', ')[1] ? 'You, ' + (c.mine + ad.n) : c.top, by: ['Riya'].concat(c.by.filter((n) => n !== 'Riya')), ph: ad.ph.concat(c.ph) });
      }
      e.chs = e.chs.map((c) => { const d = this.ALLPH(c).filter((p) => s.del[p.id]); return d.length ? Object.assign({}, c, { p: c.p - d.filter((p) => !p.v).length, v: c.v - d.filter((p) => p.v).length, me: c.me - d.filter((p) => p.me).length, maa: c.maa - d.filter((p) => p.maa).length, mine: c.mine - d.filter((p) => p.by === 'Riya').length }) : c; });
      const sum = (k) => e.chs.reduce((a, c) => a + c[k], 0);
      e.p = sum('p'); e.v = sum('v'); e.me = sum('me'); e.maa = sum('maa'); e.mine = sum('mine'); e.all = e.p + e.v;
      e.favs = []; e.chs.forEach((c) => this.ALLPH(c).forEach((p) => { if (s.fav[p.id] && !s.del[p.id]) e.favs.push(p.id); }));
      const cv = s.cov[e.id]; const cp = cv ? this.find(e, cv) : null;
      const f = e.cover; e.coverP = cp || (f ? { src: 'img/' + f + '.jpg', pos: this.POS()[f], alt: this.ALT()[f] } : (e.chs[0] ? e.chs[0].ph[0] : null));
      const st = s.store[e.id]; e.store = st; e.stOk = st === 'host' || (st && s.acc[st]); e.canAdd = !!e.stOk;
      out[e.id] = e;
    });
    return out;
  }
  find(e, id) { let r = null; e.chs.forEach((c) => this.ALLPH(c).forEach((p) => { if (p.id === id) r = p; })); return r; }
  // the few pictures here stand in for a full day: extra crops fill "show all"
  ALLPH(c) {
    this._x = this._x || {};
    const key = c.k + c.ph.length + (c.ph[0] ? c.ph[0].id : '');
    if (this._x[key]) return this._x[key];
    const out = c.ph.slice(), seen = {};
    const spots = [['22% 24%', 2.1], ['80% 38%', 1.9]];
    c.ph.forEach((p) => {
      if (seen[p.f] || p.id.indexOf('+') > 0) return; seen[p.f] = 1;
      out.push(Object.assign({}, p, { id: p.id + '~1', z: 1.35, ar: 0.9, n: 0, v: 0, by: c.by[out.length % c.by.length], x: 1 }));
      spots.forEach((q, i) => out.push(Object.assign({}, p, { id: p.id + '~' + (i + 2), z: q[1], pos: q[0], ar: i ? 1.2 : 1, n: 0, v: 0, me: false, maa: false, by: c.by[(out.length + i) % c.by.length], x: 1 })));
    });
    this._x[key] = out; return out;
  }
  canAll(e) { return e.own; }
  pass(p, f, s) { if (s.del[p.id]) return false; if (f === 'me') return p.me; if (f === 'maa') return p.maa; if (f === 'fav') return !!s.fav[p.id]; if (f === 'mine') return p.by === 'Riya'; return true; }
  // rows of mixed sizes that always fill the width
  rows(list, off, W) {
    const gap = 3, w = W || 390, P = [[1, 2, 3, 2], [2, 1, 3, 2], [2, 3, 1, 2], [1, 3, 2, 3]][off % 4], out = [];
    let i = 0, k = 0; const n = list.length;
    while (i < n) {
      let c = Math.min(P[k % 4], n - i);
      if (c === 1 && list[i].z > 1.4 && n - i > 1) c = 2;
      if (n - i - c === 1 && ((P[(k + 1) % 4] !== 1 && c < 3) || list[n - 1].z > 1.4)) c++;
      const part = list.slice(i, i + c), sum = part.reduce((a, p) => a + p.ar, 0), lim = c === 1 ? [250, 296] : c === 2 ? [172, 238] : [124, 172];
      const inner = w - gap * (c - 1), h = Math.round(Math.max(lim[0], Math.min(lim[1], inner / sum)));
      let used = 0; const t = part.map((p, j) => { const tw = j === c - 1 ? inner - used : Math.round(inner * p.ar / sum); used += tw; return { p: p, w: tw }; });
      out.push({ h: h, t: t }); i += c; k++;
    }
    return out;
  }
  av(n) { const m = { Riya: 'self', You: 'self', Aarav: 'aarav', Kabir: 'kabir', Zoya: 'zoya', Meera: 'meera', Maa: 'maa' }; return m[n] ? { src: 'img/' + m[n] + '.jpg', ini: '', n: n } : { src: '', ini: (n || '?').charAt(0).toUpperCase(), n: n }; }

  // ---------- viewer ----------
  scale() { const r = this.rootEl ? this.rootEl.getBoundingClientRect() : null; return r && r.width ? { k: r.width / 390, x: r.left, y: r.top } : { k: 1, x: 0, y: 0 }; }
  rectOf(el) { const q = this.scale(), r = el.getBoundingClientRect(); return { x: (r.left - q.x) / q.k, y: (r.top - q.y) / q.k, w: r.width / q.k, h: r.height / q.k }; }
  box(p) { const ar = p.z > 1 ? p.ar : (p.f.indexOf('me-') === 0 || p.f === 'shack' || p.f === 'varmala' ? 0.8 : p.f === 'band' || p.f === 'gate' ? 1.37 : p.f === 'sleepy' ? 1.48 : p.f === 'sweets' ? 1.56 : 1); const h = Math.min(560, Math.round(390 / ar)); return { h: h, y: Math.round(364 - h / 2) }; }
  open(ids, i, el, ev) {
    const from = el ? this.rectOf(el) : null;
    this.setState({ vw: { ids: ids, i: i, ev: ev }, bare: false, burst: 0, vplay: false, vt: 0, alert: null }, () => this.grow(from, false));
  }
  curBox() { return this.viewEl ? this.viewEl.querySelector('[data-cur="yes"]') : null; }
  grow(r, out, done) {
    const b = this.curBox(); const finish = () => { if (done) done(); };
    if (!b || !r || this.rm() || !b.animate) { finish(); return; }
    const a = { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px' }, z = { left: '0px', top: b.style.top, width: '390px', height: b.style.height };
    const an = b.animate(out ? [z, a] : [a, z], { duration: out ? 240 : 340, easing: 'cubic-bezier(.2,.9,.25,1)', fill: out ? 'forwards' : 'none' });
    if (out) { const bg = this.viewEl.querySelector('[data-vbg]'); if (bg && bg.animate) bg.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 230, fill: 'forwards' }); this.wait('vclose', 235, finish); }
    return an;
  }
  closeView() {
    const s = this.S(); if (!s.vw) return; this.halt('vid');
    const id = s.vw.ids[s.vw.i], done = () => this.setState({ vw: null, vplay: false });
    const el = this.rootEl ? [...this.rootEl.querySelectorAll('[data-pid]')].find((x) => x.getAttribute('data-pid') === id) : null;
    this.setState({ bare: true });
    if (el) { const r = this.rectOf(el); if (r.y > -r.h && r.y < 844) { if (this.trackEl) { this.trackEl.style.transition = 'none'; this.trackEl.style.transform = ''; } this.grow(r, true, done); if (this.rm()) done(); return; } }
    done();
  }
  goPhoto(d) {
    const s = this.S(); if (!s.vw) return; const n = s.vw.i + d, t = this.trackEl;
    const back = () => { if (t) { t.style.transition = 'transform .22s ease-out'; t.style.transform = ''; } };
    if (n < 0 || n >= s.vw.ids.length) { back(); return; }
    const land = () => { this.setState({ vw: Object.assign({}, this.S().vw, { i: n }), burst: 0, vplay: false, vt: 0 }, () => { if (t) { t.style.transition = 'none'; t.style.transform = ''; } }); };
    this.halt('vid');
    if (!t || this.rm()) { land(); return; }
    t.style.transition = 'transform .24s cubic-bezier(.2,.8,.3,1)'; t.style.transform = 'translateX(' + (-d * 406) + 'px)'; this.wait('slide', 235, land);
  }
  vDown(e) { if (e.target.closest && e.target.closest('button')) return; this.vd = { x: e.clientX, y: e.clientY, k: this.scale().k, m: '', t: Date.now() }; if (e.currentTarget.setPointerCapture) { try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) { } } }
  vMove(e) {
    const g = this.vd, t = this.trackEl; if (!g || !t) return;
    g.dx = (e.clientX - g.x) / g.k; g.dy = (e.clientY - g.y) / g.k;
    if (!g.m && Math.hypot(g.dx, g.dy) > 7) g.m = Math.abs(g.dx) > Math.abs(g.dy) ? 'x' : 'y';
    t.style.transition = 'none';
    if (g.m === 'x') { const v = this.S().vw, end = (v.i === 0 && g.dx > 0) || (v.i === v.ids.length - 1 && g.dx < 0); t.style.transform = 'translateX(' + (end ? g.dx * 0.3 : g.dx) + 'px)'; }
    if (g.m === 'y') { const y = Math.max(0, g.dy); t.style.transform = 'translateY(' + y + 'px) scale(' + (1 - Math.min(0.25, y / 1400)) + ')'; }
  }
  vUp() {
    const g = this.vd, t = this.trackEl; this.vd = null; if (!g) return;
    if (!g.m) { this.setState({ bare: !this.S().bare }); return; }
    const fast = Date.now() - g.t < 260;
    if (g.m === 'x' && Math.abs(g.dx) > (fast ? 28 : 90)) { this.goPhoto(g.dx < 0 ? 1 : -1); return; }
    if (g.m === 'y' && g.dy > 100) { this.closeView(); return; }
    if (t) { t.style.transition = 'transform .22s ease-out'; t.style.transform = ''; }
  }
  playVid() {
    const s = this.S(); if (s.vplay) { this.halt('vid'); this.setState({ vplay: false }); return; }
    this.setState({ vplay: true, vt: s.vt >= 100 ? 0 : s.vt });
    this.every('vid', 100, () => { const t = this.S().vt + 0.8; if (t >= 100) { this.halt('vid'); this.setState({ vt: 0, vplay: false }); } else this.setState({ vt: t }); });
  }
  heart(id) { const s = this.S(), f = Object.assign({}, s.fav), on = !f[id]; if (on) f[id] = 1; else delete f[id]; this.setState({ fav: f, burst: on ? s.burst + 1 : 0 }); }
  remove(ids, e) {
    const s = this.S(), d = Object.assign({}, s.del); ids.forEach((i) => { d[i] = 1; });
    this.setState({ del: d, picking: false, sel: {}, sheet: '', vw: null });
    const n = ids.length; this.say(n === 1 ? 'Photo deleted for everyone' : n + ' photos deleted for everyone', () => { const x = Object.assign({}, this.S().del); ids.forEach((i) => { delete x[i]; }); this.setState({ del: x, toast: null }); });
  }
  askDelete(ids, e) {
    const s = this.S(); const ph = ids.map((i) => this.find(e, i)).filter(Boolean);
    if (!e.own && ph.some((p) => p.by !== 'Riya')) { this.say('You can only delete photos you added'); return; }
    const n = ids.length;
    this.sheet('ask', { t: n === 1 ? 'Delete this photo?' : 'Delete ' + n + ' photos?', s: 'It goes for everyone in ' + e.n + ', and the full-size file moves to the bin in ' + (s.store[e.id] === 'mega' ? 'MEGA' : s.store[e.id] === 'host' ? e.host + "'s storage" : 'your Google Drive') + '.', no: 'Keep', yes: 'Delete', go: () => this.remove(ids, e) });
  }
  saved(n) { this.say(n === 1 ? 'Saved to your phone' : 'Saved ' + n + ' photos to your phone'); }

  // ---------- selfie ----------
  startSelfie(who, o) { this.halt('sf'); this.setState({ sheet: '', alert: null, sf: Object.assign({ who: who, ph: 'ready', n: 0, prog: 0 }, o || {}) }); }
  sfTotal(sf) { return sf.who === 'riya' ? 47 : sf.who === 'maa' ? 19 : 0; }
  shoot() {
    const s = this.S(), sf = s.sf, tot = this.sfTotal(sf), up = (o) => { const c = this.S().sf; if (c) this.setState({ sf: Object.assign({}, c, o) }); };
    const mark = () => { const t = this.S(); if (sf.who === 'riya') this.setState({ selfie: true }); else this.setState({ fam: t.fam.map((f) => f.id === sf.who ? Object.assign({}, f, { has: true }) : f) }); };
    up({ ph: 'look', prog: 0, n: 0, done: false }); mark();
    const end = () => { if (!tot) { up({ ph: 'none' }); return; } up({ ph: 'pile', n: 0 }); this.count(tot); };
    if (this.rm()) { up({ prog: 100 }); this.wait('sf', 500, () => { if (!tot) { up({ ph: 'none' }); return; } up({ ph: 'grid', n: tot, done: true }); }); return; }
    this.every('sf', 50, () => { const c = this.S().sf; if (!c) { this.halt('sf'); return; } const p = c.prog + 1.8; if (p >= 100) { this.halt('sf'); up({ prog: 100 }); this.wait('sf', 260, end); } else up({ prog: p }); });
  }
  count(tot) {
    const step = Math.max(70, 3900 / tot);
    this.every('sf', step, () => { const c = this.S().sf; if (!c) { this.halt('sf'); return; } if (c.n >= tot) { this.halt('sf'); this.wait('sf', 800, () => { const d = this.S().sf; if (d) this.setState({ sf: Object.assign({}, d, { ph: 'grid', done: true }) }); }); return; } this.setState({ sf: Object.assign({}, c, { n: c.n + 1 }) }); });
  }

  // ---------- adding ----------
  GAL() {
    if (this._gal) return this._gal;
    const F = ['jump', 'gang', 'me-cafe', 'shack', 'me-fort', 'scooter', 'lunch', 'thali', 'me-boat', 'breakfast', 'me-agonda', 'pomfret'];
    const C = [['', 1], ['', 1.45], ['24% 26%', 2.1], ['78% 36%', 1.75]], out = [];
    for (let i = 0; i < 48; i++) { const j = i < 24 ? (i * 5) % 12 : (i * 7 + 3) % 12, f = F[j]; const used = out.filter((o) => o.f === f).length, c = C[used % 4]; out.push({ i: i, f: f, src: 'img/' + f + '.jpg', pos: c[0] || this.POS()[f], z: c[1], me: used < 2 && (f.indexOf('me-') === 0 || f === 'gang'), v: i === 10 ? '0:12' : i === 29 ? '0:27' : '', dup: i >= 42 }); }
    this._gal = out; return out;
  }
  galOf(a) { const n = this.S().shareN, G = this.GAL().filter((g) => g.i < n); if (a === 'Videos') return G.filter((g) => g.v); if (a === 'WhatsApp') return G.filter((g) => g.i % 4 === 1); if (a === 'Screenshots') return []; if (a === 'Camera') return G.filter((g) => g.i % 4 !== 1); return G; }
  beginUp(list) {
    const s = this.S(), F = {}; if (!list.length) return;
    // which photos do not get through in this preview: two in Goa, one in the wedding
    if (s.upEv === 'goa' && list.length >= 12) { F[4] = { r: 'net', st: 'no' }; F[11] = { r: 'drv', st: 'no' }; }
    if (s.upEv === 'wedding' && list.length >= 3) F[1] = { r: 'big', st: 'no' };
    this.setState({ up: { ev: s.upEv, alb: s.upAlb, list: list, t: 0, fin: false, wait: !!s.wifi, fail: F, had: Object.keys(F).length }, sheet: '', pick: {}, screen: 'add' }, () => { if (s.wifi) this.halt('up'); else this.runUp(); });
  }
  runUp() {
    const u0 = this.S().up; if (!u0 || u0.fin) return;
    if (u0.wait) this.setState({ up: Object.assign({}, u0, { wait: false }) });
    const end = u0.list.length * 2 + 10, tick = this.rm() ? 400 : 125;
    this.every('up', tick, () => { const u = this.S().up; if (!u || u.fin || u.wait) { this.halt('up'); return; } const t = u.t + (this.rm() ? 12 : 1); if (t >= end) { this.halt('up'); this.finUp(); } else this.setState({ up: Object.assign({}, u, { t: t }) }); });
  }
  addIn(ev, alb, list) {
    const s = this.S(), n = list.length, prev = s.added[ev], B = this.BASE()[ev], add = Object.assign({}, s.added), z = prev ? prev.n : 0;
    const ph = list.filter((g) => g.z !== 2.1 || n < 4).slice(0, 7).map((g, i) => this.ph(ev + '+' + z + '-' + i, g.f, [1.3, 0.9, 1.1, 1, 0.85, 1.15, 1][i], 'Riya', '7:' + (10 + i) + ' pm', { z: g.z, pos: g.pos, me: g.me, n: 1, v: g.v }));
    const ch = alb || (B && B.chs.length ? (ev === 'goa' ? 'tue' : B.chs[B.chs.length - 1].k) : 'added');
    add[ev] = { n: n + z, v: list.filter((g) => g.v).length + (prev ? prev.v : 0), me: list.filter((g) => g.me).length + (prev ? prev.me : 0), ch: ch, ph: (n < 4 && prev ? prev.ph.concat(ph) : ph.concat(prev ? prev.ph : [])) };
    this.setState({ added: add });
  }
  finUp() {
    const s = this.S(), u = s.up; if (!u) return; const n = u.list.length; if (!n) { this.setState({ up: null }); return; }
    this.addIn(u.ev, u.alb, u.list.filter((g, i) => !u.fail[i]));
    this.setState({ up: Object.assign({}, u, { t: n * 2 + 10, fin: true }) });
    if (s.screen !== 'add') this.ring('up');
  }
  markUp(ids, st) { const u = this.S().up; if (!u) return; const f = Object.assign({}, u.fail); ids.forEach((i) => { f[i] = Object.assign({}, f[i], { st: st }); }); this.setState({ up: Object.assign({}, u, { fail: f }) }); }
  retryUp(ids) {
    this.markUp(ids, 'go');
    ids.forEach((i, k) => this.wait('again' + i, 1500 + k * 700, () => { const u = this.S().up; if (!u || !u.fail[i] || u.fail[i].st !== 'go') return; this.addIn(u.ev, u.alb, [u.list[i]]); this.markUp([i], 'ok'); }));
  }
  rollLine(n) { return n >= 72 ? "That's " + Math.floor(n / 36) + ' full rolls.' : n >= 36 ? "That's one full roll." : (36 - n) + ' more and you fill a roll.'; }

  // ---------- recap ----------
  goRec(i) {
    this.halt('rec'); if (i > 5) { this.setState({ rec: 5 }); return; } i = Math.max(0, i);
    this.setState({ rec: i, recN: this.rm() || i !== 0 ? 1284 : 0, recHold: false });
    if (i === 0 && !this.rm()) this.every('recN', 40, () => { const n = this.S().recN; if (n >= 1284) this.halt('recN'); else this.setState({ recN: Math.min(1284, n + 37) }); });
    this.recLeft = 6000; if (i < 5) this.recGo();
  }
  // the card's own clock: holding a finger down stops it, letting go carries on from there
  recGo() { this.recAt = Date.now(); this.wait('rec', this.recLeft, () => this.goRec(this.S().rec + 1)); }
  recStop() { if (this.recAt) this.recLeft = Math.max(300, this.recLeft - (Date.now() - this.recAt)); this.recAt = 0; this.halt('rec'); }
  qr() {
    if (this._qr) return this._qr; let d = ''; const F = (x, y) => { d += 'M' + x + ' ' + y + 'h7v7h-7zm1 1v5h5v-5zm1 1h3v3h-3z'; };
    F(0, 0); F(18, 0); F(0, 18); let r = 77;
    for (let y = 0; y < 25; y++) for (let x = 0; x < 25; x++) { if ((x < 8 && y < 8) || (x > 16 && y < 8) || (x < 8 && y > 16)) continue; r = (r * 1103515245 + 12345) % 2147483648; if (r / 2147483648 > 0.52) d += 'M' + x + ' ' + y + 'h1v1h-1z'; }
    this._qr = d; return d;
  }
