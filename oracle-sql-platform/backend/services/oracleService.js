const {
  oracledb,
  getConnection,
  classifyOracleError,
} = require('../config/database');

// Holds open connections for sessions using manual transaction control (autoCommit = false)
const sessionConnections = new Map();
const SESSION_IDLE_MS = 5 * 60 * 1000;

/**
 * Strips SQL comments (-- and /* *\/) outside string literals for safe classification.
 */
function stripSqlComments(sql) {
  let out = '';
  let i = 0;
  let inSingleQuote = false;
  let inDoubleQuote = false;

  while (i < sql.length) {
    const ch = sql[i];
    const next = sql[i + 1];

    if (!inSingleQuote && !inDoubleQuote) {
      if (ch === '-' && next === '-') {
        while (i < sql.length && sql[i] !== '\n') i++;
        out += ' ';
        continue;
      }
      if (ch === '/' && next === '*') {
        i += 2;
        while (i < sql.length && !(sql[i] === '*' && sql[i + 1] === '/')) i++;
        i += 2;
        out += ' ';
        continue;
      }
    }

    if (ch === "'" && !inDoubleQuote) {
      inSingleQuote = !inSingleQuote;
    } else if (ch === '"' && !inSingleQuote) {
      inDoubleQuote = !inDoubleQuote;
    }

    out += ch;
    i++;
  }

  return out.trim();
}

/**
 * Splits a SQL script into individual statements on ';' outside quotes and comments.
 * Keeps PL/SQL blocks (BEGIN/DECLARE/CREATE PROCEDURE|FUNCTION|TRIGGER|PACKAGE) intact.
 */
function splitSqlStatements(sql) {
  const cleaned = stripSqlComments(sql);
  const upper = cleaned.toUpperCase();
  const isPlSql =
    upper.startsWith('BEGIN') ||
    upper.startsWith('DECLARE') ||
    /^CREATE\s+(OR\s+REPLACE\s+)?(PROCEDURE|FUNCTION|TRIGGER|PACKAGE)\b/i.test(upper);

  if (isPlSql) {
    const trimmed = sql.trim();
    return trimmed ? [trimmed] : [];
  }

  const statements = [];
  let current = '';
  let i = 0;
  let inSingle = false;
  let inDouble = false;

  while (i < sql.length) {
    const ch = sql[i];
    const next = sql[i + 1];

    if (!inSingle && !inDouble) {
      if (ch === '-' && next === '-') {
        while (i < sql.length && sql[i] !== '\n') i++;
        current += ' ';
        continue;
      }
      if (ch === '/' && next === '*') {
        i += 2;
        while (i < sql.length && !(sql[i] === '*' && sql[i + 1] === '/')) i++;
        i += 2;
        current += ' ';
        continue;
      }
      if (ch === ';') {
        const stmt = current.trim();
        if (stmt) statements.push(stmt);
        current = '';
        i++;
        continue;
      }
    }

    if (ch === "'" && !inDouble) {
      inSingle = !inSingle;
    } else if (ch === '"' && !inSingle) {
      inDouble = !inDouble;
    }

    current += ch;
    i++;
  }

  const tail = current.trim();
  if (tail) statements.push(tail);
  return statements;
}

/**
 * Normalizes a single SQL statement (trims trailing semicolons unless PL/SQL block).
 */
function normalizeStatement(rawSql) {
  const trimmed = rawSql.trim();
  const upperNoComments = stripSqlComments(trimmed).toUpperCase();
  const isPlSql =
    upperNoComments.startsWith('BEGIN') ||
    upperNoComments.startsWith('DECLARE') ||
    /^CREATE\s+(OR\s+REPLACE\s+)?(PROCEDURE|FUNCTION|TRIGGER|PACKAGE)\b/i.test(upperNoComments);

  if (!isPlSql) {
    return trimmed.replace(/;+\s*$/, '').trim();
  }
  return trimmed;
}

/**
 * Classifies the SQL statement and evaluates server-side security policies.
 */
