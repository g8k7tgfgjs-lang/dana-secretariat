/* ══════════════════════════════════════════════════════════
   👑 단아 비서실 — app.js
   정적 페이지 · 외부 라이브러리 없음 · 키는 localStorage에만
   ══════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  /* ─────────── 저장소 키 ─────────── */
  var LS = {
    settings: 'dana_secretariat_v1_settings',
    chats: 'dana_secretariat_v1_chats',
    tasks: 'dana_secretariat_v1_tasks',
    memos: 'dana_secretariat_v1_memos',
    usage: 'dana_secretariat_v1_usage',
    ui: 'dana_secretariat_v1_ui'
  };

  var DEFAULT_SETTINGS = {
    claudeKey: '',
    claudeModel: 'claude-sonnet-4-6',
    openaiKey: '',
    openaiModel: 'gpt-4o-mini'
  };

  /* 모델을 못 찾을 때 한 번씩만 시도해 보는 대체 목록 */
  var CLAUDE_FALLBACKS = [
    'claude-sonnet-4-6',
    'claude-sonnet-5-5',
    'claude-sonnet-4-5',
    'claude-haiku-4-5',
    'claude-sonnet-4-20250514'
  ];
  var OPENAI_FALLBACKS = ['gpt-4o-mini', 'gpt-4.1-mini', 'gpt-4o', 'gpt-5-mini'];

  var ASSISTANTS = {
    claude: { id: 'claude', name: '클로드', role: '전략기획 비서', emoji: '🌸' },
    gpt: { id: 'gpt', name: 'GPT', role: '아이디어·실무 비서', emoji: '💠' },
    pickle: { id: 'pickle', name: '피클', role: '메인 비서 · 앱 연동', emoji: '🥒' }
  };

  var CHANNELS = {
    grand: {
      id: 'grand',
      label: '🏛️ 대회의실',
      short: '대회의실',
      sub: '모두 함께 듣는 방 · @멘션으로 콕 집어 부르기',
      intro: '다 같이 듣는 방이에요. 멘션 없이 보내면 연결된 비서들이 함께 답하고, @클로드 · @GPT처럼 한 명만 부를 수도 있어요.',
      rule: '여러 비서가 함께 듣는 회의실이다. 다른 비서와 같은 말을 반복하지 말고, 자기 역할의 관점에서 짧게 보탠다.'
    },
    command: {
      id: 'command',
      label: '🎯 지휘실',
      short: '지휘실',
      sub: '단아 님의 지시를 받는 방',
      intro: '단아 님의 지시를 받는 방이에요. 하고 싶은 일을 한 줄로 말하면 순서를 정리해 드려요.',
      rule: '단아 님의 지시를 받아 실행 계획을 세우는 방이다. 지시를 한 줄로 확인한 뒤, 바로 할 일을 2~4단계로 정리한다.'
    },
    lounge: {
      id: 'lounge',
      label: '☕ 라운지',
      short: '라운지',
      sub: '편하게 이야기하는 방',
      intro: '편하게 이야기하는 방이에요. 고민 상담, 아이디어, 잡담 다 좋아요.',
      rule: '자유롭게 이야기하는 라운지다. 편하게 잡담하듯 답하되, 단아 님이 뭔가 정해야 할 때는 선택지를 정리해 준다.'
    }
  };

  var SYSTEM_BASE = [
    "너는 단아 님의 개인 비서실에서 일하는 비서 '{NAME}'다. 역할은 '{ROLE}'.",
    '- 항상 한국어로 답한다. 다정하고 차분한 존댓말을 쓰고, 인사말이나 자기소개 없이 바로 본론으로 들어간다.',
    '- 채팅 답변은 보통 2~5문장. 필요할 때만 "- "로 시작하는 짧은 목록을 쓴다.',
    '- 마크다운 표, 코드블록, 이모지 남발은 쓰지 않는다. **굵게**와 줄바꿈은 써도 된다.',
    '- 모르는 것은 아는 척하지 않고, 확인이 필요하다고 말한다.',
    '- 답변 끝에 자기 이름을 붙이지 않는다. 화면에 이미 표시된다.',
    '- 지금 있는 방: {CHANNEL}. {RULE}'
  ].join('\n');

  /* ─────────── 상태 ─────────── */
  var state = {
    settings: readJSON(LS.settings, DEFAULT_SETTINGS),
    chats: readJSON(LS.chats, {}),
    tasks: readJSON(LS.tasks, []),
    memos: readJSON(LS.memos, []),
    usage: readJSON(LS.usage, {}),
    ui: readJSON(LS.ui, {}),
    tab: 'meeting',
    channel: 'grand',
    busy: false,
    typing: '',
    taskFilter: 'todo',
    memoQuery: ''
  };

  if (!state.settings || typeof state.settings !== 'object') state.settings = clone(DEFAULT_SETTINGS);
  if (!state.chats || typeof state.chats !== 'object') state.chats = {};
  if (!Array.isArray(state.tasks)) state.tasks = [];
  if (!Array.isArray(state.memos)) state.memos = [];
  if (!state.usage || typeof state.usage !== 'object') state.usage = {};
  if (!state.ui || typeof state.ui !== 'object') state.ui = {};
  if (CHANNELS[state.ui.channel]) state.channel = state.ui.channel;

  /* ─────────── DOM ─────────── */
  function $(id) { return document.getElementById(id); }

  var el = {
    statusBadge: $('statusBadge'),
    btnSettings: $('btnSettings'),

    tabs: Array.prototype.slice.call(document.querySelectorAll('.tab')),
    panels: {
      meeting: $('panel-meeting'),
      tasks: $('panel-tasks'),
      status: $('panel-status'),
      memos: $('panel-memos')
    },

    channelBar: $('channelBar'),
    channels: Array.prototype.slice.call(document.querySelectorAll('.channel')),
    channelTitle: $('channelTitle'),
    channelSub: $('channelSub'),
    btnClearChannel: $('btnClearChannel'),
    keyBanner: $('keyBanner'),
    btnBannerSettings: $('btnBannerSettings'),

    chatScroll: $('chatScroll'),
    chatList: $('chatList'),
    chatInput: $('chatInput'),
    btnSend: $('btnSend'),
    mentionChips: $('mentionChips'),
    composerHint: $('composerHint'),

    taskForm: $('taskForm'),
    taskInput: $('taskInput'),
    taskNote: $('taskNote'),
    taskList: $('taskList'),
    taskEmpty: $('taskEmpty'),
    taskSummary: $('taskSummary'),
    taskFilters: $('taskFilters'),
    countTodo: $('countTodo'),
    countDone: $('countDone'),
    countAll: $('countAll'),
    btnCopyTasks: $('btnCopyTasks'),

    statusCards: $('statusCards'),
    statusSub: $('statusSub'),
    usageGrid: $('usageGrid'),
    usageFoot: $('usageFoot'),
    btnStatusSettings: $('btnStatusSettings'),

    memoForm: $('memoForm'),
    memoInput: $('memoInput'),
    memoList: $('memoList'),
    memoEmpty: $('memoEmpty'),
    memoSearch: $('memoSearch'),
    memoSub: $('memoSub'),
    btnMemoFocus: $('btnMemoFocus'),

    settingsModal: $('settingsModal'),
    btnCloseSettings: $('btnCloseSettings'),
    btnCancelSettings: $('btnCancelSettings'),
    btnSaveSettings: $('btnSaveSettings'),
    btnResetData: $('btnResetData'),
    setClaudeKey: $('setClaudeKey'),
    setClaudeModel: $('setClaudeModel'),
    setOpenaiKey: $('setOpenaiKey'),
    setOpenaiModel: $('setOpenaiModel'),
    btnToggleClaudeKey: $('btnToggleClaudeKey'),
    btnToggleOpenaiKey: $('btnToggleOpenaiKey'),
    btnTestClaude: $('btnTestClaude'),
    btnTestGpt: $('btnTestGpt'),
    testClaudeResult: $('testClaudeResult'),
    testGptResult: $('testGptResult'),

    toastWrap: $('toastWrap')
  };

  /* ─────────── 유틸 ─────────── */
  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function readJSON(key, fallback) {
    try {
      var raw = window.localStorage.getItem(key);
      if (!raw) return clone(fallback);
      return JSON.parse(raw);
    } catch (err) {
      return clone(fallback);
    }
  }

  function writeJSON(key, value) {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (err) {
      toast('저장 공간이 가득 찼어요. 오래된 대화를 지워 주세요.', 'error');
      return false;
    }
  }

  function saveSettings() { writeJSON(LS.settings, state.settings); }
  function saveChats() { writeJSON(LS.chats, state.chats); }
  function saveTasks() { writeJSON(LS.tasks, state.tasks); }
  function saveMemos() { writeJSON(LS.memos, state.memos); }
  function saveUsage() { writeJSON(LS.usage, state.usage); }
  function saveUI() { writeJSON(LS.ui, state.ui); }

  function uid() {
    return 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  function pad2(n) { return n < 10 ? '0' + n : String(n); }

  function timeOf(ts) {
    var d = new Date(ts);
    return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  function dateKey(d) {
    var x = d || new Date();
    return x.getFullYear() + '-' + pad2(x.getMonth() + 1) + '-' + pad2(x.getDate());
  }

  function stampOf(ts) {
    var d = new Date(ts);
    return (d.getMonth() + 1) + '월 ' + d.getDate() + '일 ' + timeOf(ts);
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function inlineMd(str) {
    return str
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/`([^`]+)`/g, '<code>$1</code>');
  }

  /* 아주 가벼운 마크다운: 줄바꿈, "- " 목록, **굵게**, `코드` */
  function renderRich(text) {
    var lines = escapeHtml(text).split(/\n/);
    var out = '';
    var inList = false;
    var para = [];

    function flushPara() {
      if (!para.length) return;
      out += '<p>' + para.map(inlineMd).join('<br>') + '</p>';
      para = [];
    }

    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      var bullet = line.match(/^\s*[-•*]\s+(.*)$/);
      var heading = line.match(/^\s*#{1,3}\s+(.*)$/);

      if (bullet) {
        flushPara();
        if (!inList) { out += '<ul>'; inList = true; }
        out += '<li>' + inlineMd(bullet[1]) + '</li>';
        continue;
      }
      if (inList) { out += '</ul>'; inList = false; }

      if (heading) {
        flushPara();
        out += '<div class="h">' + inlineMd(heading[1]) + '</div>';
      } else if (line.trim() === '') {
        flushPara();
      } else {
        para.push(line);
      }
    }
    if (inList) out += '</ul>';
    flushPara();
    return out || '<p></p>';
  }

  var toastTimer = null;
  function toast(msg, kind) {
    var node = document.createElement('div');
    node.className = 'toast' + (kind === 'error' ? ' is-error' : kind === 'ok' ? ' is-ok' : '');
    node.textContent = msg;
    el.toastWrap.appendChild(node);
    window.setTimeout(function () {
      node.style.transition = 'opacity .25s ease, transform .25s ease';
      node.style.opacity = '0';
      node.style.transform = 'translateY(6px)';
      window.setTimeout(function () {
        if (node.parentNode) node.parentNode.removeChild(node);
      }, 260);
    }, kind === 'error' ? 4200 : 2400);
    if (toastTimer) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () { toastTimer = null; }, 200);
  }

  function copyText(text, okMsg) {
    var done = function () { toast(okMsg || '복사했어요 📋', 'ok'); };
    var fail = function () { toast('복사가 안 됐어요. 길게 눌러 직접 복사해 주세요.', 'error'); };

    if (navigator.clipboard && navigator.clipboard.writeText && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(done).catch(function () {
        legacyCopy(text) ? done() : fail();
      });
      return;
    }
    legacyCopy(text) ? done() : fail();
  }

  function legacyCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-1000px';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, ta.value.length);
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (err) {
      return false;
    }
  }

  function keyOf(id) {
    if (id === 'claude') return (state.settings.claudeKey || '').trim();
    if (id === 'gpt') return (state.settings.openaiKey || '').trim();
    return '';
  }

  function modelOf(id) {
    if (id === 'claude') return (state.settings.claudeModel || '').trim() || DEFAULT_SETTINGS.claudeModel;
    if (id === 'gpt') return (state.settings.openaiModel || '').trim() || DEFAULT_SETTINGS.openaiModel;
    return '';
  }

  function connectedIds() {
    var out = [];
    if (keyOf('claude')) out.push('claude');
    if (keyOf('gpt')) out.push('gpt');
    return out;
  }

  /* ─────────── 사용량 ─────────── */
  function usageFor(provider) {
    var today = dateKey();
    var u = state.usage[provider];
    if (!u || u.date !== today) {
      u = { date: today, count: 0, inTok: 0, outTok: 0, last: 0 };
      state.usage[provider] = u;
    }
    return u;
  }

  function bumpUsage(provider, inTok, outTok) {
    var u = usageFor(provider);
    u.count += 1;
    u.inTok += inTok || 0;
    u.outTok += outTok || 0;
    u.last = Date.now();
    saveUsage();
  }

  /* ─────────── 채팅 렌더 ─────────── */
  function msgHtml(msg) {
    if (msg.role === 'note') return noteHtml(msg);
    if (msg.role === 'error') {
      return '<div class="note-card is-error"><span class="note-emoji">⚠️</span><div class="note-body">' +
        renderRich(msg.text) + '</div></div>';
    }
    if (msg.role === 'user') {
      return '<div class="msg is-user">' +
        '<div class="avatar avatar-user">👑</div>' +
        '<div class="msg-main">' +
          '<div class="msg-head"><span class="msg-time">' + timeOf(msg.ts) + '</span>' +
          '<span class="msg-name">단아 님</span></div>' +
          '<div class="bubble">' + renderRich(msg.text) + '</div>' +
        '</div>' +
      '</div>';
    }
    var a = ASSISTANTS[msg.who] || ASSISTANTS.claude;
    var meta = '';
    if (msg.model) {
      var tok = (msg.inTok || 0) + (msg.outTok || 0);
      meta = '<div class="bubble-meta">' + escapeHtml(msg.model) +
        (tok ? '<span class="dot">·</span>' + tok.toLocaleString() + ' tok' : '') +
        (msg.switched ? '<span class="dot">·</span>모델 자동 변경' : '') +
        '</div>';
    }
    return '<div class="msg">' +
      '<div class="avatar avatar-' + a.id + '">' + a.emoji + '</div>' +
      '<div class="msg-main">' +
        '<div class="msg-head"><span class="msg-name">' + a.name + '</span>' +
        '<span class="msg-role">' + a.role + '</span>' +
        '<span class="msg-time">' + timeOf(msg.ts) + '</span></div>' +
        '<div class="bubble">' + renderRich(msg.text) + '</div>' +
        meta +
      '</div>' +
    '</div>';
  }

  function noteHtml(msg) {
    var body = renderRich(msg.text);
    var action = '';
    if (msg.action === 'open-settings') {
      action = '<button type="button" class="note-link" data-act="open-settings">⚙️ 설정 열기</button>';
    } else if (msg.action === 'copy-chat') {
      action = '<button type="button" class="note-link" data-act="copy-chat" data-msg="' + escapeHtml(msg.id) + '">📋 이 대화 복사</button>';
    } else if (msg.action === 'copy-tasks') {
      action = '<button type="button" class="note-link" data-act="copy-tasks">📋 작업 목록 복사</button>';
    }
    return '<div class="note-card"><span class="note-emoji">' + escapeHtml(msg.emoji || 'ℹ️') + '</span>' +
      '<div class="note-body">' + body + action + '</div></div>';
  }

  function typingHtml(who) {
    var a = ASSISTANTS[who] || ASSISTANTS.claude;
    return '<div class="msg">' +
      '<div class="avatar avatar-' + a.id + '">' + a.emoji + '</div>' +
      '<div class="msg-main">' +
        '<div class="msg-head"><span class="msg-name">' + a.name + '</span>' +
        '<span class="msg-role">답변 준비 중…</span></div>' +
        '<div class="bubble"><span class="typing"><i></i><i></i><i></i></span></div>' +
      '</div>' +
    '</div>';
  }

  function chatMessages() {
    var list = state.chats[state.channel];
    return Array.isArray(list) ? list : [];
  }

  function renderChat() {
    var list = chatMessages();
    var html = '';

    if (!list.length) {
      var ch = CHANNELS[state.channel];
      html += '<div class="note-card"><span class="note-emoji">' + ch.label.split(' ')[0] + '</span>' +
        '<div class="note-body"><strong>' + ch.short + '</strong><br>' + escapeHtml(ch.intro) +
        (connectedIds().length ? '' : '<br><br>아직 API 키가 없어서 비서들이 대답할 수 없어요. ⚙️ 설정에서 키를 넣어 주세요.') +
        '</div></div>';
      if (!connectedIds().length) {
        html += '<div class="note-card"><span class="note-emoji">🥒</span><div class="note-body">' +
          '<strong>피클</strong>은 이 페이지 밖에서 일해요.<br>작업실에 적어 둔 일은 <strong>📋 복사</strong>해서 피클 앱 채팅에 붙여넣으면 이어서 처리해 드려요.' +
          '</div></div>';
      }
    }

    for (var i = 0; i < list.length; i++) html += msgHtml(list[i]);
    if (state.typing) html += typingHtml(state.typing);

    el.chatList.innerHTML = html;
    scrollChatToEnd();
  }

  function scrollChatToEnd() {
    window.requestAnimationFrame(function () {
      el.chatScroll.scrollTop = el.chatScroll.scrollHeight;
    });
  }

  function addMessage(msg) {
    msg.id = msg.id || uid();
    msg.ts = msg.ts || Date.now();
    var list = state.chats[state.channel];
    if (!Array.isArray(list)) list = state.chats[state.channel] = [];
    list.push(msg);
    if (list.length > 300) list.splice(0, list.length - 300);
    saveChats();
    renderChat();
    return msg;
  }

  /* ─────────── 멘션 해석 ─────────── */
  function resolveTargets(text) {
    var t = String(text || '');
    var picked = [];

    function add(id) {
      if (picked.indexOf(id) === -1) picked.push(id);
    }

    if (/@\s*(전체|모두|다들|all)/i.test(t)) { add('claude'); add('gpt'); }
    if (/@\s*(클로드|claude)/i.test(t)) add('claude');
    if (/@\s*(gpt|지피티|쥐피티)/i.test(t)) add('gpt');
    if (/@\s*(피클|pickle)/i.test(t)) add('pickle');
    if (!picked.length) { add('claude'); add('gpt'); }
    return picked;
  }

  function systemPrompt(id) {
    var a = ASSISTANTS[id];
    var ch = CHANNELS[state.channel];
    var persona = id === 'gpt'
      ? '\n- 너는 실무 팁과 숫자에 강하다. 바로 쓸 수 있는 문장이나 체크리스트를 좋아하고, 가볍게 유머를 섞어도 된다.'
      : '\n- 너는 구조를 잡고 우선순위를 정하는 데 강하다. 감정도 챙기되 결론은 분명하게 말한다.';

    return SYSTEM_BASE
      .replace('{NAME}', a.name)
      .replace('{ROLE}', a.role)
      .replace('{CHANNEL}', ch.short)
      .replace('{RULE}', ch.rule) + persona;
  }

  function buildPrompt(text, excludeId) {
    var all = chatMessages();
    var recent = [];

    for (var i = 0; i < all.length; i++) {
      var m = all[i];
      if (m.id === excludeId) continue;
      if (m.role !== 'user' && m.role !== 'assistant') continue;
      recent.push(m);
    }
    recent = recent.slice(-12);
    if (!recent.length) return text;

    var lines = recent.map(function (m) {
      var who = m.role === 'user' ? '단아 님' : (ASSISTANTS[m.who] ? ASSISTANTS[m.who].name : '비서');
      var body = String(m.text || '').replace(/\s+/g, ' ').slice(0, 400);
      return who + ': ' + body;
    });

    return '[최근 대화]\n' + lines.join('\n') + '\n\n[단아 님의 새 말]\n' + text;
  }

  /* ─────────── 네트워크 ─────────── */
  function fetchJSON(url, options, timeoutMs) {
    return new Promise(function (resolve, reject) {
      var settled = false;
      var controller = window.AbortController ? new window.AbortController() : null;
      var timer = window.setTimeout(function () {
        if (settled) return;
        settled = true;
        if (controller) { try { controller.abort(); } catch (e) {} }
        reject(new Error('응답이 너무 늦어요 (70초). 잠시 뒤 다시 시도해 주세요.'));
      }, timeoutMs || 70000);

      if (controller) options.signal = controller.signal;

      fetch(url, options).then(function (res) {
        return res.text().then(function (raw) {
          var data = null;
          try { data = raw ? JSON.parse(raw) : null; } catch (e) { data = null; }
          if (settled) return;
          settled = true;
          window.clearTimeout(timer);
          resolve({ ok: res.ok, status: res.status, data: data, raw: raw });
        });
      }).catch(function (err) {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        if (err && err.name === 'AbortError') {
          reject(new Error('요청이 중단됐어요.'));
        } else {
          reject(new Error('네트워크 오류예요. 인터넷 연결이나 방화벽을 확인해 주세요. (' +
            (err && err.message ? err.message : 'fetch failed') + ')'));
        }
      });
    });
  }

  function serverMessage(res) {
    if (res && res.data && res.data.error && res.data.error.message) return String(res.data.error.message);
    if (res && res.raw) return String(res.raw).slice(0, 220);
    return '';
  }

  function friendlyError(status, msg) {
    var m = String(msg || '');
    if (status === 401 || status === 403) return 'API 키가 올바르지 않거나 권한이 없어요. ⚙️ 설정에서 키를 다시 확인해 주세요.';
    if (status === 402) return '크레딧이 부족해요. 결제(Billing) 상태를 확인해 주세요.';
    if (status === 429) return '호출 한도를 넘었거나 크레딧이 부족해요. 잠시 뒤 다시 시도하거나 결제 상태를 확인해 주세요.';
    if (status === 400 && /credit|quota|billing/i.test(m)) return '크레딧이 부족해요. 결제(Billing) 상태를 확인해 주세요.';
    if (status === 404 && /model/i.test(m)) return '이 키로는 그 모델을 쓸 수 없어요. ⚙️ 설정에서 모델명을 바꿔 보세요.';
    if (status === 404) return '요청 주소를 찾지 못했어요. 잠시 뒤 다시 시도해 주세요.';
    if (status === 413) return '보낸 내용이 너무 길어요. 대화를 조금 지우고 다시 시도해 주세요.';
    if (status === 529 || status === 503) return '서버가 잠시 붐비고 있어요. 1분 뒤 다시 시도해 주세요.';
    if (status) return '호출에 실패했어요 (HTTP ' + status + ').' + (m ? ' 서버: ' + m.slice(0, 200) : '');
    return m || '알 수 없는 오류가 났어요.';
  }

  function isModelIssue(status, msg) {
    return status === 404 || (status === 400 && /model/i.test(String(msg || '')));
  }

  function callClaudeOnce(model, system, prompt, key) {
    return fetchJSON('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': key,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true'
      },
      body: JSON.stringify({
        model: model,
        max_tokens: 1024,
        system: system,
        messages: [{ role: 'user', content: prompt }]
      })
    });
  }

  function parseClaude(res) {
    if (res.ok) {
      var d = res.data || {};
      var text = '';
      if (Array.isArray(d.content)) {
        for (var i = 0; i < d.content.length; i++) {
          var part = d.content[i];
          if (part && part.type === 'text' && part.text) text += part.text;
        }
      }
      var u = d.usage || {};
      return {
        ok: true,
        text: (text || '').trim() || '(빈 응답이 왔어요)',
        model: d.model || '',
        inTok: u.input_tokens || 0,
        outTok: u.output_tokens || 0
      };
    }
    var msg = serverMessage(res);
    return {
      ok: false,
      status: res.status,
      modelIssue: isModelIssue(res.status, msg),
      message: friendlyError(res.status, msg)
    };
  }

  function callOpenAIOnce(model, system, prompt, key) {
    var body = {
      model: model,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: prompt }
      ]
    };
    if (/^(o\d|gpt-5|gpt-6)/i.test(model)) {
      body.max_completion_tokens = 1200;
    } else {
      body.max_tokens = 1024;
      body.temperature = 0.7;
    }
    return fetchJSON('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'authorization': 'Bearer ' + key
      },
      body: JSON.stringify(body)
    });
  }

  function parseOpenAI(res) {
    if (res.ok) {
      var d = res.data || {};
      var text = '';
      if (d.choices && d.choices[0] && d.choices[0].message) {
        text = d.choices[0].message.content || '';
      }
      var u = d.usage || {};
      return {
        ok: true,
        text: String(text).trim() || '(빈 응답이 왔어요)',
        model: d.model || '',
        inTok: u.prompt_tokens || 0,
        outTok: u.completion_tokens || 0
      };
    }
    var msg = serverMessage(res);
    return {
      ok: false,
      status: res.status,
      modelIssue: isModelIssue(res.status, msg),
      message: friendlyError(res.status, msg)
    };
  }

  function alternativeModels(primary, list) {
    return list.filter(function (m) { return m !== primary; }).slice(0, 3);
  }

  async function callClaude(system, prompt) {
    var key = keyOf('claude');
    var primary = modelOf('claude');
    var parsed = parseClaude(await callClaudeOnce(primary, system, prompt, key));

    if (!parsed.ok && parsed.modelIssue) {
      var list = alternativeModels(primary, CLAUDE_FALLBACKS);
      for (var i = 0; i < list.length; i++) {
        var next = parseClaude(await callClaudeOnce(list[i], system, prompt, key));
        if (next.ok) {
          next.switched = true;
          state.settings.claudeModel = list[i];
          saveSettings();
          renderStatus();
          toast('이 키에서 쓸 수 있는 모델로 바꿨어요: ' + list[i]);
          return next;
        }
        if (!next.modelIssue) return next;
      }
    }
    return parsed;
  }

  async function callOpenAI(system, prompt) {
    var key = keyOf('gpt');
    var primary = modelOf('gpt');
    var parsed = parseOpenAI(await callOpenAIOnce(primary, system, prompt, key));

    if (!parsed.ok && parsed.modelIssue) {
      var list = alternativeModels(primary, OPENAI_FALLBACKS);
      for (var i = 0; i < list.length; i++) {
        var next = parseOpenAI(await callOpenAIOnce(list[i], system, prompt, key));
        if (next.ok) {
          next.switched = true;
          state.settings.openaiModel = list[i];
          saveSettings();
          renderStatus();
          toast('이 키에서 쓸 수 있는 모델로 바꿨어요: ' + list[i]);
          return next;
        }
        if (!next.modelIssue) return next;
      }
    }
    return parsed;
  }

  async function callAssistant(id, text, excludeId) {
    var system = systemPrompt(id);
    var prompt = buildPrompt(text, excludeId);
    var out;

    if (id === 'claude') out = await callClaude(system, prompt);
    else out = await callOpenAI(system, prompt);

    if (out.ok) {
      bumpUsage(id === 'claude' ? 'anthropic' : 'openai', out.inTok, out.outTok);
    }
    return out;
  }

  /* ─────────── 전송 ─────────── */
  function updateSendState() {
    el.btnSend.disabled = state.busy;
    el.btnSend.textContent = state.busy ? '…' : '전송';
    el.composerHint.textContent = state.busy
      ? '비서가 답하는 중이에요…'
      : '멘션 없이 보내면 연결된 비서가 함께 답해요 · Enter 전송 / Shift+Enter 줄바꿈';
  }

  function sendMessage() {
    if (state.busy) return;

    var text = (el.chatInput.value || '').trim();
    if (!text) return;

    var targets = resolveTargets(text);
    var added = addMessage({ role: 'user', who: 'user', text: text });

    el.chatInput.value = '';
    autoGrow();
    syncMentionChips();

    if (targets.indexOf('pickle') !== -1) {
      addMessage({
        role: 'note',
        emoji: '🥒',
        text: '**피클**은 이 페이지에 직접 연결되어 있지 않아요. 아래 버튼으로 지금 대화를 복사해서 피클 앱 채팅에 붙여넣으면 이어서 도와드려요.',
        action: 'copy-chat'
      });
    }

    var apiTargets = targets.filter(function (id) { return id !== 'pickle'; });
    var missing = apiTargets.filter(function (id) { return !keyOf(id); });
    var ready = apiTargets.filter(function (id) { return !!keyOf(id); });

    if (missing.length === 2) {
      addMessage({
        role: 'note',
        emoji: '🔑',
        text: '**클로드와 GPT** 모두 아직 API 키가 없어서 대답할 수 없어요. ⚙️ 설정에서 키를 넣어 주세요.',
        action: 'open-settings'
      });
    } else if (missing.length === 1) {
      addMessage({
        role: 'note',
        emoji: '🔑',
        text: '**' + ASSISTANTS[missing[0]].name + '**는 아직 API 키가 없어서 대답할 수 없어요. ⚙️ 설정에서 키를 넣어 주세요.',
        action: 'open-settings'
      });
    }
    if (!ready.length) return;
    runReplies(ready, text, added.id);
  }

  async function runReplies(ids, text, excludeId) {
    state.busy = true;
    updateSendState();

    for (var i = 0; i < ids.length; i++) {
      var id = ids[i];
      state.typing = id;
      renderChat();

      var res;
      try {
        res = await callAssistant(id, text, excludeId);
      } catch (err) {
        res = { ok: false, message: (err && err.message) || '알 수 없는 오류가 났어요.' };
      }

      state.typing = '';

      if (res.ok) {
        addMessage({
          role: 'assistant',
          who: id,
          text: res.text,
          model: res.model || modelOf(id),
          inTok: res.inTok,
          outTok: res.outTok,
          switched: !!res.switched
        });
      } else {
        addMessage({
          role: 'error',
          who: id,
          text: '**' + ASSISTANTS[id].name + ' 호출 실패**\n' + res.message
        });
      }
    }

    state.typing = '';
    state.busy = false;
    updateSendState();
    renderChat();
    renderStatus();
    renderBadge();
  }

  function autoGrow() {
    var ta = el.chatInput;
    ta.style.height = 'auto';
    ta.style.height = Math.min(ta.scrollHeight, 118) + 'px';
  }

  /* ─────────── 탭 / 채널 UI ─────────── */
  function showTab(name) {
    state.tab = name;

    el.tabs.forEach(function (t) {
      var on = t.getAttribute('data-tab') === name;
      t.classList.toggle('is-active', on);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
    });

    Object.keys(el.panels).forEach(function (key) {
      var p = el.panels[key];
      var on = key === name;
      p.classList.toggle('is-active', on);
      if (on) p.removeAttribute('hidden');
      else p.setAttribute('hidden', '');
    });

    if (name === 'meeting') renderChat();
    if (name === 'tasks') renderTasks();
    if (name === 'status') renderStatus();
    if (name === 'memos') renderMemos();
  }

  function showChannel(id) {
    if (!CHANNELS[id]) return;
    state.channel = id;
    state.ui.channel = id;
    saveUI();

    el.channels.forEach(function (b) {
      b.classList.toggle('is-active', b.getAttribute('data-channel') === id);
    });

    var ch = CHANNELS[id];
    el.channelTitle.textContent = ch.label;
    el.channelSub.textContent = ch.sub;
    renderChat();
  }

  function syncMentionChips() {
    var v = el.chatInput.value || '';
    var buttons = el.mentionChips.querySelectorAll('[data-mention]');
    for (var i = 0; i < buttons.length; i++) {
      var b = buttons[i];
      var key = b.getAttribute('data-mention');
      var on = false;
      if (key === 'all') on = /@\s*(전체|모두|다들|all)/i.test(v);
      if (key === 'claude') on = /@\s*(클로드|claude)/i.test(v);
      if (key === 'gpt') on = /@\s*(gpt|지피티|쥐피티)/i.test(v);
      if (key === 'pickle') on = /@\s*(피클|pickle)/i.test(v);
      b.classList.toggle('is-on', on);
    }
  }

  function insertMention(kind) {
    var label = '@전체 ';
    if (kind === 'claude') label = '@클로드 ';
    if (kind === 'gpt') label = '@GPT ';
    if (kind === 'pickle') label = '@피클 ';

    var ta = el.chatInput;
    var start = typeof ta.selectionStart === 'number' ? ta.selectionStart : ta.value.length;
    var end = typeof ta.selectionEnd === 'number' ? ta.selectionEnd : ta.value.length;
    var v = ta.value;
    ta.value = v.slice(0, start) + label + v.slice(end);
    var pos = start + label.length;
    ta.focus();
    try { ta.setSelectionRange(pos, pos); } catch (e) {}
    autoGrow();
    syncMentionChips();
  }

  function renderBadge() {
    var ids = connectedIds();
    el.statusBadge.classList.toggle('is-on', ids.length > 0);
    el.statusBadge.textContent = ids.length
      ? (ids.length === 2 ? '실시간 연결' : ASSISTANTS[ids[0]].name + ' 연결됨')
      : '연결 대기';
    el.keyBanner.hidden = ids.length > 0;
  }

  /* ─────────── 복사용 텍스트 ─────────── */
  function tasksAsText() {
    var todo = state.tasks.filter(function (t) { return !t.done; });
    var done = state.tasks.filter(function (t) { return t.done; });
    var lines = ['[단아 비서실 · 작업실] ' + stampOf(Date.now())];

    if (todo.length) {
      lines.push('');
      lines.push('■ 하는 중 (' + todo.length + ')');
      todo.forEach(function (t, i) {
        lines.push((i + 1) + '. ' + t.title);
        if (t.note) lines.push('   ↳ ' + t.note.replace(/\n/g, ' '));
      });
    }
    if (done.length) {
      lines.push('');
      lines.push('☑ 끝난 일 (' + done.length + ')');
      done.forEach(function (t) { lines.push('- ' + t.title); });
    }
    if (!todo.length && !done.length) lines.push('', '아직 등록된 작업이 없어요.');
    lines.push('');
    lines.push('이 목록으로 피클에게 이어서 부탁할게요.');
    return lines.join('\n');
  }

  function chatAsText(channelId) {
    var list = state.chats[channelId] || [];
    var ch = CHANNELS[channelId] || CHANNELS.grand;
    var lines = ['[단아 비서실 · ' + ch.short + '] ' + stampOf(Date.now()), ''];

    list.slice(-30).forEach(function (m) {
      if (m.role === 'note' || m.role === 'error') return;
      var who = m.role === 'user' ? '단아' : (ASSISTANTS[m.who] ? ASSISTANTS[m.who].name : '비서');
      lines.push(who + ' (' + timeOf(m.ts) + '): ' + String(m.text).replace(/\s+/g, ' '));
    });
    if (lines.length <= 2) lines.push('(대화 없음)');
    lines.push('');
    lines.push('이 내용으로 피클에게 이어서 부탁할게요.');
    return lines.join('\n');
  }

  /* ─────────── 작업실 ─────────── */
  function closestEl(node, className) {
    while (node && node.nodeType === 1) {
      if (node.classList && node.classList.contains(className)) return node;
      node = node.parentNode;
    }
    return null;
  }

  function taskById(id) {
    for (var i = 0; i < state.tasks.length; i++) {
      if (state.tasks[i].id === id) return state.tasks[i];
    }
    return null;
  }

  function sortedTasks() {
    var todo = state.tasks.filter(function (t) { return !t.done; });
    var done = state.tasks.filter(function (t) { return t.done; });
    todo.sort(function (a, b) { return b.createdAt - a.createdAt; });
    done.sort(function (a, b) { return (b.doneAt || 0) - (a.doneAt || 0); });
    return todo.concat(done);
  }

  function renderTasks() {
    var todoCount = state.tasks.filter(function (t) { return !t.done; }).length;
    var doneCount = state.tasks.filter(function (t) { return t.done; }).length;

    el.countTodo.textContent = todoCount;
    el.countDone.textContent = doneCount;
    el.countAll.textContent = state.tasks.length;

    el.taskSummary.textContent = state.tasks.length
      ? (todoCount ? todoCount + '개 하는 중 · ' + doneCount + '개 완료' : '오늘 일 다 끝냈어요 🎉')
      : '할 일을 적어 두면 여기서 바로 체크할 수 있어요';

    var buttons = el.taskFilters.querySelectorAll('[data-filter]');
    for (var i = 0; i < buttons.length; i++) {
      buttons[i].classList.toggle('is-active', buttons[i].getAttribute('data-filter') === state.taskFilter);
    }

    var list = sortedTasks().filter(function (t) {
      if (state.taskFilter === 'todo') return !t.done;
      if (state.taskFilter === 'done') return t.done;
      return true;
    });

    el.taskList.innerHTML = list.map(function (t) {
      var tag = t.done ? '<span class="task-tag is-done">완료</span>' : '<span class="task-tag">하는 중</span>';
      var when = t.done ? '끝냄 ' + stampOf(t.doneAt || t.createdAt) : '추가 ' + stampOf(t.createdAt);
      return '<div class="task' + (t.done ? ' is-done' : '') + '" data-id="' + escapeHtml(t.id) + '">' +
        '<button type="button" class="task-check" data-act="toggle" aria-label="완료 표시">' + (t.done ? '✓' : '') + '</button>' +
        '<div class="task-body">' +
          '<div class="task-title">' + escapeHtml(t.title) + '</div>' +
          (t.note ? '<div class="task-note">' + escapeHtml(t.note) + '</div>' : '') +
          '<div class="task-foot">' + tag + '<span>' + when + '</span></div>' +
        '</div>' +
        '<div class="task-actions">' +
          '<button type="button" class="task-act" data-act="copy" aria-label="복사" title="복사">📋</button>' +
          '<button type="button" class="task-act" data-act="del" aria-label="삭제" title="삭제">✕</button>' +
        '</div>' +
      '</div>';
    }).join('');

    el.taskEmpty.hidden = list.length > 0;
    if (!list.length) {
      el.taskEmpty.textContent = state.taskFilter === 'done'
        ? '아직 끝낸 일이 없어요.'
        : state.taskFilter === 'all'
          ? '아직 작업이 없어요. 위에 한 줄 적어 보세요 🌱'
          : '하는 중인 일이 없어요. 위에 한 줄 적어 보세요 🌱';
    }
  }

  function addTask() {
    var title = (el.taskInput.value || '').trim();
    if (!title) { el.taskInput.focus(); return; }

    state.tasks.push({
      id: uid(),
      title: title,
      note: (el.taskNote.value || '').trim(),
      done: false,
      createdAt: Date.now(),
      doneAt: 0
    });
    saveTasks();

    el.taskInput.value = '';
    el.taskNote.value = '';
    el.taskNote.style.height = '';
    state.taskFilter = 'todo';
    renderTasks();
    toast('작업을 추가했어요', 'ok');
    el.taskInput.focus();
  }

  /* ─────────── 비서현황 ─────────── */
  function renderStatus() {
    var cards = [];

    ['claude', 'gpt'].forEach(function (id) {
      var a = ASSISTANTS[id];
      var on = !!keyOf(id);
      var u = usageFor(id === 'claude' ? 'anthropic' : 'openai');
      cards.push(
        '<div class="assistant-card">' +
          '<div class="assistant-avatar avatar-' + a.id + '">' + a.emoji + '</div>' +
          '<div class="assistant-main">' +
            '<div class="assistant-top">' +
              '<span class="assistant-name">' + a.name + '</span>' +
              '<span class="assistant-role">' + a.role + '</span>' +
              '<span class="status-pill ' + (on ? 'is-on' : 'is-off') + '">' + (on ? '● 연결됨' : '○ 키 없음') + '</span>' +
            '</div>' +
            '<div class="assistant-meta">' +
              '<span>모델 <b>' + escapeHtml(modelOf(id)) + '</b></span>' +
              '<span>오늘 <b>' + u.count + '회</b></span>' +
              '<span>마지막 ' + (u.last ? timeOf(u.last) : '—') + '</span>' +
            '</div>' +
            (on ? '' : '<button type="button" class="assistant-act" data-act="settings">🔑 API 키 넣기</button>') +
          '</div>' +
        '</div>'
      );
    });

    var p = ASSISTANTS.pickle;
    cards.push(
      '<div class="assistant-card">' +
        '<div class="assistant-avatar avatar-pickle">' + p.emoji + '</div>' +
        '<div class="assistant-main">' +
          '<div class="assistant-top">' +
            '<span class="assistant-name">' + p.name + '</span>' +
            '<span class="assistant-role">' + p.role + '</span>' +
            '<span class="status-pill is-on">● 앱 연동</span>' +
          '</div>' +
          '<div class="assistant-meta">' +
            '<span>이 페이지에서는 대화 대신 <b>작업·메모</b>로 함께해요</span>' +
          '</div>' +
          '<button type="button" class="assistant-act" data-act="go-tasks">📋 작업실 가기</button>' +
        '</div>' +
      '</div>'
    );

    el.statusCards.innerHTML = cards.join('');

    var claudeU = usageFor('anthropic');
    var gptU = usageFor('openai');

    el.usageGrid.innerHTML =
      '<div class="usage-cell"><span class="u-emoji">🌸</span><span class="u-num">' + claudeU.count + '</span><span class="u-label">클로드</span></div>' +
      '<div class="usage-cell"><span class="u-emoji">💠</span><span class="u-num">' + gptU.count + '</span><span class="u-label">GPT</span></div>' +
      '<div class="usage-cell"><span class="u-emoji">🥒</span><span class="u-num">' + state.tasks.filter(function (t) { return !t.done; }).length + '</span><span class="u-label">피클(할 일)</span></div>';

    var tokens = claudeU.inTok + claudeU.outTok + gptU.inTok + gptU.outTok;
    el.usageFoot.textContent = '집계 날짜 ' + dateKey() + (tokens ? ' · 사용 토큰 ' + tokens.toLocaleString() : '');

    var ids = connectedIds();
    el.statusSub.textContent = ids.length
      ? ids.map(function (id) { return ASSISTANTS[id].name; }).join(' · ') + ' 연결됨 · 오늘 ' + (claudeU.count + gptU.count) + '회 호출'
      : '키를 넣으면 호출 기록이 여기에 쌓여요';
  }

  /* ─────────── 메모 ─────────── */
  function renderMemos() {
    var q = state.memoQuery.trim().toLowerCase();
    var list = state.memos.slice().sort(function (a, b) { return b.updatedAt - a.updatedAt; });

    if (q) {
      list = list.filter(function (m) { return String(m.text).toLowerCase().indexOf(q) !== -1; });
    }

    el.memoSub.textContent = state.memos.length
      ? state.memos.length + '개 메모' + (q ? ' · 검색 ' + list.length + '개' : '')
      : '생각나는 대로 적어 두세요';

    el.memoList.innerHTML = list.map(function (m) {
      if (state.editingMemo === m.id) {
        return '<div class="memo" data-id="' + escapeHtml(m.id) + '">' +
          '<div class="memo-edit">' +
            '<textarea class="field" rows="3" data-role="memo-edit-input">' + escapeHtml(m.text) + '</textarea>' +
            '<div class="memo-edit-row">' +
              '<button type="button" class="memo-act" data-act="cancel-edit">취소</button>' +
              '<button type="button" class="primary-btn" style="height:28px;padding:0 12px;font-size:11px" data-act="save-edit">저장</button>' +
            '</div>' +
          '</div>' +
        '</div>';
      }
      return '<div class="memo" data-id="' + escapeHtml(m.id) + '">' +
        '<div class="memo-text">' + escapeHtml(m.text) + '</div>' +
        '<div class="memo-foot">' +
          '<span class="memo-time">' + stampOf(m.updatedAt) + (m.updatedAt !== m.createdAt ? ' · 수정' : '') + '</span>' +
          '<span class="memo-acts">' +
            '<button type="button" class="memo-act" data-act="copy">📋</button>' +
            '<button type="button" class="memo-act" data-act="edit">수정</button>' +
            '<button type="button" class="memo-act" data-act="del">삭제</button>' +
          '</span>' +
        '</div>' +
      '</div>';
    }).join('');

    el.memoEmpty.hidden = list.length > 0;
    if (!list.length) el.memoEmpty.textContent = q ? '검색 결과가 없어요.' : '메모가 비어 있어요. 첫 메모를 남겨 보세요 🍯';
  }

  function memoById(id) {
    for (var i = 0; i < state.memos.length; i++) {
      if (state.memos[i].id === id) return state.memos[i];
    }
    return null;
  }

  function addMemo() {
    var text = (el.memoInput.value || '').trim();
    if (!text) { el.memoInput.focus(); return; }
    state.memos.push({ id: uid(), text: text, createdAt: Date.now(), updatedAt: Date.now() });
    saveMemos();
    el.memoInput.value = '';
    renderMemos();
    toast('메모를 저장했어요', 'ok');
    el.memoInput.focus();
  }

  /* ─────────── 설정 ─────────── */
  function openSettings() {
    el.setClaudeKey.value = state.settings.claudeKey || '';
    el.setClaudeModel.value = state.settings.claudeModel || DEFAULT_SETTINGS.claudeModel;
    el.setOpenaiKey.value = state.settings.openaiKey || '';
    el.setOpenaiModel.value = state.settings.openaiModel || DEFAULT_SETTINGS.openaiModel;
    el.setClaudeKey.type = 'password';
    el.setOpenaiKey.type = 'password';
    el.btnToggleClaudeKey.textContent = '보기';
    el.btnToggleOpenaiKey.textContent = '보기';
    el.testClaudeResult.textContent = '';
    el.testClaudeResult.className = 'test-result';
    el.testGptResult.textContent = '';
    el.testGptResult.className = 'test-result';
    el.settingsModal.hidden = false;
  }

  function closeSettings() {
    el.settingsModal.hidden = true;
  }

  function saveSettingsFromModal() {
    state.settings.claudeKey = (el.setClaudeKey.value || '').trim();
    state.settings.claudeModel = (el.setClaudeModel.value || '').trim() || DEFAULT_SETTINGS.claudeModel;
    state.settings.openaiKey = (el.setOpenaiKey.value || '').trim();
    state.settings.openaiModel = (el.setOpenaiModel.value || '').trim() || DEFAULT_SETTINGS.openaiModel;

    saveSettings();
    renderBadge();
    renderStatus();
    renderChat();
    closeSettings();
    toast(connectedIds().length ? '저장했어요 · ' + connectedIds().length + '명 연결됨' : '저장했어요', 'ok');
  }

  function setTestResult(node, text, kind) {
    node.textContent = text;
    node.className = 'test-result' + (kind === 'ok' ? ' is-ok' : kind === 'fail' ? ' is-fail' : '');
  }

  async function testClaudeKey() {
    var key = (el.setClaudeKey.value || '').trim();
    var model = (el.setClaudeModel.value || '').trim() || DEFAULT_SETTINGS.claudeModel;
    if (!key) { setTestResult(el.testClaudeResult, '키를 먼저 넣어 주세요', 'fail'); return; }

    el.btnTestClaude.disabled = true;
    setTestResult(el.testClaudeResult, '확인 중…', '');
    try {
      var res = await fetchJSON('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': key,
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true'
        },
        body: JSON.stringify({
          model: model,
          max_tokens: 24,
          messages: [{ role: 'user', content: '연결 테스트입니다. "연결됐어요"라고만 답해 주세요.' }]
        })
      }, 45000);

      var parsed = parseClaude(res);
      if (parsed.ok) setTestResult(el.testClaudeResult, '연결됐어요 · ' + (parsed.model || model), 'ok');
      else setTestResult(el.testClaudeResult, parsed.message, 'fail');
    } catch (err) {
      setTestResult(el.testClaudeResult, (err && err.message) || '테스트 실패', 'fail');
    } finally {
      el.btnTestClaude.disabled = false;
    }
  }

  async function testGptKey() {
    var key = (el.setOpenaiKey.value || '').trim();
    var model = (el.setOpenaiModel.value || '').trim() || DEFAULT_SETTINGS.openaiModel;
    if (!key) { setTestResult(el.testGptResult, '키를 먼저 넣어 주세요', 'fail'); return; }

    el.btnTestGpt.disabled = true;
    setTestResult(el.testGptResult, '확인 중…', '');
    try {
      var body = {
        model: model,
        messages: [
          { role: 'system', content: '연결 테스트 도우미입니다.' },
          { role: 'user', content: '연결 테스트입니다. "연결됐어요"라고만 답해 주세요.' }
        ]
      };
      if (/^(o\d|gpt-5|gpt-6)/i.test(model)) body.max_completion_tokens = 40;
      else { body.max_tokens = 24; body.temperature = 0.2; }

      var res = await fetchJSON('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'authorization': 'Bearer ' + key
        },
        body: JSON.stringify(body)
      }, 45000);

      var parsed = parseOpenAI(res);
      if (parsed.ok) setTestResult(el.testGptResult, '연결됐어요 · ' + (parsed.model || model), 'ok');
      else setTestResult(el.testGptResult, parsed.message, 'fail');
    } catch (err) {
      setTestResult(el.testGptResult, (err && err.message) || '테스트 실패', 'fail');
    } finally {
      el.btnTestGpt.disabled = false;
    }
  }

  function resetAllData() {
    var ok = window.confirm('대화·작업·메모·API 키를 모두 지웁니다.\n되돌릴 수 없어요. 계속할까요?');
    if (!ok) return;

    [LS.settings, LS.chats, LS.tasks, LS.memos, LS.usage, LS.ui].forEach(function (k) {
      try { window.localStorage.removeItem(k); } catch (e) {}
    });

    state.settings = clone(DEFAULT_SETTINGS);
    state.chats = {};
    state.tasks = [];
    state.memos = [];
    state.usage = {};
    state.ui = {};
    state.channel = 'grand';
    state.editingMemo = null;

    renderChat();
    renderTasks();
    renderMemos();
    renderStatus();
    renderBadge();
    closeSettings();
    toast('모든 데이터를 지웠어요');
  }

  /* ─────────── 이벤트 ─────────── */
  function bindEvents() {
    el.tabs.forEach(function (t) {
      t.addEventListener('click', function () { showTab(t.getAttribute('data-tab')); });
    });

    el.channels.forEach(function (b) {
      b.addEventListener('click', function () { showChannel(b.getAttribute('data-channel')); });
    });

    el.btnClearChannel.addEventListener('click', function () {
      if (!chatMessages().length) { toast('지울 대화가 없어요'); return; }
      if (!window.confirm(CHANNELS[state.channel].short + ' 대화를 모두 지울까요?')) return;
      state.chats[state.channel] = [];
      saveChats();
      renderChat();
      toast('대화를 지웠어요');
    });

    el.btnSettings.addEventListener('click', openSettings);
    el.btnBannerSettings.addEventListener('click', openSettings);
    el.btnStatusSettings.addEventListener('click', openSettings);
    el.statusBadge.addEventListener('click', openSettings);

    el.chatInput.addEventListener('input', function () {
      autoGrow();
      syncMentionChips();
    });

    el.chatInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        sendMessage();
      }
    });

    el.btnSend.addEventListener('click', sendMessage);

    el.mentionChips.addEventListener('click', function (e) {
      var btn = closestEl(e.target, 'chip-mention');
      if (!btn) return;
      insertMention(btn.getAttribute('data-mention'));
    });

    el.chatList.addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('[data-act]') : null;
      if (!btn) return;
      var act = btn.getAttribute('data-act');
      if (act === 'open-settings') openSettings();
      if (act === 'copy-chat') copyText(chatAsText(state.channel), '대화를 복사했어요 · 피클 앱에 붙여넣기 📋');
      if (act === 'copy-tasks') copyText(tasksAsText(), '작업 목록을 복사했어요 📋');
    });

    /* 작업실 */
    el.taskForm.addEventListener('submit', function (e) {
      e.preventDefault();
      addTask();
    });

    el.taskNote.addEventListener('input', function () {
      el.taskNote.style.height = 'auto';
      el.taskNote.style.height = Math.min(el.taskNote.scrollHeight, 120) + 'px';
    });

    el.taskFilters.addEventListener('click', function (e) {
      var btn = closestEl(e.target, 'filter');
      if (!btn) return;
      state.taskFilter = btn.getAttribute('data-filter');
      renderTasks();
    });

    el.taskList.addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('[data-act]') : null;
      if (!btn) return;
      var card = closestEl(btn, 'task');
      if (!card) return;
      var t = taskById(card.getAttribute('data-id'));
      if (!t) return;
      var act = btn.getAttribute('data-act');

      if (act === 'toggle') {
        t.done = !t.done;
        t.doneAt = t.done ? Date.now() : 0;
        saveTasks();
        renderTasks();
        renderStatus();
        if (t.done) toast('끝! 잘했어요 🎉', 'ok');
      } else if (act === 'del') {
        if (!window.confirm('"' + t.title + '" 작업을 지울까요?')) return;
        state.tasks = state.tasks.filter(function (x) { return x.id !== t.id; });
        saveTasks();
        renderTasks();
        renderStatus();
        toast('작업을 지웠어요');
      } else if (act === 'copy') {
        copyText(t.title + (t.note ? '\n' + t.note : ''), '작업을 복사했어요 📋');
      }
    });

    el.btnCopyTasks.addEventListener('click', function () {
      copyText(tasksAsText(), '작업 목록을 복사했어요 · 피클 앱에 붙여넣기 📋');
    });

    /* 비서현황 */
    el.statusCards.addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('[data-act]') : null;
      if (!btn) return;
      var act = btn.getAttribute('data-act');
      if (act === 'settings') openSettings();
      if (act === 'go-tasks') showTab('tasks');
    });

    /* 메모 */
    el.memoForm.addEventListener('submit', function (e) {
      e.preventDefault();
      addMemo();
    });

    el.btnMemoFocus.addEventListener('click', function () {
      showTab('memos');
      el.memoInput.focus();
    });

    el.memoSearch.addEventListener('input', function () {
      state.memoQuery = el.memoSearch.value || '';
      renderMemos();
    });

    el.memoList.addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('[data-act]') : null;
      if (!btn) return;
      var card = closestEl(btn, 'memo');
      if (!card) return;
      var m = memoById(card.getAttribute('data-id'));
      if (!m) return;
      var act = btn.getAttribute('data-act');

      if (act === 'copy') {
        copyText(m.text, '메모를 복사했어요 📋');
      } else if (act === 'edit') {
        state.editingMemo = m.id;
        renderMemos();
        var input = el.memoList.querySelector('[data-role="memo-edit-input"]');
        if (input) { input.focus(); input.setSelectionRange(input.value.length, input.value.length); }
      } else if (act === 'cancel-edit') {
        state.editingMemo = null;
        renderMemos();
      } else if (act === 'save-edit') {
        var field = card.querySelector('[data-role="memo-edit-input"]');
        var text = field ? (field.value || '').trim() : '';
        if (!text) { toast('내용이 비어 있어요', 'error'); return; }
        m.text = text;
        m.updatedAt = Date.now();
        saveMemos();
        state.editingMemo = null;
        renderMemos();
        toast('메모를 고쳤어요', 'ok');
      } else if (act === 'del') {
        if (!window.confirm('이 메모를 지울까요?\n\n' + m.text.slice(0, 40))) return;
        state.memos = state.memos.filter(function (x) { return x.id !== m.id; });
        if (state.editingMemo === m.id) state.editingMemo = null;
        saveMemos();
        renderMemos();
        toast('메모를 지웠어요');
      }
    });

    /* 설정 */
    el.btnCloseSettings.addEventListener('click', closeSettings);
    el.btnCancelSettings.addEventListener('click', closeSettings);
    el.btnSaveSettings.addEventListener('click', saveSettingsFromModal);
    el.btnTestClaude.addEventListener('click', testClaudeKey);
    el.btnTestGpt.addEventListener('click', testGptKey);
    el.btnResetData.addEventListener('click', resetAllData);

    el.btnToggleClaudeKey.addEventListener('click', function () {
      var show = el.setClaudeKey.type === 'password';
      el.setClaudeKey.type = show ? 'text' : 'password';
      el.btnToggleClaudeKey.textContent = show ? '숨기기' : '보기';
    });

    el.btnToggleOpenaiKey.addEventListener('click', function () {
      var show = el.setOpenaiKey.type === 'password';
      el.setOpenaiKey.type = show ? 'text' : 'password';
      el.btnToggleOpenaiKey.textContent = show ? '숨기기' : '보기';
    });

    el.settingsModal.addEventListener('click', function (e) {
      if (e.target === el.settingsModal) closeSettings();
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !el.settingsModal.hidden) closeSettings();
    });

    window.addEventListener('storage', function (e) {
      if (!e.key) return;
      if (e.key === LS.settings) {
        state.settings = readJSON(LS.settings, DEFAULT_SETTINGS);
        renderBadge();
        renderStatus();
      }
    });
  }

  /* ─────────── 시작 ─────────── */
  function init() {
    bindEvents();
    showChannel(state.channel);
    showTab('meeting');
    renderTasks();
    renderMemos();
    renderStatus();
    renderBadge();
    updateSendState();
    autoGrow();

    if (!connectedIds().length) {
      window.setTimeout(function () {
        if (!connectedIds().length) toast('⚙️ 설정에서 클로드 API 키를 넣으면 대화를 시작할 수 있어요');
      }, 900);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
