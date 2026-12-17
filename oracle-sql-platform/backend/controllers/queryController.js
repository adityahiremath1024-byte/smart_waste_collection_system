const { testConnection, classifyOracleError } = require('../config/database');
const { signToken, safeEqual } = require('../middleware/auth');
const oracleService = require('../services/oracleService');

const MAX_SQL_LENGTH = 100000;

exports.login = async (req, res) => {
  const { username, password } = req.body || {};

  if (!username || !password) {
    return res.status(400).json({
      success: false,
      error: { code: 'INVALID_INPUT', message: 'Username and password are required.' },
    });
  }

  const expectedUser = process.env.ADMIN_USERNAME || 'admin';
  const expectedPass = process.env.ADMIN_PASSWORD || 'ChangeMe123!';

  if (!safeEqual(String(username), expectedUser) || !safeEqual(String(password), expectedPass)) {
    return res.status(401).json({
      success: false,
      error: { code: 'INVALID_CREDENTIALS', message: 'Invalid administrator credentials.' },
    });
  }

  const { token, payload } = signToken(expectedUser);
  return res.json({
    success: true,
    token,
    user: {
      username: payload.sub,
      role: payload.role,
      expiresAt: new Date(payload.exp * 1000).toISOString(),
    },
  });
};

exports.logout = async (req, res) => {
  if (req.user?.sid) {
    await oracleService.releaseSessionConnection(req.user.sid);
  }
  return res.json({ success: true, message: 'Signed out and session resources released.' });
};

exports.getMe = (req, res) => {
  return res.json({
    success: true,
    user: {
      username: req.user.sub,
      role: req.user.role,
      expiresAt: new Date(req.user.exp * 1000).toISOString(),
    },
  });
};

exports.getConnectionStatus = async (req, res) => {
  const status = await testConnection();
  return res.status(status.connected ? 200 : 503).json({
    success: status.connected,
    ...status,
  });
};

exports.executeQuery = async (req, res, next) => {
  try {
    const { sql, autoCommit = true, confirmDestructive = false } = req.body || {};

    if (typeof sql !== 'string' || !sql.trim()) {
      return res.status(400).json({
        success: false,
        error: { code: 'EMPTY_SQL', message: 'Please enter a valid SQL statement.' },
      });
    }

    if (sql.length > MAX_SQL_LENGTH) {
      return res.status(413).json({
        success: false,
        error: {
          code: 'SQL_TOO_LARGE',
          message: `SQL payload exceeds the ${MAX_SQL_LENGTH} character limit.`,
        },
      });
    }

    const result = await oracleService.executeSql({
      sql,
      sessionId: req.user.sid,
      autoCommit: Boolean(autoCommit),
      confirmDestructive: Boolean(confirmDestructive),
    });

    if (!result.success) {
      return res.status(result.status || 400).json(result);
    }

    return res.json(result);
  } catch (err) {
    next(err);
  }
};

exports.commitTransaction = async (req, res, next) => {
  try {
    const result = await oracleService.finishTransaction(req.user.sid, 'COMMIT');
    return res.json(result);
  } catch (err) {
    next(err);
  }
};

exports.rollbackTransaction = async (req, res, next) => {
  try {
    const result = await oracleService.finishTransaction(req.user.sid, 'ROLLBACK');
    return res.json(result);
  } catch (err) {
    next(err);
  }
};

exports.getTables = async (req, res, next) => {
  try {
    const data = await oracleService.getSchemaObjects();
    return res.json({
      success: true,
      tables: data.tables,
      views: data.views,
    });
  } catch (err) {
    const classified = classifyOracleError(err);
    return res.status(503).json({ success: false, error: classified });
  }
};

exports.getTableDetails = async (req, res, next) => {
  try {
    const { tableName } = req.params;
    const metadata = await oracleService.getTableMetadata(tableName);
    return res.json({
      success: true,
      ...metadata,
    });
  } catch (err) {
    if (err.status) {
      return res.status(err.status).json({
        success: false,
        error: { code: 'METADATA_ERROR', message: err.message },
      });
    }
    const classified = classifyOracleError(err);
    return res.status(500).json({ success: false, error: classified });
  }
};
