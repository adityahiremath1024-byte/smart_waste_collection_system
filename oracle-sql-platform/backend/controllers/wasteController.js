const wasteService = require('../services/wasteService');

function wrap(fn) {
  return async (req, res) => {
    try {
      const data = await fn(req, res);
      return res.json({ success: true, ...data });
    } catch (err) {
      const status = err.status || 500;
      return res.status(status).json({
        success: false,
        error: {
          code: err.code || 'SERVER_ERROR',
          message: err.message || 'An unexpected error occurred.',
        },
      });
    }
  };
}

exports.getDashboard = wrap(async () => {
  return await wasteService.getDashboardSummary();
});

// Zones
exports.listZones = wrap(async () => ({ items: await wasteService.listZones() }));
exports.getZone = wrap(async (req) => await wasteService.getZoneDetails(req.params.id));
exports.createZone = wrap(async (req) => ({ item: await wasteService.createZone(req.body) }));
exports.updateZone = wrap(async (req) => ({ item: await wasteService.updateZone(req.params.id, req.body) }));
exports.deleteZone = wrap(async (req) => await wasteService.deleteZone(req.params.id));

// Collection Points
exports.listPoints = wrap(async () => ({ items: await wasteService.listCollectionPoints() }));
exports.getPoint = wrap(async (req) => await wasteService.getCollectionPointDetails(req.params.id));
exports.createPoint = wrap(async (req) => ({ item: await wasteService.createCollectionPoint(req.body) }));
exports.updatePoint = wrap(async (req) => ({ item: await wasteService.updateCollectionPoint(req.params.id, req.body) }));
exports.deletePoint = wrap(async (req) => await wasteService.deleteCollectionPoint(req.params.id));

// Waste Categories
exports.listCategories = wrap(async () => ({ items: await wasteService.listWasteCategories() }));
exports.getCategory = wrap(async (req) => await wasteService.getWasteCategoryDetails(req.params.id));
exports.createCategory = wrap(async (req) => ({ item: await wasteService.createWasteCategory(req.body) }));
exports.updateCategory = wrap(async (req) => ({ item: await wasteService.updateWasteCategory(req.params.id, req.body) }));
exports.deleteCategory = wrap(async (req) => await wasteService.deleteWasteCategory(req.params.id));

// Accepts Mapping
exports.listAccepts = wrap(async () => ({ items: await wasteService.listAccepts() }));
exports.createAccepts = wrap(async (req) => ({ item: await wasteService.createAccepts(req.body) }));
exports.deleteAccepts = wrap(async (req) => await wasteService.deleteAccepts(req.params.pointId, req.params.categoryId));

// Sensors
exports.listSensors = wrap(async () => ({ items: await wasteService.listSensors() }));
exports.createSensor = wrap(async (req) => ({ item: await wasteService.createSensor(req.body) }));
exports.updateSensor = wrap(async (req) => ({ item: await wasteService.updateSensor(req.params.id, req.body) }));
exports.deleteSensor = wrap(async (req) => await wasteService.deleteSensor(req.params.id));

// Workers
exports.listWorkers = wrap(async () => ({ items: await wasteService.listWorkers() }));
exports.getWorker = wrap(async (req) => await wasteService.getWorkerDetails(req.params.id));
exports.createWorker = wrap(async (req) => ({ item: await wasteService.createWorker(req.body) }));
exports.updateWorker = wrap(async (req) => ({ item: await wasteService.updateWorker(req.params.id, req.body) }));
exports.deleteWorker = wrap(async (req) => await wasteService.deleteWorker(req.params.id));

// Collection Vehicles
exports.listVehicles = wrap(async () => ({ items: await wasteService.listVehicles() }));
exports.getVehicle = wrap(async (req) => await wasteService.getVehicleDetails(req.params.id));
exports.createVehicle = wrap(async (req) => ({ item: await wasteService.createVehicle(req.body) }));
exports.updateVehicle = wrap(async (req) => ({ item: await wasteService.updateVehicle(req.params.id, req.body) }));
exports.deleteVehicle = wrap(async (req) => await wasteService.deleteVehicle(req.params.id));

// Collection Jobs
exports.listJobs = wrap(async () => ({ items: await wasteService.listJobs() }));
exports.createJob = wrap(async (req) => ({ item: await wasteService.createJob(req.body) }));
exports.updateJob = wrap(async (req) => ({ item: await wasteService.updateJob(req.params.id, req.body) }));
exports.deleteJob = wrap(async (req) => await wasteService.deleteJob(req.params.id));
