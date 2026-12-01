/* localStorage persistence - replaces the SQLite backend. */
(function () {
  const KEY = 'python-academy-v1';

  function defaults() {
    return {
      progress: {
        current_week: 1,
        current_topic: window.Curriculum.TOPIC_ORDER[0],
        difficulty: 2,
        exercises_done: 0,
        projects_done: 0,
        test_total: 0,
        test_count: 0,
        streak: 0,
        last_active: null,
        lesson_stage: 'exercise',
        hint_level: 0,
        exercise_attempts: 0,
        challenge_done: 0,
        mode: 'lesson',
      },
      topic_status: {},
      mistakes: {},
      messages: [],
      project: null,
    };
  }

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return defaults();
      const parsed = JSON.parse(raw);
      const d = defaults();
      return {
        progress: { ...d.progress, ...(parsed.progress || {}) },
        topic_status: parsed.topic_status || {},
        mistakes: parsed.mistakes || {},
        messages: parsed.messages || [],
        project: parsed.project || null,
      };
    } catch (_) {
      return defaults();
    }
  }

  let cache = load();
  let saveTimer = null;

  function scheduleSave() {
    if (saveTimer) return;
    saveTimer = setTimeout(() => {
      saveTimer = null;
      try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch (_) {}
    }, 120);
  }

  window.Storage = {
    all() { return cache; },
    progress() { return cache.progress; },
    topicStatus() { return cache.topic_status; },
    mistakes() { return cache.mistakes; },
    messages() { return cache.messages; },
    project() { return cache.project; },

    setProgress(fields) {
      Object.assign(cache.progress, fields, { last_active: new Date().toISOString() });
      scheduleSave();
    },

    setTopicStatus(id, status, score) {
      const cur = cache.topic_status[id] || { attempts: 0 };
      cache.topic_status[id] = {
        status,
        score: score != null ? score : cur.score,
        attempts: (cur.attempts || 0) + 1,
        updated_at: new Date().toISOString(),
      };
      scheduleSave();
    },

    addMessage(role, kind, content) {
      cache.messages.push({
        role, kind, content,
        created_at: new Date().toISOString(),
      });
      if (cache.messages.length > 400) cache.messages.splice(0, cache.messages.length - 400);
      scheduleSave();
    },

    recordMistake(tag) {
      const cur = cache.mistakes[tag] || { count: 0 };
      cur.count = (cur.count || 0) + 1;
      cur.last_seen = new Date().toISOString();
      cache.mistakes[tag] = cur;
      scheduleSave();
      return cur.count;
    },

    setProject(p) {
      cache.project = p;
      scheduleSave();
    },

    bumpStreak() {
      const p = cache.progress;
      const today = new Date().toISOString().slice(0, 10);
      const last = (p.last_active || '').slice(0, 10);
      if (last === today) return p.streak;
      const yest = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
      p.streak = last === yest ? p.streak + 1 : 1;
      p.last_active = new Date().toISOString();
      scheduleSave();
      return p.streak;
    },

    reset() {
      cache = defaults();
      scheduleSave();
    },
  };
})();