function analyzeSql(rawSql) {
  const cleaned = stripSqlComments(rawSql);
  if (!cleaned) {
    return { valid: false, error: 'SQL query cannot be empty.' };
  }

  const normalizedUpper = cleaned.replace(/;+$/, '').trim().toUpperCase();
  const firstToken = normalizedUpper.split(/\s+/)[0];

  // Unsupported SQL*Plus client-only commands
  const sqlPlusOnly = new Set(['SPOOL', 'HOST', 'EXIT', 'QUIT', 'CONNECT', 'CONN', 'DISCONNECT', 'PROMPT', 'ACCEPT', 'DEFINE', 'UNDEFINE', 'CLEAR', 'SET']);
  if (sqlPlusOnly.has(firstToken) || normalizedUpper.startsWith('@')) {
    return {
      valid: false,
      error: `SQL*Plus client command "${firstToken}" is not supported over node-oracledb. Use standard Oracle SQL statements or DESC / DESCRIBE.`,
    };
  }

  // DESCRIBE / DESC emulation
  if (firstToken === 'DESC' || firstToken === 'DESCRIBE') {
    const match = cleaned.replace(/;+$/, '').trim().match(/^DESC(?:RIBE)?\s+([A-Za-z0-9_.$"]+)$/i);
    if (!match) {
      return {
        valid: false,
        error: 'Invalid DESCRIBE syntax. Usage: DESCRIBE table_name or DESC schema.table_name',
      };
    }
    return { valid: true, type: 'DESCRIBE', target: match[1].replace(/"/g, ''), destructive: false };
  }

  if (firstToken === 'COMMIT') {
    return { valid: true, type: 'COMMIT', destructive: false };
  }
  if (firstToken === 'ROLLBACK') {
    return { valid: true, type: 'ROLLBACK', destructive: false };
  }

  // Determine statement category
  let type = 'OTHER';
  if (firstToken === 'SELECT' || firstToken === 'WITH') type = 'SELECT';
  else if (firstToken === 'INSERT') type = 'INSERT';
  else if (firstToken === 'UPDATE') type = 'UPDATE';
  else if (firstToken === 'DELETE') type = 'DELETE';
  else if (firstToken === 'MERGE') type = 'MERGE';
  else if (firstToken === 'CREATE') type = 'CREATE';
  else if (firstToken === 'ALTER') type = 'ALTER';
  else if (firstToken === 'DROP') type = 'DROP';
  else if (firstToken === 'TRUNCATE') type = 'TRUNCATE';

  // Destructive policy checks
  const allowDestructive = process.env.ALLOW_DESTRUCTIVE_SQL !== 'false';
  const allowUnfilteredDml = process.env.ALLOW_UNFILTERED_DML !== 'false';

  let destructiveReason = null;
  if (type === 'DROP' || type === 'TRUNCATE') {
    if (!allowDestructive) {
      return {
        valid: false,
        code: 'POLICY_BLOCKED',
        error: `${type} statements are disabled by server execution policy (ALLOW_DESTRUCTIVE_SQL=false).`,
      };
    }
    destructiveReason = `${type} permanently removes data or database objects.`;
  }

  if (type === 'DELETE' && !/\bWHERE\b/i.test(normalizedUpper)) {
    if (!allowUnfilteredDml) {
      return {
        valid: false,
        code: 'POLICY_BLOCKED',
        error: 'DELETE without a WHERE clause is disabled by server execution policy (ALLOW_UNFILTERED_DML=false).',
      };
    }
    destructiveReason = 'DELETE without a WHERE clause will remove all rows from the table.';
  }

  if (type === 'UPDATE' && !/\bWHERE\b/i.test(normalizedUpper)) {
    if (!allowUnfilteredDMLSafe(allowUnfilteredDml)) {
      return {
        valid: false,
        code: 'POLICY_BLOCKED',
        error: 'UPDATE without a WHERE clause is disabled by server execution policy.',
      };
    }
    destructiveReason = 'UPDATE without a WHERE clause will modify every row in the table.';
  }

  return {
    valid: true,
    type,
    destructive: Boolean(destructiveReason),
    destructiveReason,
  };
}

function allowUnfilteredDMLSafe(flag) {
  return flag;
}

/**
 * Acquires either a session-pinned connection (when autoCommit=false) or a fresh pooled connection.
 */
async function acquireExecutionConnection(sessionId, autoCommit) {
  if (autoCommit) {
    const conn = await getConnection();
    return { connection: conn, releaseAfter: true };
  }

  const existing = sessionConnections.get(sessionId);
  if (existing) {
    clearTimeout(existing.timer);
    existing.timer = setTimeout(() => releaseSessionConnection(sessionId), SESSION_IDLE_MS);
    return { connection: existing.connection, releaseAfter: false };
  }

  const conn = await getConnection();
  const timer = setTimeout(() => releaseSessionConnection(sessionId), SESSION_IDLE_MS);
  sessionConnections.set(sessionId, { connection: conn, timer });
  return { connection: conn, releaseAfter: false };
}

/**
 * Releases a pinned session connection (rolling back any uncommitted work).
 */
async function releaseSessionConnection(sessionId) {
  const entry = sessionConnections.get(sessionId);
  if (!entry) return;

  clearTimeout(entry.timer);
  sessionConnections.delete(sessionId);
  try {
    await entry.connection.rollback();
  } catch (_) {
    // ignore
  }
  try {
    await entry.connection.close();
  } catch (_) {
    // ignore
  }
}

/**
 * Commits or rolls back the active manual transaction for a session.
 */
async function finishTransaction(sessionId, action) {
  const entry = sessionConnections.get(sessionId);
  if (!entry) {
    return {
      success: true,
      action,
      hadActiveTransaction: false,
      message: `No uncommitted session transaction to ${action.toLowerCase()}.`,
    };
  }

  clearTimeout(entry.timer);
  sessionConnections.delete(sessionId);

  try {
    if (action === 'COMMIT') {
      await entry.connection.commit();
    } else {
      await entry.connection.rollback();
    }
    return {
      success: true,
      action,
      hadActiveTransaction: true,
      message: action === 'COMMIT' ? 'Transaction committed.' : 'Transaction rolled back.',
    };
  } finally {
    try {
      await entry.connection.close();
    } catch (_) {
      // ignore
    }
  }
}

/**
 * Executes DESC / DESCRIBE using parameterized data-dictionary queries.
 */
async function executeDescribe(targetName, connection) {
  const parts = targetName.toUpperCase().split('.');
  const tableName = parts.length === 2 ? parts[1] : parts[0];
  const owner = parts.length === 2 ? parts[0] : null;

  const sql = owner
    ? `SELECT c.COLUMN_NAME,
              CASE
                WHEN c.DATA_TYPE IN ('VARCHAR2', 'CHAR', 'NVARCHAR2', 'NCHAR') THEN c.DATA_TYPE || '(' || c.CHAR_LENGTH || ')'
                WHEN c.DATA_TYPE = 'NUMBER' AND c.DATA_PRECISION IS NOT NULL THEN
                  CASE WHEN c.DATA_SCALE > 0 THEN 'NUMBER(' || c.DATA_PRECISION || ',' || c.DATA_SCALE || ')'
                       ELSE 'NUMBER(' || c.DATA_PRECISION || ')' END
                ELSE c.DATA_TYPE
              END AS DATA_TYPE,
              DECODE(c.NULLABLE, 'N', 'NOT NULL', 'NULL') AS NULLABLE,
              NVL((SELECT MAX(con.CONSTRAINT_TYPE)
                   FROM ALL_CONS_COLUMNS cc
                   JOIN ALL_CONSTRAINTS con
                     ON cc.OWNER = con.OWNER AND cc.CONSTRAINT_NAME = con.CONSTRAINT_NAME
                   WHERE cc.OWNER = c.OWNER
                     AND cc.TABLE_NAME = c.TABLE_NAME
                     AND cc.COLUMN_NAME = c.COLUMN_NAME
                     AND con.CONSTRAINT_TYPE IN ('P', 'R')), '-') AS KEY_TYPE
       FROM ALL_TAB_COLUMNS c
       WHERE c.OWNER = :owner AND c.TABLE_NAME = :tableName
       ORDER BY c.COLUMN_ID`
    : `SELECT c.COLUMN_NAME,
              CASE
                WHEN c.DATA_TYPE IN ('VARCHAR2', 'CHAR', 'NVARCHAR2', 'NCHAR') THEN c.DATA_TYPE || '(' || c.CHAR_LENGTH || ')'
                WHEN c.DATA_TYPE = 'NUMBER' AND c.DATA_PRECISION IS NOT NULL THEN
                  CASE WHEN c.DATA_SCALE > 0 THEN 'NUMBER(' || c.DATA_PRECISION || ',' || c.DATA_SCALE || ')'
                       ELSE 'NUMBER(' || c.DATA_PRECISION || ')' END
                ELSE c.DATA_TYPE
              END AS DATA_TYPE,
              DECODE(c.NULLABLE, 'N', 'NOT NULL', 'NULL') AS NULLABLE,
              NVL((SELECT MAX(con.CONSTRAINT_TYPE)
                   FROM USER_CONS_COLUMNS cc
                   JOIN USER_CONSTRAINTS con
                     ON cc.CONSTRAINT_NAME = con.CONSTRAINT_NAME
                   WHERE cc.TABLE_NAME = c.TABLE_NAME
                     AND cc.COLUMN_NAME = c.COLUMN_NAME
                     AND con.CONSTRAINT_TYPE IN ('P', 'R')), '-') AS KEY_TYPE
       FROM USER_TAB_COLUMNS c
       WHERE c.TABLE_NAME = :tableName
       ORDER BY c.COLUMN_ID`;

  const binds = owner ? { owner, tableName } : { tableName };
  const result = await connection.execute(sql, binds, {
    outFormat: oracledb.OUT_FORMAT_ARRAY,
  });

  if (!result.rows || result.rows.length === 0) {
    const err = new Error(`ORA-04043: object ${targetName.toUpperCase()} does not exist`);
    err.errorNum = 4043;
    throw err;
  }

  return {
    columns: result.metaData.map((m) => m.name),
    rows: result.rows,
    rowCount: result.rows.length,
  };
}

/**
 * Executes one or more validated SQL statements against Oracle Database 11g.
 */
async function executeSql({ sql, sessionId, autoCommit = true, confirmDestructive = false }) {
  const statements = splitSqlStatements(sql);
  if (statements.length === 0) {
    return {
      success: false,
      status: 400,
      error: { code: 'VALIDATION_ERROR', message: 'SQL query cannot be empty.' },
    };
  }

  const analyses = [];
  for (const stmt of statements) {
    const analysis = analyzeSql(stmt);
    if (!analysis.valid) {
      return {
        success: false,
        status: 400,
        error: {
          code: analysis.code || 'VALIDATION_ERROR',
          message: analysis.error,
        },
      };
    }
    if (analysis.destructive && !confirmDestructive) {
      return {
        success: false,
        status: 409,
        requiresConfirmation: true,
        statementType: analysis.type,
        reason: analysis.destructiveReason,
        error: {
          code: 'CONFIRMATION_REQUIRED',
          message: analysis.destructiveReason,
        },
      };
    }
    analyses.push({ stmt, analysis });
  }

  const startTime = process.hrtime.bigint();
  const { connection, releaseAfter } = await acquireExecutionConnection(sessionId, autoCommit);

  try {
    const maxRows = Number(process.env.MAX_ROWS) || 500;
    let lastResult = null;
    let totalRowsAffected = 0;

    for (const { stmt, analysis } of analyses) {
      if (analysis.type === 'COMMIT' || analysis.type === 'ROLLBACK') {
        const txRes = await finishTransaction(sessionId, analysis.type);
        lastResult = {
          statementType: analysis.type,
          message: txRes.message,
        };
        continue;
      }

      if (analysis.type === 'DESCRIBE') {
        const desc = await executeDescribe(analysis.target, connection);
        lastResult = {
          statementType: 'DESCRIBE',
          columns: desc.columns,
          rows: desc.rows,
          rowCount: desc.rowCount,
          message: `Described object ${analysis.target.toUpperCase()} (${desc.rowCount} columns).`,
        };
        continue;
      }

      const normalizedSql = normalizeStatement(stmt);
      const result = await connection.execute(normalizedSql, [], {
        outFormat: oracledb.OUT_FORMAT_ARRAY,
        autoCommit: Boolean(autoCommit),
        maxRows,
      });

      const isSelect = Boolean(result.metaData && result.metaData.length > 0);
      if (isSelect) {
        const columns = result.metaData.map((col) => col.name);
        const rows = result.rows || [];
        lastResult = {
          statementType: analysis.type,
          columns,
          rows,
          rowCount: rows.length,
          truncated: rows.length >= maxRows,
          maxRows,
          message:
            rows.length === 0
              ? 'Query executed successfully. 0 rows returned.'
              : `${rows.length} row${rows.length === 1 ? '' : 's'} retrieved.`,
        };
      } else {
        const rowsAffected = typeof result.rowsAffected === 'number' ? result.rowsAffected : 0;
        totalRowsAffected += rowsAffected;
        let message = `${analysis.type} executed successfully.`;
        if (['INSERT', 'UPDATE', 'DELETE', 'MERGE'].includes(analysis.type)) {
          message = `${rowsAffected} row${rowsAffected === 1 ? '' : 's'} affected${
            autoCommit ? ' (committed).' : ' (uncommitted — click Commit or Rollback).'
          }`;
        } else if (['CREATE', 'ALTER', 'DROP', 'TRUNCATE'].includes(analysis.type)) {
          message = `${analysis.type} statement completed successfully.`;
        }
        lastResult = {
          statementType: analysis.type,
          rowsAffected,
          message,
        };
      }
    }

    const elapsedMs = Number(process.hrtime.bigint() - startTime) / 1e6;
    if (analyses.length > 1 && !lastResult?.columns) {
      lastResult.rowsAffected = totalRowsAffected;
      lastResult.message = `${analyses.length} statements executed (${totalRowsAffected} total row${
        totalRowsAffected === 1 ? '' : 's'
      } affected).`;
    }

    return {
      success: true,
      ...lastResult,
      executionTimeMs: Number(elapsedMs.toFixed(2)),
      autoCommit,
      pendingTransaction: !autoCommit && sessionConnections.has(sessionId),
    };
  } catch (err) {
    const elapsedMs = Number(process.hrtime.bigint() - startTime) / 1e6;
    const classified = classifyOracleError(err);
    return {
      success: false,
      status: 400,
      statementType: analyses[0]?.analysis?.type || 'SQL',
      executionTimeMs: Number(elapsedMs.toFixed(2)),
      error: classified,
      pendingTransaction: !autoCommit && sessionConnections.has(sessionId),
    };
  } finally {
    if (releaseAfter && connection) {
      try {
        await connection.close();
      } catch (_) {
        // ignore
      }
    }
  }
}

/**
 * Fetches accessible tables and views for the connected schema.
 */
async function getSchemaObjects() {
  let connection;
  try {
    connection = await getConnection();
    const tablesRes = await connection.execute(
      `SELECT TABLE_NAME, NUM_ROWS
       FROM USER_TABLES
       ORDER BY TABLE_NAME`,
      [],
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );

    const viewsRes = await connection.execute(
      `SELECT VIEW_NAME
       FROM USER_VIEWS
       ORDER BY VIEW_NAME`,
      [],
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );

    return {
      tables: tablesRes.rows || [],
      views: viewsRes.rows || [],
    };
  } finally {
    if (connection) {
      await connection.close();
    }
  }
}

/**
 * Fetches column metadata and constraints for a given table.
 */
async function getTableMetadata(tableName) {
  if (!tableName || !/^[A-Za-z0-9_$#]+$/.test(tableName)) {
    const err = new Error('Invalid table name.');
    err.status = 400;
    throw err;
  }

  let connection;
  try {
    connection = await getConnection();
    const upperName = tableName.toUpperCase();

    const colsRes = await connection.execute(
      `SELECT COLUMN_ID,
              COLUMN_NAME,
              DATA_TYPE,
              DATA_LENGTH,
              DATA_PRECISION,
              DATA_SCALE,
              NULLABLE
       FROM USER_TAB_COLUMNS
       WHERE TABLE_NAME = :tableName
       ORDER BY COLUMN_ID`,
      { tableName: upperName },
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );

    if (!colsRes.rows || colsRes.rows.length === 0) {
      const err = new Error(`Table or view "${upperName}" not found in current schema.`);
      err.status = 404;
      throw err;
    }

    const consRes = await connection.execute(
      `SELECT cc.COLUMN_NAME, con.CONSTRAINT_NAME, con.CONSTRAINT_TYPE
       FROM USER_CONS_COLUMNS cc
       JOIN USER_CONSTRAINTS con
         ON cc.CONSTRAINT_NAME = con.CONSTRAINT_NAME
       WHERE cc.TABLE_NAME = :tableName
         AND con.CONSTRAINT_TYPE IN ('P', 'R', 'U')`,
      { tableName: upperName },
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );

    return {
      tableName: upperName,
      columns: colsRes.rows,
      constraints: consRes.rows || [],
    };
  } finally {
    if (connection) {
      await connection.close();
    }
  }
}

module.exports = {
  executeSql,
  finishTransaction,
  releaseSessionConnection,
  getSchemaObjects,
  getTableMetadata,
};
