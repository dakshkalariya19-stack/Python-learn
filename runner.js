/* Pyodide wrapper: loads Python in the browser, runs student code,
   and exposes review_code() for the tutor's static analysis. */
(function () {
  const PYODIDE_URL = 'https://cdn.jsdelivr.net/pyodide/v0.26.2/full/';

  const Runner = {
    ready: false,
    failed: false,
    loading: true,
    _py: null,
    _listeners: [],

    onReady(fn) {
      if (this.ready) fn(); else this._listeners.push(fn);
    },

    async init() {
      try {
        // pyodide.js is loaded via <script defer>, so loadPyodide is global by now.
        this._py = await loadPyodide({ indexURL: PYODIDE_URL });
        this._py.runPython(window._REVIEW_PY);
        this.ready = true;
        this.loading = false;
        this._listeners.forEach(fn => { try { fn(); } catch (_) {} });
        this._listeners = [];
      } catch (err) {
        console.error('Pyodide failed to load:', err);
        this.failed = true;
        this.loading = false;
      }
    },

    async run(code, stdin) {
      if (!this.ready) throw new Error('Python is still loading - try again in a moment.');
      const stdout = [];
      const stderr = [];
      const lines = String(stdin || '').split('\n');
      let idx = 0;

      this._py.setStdout({ batched: (s) => stdout.push(s + '\n') });
      this._py.setStderr({ batched: (s) => stderr.push(s + '\n') });
      this._py.setStdin({
        stdin: () => idx < lines.length ? lines[idx++] : '',
      });

      let ok = true;
      try {
        await this._py.runPythonAsync(code);
      } catch (e) {
        ok = false;
        const msg = e && e.message ? e.message : String(e);
        stderr.push(msg.replace(/^\s*File "<exec>".*$/gm, '').trim() + '\n');
      }
      return { stdout: stdout.join('').trim(), stderr: stderr.join('').trim(), ok };
    },

    review(code) {
      if (!this.ready) return [{ tag: 'loading', message: 'Python is still loading.', line: null }];
      try {
        const result = this._py.runPython(
          `review_code(${JSON.stringify(code)})`
        );
        return JSON.parse(result);
      } catch (e) {
        return [{ tag: 'review_error', message: 'Could not analyse the code: ' + e.message, line: null }];
      }
    },
  };

  window.Runner = Runner;
})();
