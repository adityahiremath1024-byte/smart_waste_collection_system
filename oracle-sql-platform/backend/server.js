const path = require('path');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const { initializePool, closePool, classifyOracleError } = require('./config/database');
const queryRoutes = require('./routes/queryRoutes');
const wasteRoutes = require('./routes/wasteRoutes');

const app = express();
const PORT = Number(process.env.PORT) || 5000;

// Security headers (configured to allow Monaco Editor CDN & inline styles/scripts for the SPA)
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'", 'https://cdnjs.cloudflare.com'],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://cdnjs.cloudflare.com', 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://cdnjs.cloudflare.com', 'https://fonts.gstatic.com', 'data:'],
        workerSrc: ["'self'", 'blob:'],
        connectSrc: ["'self'", 'https://cdnjs.cloudflare.com'],
      },
    },
  })
);

app.use(
  cors({
    origin: process.env.CORS_ORIGIN || true,
    methods: ['GET', 'POST', 'PUT', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
);

app.use(express.json({ limit: '256kb' }));

// API Routes
app.use('/api', queryRoutes);
app.use('/api', wasteRoutes);

// Serve Frontend
const frontendDir = path.join(__dirname, '..', 'frontend');
app.use(express.static(frontendDir));

app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api')) return next();
  return res.sendFile(path.join(frontendDir, 'index.html'));
});

// Centralized Error Handler
app.use((err, req, res, _next) => {
  console.error('[Server Error]', err);
  if (err.type === 'entity.too.large') {
    return res.status(413).json({
      success: false,
      error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request body exceeds 256KB limit.' },
    });
  }
  const classified = classifyOracleError(err);
  return res.status(err.status || 500).json({
    success: false,
    error: classified,
  });
});

async function startServer() {
  try {
    await initializePool();
  } catch (err) {
    console.warn(
      `[Oracle] Initial pool creation failed (${err.message}). Server will start and report status via /api/connection-status.`
    );
  }

  const server = app.listen(PORT, () => {
    console.log(`[Server] Oracle 11g SQL Platform running at http://localhost:${PORT}`);
  });

  const shutdown = async (signal) => {
    console.log(`\n[Server] ${signal} received. Shutting down gracefully...`);
    server.close(async () => {
      await closePool();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

startServer();
