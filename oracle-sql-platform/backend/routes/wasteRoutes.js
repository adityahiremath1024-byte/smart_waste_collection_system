const express = require('express');
const ctrl = require('../controllers/wasteController');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

router.use(requireAuth);

// Dashboard
router.get('/dashboard', ctrl.getDashboard);

// Zones
router.get('/zones', ctrl.listZones);
router.get('/zones/:id', ctrl.getZone);
router.post('/zones', ctrl.createZone);
router.put('/zones/:id', ctrl.updateZone);
router.delete('/zones/:id', ctrl.deleteZone);

// Collection Points
router.get('/collection-points', ctrl.listPoints);
router.get('/collection-points/:id', ctrl.getPoint);
router.post('/collection-points', ctrl.createPoint);
router.put('/collection-points/:id', ctrl.updatePoint);
router.delete('/collection-points/:id', ctrl.deletePoint);

// Waste Categories
router.get('/waste-categories', ctrl.listCategories);
router.get('/waste-categories/:id', ctrl.getCategory);
router.post('/waste-categories', ctrl.createCategory);
router.put('/waste-categories/:id', ctrl.updateCategory);
router.delete('/waste-categories/:id', ctrl.deleteCategory);

// Accepts (M:N)
router.get('/accepts', ctrl.listAccepts);
router.post('/accepts', ctrl.createAccepts);
router.delete('/accepts/:pointId/:categoryId', ctrl.deleteAccepts);

// Sensors
router.get('/sensors', ctrl.listSensors);
router.post('/sensors', ctrl.createSensor);
router.put('/sensors/:id', ctrl.updateSensor);
router.delete('/sensors/:id', ctrl.deleteSensor);

// Workers
router.get('/workers', ctrl.listWorkers);
router.get('/workers/:id', ctrl.getWorker);
router.post('/workers', ctrl.createWorker);
router.put('/workers/:id', ctrl.updateWorker);
router.delete('/workers/:id', ctrl.deleteWorker);

// Collection Vehicles
router.get('/collection-vehicles', ctrl.listVehicles);
router.get('/collection-vehicles/:id', ctrl.getVehicle);
router.post('/collection-vehicles', ctrl.createVehicle);
router.put('/collection-vehicles/:id', ctrl.updateVehicle);
router.delete('/collection-vehicles/:id', ctrl.deleteVehicle);

// Collection Jobs
router.get('/collection-jobs', ctrl.listJobs);
router.post('/collection-jobs', ctrl.createJob);
router.put('/collection-jobs/:id', ctrl.updateJob);
router.delete('/collection-jobs/:id', ctrl.deleteJob);

module.exports = router;
