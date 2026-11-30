/*
 * 雲端存檔（Google 帳號 + Google 雲端硬碟 appDataFolder）與向作者許願。
 */
(function () {
  'use strict';

  var App = window.TWApp;
  var CFG = window.TW_CONFIG || {};
  var $ = function (id) { return document.getElementById(id); };
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* 忽略 */ } }
  function timeStr(iso) {
    var d = new Date(iso);
    if (isNaN(d)) return '';
    var p = function (n) { return String(n).padStart(2, '0'); };
    return d.getFullYear() + '/' + (d.getMonth() + 1) + '/' + d.getDate() + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  /* =====================================================================
   * Google 雲端存檔
   * ===================================================================== */
  var FILE_NAME = 'tw2027-calendar-plan.json';
  var SCOPES = 'https://www.googleapis.com/auth/drive.appdata openid email profile';
  var HINT_KEY = 'tw2027-google-hint';

  var cloud = {
    configured: !!CFG.googleClientId,
    gisReady: false,
    tokenClient: null,
    token: null,
    tokenExp: 0,
    user: null,          // { email, name, picture }
    fileId: null,
    status: 'idle',      // idle | working | saved | error | expired
    message: '',
    lastSaved: null,
    lastUploaded: null,  // 最後上傳內容（JSON 字串），避免重複上傳
    pendingTimer: null,
    onToken: null
  };

  function connected() { return !!cloud.token && Date.now() < cloud.tokenExp; }

  function loadGis(cb) {
    if (cloud.gisReady) { cb(); return; }
    if (window.google && google.accounts && google.accounts.oauth2) { cloud.gisReady = true; cb(); return; }
    var s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = function () { cloud.gisReady = true; cb(); };
    s.onerror = function () { setStatus('error', '無法載入 Google 登入，請檢查網路後再試一次。'); };
    document.head.appendChild(s);
  }

  function requestToken(interactive) {
    loadGis(function () {
      if (!cloud.tokenClient) {
        cloud.tokenClient = google.accounts.oauth2.initTokenClient({
          client_id: CFG.googleClientId,
          scope: SCOPES,
          callback: function (resp) {
            if (resp.error) {
              setStatus('error', resp.error === 'access_denied' ? '你取消了登入。' : 'Google 登入失敗（' + resp.error + '）。');
              return;
            }
            cloud.token = resp.access_token;
            cloud.tokenExp = Date.now() + (Number(resp.expires_in || 3600) - 60) * 1000;
            var next = cloud.onToken; cloud.onToken = null;
            if (next) next(); else afterSignIn();
          },
          error_callback: function (err) {
            setStatus(cloud.user ? 'expired' : 'idle', err && err.type === 'popup_closed' ? '登入視窗被關閉了。' : '登入視窗被瀏覽器擋住了，請允許彈出視窗後再試一次。');
          }
        });
      }
      var hint = lsGet(HINT_KEY) || '';
      cloud.tokenClient.requestAccessToken({ prompt: interactive && !hint ? 'consent' : '', login_hint: hint || undefined });
    });
  }

  function api(method, url, body, headers) {
    var h = Object.assign({ Authorization: 'Bearer ' + cloud.token }, headers || {});
    return fetch(url, { method: method, headers: h, body: body }).then(function (r) {
      if (r.status === 401) { cloud.token = null; var e = new Error('expired'); e.expired = true; throw e; }
      if (!r.ok) return r.text().then(function (t) { throw new Error('HTTP ' + r.status + ' ' + t.slice(0, 120)); });
      var ct = r.headers.get('content-type') || '';
      return ct.indexOf('json') >= 0 ? r.json() : r.text();
    });
  }

  function findFile() {
    var q = encodeURIComponent("name='" + FILE_NAME + "' and trashed=false");
    return api('GET', 'https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&fields=files(id,modifiedTime)&q=' + q)
      .then(function (r) { return (r.files && r.files[0]) || null; });
  }
  function downloadFile(id) {
    return api('GET', 'https://www.googleapis.com/drive/v3/files/' + id + '?alt=media').then(function (r) {
      return typeof r === 'string' ? JSON.parse(r) : r;
    });
  }
  function uploadPayload(payload) {
    var body = JSON.stringify(payload);
    if (cloud.fileId) {
      return api('PATCH', 'https://www.googleapis.com/upload/drive/v3/files/' + cloud.fileId + '?uploadType=media&fields=id,modifiedTime',
        body, { 'Content-Type': 'application/json' });
    }
    var boundary = 'tw2027' + Math.random().toString(36).slice(2);
    var meta = { name: FILE_NAME, parents: ['appDataFolder'], mimeType: 'application/json' };
    var multipart = '--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + JSON.stringify(meta) +
      '\r\n--' + boundary + '\r\nContent-Type: application/json\r\n\r\n' + body + '\r\n--' + boundary + '--';
    return api('POST', 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,modifiedTime',
      multipart, { 'Content-Type': 'multipart/related; boundary=' + boundary })
      .then(function (r) { cloud.fileId = r.id; return r; });
  }

  function payloadNow() {
    return { app: 'tw-calendar-2027', v: 1, savedAt: new Date().toISOString(), data: App.getData() };
  }

  function afterSignIn() {
    setStatus('working', '正在讀取你的雲端存檔…');
    api('GET', 'https://www.googleapis.com/oauth2/v3/userinfo').then(function (u) {
      cloud.user = { email: u.email || '', name: u.name || u.email || 'Google 使用者', picture: u.picture || '' };
      if (u.email) lsSet(HINT_KEY, u.email);
      renderAccount();
      return findFile();
    }).then(function (f) {
      if (!f) {
        cloud.fileId = null;
        return pushNow('已建立你的雲端存檔');
      }
      cloud.fileId = f.id;
      return downloadFile(f.id).then(function (remote) {
        var rdata = remote && remote.data;
        if (!rdata) return pushNow('已更新你的雲端存檔');
        var localStr = JSON.stringify(App.getData());
        var remoteStr = JSON.stringify(rdata);
        if (localStr === remoteStr) {
          cloud.lastUploaded = remoteStr;
          cloud.lastSaved = remote.savedAt;
          setStatus('saved', '');
          return;
        }
        if (!App.hasPersonalData()) {
          applyRemote(remote);
          App.toast('已載入你的雲端存檔');
          return;
        }
        App.ask('雲端有 ' + timeStr(remote.savedAt) + ' 儲存的計畫（' + App.summary(rdata) + '），和這台裝置上的（' + App.summary() +
          '）不一樣。要用雲端的取代這台裝置的嗎？選「取消」會改用這台裝置的覆蓋雲端。', '用雲端的', function () {
          applyRemote(remote);
          App.toast('已載入雲端存檔');
        });
        // 若使用者選取消（或關閉視窗），以本機為準上傳
        var dlg = $('askDialog');
        var prevClose = dlg.onclose;
        dlg.onclose = function () {
          var wasOk = dlg.returnValue === 'ok';
          if (prevClose) prevClose.call(dlg);
          if (!wasOk) pushNow('已用這台裝置的計畫更新雲端');
        };
      });
    }).catch(handleError);
  }

  function applyRemote(remote) {
    cloud.lastUploaded = JSON.stringify(remote.data);
    cloud.lastSaved = remote.savedAt;
    App.setData(remote.data);
    cloud.lastUploaded = JSON.stringify(App.getData());
    setStatus('saved', '');
  }

  function pushNow(okMsg) {
    if (!connected()) {
      if (cloud.user) setStatus('expired', '');
      return Promise.resolve();
    }
    var p = payloadNow();
    var str = JSON.stringify(p.data);
    setStatus('working', '儲存中…');
    return uploadPayload(p).then(function () {
      cloud.lastUploaded = str;
      cloud.lastSaved = p.savedAt;
      setStatus('saved', '');
      if (okMsg) App.toast(okMsg);
    }).catch(handleError);
  }

  function handleError(e) {
    if (e && e.expired) { setStatus('expired', ''); return; }
    setStatus('error', '雲端存檔失敗：' + (e && e.message ? e.message : '未知錯誤') + '。資料仍保存在這台裝置。');
  }

  // 本機有變動時，自動排程上傳
  App.onSave(function () {
    if (!cloud.user) return;
    var str = JSON.stringify(App.getData());
    if (str === cloud.lastUploaded) return;
    clearTimeout(cloud.pendingTimer);
    if (!connected()) { setStatus('expired', ''); return; }
    setStatus('working', '有變更，準備儲存…');
    cloud.pendingTimer = setTimeout(function () { pushNow(); }, 1500);
  });

  function signOut() {
    var tok = cloud.token;
    cloud.token = null; cloud.tokenExp = 0; cloud.user = null; cloud.fileId = null; cloud.lastUploaded = null;
    lsSet(HINT_KEY, null);
    if (tok && window.google && google.accounts && google.accounts.oauth2) {
      try { google.accounts.oauth2.revoke(tok, function () {}); } catch (e) { /* 忽略 */ }
    }
    setStatus('idle', '');
    App.toast('已登出，資料仍保存在這台裝置');
  }

  function setStatus(s, msg) {
    cloud.status = s;
    cloud.message = msg || '';
    renderAccount();
  }

  var GOOGLE_G = '<svg class="g-logo" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.5l6.7-6.7C35.6 2.4 30.2 0 24 0 14.6 0 6.6 5.4 2.6 13.3l7.8 6C12.3 13.5 17.6 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4.1 7.1-10.1 7.1-17.5z"/><path fill="#FBBC05" d="M10.4 28.7c-.5-1.4-.8-3-.8-4.7s.3-3.2.8-4.7l-7.8-6C.9 16.6 0 20.2 0 24s.9 7.4 2.6 10.7l7.8-6z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.5-5.8c-2.1 1.4-4.8 2.3-8.4 2.3-6.4 0-11.7-4-13.6-9.6l-7.8 6C6.6 42.6 14.6 48 24 48z"/></svg>';

  function renderAccount() {
    var body = $('cloudBody');
    var label = $('accountLabel');
    var avatar = $('accountAvatar');
    var defaultAvatar = '<svg viewBox="0 0 24 24"><circle cx="12" cy="8.5" r="4"/><path d="M4 20c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg>';

    if (App.EMBED) {
      body.innerHTML = '<p class="notice">這個預覽頁面不能登入 Google，請到<a class="public-link" href="' + esc(App.PUBLIC_URL || '#') +
        '" target="_blank" rel="noopener">完整版網站</a>登入。</p>';
      label.textContent = '登入'; avatar.innerHTML = defaultAvatar;
      return;
    }
    if (!cloud.configured) {
      body.innerHTML = '<p class="notice">雲端存檔即將開放。目前你的資料會保存在這台裝置的瀏覽器裡。</p>';
      $('accountBtn').hidden = true;
      return;
    }

    if (!cloud.user) {
      var hint = lsGet(HINT_KEY);
      label.textContent = '登入'; avatar.innerHTML = defaultAvatar;
      body.innerHTML =
        '<button type="button" class="btn g-btn" id="gSignIn">' + GOOGLE_G + (hint ? '以 ' + esc(hint) + ' 繼續' : '使用 Google 帳號登入') + '</button>' +
        (cloud.message ? '<p class="notice warn">' + esc(cloud.message) + '</p>' : '') +
        '<p class="hint">只會要求「應用程式專用資料」的權限，無法讀取你雲端硬碟裡的其他檔案。</p>';
      $('gSignIn').addEventListener('click', function () { setStatus('working', ''); requestToken(true); });
      return;
    }

    var u = cloud.user;
    label.textContent = (u.name || u.email).split(' ')[0];
    avatar.innerHTML = u.picture ? '<img src="' + esc(u.picture) + '" alt="" referrerpolicy="no-referrer">' : esc((u.name || u.email || '?').charAt(0).toUpperCase());

    var statusHtml;
    if (cloud.status === 'working') statusHtml = '<span class="sync working">' + esc(cloud.message || '同步中…') + '</span>';
    else if (cloud.status === 'saved') statusHtml = '<span class="sync ok">已同步' + (cloud.lastSaved ? '・' + timeStr(cloud.lastSaved) : '') + '</span>';
    else if (cloud.status === 'expired') statusHtml = '<span class="sync warn">登入已逾時，變更只存在這台裝置</span>';
    else if (cloud.status === 'error') statusHtml = '<span class="sync warn">' + esc(cloud.message) + '</span>';
    else statusHtml = '';

    body.innerHTML =
      '<div class="acct-row">' +
      '<span class="avatar big">' + (u.picture ? '<img src="' + esc(u.picture) + '" alt="" referrerpolicy="no-referrer">' : esc((u.name || '?').charAt(0))) + '</span>' +
      '<div class="acct-info"><b>' + esc(u.name) + '</b><span class="hint" style="margin:0">' + esc(u.email) + '</span>' + statusHtml + '</div></div>' +
      '<div class="inline wrap-row">' +
      (cloud.status === 'expired' ? '<button type="button" class="btn primary" id="gReconnect">重新連線並儲存</button>' :
        '<button type="button" class="btn primary" id="gSave">立即儲存到雲端</button>') +
      '<button type="button" class="btn" id="gLoad">從雲端重新讀取</button>' +
      '<button type="button" class="btn ghost" id="gOut">登出</button></div>' +
      '<p class="hint">登入期間，你在月曆、配置器、排班設定的變更都會自動存到雲端。</p>';

    var rc = $('gReconnect');
    if (rc) rc.addEventListener('click', function () {
      cloud.onToken = function () { pushNow('已儲存到雲端'); };
      requestToken(true);
    });
    var sv = $('gSave');
    if (sv) sv.addEventListener('click', function () { withToken(function () { pushNow('已儲存到雲端'); }); });
    $('gLoad').addEventListener('click', function () {
      withToken(function () {
        setStatus('working', '讀取中…');
        findFile().then(function (f) {
          if (!f) { setStatus('saved', ''); App.toast('雲端還沒有存檔'); return; }
          cloud.fileId = f.id;
          return downloadFile(f.id).then(function (remote) {
            if (!remote || !remote.data) { setStatus('saved', ''); App.toast('雲端存檔是空的'); return; }
            App.ask('要用雲端 ' + timeStr(remote.savedAt) + ' 的存檔（' + App.summary(remote.data) + '）取代這台裝置目前的計畫嗎？', '用雲端的', function () {
              applyRemote(remote);
              App.toast('已載入雲端存檔');
            });
            setStatus('saved', '');
          });
        }).catch(handleError);
      });
    });
    $('gOut').addEventListener('click', signOut);
  }

  function withToken(fn) {
    if (connected()) fn();
    else { cloud.onToken = fn; requestToken(true); }
  }

  if (cloud.configured && !App.EMBED) loadGis(function () {});
  renderAccount();

  /* =====================================================================
   * 向作者許願
   * ===================================================================== */
  var addr = CFG.wishEmail || '';
  $('wishAddr1').textContent = addr;
  $('wishAddr2').textContent = addr;
  var form = $('wishForm');
  if (App.EMBED) { form.hidden = true; $('wishEmbed').hidden = false; }

  function wishType() {
    var r = document.querySelector('input[name=wishType]:checked');
    return r ? r.value : '其他建議';
  }
  function updateMailto() {
    var subject = '【2027 台灣行事曆】' + wishType();
    var body = $('wishMsg').value + ($('wishName').value ? '\n\n— ' + $('wishName').value : '');
    $('wishMailto').href = 'mailto:' + addr + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
  }
  $('wishMsg').addEventListener('input', function () {
    $('wishCount').textContent = $('wishMsg').value.length + ' / 2000';
    updateMailto();
  });
  $('wishName').addEventListener('input', updateMailto);
  document.querySelectorAll('input[name=wishType]').forEach(function (r) { r.addEventListener('change', updateMailto); });
  updateMailto();

  $('wishCopy').addEventListener('click', function () {
    (navigator.clipboard ? navigator.clipboard.writeText(addr) : Promise.reject())
      .then(function () { App.toast('已複製信箱'); })
      .catch(function () { App.toast('請手動選取信箱複製'); });
  });

  // 登入後自動帶入 email
  var emailField = $('wishEmail');
  emailField.addEventListener('focus', function () {
    if (!emailField.value && cloud.user && cloud.user.email) emailField.value = cloud.user.email;
  });

  var lastSent = 0;
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var msg = $('wishMsg').value.trim();
    var email = emailField.value.trim();
    var status = $('wishStatus');
    if (msg.length < 2) { status.textContent = '請先寫下內容。'; $('wishMsg').focus(); return; }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { status.textContent = 'email 格式好像不對，可以留空或修正。'; emailField.focus(); return; }
    if ($('wishHoney').value) return; // 機器人
    if (Date.now() - lastSent < 30000) { status.textContent = '剛剛已經送出了，請稍等一下再送。'; return; }

    var btn = $('wishSend');
    btn.disabled = true;
    status.textContent = '送出中…';
    var payload = {
      _subject: '【2027 台灣行事曆】' + wishType(),
      _template: 'table',
      _captcha: 'false',
      類型: wishType(),
      內容: msg,
      稱呼: $('wishName').value.trim() || '（未填）',
      頁面: location.href.split('#')[0],
      時間: new Date().toLocaleString('zh-TW')
    };
    if (email) { payload.email = email; payload._replyto = email; }

    fetch(CFG.wishEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload)
    }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (res) {
        var ok = res.ok && (res.j.success === true || res.j.success === 'true');
        if (!ok) throw new Error(res.j.message || '寄送服務沒有回應');
        lastSent = Date.now();
        status.textContent = '';
        form.reset();
        $('wishCount').textContent = '0 / 2000';
        updateMailto();
        App.toast('許願已送出，謝謝你！');
        status.innerHTML = '<span class="sync ok">已送出，謝謝你的許願！</span>';
      })
      .catch(function (err) {
        status.innerHTML = '<span class="sync warn">送出失敗（' + esc(err.message) + '）。可以改用下方「用自己的信箱寄」。</span>';
        document.querySelector('.wish-card details').open = true;
      })
      .then(function () { btn.disabled = false; });
  });
})();
