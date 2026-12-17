const express = require('express');
const queryController = require('../controllers/queryController');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

// Authentication
router.post('/auth/login', queryController.login);
router.post('/auth/logout', requireAuth, queryController.logout);
router.get('/auth/me', requireAuth, queryController.getMe);

// Connection health (no credentials exposed)
router.get('/connection-status', queryController.getConnectionStatus);

// Protected SQL & Schema endpoints
router.post('/execute', requireAuth, queryController.executeQuery);
router.post('/commit', requireAuth, queryController.commitTransaction);
router.post('/rollback', requireAuth, queryController.rollbackTransaction);
router.get('/tables', requireAuth, queryController.getTables);
router.get('/table/:tableName', requireAuth, queryController.getTableDetails);

module.exports = router;
