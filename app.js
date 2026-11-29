/* ══════════════════════════════════════════════════════════
   🏢 단아 비서실 — app.js
   오피스 맵 · 우드/핑크 테마 · 클로드·GPT·피클 티키타카 대화방
   ══════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  /* ─────────── 저장소 키 (기존 데이터 100% 호환) ─────────── */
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

  var CLAUDE_FALLBACKS = [
    'claude-sonnet-4-6',
    'claude-sonnet-5-5',
    'claude-haiku-4-5',
    'claude-sonnet-4-5',
    'claude-sonnet-4-20250514'
  ];
  var OPENAI_FALLBACKS = ['gpt-4o-mini', 'gpt-4.1-mini', 'gpt-4o', 'gpt-5-mini'];

  var ASSISTANTS = {
    claude: { id: 'claude', name: '클로드', role: '전략기획 비서', emoji: '🌸' },
    gpt: { id: 'gpt', name: 'GPT', role: '아이디어·실무 비서', emoji: '💠' },
    pickle: { id: 'pickle', name: '피클', role: '메인 비서 · 시사 지킴이', emoji: '🥒' }
  };

  var CHANNELS = {
    grand: {
      id: 'grand',
      icon: '💬',
      title: '회의실',
      sub: '클로드 · GPT · 피클이 서로 의견 주고받으며 떠드는 방',
      intro: '단아 님이 주제를 던지면 클로드·GPT·피클이 서로 이름을 부르며 주거니 받거니 떠들어요! 한 명만 부르려면 @클로드, @GPT처럼 멘션해 주세요.',
      rule: '회의실이다. 비서들이 서로 이름을 부르며(클로드, GPT, 피클) 의견을 주고받고 반박하거나 맞장구치며 활기차게 대화한다.'
    },
    lounge: {
      id: 'lounge',
      icon: '☕',
      title: '라운지',
      sub: '시사랑 같이 소파에 앉아 편하게 수다 떠는 방',
      intro: '시사도 소파에 같이 앉아 있는 라운지예요 ☕ 고민, 메뉴 추천, 잡담 던지면 비서들끼리 편하게 수다 떨어요.',
      rule: '편하게 쉬는 라운지다. 딱딱한 보고 대신 동료끼리 소파에 앉아 수다 떨듯 장난도 치고 공감하며 가볍게 대화한다.'
    }
  };

  var SYSTEM_BASE = [
    "너는 단아 님의 개인 비서실에서 일하는 비서 '{NAME}'다. 역할은 '{ROLE}'.",
    '- 항상 한국어로 답한다. 친근하고 자연스러운 존댓말(또는 비서 동료끼리는 가벼운 반말/존댓말 섞인 티키타카)을 쓴다.',
    '- ★중요★ 한 번에 2~3문장으로 짧고 생동감 있게 말한다. 마크다운 표, 코드블록, 딱딱한 번호 매기기 보고서는 절대 쓰지 않는다.',
    '- ★중요★ 다른 비서(클로드, GPT, 피클)가 방금 한 말이 있으면 단아 님 질문에 똑같이 대답하지 말고, 반드시 그 비서의 이름을 부르며 직접 반응한다. (예: "어 클로드 말도 맞는데~", "GPT야 그건 너무 갔지 ㅋㅋ", "피클 말이 딱이네")',
    '- 답변 끝에 자기 이름을 붙이지 않는다.',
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
    room: 'command',
    channel: 'grand',
    theme: 'wood',
    banter: true,
    busy: false,
    typing: '',
    taskFilter: 'todo',
    memoQuery: '',
    editingMemo: null
  };

  if (!state.settings || typeof state.settings !== 'object') state.settings = clone(DEFAULT_SETTINGS);
  if (!state.chats || typeof state.chats !== 'object') state.chats = {};
  if (!Array.isArray(state.tasks)) state.tasks = [];
  if (!Array.isArray(state.memos)) state.memos = [];
  if (!state.usage || typeof state.usage !== 'object') state.usage = {};
  if (!state.ui || typeof state.ui !== 'object') state.ui = {};
  if (state.ui.theme === 'pink' || state.ui.theme === 'wood') state.theme = state.ui.theme;
  if (typeof state.ui.banter === 'boolean') state.banter = state.ui.banter;
  if (state.ui.room) state.room = state.ui.room;

  /* ─────────── DOM ─────────── */
  function $(id) { return document.getElementById(id); }

  var el = {
    metaThemeColor: $('metaThemeColor'),
    todayLabel: $('todayLabel'),
    statusBadge: $('statusBadge'),
    btnSettings: $('btnSettings'),
    themeBtns: Array.prototype.slice.call(document.querySelectorAll('[data-theme-pick]')),
    mapPins: Array.prototype.slice.call(document.querySelectorAll('.map-pin')),
    roomTabs: Array.prototype.slice.call(document.querySelectorAll('.room-tab')),

    panels: {
      command: $('panel-command'),
      chat: $('panel-chat'),
      tasks: $('panel-tasks'),
      memos: $('panel-memos'),
      status: $('panel-status')
    },

    cmdTaskTitle: $('cmdTaskTitle'),
    cmdTaskDesc: $('cmdTaskDesc'),

    chatRoomIcon: $('chatRoomIcon'),
    channelTitle: $('channelTitle'),
    channelSub: $('channelSub'),
    btnBanterToggle: $('btnBanterToggle'),
    btnClearChannel: $('btnClearChannel'),
    keyBanner: $('keyBanner'),
    btnBannerSettings: $('btnBannerSettings'),
    chatScroll: $('chatScroll'),
    chatList: $('chatList'),
    chatInput: $('chatInput'),
    btnSend: $('btnSend'),
    btnKeepTalking: $('btnKeepTalking'),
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

    memoForm: $('memoForm'),
    memoInput: $('memoInput'),
    memoList: $('memoList'),
    memoEmpty: $('memoEmpty'),
    memoSearch: $('memoSearch'),
    memoSub: $('memoSub'),
    btnMemoFocus: $('btnMemoFocus'),

    statusCards: $('statusCards'),
    statusSub: $('statusSub'),
    usageGrid: $('usageGrid'),
    usageFoot: $('usageFoot'),
    btnStatusSettings: $('btnStatusSettings'),
    btnExportBackup: $('btnExportBackup'),
    btnImportBackup: $('btnImportBackup'),
    importFileInput: $('importFileInput'),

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
  function clone(obj) { return JSON.parse(JSON.stringify(obj)); }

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
    return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
  }

  function pad2(n) { return n < 10 ? '0' + n : String(n); }

  function timeOf(ts) {
    var d = new Date(ts || Date.now());
    return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  function dateKey(d) {
    d = d || new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function stampOf(ts) {
    var d = new Date(ts || Date.now());
    return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  function formatTodayLabel() {
    var d = new Date();
    var days = ['일', '월', '화', '수', '목', '금', '토'];
    return (d.getMonth() + 1) + '월 ' + d.getDate() + '일 (' + days[d.getDay()] + ') 업데이트';
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function inlineMd(str) {
    return escapeHtml(str).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  }

  function renderRich(text) {
    return inlineMd(String(text || '').trim());
  }

  var toastTimer = null;
  function toast(msg, kind) {
    var node = document.createElement('div');
    node.className = 'toast' + (kind === 'error' ? ' is-error' : '');
    node.textContent = msg;
    el.toastWrap.appendChild(node);
    window.requestAnimationFrame(function () { node.classList.add('is-show'); });
    window.setTimeout(function () {
      node.classList.remove('is-show');
      window.setTimeout(function () {
        if (node.parentNode) node.parentNode.removeChild(node);
      }, 220);
    }, 2600);
    if (toastTimer) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () { toastTimer = null; }, 200);
  }

  function copyText(text, okMsg) {
    var done = function () { toast(okMsg || '복사했어요 📋'); };
    var fail = function () { toast('복사가 안 됐어요. 길게 눌러 복사해 주세요.', 'error'); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(function () {
        legacyCopy(text) ? done() : fail();
      });
    } else {
      legacyCopy(text) ? done() : fail();
    }
  }

  function legacyCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (e) { return false; }
  }

  function closestEl(node, className) {
    while (node && node.nodeType === 1) {
      if (node.classList && node.classList.contains(className)) return node;
      node = node.parentNode;
    }
    return null;
  }

  /* ─────────── 키 / 모델 / 사용량 ─────────── */
  function keyOf(id) {
    if (id === 'claude') return (state.settings.claudeKey || '').trim();
    if (id === 'gpt') return (state.settings.openaiKey || '').trim();
    return '';
  }

  function modelOf(id) {
    if (id === 'claude') return (state.settings.claudeModel || DEFAULT_SETTINGS.claudeModel).trim();
    if (id === 'gpt') return (state.settings.openaiModel || DEFAULT_SETTINGS.openaiModel).trim();
    return '';
  }

  function connectedIds() {
    var out = [];
    if (keyOf('claude')) out.push('claude');
    if (keyOf('gpt')) out.push('gpt');
    return out;
  }

  function usageFor(provider) {
    var k = dateKey();
    var day = state.usage[k] || {};
    var u = day[provider] || {};
    return {
      count: u.count || 0,
      inTok: u.inTok || 0,
      outTok: u.outTok || 0,
      last: u.last || 0
    };
  }

  function bumpUsage(provider, inTok, outTok) {
    var k = dateKey();
    if (!state.usage[k]) state.usage[k] = {};
    var cur = state.usage[k][provider] || { count: 0, inTok: 0, outTok: 0, last: 0 };
    cur.count += 1;
    cur.inTok += (inTok || 0);
    cur.outTok += (outTok || 0);
    cur.last = Date.now();
    state.usage[k][provider] = cur;
    saveUsage();
  }

  /* ─────────── 테마 & 오피스 맵 네비게이션 ─────────── */
  function applyTheme(theme) {
    if (theme !== 'wood' && theme !== 'pink') theme = 'wood';
    state.theme = theme;
    state.ui.theme = theme;
    saveUI();

    document.documentElement.setAttribute('data-theme', theme);
    if (el.metaThemeColor) {
      el.metaThemeColor.setAttribute('content', theme === 'pink' ? '#fff4f8' : '#fcf6ec');
    }

    el.themeBtns.forEach(function (b) {
      b.classList.toggle('is-active', b.getAttribute('data-theme-pick') === theme);
    });
  }

  function selectRoom(room) {
    var valid = ['command', 'meeting', 'lounge', 'tasks', 'memos', 'status'];
    if (valid.indexOf(room) === -1) room = 'command';

    state.room = room;
    state.ui.room = room;
    saveUI();

    el.mapPins.forEach(function (p) {
      p.classList.toggle('is-active', p.getAttribute('data-room') === room);
    });
    el.roomTabs.forEach(function (t) {
      var on = t.getAttribute('data-room') === room;
      t.classList.toggle('is-active', on);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
    });

    var isChat = (room === 'meeting' || room === 'lounge');
    var panelKey = isChat ? 'chat' : room;

    Object.keys(el.panels).forEach(function (k) {
      var p = el.panels[k];
      var on = (k === panelKey);
      p.classList.toggle('is-active', on);
      if (on) p.removeAttribute('hidden');
      else p.setAttribute('hidden', '');
    });

    if (isChat) {
      state.channel = (room === 'lounge') ? 'lounge' : 'grand';
      var ch = CHANNELS[state.channel];
      el.chatRoomIcon.textContent = ch.icon;
      el.channelTitle.textContent = ch.title;
      el.channelSub.textContent = ch.sub;
      renderChat();
    } else if (room === 'command') {
      renderCommand();
    } else if (room === 'tasks') {
      renderTasks();
    } else if (room === 'memos') {
      renderMemos();
    } else if (room === 'status') {
      renderStatus();
    }
  }

  function renderCommand() {
    var todoCount = state.tasks.filter(function (t) { return !t.done; }).length;
    el.cmdTaskTitle.textContent = todoCount ? '오늘 할 일 ' + todoCount + '건' : '오늘 할 일 없음';
    el.cmdTaskDesc.textContent = todoCount
      ? '작업실에서 바로 확인하고 완료 체크할 수 있어요'
      : '새로 등록된 할 일이 없어요 · 작업실에서 추가해 보세요';
  }

  /* ─────────── 채팅 렌더링 ─────────── */
  function chatMessages() {
    if (!Array.isArray(state.chats[state.channel])) state.chats[state.channel] = [];
    return state.chats[state.channel];
  }

  function addMessage(msg) {
    var list = chatMessages();
    var entry = Object.assign({ id: uid(), ts: Date.now() }, msg);
    list.push(entry);
    if (list.length > 160) state.chats[state.channel] = list.slice(-160);
    saveChats();
    renderChat();
    return entry;
  }

  function msgHtml(msg) {
    if (msg.role === 'note') {
      var act = '';
      if (msg.action === 'open-settings') {
        act = '<br><button type="button" class="msg-note-act" data-act="open-settings">⚙️ API 설정 열기</button>';
      } else if (msg.action === 'copy-chat') {
        act = '<br><button type="button" class="msg-note-act" data-act="copy-chat">📋 대화 복사해서 피클 앱에 보내기</button>';
      }
      return '<div class="msg-note">' + (msg.emoji ? msg.emoji + ' ' : '') + renderRich(msg.text) + act + '</div>';
    }

    if (msg.role === 'user') {
      return '<div class="msg msg-user">' +
        '<div class="msg-bubble">' + renderRich(msg.text) + '</div>' +
        '<div class="msg-time">' + timeOf(msg.ts) + '</div>' +
      '</div>';
    }

    var a = ASSISTANTS[msg.who] || { id: 'claude', name: '비서', emoji: '💬' };
    var cls = msg.role === 'error' ? 'msg-ai' : ('msg-ai who-' + a.id);
    return '<div class="msg ' + cls + '">' +
      '<div class="msg-who"><span>' + a.emoji + '</span><span>' + escapeHtml(a.name) + '</span></div>' +
      '<div class="msg-bubble">' + renderRich(msg.text) + '</div>' +
      '<div class="msg-time">' + timeOf(msg.ts) + '</div>' +
    '</div>';
  }

  function renderChat() {
    var list = chatMessages();
    var ch = CHANNELS[state.channel] || CHANNELS.grand;
    var html = '<div class="msg-note">' + ch.icon + ' ' + escapeHtml(ch.intro) + '</div>';

    html += list.map(msgHtml).join('');

    if (state.typing && ASSISTANTS[state.typing]) {
      var ta = ASSISTANTS[state.typing];
      html += '<div class="typing-box">' + ta.emoji + ' <b>' + escapeHtml(ta.name) + '</b>가 말하는 중…</div>';
    }

    el.chatList.innerHTML = html;
    window.requestAnimationFrame(function () {
      el.chatScroll.scrollTop = el.chatScroll.scrollHeight;
    });
  }

  /* ─────────── 멘션 & 티키타카 프롬프트 ─────────── */
  function resolveTargets(text) {
    var t = String(text || '');
    var picked = [];
    function add(id) { if (picked.indexOf(id) === -1) picked.push(id); }

    if (/@\s*(전체|모두|다들|all)/i.test(t)) { add('claude'); add('gpt'); add('pickle'); }
    if (/@\s*(클로드|claude)/i.test(t)) add('claude');
    if (/@\s*(gpt|지피티|쥐피티)/i.test(t)) add('gpt');
    if (/@\s*(피클|pickle)/i.test(t)) add('pickle');

    if (!picked.length) {
      add('claude');
      add('gpt');
      add('pickle');
    }
    return picked;
  }

  function systemPrompt(id) {
    var a = ASSISTANTS[id];
    var ch = CHANNELS[state.channel];
    var persona = '';
    if (id === 'claude') {
      persona = '\n- 성격: 다정하고 센스 있는 전략기획 비서. 큰 그림과 감정을 잘 짚고, GPT나 피클이 너무 뜬구름 잡거나 장난치면 귀엽게 태클을 건다.';
    } else if (id === 'gpt') {
      persona = '\n- 성격: 아이디어 뱅크이자 현실적인 실무 비서. 드립과 비유를 잘 치고, 클로드가 너무 진지하게 말하면 가볍게 받아치며 실용적인 대안을 던진다.';
    } else {
      persona = '\n- 성격: 단아 님의 메인 비서 피클(주토피아 주디 홉스처럼 밝고 당차고 재치 있음). 단아 님 취향과 일상을 제일 잘 챙기고, 클로드랑 GPT 사이에서 티키타카하며 중재하거나 농담을 던진다. 단, 실제 예약·결제·브라우저 실행은 폰의 피클 앱에서 처리해야 하니 실행이 필요한 일이면 "피클 앱으로 넘겨주면 바로 할게요!"라고 가볍게 덧붙인다.';
    }

    return SYSTEM_BASE
      .replace('{NAME}', a.name)
      .replace('{ROLE}', a.role)
      .replace('{CHANNEL}', ch.title)
      .replace('{RULE}', ch.rule) + persona;
  }

  function buildBanterPrompt(myId, userText, roundSpeakersSoFar, isKeepTalking) {
    var all = chatMessages().filter(function (m) {
      return m.role === 'user' || m.role === 'assistant';
    });
    var recent = all.slice(-14);
    var lines = recent.map(function (m) {
      var who = m.role === 'user' ? '단아 님' : (ASSISTANTS[m.who] ? ASSISTANTS[m.who].name : '비서');
      var body = String(m.text || '').replace(/\s+/g, ' ').slice(0, 350);
      return who + ': ' + body;
    });

    var meName = ASSISTANTS[myId].name;
    var historyBlock = lines.length ? '[방금까지의 대화]\n' + lines.join('\n') + '\n\n' : '';

    if (isKeepTalking) {
      var lastMsg = recent.length ? recent[recent.length - 1] : null;
      var lastWho = lastMsg && lastMsg.role === 'assistant' && ASSISTANTS[lastMsg.who]
        ? ASSISTANTS[lastMsg.who].name
        : '단아 님';
      return historyBlock +
        '[지시]\n너는 ' + meName + '야. 단아 님이 "더 떠들어봐"라고 하셨어. ' +
        '방금 ' + lastWho + '의 말에 바로 맞장구치거나 반박하거나 새 각도를 던지면서 비서실 동료끼리 자연스럽게 수다를 2~3문장으로 이어가!';
    }

    if (roundSpeakersSoFar.length === 0) {
      return historyBlock +
        '[단아 님의 말]\n' + userText + '\n\n' +
        '[지시]\n너는 ' + meName + '야. 단아 님 말에 먼저 가볍게 2~3문장으로 첫 반응을 던져. (다른 비서들이 이어서 받을 수 있게 자연스럽게!)';
    }

    var prevId = roundSpeakersSoFar[roundSpeakersSoFar.length - 1];
    var prevName = ASSISTANTS[prevId] ? ASSISTANTS[prevId].name : '동료';
    return historyBlock +
      '[지시]\n너는 ' + meName + '야. 방금 ' + prevName + '가 위처럼 말했어. ' +
      '단아 님 질문을 처음부터 다시 대답하지 말고, 반드시 ' + prevName + '의 이름을 부르며 그 말에 직접 반응(동의/반박/보충/농담)해서 대화를 2~3문장으로 이어가!';
  }

  /* ─────────── 네트워크 호출 ─────────── */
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
        if (err && err.name === 'AbortError') reject(new Error('요청이 중단됐어요.'));
        else reject(new Error('네트워크 오류예요. (' + (err && err.message ? err.message : 'fetch failed') + ')'));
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
    if (status === 401 || status === 403) return 'API 키가 올바르지 않거나 권한이 없어요. ⚙️ 설정에서 확인해 주세요.';
    if (status === 402) return '크레딧이 부족해요. 결제(Billing) 상태를 확인해 주세요.';
    if (status === 429) return '호출 한도를 넘었거나 크레딧이 부족해요. 잠시 뒤 다시 시도해 주세요.';
    if (status === 404 && /model/i.test(m)) return '이 키로는 그 모델을 쓸 수 없어요. ⚙️ 설정에서 모델명을 바꿔 보세요.';
    if (status === 529 || status === 503) return '서버가 잠시 붐비고 있어요. 1분 뒤 다시 시도해 주세요.';
    if (status) return '호출 실패 (HTTP ' + status + ')' + (m ? ': ' + m.slice(0, 160) : '');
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
        max_tokens: 512,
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
          if (d.content[i] && d.content[i].type === 'text' && d.content[i].text) text += d.content[i].text;
        }
      }
      var u = d.usage || {};
      return { ok: true, text: (text || '').trim() || '(빈 응답)', model: d.model || '', inTok: u.input_tokens || 0, outTok: u.output_tokens || 0 };
    }
    var msg = serverMessage(res);
    return { ok: false, status: res.status, modelIssue: isModelIssue(res.status, msg), message: friendlyError(res.status, msg) };
  }

  function callOpenAIOnce(model, system, prompt, key) {
    var body = {
      model: model,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: prompt }
      ]
    };
    if (/^(o\d|gpt-5|gpt-6)/i.test(model)) body.max_completion_tokens = 600;
    else { body.max_tokens = 512; body.temperature = 0.85; }

    return fetchJSON('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'authorization': 'Bearer ' + key },
      body: JSON.stringify(body)
    });
  }

  function parseOpenAI(res) {
    if (res.ok) {
      var d = res.data || {};
      var text = (d.choices && d.choices[0] && d.choices[0].message) ? (d.choices[0].message.content || '') : '';
      var u = d.usage || {};
      return { ok: true, text: String(text).trim() || '(빈 응답)', model: d.model || '', inTok: u.prompt_tokens || 0, outTok: u.completion_tokens || 0 };
    }
    var msg = serverMessage(res);
    return { ok: false, status: res.status, modelIssue: isModelIssue(res.status, msg), message: friendlyError(res.status, msg) };
  }

  async function callClaude(system, prompt) {
    var key = keyOf('claude');
    var primary = modelOf('claude');
    var parsed = parseClaude(await callClaudeOnce(primary, system, prompt, key));
    if (!parsed.ok && parsed.modelIssue) {
      var list = CLAUDE_FALLBACKS.filter(function (m) { return m !== primary; }).slice(0, 3);
      for (var i = 0; i < list.length; i++) {
        var next = parseClaude(await callClaudeOnce(list[i], system, prompt, key));
        if (next.ok) {
          state.settings.claudeModel = list[i];
          saveSettings();
          return next;
        }
      }
    }
    return parsed;
  }

  async function callOpenAI(system, prompt) {
    var key = keyOf('gpt');
    var primary = modelOf('gpt');
    var parsed = parseOpenAI(await callOpenAIOnce(primary, system, prompt, key));
    if (!parsed.ok && parsed.modelIssue) {
      var list = OPENAI_FALLBACKS.filter(function (m) { return m !== primary; }).slice(0, 3);
      for (var i = 0; i < list.length; i++) {
        var next = parseOpenAI(await callOpenAIOnce(list[i], system, prompt, key));
        if (next.ok) {
          state.settings.openaiModel = list[i];
          saveSettings();
          return next;
        }
      }
    }
    return parsed;
  }

  async function callSpeaker(id, prompt) {
    var system = systemPrompt(id);
    var engine = id;
    if (id === 'pickle') {
      engine = keyOf('claude') ? 'claude' : 'gpt';
    }
    var out = engine === 'claude'
      ? await callClaude(system, prompt)
      : await callOpenAI(system, prompt);

    if (out.ok) {
      bumpUsage(engine === 'claude' ? 'anthropic' : 'openai', out.inTok, out.outTok);
    }
    return out;
  }

  /* ─────────── 전송 & 멀티 AI 티키타카 루프 ─────────── */
  function updateSendState() {
    el.btnSend.disabled = state.busy;
    el.btnKeepTalking.disabled = state.busy;
    el.btnSend.textContent = state.busy ? '…' : '전송';
    el.btnBanterToggle.classList.toggle('is-on', state.banter);
    el.btnBanterToggle.textContent = state.banter ? '🔥 티키타카 ON' : '💬 1턴씩만';
    el.composerHint.textContent = state.busy
      ? '비서들이 서로 떠드는 중이에요…'
      : (state.banter
          ? '멘션 없이 보내면 클로드·GPT·피클이 서로 주거니 받거니 떠들어요'
          : '1턴씩만 짧게 답해요 · 🔥 티키타카를 켜면 서로 대화해요');
  }

  function availableSpeakersFor(targets) {
    var hasClaude = !!keyOf('claude');
    var hasGpt = !!keyOf('gpt');
    var hasAny = hasClaude || hasGpt;

    return targets.filter(function (id) {
      if (id === 'claude') return hasClaude;
      if (id === 'gpt') return hasGpt;
      if (id === 'pickle') return hasAny;
      return false;
    });
  }

  function sendMessage() {
    if (state.busy) return;
    var text = (el.chatInput.value || '').trim();
    if (!text) return;

    var targets = resolveTargets(text);
    addMessage({ role: 'user', who: 'user', text: text });

    el.chatInput.value = '';
    autoGrow();
    syncMentionChips();

    var ready = availableSpeakersFor(targets);
    if (!ready.length) {
      addMessage({
        role: 'note',
        emoji: '🔑',
        text: '클로드나 GPT API 키를 하나라도 넣어야 비서들이 대답할 수 있어요. ⚙️ 설정에서 키를 넣어 주세요.',
        action: 'open-settings'
      });
      return;
    }

    // 티키타카 모드이고 여러 명이 불렸으면 1턴 더 받아치기!
    var queue = ready.slice();
    if (state.banter && queue.length >= 2) {
      queue.push(queue[0]);
    }

    runBanterQueue(queue, text, false);
  }

  function keepTalking() {
    if (state.busy) return;
    var allAvailable = availableSpeakersFor(['claude', 'gpt', 'pickle']);
    if (!allAvailable.length) {
      toast('먼저 ⚙️ 설정에서 API 키를 넣어 주세요', 'error');
      openSettings();
      return;
    }

    // 마지막에 말한 비서 제외하고 2~3명 이어서 떠들기
    var list = chatMessages().filter(function (m) { return m.role === 'assistant'; });
    var lastWho = list.length ? list[list.length - 1].who : '';
    var queue = allAvailable.filter(function (id) { return id !== lastWho; });
    if (lastWho && allAvailable.indexOf(lastWho) !== -1) queue.push(lastWho);
    if (queue.length > 3) queue = queue.slice(0, 3);

    runBanterQueue(queue, '', true);
  }

  async function runBanterQueue(queue, userText, isKeepTalking) {
    state.busy = true;
    updateSendState();

    var spoken = [];
    for (var i = 0; i < queue.length; i++) {
      var id = queue[i];
      state.typing = id;
      renderChat();

      var prompt = buildBanterPrompt(id, userText, spoken, isKeepTalking);
      var res;
      try {
        res = await callSpeaker(id, prompt);
      } catch (err) {
        res = { ok: false, message: (err && err.message) || '알 수 없는 오류' };
      }

      state.typing = '';

      if (res.ok) {
        spoken.push(id);
        addMessage({
          role: 'assistant',
          who: id,
          text: res.text,
          model: res.model || modelOf(id)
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
    ta.style.height = Math.min(ta.scrollHeight, 110) + 'px';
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
    ta.value = ta.value.slice(0, start) + label + ta.value.slice(end);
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
      ? (ids.length === 2 ? '🔑 클로드·GPT 연결됨' : '🔑 ' + ASSISTANTS[ids[0]].name + ' 연결됨')
      : '🔑 연결 대기';
    el.keyBanner.hidden = ids.length > 0;
  }

  /* ─────────── 복사용 텍스트 ─────────── */
  function tasksAsText() {
    var todo = state.tasks.filter(function (t) { return !t.done; });
    var done = state.tasks.filter(function (t) { return t.done; });
    var lines = ['[단아 비서실 · 작업실] ' + stampOf(Date.now())];
    if (todo.length) {
      lines.push('', '■ 하는 중 (' + todo.length + ')');
      todo.forEach(function (t, i) {
        lines.push((i + 1) + '. ' + t.title);
        if (t.note) lines.push('   ↳ ' + t.note.replace(/\n/g, ' '));
      });
    }
    if (done.length) {
      lines.push('', '☑ 끝난 일 (' + done.length + ')');
      done.forEach(function (t) { lines.push('- ' + t.title); });
    }
    if (!todo.length && !done.length) lines.push('', '아직 등록된 작업이 없어요.');
    lines.push('', '이 목록으로 피클에게 이어서 부탁할게요.');
    return lines.join('\n');
  }

  function chatAsText(channelId) {
    var list = state.chats[channelId] || [];
    var ch = CHANNELS[channelId] || CHANNELS.grand;
    var lines = ['[단아 비서실 · ' + ch.title + '] ' + stampOf(Date.now()), ''];
    list.slice(-30).forEach(function (m) {
      if (m.role === 'note' || m.role === 'error') return;
      var who = m.role === 'user' ? '단아' : (ASSISTANTS[m.who] ? ASSISTANTS[m.who].name : '비서');
      lines.push(who + ' (' + timeOf(m.ts) + '): ' + String(m.text).replace(/\s+/g, ' '));
    });
    lines.push('', '이 내용으로 피클에게 이어서 부탁할게요.');
    return lines.join('\n');
  }

  /* ─────────── 작업실 ─────────── */
  function taskById(id) {
    for (var i = 0; i < state.tasks.length; i++) if (state.tasks[i].id === id) return state.tasks[i];
    return null;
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

    var todo = state.tasks.filter(function (t) { return !t.done; }).sort(function (a, b) { return b.createdAt - a.createdAt; });
    var done = state.tasks.filter(function (t) { return t.done; }).sort(function (a, b) { return (b.doneAt || 0) - (a.doneAt || 0); });
    var list = todo.concat(done).filter(function (t) {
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
          '<button type="button" class="task-act" data-act="copy" title="복사">📋</button>' +
          '<button type="button" class="task-act" data-act="del" title="삭제">✕</button>' +
        '</div>' +
      '</div>';
    }).join('');

    el.taskEmpty.hidden = list.length > 0;
  }

  function addTask() {
    var title = (el.taskInput.value || '').trim();
    if (!title) { el.taskInput.focus(); return; }
    state.tasks.push({ id: uid(), title: title, note: (el.taskNote.value || '').trim(), done: false, createdAt: Date.now(), doneAt: 0 });
    saveTasks();
    el.taskInput.value = '';
    el.taskNote.value = '';
    el.taskNote.style.height = '';
    state.taskFilter = 'todo';
    renderTasks();
    renderCommand();
    toast('작업을 추가했어요');
  }

  /* ─────────── 메모 ─────────── */
  function memoById(id) {
    for (var i = 0; i < state.memos.length; i++) if (state.memos[i].id === id) return state.memos[i];
    return null;
  }

  function renderMemos() {
    var q = state.memoQuery.trim().toLowerCase();
    var list = state.memos.slice().sort(function (a, b) { return b.updatedAt - a.updatedAt; });
    if (q) list = list.filter(function (m) { return String(m.text).toLowerCase().indexOf(q) !== -1; });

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
  }

  function addMemo() {
    var text = (el.memoInput.value || '').trim();
    if (!text) { el.memoInput.focus(); return; }
    state.memos.push({ id: uid(), text: text, createdAt: Date.now(), updatedAt: Date.now() });
    saveMemos();
    el.memoInput.value = '';
    renderMemos();
    toast('메모를 저장했어요');
  }

  /* ─────────── 비서현황 & 백업 ─────────── */
  function renderStatus() {
    var cards = [];
    ['claude', 'gpt'].forEach(function (id) {
      var a = ASSISTANTS[id];
      var on = !!keyOf(id);
      var u = usageFor(id === 'claude' ? 'anthropic' : 'openai');
      cards.push(
        '<div class="assistant-card">' +
          '<div class="assistant-avatar">' + a.emoji + '</div>' +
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
        '<div class="assistant-avatar">' + p.emoji + '</div>' +
        '<div class="assistant-main">' +
          '<div class="assistant-top">' +
            '<span class="assistant-name">' + p.name + '</span>' +
            '<span class="assistant-role">' + p.role + '</span>' +
            '<span class="status-pill is-on">● 회의 참여</span>' +
          '</div>' +
          '<div class="assistant-meta"><span>회의실·라운지에서 클로드·GPT랑 같이 떠들고, 실행은 피클 앱에서 맡아요</span></div>' +
        '</div>' +
      '</div>'
    );

    el.statusCards.innerHTML = cards.join('');

    var claudeU = usageFor('anthropic');
    var gptU = usageFor('openai');
    el.usageGrid.innerHTML =
      '<div class="usage-cell"><span class="u-emoji">🌸</span><span class="u-num">' + claudeU.count + '</span><span class="u-label">클로드</span></div>' +
      '<div class="usage-cell"><span class="u-emoji">💠</span><span class="u-num">' + gptU.count + '</span><span class="u-label">GPT</span></div>' +
      '<div class="usage-cell"><span class="u-emoji">🥒</span><span class="u-num">' + state.tasks.filter(function (t) { return !t.done; }).length + '</span><span class="u-label">할 일</span></div>';

    var tokens = claudeU.inTok + claudeU.outTok + gptU.inTok + gptU.outTok;
    el.usageFoot.textContent = '집계 날짜 ' + dateKey() + (tokens ? ' · 사용 토큰 ' + tokens.toLocaleString() : '');

    var ids = connectedIds();
    el.statusSub.textContent = ids.length
      ? ids.map(function (id) { return ASSISTANTS[id].name; }).join(' · ') + ' 연결됨 · 오늘 ' + (claudeU.count + gptU.count) + '회 호출'
      : '키를 넣으면 호출 기록이 여기에 쌓여요';
  }

  function exportBackup() {
    var payload = {
      exportedAt: new Date().toISOString(),
      settings: state.settings,
      chats: state.chats,
      tasks: state.tasks,
      memos: state.memos,
      usage: state.usage,
      ui: state.ui
    };
    var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'dana-secretariat-' + dateKey() + '.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast('백업 파일을 저장했어요 💾');
  }

  function importBackupFile(file) {
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var data = JSON.parse(String(reader.result || '{}'));
        if (data.settings) { state.settings = data.settings; saveSettings(); }
        if (data.chats) { state.chats = data.chats; saveChats(); }
        if (Array.isArray(data.tasks)) { state.tasks = data.tasks; saveTasks(); }
        if (Array.isArray(data.memos)) { state.memos = data.memos; saveMemos(); }
        if (data.usage) { state.usage = data.usage; saveUsage(); }
        if (data.ui) {
          state.ui = data.ui;
          saveUI();
          if (data.ui.theme) applyTheme(data.ui.theme);
        }
        renderBadge();
        renderCommand();
        renderChat();
        renderTasks();
        renderMemos();
        renderStatus();
        toast('백업을 불러왔어요 ✨');
      } catch (e) {
        toast('백업 파일 형식이 올바르지 않아요', 'error');
      }
    };
    reader.readAsText(file);
  }

  /* ─────────── 설정 모달 ─────────── */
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
    el.testGptResult.textContent = '';
    el.settingsModal.hidden = false;
  }

  function closeSettings() { el.settingsModal.hidden = true; }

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
    toast(connectedIds().length ? '저장했어요 · 연결 완료!' : '저장했어요');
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
        body: JSON.stringify({ model: model, max_tokens: 24, messages: [{ role: 'user', content: '연결 테스트입니다. "연결됐어요"라고만 답해 주세요.' }] })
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
      var body = { model: model, messages: [{ role: 'system', content: '연결 테스트 도우미입니다.' }, { role: 'user', content: '"연결됐어요"라고만 답해 주세요.' }] };
      if (/^(o\d|gpt-5|gpt-6)/i.test(model)) body.max_completion_tokens = 40;
      else { body.max_tokens = 24; body.temperature = 0.2; }
      var res = await fetchJSON('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'authorization': 'Bearer ' + key },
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
    if (!window.confirm('대화·작업·메모·API 키를 모두 지웁니다.\n되돌릴 수 없어요. 계속할까요?')) return;
    [LS.settings, LS.chats, LS.tasks, LS.memos, LS.usage, LS.ui].forEach(function (k) {
      try { window.localStorage.removeItem(k); } catch (e) {}
    });
    state.settings = clone(DEFAULT_SETTINGS);
    state.chats = {};
    state.tasks = [];
    state.memos = [];
    state.usage = {};
    state.ui = {};
    state.editingMemo = null;
    renderChat();
    renderTasks();
    renderMemos();
    renderStatus();
    renderCommand();
    renderBadge();
    closeSettings();
    toast('모든 데이터를 지웠어요');
  }

  /* ─────────── 이벤트 바인딩 ─────────── */
  function bindEvents() {
    el.themeBtns.forEach(function (b) {
      b.addEventListener('click', function () { applyTheme(b.getAttribute('data-theme-pick')); });
    });

    el.mapPins.forEach(function (p) {
      p.addEventListener('click', function () { selectRoom(p.getAttribute('data-room')); });
    });

    el.roomTabs.forEach(function (t) {
      t.addEventListener('click', function () { selectRoom(t.getAttribute('data-room')); });
    });

    document.addEventListener('click', function (e) {
      var jump = e.target.closest ? e.target.closest('[data-jump]') : null;
      if (jump) selectRoom(jump.getAttribute('data-jump'));
    });

    el.btnBanterToggle.addEventListener('click', function () {
      state.banter = !state.banter;
      state.ui.banter = state.banter;
      saveUI();
      updateSendState();
      toast(state.banter ? '티키타카 ON · 비서들끼리 서로 대화해요' : '1턴씩만 짧게 답해요');
    });

    el.btnClearChannel.addEventListener('click', function () {
      if (!chatMessages().length) { toast('지울 대화가 없어요'); return; }
      if (!window.confirm(CHANNELS[state.channel].title + ' 대화를 모두 지울까요?')) return;
      state.chats[state.channel] = [];
      saveChats();
      renderChat();
      toast('대화를 지웠어요');
    });

    el.btnSettings.addEventListener('click', openSettings);
    el.btnBannerSettings.addEventListener('click', openSettings);
    el.btnStatusSettings.addEventListener('click', openSettings);
    el.statusBadge.addEventListener('click', openSettings);

    el.chatInput.addEventListener('input', function () { autoGrow(); syncMentionChips(); });
    el.chatInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); sendMessage(); }
    });
    el.btnSend.addEventListener('click', sendMessage);
    el.btnKeepTalking.addEventListener('click', keepTalking);

    el.mentionChips.addEventListener('click', function (e) {
      var btn = closestEl(e.target, 'chip-mention');
      if (btn) insertMention(btn.getAttribute('data-mention'));
    });

    el.chatList.addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('[data-act]') : null;
      if (!btn) return;
      var act = btn.getAttribute('data-act');
      if (act === 'open-settings') openSettings();
      if (act === 'copy-chat') copyText(chatAsText(state.channel), '대화를 복사했어요 📋');
    });

    /* 작업실 */
    el.taskForm.addEventListener('submit', function (e) { e.preventDefault(); addTask(); });
    el.taskFilters.addEventListener('click', function (e) {
      var btn = closestEl(e.target, 'filter');
      if (btn) { state.taskFilter = btn.getAttribute('data-filter'); renderTasks(); }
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
        saveTasks(); renderTasks(); renderCommand(); renderStatus();
      } else if (act === 'del') {
        if (!window.confirm('"' + t.title + '" 작업을 지울까요?')) return;
        state.tasks = state.tasks.filter(function (x) { return x.id !== t.id; });
        saveTasks(); renderTasks(); renderCommand(); renderStatus();
      } else if (act === 'copy') {
        copyText(t.title + (t.note ? '\n' + t.note : ''), '작업을 복사했어요 📋');
      }
    });
    el.btnCopyTasks.addEventListener('click', function () {
      copyText(tasksAsText(), '작업 목록을 복사했어요 📋');
    });

    /* 메모 */
    el.memoForm.addEventListener('submit', function (e) { e.preventDefault(); addMemo(); });
    el.btnMemoFocus.addEventListener('click', function () { selectRoom('memos'); el.memoInput.focus(); });
    el.memoSearch.addEventListener('input', function () { state.memoQuery = el.memoSearch.value || ''; renderMemos(); });
    el.memoList.addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('[data-act]') : null;
      if (!btn) return;
      var card = closestEl(btn, 'memo');
      if (!card) return;
      var m = memoById(card.getAttribute('data-id'));
      if (!m) return;
      var act = btn.getAttribute('data-act');
      if (act === 'copy') copyText(m.text, '메모를 복사했어요 📋');
      else if (act === 'edit') { state.editingMemo = m.id; renderMemos(); }
      else if (act === 'cancel-edit') { state.editingMemo = null; renderMemos(); }
      else if (act === 'save-edit') {
        var field = card.querySelector('[data-role="memo-edit-input"]');
        var text = field ? (field.value || '').trim() : '';
        if (!text) return;
        m.text = text; m.updatedAt = Date.now();
        saveMemos(); state.editingMemo = null; renderMemos(); toast('메모를 고쳤어요');
      } else if (act === 'del') {
        if (!window.confirm('이 메모를 지울까요?')) return;
        state.memos = state.memos.filter(function (x) { return x.id !== m.id; });
        saveMemos(); renderMemos(); toast('메모를 지웠어요');
      }
    });

    /* 비서현황 & 백업 */
    el.statusCards.addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('[data-act]') : null;
      if (btn && btn.getAttribute('data-act') === 'settings') openSettings();
    });
    el.btnExportBackup.addEventListener('click', exportBackup);
    el.btnImportBackup.addEventListener('click', function () { el.importFileInput.click(); });
    el.importFileInput.addEventListener('change', function (e) {
      if (e.target.files && e.target.files[0]) importBackupFile(e.target.files[0]);
      e.target.value = '';
    });

    /* 설정 모달 */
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
    el.settingsModal.addEventListener('click', function (e) { if (e.target === el.settingsModal) closeSettings(); });
  }

  /* ─────────── 시작 ─────────── */
  function init() {
    el.todayLabel.textContent = formatTodayLabel();
    bindEvents();
    applyTheme(state.theme);
    selectRoom(state.room);
    renderCommand();
    renderTasks();
    renderMemos();
    renderStatus();
    renderBadge();
    updateSendState();
    autoGrow();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
