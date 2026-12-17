const fs = require('fs');
const oracledb = require('oracledb');

let pool = null;
let thickModeInitialized = false;
let initError = null;

/**
 * Translates low-level Oracle / ODPI-C / NJS errors into clear, actionable messages
 * for Oracle 11g + Instant Client 19c setups.
 */
function classifyOracleError(err) {
  const message = err?.message || 'Unknown Oracle database error';
  const code = err?.errorNum || err?.code || null;

  if (message.includes('DPI-1047') || message.includes('NJS-045')) {
    return {
      category: 'INSTANT_CLIENT_ERROR',
      code: message.match(/(DPI-\d+|NJS-\d+)/)?.[1] || 'DPI-1047',
      message:
        'Oracle Instant Client 19c could not be loaded for Thick mode. Verify ORACLE_CLIENT_LIB_DIR in backend/.env points to a valid 64-bit Instant Client directory matching your Node.js architecture.',
      raw: message,
    };
  }

  if (message.includes('ORA-01017')) {
    return {
      category: 'AUTH_ERROR',
      code: 'ORA-01017',
      message:
        'Invalid Oracle username or password (ORA-01017). Check DB_USER and DB_PASSWORD in backend/.env.',
      raw: message,
    };
  }

  if (message.includes('ORA-12514') || message.includes('ORA-12154')) {
    return {
      category: 'SERVICE_ERROR',
      code: message.match(/ORA-\d+/)?.[0] || 'ORA-12514',
      message:
        'Invalid Oracle service name or TNS identifier. Verify DB_CONNECT_STRING (e.g. host:1521/XE or host:1521/orcl) in backend/.env.',
      raw: message,
    };
  }

  if (
    message.includes('ORA-12541') ||
    message.includes('ORA-12545') ||
    message.includes('ORA-12560') ||
    message.includes('TNS:no listener')
  ) {
    return {
      category: 'UNREACHABLE',
      code: message.match(/ORA-\d+/)?.[0] || 'ORA-12541',
      message:
        'Oracle Database 11g or TNS Listener is unreachable or not running. Ensure OracleServiceXE / OracleOraDb11g_home1TNSListener is started and port 1521 is accessible.',
      raw: message,
    };
  }

  if (message.includes('ORA-28040')) {
    return {
      category: 'AUTH_PROTOCOL_ERROR',
      code: 'ORA-28040',
      message:
        'No matching authentication protocol (ORA-28040). Ensure Thick mode is active with Instant Client 19c and check SQLNET.ALLOWED_LOGON_VERSION on the Oracle 11g server.',
      raw: message,
    };
  }

  return {
    category: 'ORACLE_ERROR',
    code: code ? `ORA-${String(code).padStart(5, '0')}` : message.match(/ORA-\d+/)?.[0] || 'ORACLE_ERR',
    message,
    raw: message,
  };
}

/**
 * Initializes Oracle Thick mode (required for Oracle Database 11g with node-oracledb 6.x).
 */
function initThickMode() {
  if (thickModeInitialized) return;

  const libDir = process.env.ORACLE_CLIENT_LIB_DIR?.trim();
  const options = {};

  if (libDir) {
    if (!fs.existsSync(libDir)) {
      const err = new Error(
        `DPI-1047: Configured ORACLE_CLIENT_LIB_DIR does not exist: "${libDir}"`
      );
      initError = classifyOracleError(err);
      throw err;
    }
    options.libDir = libDir;
  }

  try {
    oracledb.initOracleClient(options);
    oracledb.fetchAsString = [oracledb.CLOB];
    thickModeInitialized = true;
    initError = null;
  } catch (err) {
    // If already initialized in same process, ignore; otherwise record error
    if (err.message && err.message.includes('NJS-077')) {
      thickModeInitialized = true;
      return;
    }
    initError = classifyOracleError(err);
    throw err;
  }
}

/**
 * Validates required database environment variables.
 */
