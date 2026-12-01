/* Tutor engine: intent reading, lesson flow, hints, reteaching, code review. */
(function () {
  const C = window.Curriculum;
  const S = window.Storage;
  const R = window.Runner;

  const LEVELS = [
    [0, 'First Steps'], [6, 'Getting Fluent'], [14, 'Problem Solver'],
    [26, 'Builder'], [40, 'Independent Developer'],
  ];

  const RE_CONFUSION = /\b(don'?t|do not|doesn'?t|not)\s+(get|understand|follow|see)|\bconfus|what\s+is|what'?s\s+a|explain|why\s+does|how\s+does|\bi'?m\s+(lost|stuck)|no\s+idea|help\b/i;
  const RE_ANSWER = /just\s+(give|show|tell)\s+me|give\s+me\s+the\s+answer|show\s+me\s+the\s+(answer|solution|code)|write\s+it\s+for\s+me|what'?s\s+the\s+answer|solution\s+please|do\s+it\s+for\s+me/i;
  const RE_READY = /^\s*(ok(ay)?|yes|yep|yeah|sure|got\s+it|next|done|ready|continue|go\s+on)\s*[.!]?\s*$/i;
  const RE_STUCK = /\b(stuck|not\s+working|doesn'?t\s+work|error|broken|wrong)\b/i;
  const RE_CODE = /(^|\n)\s*(def|class|for|while|if|print\(|import|\w+\s*=)|:\s*$/m;

  function levelFor(exercises, projects) {
    const score = exercises + projects * 4;
    let name = LEVELS[0][1];
    for (const [threshold, label] of LEVELS) if (score >= threshold) name = label;
    return name;
  }

  function codeBlock(text) { return '```python\n' + String(text).trim() + '\n```'; }
  function short(text, n) { n = n || 180; return text.length <= n ? text : text.slice(0, n - 1) + '...'; }

  function currentTopic() {
    const p = S.progress();
    return C.get(p.current_topic) || C.get(C.TOPIC_ORDER[0]);
  }

  function completedTopics() {
    const status = S.topicStatus();
    return C.TOPIC_ORDER.filter(id => (status[id] || {}).status === 'done');
  }

  function classify(msg) {
    if (RE_ANSWER.test(msg)) return 'answer_request';
    if (RE_READY.test(msg.trim())) return 'ready';
    if (RE_CONFUSION.test(msg)) return 'confusion';
    if (RE_STUCK.test(msg)) return 'stuck';
    if (RE_CODE.test(msg) && msg.trim().length > 3) return 'code';
    return 'chat';
  }

  /* -- intro & flow -- */
  function intro() {
    const p = S.progress();
    const topic = currentTopic();
    const week = C.getWeek(topic.week);
    const done = completedTopics();
    const turns = [];

    if (done.length) {
      const recent = done.slice(-3).map(id => C.TOPIC_MAP[id].name).join(', ');
      turns.push({ kind: 'recap', text:
        `Last time we covered ${recent}. Quick check before we move on - do you want to keep going from there, or revisit anything?` });
    }

    turns.push({ kind: 'concept', text:
      `**${week.title} — ${topic.name}**\n\n${topic.teach}` });
    turns.push({ kind: 'example', text:
      `Here is the smallest version of it:\n\n${codeBlock(topic.example)}` });
    turns.push({ kind: 'exercise', text:
      `Your turn. ${topic.exercise.prompt}\n\n${codeBlock(topic.exercise.starter)}\n\nWrite it in the code panel and press **Submit to tutor** when you are ready - or just talk to me if you are unsure where to start.` });

    S.setProgress({ lesson_stage: 'exercise', hint_level: 0, exercise_attempts: 0, challenge_done: 0, mode: 'lesson' });
    S.setTopicStatus(topic.id, 'current');
    return turns;
  }

  function hintFor(topic, level) {
    if (level <= 0) return `Hint: ${topic.exercise.hint}`;
    if (level === 1) return `Bigger hint: ${topic.exercise.hint}\n\nStill stuck? Tell me which line you are unsure about and we will look at just that line.`;
    if (level === 2) return 'Let us narrow it down. Add a `print()` just before the part you think is wrong and show me what it prints.';
    return 'Say the word and I will show you the shape of the solution — but type it yourself afterwards, because typing it is where the learning happens.';
  }

  function reteachFor(tag) {
    const reteach = {
      input_type: 'Let us go back to type conversion. `input()` hands you back a *string* - the characters `\'5\'`, not the number `5`. Python will not add or compare a string with a number. The fix is to convert right where you read it: `n = int(input())`. Then `n` is a real number everywhere else.',
      missing_colon: 'Structural rule worth memorising: any line that opens a block ends with a colon - `if x > 3:`, `for i in range(5):`, `def f():`, `else:`. The lines inside are indented. No colon, no block.',
      infinite_loop: 'A `while` loop needs its condition to eventually become false. Either change something inside the loop (`n -= 1`) or give it an explicit exit (`break`).',
      bare_except: '`except:` on its own swallows every error - including typos in your own code. Name what you expect: `except ValueError:` for a bad conversion.',
      is_vs_equals: 'Two different questions: `==` asks same value, `is` asks same object in memory. For numbers and strings you almost always want `==`.',
      shadow_builtin: 'Names like `list`, `str`, `input`, `sum` already mean something in Python. Assigning to them replaces the built-in for the rest of the file. Add a suffix: `list_items`.',
      syntax: 'When Python says invalid syntax, look at the line *before* the one it names as often as the one it names. An unclosed bracket on line 4 shows up as an error on line 7.',
    };
    return reteach[tag] || 'This keeps coming up worth slowing down on it for a minute.';
  }

  /* -- exercise check -- */
  function hasExpected(topic, stdout) {
    if (topic.expect == null) return true;
    return String(stdout || '').includes(topic.expect);
  }

  function checkExercise(topic, code, output) {
    if (output && !output.ok) return [false, 'The program stopped with an error.'];
    for (const pattern of topic.must || []) {
      if (!new RegExp(pattern).test(code)) {
        return [false, 'Your code runs, but it does not look like it uses the thing this exercise is practising. Re-read the task and check that you are using it.'];
      }
    }
    if (topic.expect != null) {
      if (!output) return [false, 'Run your code so I can see the output.'];
      if (!hasExpected(topic, output.stdout)) return [false, `The output should contain \`${topic.expect}\`.`];
    }
    return [true, ''];
  }

  function specificPraise(code, topic) {
    if (code.includes("f'") || code.includes('f"')) return 'That works and the f-string keeps it readable.';
    if (code.includes('def ')) return 'That works, and putting it in a function was the right instinct.';
    if (code.includes('try') && code.includes('except')) return 'That works, and wrapping it in try/except means it will not fall over on bad input.';
    if (code.includes('for ') || code.includes('while ')) return 'That works - and the loop handles the repetition cleanly instead of you writing it out.';
    return `That is correct. \`${topic.name}\` is doing what it should.`;
  }

  function challengeFor(topic) {
    const challenges = {
      w1_print: 'Print the same label and number, but compute the number from two variables.',
      w1_variables: 'Store the value, then change it once and print both the old and new value.',
      w1_convert: 'Ask for two numbers and print their sum *and* their average.',
      w2_if: 'Ask for two numbers and print the larger one without using max().',
      w2_elif: 'Add a fifth band to your grading scale.',
      w3_for: 'Print 1 to 20, but put an asterisk next to every multiple of 3.',
      w3_while: 'Count down, then print liftoff on the line after the loop.',
      w4_lists: 'Print the list in reverse without using reverse() or slicing.',
      w4_dict: 'Loop through the dict and print key -> value for each pair.',
      w5_def: 'Add a third parameter with a default value.',
      w6_try: 'Catch two different exception types and print a different message for each.',
      w8_init: 'Add a method that returns a string instead of printing it.',
    };
    return challenges[topic.id] || 'Extend it: add one more requirement and make it work without breaking what you already have.';
  }

  /* -- complete / advance -- */
  function completeTopic(topic) {
    const turns = [];
    S.setTopicStatus(topic.id, 'done');
    const done = completedTopics().length;
    turns.push({ kind: 'progress', text: `**${topic.name} - done.** That is ${done} topics behind you.` });

    const nextId = C.next(topic.id);
    if (!nextId) {
      turns.push({ kind: 'progress', text: 'That is every topic in the curriculum. The only thing left is the final project - tell me what you want to build and we will plan it together.' });
      S.setProgress({ mode: 'project', current_week: 12 });
      return turns;
    }

    const next = C.get(nextId);
    const sameWeek = next.week === topic.week;
    if (sameWeek) {
      S.setProgress({ current_topic: nextId, lesson_stage: 'exercise', hint_level: 0, exercise_attempts: 0, challenge_done: 0 });
      S.setTopicStatus(nextId, 'current');
      turns.push({ kind: 'concept', text:
        `Next up in this week: **${next.name}**.\n\n${next.teach}\n\nExample:\n\n${codeBlock(next.example)}\n\nYour turn: ${next.exercise.prompt}\n\n${codeBlock(next.exercise.starter)}` });
      return turns;
    }

    // Week boundary - project first.
    const week = C.getWeek(topic.week);
    if (week.project) {
      S.setProgress({ mode: 'project', current_week: topic.week });
      S.setProject({
        week: topic.week,
        name: week.project.name,
        tasks: week.project.tasks.slice(),
        done: [],
        status: 'active',
      });
      const tasks = week.project.tasks.map((t, i) => `${i + 1}. ${t}`).join('\n');
      turns.push({ kind: 'project', text:
        `That is the end of Week ${topic.week}. Before moving on, let us build something with what you have learned.\n\n**Mini project - ${week.project.name}**\n\n${tasks}\n\nStart with task 1. Write it, run it, and show me. We will go one task at a time - I will help with the hard parts but you are writing the code.` });
      return turns;
    }

    S.setProgress({ current_week: next.week, current_topic: nextId, lesson_stage: 'exercise', hint_level: 0, exercise_attempts: 0, challenge_done: 0, mode: 'lesson' });
    S.setTopicStatus(nextId, 'current');
    turns.push({ kind: 'concept', text:
      `Now we are into **Week ${next.week} - ${next.week_title}**: ${C.getWeek(next.week).summary}\n\nFirst topic, **${next.name}**: ${next.teach}\n\n${codeBlock(next.example)}\n\nYour turn: ${next.exercise.prompt}` });
    return turns;
  }

  /* -- code review -- */
  async function reviewSubmission(code, output) {
    const p = S.progress();
    const topic = currentTopic();
    const stage = p.lesson_stage || 'exercise';
    const hintLevel = p.hint_level || 0;
    const attempts = (p.exercise_attempts || 0) + 1;
    S.setProgress({ exercise_attempts: attempts });

    const issues = R.review(code);
    const turns = [];

    const syntaxIssue = issues.find(i => ['syntax', 'missing_colon', 'unclosed_bracket'].includes(i.tag));
    if (syntaxIssue) {
      if (syntaxIssue.tag === 'empty') {
        return [{ kind: 'nudge', text: 'Nothing in the editor yet. Even a rough attempt helps — write the line you are least sure about and we will work from there.' }];
      }
      const count = S.recordMistake(syntaxIssue.tag);
      turns.push({ kind: 'review', text:
        `Let us start with the parser. ${syntaxIssue.message}${syntaxIssue.line ? `\n\nThe line it is pointing at is line ${syntaxIssue.line}.` : ''}` });
      if (count >= 2) turns.push({ kind: 'reteach', text: reteachFor(syntaxIssue.tag) });
      turns.push({ kind: 'hint', text: 'Fix that one thing and submit again - do not rewrite the whole program.' });
      return turns;
    }

    const [solved, reason] = checkExercise(topic, code, output);
    if (solved) {
      const firstTry = hintLevel === 0;
      const difficulty = p.difficulty || 2;
      S.setProgress({
        exercises_done: (p.exercises_done || 0) + 1,
        difficulty: firstTry ? Math.min(difficulty + 1, 5) : difficulty,
      });
      turns.push({ kind: 'praise', text: specificPraise(code, topic) });
      if (firstTry && !p.challenge_done && difficulty >= 3) {
        S.setProgress({ challenge_done: 1, lesson_stage: 'challenge' });
        turns.push({ kind: 'challenge', text: `Since that came easily, one step harder:\n\n${challengeFor(topic)}` });
        return turns;
      }
      S.setProgress({ lesson_stage: 'check' });
      turns.push({ kind: 'check', text: `One quick check before we finish this topic: **${topic.check.q}**` });
      return turns;
    }

    const softIssue = issues.find(i =>
      ['input_type', 'infinite_loop', 'bare_except', 'is_vs_equals', 'shadow_builtin'].includes(i.tag)
    );
    if (softIssue) {
      const count = S.recordMistake(softIssue.tag);
      turns.push({ kind: 'review', text: softIssue.message });
      if (count >= 2) turns.push({ kind: 'reteach', text: reteachFor(softIssue.tag) });
      turns.push({ kind: 'hint', text: hintFor(topic, hintLevel) });
      S.setProgress({ hint_level: Math.min(hintLevel + 1, 3) });
      return turns;
    }

    if (output && !output.ok) {
      turns.push({ kind: 'review', text:
        'It ran, but it stopped with an error:\n\n```\n' + short(output.stderr, 400) + '\n```\n\nRead the last line first - that is the error type. What does it tell you about what the program expected versus what it got?' });
      turns.push({ kind: 'hint', text: hintFor(topic, hintLevel) });
      S.setProgress({ hint_level: Math.min(hintLevel + 1, 3) });
      return turns;
    }

    if (output && !hasExpected(topic, output.stdout)) {
      const got = (output.stdout || '').trim();
      turns.push({ kind: 'review', text:
        `It ran cleanly, which is a good sign - but the output is not what the exercise needs. You got:\n\n\`\`\`\n${got || '(nothing)'}\n\`\`\`\n\nThe task was: ${topic.exercise.prompt}` });
    } else {
      turns.push({ kind: 'review', text: reason });
    }
    turns.push({ kind: 'hint', text: hintFor(topic, hintLevel) });
    S.setProgress({ hint_level: Math.min(hintLevel + 1, 3) });
    return turns;
  }

  /* -- checks -- */
  function evaluateCheck(message) {
    const topic = currentTopic();
    const expected = topic.check.a.toLowerCase();
    const answer = message.toLowerCase().trim();
    const turns = [];

    const STOP = new Set(['the', 'and', 'that', 'with', 'for', 'not', 'you', 'your', 'are', 'this', 'has', 'have', 'gives', 'returns', 'just', 'only', 'does']);
    const keywords = (expected.match(/[a-z_]{3,}/g) || []).filter(w => !STOP.has(w));
    const hits = keywords.filter(k => answer.includes(k)).length;
    const understood = (hits >= Math.max(1, Math.floor(keywords.length / 2))) || answer.includes(expected);

    if (understood) {
      turns.push({ kind: 'praise', text: `Yes - ${topic.check.a}. That is the idea.` });
      return turns.concat(completeTopic(topic));
    }
    turns.push({ kind: 'explain', text: `Close, but not quite. Think about it this way: ${short(topic.teach, 200)}` });
    turns.push({ kind: 'check', text: `So — **${topic.check.q}**` });
    return turns;
  }

  /* -- explanation -- */
  const NAMED = [
    ['elif', 'w2_elif'], ['else', 'w2_else'], ['if', 'w2_if'],
    ['for loop', 'w3_for'], ['while', 'w3_while'], ['range', 'w3_range'],
    ['break', 'w3_break'], ['continue', 'w3_continue'],
    ['list', 'w4_lists'], ['dict', 'w4_dict'], ['tuple', 'w4_tuples'], ['set', 'w4_sets'],
    ['function', 'w5_def'], ['return', 'w5_return'], ['parameter', 'w5_params'],
    ['try', 'w6_try'], ['except', 'w6_try'], ['error', 'w6_runtime'],
    ['import', 'w7_import'], ['file', 'w7_read'], ['json', 'w7_json'],
    ['class', 'w8_classes'], ['object', 'w8_objects'], ['inheritance', 'w8_inherit'],
    ['api', 'w9_api'], ['request', 'w9_requests'],
    ['database', 'w10_db'], ['sqlite', 'w10_sqlite'], ['sql', 'w10_sqlite'],
    ['input', 'w1_input'], ['variable', 'w1_variables'], ['string', 'w1_strings'],
    ['int', 'w1_convert'], ['float', 'w1_convert'], ['type conversion', 'w1_convert'],
  ].sort((a, b) => b[0].length - a[0].length);

  function namedConcept(msg) {
    const lowered = msg.toLowerCase();
    for (const [phrase, id] of NAMED) {
      const re = new RegExp('\\b' + phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b');
      if (re.test(lowered)) return id;
    }
    return null;
  }

  function explain(message) {
    const p = S.progress();
    const topic = currentTopic();
    const named = namedConcept(message);
    const subject = named ? C.get(named) : topic;
    const turns = [];
    turns.push({ kind: 'explain', text: subject.teach });
    turns.push({ kind: 'example', text: `Here is the smallest example that shows it:\n\n${codeBlock(subject.example)}` });
    turns.push({ kind: 'exercise', text: `Now you try one tiny thing: ${subject.exercise.prompt}\n\n${codeBlock(subject.exercise.starter)}` });
    if (named && named !== topic.id) {
      turns.push({ kind: 'note', text: `(We will come back to **${topic.name}** right after this - it builds on what you just asked about.)` });
    }
    return turns;
  }

  /* -- answer request -- */
  function answerRequest() {
    const p = S.progress();
    const topic = currentTopic();
    const hint = p.hint_level || 0;
    const turns = [];
    if (hint < 2) {
      turns.push({ kind: 'hint', text: 'I could — but you will get more out of this if you get there yourself. Let us try one hint first.' });
      turns.push({ kind: 'hint', text: hintFor(topic, hint) });
      S.setProgress({ hint_level: Math.min(hint + 1, 3) });
      return turns;
    }
    turns.push({ kind: 'explain', text: 'Alright, here it is — but read it line by line before you paste anything.' });
    turns.push({ kind: 'solution', text: codeBlock(topic.exercise.solution) });
    turns.push({ kind: 'nudge', text: 'Now close it and write it again from memory. If you can do that, you have actually learned it. If you cannot, that tells us exactly what to practise.' });
    return turns;
  }

  /* -- small talk -- */
  function smallTalk(message) {
    const p = S.progress();
    const topic = currentTopic();
    const lowered = message.toLowerCase();
    if (/\b(hi|hello|hey|morning|evening)\b/.test(lowered)) {
      const done = completedTopics().length;
      const where = done
        ? `You have finished ${done} topics, and you are on **${topic.name}**.`
        : `You are on **${topic.name}** (week ${topic.week}).`;
      return [{ kind: 'talk', text: `Hello. ${where} Where do you want to pick up?` }];
    }
    if (/\b(thanks|thank you|cheers)\b/.test(lowered)) {
      return [{ kind: 'talk', text: 'Any time. Ready for the next bit, or do you want to go over something again?' }];
    }
    return [{ kind: 'talk', text: `I am here as your tutor, so let us keep it on the Python. Right now we are on **${topic.name}**: ${short(topic.teach, 180)}\n\n${topic.exercise.prompt}\n\nStuck? Say so and I will give you a hint rather than the answer.` }];
  }

  /* -- main entry -- */
  async function handle(message) {
    S.bumpStreak();
    S.addMessage('student', 'talk', message);
    const p = S.progress();
    const stage = p.lesson_stage || 'exercise';
    const mode = p.mode || 'lesson';

    const intent = classify(message);
    let turns;

    if (mode === 'project' && S.project()) {
      turns = projectTurns();
    } else if (intent === 'answer_request') {
      turns = answerRequest();
    } else if (intent === 'confusion' && stage !== 'check') {
      turns = explain(message);
    } else if (stage === 'check') {
      turns = evaluateCheck(message);
    } else if (intent === 'ready') {
      const topic = currentTopic();
      turns = [{ kind: 'hint', text: hintFor(topic, p.hint_level || 0) }];
    } else if (intent === 'code') {
      try {
        const out = await R.run(message, currentTopic().exercise.stdin || '');
        turns = await reviewSubmission(message, out);
      } catch (e) {
        turns = [{ kind: 'talk', text: 'Python is still loading - give it a few seconds and try again, or use the code panel and press Submit.' }];
      }
    } else if (intent === 'stuck') {
      const topic = currentTopic();
      turns = [
        { kind: 'nudge', text: 'Okay — describe what you expected to happen and what actually happened. Those two things being different is the whole bug.' },
        { kind: 'hint', text: hintFor(topic, p.hint_level || 0) },
      ];
    } else {
      turns = smallTalk(message);
    }

    turns.forEach(t => S.addMessage('tutor', t.kind, t.text));
    return turns;
  }

  function projectTurns() {
    const proj = S.project();
    if (!proj) return [{ kind: 'project', text: 'Tell me what you want to build and I will help you break it down.' }];
    const done = proj.done || [];
    const tasks = proj.tasks.map((t, i) =>
      `${done.includes(i) ? '~~' : ''}${i + 1}. ${t}${done.includes(i) ? '~~' : ''}`
    ).join('\n');
    return [{ kind: 'project', text:
      `**Mentor mode.** I will help you plan and debug, but you are driving.\n\n**${proj.name}**\n\n${tasks}\n\nWhich task are you on? Show me your code for it and we will take it from there.` }];
  }

  async function restartLesson() {
    const topic = currentTopic();
    S.setProgress({ lesson_stage: 'exercise', hint_level: 0, exercise_attempts: 0 });
    const turns = [
      { kind: 'concept', text: `Let us take **${topic.name}** again from the top.\n\n${topic.teach}` },
      { kind: 'example', text: codeBlock(topic.example) },
      { kind: 'exercise', text: `${topic.exercise.prompt}\n\n${codeBlock(topic.exercise.starter)}` },
    ];
    turns.forEach(t => S.addMessage('tutor', t.kind, t.text));
    return turns;
  }

  window.Tutor = {
    intro, handle, restartLesson, reviewSubmission,
    levelFor, currentTopic, completedTopics,
  };
})();
