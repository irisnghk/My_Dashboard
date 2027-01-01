/* Cloud sync for the apps in this repo.
   Data is kept in a PRIVATE GitHub repo, one JSON file per app.
   The repo name and token are typed in by the user and stay in this browser's localStorage.
   Never put a token in this file: this repo is public. */
(function () {
  'use strict';
  var CONFIG_KEY = 'cloud-sync-config';
  var API = 'https://api.github.com/repos/';

  function readJSON(key) { try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; } }
  function canon(v) {
    if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
    if (v && typeof v === 'object') return '{' + Object.keys(v).sort().map(function (k) { return JSON.stringify(k) + ':' + canon(v[k]); }).join(',') + '}';
    return JSON.stringify(v === undefined ? null : v);
  }
  function same(a, b) { return canon(a) === canon(b); }
  function body(r) { var c = Object.assign({}, r); delete c.id; return canon(c); }
  function index(list) { var m = new Map(); (list || []).forEach(function (r) { m.set(String(r.id), r); }); return m; }
  function sameList(a, b) {
    var x = index(a), y = index(b);
    return x.size === y.size && Array.from(x).every(function (e) { return y.has(e[0]) && same(e[1], y.get(e[0])); });
  }

  // Three-way merge by id. base = what this browser last saw in the cloud (null on first connect).
  function merge(base, local, remote, newId) {
    var B = index(base), L = index(local), R = index(remote), out = [], extra = [];
    var remoteBodies = new Set((remote || []).map(body));
    R.forEach(function (r, id) {
      var l = L.get(id), b = B.get(id);
      if (!l) { if (!b || !same(b, r)) out.push(r); return; }   // deleted here, unless changed elsewhere
      if (same(l, r) || (b && same(l, b))) { out.push(r); return; }
      if (b) { out.push(l); return; }                            // changed here
      out.push(r);                                              // same id, unrelated records: keep both
      if (!remoteBodies.has(body(l))) extra.push(Object.assign({}, l, { id: newId() }));
    });
    L.forEach(function (l, id) {
      if (R.has(id)) return;
      var b = B.get(id);
      if (b && same(b, l)) return;                               // deleted elsewhere
      if (!base && remoteBodies.has(body(l))) return;            // first connect: already there
      out.push(l);
    });
    return out.concat(extra);
  }

  function encode(text) {
    var bytes = new TextEncoder().encode(text), s = '';
    for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s);
  }
  function decode(b64) {
    return new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, '')), function (c) { return c.charCodeAt(0); }));
  }

  function request(cfg, path, options) {
    options = options || {};
    return fetch(API + cfg.repo + path, {
      method: options.method || 'GET', body: options.body, cache: 'no-store',
      headers: { Authorization: 'Bearer ' + cfg.token, Accept: 'application/vnd.github+json' }
    }).catch(function () { throw new Error('連唔到網絡，遲啲會再試'); });
  }
  function explain(status) {
    if (status === 401) return 'Token 無效或者過咗期，請重新連接';
    if (status === 403) return 'Token 冇足夠權限（要 Contents: Read and write），或者用量暫時到頂';
    if (status === 404) return '搵唔到 repo，或者 token 冇權限入去';
    return 'GitHub 出錯（' + status + '）';
  }
  async function checkRepo(cfg) {
    var r = await request(cfg, '');
    if (!r.ok) throw new Error(explain(r.status));
    if ((await r.json()).private !== true) throw new Error('呢個 repo 係 public，任何人都睇到。請用 private repo');
  }

  /* app: { name, mount, get(), set(list), busy(), pristine(), newId() } */
  function init(app) {
    var baseKey = 'cloud-sync-base:' + app.name, file = '/contents/' + app.name + '.json';
    var savedBase = readJSON(baseKey);      // kept per tab, so it always matches this tab's data
    var running = false, again = false, timer, ui = {};

    function config() { var c = readJSON(CONFIG_KEY); return c && c.repo && c.token ? c : null; }
    function baseFor(cfg) { return savedBase && savedBase.repo === cfg.repo ? savedBase.items : null; }
    function storeBase() {
      if (savedBase) localStorage.setItem(baseKey, JSON.stringify(savedBase)); else localStorage.removeItem(baseKey);
    }
    function setBase(cfg, items) { savedBase = { repo: cfg.repo, items: JSON.parse(JSON.stringify(items)) }; storeBase(); }

    async function attempt(cfg) {
      var res = await request(cfg, file), remote = null, sha;
      if (res.status === 404) await checkRepo(cfg);
      else if (!res.ok) throw new Error(explain(res.status));
      else {
        var j = await res.json(); sha = j.sha;
        try { remote = JSON.parse(decode(j.content)); } catch (e) { remote = null; }
        if (!Array.isArray(remote)) throw new Error('雲端檔案格式有問題，未有改動任何資料');
      }
      if (app.busy()) return 'busy';
      var pristine = app.pristine();
      var local = pristine && remote ? [] : app.get();
      var merged = merge(remote ? baseFor(cfg) : null, local, remote || [], app.newId);
      if (pristine || !sameList(merged, app.get())) app.set(merged);
      if (remote) setBase(cfg, remote);
      if (remote && sameList(merged, remote)) return 'ok';
      var sent = JSON.parse(JSON.stringify(merged));
      var put = await request(cfg, file, {
        method: 'PUT',
        body: JSON.stringify({ message: 'Update ' + app.name, content: encode(JSON.stringify(sent, null, 2)), sha: sha })
      });
      if (put.status === 409 || put.status === 422) return 'retry';   // another device saved first
      if (!put.ok) throw new Error(explain(put.status));
      setBase(cfg, sent);
      return 'ok';
    }

    async function sync() {
      var cfg = config();
      if (!cfg) return;
      if (running) { again = true; return; }
      running = true; say('同步緊…');
      try {
        var result = 'retry';
        for (var i = 0; i < 4 && result === 'retry'; i++) result = await attempt(cfg);
        if (result === 'retry') throw new Error('另一部機同時儲存緊，請再試');
        say(result === 'busy' ? '編輯完會再同步' : '✓ 已同步 ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
      } catch (e) { say('⚠️ ' + e.message); }
      running = false;
      if (again) { again = false; sync(); }
    }

    // Call after the app saves to localStorage.
    function changed() { storeBase(); clearTimeout(timer); timer = setTimeout(sync, 600); }

    function say(text) { ui.status.textContent = text; }
    function make(tag, props, parent) { var e = Object.assign(document.createElement(tag), props); parent.append(e); return e; }
    function draw() {
      var cfg = config();
      ui.setup.hidden = !!cfg; ui.on.hidden = !cfg;
      ui.where.textContent = cfg ? '儲存喺 private repo：' + cfg.repo : '';
      if (!cfg) say('未連接，資料只喺呢個 browser');
    }
    function build() {
      make('style', { textContent: '.cs-box{font-family:-apple-system,"Segoe UI",Roboto,sans-serif;font-size:14px}.cs-box summary{cursor:pointer}.cs-box p{margin:10px 0}.cs-box input{display:block;width:100%;box-sizing:border-box;margin:4px 0 10px;padding:9px 10px;font-size:16px;border:1px solid #9998;border-radius:8px}.cs-box button{margin:0 8px 8px 0;padding:8px 14px;border-radius:8px;border:1px solid #9998;font-size:14px;cursor:pointer}.cs-box [hidden]{display:none}' }, document.head);
      var box = make('details', { className: 'cs-box' }, app.mount);
      var sum = make('summary', { textContent: '☁️ 雲端同步 · ' }, box);
      ui.status = make('span', {}, sum); ui.status.setAttribute('role', 'status');
      ui.setup = make('div', {}, box);
      make('p', { textContent: '輸入 private repo 同 GitHub token。Token 只會儲喺呢個 browser，唔好喺公用電腦使用。' }, ui.setup);
      var l1 = make('label', { textContent: 'Private repo' }, ui.setup);
      var repo = make('input', { value: 'irisnghk/my-data', autocapitalize: 'off', spellcheck: false }, l1);
      var l2 = make('label', { textContent: 'GitHub token' }, ui.setup);
      var token = make('input', { type: 'password', autocomplete: 'off', placeholder: 'github_pat_…' }, l2);
      var go = make('button', { type: 'button', textContent: '連接' }, ui.setup);
      ui.on = make('div', {}, box);
      ui.where = make('p', {}, ui.on);
      make('button', { type: 'button', textContent: '即刻同步', onclick: sync }, ui.on);
      make('button', { type: 'button', textContent: '中斷連接', onclick: function () {
        localStorage.removeItem(CONFIG_KEY); savedBase = null; storeBase(); draw();
      } }, ui.on);
      go.onclick = async function () {
        var cfg = { repo: repo.value.trim(), token: token.value.trim() };
        if (!/^[\w.-]+\/[\w.-]+$/.test(cfg.repo) || !cfg.token) { say('⚠️ 請填 用戶名/repo名 同 token'); return; }
        go.disabled = true; say('檢查緊…');
        try {
          await checkRepo(cfg);
          localStorage.setItem(CONFIG_KEY, JSON.stringify(cfg)); token.value = ''; draw(); sync();
        } catch (e) { say('⚠️ ' + e.message); }
        go.disabled = false;
      };
    }

    build(); draw(); sync();
    document.addEventListener('visibilitychange', function () { if (!document.hidden) { draw(); sync(); } });
    window.addEventListener('online', sync);
    return { changed: changed, sync: sync };
  }

  window.CloudSync = { init: init };
})();