function validateDbEnv() {
  const missing = [];
  if (!process.env.DB_USER) missing.push('DB_USER');
  if (!process.env.DB_PASSWORD) missing.push('DB_PASSWORD');
  if (!process.env.DB_CONNECT_STRING) missing.push('DB_CONNECT_STRING');

  if (missing.length > 0) {
    const err = new Error(
      `Missing required database environment variables: ${missing.join(', ')}. Configure backend/.env.`
    );
    initError = {
      category: 'CONFIG_ERROR',
      code: 'ENV_MISSING',
      message: err.message,
      raw: err.message,
    };
    throw err;
  }
}

/**
 * Initializes the Oracle connection pool.
 */
async function initializePool() {
  if (pool) return pool;

  validateDbEnv();
  initThickMode();

  try {
    pool = await oracledb.createPool({
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      connectString: process.env.DB_CONNECT_STRING,
      poolMin: Number(process.env.DB_POOL_MIN) || 1,
      poolMax: Number(process.env.DB_POOL_MAX) || 10,
      poolIncrement: Number(process.env.DB_POOL_INCREMENT) || 1,
      poolTimeout: 60,
      stmtCacheSize: 30,
    });
    initError = null;
    console.log(
      `[Oracle] Connection pool created (Thick mode, Instant Client: ${
        process.env.ORACLE_CLIENT_LIB_DIR || 'system path'
      })`
    );
    return pool;
  } catch (err) {
    initError = classifyOracleError(err);
    throw err;
  }
}

/**
 * Acquires a connection from the pool, attempting lazy pool initialization if needed.
 */
async function getConnection() {
  if (!pool) {
    await initializePool();
  }
  const connection = await pool.getConnection();
  const timeoutMs = Number(process.env.QUERY_TIMEOUT_MS) || 15000;
  if (typeof connection.callTimeout === 'number' || 'callTimeout' in connection) {
    connection.callTimeout = timeoutMs;
  }
  return connection;
}

/**
 * Tests live connectivity to Oracle 11g without leaking credentials.
 */
async function testConnection() {
  let connection;
  try {
    if (!pool) {
      await initializePool();
    }
    connection = await pool.getConnection();
    const res = await connection.execute(
      `SELECT USER AS CURRENT_USER,
              SYS_CONTEXT('USERENV', 'DB_NAME') AS DB_NAME,
              (SELECT BANNER FROM V$VERSION WHERE ROWNUM = 1) AS BANNER
       FROM DUAL`,
      [],
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    const row = res.rows?.[0] || {};
    return {
      connected: true,
      mode: thickModeInitialized ? 'Thick (Instant Client)' : 'Thin',
      oracleClientVersion: oracledb.oracleClientVersionString || null,
      schema: row.CURRENT_USER || process.env.DB_USER?.toUpperCase(),
      dbName: row.DB_NAME || null,
      banner: row.BANNER || 'Oracle Database 11g',
      pool: {
        connectionsOpen: pool.connectionsOpen,
        connectionsInUse: pool.connectionsInUse,
        poolMax: pool.poolMax,
      },
      error: null,
    };
  } catch (err) {
    const classified = initError || classifyOracleError(err);
    return {
      connected: false,
      mode: thickModeInitialized ? 'Thick (Instant Client)' : 'Uninitialized',
      oracleClientVersion: oracledb.oracleClientVersionString || null,
      schema: null,
      dbName: null,
      banner: null,
      pool: pool
        ? {
            connectionsOpen: pool.connectionsOpen,
            connectionsInUse: pool.connectionsInUse,
            poolMax: pool.poolMax,
          }
        : null,
      error: classified,
    };
  } finally {
    if (connection) {
      try {
        await connection.close();
      } catch (_) {
        // ignore close error on failed healthcheck
      }
    }
  }
}

/**
 * Gracefully closes the Oracle connection pool.
 */
async function closePool() {
  if (pool) {
    try {
      await pool.close(10);
      console.log('[Oracle] Connection pool closed.');
    } catch (err) {
      console.error('[Oracle] Error closing pool:', err.message);
    } finally {
      pool = null;
    }
  }
}

module.exports = {
  oracledb,
  initializePool,
  getConnection,
  testConnection,
  closePool,
  classifyOracleError,
};
