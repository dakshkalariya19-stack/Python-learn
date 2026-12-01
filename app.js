/* Python Academy UI wiring and boot. */
(function () {
  const $ = (s) => document.querySelector(s);
  const C = window.Curriculum;
  const S = window.Storage;
  const R = window.Runner;
  const T = window.Tutor;

  const state = { voice: false, busy: false };

  /* -- markdown-ish -- */
  function escapeHtml(s) {
    return String(s).replace(/[&<>'"]/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[c]));
  }

  function renderMarkdown(text) {
    const parts = String(text).split(/```(?:python)?\n?([\s\S]*?)```/g);
    let html = '';
    parts.forEach((chunk, i) => {
      if (i % 2 === 1) {
        html += `<pre><code>${escapeHtml(chunk.replace(/\n$/, ''))}</code></pre>`;
      } else {
        let e = escapeHtml(chunk);
        e = e.replace(/`([^`\n]+)`/g, '<code>$1</code>');
        e = e.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
        e = e.replace(/~~([^~]+)~~/g, '<s>$1</s>');
        html += e;
      }
    });
    return html;
  }

  function messageEl(msg) {
    const el = document.createElement('div');
    el.className = `msg ${msg.role} kind-${msg.kind || 'talk'}`;
    el.innerHTML = `<div class="bubble">${renderMarkdown(msg.content)}</div>`;
    return el;
  }

  function scrollThread() {
    const t = $('#thread');
    t.scrollTop = t.scrollHeight;
  }

  function renderThread() {
    const t = $('#thread');
    t.innerHTML = '';
    S.messages().forEach(m => t.appendChild(messageEl(m)));
    scrollThread();
  }

  function appendTurns(turns) {
    const t = $('#thread');
    turns.forEach(turn => {
      const el = messageEl({ role: 'tutor', kind: turn.kind, content: turn.text });
      el.style.opacity = '0';
      el.style.transform = 'translateY(6px)';
      t.appendChild(el);
      requestAnimationFrame(() => {
        el.style.transition = 'opacity .28s, transform .28s';
        el.style.opacity = '1';
        el.style.transform = 'none';
      });
    });
    scrollThread();
    if (state.voice) speakTurns(turns);
  }

  /* -- state -- */
  function renderState() {
    const p = S.progress();
    const status = S.topicStatus();
    const done = C.TOPIC_ORDER.filter(id => (status[id] || {}).status === 'done');
    const topic = T.currentTopic();

    $('#level').textContent = T.levelFor(p.exercises_done || 0, p.projects_done || 0);
    $('#week-badge').textContent = `Week ${p.current_week} / 12`;
    $('#current-topic').textContent = topic.name;
    $('#streak-pill').textContent = `${p.streak || 0} day streak`;

    const pct = Math.round((done.length / C.TOPIC_ORDER.length) * 100);
    $('#progress-bar').style.width = pct + '%';

    $('#stat-mastered').textContent = done.length;
    $('#stat-projects').textContent = p.projects_done || 0;
    $('#stat-exercises').textContent = p.exercises_done || 0;
    const avg = p.test_count ? Math.round(p.test_total / p.test_count) : null;
    $('#stat-tests').textContent = avg == null ? '-' : avg + '%';

    // weak topics
    const weak = C.TOPIC_ORDER.filter(id => {
      const s = status[id] || {};
      return s.status === 'current' || (s.score != null && s.score < 70);
    }).slice(0, 4);
    const weakBlock = $('#weak-block');
    const weakList = $('#weak-list');
    weakList.innerHTML = '';
    if (weak.length) {
      weakBlock.hidden = false;
      weak.forEach(id => {
        const li = document.createElement('li');
        li.textContent = C.TOPIC_MAP[id].name;
        weakList.appendChild(li);
      });
    } else {
      weakBlock.hidden = true;
    }

    // recurring mistakes
    const recurring = Object.entries(S.mistakes()).filter(([, m]) => m.count >= 2);
    const mistakeBlock = $('#mistake-block');
    const mistakeList = $('#mistake-list');
    mistakeList.innerHTML = '';
    if (recurring.length) {
      mistakeBlock.hidden = false;
      recurring.slice(0, 4).forEach(([tag, m]) => {
        const li = document.createElement('li');
        li.innerHTML = `<span>${escapeHtml(tag.replace(/_/g, ' '))}</span><span class="mistake-count">×${m.count}</span>`;
        mistakeList.appendChild(li);
      });
    } else {
      mistakeBlock.hidden = true;
    }

    renderCurriculum(p.current_week);

    // Pre-fill the editor from the exercise starter if it is empty.
    const codeEl = $('#code');
    if (!codeEl.value.trim() && topic.exercise.starter) {
      codeEl.value = topic.exercise.starter;
      updateGutter();
    }
    const stdinEl = $('#stdin');
    if (!stdinEl.value.trim() && topic.exercise.stdin) {
      stdinEl.value = topic.exercise.stdin.trim();
    }

    $('#teacher-status').textContent =
      !R.ready ? (R.failed ? 'Python unavailable' : 'Loading Python...')
      : p.mode === 'project' ? 'Mentor mode'
      : p.lesson_stage === 'check' ? 'Checking understanding'
      : `Week ${p.current_week} · ${topic.week_title}`;
  }

  function renderCurriculum(currentWeek) {
    const status = S.topicStatus();
    const nav = $('#curriculum');
    nav.innerHTML = '';
    C.WEEKS.forEach(w => {
      const block = document.createElement('div');
      block.className = 'week-block';
      const hasCurrent = w.topics.some(t => (status[t.id] || {}).status === 'current');
      const allDone = w.topics.every(t => (status[t.id] || {}).status === 'done');
      if (hasCurrent || w.week === currentWeek) block.classList.add('open');
      if (w.week > currentWeek + 1) block.classList.add('locked');

      const title = document.createElement('div');
      title.className = 'week-title' + (w.week > currentWeek + 1 ? ' locked' : '');
      title.innerHTML = `<span class="week-num">W${w.week}</span><span>${escapeHtml(w.title)}</span><span class="week-caret">${allDone ? '✓' : '>'}</span>`;
      title.addEventListener('click', () => block.classList.toggle('open'));

      const topics = document.createElement('div');
      topics.className = 'week-topics';
      w.topics.forEach(t => {
        const s = (status[t.id] || {}).status || 'locked';
        const row = document.createElement('div');
        row.className = `topic-row ${s}`;
        row.innerHTML = `<span class="tick">✓</span><span>${escapeHtml(t.name)}</span>`;
        topics.appendChild(row);
      });

      block.appendChild(title);
      block.appendChild(topics);
      nav.appendChild(block);
    });
  }

  /* -- chat -- */
  async function sendMessage(text) {
    if (!text.trim() || state.busy) return;
    state.busy = true;
    $('#send').disabled = true;

    const thread = $('#thread');
    const mine = messageEl({ role: 'student', kind: 'talk', content: text });
    thread.appendChild(mine);
    scrollThread();

    const thinking = document.createElement('div');
    thinking.className = 'msg tutor';
    thinking.innerHTML = '<div class="bubble thinking"><span></span><span></span><span></span></div>';
    thread.appendChild(thinking);
    scrollThread();

    try {
      const turns = await T.handle(text);
      thinking.remove();
      appendTurns(turns);
      renderState();
    } catch (err) {
      thinking.remove();
      appendTurns([{ kind: 'talk', text: 'Something went wrong: ' + err.message }]);
    } finally {
      state.busy = false;
      $('#send').disabled = false;
    }
  }

  /* -- editor -- */
  function updateGutter() {
    const lines = $('#code').value.split('\n').length;
    $('#gutter').textContent = Array.from({ length: lines }, (_, i) => i + 1).join('\n');
    $('#gutter').scrollTop = $('#code').scrollTop;
  }

  function setConsole(text, cls) {
    const c = $('#console');
    c.textContent = text;
    c.className = 'console ' + (cls || '');
  }

  async function runCode() {
    if (!R.ready) {
      setConsole('Python is still loading. Give it a few seconds and try again.', 'dim');
      return;
    }
    const code = $('#code').value;
    if (!code.trim()) { setConsole('Nothing to run yet.', 'dim'); return; }
    $('#btn-run').disabled = true;
    setConsole('Running...', 'dim');
    try {
      const res = await R.run(code, $('#stdin').value);
      const out = [res.stdout, res.stderr].filter(Boolean).join('\n');
      setConsole(out || '(no output)');
      $('#console-status').textContent = res.ok ? 'finished' : 'error';
      $('#console-status').className = 'console-status ' + (res.ok ? 'ok' : 'err');
    } catch (e) {
      setConsole(e.message, 'err-text');
    } finally {
      $('#btn-run').disabled = false;
    }
  }

  async function submitCode() {
    if (!R.ready) {
      setConsole('Python is still loading. Give it a few seconds and try again.', 'dim');
      return;
    }
    const code = $('#code').value;
    if (!code.trim()) { setConsole('Write something first, then I can look at it.', 'dim'); return; }
    $('#btn-submit').disabled = true;
    $('#btn-submit').textContent = 'Reviewing...';
    try {
      const out = await R.run(code, $('#stdin').value);
      const text = [out.stdout, out.stderr].filter(Boolean).join('\n');
      setConsole(text || '(no output)');
      $('#console-status').textContent = out.ok ? 'finished' : 'error';
      $('#console-status').className = 'console-status ' + (out.ok ? 'ok' : 'err');

      const turns = await T.reviewSubmission(code, out);
      turns.forEach(t => S.addMessage('tutor', t.kind, t.text));
      appendTurns(turns);
      renderState();
      showChatTab();
    } catch (e) {
      setConsole(e.message, 'err-text');
    } finally {
      $('#btn-submit').disabled = false;
      $('#btn-submit').textContent = 'Submit to tutor';
    }
  }

  /* -- voice -- */
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  let recognizer = null;

  function setupVoice() {
    if (!SpeechRecognition) { $('#voice-toggle').style.display = 'none'; return; }
    recognizer = new SpeechRecognition();
    recognizer.continuous = false;
    recognizer.interimResults = false;
    recognizer.lang = 'en-US';
    recognizer.onresult = (ev) => {
      const text = ev.results[0][0].transcript;
      $('#voice-hint').hidden = true;
      sendMessage(text);
    };
    recognizer.onerror = () => { $('#voice-hint').hidden = true; };
    recognizer.onend = () => { $('#voice-hint').hidden = true; };
  }

  function speakTurns(turns) {
    if (!window.speechSynthesis) return;
    const text = turns.map(t => t.text).join(' ')
      .replace(/```[\s\S]*?```/g, 'code example. ')
      .replace(/[*#_`]/g, '')
      .slice(0, 700);
    if (!text.trim()) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 1.02; u.pitch = 1;
    window.speechSynthesis.speak(u);
  }

  /* -- tabs -- */
  function showChatTab() {
    document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
    $('#panel-chat').classList.add('active');
    document.querySelectorAll('.mobile-tabs button').forEach(b =>
      b.classList.toggle('active', b.dataset.tab === 'chat'));
    scrollThread();
  }

  /* -- event wiring -- */
  function wire() {
    $('#send').addEventListener('click', () => {
      const input = $('#input');
      const text = input.value;
      input.value = '';
      input.style.height = 'auto';
      sendMessage(text);
    });
    $('#input').addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        $('#send').click();
      }
    });
    $('#input').addEventListener('input', (e) => {
      e.target.style.height = 'auto';
      e.target.style.height = Math.min(e.target.scrollHeight, 132) + 'px';
    });

    $('#code').addEventListener('input', updateGutter);
    $('#code').addEventListener('scroll', () => { $('#gutter').scrollTop = $('#code').scrollTop; });
    $('#code').addEventListener('keydown', (e) => {
      if (e.key === 'Tab') {
        e.preventDefault();
        const el = e.target;
        const s = el.selectionStart;
        el.value = el.value.slice(0, s) + '    ' + el.value.slice(el.selectionEnd);
        el.selectionStart = el.selectionEnd = s + 4;
        updateGutter();
      }
    });

    $('#btn-run').addEventListener('click', runCode);
    $('#btn-submit').addEventListener('click', submitCode);
    $('#btn-clear').addEventListener('click', () => setConsole('Press Run to execute your code.'));
    $('#btn-hint').addEventListener('click', () => sendMessage("I'm stuck on this one — can you give me a hint?"));
    $('#restart-lesson').addEventListener('click', async () => {
      const turns = await T.restartLesson();
      appendTurns(turns);
      renderState();
    });

    $('#voice-toggle').addEventListener('click', () => {
      state.voice = !state.voice;
      $('#voice-toggle').setAttribute('aria-pressed', String(state.voice));
      if (!state.voice && window.speechSynthesis) window.speechSynthesis.cancel();
      if (state.voice && recognizer) {
        $('#voice-hint').hidden = false;
        try { recognizer.start(); } catch (_) {}
      }
    });

    document.querySelectorAll('.mobile-tabs button').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.mobile-tabs button').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
        $('#panel-' + btn.dataset.tab).classList.add('active');
        if (btn.dataset.tab === 'chat') scrollThread();
      });
    });
  }

  /* -- boot -- */
  function boot() {
    wire();
    setupVoice();
    updateGutter();

    // Seed first-ever conversation with the intro.
    if (!S.messages().length) {
      T.intro().forEach(t => S.addMessage('tutor', t.kind, t.text));
    }
    renderThread();
    renderState();
    $('#panel-chat').classList.add('active');

    R.init().then(() => {
      $('#btn-run').disabled = false;
      $('#btn-submit').disabled = false;
      renderState();
    });
    R.onReady(() => {
      $('#btn-run').disabled = false;
      $('#btn-submit').disabled = false;
      renderState();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
