  renderVals() {
    const s = this.S(), I = this.IC(), set = (o) => this.setState(o), nav = (to, x) => () => this.nav(to, x), POS = this.POS();
    const look = s.look || (this.props || {}).scheme || 'pop', sc = s.screen, E = this.EVS(s);
    const chip = (on) => (on ? 'chip on' : 'chip'), num = (n) => Number(n).toLocaleString('en-IN'), pl = (n, a, b) => num(n) + ' ' + (n === 1 ? a : b || a + 's');
    const first = s.name.trim().split(' ')[0] || 'You', me = s.selfie, shut = () => this.shut();
    const im = (f, x) => Object.assign({ src: 'img/' + f + '.jpg', pos: POS[f] || '50% 30%', z: 1, alt: '' }, x || {});
    if (!this.setRoot) {
      this.setRoot = (e) => { this.rootEl = e; }; this.setEv = (e) => { this.evEl = e; }; this.setDock = (e) => { this.dockEl = e; };
      this.setView = (e) => { this.viewEl = e; }; this.setTrack = (e) => { this.trackEl = e; };
    }
    const canDrive = s.acc.drive;
    const storeName = { drive: 'Google Drive', mega: 'MEGA' };
    const openEv = (id, f) => nav('event', { ev: id, filter: f || 'all' });
    const e = E[s.ev] || E.goa || E.zoya || Object.keys(E).map((k) => E[k])[0] || { chs: [], by: {}, people: [], favs: [], n: '', dates: '', all: 0 };
    const picking = s.picking && (sc === 'event' || sc === 'you');

    // ----- tiles -----
    const tile = (p, w, ids, i, evId, dl) => {
      const on = !!s.sel[p.id];
      const tog = () => { const x = Object.assign({}, this.S().sel); if (x[p.id]) delete x[p.id]; else x[p.id] = 1; this.setState({ sel: x }); };
      return {
        key: p.id, id: p.id, w: w, src: p.src, pos: p.pos, z: p.z, alt: p.alt, v: p.v || '', fav: !!s.fav[p.id] && !picking, dev: p.n ? 'dev' : '', dl: (p.n ? dl : 0) + 'ms', pick: picking, inC: on && picking ? 'in on' : 'in', tk: on ? 'tick on' : 'tick',
        lab: (p.v ? 'Video' : 'Photo') + ' by ' + (p.by === 'Riya' ? 'you' : p.by) + (p.t ? ', ' + p.t : '') + '. ' + p.alt,
        tap: (ev) => { if (this.lpd) { this.lpd = false; return; } if (picking) tog(); else this.open(ids, i, ev.currentTarget, evId); },
        down: () => { this.lpd = false; if (picking) return; this.wait('lp', 450, () => { this.lpd = true; const x = {}; x[p.id] = 1; this.setState({ picking: true, sel: x }); }); },
        up: () => this.halt('lp')
      };
    };
    const lay = (list, off, ids, base, evId) => { let n = 0; return this.rows(list, off).map((r) => ({ h: r.h, t: r.t.map((q) => { const o = tile(q.p, q.w, ids, base + n, typeof evId === 'function' ? evId(q.p.id) : evId, 150 + n * 170); n++; return o; }) })); };

    // ----- events -----
    const goa = E.goa, wd = E.wedding, dd = E.dadi, zo = E.zoya, dw = E.diwali;
    const hp = goa ? [[goa.chs[3].ph.find((p) => p.id === 'g3'), 12, 34, 142, 170, -9], [goa.chs[3].ph.find((p) => p.id === 'g1'), 204, 26, 142, 170, 8], [goa.chs[3].ph.find((p) => p.id === 'g2'), 88, 44, 184, 212, -2]] : [];
    const goaIds = goa ? goa.chs[3].ph.map((p) => p.id) : [];
    const heroPrints = hp.filter((h) => h[0]).map((h, i) => ({ id: 'hero' + h[0].id, src: h[0].src, pos: h[0].pos, alt: h[0].alt, lab: 'Open: ' + h[0].alt, x: h[1], y: h[2], w: h[3], h: h[4], r: h[5], dl: i * 140 + 'ms', dl2: 350 + i * 420 + 'ms', tap: (ev) => this.open(goaIds, goaIds.indexOf(h[0].id), ev.currentTarget, 'goa') }));
    const added = s.added.goa;
    const heroLine = 'Arambol today. ' + (added ? 'You just added ' + added.n + '.' : '12 new since lunch' + (me ? ", and you're in 6." : '.'));
    const thumb = (p, i) => Object.assign({}, p, { x: [0, 20, 40][i], y: [6, 0, 8][i], r: [-9, 3, 11][i] });
    const overRows = [dw, dd].filter(Boolean).map((v) => ({ n: v.n, line: v.dates.replace(/^\w+, /, '') + (me ? (v.me ? ". You're in " + v.me : '. Looking for you') : '. ' + pl(v.p, 'photo')), open: openEv(v.id), ph: v.chs[0].ph.slice(0, 3).map(thumb) }));
    if (!goa) { /* the trip was deleted: the hero falls back to the wedding below */ }
    const KD = { Trip: I.palm, Wedding: I.ringic, Party: I.cake, 'Something else': I.star };
    const madeRows = s.made.filter((m) => E[m.id]).map((m) => ({ n: E[m.id].n, dates: m.dates, d: KD[m.kind], open: openEv(m.id) }));

    // ----- event page -----
    const f = s.filter, alb = f.indexOf('a:') === 0 ? f.slice(2) : '';
    const newest = (s.sort[e.id] || e.sort) === 'new';
    let chs = e.chs.filter((c) => !alb || c.k === alb); if (newest) chs = chs.slice().reverse();
    const cf = alb ? 'all' : f, cnt = (c) => (cf === 'me' ? c.me : cf === 'maa' ? c.maa : cf === 'mine' ? c.mine : cf === 'fav' ? this.ALLPH(c).filter((p) => this.pass(p, 'fav', s)).length : c.p + c.v);
    const vis = chs.map((c) => {
      const big = c.ph.filter((p) => this.pass(p, cf, s)), all = this.ALLPH(c).filter((p) => this.pass(p, cf, s)), open = !!s.expand[e.id + c.k];
      let list = open || cf === 'fav' ? all : big; if (!list.length) list = all.slice(0, 2);
      return { c: c, list: list, all: all, n: cnt(c), open: open };
    }).filter((v) => v.n > 0 && v.list.length);
    const evIds = []; vis.forEach((v) => v.list.forEach((p) => evIds.push(p.id)));
    let base = 0;
    const chOut = vis.map((v, i) => {
      const c = v.c, b = base; base += v.list.length;
      const who = { me: ' of you', maa: ' of Maa', mine: ' from you', fav: ' you love' }[cf];
      const line = cf === 'all' ? pl(c.p, 'photo') + (c.v ? ', ' + pl(c.v, 'video') : '') : num(v.n) + who;
      const isToday = e.id === 'goa' && c.k === 'tue';
      return {
        key: c.k, k: c.k, t: c.t, line: (isToday ? 'Today' : c.d) + ' · ' + line, fresh: cf === 'all' && c.justNow ? c.justNow + ' just added by you' : cf === 'all' && c.fresh ? c.fresh + ' new since lunch' : '', rows: lay(v.list, i, evIds, b, e.id),
        avs: cf === 'all' ? c.by.slice(0, 3).map((n) => this.av(n)) : null, top: c.top.replace(', ', ' added ').replace('You added', 'You added'),
        more: cf !== 'fav' && v.n > v.list.length && v.all.length > 1 && !v.open ? 'Show all ' + num(v.n) : v.open ? 'Show fewer' : '', sample: v.open && v.n > v.list.length ? 'This preview has ' + v.list.length + ' of the ' + num(v.n) + '.' : '',
        toggle: () => this.merge('expand', { [e.id + c.k]: !v.open })
      };
    });
    const setF = (k) => () => { this.chips(); this.setState({ filter: k, chI: 0, sel: {}, expand: {} }); if (this.evEl && this.evEl.scrollTop > 480) this.evEl.scrollTop = 470; };
    const fl = [{ k: 'all', l: 'Everyone', c: e.all }];
    if (me && e.me) fl.push({ k: 'me', l: 'You', c: e.me, d: I.me });
    if (s.fam.some((x) => x.id === 'maa' && x.has) && e.maa) fl.push({ k: 'maa', l: 'Maa', c: e.maa });
    fl.push({ k: 'fav', l: 'Favourites', c: e.favs.length, d: I.heart }); fl.push({ k: 'mine', l: 'Added by you', c: e.mine });
    if (e.albums) e.chs.forEach((c) => fl.push({ k: 'a:' + c.k, l: c.t, c: c.p + c.v }));
    const filters = fl.map((x) => ({ l: x.l, c: num(x.c), d: x.d || '', on: f === x.k, cls: chip(f === x.k), go: setF(x.k) }));
    const jump = (i, smooth) => {
      const el = this.evEl, v = vis[i]; if (!el || !v) return; const t = [...el.querySelectorAll('[data-ch]')].find((x) => x.getAttribute('data-ch') === v.c.k); if (!t) return;
      const k = this.scale().k, y = el.scrollTop + (t.getBoundingClientRect().top - el.getBoundingClientRect().top) / k - 122;
      this.jT = Date.now(); el.scrollTo({ top: y, behavior: smooth && !this.rm() ? 'smooth' : 'auto' }); set({ chI: i });
    };
    const jumpD = (i, sm) => jump(vis.indexOf(dockV[i]), sm);
    const onEvScroll = (ev) => {
      const el = ev.currentTarget, o = {}, st = this.S(), comp = el.scrollTop > 215; this.halt('lp'); if (comp !== st.compact) o.compact = comp;
      if (Date.now() - (this.jT || 0) > 700) { const q = this.scale(), top = el.getBoundingClientRect().top; let i = 0;[...el.querySelectorAll('[data-ch]')].forEach((x, j) => { if ((x.getBoundingClientRect().top - top) / q.k < 330) i = j; }); if (el.scrollTop + el.clientHeight > el.scrollHeight - 8) i = Math.max(0, vis.length - 1); if (i !== st.chI) o.chI = i; }
      if (Object.keys(o).length) set(o);
    };
    const dockV = vis.length > 5 ? vis.filter((v) => v.c.k !== 'later') : vis, nD = dockV.length || 1, chI = Math.min(s.chI, Math.max(0, vis.length - 1)), curV = vis[chI], chD = Math.max(0, curV && dockV.indexOf(curV) >= 0 ? dockV.indexOf(curV) : newest ? 0 : nD - 1), rich = !!e.albums, thR = 286 - 44 * (nD - 1);
    const dockAt = (ev) => { const r = this.dockEl.getBoundingClientRect(); return Math.max(0, Math.min(nD - 1, Math.floor((ev.clientX - r.left) / r.width * nD))); };
    const myPh = e.chs.length ? [].concat(...e.chs.map((c) => c.ph)).filter((p) => p.me && !s.del[p.id]) : [];
    const none = { me: ['No photos of you here', 'When someone adds one, it shows up on its own.', I.me], fav: ['No favourites yet', 'Tap the heart on a photo to keep it here. Only you can see them.', I.heart], mine: ["You haven't added any", 'Your photos from this event would show here.', I.pic], maa: ['No photos of Maa here', 'When someone adds one, it shows up on its own.', I.me] }[cf] || ['No photos left', 'Everything here was deleted.', I.pic];
    const compact = s.compact || picking || !e.chs.length;
    const upHere = s.up && !s.up.fin && s.up.ev === e.id;
    const goAdd = (id) => () => {
      const x = E[id]; if (x && !x.canAdd) { this.sheet('store', { ev: id }); return; }
      if (s.up && s.up.fin) { this.setState({ up: null }); }
      this.nav('add', { upEv: id, upAlb: '', pick: {}, gAlb: 'Recents' });
    };
    const stepsOf = () => {
      const st = e.stOk, q = [{ t: st ? 'Photos go to ' + storeName[e.store] : 'Pick where photos are kept', s: st ? 'In a new folder called InFrame · ' + e.n : 'Your own Google Drive or MEGA. Nobody can add photos until you do.', ok: st, go: () => this.sheet('store', { ev: e.id }) }, { t: 'Invite people', s: 'Share a code, a link or a QR they can scan.', ok: false, go: () => this.sheet('invite') }, { t: 'Add the first photo', s: st ? 'It lands here for everyone.' : 'Ready once you pick a place.', ok: false, go: goAdd(e.id) }];
      return q.map((x, i) => Object.assign(x, { n: x.ok ? '' : String(i + 1), bg: x.ok ? 'var(--p)' : i === (st ? 1 : 0) ? 'var(--a)' : 'var(--soft)', fg: x.ok ? 'var(--pt)' : i === (st ? 1 : 0) ? 'var(--at)' : 'var(--sub)' }));
    };
    const ev = {
      n: e.n, dates: e.dates + (e.left ? '. ' + e.left : ''), has: e.chs.length > 0, empty: !e.chs.length, live: e.state === 'live', cover: e.coverP ? e.coverP.src : '', coverAlt: e.coverP ? e.coverP.alt : '', coverPos: e.coverP ? (e.coverP.f || !s.cov[e.id] ? e.coverP.pos : '50% 50%') : '50% 50%',
      avs: e.people.slice(0, 5).map((n) => this.av(n)), peopleL: pl(e.pn || e.people.length, 'person', 'people'), trippin: !!e.trippin, photosN: num(e.p), meN: num(e.me), findMe: !me, inIt: me && e.me > 0 && f !== 'me', lookingMe: me && !e.me, meLine: e.id === 'goa' && !added ? '6 of them are from today' : 'Tap to see just those', minis: (myPh.length < 3 ? [].concat(...e.chs.map((c) => this.ALLPH(c))).filter((p) => p.id.indexOf('~3') > 0 || p.id.indexOf('~1') > 0 || p.z === 1).filter((p) => p.f.indexOf('me-') === 0) : myPh.filter((p) => p.z === 1).length > 2 ? myPh.filter((p) => p.z === 1) : myPh).slice(-3).map((p, i) => Object.assign({}, p, { x: [0, 25, 52][i], y: [5, 0, 7][i], r: [-8, 3, 9][i] })),
      recap: e.id === 'wedding', noStore: e.own && !e.stOk && e.chs.length > 0, scanning: upHere ? 'Looking for faces in ' + pl(Math.max(1, s.up.list.length - Math.max(0, Math.floor((s.up.t - 10) / 2) + 1)), 'photo') + ' you are adding.' : '',
      filters: filters, sortL: newest ? 'Newest first' : 'Oldest first', chs: chOut, none: !chOut.length, noneT: none[0], noneS: none[1], noneD: none[2], tail: chOut.length && f === 'all' ? (e.state === 'live' ? 'Your recap arrives when the trip ends on 28 January.' : "That's all of it.") : '',
      readyT: 'Three things and it is ready', steps: e.chs.length ? [] : stepsOf(), canAdd: (e.own || e.host) && e.state !== 'x',
      ib: compact ? 'ib' : 'ib gl', barBg: compact ? (e.chs.length || picking ? 'var(--bg)' : 'transparent') : 'transparent', barFg: compact && !picking && !e.chs.length ? 'var(--ht)' : compact ? 'var(--ink)' : '#FFFFFF', barO: compact && e.chs.length ? 1 : 0, setL: e.own ? 'Event settings' : 'Event details',
      dockOn: nD > 1, dockOff: nD < 2, thW: rich ? thR + 'px' : 'calc((100% - 10px) / ' + nD + ')', thX: rich ? 5 + 44 * chD + 'px' : 'calc(5px + (100% - 10px) / ' + nD + ' * ' + chD + ')',
      dock: dockV.map((v, i) => ({ l: rich && i !== chD ? '' : v.c.l, s: v.c.s || '', a: 'Go to ' + v.c.t, img: rich && i !== chD ? v.list[0].src : '', pos: v.list[0].pos, fx: rich ? (i === chD ? '0 0 ' + thR + 'px' : '0 0 44px') : '1', fs: v.c.s ? '16px' : '14px', fg: i === chD ? 'var(--pt)' : 'var(--ink)', go: () => jumpD(i, true) }))
    };

    // ----- choosing -----
    const selIds = Object.keys(s.sel), nSel = selIds.length;
    const evOf = (id) => Object.keys(E).find((k) => this.find(E[k], id)) || 'goa';
    const need = (fn) => () => { if (!nSel) { this.say('Tap a photo to choose it first'); return; } fn(); };
    const selActs = [
      { l: 'Favourite', d: I.heart, go: need(() => { const x = Object.assign({}, s.fav), all = selIds.every((i) => x[i]); selIds.forEach((i) => { if (all) delete x[i]; else x[i] = 1; }); this.setState({ fav: x, picking: false, sel: {} }); this.say(all ? 'Taken out of favourites' : pl(nSel, 'favourite') + ' added'); }) },
      { l: 'Save to phone', d: I.save, go: need(() => { this.setState({ picking: false, sel: {} }); this.saved(nSel); }) }
    ];
    if (sc === 'event') selActs.push({ l: 'Delete', d: I.trash, go: need(() => this.askDelete(selIds, e)) });
    selActs.forEach((a) => { a.o = nSel ? 1 : 0.5; });

    // ----- you -----
    const who = s.who === 'riya' || s.fam.some((x) => x.id === s.who) ? s.who : 'riya', famW = s.fam.find((x) => x.id === who), fk = who === 'riya' ? 'me' : who === 'maa' ? 'maa' : '';
    const mineEv = [goa, zo, wd, dd, dw].filter(Boolean).map((v) => ({ e: v, n: fk ? v[fk] : 0 })).filter((x) => x.n > 0), youN = mineEv.reduce((a, x) => a + x.n, 0);
    const sumOf = (k) => [goa, zo, wd, dd, dw].filter(Boolean).reduce((a, v) => a + v[k], 0);
    const youList = mineEv.map((x) => ({ x: x, list: [].concat(...x.e.chs.slice().reverse().map((c) => { const a = (fk === 'maa' ? this.ALLPH(c) : c.ph).filter((p) => this.pass(p, fk, s)); return a.length ? a : this.ALLPH(c).filter((p) => this.pass(p, fk, s)).slice(0, 1); })) }));
    const fresh = who === 'riya' && goa ? goa.chs[3].ph.filter((p) => p.me && !s.del[p.id]).slice(0, 5) : [];
    const youIds = []; youList.forEach((y) => { y.show = s.youBy === 'event' ? y.list.slice(0, 5) : y.list; if (y.x.e.id === 'goa' && s.youBy === 'event' && fresh.length) y.show = y.list.filter((p) => !p.n).slice(0, 5); y.show.forEach((p) => youIds.push(p.id)); });
    let yb = 0; const hasFace = who === 'riya' ? me : !!(famW && famW.has), whoN = who === 'riya' ? 'you' : famW ? famW.n : '';
    const fIds = fresh.map((p) => p.id);
    const secs = s.youBy === 'event' ? youList.map((y, i) => { const b = yb; yb += y.show.length; return { t: y.x.e.n, s: y.x.e.dates, n: y.x.n, go: openEv(y.x.e.id, fk), rows: lay(y.show.map((p) => Object.assign({}, p, { n: 0 })), [1, 0, 2][i % 3], youIds, b, y.x.e.id) }; }) : [{ t: '', rows: lay([].concat(...youList.map((y) => y.show)).map((p) => Object.assign({}, p, { n: 0 })), 3, youIds, 0, evOf) }];
    const you = {
      off: !hasFace, offT: who === 'riya' ? 'Show us your face, get your photos' : 'Add a photo of ' + whoN, offS: who === 'riya' ? 'Take one selfie. InFrame then finds you in every event you join, and keeps looking.' : 'One clear photo is enough. Then ' + whoN + "'s photos show up here from every event.", offB: who === 'riya' ? 'Take a selfie' : 'Add a photo', offGo: () => this.startSelfie(who),
      has: hasFace && youN > 0, n: youN, t: who === 'riya' ? 'photos of you' : 'photos of ' + whoN, fresh: fresh.length && s.youBy === 'event' && !picking ? fresh.map((p, i) => ({ id: 'fr' + p.id, src: p.src, pos: p.pos, z: p.z, alt: p.alt, lab: 'Open: ' + p.alt, w: i ? 168 : 252, dl: 200 + i * 350 + 'ms', cap: p.by === 'Riya' ? 'You added this' : 'From ' + p.by + ', ' + p.t, tap: (ev2) => this.open(fIds, i, ev2.currentTarget, 'goa') })) : null, freshL: (added ? 6 + added.me : 6) + ' new today in Goa',
      c1: chip(s.youBy === 'event'), c2: chip(s.youBy !== 'event'), g1: () => set({ youBy: 'event' }), g2: () => set({ youBy: 'all' }), saveAll: () => this.saved(youN), secs: secs, memory: who === 'riya' && s.youBy === 'event' && !picking && !!dd
    };
    if (hasFace && !youN) { you.off = true; you.offT = 'No photos of ' + whoN + ' yet'; you.offS = 'We look every time someone adds photos to one of your events.'; you.offB = 'Use another photo'; }

    // ----- people -----
    const pc = look === 'clean' ? ['#FFFFFF', 'rgba(255,255,255,.62)', 'rgba(255,255,255,.34)', 'var(--hk)'] : ['var(--ht)', 'var(--a)', 'color-mix(in srgb,var(--ht) 42%,transparent)', 'var(--hk)'];
    const selfBars = [wd, goa, dd, zo].filter((x) => x && x.me).map((v, i) => ({ v: v.me, l: v.n, bg: pc[i], go: openEv(v.id, 'me') }));
    const famRows = s.fam.map((x) => { const a = this.av(x.n), n = x.id === 'maa' ? sumOf('maa') : 0; return { n: x.n, r: x.r || 'Family', src: x.src ? a.src : '', ini: x.src ? '' : a.ini, optL: 'Options for ' + x.n, cta: !x.has ? 'Add a photo' : n ? n + ' photos' : 'Still looking', go: !x.has ? () => this.startSelfie(x.id) : () => this.nav('you', { who: x.id }), opt: () => this.sheet('list', { k: 'fam', id: x.id, t: x.n }) }; });
    const addFam = () => { this.sheet('name', { k: 'fam', t: 'Add someone in your family' }); set({ nmV: '', nmRel: '' }); };

    // ----- me -----
    const looks = [['pop', 'Pop'], ['night', 'Night'], ['clean', 'Clean']].map((l) => ({ l: l[1], cls: 't-' + l[0], on: look === l[0], bw: look === l[0] ? '3px' : '1px', bc: look === l[0] ? (look === 'night' ? '#FF9DB5' : look === 'clean' ? '#C2185B' : '#FF5C86') : (look === 'night' ? '#3D3034' : '#E5D3D8'), go: () => set({ look: l[0] }) }));
    const keeps = (k) => Object.keys(E).filter((i) => E[i].store === k).length;
    const accRows = [['drive', 'Google Drive', 'riya.s@example.com'], ['mega', 'MEGA', s.mgMail || 'riya.s@example.com']].map((a) => { const on = s.acc[a[0]]; return { n: a[1], s2: on ? (keeps(a[0]) ? 'Keeps ' + pl(keeps(a[0]), 'event') : 'Nothing kept here yet') : '', s: on ? a[2] : 'Not connected', b: on ? 'Disconnect' : 'Connect', cls: on ? 'lk' : 'btn sm', bg: on ? 'var(--a)' : 'var(--soft)', fg: on ? 'var(--at)' : 'var(--sub)', go: on ? () => this.sheet('ask', { t: 'Disconnect ' + a[1] + '?', s: keeps(a[0]) ? pl(keeps(a[0]), 'event') + ' will stop taking new photos until you connect it again. Photos already there stay.' : 'InFrame forgets this account. Photos already there stay.', no: 'Keep it', yes: 'Disconnect', go: () => { this.merge('acc', { [a[0]]: false }); this.shut(); this.say(a[1] + ' disconnected', () => { this.merge('acc', { [a[0]]: true }); set({ toast: null }); }); } }) : () => connect(a[0], '') }; });
    const connect = (k, back, sx) => { if (k === 'mega') { this.sheet('mega', Object.assign({}, sx || {}, { back: back })); return; } this.merge('acc', { drive: true }); if (back === 'store') set({ soPick: 'drive' }); this.say('Google Drive connected'); };
    const nOn = Object.keys(s.nt).filter((k) => s.nt[k]).length;
    const meRows = [
      { l: 'Notifications', s: nOn ? nOn + ' of ' + Object.keys(s.nt).length + ' are on' : 'All off', d: I.bell, go: nav('notifs') },
      { l: 'App update', s: s.upd === 2 ? "You're on 1.9.0, the latest" : s.upd === 1 ? 'Version 1.9.0 is ready to install' : 'You have version 1.8.0', d: I.phone, tag: s.upd === 1 ? 'New' : '', go: () => { if (s.upd === 0) { set({ upd: 1 }); this.say('Version 1.9.0 is ready. Tap again to install'); } else if (s.upd === 1) { set({ upd: 2 }); this.say('Updated to 1.9.0'); } else this.say("You're on the latest version"); } },
      { l: 'Your account', s: 'The same sign-in as SpendLog and Trippin', d: I.user, go: () => this.say('Opens your sign-in page to change your password') },
      { l: 'Server', s: 'inframe.example.com', d: I.server, go: () => this.sheet('name', { k: 'server', t: 'Use another server' }) }
    ];
    // ----- notifications -----
    const NK = [
      ['me', "You're in new photos", 'With a peek at the best one', I.me, "You're in 6 new photos", 'From Arambol, taken today', ['me-cafe', 'gang']],
      ['add', 'New photos in an event', 'One message for the whole batch', I.prints, 'Zoya added 14 photos', 'Goa with the gang, Arambol', ['jump', 'shack']],
      ['inv', 'Invitations', 'Someone wants you in their event', I.mail, 'Kabir invited you to Diwali', 'Tap to see 212 photos from the night', ['sparklers', 'sweets']],
      ['join', 'Someone joined', 'For events you host', I.invite, 'Meera joined Goa with the gang', "That's all five of you", ['gang']],
      ['trip', 'Added from Trippin', 'A trip plan made you an album', I.trip, 'Your Goa trip has an album now', 'Everyone on the trip is already in it', ['me-boat', 'scooter']],
      ['recap', 'Your recap is ready', 'The day after an event ends', I.play, "Meera & Dev's wedding in six cards", '1,284 photos, and one with a jalebi', ['me-jalebi', 'me-laugh']],
      ['fav', 'Your favourite of the day', 'At 9 pm, one you gave a heart', I.heart, 'Your favourite of the day', 'You gave it a heart. We have no notes', ['jump']],
      ['full', 'Storage is nearly full', 'For events you own', I.cloud, 'Your Drive is nearly full', 'Room for about 300 more photos', ['gang', 'me-boat']],
      ['year', 'One year ago', 'On the day, once a year', I.cal, 'Dadi turned 80 a year ago', 'Open the day again', ['dadi']],
      ['up', 'Your photos finished adding', 'Only when the app is closed', I.check, 'All 42 are in', "That's one full roll", ['jump', 'me-cafe']]
    ];
    const nCur = NK.find((n) => n[0] === s.nSee) || NK[0];
    const nPrev = { cls: s.nFlip % 2 ? 'alert' : 'alert ', t: nCur[4], b: nCur[5], im: nCur[6].map((x, i) => ({ key: nCur[0] + x, src: 'img/' + x + '.jpg', pos: POS[x], r: i ? 7 : -5 })) };
    const nRows = NK.map((n) => ({ l: n[1], s: n[2], d: n[3], c: s.nSee === n[0] ? 'var(--pk)' : 'var(--sub)', on: s.nt[n[0]], sw: s.nt[n[0]] ? 'sw on' : 'sw', see: () => set({ nSee: n[0], nFlip: s.nFlip + 1 }), go: () => { this.merge('nt', { [n[0]]: !s.nt[n[0]] }); set({ nSee: n[0] }); } }));
    const aC = s.alert ? NK.find((n) => n[0] === s.alert) || NK[0] : NK[0], upF = s.up && s.up.fin ? s.up : null, upBad = upF ? Object.keys(upF.fail).filter((i) => upF.fail[i].st === 'no' && upF.fail[i].r !== 'big').length : 0, upIn = upF ? upF.list.filter((g, i) => !upF.fail[i] || upF.fail[i].st === 'ok').length : 0;
    const aIm = aC[6].length > 2 ? aC[6] : aC[0] === 'me' ? ['me-cafe', 'gang', 'jump'] : aC[6].concat(aC[6].length < 2 && aC[0] !== 'year' ? ['me-boat', 'shack'] : aC[0] === 'year' ? ['me-dadi', 'sleepy'] : aC[0] === 'inv' ? ['dinner'] : aC[0] === 'recap' ? ['sangeet'] : aC[0] === 'full' ? ['shack'] : ['me-boat']);
    const alGo = { me: openEv('goa', 'me'), add: openEv('goa'), inv: nav('join', { jPh: 'found' }), join: openEv('goa'), trip: openEv('goa'), recap: () => { this.nav('event', { ev: 'wedding', filter: 'all' }); this.goRec(0); }, year: openEv('dadi'), fav: openEv('goa', 'fav'), full: nav('me'), up: upF && upBad ? () => this.nav('add') : upF ? openEv(upF.ev, 'mine') : openEv('goa') }[aC[0]];
    const al = { on: !!s.alert, t: aC[0] === 'up' && upF ? (upBad ? upIn + ' are in, ' + upBad + " didn't go" : 'All ' + upIn + ' are in') : aC[4], b: aC[0] === 'up' && upF ? (upBad ? 'Tap to try ' + (upBad === 1 ? 'it' : 'them') + ' again' : this.rollLine(upIn)) : aC[5], im: aIm.slice(0, 3).map((x, i) => ({ src: 'img/' + x + '.jpg', pos: POS[x], x: [0, 22, 46][i], y: [7, 1, 8][i], r: [-9, 2, 10][i], dl: 300 + i * 250 + 'ms' })), go: () => { set({ alert: null }); if (alGo) alGo(); }, x: () => set({ alert: null }) };

    // ----- event settings -----
    const sw = Object.assign({ code: true, add: true, all: true, face: true }, s.sw[e.id] || {});
    const flip = (k) => () => {
      if (k === 'all' && sw.all && !sw.face) { this.say('Turn on face search first, or guests would see nothing'); return; }
      if (k === 'face' && sw.face && !sw.all) { this.say('Let guests see all photos first, or they would see nothing'); return; }
      this.merge('sw', { [e.id]: Object.assign({}, sw, { [k]: !sw[k] }) });
    };
    const limF = s.limF[e.id] || 0, limG = s.lim[e.id] || 0;
    const members = e.people.filter((n) => !s.kicked[e.id + n]).map((n) => { const own = e.own ? n === 'Riya' : n === e.host, r = own ? 'Owner' : s.roles[e.id + n] || 'Guest', c = e.by[n] || 0; return Object.assign(this.av(n), { n: n === 'Riya' ? first + ', you' : n, s: c ? 'Added ' + c : 'No photos added yet', r: r, a: 'Change what ' + n + ' can do', go: own || !e.own ? null : () => this.sheet('list', { k: 'role', n: n, t: n }), fix: own || !e.own }); });
    if (!e.own && e.host !== 'Riya' && !e.people.includes('Riya')) members.splice(1, 0, Object.assign(this.av('Riya'), { n: first + ', you', s: e.by.Riya ? 'Added ' + e.by.Riya : 'No photos added yet', r: 'Guest', go: null, fix: true }));
    const albs = s.albs[e.id] || [];
    const es = {
      n: e.n, kind: e.kind, dates: e.dates, cover: ev.cover, coverPos: ev.coverPos, host: !!e.own, guest: !e.own, roleL: e.own ? 'You own this event' : 'Hosted by ' + e.host + ". You're a guest", rename: () => { this.sheet('name', { k: 'event', t: 'Change the name' }); set({ nmV: e.n }); },
      sws: [['code', 'Join with the code', sw.code ? 'Anyone who has the code can come in' : 'Only people you invite by email'], ['add', 'Add photos', sw.add ? 'Everyone can put photos in' : 'Only you and co-hosts can'], ['all', "See everyone's photos", sw.all ? 'The whole album is open to guests' : "Only photos they're in, added or love"], ['face', 'Find themselves with a selfie', sw.face ? 'For them and their family' : 'Face search is off for guests']].map((x) => ({ l: x[1], s: x[2], on: sw[x[0]], sw: sw[x[0]] ? 'sw on' : 'sw', go: flip(x[0]) })),
      lim: [limF ? 'Up to ' + limF + ' photos and videos' : '', limG ? 'up to ' + limG + ' GB' : ''].filter(Boolean).join(', ').replace(/^u/, 'U') || 'As many as they like', limGo: () => this.sheet('limit'),
      allowT: 'You can add ' + (300 - (e.by.Riya || 0)) + ' more.', allowS: 'Up to 1.7 GB. ' + e.host + ' sets how much each guest can add.', memT: pl(e.pn - Object.keys(s.kicked).filter((k) => k.indexOf(e.id) === 0 && s.kicked[k]).length, 'person', 'people'), mem: members, memMore: e.pn > e.people.length + (e.people.includes('Riya') ? 0 : 1) ? 'And ' + (e.pn - e.people.length - (e.people.includes('Riya') ? 0 : 1)) + ' more people' : '',
      albs: albs.map((a) => ({ l: a, a: 'Remove the album ' + a, go: () => { this.merge('albs', { [e.id]: albs.filter((x) => x !== a) }); this.say('Album removed. Its photos stay', () => { this.merge('albs', { [e.id]: albs }); set({ toast: null }); }); } })), albAdd: () => { this.sheet('name', { k: 'album', t: 'New album' }); set({ nmV: '' }); },
      storeN: e.stOk ? storeName[e.store] : e.store ? storeName[e.store] + ' is disconnected' : 'Not picked yet', storeS: e.stOk ? 'Folder: InFrame · ' + e.n : 'Nobody can add photos until you pick a place', storeGo: () => this.sheet('store', { ev: e.id }),
      endL: e.own ? 'Delete this event' : 'Leave this event', endGo: () => this.sheet('ask', { t: e.own ? 'Delete ' + e.n + '?' : 'Leave ' + e.n + '?', s: e.own ? 'It goes for everyone, along with its albums and the faces found in it. The photos in your ' + (storeName[e.store] || 'own storage') + ' stay.' : 'You stop seeing its photos. The ones you added stay.', no: e.own ? 'Keep it' : 'Stay', yes: e.own ? 'Delete' : 'Leave', go: () => { const id = e.id; this.merge('gone', { [id]: true }); this.nav('events'); this.say(e.own ? 'Event deleted' : 'You left ' + e.n, () => { this.merge('gone', { [id]: false }); set({ toast: null }); }); } })
    };

    // ----- new event -----
    const ne = Object.assign({ step: 1, name: '', kind: 'Trip', a: '', b: '', m: 1, store: '' }, s.ne || {}), setNe = (o) => set({ ne: Object.assign({}, ne, o) });
    const MN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'], y0 = 2027 + Math.floor(ne.m / 12), m0 = ((ne.m % 12) + 12) % 12, iso = (y, m, d) => y + '-' + String(m + 1).padStart(2, '0') + '-' + String(d).padStart(2, '0');
    const dmy = (x) => { const q = x.split('-'); return +q[2] + ' ' + MN[q[1] - 1].slice(0, 3); };
    const neDates = !ne.a ? 'No dates yet' : !ne.b || ne.b === ne.a ? dmy(ne.a) + ' ' + ne.a.slice(0, 4) : (ne.a.slice(0, 7) === ne.b.slice(0, 7) ? +ne.a.slice(8) : dmy(ne.a)) + '–' + dmy(ne.b) + ' ' + ne.b.slice(0, 4);
    const lead = (new Date(y0, m0, 1).getDay() + 6) % 7, nDay = new Date(y0, m0 + 1, 0).getDate(), cal = [];
    for (let i = 0; i < lead; i++) cal.push({ l: '', a: 'Empty', bg: 'transparent', fg: 'transparent', rad: '0', go: () => { } });
    for (let d = 1; d <= nDay; d++) {
      const x = iso(y0, m0, d), end = ne.b || ne.a, edge = x === ne.a || x === end, on = ne.a && x >= ne.a && x <= end;
      cal.push({ l: d, a: d + ' ' + MN[m0] + ' ' + y0, bg: on ? (edge ? 'var(--p)' : 'var(--soft)') : 'transparent', fg: on && edge ? 'var(--pt)' : 'var(--ink)', rad: edge ? (ne.a === end ? '14px' : x === ne.a ? '14px 0 0 14px' : '0 14px 14px 0') : '0', go: () => { if (!ne.a || ne.b || x < ne.a) setNe({ a: x, b: '' }); else setNe({ b: x }); } });
    }
    const storeRow = (cur, pick, back, sx) => [['drive', 'Google Drive'], ['mega', 'MEGA']].map((a) => { const has = s.acc[a[0]], on = has && cur === a[0]; return { n: a[1], s: has ? (a[0] === 'mega' && s.mgMail ? s.mgMail : 'riya.s@example.com') : 'Sign in to use it', on: on, off: !has, bc: on ? 'var(--p)' : 'var(--line)', go: () => { if (has) pick(on ? '' : a[0]); else { connect(a[0], back, sx); if (a[0] === 'drive') pick('drive'); } } }; });
    const makeEv = () => {
      const id = 'n' + (s.made.length + 1), nm = ne.name.trim();
      const o = { id: id, n: nm, kind: ne.kind, state: 'next', own: true, dates: neDates, people: ['Riya'], pn: 1, sort: 'new', code: (nm.toUpperCase().replace(/[^A-Z]/g, '') + 'FRAM').slice(0, 4) + '-2027', by: { Riya: 0 }, chs: [] };
      this.setState({ made: s.made.concat([o]), store: Object.assign({}, s.store, ne.store ? { [id]: ne.store } : {}), ne: null, screen: 'event', stack: ['events'], ev: id, filter: 'all', compact: false }); this.say(nm + ' is ready. Invite people next');
    };
    const okName = ne.name.trim().length > 1;
    const neO = {
      s1: ne.step === 1, s2: ne.step === 2, s3: ne.step === 3, stepL: 'Step ' + ne.step + ' of 3', segs: [1, 2, 3].map((i) => (i <= ne.step ? 'var(--p)' : 'var(--line)')), name: ne.name, onName: (x) => setNe({ name: x.target.value }), nameP: ne.name || 'Your event', nO: ne.name ? 1 : 0.45, datesP: neDates, d: KD[ne.kind],
      pBg: ne.name ? (ne.step === 1 ? '#D8F2FF' : '#A9E4FF') : '#EFEAEB', pFg: ne.name ? '#062A3C' : '#B9A4AA', kinds: ['Trip', 'Wedding', 'Party', 'Something else'].map((k) => ({ l: k, d: KD[k], on: ne.kind === k, bg: ne.kind === k ? 'var(--p)' : 'var(--soft)', fg: ne.kind === k ? 'var(--pt)' : 'var(--ink)', go: () => setNe({ kind: k }) })),
      hint: !ne.a ? 'Tap the first day. Leave it empty if you are not sure.' : !ne.b ? 'Now tap the last day, or go on for a one-day event.' : 'Tap any day to start over.', month: MN[m0] + ' ' + y0, prev: () => setNe({ m: ne.m - 1 }), next: () => setNe({ m: ne.m + 1 }), wd: ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'], days: cal,
      stores: storeRow(ne.store, (k) => setNe({ store: k }), 'ne'), canBack: ne.step > 1, back: () => setNe({ step: ne.step - 1 }), goC: 'btn grow' + (okName ? '' : ' off'),
      goL: ne.step === 1 ? 'Next: dates' : ne.step === 2 ? (ne.a ? 'Next: where photos go' : 'Skip dates') : ne.store ? 'Create event' : 'Create it, pick later', go: () => { if (!okName) { this.say('Give it a name first'); return; } if (ne.step < 3) setNe({ step: ne.step + 1 }); else makeEv(); }
    };

    // ----- join -----
    const code = s.code, jnFind = (c) => { if (c.charAt(0) === 'D') { set({ jPh: 'found', jErr: '' }); } else set({ jErr: "That code doesn't work. Check it, or ask the host for a new one." }); };
    const joinDiw = () => { this.setState({ joined: true, invite: false, screen: 'event', stack: ['events'], ev: 'diwali', filter: 'all', compact: false, code: '', jPh: 'ask' }); this.say("You're in. We're looking for you in 212 photos"); };
    const jn = {
      ask: s.jPh !== 'found', found: s.jPh === 'found', scanning: s.jPh === 'scan', qrO: s.jPh === 'scan' ? 1 : 0.35, scanL: s.jPh === 'scan' ? 'Hold still' : "Tap to scan the host's QR code", code: code, err: s.jErr,
      on: (x) => { const r = x.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8); set({ code: r.length > 4 ? r.slice(0, 4) + '-' + r.slice(4) : r, jErr: '' }); }, goC: 'btn' + (code.length === 9 ? '' : ' off'), go: () => { if (code.length < 9) { set({ jErr: 'The code has 8 letters and numbers, like ABCD-2345.' }); return; } jnFind(code); },
      scan: () => { set({ jPh: 'scan', jErr: '' }); this.wait('scan', 1900, () => { if (this.S().screen === 'join') this.setState({ jPh: 'found' }); }); }, join: s.joined ? openEv('diwali') : joinDiw, joinL: s.joined ? "You're in. Open it" : 'Join and see the photos', again: () => set({ jPh: 'ask', code: '' })
    };

    // ----- adding -----
    const uE = E[s.upEv] || goa || e, gList = this.galOf(s.gAlb), nPick = Object.keys(s.pick).filter((k) => s.pick[k]).length, G = this.GAL();
    const setPick = (idx, on) => { const x = Object.assign({}, this.S().pick); idx.forEach((i) => { if (on) x[i] = true; else delete x[i]; }); this.setState({ pick: x }); };
    const grp = (t, l) => { const all = l.length && l.every((g) => s.pick[g.i]); return { t: t, b: all ? 'Clear' : 'Choose all', go: () => setPick(l.map((g) => g.i), !all), t4: l.map((g) => ({ key: 'g' + g.i, i: g.i, src: g.src, pos: g.pos, z: g.z, v: g.v, on: !!s.pick[g.i], inC: s.pick[g.i] ? 'in on' : 'in', tk: s.pick[g.i] ? 'tick on' : 'tick', lab: (g.v ? 'Video ' : 'Photo ') + (g.i + 1), go: () => { if (this.gSkip) { this.gSkip = false; return; } setPick([g.i], !s.pick[g.i]); } })) }; };
    const gT = gList.filter((g) => g.i < 24), gY = gList.filter((g) => g.i >= 24), allOn = gList.length && gList.every((g) => s.pick[g.i]);
    const chosen = G.filter((g) => s.pick[g.i]);
    const leftN = uE && !uE.own ? 300 - (uE.by.Riya || 0) : 0;
    const gp = {
      on: !s.up, close: () => this.back(), all: () => setPick(gList.map((g) => g.i), !allOn), allL: allOn ? 'Clear' : 'Choose all ' + (gList.length || ''), evN: uE.n || '', evS: leftN ? 'You can add ' + leftN + ' more, up to 1.7 GB' : 'Everyone in it will see them', cover: uE.coverP ? uE.coverP.src : '', noCov: !uE.coverP, evGo: () => this.sheet('list', { k: 'upev', t: 'Add them to' }),
      albs: uE.albums ? [{ l: 'No album', k: '' }].concat(uE.chs.filter((c) => c.k !== 'later').map((c) => ({ l: c.t, k: c.k }))).map((a) => ({ l: a.l, cls: chip(s.upAlb === a.k), go: () => { set({ upAlb: a.k }); this.chips(); } })) : null,
      src: ['Recents', 'Camera', 'WhatsApp', 'Videos', 'Screenshots'].map((a) => ({ l: a, c: this.galOf(a).length, cls: chip(s.gAlb === a), go: () => { set({ gAlb: a }); this.chips(); } })), groups: [gT.length ? grp('Today', gT) : null, gY.length ? grp('Yesterday', gY) : null].filter(Boolean), none: !gList.length, some: s.shareN < 48, someL: "You're sharing " + s.shareN + ' photos with InFrame', more: () => { const n = Math.min(48, s.shareN + 12); set({ shareN: n }); this.say(n < 48 ? '12 more shared' : 'All your photos are shared now'); }, every: () => { set({ shareN: 48 }); this.say('InFrame can see all your photos now'); },
      hint: nPick ? 'They go to ' + (uE.own ? (storeName[uE.store] ? 'your ' + storeName[uE.store] : 'your storage') : (uE.host || 'the host') + "'s storage") + ' at full size.' : 'Slide sideways across photos to choose many at once.', goC: 'btn' + (nPick ? '' : ' off'), goL: nPick ? 'Add ' + pl(nPick, 'photo') : 'Choose photos to add',
      go: () => { if (!nPick) { this.say('Tap the photos you want to add'); return; } if (leftN && nPick > leftN) { this.say('You can add ' + leftN + ' more here. Choose fewer'); return; } const d = chosen.filter((g) => g.dup && uE === E.goa); if (d.length) this.sheet('dup', { t: d.length === chosen.length ? 'These are already here' : pl(d.length, 'photo') + (d.length === 1 ? ' is' : ' are') + ' already here' }); else this.beginUp(chosen); },
      down: (x) => { const b = x.target.closest ? x.target.closest('[data-g]') : null; this.gd = b ? { x: x.clientX, y: x.clientY, a: +b.getAttribute('data-g'), on: !this.S().pick[+b.getAttribute('data-g')], m: false, was: Object.assign({}, this.S().pick) } : null; this.gSkip = false; },
      move: (x) => { const d = this.gd; if (!d) return; if (!d.m) { const dx = Math.abs(x.clientX - d.x), dy = Math.abs(x.clientY - d.y); if (dx < 14 || dx < dy) return; d.m = true; } const el = document.elementFromPoint(x.clientX, x.clientY), b = el && el.closest ? el.closest('[data-g]') : null; if (!b) return; const z = +b.getAttribute('data-g'), L = gList.map((g) => g.i), i0 = L.indexOf(d.a), i1 = L.indexOf(z), p = Object.assign({}, d.was); L.slice(Math.min(i0, i1), Math.max(i0, i1) + 1).forEach((i) => { if (d.on) p[i] = true; else delete p[i]; }); set({ pick: p }); },
      end: () => { const d = this.gd; this.gd = null; if (d && d.m) { this.gSkip = true; this.wait('gskip', 60, () => { this.gSkip = false; }); } }
    };
    const dupN = chosen.filter((g) => g.dup && uE === E.goa), rest = chosen.filter((g) => !(g.dup && uE === E.goa));
    const dp = { s: 'Same name, size and date as photos in ' + (uE.n || '') + '.', im: dupN, skipL: rest.length ? 'Skip them, add ' + rest.length : 'Skip them', skip: () => { if (rest.length) this.beginUp(rest); else { this.shut(); set({ pick: {} }); this.say('Nothing new to add'); } }, allL: 'Add all ' + chosen.length + ' anyway', all: () => this.beginUp(chosen) };
    const u = s.up || { list: [], t: 0, ev: 'goa', fin: false }, uN = u.list.length, age = (i) => u.t - i * 2, fail = u.fail || {}, landed = (i) => (u.fin || age(i) >= 10) && (!fail[i] || fail[i].st === 'ok'), okL = u.list.filter((g, i) => landed(i)), doneN = okL.length, meUp = okL.filter((g) => g.me).length;
    const xIds = Object.keys(fail).map(Number).filter((i) => (u.fin || age(i) >= 10)), openF = xIds.filter((i) => fail[i].st === 'no' || fail[i].st === 'go'), againF = openF.filter((i) => fail[i].r !== 'big'), waitF = againF.filter((i) => fail[i].st === 'no');
    const mid = Math.max(0, Math.min(Math.max(0, uN - 1), u.wait ? 0.85 : u.fin ? uN - 1.7 : u.t / 2 - 3.8)), drv = E[u.ev] && E[u.ev].own ? (storeName[E[u.ev].store] === 'MEGA' ? 'Safe in MEGA' : 'Safe in Drive') : 'Safe with ' + ((E[u.ev] || {}).host || 'the host');
    const frames = []; for (let i = Math.max(0, Math.floor(mid) - 3); i < Math.min(uN, Math.floor(mid) + 5); i++) {
      const g = u.list[i], a = u.fin ? 99 : u.wait ? -1 : age(i), bad = fail[i] && fail[i].st !== 'ok' && a >= 5, st = a < 0 ? 0 : a < 4 ? 1 : a < 7 ? 2 : a < 10 ? 3 : 4;
      frames.push({ key: 'f' + i, x: i * 162, src: g.src, pos: g.pos, z: g.z, fl: u.wait ? 'saturate(.55) brightness(.72)' : bad ? 'saturate(.1) brightness(.6)' : ['saturate(0) brightness(1.5) contrast(.45) opacity(.55)', 'saturate(.1) brightness(1.45) contrast(.55)', 'saturate(.45) brightness(1.2) contrast(.8)', 'saturate(.75) brightness(1.08) contrast(.92)', 'none'][st], look: st === 3 && !g.v && !bad, bad: !!bad, ok: st === 4 && !bad, l: u.wait ? 'Ready to go' : bad ? "Didn't go" : g.v && st >= 3 ? 'Done' : ['Next up', 'Sending', drv, 'Looking for faces', 'Done'][st], c: u.wait ? '#FFFFFF' : bad ? '#FFB3C6' : st === 4 ? '#8FE3B8' : st === 0 ? '#C9AEB6' : '#FFFFFF', me: st === 4 && !bad && g.me && me ? "You're in it" : '' });
    }
    const rollBase = Math.min(36, Math.max(uN, 36)), rollCells = []; for (let i = 0; i < rollBase; i++) { const g = okL[i], ok = !!g; rollCells.push(ok ? { key: 'r' + i, src: g.src, pos: g.pos, z: g.z } : { key: 'r' + i, src: '', pos: '', z: 1 }); }
    const up = {
      on: !!s.up, busy: !!s.up && !u.fin && !u.wait, waiting: !!s.up && !!u.wait, waitS: pl(uN, 'photo') + ', about ' + uN * 4 + " MB. They start by themselves when you're on Wi-Fi.", wifiOff: () => { set({ wifi: false }); this.runUp(); }, mobile: () => { this.runUp(); this.say('Using mobile data this time'); }, drop: () => { set({ up: null }); this.back(); this.say('Nothing was added'); }, strip: !!s.up && !(u.fin && xIds.some((i) => fail[i].st !== 'out')), rollOn: !u.wait, fin: !!s.up && u.fin, to: 'Adding to ' + ((E[u.ev] || {}).n || ''), total: uN, done: doneN, sub: me && meUp ? "You're in " + meUp + ' so far.' : 'Reading faces as they land.', x: Math.round(118 - mid * 162), frames: frames,
      finT: openF.length ? doneN + ' added. ' + openF.length + "\u00a0didn't\u00a0go." : doneN + ' added. ' + this.rollLine(doneN),
      fails: u.fin && xIds.some((i) => fail[i].st !== 'out') ? xIds.filter((i) => fail[i].st !== 'out').map((i) => { const g = u.list[i], r = fail[i].r, st = fail[i].st, own = E[u.ev] && E[u.ev].own, plc = own ? (storeName[E[u.ev].store] || 'Your storage') : ((E[u.ev] || {}).host || 'The host') + "'s storage"; return { key: 'x' + i, src: g.src, pos: g.pos, z: g.z, fl: st === 'ok' ? 'none' : 'saturate(.15)', t: st === 'ok' ? 'Added' : st === 'go' ? 'Trying again' : { net: 'No internet', drv: plc + " didn't take it", big: 'Too big to add' }[r], s: st === 'ok' ? 'Everyone can see it now.' : st === 'go' ? 'This takes a second.' : { net: 'We tried 4 times.', drv: 'It is still on your phone.', big: 'The limit is 50 MB.' }[r], no: st === 'no', ok: st === 'ok', busy: st === 'go', b: r === 'big' ? 'Leave it out' : 'Try again', lab: (r === 'big' ? 'Leave out: ' : 'Try again: ') + (this.ALT()[g.f] || 'photo'), go: r === 'big' ? () => { this.markUp([i], 'out'); this.say('Left out. It stays on your phone'); } : () => this.retryUp([i]) }; }) : null,
      both: waitF.length > 1 ? (waitF.length === 2 ? 'Try both again' : 'Try all ' + waitF.length + ' again') : '', bothGo: () => this.retryUp(waitF), leave: againF.length ? () => { this.markUp(againF, 'out'); this.say('Left out. ' + (againF.length === 1 ? 'It stays' : 'They stay') + ' on your phone', () => { this.markUp(againF, 'no'); set({ toast: null }); }); } : null, noLeave: !againF.length, seeC: (waitF.length > 1 ? 'btn2' : 'btn') + ' grow', leaveL: againF.length === 1 ? 'Leave it out' : 'Leave them out', finS: (meUp && me ? "You're in " + meUp + ' of them. ' : '') + 'Everyone in ' + ((E[u.ev] || {}).n || '') + ' can see them now.', rollT: doneN >= 36 ? 'One full roll' : 'This roll', rollN: Math.min(36, doneN) + ' of 36', roll: rollCells, extra: uN > 36 && doneN > 36 ? (doneN - 36) + ' more ' + (doneN === 37 ? 'starts' : 'start') + ' the next roll.' : '',
      cur: againF.length && u.fin ? u.list[againF[0]].src : uN ? u.list[Math.min(uN - 1, Math.floor(u.t / 2))].src : 'img/jump.jpg', bar: !u.fin && !u.wait, pct: (uN ? Math.round(doneN / uN * 100) : 0) + '%', pillL: u.wait ? 'Waiting for Wi-Fi to add ' + uN : u.fin ? pl(againF.length, 'photo') + " didn't go" : 'Adding ' + doneN + ' of ' + uN, hideL: u.fin ? 'Close' : 'Hide', hide: () => { const fin = this.S().up && this.S().up.fin; this.back(); if (fin && !againF.length) this.setState({ up: null }); },
      stop: () => { const d = doneN; this.halt('up'); if (!d) { set({ up: null }); this.back(); this.say('Stopped. Nothing was added'); return; } const cut = u.list.filter((g, i) => age(i) >= 10).length, f2 = {}; Object.keys(fail).forEach((i) => { if (+i < cut) f2[i] = fail[i]; }); this.setState({ up: Object.assign({}, u, { list: u.list.slice(0, cut), fail: f2, had: Object.keys(f2).length }) }, () => this.finUp()); }, again: () => set({ up: null, pick: {} }), see: () => { const id = u.ev; if (!againF.length) this.setState({ up: null }); this.nav('event', { ev: id, filter: 'all', stack: ['events'] }); }
    };

    // ----- viewer -----
    const V = s.vw, vE = V ? E[V.ev] || e : e, vp = V ? this.find(vE, V.ids[V.i]) || this.find(E[evOf(V.ids[V.i])], V.ids[V.i]) : null, vEv = vp ? E[evOf(vp.id)] : e, vCh = vp ? vEv.chs.find((c) => this.ALLPH(c).some((p) => p.id === vp.id)) : null;
    const slide = (i, x) => { const p = V && V.ids[i] ? this.find(E[evOf(V.ids[i])], V.ids[i]) : null; if (!p) return null; const b = this.box(p); return { key: p.id, cur: x ? 'no' : 'yes', x: x, y: b.y, h: b.h, src: p.src, alt: p.alt, pos: p.pos, z: p.z, vid: p.v || '', anim: !x && p.v && s.vplay ? 'transition: transform 9s linear; transform: scale(' + (p.z * 1.12) + ')' : '' }; };
    const fv = vp ? !!s.fav[vp.id] : false, canDel = vp && (vEv.own || vp.by === 'Riya');
    const secsOf = (x) => { const q = (x || '0:14').split(':'); return +q[0] * 60 + +q[1]; }, atS = Math.floor(s.vt / 100 * secsOf(vp ? vp.v || '0:14' : ''));
    const strip = V ? V.ids.map((id, i) => { const p = this.find(E[evOf(id)], id); return p ? { key: id, src: p.src, pos: p.pos, z: p.z, bc: i === V.i ? '#FFFFFF' : 'transparent', o: i === V.i ? 1 : 0.55, lab: 'Go to photo ' + (i + 1), go: () => { this.halt('vid'); this.setState({ vw: Object.assign({}, V, { i: i }), burst: 0, vplay: false, vt: 0 }); } } : null; }).filter(Boolean) : [];
    const vw = {
      on: !!V && !!vp, src: vp ? vp.src : 'img/jump.jpg', slides: V ? [slide(V.i - 1, -406), slide(V.i, 0), slide(V.i + 1, 406)].filter(Boolean) : [], ui: !s.bare, title: vp ? (vCh ? vCh.t : '') : '', sub: vp ? [vCh && vCh.d.indexOf('Files') < 0 ? vCh.d : 'No date on the file', vp.t].filter(Boolean).join(', ') + ' · ' + (vp.by === 'Riya' ? 'from you' : 'from ' + vp.by) : '',
      strip: strip, fx: V ? -V.i * 50 : 0, pO: V && V.i > 0 ? 0.9 : 0.25, nO: V && V.i < V.ids.length - 1 ? 0.9 : 0.25, prev: () => this.goPhoto(-1), next: () => this.goPhoto(1), close: () => this.closeView(), down: (x) => this.vDown(x), move: (x) => this.vMove(x), up: () => this.vUp(),
      isFav: fv, notFav: !fv, burst: s.burst > 0, heart: I.heart, fav: () => { if (vp) this.heart(vp.id); }, save: () => this.saved(1), share: () => this.say('Opens your phone\'s share menu'), info: () => this.sheet('info', { t: 'About this ' + (vp && vp.v ? 'video' : 'photo') }), more: () => this.sheet('list', { k: 'photo', t: 'This ' + (vp && vp.v ? 'video' : 'photo') }),
      play: () => this.playVid(), playL: s.vplay ? 'Pause' : 'Play', playO: s.vplay ? 0 : 1, playD: s.vplay ? I.pause : I.play, playF: s.vplay ? '' : 'fill: currentColor', at: '0:' + String(atS).padStart(2, '0'), vp: s.vt + '%'
    };
    const seed = vp ? vp.id.charCodeAt(0) * 7 + vp.id.length * 13 + (vp.id.charCodeAt(1) || 3) : 1, faces = vp ? ({ gang: 10, 'me-group': 9, dinner: 14, lunch: 4, 'me-laugh': 5, 'me-bride': 2, 'me-garland': 2, 'me-dadi': 2, sangeet: 6, haldi: 3, dadi: 3, varmala: 2, baraat: 7, sleepy: 1, scooter: 2 }[vp.f] || (vp.me ? 1 : 0)) : 0;
    const pWho = vp ? [vp.me && me ? Object.assign(this.av('Riya'), { l: 'You' }) : null, vp.maa && s.fam.some((x) => x.id === 'maa' && x.has) ? Object.assign(this.av('Maa'), { l: 'Maa' }) : null].filter(Boolean) : [];
    const pi = vp ? Object.assign(this.av(vp.by), { byL: vp.by === 'Riya' ? 'You added this' : vp.by + ' added this', when: 'Taken ' + (vCh && vCh.d.indexOf('Files') < 0 ? vCh.d + (vp.t ? ', ' + vp.t : '') : 'on a day the file does not say'), rows: [{ l: vEv.albums ? 'Album' : 'Day', v: vCh ? (vEv.id === 'goa' ? 'Day ' + (vEv.chs.indexOf(vCh) + 1) + ', ' : '') + vCh.t : '' }, { l: 'Event', v: vEv.n }, { l: 'Faces', v: vp.v ? "Videos aren't searched" : faces ? faces + ' found' : 'None found' }, { l: vp.v ? 'Length' : 'Size', v: vp.v ? vp.v + ' · ' + (8 + seed % 30) + ' MB' : '4032 × 3024 · ' + (2 + (seed % 27) / 10).toFixed(1) + ' MB' }], who: pWho.length ? pWho : null, noWho: pWho.length ? '' : vp.v ? "We only look for faces in photos." : 'Nobody you look for is in this one.' }) : { src: '', ini: '', byL: '', when: '', rows: [], who: null, noWho: '' };

    // ----- sheets -----
    const x = s.sx, sk = s.sheet, item = (l, d, go, o) => Object.assign({ l: l, d: d, go: go, s: '', c: 'var(--ink)', on: false }, o || {});
    let items = [], shS = x.s || '';
    if (sk === 'list' && x.k === 'photo' && vp) {
      items = [item(fv ? 'Remove from favourites' : 'Add to favourites', I.heart, () => { this.shut(); this.heart(vp.id); }), item('Save to your phone', I.save, () => { this.shut(); this.saved(1); })];
      if (vEv.own && !vp.v) items.push(item('Use as the event cover', I.pic, () => { const was = s.cov[vEv.id]; this.merge('cov', { [vEv.id]: vp.id }); this.shut(); this.say('This is the cover now', () => { this.merge('cov', { [vEv.id]: was }); set({ toast: null }); }); }, { on: s.cov[vEv.id] === vp.id }));
      if (canDel) items.push(item('Delete for everyone', I.trash, () => this.askDelete([vp.id], vEv), { c: 'var(--bad)' }));
    }
    if (sk === 'list' && x.k === 'fam') {
      const fm = s.fam.find((q) => q.id === x.id) || {};
      items = [item('Change name', I.edit, () => { this.sheet('name', { k: 'famEdit', id: fm.id, t: 'Change name' }); set({ nmV: fm.n, nmRel: fm.r }); }), item(fm.has ? 'Use another photo' : 'Add a photo', I.cam, () => this.startSelfie(fm.id)), item('Remove ' + fm.n, I.trash, () => { const was = s.fam; this.setState({ fam: s.fam.filter((q) => q.id !== fm.id), who: 'riya' }); this.shut(); this.say(fm.n + ' removed. Event photos stay', () => set({ fam: was, toast: null })); }, { c: 'var(--bad)' })];
    }
    if (sk === 'list' && x.k === 'role') {
      const cur = s.roles[e.id + x.n] || 'Guest', r = (v) => () => { this.merge('roles', { [e.id + x.n]: v }); this.shut(); this.say(x.n + ' is a ' + v.toLowerCase() + ' now'); };
      items = [item('Guest', I.user, r('Guest'), { s: 'Can see and add photos', on: cur === 'Guest' }), item('Co-host', I.star, r('Co-host'), { s: 'Can also invite, delete and change settings', on: cur === 'Co-host' }), item('Remove from this event', I.out, () => { this.merge('kicked', { [e.id + x.n]: true }); this.shut(); this.say(x.n + ' removed. Their photos stay', () => { this.merge('kicked', { [e.id + x.n]: false }); set({ toast: null }); }); }, { c: 'var(--bad)' })];
    }
    if (sk === 'list' && x.k === 'upev') items = [goa, zo, wd, dw, dd].concat(s.made.map((m) => E[m.id])).filter(Boolean).map((v) => item(v.n, v.kind === 'Trip' ? I.palm : v.kind === 'Wedding' ? I.ringic : I.cake, () => { if (v.canAdd) { set({ upEv: v.id, upAlb: '' }); this.shut(); } else this.sheet('store', { ev: v.id, back: 'up' }); }, { s: v.canAdd ? (v.state === 'live' ? 'Happening now' : v.dates) : 'Pick where photos are kept first', on: s.upEv === v.id }));
    if (sk === 'list' && x.k === 'trippin') items = [item('Open the plan in Trippin', I.trip, () => { this.shut(); this.say('Opens Goa in Trippin'); }, { s: 'Six days, from Palolem to Panjim' }), item('Today: Arambol', I.clock, () => { this.shut(); this.say('Opens today in Trippin'); }, { s: 'Days here follow your trip plan' })];
    const S1 = { invite: 'Invite people', rolls: 'Who added what', limit: 'What each guest can add', store: 'Where photos are kept', mega: 'Connect MEGA' };
    const sh = {
      on: !!sk, cls: s.shOut ? 'shout' : 'shin', t: x.t || S1[sk] || '', s: shS, close: shut, invite: sk === 'invite', rolls: sk === 'rolls', info: sk === 'info', list: sk === 'list', ask: sk === 'ask', dup: sk === 'dup', name: sk === 'name', limit: sk === 'limit', store: sk === 'store', mega: sk === 'mega',
      items: items, no: x.no || 'Cancel', yesL: x.yes || 'Yes', yes: () => { if (x.type && s.typed.trim() !== 'DELETE') { this.say('Type DELETE to be sure'); return; } if (x.go) x.go(); }, type: !!x.type, typed: s.typed, onType: (q) => set({ typed: q.target.value }), yesC: 'btn grow' + (x.type && s.typed.trim() !== 'DELETE' ? ' off' : ''), yesS: x.soft ? '' : 'background: var(--bad); color: var(--bg)'
    };
    const mails = s.mail.split(/[\s,;]+/).filter(Boolean), okM = mails.length && mails.every((m) => /^[^@]+@[^@]+\.[^@]+$/.test(m)), cd = (e.code || 'ABCD-2345').split('-');
    const iv = {
      on: sw.code, off: !sw.code, host: !!e.own, c1: cd[0], c2: cd[1], offS: e.own ? 'Turn it on in event settings, or invite people by email.' : 'Ask ' + e.host + ' to invite people.', share: () => this.say("Opens your phone's share menu"), copy: () => { set({ copied: true }); this.wait('copy', 2200, () => this.setState({ copied: false })); }, copyL: s.copied ? 'Copied' : 'Copy link',
      mail: s.mail, onMail: (q) => set({ mail: q.target.value, mailErr: '' }), err: s.mailErr, gC: chip(s.mailRole === 'Guest'), cC: chip(s.mailRole === 'Co-host'), g: () => set({ mailRole: 'Guest' }), c: () => set({ mailRole: 'Co-host' }), sendC: 'btn grow' + (mails.length ? '' : ' off'), sendL: mails.length > 1 ? 'Send ' + mails.length + ' invites' : 'Send invite', roleS: s.mailRole === 'Guest' ? 'Guests can see and add photos.' : 'Co-hosts can also invite, delete and change settings.',
      send: () => { if (!mails.length) { set({ mailErr: 'Type an email address first.' }); return; } if (!okM) { set({ mailErr: 'One of these is not an email address.' }); return; } set({ mail: '' }); this.say('Invite sent to ' + pl(mails.length, 'person', 'people')); }
    };
    const rollRows = Object.keys(e.by).filter((n) => e.by[n] > 0).sort((a, b) => e.by[b] - e.by[a]).map((n) => { const v = e.by[n], full = Math.floor(v / 36), r = v % 36; const cells = []; for (let i = 0; i < Math.ceil(v / 36); i++) cells.push(i < full ? '100%' : Math.round(r / 36 * 100) + '%'); return Object.assign(this.av(n), { n: n === 'Riya' ? 'You' : n, v: v, cells: cells, s: (full ? pl(full, 'full roll') + ', ' : '') + r + ' of 36 on ' + (full ? 'the next' : 'the first') }); });
    const nmK = x.k, relKs = ['Mother', 'Father', 'Partner', 'Daughter', 'Son', 'Grandparent'], okNm = s.nmV.trim().length > 0;
    const nm = {
      l: { fam: 'Their name', famEdit: 'Their name', album: 'Album name', server: 'Server address', me: 'Your name', event: 'Event name' }[nmK] || 'Name', v: s.nmV, on: (q) => set({ nmV: q.target.value }), ph: { fam: 'Papa', album: 'Beach day', server: 'photos.yourhome.example', famEdit: '', me: '', event: '' }[nmK] || '', rel: nmK === 'fam' || nmK === 'famEdit', rels: relKs.map((r) => ({ l: r, cls: chip(s.nmRel === r), go: () => set({ nmRel: s.nmRel === r ? '' : r }) })), goC: 'btn' + (okNm ? '' : ' off'), goL: nmK === 'fam' ? 'Next: add their photo' : nmK === 'album' ? 'Make the album' : 'Save',
      go: () => {
        const v = s.nmV.trim(); if (!v) { this.say('Type a name first'); return; }
        if (nmK === 'fam') { const id = 'f' + Date.now(); this.setState({ fam: s.fam.concat([{ id: id, n: v, r: s.nmRel, src: '', has: false }]) }); this.startSelfie(id); return; }
        if (nmK === 'famEdit') this.setState({ fam: s.fam.map((q) => (q.id === x.id ? Object.assign({}, q, { n: v, r: s.nmRel }) : q)) });
        if (nmK === 'album') this.merge('albs', { [e.id]: albs.concat([v]) }); if (nmK === 'me') this.setState({ name: v }); if (nmK === 'event') this.merge('names', { [e.id]: v });
        this.shut(); this.say(nmK === 'server' ? 'Server changed. Sign in again to use it' : nmK === 'album' ? 'Album ready' : 'Saved');
      }
    };
    const lm = { f: !!limF, g: !!limG, fs: limF ? 'sw on' : 'sw', gs: limG ? 'sw on' : 'sw', fv: limF, gv: limG, tf: () => this.merge('limF', { [e.id]: limF ? 0 : 300 }), tg: () => this.merge('lim', { [e.id]: limG ? 0 : 2 }), fm: () => this.merge('limF', { [e.id]: Math.max(50, limF - 50) }), fp: () => this.merge('limF', { [e.id]: limF + 50 }), gm: () => this.merge('lim', { [e.id]: Math.max(1, limG - 1) }), gp: () => this.merge('lim', { [e.id]: limG + 1 }) };
    const soE = E[x.ev] || e, soCur = s.soPick || (soE.stOk && soE.store !== 'host' ? soE.store : '');
    const so = { rows: storeRow(soCur, (k) => set({ soPick: k }), 'store', x), has: !!(soCur && s.acc[soCur]), nC: chip(s.soFold === 'new'), eC: chip(s.soFold !== 'new'), nGo: () => set({ soFold: 'new' }), eGo: () => set({ soFold: 'old' }), isN: s.soFold === 'new', isE: s.soFold !== 'new', folder: 'InFrame · ' + (soE.n || ''), linkL: soCur === 'mega' ? 'MEGA folder link' : 'Google Drive folder link', link: s.soLink, onLink: (q) => set({ soLink: q.target.value }), goC: 'btn' + (soCur && s.acc[soCur] ? '' : ' off'), goL: 'Keep photos here', go: () => { if (!soCur || !s.acc[soCur]) { this.say('Pick a place first'); return; } if (s.soFold !== 'new' && !s.soLink.trim()) { this.say('Paste the folder link first'); return; } this.merge('store', { [soE.id]: soCur }); set({ soPick: '', soFold: 'new' }); this.shut(); if (x.back === 'up') set({ upEv: soE.id, upAlb: '' }); this.say(soE.n + ' can take photos now'); } };
    const mg = { mail: s.mgMail, pw: s.mgPw, type: s.mgShow ? 'text' : 'password', eyeL: s.mgShow ? 'Hide password' : 'Show password', eyeD: s.mgShow ? I.eyeoff : I.eye, eye: () => set({ mgShow: !s.mgShow }), onMail: (q) => set({ mgMail: q.target.value }), onPw: (q) => set({ mgPw: q.target.value }), goC: 'btn' + (s.mgMail && s.mgPw ? '' : ' off'), go: () => { if (!s.mgMail || !s.mgPw) { this.say('Type your email and password first'); return; } this.merge('acc', { mega: true }); set({ mgPw: '', mgShow: false }); if (x.back === 'store') { set({ soPick: 'mega' }); this.sheet('store', { ev: x.ev, back: x.back2 }); } else { if (x.back === 'ne') setNe({ store: 'mega' }); this.shut(); this.say('MEGA connected'); } } };

    // ----- selfie flow -----
    const F = s.sf || { who: 'riya', ph: 'ready', n: 0, prog: 0 }, fWho = s.fam.find((q) => q.id === F.who), self = F.who === 'riya', fN = self ? 'you' : fWho ? fWho.n : '', tot = this.sfTotal(F), cam = F.ph === 'ready' || F.ph === 'look';
    const set0 = self ? [['me-laugh'], ['me-dance'], ['me-petals'], ['me-bride'], ['me-jalebi'], ['me-garland'], ['me-group'], ['me-laugh', 1.6], ['me-dance', 1.5], ['me-bride', 1.5, '26% 36%']] : [['me-garland'], ['me-group'], ['me-garland', 1.7, '78% 24%'], ['me-group', 1.8, '80% 48%'], ['me-garland', 1.35, '70% 45%']];
    const pileP = [[14, 22, -10], [188, 6, 8], [100, 84, -3], [6, 262, 7], [196, 254, -8], [96, 326, 5], [40, 150, 11], [176, 132, -6], [22, 336, -5], [110, 190, 3]];
    const G2 = self ? [[16, 0, 184, 170], [203, 0, 171, 170], [16, 173, 118, 138], [137, 173, 118, 138], [258, 173, 116, 138], [16, 314, 160, 128], [179, 314, 195, 128], [16, 445, 118, 114], [137, 445, 118, 114], [258, 445, 116, 114]] : [[16, 10, 358, 210], [16, 223, 176, 150], [195, 223, 179, 150], [16, 376, 176, 130], [195, 376, 179, 130]];
    const shown = F.ph === 'grid' ? set0.length : Math.ceil(F.n / Math.max(1, tot) * set0.length), grid = F.ph === 'grid';
    const pr = set0.slice(0, shown).map((q, i) => { const pp = pileP[i], gg = G2[i], ps = q[2] || POS[q[0]]; return { key: 'p' + i, src: 'img/' + q[0] + '.jpg', alt: this.ALT()[q[0]], pos: ps, z: q[1] || 1, x: grid ? gg[0] : pp[0], y: grid ? gg[1] : pp[1], w: grid ? gg[2] : 190, h: grid ? gg[3] : 224, r: grid ? 0 : pp[2], pad: grid ? '0px' : '8px 8px 24px', rad: grid ? '3px' : '7px', sh: grid ? 'none' : '0 10px 24px rgba(38,9,15,.3)', td: grid ? i * 35 + 'ms' : '0ms' }; });
    const sfClose = () => { this.halt('sf'); const fst = F.first; set({ sf: null }); if (fst) this.nav('events'); };
    const sf = {
      on: !!s.sf, aria: 'Take a selfie', bg: cam ? '#12090C' : 'var(--hero)', fg: cam ? '#FFFFFF' : 'var(--ht)', cam: cam, ready: F.ph === 'ready', look: F.ph === 'look', show: F.ph === 'pile' || F.ph === 'grid', none: F.ph === 'none', done: !!F.done, skip: !!F.first, close: sfClose,
      src: self ? 'img/self.jpg' : F.who === 'maa' ? 'img/maa.jpg' : '', noSrc: !self && F.who !== 'maa', alt: self ? 'You, in the camera' : '', pos: self ? '57% 46%' : '50% 28%', z: self ? 1.42 : 1.1, breathe: F.ph === 'ready' ? 'breathe' : '', flash: F.ph === 'look', off: Math.round(898.5 * (1 - (F.prog || 0) / 100)),
      t: self ? (F.first ? 'Hi ' + first + '. Show us your face' : 'Fill the circle') : 'A clear photo of ' + fN, s: self ? "We only use it to find your photos. Other guests never see it." : "We only use it to find " + fN + "'s photos. Nobody else sees it.", tips: self ? ['Face the light', 'No sunglasses', 'Just you'] : ['Face the light', 'No sunglasses', 'Just ' + fN], shoot: () => this.shoot(), shootL: 'Take the photo',
      totL: '1,284', nowL: num(Math.round((F.prog || 0) / 100 * 1284)) + ' checked', str: ['haldi', 'sangeet', 'dinner', 'band', 'mehndi', 'varmala', 'gate', 'haldi', 'sangeet', 'dinner', 'band', 'mehndi', 'varmala', 'gate'].map((q) => ({ src: 'img/' + q + '.jpg', pos: POS[q] })),
      foundF: grid ? '41px' : '36px', foundT: grid ? (self ? 'Found you' : 'Found ' + fN) : self ? 'Is this you?' : 'Is this ' + fN + '?', foundS: grid ? "at Meera & Dev's wedding" : F.n < 8 ? "Here's one" : F.n < tot * 0.6 ? 'And another' : 'Nearly there', pr: pr, n: F.n, see: () => { this.halt('sf'); set({ sf: null }); this.nav('event', { ev: 'wedding', filter: self ? 'me' : 'maa', stack: ['events'] }); }, seeL: 'See all ' + tot, again: () => { set({ sf: Object.assign({}, F, { ph: 'pile', n: 0, done: false }) }); if (this.rm()) set({ sf: Object.assign({}, F, { ph: 'grid', n: tot, done: true }) }); else this.count(tot); }, noneS: "We'll look for " + fN + ' in every photo from now on, and in the ones already there.'
    };

    // ----- recap -----
    const ri = s.rec, rBg = ['var(--hero)', 'var(--a)', 'var(--hero)', 'var(--a)', '#0B0708', 'var(--hero)'][Math.max(0, ri)], rFg = ['var(--ht)', 'var(--at)', 'var(--ht)', 'var(--at)', '#FFFFFF', 'var(--ht)'][Math.max(0, ri)];
    const wall = [['haldi', -30, 70, 150, 172, -8], ['baraat', 118, 56, 150, 172, 4], ['varmala', 256, 76, 150, 172, 9], ['mehndi', -14, 236, 146, 168, 6], ['sangeet', 128, 226, 152, 174, -5], ['me-bride', 262, 244, 146, 168, -9], ['dinner', 60, 390, 150, 172, 7], ['me-group', 206, 398, 156, 178, -4]];
    const hrs = [['4', 38], ['5', 61], ['6', 92], ['7', 118], ['8', 164], ['9', 121], ['10', 77], ['11', 49], ['12', 22]];
    const rGo = (i) => () => { if (this.recHeld) { this.recHeld = false; return; } this.goRec(i); }, rEnd = () => { this.halt('rec'); this.halt('recN'); set({ rec: -1 }); };
    const rc = {
      on: ri >= 0, bg: rBg, fg: rFg, top: ri === 4 ? '#FFFFFF' : rFg, name: wd ? wd.n : '', c1: ri === 0, c2: ri === 1, c3: ri === 2, c4: ri === 3, c5: ri === 4, c6: ri === 5, zones: ri < 5, nw: ri === 1 ? '64px' : '280px', count: num(s.recN || 1284), close: rEnd,
      wall: wall.map((w, i) => ({ src: 'img/' + w[0] + '.jpg', pos: POS[w[0]], x: w[1], y: w[2] + 22, w: w[3], h: w[4], r: w[5], dl: i * 130 + 'ms' })), best: (q) => { const el = q.currentTarget; rEnd(); if (wd) this.open(['sg1'], 0, el, 'wedding'); },
      pod: [['Kabir', 141, 262, '360ms'], ['Aarav', 214, 398, '0ms'], ['Zoya', 187, 346, '180ms'], ['You', 52, 98, '520ms']].map((p, i) => Object.assign(this.av(p[0]), { n: p[0], v: p[1], h: p[2], dl: p[3], bg: i === 1 ? 'var(--a)' : 'var(--hk)' })), hrs: hrs.map((h, i) => ({ l: h[0], h: Math.round(h[1] / 164 * 190), bg: h[0] === '8' ? (look === 'night' ? '#FFFFFF' : look === 'clean' ? 'var(--p)' : 'var(--p)') : 'color-mix(in srgb,var(--at) 26%,transparent)', dl: i * 60 + 'ms' })),
      pile: [['me-petals', 14, 30, -9], ['me-dance', 222, 16, 8], ['me-group', 20, 190, 7], ['me-bride', 216, 186, -7], ['me-garland', 118, 208, 3], ['me-jalebi', 116, 14, -2], ['me-laugh', 120, 108, 4]].map((p, i) => ({ src: 'img/' + p[0] + '.jpg', pos: POS[p[0]], x: p[1], y: p[2], r: p[3], dl: i * 90 + 'ms' })), saveL: 'Save all ' + (wd ? wd.me : 47), saveAll: () => this.saved(wd ? wd.me : 47), replay: rGo(0), share: () => this.say("Opens your phone's share menu"),
      prev: rGo(ri - 1), next: rGo(ri + 1), hold: () => { this.recHeld = false; this.recDown = Date.now(); if (ri >= 0 && ri < 5) { this.recStop(); set({ recHold: true }); } }, rel: () => { this.recHeld = !!this.recDown && Date.now() - this.recDown > 450; this.recDown = 0; if (this.S().recHold) { set({ recHold: false }); this.recGo(); } },
      segs: [0, 1, 2, 3, 4, 5].map((i) => ({ w: i <= ri ? '100%' : '0%', an: i === ri && ri < 5 ? 'animation: fill 6s linear' + (s.recHold ? '; animation-play-state: paused' : '') : '' }))
    };

    // ----- shell -----
    const T4 = [['events', 'Events', I.prints], ['you', 'You', I.me], ['add', 'Add photos', ''], ['people', 'People', I.users], ['me', 'Me', I.user]];
    const wel = [['me-petals', -22, 12, 156, 180, -9], ['gang', 116, -14, 160, 184, 4], ['me-boat', 254, 26, 156, 180, 10], ['sangeet', 14, 176, 160, 184, 6], ['jump', 214, 186, 160, 184, -6]];
    return {
      rootCls: 'app t-' + look, setRoot: this.setRoot, setEv: this.setEv, setDock: this.setDock, setView: this.setView, setTrack: this.setTrack, qr: this.qr(),
      lgA: s.logo === 'A', lgB: s.logo === 'B', lgC: s.logo === 'C', pickA: () => set({ logo: 'A' }), pickB: () => set({ logo: 'B' }), pickC: () => set({ logo: 'C' }), lgBgA: s.logo === 'A' ? 'var(--soft)' : 'transparent', lgBgB: s.logo === 'B' ? 'var(--soft)' : 'transparent', lgBgC: s.logo === 'C' ? 'var(--soft)' : 'transparent',
      isEvents: sc === 'events' || (sc === 'add' && s.stack[s.stack.length - 1] === 'events'), isEvent: sc === 'event', isYou: sc === 'you', isPeople: sc === 'people', isMe: sc === 'me', isNotifs: sc === 'notifs', isSettings: sc === 'settings', isNew: sc === 'new', isJoin: sc === 'join', isAdd: sc === 'add', isWelcome: sc === 'welcome',
      isSub: ['notifs', 'settings', 'new', 'join'].indexOf(sc) >= 0, subTitle: { notifs: 'Notifications', settings: e.own ? 'Event settings' : 'Event details', new: 'New event', join: 'Join an event' }[sc] || '', back: () => { if (sc === 'new') set({ ne: null }); if (sc === 'join') set({ jPh: 'ask', jErr: '', code: '' }); this.back(); },
      hasGoa: !!goa, heroPrints: heroPrints, goaName: goa ? goa.n : '', heroLine: heroLine, heroDays: ['23', '24', '25', '26', '27', '28'].map((l, i) => ({ l: l, bg: i < 4 ? (look === 'night' ? 'var(--p)' : 'var(--ht)') : 'var(--hk)' })), heroCta: me ? 'See the ' + (added ? 6 + added.me : 6) + ' of you' : "Find my photos", heroGo: me ? openEv('goa', 'me') : () => this.startSelfie('riya'), openGoa: openEv('goa'), goaAvs: goa ? goa.people.map((n) => this.av(n)) : [],
      openRolls: () => { if (sc === 'events') set({ ev: 'goa' }); this.sheet('rolls'); }, invited: s.invite && !s.joined, kabirA: this.av('Kabir'), zoyaA: this.av('Zoya'), selfA: this.av('Riya'), acceptInv: joinDiw, declineInv: () => { set({ invite: false }); this.say("You said no to Diwali at Kabir's", () => set({ invite: true, toast: null })); },
      hasZoya: !!zo, zoyaName: zo ? zo.n : '', openZoya: openEv('zoya'), zoyaTodo: !!zo && !zo.stOk, zoyaReady: !!zo && !!zo.stOk, zoyaKept: zo && zo.stOk ? 'Photos go to ' + storeName[zo.store] : '', zoyaStore: () => this.sheet('store', { ev: 'zoya' }), madeRows: madeRows,
      hasWedding: !!wd, wedCover: s.cov.wedding && wd ? wd.coverP.src : 'img/me-bride.jpg', wedName: wd ? wd.n : '', wedOpenL: 'Open ' + (wd ? wd.n : ''), wedLine: wd ? wd.dates + (me ? ". You're in " + wd.me : '') : '', openWedding: openEv('wedding'), goRecap: () => this.goRec(0), overRows: overRows, goNew: () => { set({ ne: null }); this.nav('new'); }, goJoin: nav('join', { jPh: 'ask', code: '', jErr: '' }),
      ev: ev, onEvScroll: onEvScroll, notPicking: !picking, picking: picking, selL: nSel ? nSel + ' chosen' : 'Tap photos', selStop: () => set({ picking: false, sel: {} }), selStart: () => set({ picking: true, sel: {} }), selAll: () => { const o = {}; (sc === 'you' ? youIds : evIds).forEach((i) => { o[i] = 1; }); set({ sel: o }); }, selActs: selActs, flipSort: () => { this.merge('sort', { [e.id]: newest ? 'old' : 'new' }); set({ chI: 0 }); },
      showMe: () => { setF('me')(); }, takeSelfie: () => this.startSelfie('riya'), openInvite: () => this.sheet('invite'), goSettings: nav('settings'), openTrippin: () => this.sheet('list', { k: 'trippin', t: 'Planned in Trippin' }), evStore: () => this.sheet('store', { ev: e.id }), evAdd: goAdd(e.id), blanks: [{ x: 6, y: 20, r: -9, l: '', dl: '0ms' }, { x: 206, y: 14, r: 8, l: '', dl: '110ms' }, { x: 104, y: 30, r: -2, l: 'The first photo goes here', dl: '220ms' }],
      showDock: ev.has && !picking && vis.length > 0, dockDown: (q) => { this.dd = { x: q.clientX, on: false }; }, dockMove: (q) => { if (!this.dd) return; if (!this.dd.on && Math.abs(q.clientX - this.dd.x) < 8) return; this.dd.on = true; const i = dockAt(q); if (vis.indexOf(dockV[i]) !== this.S().chI) jumpD(i, false); }, dockUp: () => { this.dd = null; },
      whoRow: [{ l: 'You', on: who === 'riya', go: () => set({ who: 'riya', sel: {}, picking: false }), k: 'Riya', src: me ? 'img/self.jpg' : '', ini: me ? '' : first.charAt(0) }].concat(s.fam.map((q) => ({ l: q.n, on: who === q.id, go: () => set({ who: q.id, sel: {}, picking: false }), src: q.src ? 'img/' + q.src + '.jpg' : '', ini: q.src ? '' : q.n.charAt(0).toUpperCase() }))).map((q) => Object.assign(q, { ring: q.on ? 'var(--p)' : 'transparent', fg: q.on ? 'var(--pk)' : 'var(--sub)' })), you: you, addFam: addFam, openMemory: openEv('dadi'),
      hasSelf: me, noSelf: !me, firstName: first, selfLine: me ? 'Found in ' + sumOf('me') + ' photos' : 'No selfie yet, so we can\'t find your photos', selfBars: selfBars, selfBtn: me ? 'Take a new selfie' : 'Take a selfie', famRows: famRows,
      name: s.name, editName: () => { this.sheet('name', { k: 'me', t: 'Your name' }); set({ nmV: s.name }); }, looks: looks, accRows: accRows, wfOn: s.wifi, wfSw: s.wifi ? 'sw on' : 'sw', wfS: s.wifi ? 'New photos wait for Wi-Fi' : 'Mobile data is fine too', wfGo: () => { set({ wifi: !s.wifi }); if (s.wifi && s.up && s.up.wait) this.runUp(); }, meRows: meRows, signOut: () => this.sheet('ask', { t: 'Sign out of InFrame?', s: 'Your events and photos stay as they are. This phone stops getting notifications.', no: 'Stay', yes: 'Sign out', soft: true, go: () => { this.setState({ sheet: '', selfie: false, screen: 'welcome', stack: [] }); } }), delAccount: () => { set({ typed: '' }); this.sheet('ask', { t: 'Delete your account?', s: 'Your selfies, your family and your connected storage are deleted. Events you own go for everyone. Photos in your Drive or MEGA stay, and so does your sign-in for SpendLog and Trippin.', no: 'Keep it', yes: 'Delete forever', type: true, go: () => { this.setState({ sheet: '', selfie: false, screen: 'welcome', stack: [], typed: '' }); this.say('Account deleted'); } }); },
      signIn: () => { this.setState({ screen: 'events', stack: [] }); this.startSelfie('riya', { first: true }); }, openServer: () => { this.sheet('name', { k: 'server', t: 'Use another server' }); set({ nmV: '' }); }, wel: wel.map((w, i) => ({ src: 'img/' + w[0] + '.jpg', pos: POS[w[0]], x: w[1], y: w[2], w: w[3], h: w[4], r: w[5], dl: i * 110 + 'ms', dl2: 300 + i * 260 + 'ms' })),
      nPrev: nPrev, nRows: nRows, tryAlert: () => { if (!s.nt[s.nSee]) { this.say('This one is off. Switch it on to get it'); return; } this.ring(s.nSee); }, es: es, ne: neO, jn: jn, gp: gp, up: up, upPill: !!s.up && (!s.up.fin || againF.length > 0) && !s.alert && sc !== 'add' && !V && ri < 0 && !s.sf && !picking && ['events', 'you', 'people', 'me', 'event'].indexOf(sc) >= 0, upOpen: () => this.nav('add'),
      showTabs: ['events', 'you', 'people', 'me', 'add'].indexOf(sc) >= 0 && !picking, tabs: T4.map((t) => ({ l: t[0] === 'add' ? 'Add photos' : t[1], a: t[1], mid: t[0] === 'add', side: t[0] !== 'add', d: t[2] || I.plus, cls: sc === t[0] ? 'tab on' : 'tab', cur: sc === t[0] ? 'page' : 'false', go: t[0] === 'add' ? (s.up && !s.up.fin ? nav('add') : goAdd(goa ? 'goa' : zo ? 'zoya' : 'wedding')) : nav(t[0]) })),
      vw: vw, pi: pi, rc: rc, sf: sf, sh: sh, iv: iv, rollRows: rollRows, rollCols: Math.max(1, ...rollRows.map((r) => r.cells.length)), dp: dp, nm: nm, lm: lm, so: so, mg: mg, al: al, ts: { on: !!s.toast, bg: V || ri >= 0 ? '#FFFFFF' : 'var(--ink)', fg: V || ri >= 0 ? '#1B0F12' : 'var(--bg)', m: s.toast ? s.toast.m : '', undo: s.toast ? s.toast.undo : null, b: picking ? 100 : sc === 'event' && !V ? 88 : V ? 150 : sk ? 24 : 92 }
    };
  }
}
