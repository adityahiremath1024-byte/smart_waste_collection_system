const crypto = require('crypto');

const DEFAULT_DEV_SECRET = crypto.randomBytes(32).toString('hex');

function getAuthSecret() {
  return process.env.AUTH_SECRET || DEFAULT_DEV_SECRET;
}

/**
 * Signs a session payload using HMAC-SHA256.
 */
function signToken(username) {
  const ttlMinutes = Number(process.env.AUTH_TOKEN_TTL_MIN) || 480;
  const now = Math.floor(Date.now() / 1000);
  const payload = {
    sub: username,
    role: 'dba_admin',
    sid: crypto.randomUUID(),
    iat: now,
    exp: now + ttlMinutes * 60,
  };

  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', getAuthSecret())
    .update(encoded)
    .digest('base64url');

  return {
    token: `${encoded}.${signature}`,
    payload,
  };
}

/**
 * Verifies an HMAC-SHA256 signed token.
 */
function verifyToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;

  const [encoded, signature] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getAuthSecret())
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(signature, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    const now = Math.floor(Date.now() / 1000);
    if (!payload.exp || payload.exp < now) return null;
    return payload;
  } catch (_) {
    return null;
  }
}

/**
 * Constant-time string comparison for credential checks.
 */
function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Express middleware that requires a valid Bearer token.
 */
function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;

  const user = verifyToken(token);
  if (!user) {
    return res.status(401).json({
      success: false,
      error: {
        code: 'UNAUTHORIZED',
        message: 'Authentication required. Please sign in to execute SQL or inspect schemas.',
      },
    });
  }

  req.user = user;
  return next();
}

module.exports = {
  signToken,
  verifyToken,
  safeEqual,
  requireAuth,
};
