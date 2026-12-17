/**
 * Monaco SQL Editor Wrapper with Ctrl+Enter execution, SQL formatting, and fallback.
 */
window.SqlEditor = (() => {
  let editorInstance = null;
  let fallbackTextarea = null;
  let onRunCallback = null;
  let onRunAllCallback = null;

  const DEFAULT_SQL = `-- Oracle 11g SQL Execution Platform
-- Smart Waste Collection & Circular Economy System
-- Ctrl + Enter: Run statement at cursor (or selection)
-- Ctrl + Shift + Enter: Run entire script

SELECT TABLE_NAME, NUM_ROWS
FROM USER_TABLES
ORDER BY TABLE_NAME;`;

  function init(containerId, { onRun, onRunAll } = {}) {
    onRunCallback = onRun || null;
    onRunAllCallback = onRunAll || null;
    const container = document.getElementById(containerId);

    if (typeof window.require !== 'function') {
      mountFallback(container);
      return;
    }

    window.require.config({
      paths: { vs: 'https://cdnjs.cloudflare.com/ajax/libs/monaco-editor/0.52.2/min/vs' },
    });

    window.require(
      ['vs/editor/editor.main'],
      () => {
        const theme =
          document.documentElement.getAttribute('data-theme') === 'dark' ? 'vs-dark' : 'vs';

        editorInstance = window.monaco.editor.create(container, {
          value: DEFAULT_SQL,
          language: 'sql',
          theme,
          automaticLayout: true,
          fontSize: 13.5,
          fontFamily: "'JetBrains Mono', Consolas, monospace",
          minimap: { enabled: false },
          lineNumbers: 'on',
          roundedSelection: true,
          scrollBeyondLastLine: false,
          tabSize: 2,
          wordWrap: 'on',
          padding: { top: 10, bottom: 10 },
        });

        editorInstance.addCommand(
          window.monaco.KeyMod.CtrlCmd | window.monaco.KeyCode.Enter,
          () => {
            if (onRunCallback) onRunCallback();
          }
        );

        editorInstance.addCommand(
          window.monaco.KeyMod.CtrlCmd | window.monaco.KeyMod.Shift | window.monaco.KeyCode.Enter,
          () => {
            if (onRunAllCallback) onRunAllCallback();
          }
        );
      },
      () => {
        mountFallback(container);
      }
    );
  }

  function mountFallback(container) {
    const ta = document.createElement('textarea');
    ta.value = DEFAULT_SQL;
    ta.style.cssText =
      'width:100%;height:100%;border:none;outline:none;padding:12px;resize:none;font-family:var(--font-mono);font-size:13.5px;background:var(--bg-surface);color:var(--text-primary);';
    ta.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        if (onRunCallback) onRunCallback();
      }
    });
    container.innerHTML = '';
    container.appendChild(ta);
    fallbackTextarea = ta;
  }

  /**
   * Splits SQL into statement ranges [{ start, end, text }] outside quotes and comments.
   */
  function getStatementRanges(sql) {
    const ranges = [];
    let start = 0;
    let i = 0;
    let inSingle = false;
    let inDouble = false;

    while (i < sql.length) {
      const ch = sql[i];
      const next = sql[i + 1];

      if (!inSingle && !inDouble) {
        if (ch === '-' && next === '-') {
          while (i < sql.length && sql[i] !== '\n') i++;
          continue;
        }
        if (ch === '/' && next === '*') {
          i += 2;
          while (i < sql.length && !(sql[i] === '*' && sql[i + 1] === '/')) i++;
          i += 2;
          continue;
        }
        if (ch === ';') {
          const text = sql.slice(start, i + 1);
          if (text.replace(/--.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/;/g, '').trim()) {
            ranges.push({ start, end: i + 1, text: text.trim() });
          }
          start = i + 1;
          i++;
          continue;
        }
      }

      if (ch === "'" && !inDouble) inSingle = !inSingle;
      else if (ch === '"' && !inSingle) inDouble = !inDouble;
      i++;
    }

    const tail = sql.slice(start);
    if (tail.replace(/--.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '').trim()) {
      ranges.push({ start, end: sql.length, text: tail.trim() });
    }
    return ranges;
  }

  /**
   * Returns the selected text, or the single SQL statement under the cursor.
   */
  function getStatementAtCursor() {
    if (editorInstance) {
      const selection = editorInstance.getSelection();
      if (selection && !selection.isEmpty()) {
        const selectedText = editorInstance.getModel().getValueInRange(selection);
        if (selectedText.trim()) return selectedText;
      }

      const model = editorInstance.getModel();
      const fullSql = model.getValue();
      const offset = model.getOffsetAt(editorInstance.getPosition());
      const ranges = getStatementRanges(fullSql);
      if (ranges.length === 0) return fullSql;

      const match =
        ranges.find((r) => offset >= r.start && offset <= r.end) ||
        ranges.find((r) => r.start >= offset) ||
        ranges[ranges.length - 1];
      return match.text;
    }

    if (fallbackTextarea) {
      const startSel = fallbackTextarea.selectionStart;
      const endSel = fallbackTextarea.selectionEnd;
      if (endSel > startSel) {
        return fallbackTextarea.value.slice(startSel, endSel);
      }
      const ranges = getStatementRanges(fallbackTextarea.value);
      if (ranges.length === 0) return fallbackTextarea.value;
      const match =
        ranges.find((r) => startSel >= r.start && startSel <= r.end) ||
        ranges[ranges.length - 1];
      return match.text;
    }
    return '';
  }

  function getValue() {
    if (editorInstance) {
      const selection = editorInstance.getSelection();
      if (selection && !selection.isEmpty()) {
        const selectedText = editorInstance.getModel().getValueInRange(selection);
        if (selectedText.trim()) return selectedText;
      }
      return editorInstance.getValue();
    }
    return fallbackTextarea ? fallbackTextarea.value : '';
  }

  function setValue(sql) {
    if (editorInstance) {
      editorInstance.setValue(sql);
      editorInstance.focus();
    } else if (fallbackTextarea) {
      fallbackTextarea.value = sql;
      fallbackTextarea.focus();
    }
  }

  function setTheme(mode) {
    if (editorInstance && window.monaco) {
      window.monaco.editor.setTheme(mode === 'dark' ? 'vs-dark' : 'vs');
    }
  }

  function formatSql() {
    const raw = editorInstance ? editorInstance.getValue() : fallbackTextarea?.value || '';
    if (!raw.trim()) return;

    const keywords = [
      'SELECT',
      'FROM',
      'WHERE',
      'GROUP BY',
      'HAVING',
      'ORDER BY',
      'INNER JOIN',
      'LEFT JOIN',
      'RIGHT JOIN',
      'JOIN',
      'ON',
      'INSERT INTO',
      'VALUES',
      'UPDATE',
      'SET',
      'DELETE FROM',
      'CREATE TABLE',
      'ALTER TABLE',
      'DROP TABLE',
      'AND',
      'OR',
    ];

    let formatted = raw
      .replace(/\r\n/g, '\n')
      .replace(/[ \t]+/g, ' ')
      .trim();

    const clauseBreaks = [
      'FROM',
      'WHERE',
      'INNER JOIN',
      'LEFT JOIN',
      'RIGHT JOIN',
      'JOIN',
      'GROUP BY',
      'HAVING',
      'ORDER BY',
      'VALUES',
      'SET',
    ];

    for (const kw of keywords) {
      const re = new RegExp(`\\b${kw}\\b`, 'gi');
      formatted = formatted.replace(re, kw);
    }

    for (const clause of clauseBreaks) {
      const re = new RegExp(`\\s+${clause}\\b`, 'g');
      formatted = formatted.replace(re, `\n${clause}`);
    }

    if (editorInstance) {
      editorInstance.setValue(formatted);
    } else if (fallbackTextarea) {
      fallbackTextarea.value = formatted;
    }
  }

  return {
    init,
    getValue,
    getStatementAtCursor,
    setValue,
    setTheme,
    formatSql,
  };
})();
