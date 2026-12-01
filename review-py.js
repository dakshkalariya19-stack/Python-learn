/* Python code-review logic. Executed inside Pyodide.
   Exposes window._REVIEW_PY, injected into the interpreter once it boots. */
window._REVIEW_PY = `
import ast, json

BUILTINS = {
    'print', 'input', 'len', 'range', 'int', 'str', 'float', 'list', 'dict', 'set', 'tuple',
    'sum', 'min', 'max', 'abs', 'round', 'sorted', 'enumerate', 'zip', 'open', 'bool', 'type',
    'isinstance', 'any', 'all'
}

class Tracker(ast.NodeVisitor):
    def __init__(self):
        self.raw = set()

    def visit_Assign(self, node):
        if isinstance(node.value, ast.Call) and isinstance(node.value.func, ast.Name) \\
                and node.value.func.id == 'input':
            for t in node.targets:
                if isinstance(t, ast.Name):
                    self.raw.add(t.id)
        self.generic_visit(node)

class Checker(ast.NodeVisitor):
    def __init__(self, raw):
        self.raw = raw
        self.issues = []

    def add(self, tag, message, line=None):
        for i in self.issues:
            if i['tag'] == tag:
                return
        self.issues.append({'tag': tag, 'message': message, 'line': line})

    def is_raw(self, node):
        if isinstance(node, ast.Name) and node.id in self.raw:
            return True
        if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) \\
                and node.func.id == 'input':
            return True
        return False

    def is_num(self, node):
        return isinstance(node, ast.Constant) and isinstance(node.value, (int, float)) \\
            and not isinstance(node.value, bool)

    def visit_Compare(self, node):
        left = node.left
        for comp in node.comparators:
            if self.is_raw(left) and self.is_num(comp):
                self.add('input_type',
                         'You are comparing text from input() with a number. input() always returns a string — convert it with int() or float() first.',
                         getattr(node, 'lineno', None))
            if self.is_num(left) and self.is_raw(comp):
                self.add('input_type',
                         'You are comparing a number with text from input(). Convert the input with int() or float() first.',
                         getattr(node, 'lineno', None))
        self.generic_visit(node)

    def visit_BinOp(self, node):
        if self.is_raw(node.left) and isinstance(node.op, (ast.Add, ast.Sub, ast.Mult)):
            self.add('input_type',
                     'You are doing maths with a value from input(). It is text — wrap it in int() or float() first.',
                     getattr(node, 'lineno', None))
        self.generic_visit(node)

    def visit_ExceptHandler(self, node):
        if node.type is None:
            self.add('bare_except',
                     'A bare except: catches everything, including bugs you want to see. Name the error, e.g. except ValueError:.',
                     getattr(node, 'lineno', None))
        self.generic_visit(node)

    def visit_While(self, node):
        is_true = isinstance(node.test, ast.Constant) and node.test.value is True
        if is_true and not any(isinstance(n, ast.Break) for n in ast.walk(node)):
            self.add('infinite_loop',
                     'while True: with no break never ends. Add a way out.',
                     getattr(node, 'lineno', None))
        self.generic_visit(node)

    def visit_Assign(self, node):
        for t in node.targets:
            if isinstance(t, ast.Name) and t.id in BUILTINS:
                self.add('shadow_builtin',
                         t.id + ' is a Python built-in. Rename it, e.g. ' + t.id + '_value.',
                         getattr(node, 'lineno', None))
        self.generic_visit(node)

    def visit_Call(self, node):
        fn = node.func
        if isinstance(fn, ast.Name) and fn.id == 'range' and node.args:
            a = node.args[0]
            if isinstance(a, ast.Call) and isinstance(a.func, ast.Name) and a.func.id == 'len':
                self.add('range_len',
                         'range(len(x)) works, but for i, item in enumerate(x) is usually what you want.',
                         getattr(node, 'lineno', None))
        self.generic_visit(node)

def _is_check(tree):
    for node in ast.walk(tree):
        if isinstance(node, ast.Compare):
            for op in node.ops:
                if isinstance(op, ast.Is):
                    return {'tag': 'is_vs_equals',
                            'message': '\`is\` checks whether two things are the same object, not whether they are equal. For values, use \`==\`.',
                            'line': getattr(node, 'lineno', None)}
    return None

def review_code(code):
    if not code.strip():
        return json.dumps([{'tag': 'empty', 'message': 'The editor is empty. Write something and press Run first.', 'line': None}])
    try:
        tree = ast.parse(code)
    except SyntaxError as e:
        msg = (e.msg or '').lower()
        if 'expected' in msg and ':' in msg:
            tag = 'missing_colon'
            message = 'Python expected a colon at the end of that line.'
        elif 'never closed' in msg or 'eof' in msg:
            tag = 'unclosed_bracket'
            message = 'A bracket or quote was opened and never closed.'
        else:
            tag = 'syntax'
            message = e.msg or 'Syntax error'
        return json.dumps([{'tag': tag, 'message': message, 'line': e.lineno}])

    tracker = Tracker(); tracker.visit(tree)
    checker = Checker(tracker.raw); checker.visit(tree)
    issues = list(checker.issues)
    is_issue = _is_check(tree)
    if is_issue:
        issues.append(is_issue)
    return json.dumps(issues)
`;
