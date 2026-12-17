const { oracledb, getConnection, classifyOracleError } = require('../config/database');

const OBJ_OPT = { outFormat: oracledb.OUT_FORMAT_OBJECT, autoCommit: true };
const READ_OPT = { outFormat: oracledb.OUT_FORMAT_OBJECT };

function httpError(status, code, message) {
  const err = new Error(message);
  err.status = status;
  err.code = code;
  return err;
}

function handleWriteError(err, entityLabel) {
  const msg = err?.message || '';
  if (msg.includes('ORA-00001')) {
    return httpError(409, 'DUPLICATE_KEY', `A ${entityLabel} with this primary key already exists.`);
  }
  if (msg.includes('ORA-02291')) {
    return httpError(400, 'INVALID_FOREIGN_KEY', 'Referenced parent record does not exist.');
  }
  if (msg.includes('ORA-02292')) {
    return httpError(
      409,
      'CONSTRAINT_VIOLATION',
      `Cannot delete this ${entityLabel} because related records reference it.`
    );
  }
  if (msg.includes('ORA-02290')) {
    return httpError(400, 'CHECK_CONSTRAINT', 'Input value violates a database CHECK constraint.');
  }
  if (msg.includes('ORA-01400')) {
    return httpError(400, 'NOT_NULL_VIOLATION', 'A required field is missing.');
  }
  const classified = classifyOracleError(err);
  return httpError(400, classified.code, classified.message);
}

function requireNonEmpty(val, field) {
  if (val === undefined || val === null || String(val).trim() === '') {
    throw httpError(400, 'VALIDATION_ERROR', `${field} is required.`);
  }
  return String(val).trim();
}

function requireNumber(val, field, { min = null, max = null } = {}) {
  const num = Number(val);
  if (val === '' || val === null || val === undefined || Number.isNaN(num)) {
    throw httpError(400, 'VALIDATION_ERROR', `${field} must be a valid number.`);
  }
  if (min !== null && num < min) {
    throw httpError(400, 'VALIDATION_ERROR', `${field} must be at least ${min}.`);
  }
  if (max !== null && num > max) {
    throw httpError(400, 'VALIDATION_ERROR', `${field} must be at most ${max}.`);
  }
  return num;
}

function requireDateStr(val, field) {
  const s = requireNonEmpty(val, field);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    throw httpError(400, 'VALIDATION_ERROR', `${field} must be in YYYY-MM-DD format.`);
  }
  return s;
}

async function withConn(fn) {
  const conn = await getConnection();
  try {
    return await fn(conn);
  } finally {
    await conn.close();
  }
}

// ==================== DASHBOARD ====================
async function getDashboardSummary() {
  return withConn(async (conn) => {
    const countsRes = await conn.execute(
      `SELECT
        (SELECT COUNT(*) FROM ZONE) AS TOTAL_ZONES,
        (SELECT COUNT(*) FROM COLLECTION_POINT) AS TOTAL_POINTS,
        (SELECT COUNT(*) FROM WASTE_CATEGORY) AS TOTAL_CATEGORIES,
        (SELECT COUNT(*) FROM WORKER) AS TOTAL_WORKERS,
        (SELECT COUNT(*) FROM COLLECTION_VEHICLE) AS TOTAL_VEHICLES,
        (SELECT COUNT(*) FROM SENSOR WHERE UPPER(sensor_status) = 'ACTIVE') AS ACTIVE_SENSORS,
        (SELECT COUNT(*) FROM SENSOR) AS TOTAL_SENSORS,
        (SELECT COUNT(*) FROM COLLECTION_JOB) AS TOTAL_JOBS,
        (SELECT COUNT(*) FROM COLLECTION_JOB WHERE UPPER(job_status) = 'COMPLETED') AS COMPLETED_JOBS,
        (SELECT COUNT(*) FROM COLLECTION_JOB WHERE UPPER(job_status) = 'SCHEDULED') AS SCHEDULED_JOBS,
        (SELECT COUNT(*) FROM COLLECTION_JOB WHERE UPPER(job_status) = 'IN PROGRESS') AS IN_PROGRESS_JOBS,
        (SELECT NVL(SUM(collected_quantity), 0) FROM COLLECTION_JOB WHERE UPPER(job_status) = 'COMPLETED') AS TOTAL_COLLECTED_KG
      FROM DUAL`,
      [],
      READ_OPT
    );

    const jobsByStatus = (
      await conn.execute(
        `SELECT job_status AS LABEL, COUNT(*) AS VALUE FROM COLLECTION_JOB GROUP BY job_status ORDER BY VALUE DESC`,
        [],
        READ_OPT
      )
    ).rows;

    const categoriesByRecyclable = (
      await conn.execute(
        `SELECT CASE WHEN is_recyclable = 'Y' THEN 'Recyclable (Y)' ELSE 'Non-Recyclable (N)' END AS LABEL,
                COUNT(*) AS VALUE
         FROM WASTE_CATEGORY
         GROUP BY is_recyclable`,
        [],
        READ_OPT
      )
    ).rows;

    const sensorFillRanges = (
      await conn.execute(
        `SELECT RANGE_LABEL AS LABEL, COUNT(*) AS VALUE FROM (
           SELECT CASE
             WHEN fill_level >= 80 THEN 'Critical (>=80%)'
             WHEN fill_level >= 50 THEN 'Warning (50-79%)'
             ELSE 'Normal (<50%)'
           END AS RANGE_LABEL
           FROM SENSOR
         ) GROUP BY RANGE_LABEL`,
        [],
        READ_OPT
      )
    ).rows;

    const jobsOverTime = (
      await conn.execute(
        `SELECT TO_CHAR(scheduled_date, 'YYYY-MM-DD') AS LABEL,
                COUNT(*) AS JOB_COUNT,
                NVL(SUM(collected_quantity), 0) AS QUANTITY
         FROM COLLECTION_JOB
         GROUP BY TO_CHAR(scheduled_date, 'YYYY-MM-DD')
         ORDER BY LABEL`,
        [],
        READ_OPT
      )
    ).rows;

    const pointsByZone = (
      await conn.execute(
        `SELECT z.zone_name AS LABEL, COUNT(cp.point_id) AS VALUE
         FROM ZONE z
         LEFT JOIN COLLECTION_POINT cp ON z.zone_id = cp.zone_id
         GROUP BY z.zone_id, z.zone_name
         ORDER BY VALUE DESC, z.zone_name`,
        [],
        READ_OPT
      )
    ).rows;

    const recentJobs = (
      await conn.execute(
        `SELECT * FROM (
           SELECT j.job_id,
                  TO_CHAR(j.scheduled_date, 'YYYY-MM-DD') AS SCHEDULED_DATE,
                  j.collected_quantity,
                  j.job_status,
                  cp.point_name,
                  w.worker_name,
                  v.vehicle_number
           FROM COLLECTION_JOB j
           LEFT JOIN COLLECTION_POINT cp ON j.point_id = cp.point_id
           LEFT JOIN WORKER w ON j.worker_id = w.worker_id
           LEFT JOIN COLLECTION_VEHICLE v ON j.vehicle_id = v.vehicle_id
           ORDER BY j.scheduled_date DESC, j.job_id DESC
         ) WHERE ROWNUM <= 6`,
        [],
        READ_OPT
      )
    ).rows;

    return {
      kpis: countsRes.rows[0],
      charts: {
        jobsByStatus,
        categoriesByRecyclable,
        sensorFillRanges,
        jobsOverTime,
        pointsByZone,
      },
      recentJobs,
    };
  });
}

// ==================== 1. ZONES ====================
async function listZones() {
  return withConn(async (conn) => {
    const res = await conn.execute(
      `SELECT z.zone_id, z.zone_name, z.area_name, z.city,
              (SELECT COUNT(*) FROM COLLECTION_POINT cp WHERE cp.zone_id = z.zone_id) AS POINT_COUNT,
              (SELECT COUNT(*) FROM WORKER w WHERE w.zone_id = z.zone_id) AS WORKER_COUNT
       FROM ZONE z
       ORDER BY z.zone_id`,
      [],
      READ_OPT
    );
    return res.rows;
  });
}

async function getZoneDetails(id) {
  return withConn(async (conn) => {
    const zoneRes = await conn.execute(
      `SELECT zone_id, zone_name, area_name, city FROM ZONE WHERE zone_id = :id`,
      { id },
      READ_OPT
    );
    if (!zoneRes.rows.length) throw httpError(404, 'NOT_FOUND', `Zone ${id} not found.`);
    const points = (
      await conn.execute(
        `SELECT point_id, point_name, location, status FROM COLLECTION_POINT WHERE zone_id = :id ORDER BY point_id`,
        { id },
        READ_OPT
      )
    ).rows;
    const workers = (
      await conn.execute(
        `SELECT worker_id, worker_name, phone, role FROM WORKER WHERE zone_id = :id ORDER BY worker_id`,
        { id },
        READ_OPT
      )
    ).rows;
    return { zone: zoneRes.rows[0], points, workers };
  });
}

async function createZone(body) {
  const zone_id = requireNonEmpty(body.zone_id, 'Zone ID');
  const zone_name = requireNonEmpty(body.zone_name, 'Zone Name');
  const area_name = requireNonEmpty(body.area_name, 'Area Name');
  const city = requireNonEmpty(body.city, 'City');
  return withConn(async (conn) => {
    try {
      await conn.execute(
        `INSERT INTO ZONE (zone_id, zone_name, area_name, city) VALUES (:zone_id, :zone_name, :area_name, :city)`,
        { zone_id, zone_name, area_name, city },
        OBJ_OPT
      );
      return { zone_id, zone_name, area_name, city };
    } catch (err) {
      throw handleWriteError(err, 'zone');
    }
  });
}

async function updateZone(id, body) {
  const zone_name = requireNonEmpty(body.zone_name, 'Zone Name');
  const area_name = requireNonEmpty(body.area_name, 'Area Name');
  const city = requireNonEmpty(body.city, 'City');
  return withConn(async (conn) => {
    try {
      const res = await conn.execute(
        `UPDATE ZONE SET zone_name = :zone_name, area_name = :area_name, city = :city WHERE zone_id = :id`,
        { zone_name, area_name, city, id },
        OBJ_OPT
      );
      if (!res.rowsAffected) throw httpError(404, 'NOT_FOUND', `Zone ${id} not found.`);
      return { zone_id: id, zone_name, area_name, city };
    } catch (err) {
      if (err.status) throw err;
      throw handleWriteError(err, 'zone');
    }
  });
}

async function deleteZone(id) {
  return withConn(async (conn) => {
    try {
      const res = await conn.execute(`DELETE FROM ZONE WHERE zone_id = :id`, { id }, OBJ_OPT);
      if (!res.rowsAffected) throw httpError(404, 'NOT_FOUND', `Zone ${id} not found.`);
      return { deleted: id };
    } catch (err) {
      if (err.status) throw err;
      throw handleWriteError(err, 'zone');
    }
  });
}

// ==================== 2. COLLECTION POINTS ====================
async function listCollectionPoints() {
  return withConn(async (conn) => {
    const res = await conn.execute(
      `SELECT cp.point_id, cp.point_name, cp.location, cp.status, cp.zone_id,
              z.zone_name, z.area_name,
              (SELECT COUNT(*) FROM SENSOR s WHERE s.point_id = cp.point_id) AS SENSOR_COUNT,
              (SELECT COUNT(*) FROM ACCEPTS a WHERE a.point_id = cp.point_id) AS CATEGORY_COUNT
       FROM COLLECTION_POINT cp
       LEFT JOIN ZONE z ON cp.zone_id = z.zone_id
       ORDER BY cp.point_id`,
      [],
      READ_OPT
    );
    return res.rows;
  });
}

async function getCollectionPointDetails(id) {
  return withConn(async (conn) => {
    const ptRes = await conn.execute(
      `SELECT cp.point_id, cp.point_name, cp.location, cp.status, cp.zone_id, z.zone_name, z.city
       FROM COLLECTION_POINT cp
       LEFT JOIN ZONE z ON cp.zone_id = z.zone_id
       WHERE cp.point_id = :id`,
      { id },
      READ_OPT
    );
    if (!ptRes.rows.length) throw httpError(404, 'NOT_FOUND', `Collection point ${id} not found.`);

    const categories = (
      await conn.execute(
        `SELECT wc.category_id, wc.category_name, wc.is_recyclable
         FROM ACCEPTS a
         JOIN WASTE_CATEGORY wc ON a.category_id = wc.category_id
         WHERE a.point_id = :id
         ORDER BY wc.category_id`,
        { id },
        READ_OPT
      )
    ).rows;

    const sensors = (
      await conn.execute(
        `SELECT sensor_id, sensor_type, fill_level, TO_CHAR(installation_date, 'YYYY-MM-DD') AS INSTALLATION_DATE, sensor_status
         FROM SENSOR WHERE point_id = :id ORDER BY sensor_id`,
        { id },
        READ_OPT
      )
    ).rows;

    const jobs = (
      await conn.execute(
        `SELECT j.job_id, TO_CHAR(j.scheduled_date, 'YYYY-MM-DD') AS SCHEDULED_DATE, j.collected_quantity, j.job_status,
                w.worker_name, v.vehicle_number
         FROM COLLECTION_JOB j
         LEFT JOIN WORKER w ON j.worker_id = w.worker_id
         LEFT JOIN COLLECTION_VEHICLE v ON j.vehicle_id = v.vehicle_id
         WHERE j.point_id = :id
         ORDER BY j.scheduled_date DESC`,
        { id },
        READ_OPT
      )
    ).rows;

    return { point: ptRes.rows[0], categories, sensors, jobs };
  });
}

async function createCollectionPoint(body) {
  const point_id = requireNonEmpty(body.point_id, 'Point ID');
  const point_name = requireNonEmpty(body.point_name, 'Point Name');
  const location = requireNonEmpty(body.location, 'Location');
  const status = requireNonEmpty(body.status, 'Status');
  const zone_id = body.zone_id ? String(body.zone_id).trim() : null;
  return withConn(async (conn) => {
    try {
      await conn.execute(
        `INSERT INTO COLLECTION_POINT (point_id, point_name, location, status, zone_id)
         VALUES (:point_id, :point_name, :location, :status, :zone_id)`,
        { point_id, point_name, location, status, zone_id },
        OBJ_OPT
      );
      return { point_id, point_name, location, status, zone_id };
    } catch (err) {
      throw handleWriteError(err, 'collection point');
    }
  });
}

async function updateCollectionPoint(id, body) {
  const point_name = requireNonEmpty(body.point_name, 'Point Name');
  const location = requireNonEmpty(body.location, 'Location');
  const status = requireNonEmpty(body.status, 'Status');
  const zone_id = body.zone_id ? String(body.zone_id).trim() : null;
  return withConn(async (conn) => {
    try {
      const res = await conn.execute(
        `UPDATE COLLECTION_POINT
         SET point_name = :point_name, location = :location, status = :status, zone_id = :zone_id
         WHERE point_id = :id`,
        { point_name, location, status, zone_id, id },
        OBJ_OPT
      );
      if (!res.rowsAffected) throw httpError(404, 'NOT_FOUND', `Collection point ${id} not found.`);
      return { point_id: id, point_name, location, status, zone_id };
    } catch (err) {
      if (err.status) throw err;
      throw handleWriteError(err, 'collection point');
    }
  });
}

async function deleteCollectionPoint(id) {
  return withConn(async (conn) => {
    try {
      const res = await conn.execute(`DELETE FROM COLLECTION_POINT WHERE point_id = :id`, { id }, OBJ_OPT);
      if (!res.rowsAffected) throw httpError(404, 'NOT_FOUND', `Collection point ${id} not found.`);
      return { deleted: id };
    } catch (err) {
      if (err.status) throw err;
      throw handleWriteError(err, 'collection point');
    }
  });
}

// ==================== 3. WASTE CATEGORIES ====================
async function listWasteCategories() {
  return withConn(async (conn) => {
    const res = await conn.execute(
      `SELECT wc.category_id, wc.category_name, wc.description, wc.is_recyclable,
              (SELECT COUNT(*) FROM ACCEPTS a WHERE a.category_id = wc.category_id) AS POINT_COUNT
       FROM WASTE_CATEGORY wc
       ORDER BY wc.category_id`,
      [],
      READ_OPT
    );
    return res.rows;
  });
}

async function getWasteCategoryDetails(id) {
  return withConn(async (conn) => {
    const catRes = await conn.execute(
      `SELECT category_id, category_name, description, is_recyclable FROM WASTE_CATEGORY WHERE category_id = :id`,
      { id },
      READ_OPT
    );
    if (!catRes.rows.length) throw httpError(404, 'NOT_FOUND', `Waste category ${id} not found.`);
    const points = (
      await conn.execute(
        `SELECT cp.point_id, cp.point_name, cp.location, cp.status, z.zone_name
         FROM ACCEPTS a
         JOIN COLLECTION_POINT cp ON a.point_id = cp.point_id
         LEFT JOIN ZONE z ON cp.zone_id = z.zone_id
         WHERE a.category_id = :id
         ORDER BY cp.point_id`,
        { id },
        READ_OPT
      )
    ).rows;
    return { category: catRes.rows[0], points };
  });
}

async function createWasteCategory(body) {
  const category_id = requireNonEmpty(body.category_id, 'Category ID');
  const category_name = requireNonEmpty(body.category_name, 'Category Name');
  const description = body.description ? String(body.description).trim() : null;
  const is_recyclable = requireNonEmpty(body.is_recyclable, 'Recyclable').toUpperCase();
  if (!['Y', 'N'].includes(is_recyclable)) {
    throw httpError(400, 'VALIDATION_ERROR', 'is_recyclable must be Y or N.');
  }
  return withConn(async (conn) => {
    try {
      await conn.execute(
        `INSERT INTO WASTE_CATEGORY (category_id, category_name, description, is_recyclable)
         VALUES (:category_id, :category_name, :description, :is_recyclable)`,
        { category_id, category_name, description, is_recyclable },
        OBJ_OPT
      );
      return { category_id, category_name, description, is_recyclable };
    } catch (err) {
      throw handleWriteError(err, 'waste category');
    }
  });
}

async function updateWasteCategory(id, body) {
  const category_name = requireNonEmpty(body.category_name, 'Category Name');
  const description = body.description ? String(body.description).trim() : null;
  const is_recyclable = requireNonEmpty(body.is_recyclable, 'Recyclable').toUpperCase();
  if (!['Y', 'N'].includes(is_recyclable)) {
    throw httpError(400, 'VALIDATION_ERROR', 'is_recyclable must be Y or N.');
  }
  return withConn(async (conn) => {
    try {
      const res = await conn.execute(
        `UPDATE WASTE_CATEGORY
         SET category_name = :category_name, description = :description, is_recyclable = :is_recyclable
         WHERE category_id = :id`,
        { category_name, description, is_recyclable, id },
        OBJ_OPT
      );
      if (!res.rowsAffected) throw httpError(404, 'NOT_FOUND', `Waste category ${id} not found.`);
      return { category_id: id, category_name, description, is_recyclable };
    } catch (err) {
      if (err.status) throw err;
      throw handleWriteError(err, 'waste category');
    }
  });
}

async function deleteWasteCategory(id) {
  return withConn(async (conn) => {
    try {
      const res = await conn.execute(`DELETE FROM WASTE_CATEGORY WHERE category_id = :id`, { id }, OBJ_OPT);
      if (!res.rowsAffected) throw httpError(404, 'NOT_FOUND', `Waste category ${id} not found.`);
      return { deleted: id };
    } catch (err) {
      if (err.status) throw err;
      throw handleWriteError(err, 'waste category');
    }
  });
}

// ==================== 4. ACCEPTS (M:N) ====================
async function listAccepts() {
  return withConn(async (conn) => {
    const res = await conn.execute(
      `SELECT a.point_id, cp.point_name, cp.location, z.zone_name,
              a.category_id, wc.category_name, wc.is_recyclable
       FROM ACCEPTS a
       JOIN COLLECTION_POINT cp ON a.point_id = cp.point_id
       LEFT JOIN ZONE z ON cp.zone_id = z.zone_id
       JOIN WASTE_CATEGORY wc ON a.category_id = wc.category_id
       ORDER BY a.point_id, a.category_id`,
      [],
      READ_OPT
    );
    return res.rows;
  });
}

async function createAccepts(body) {
  const point_id = requireNonEmpty(body.point_id, 'Collection Point');
  const category_id = requireNonEmpty(body.category_id, 'Waste Category');
  return withConn(async (conn) => {
    try {
      await conn.execute(
        `INSERT INTO ACCEPTS (point_id, category_id) VALUES (:point_id, :category_id)`,
        { point_id, category_id },
        OBJ_OPT
      );
      return { point_id, category_id };
    } catch (err) {
      if (err.message?.includes('ORA-00001')) {
        throw httpError(409, 'DUPLICATE_MAPPING', `Point ${point_id} already accepts category ${category_id}.`);
      }
      throw handleWriteError(err, 'acceptance mapping');
    }
  });
}

async function deleteAccepts(pointId, categoryId) {
  return withConn(async (conn) => {
    try {
      const res = await conn.execute(
        `DELETE FROM ACCEPTS WHERE point_id = :pointId AND category_id = :categoryId`,
        { pointId, categoryId },
        OBJ_OPT
      );
      if (!res.rowsAffected) {
        throw httpError(404, 'NOT_FOUND', `Mapping (${pointId}, ${categoryId}) not found.`);
      }
      return { deleted: { point_id: pointId, category_id: categoryId } };
    } catch (err) {
      if (err.status) throw err;
      throw handleWriteError(err, 'acceptance mapping');
    }
  });
}

// ==================== 5. SENSORS ====================
async function listSensors() {
  return withConn(async (conn) => {
    const res = await conn.execute(
      `SELECT s.sensor_id, s.sensor_type, s.fill_level,
              TO_CHAR(s.installation_date, 'YYYY-MM-DD') AS INSTALLATION_DATE,
              s.sensor_status, s.point_id, cp.point_name
       FROM SENSOR s
       LEFT JOIN COLLECTION_POINT cp ON s.point_id = cp.point_id
       ORDER BY s.sensor_id`,
      [],
      READ_OPT
    );
    return res.rows;
  });
}

async function createSensor(body) {
  const sensor_id = requireNonEmpty(body.sensor_id, 'Sensor ID');
  const sensor_type = requireNonEmpty(body.sensor_type, 'Sensor Type');
  const fill_level = requireNumber(body.fill_level, 'Fill Level', { min: 0, max: 100 });
  const installation_date = requireDateStr(body.installation_date, 'Installation Date');
  const sensor_status = requireNonEmpty(body.sensor_status, 'Sensor Status');
  const point_id = body.point_id ? String(body.point_id).trim() : null;
  return withConn(async (conn) => {
    try {
      await conn.execute(
        `INSERT INTO SENSOR (sensor_id, sensor_type, fill_level, installation_date, sensor_status, point_id)
         VALUES (:sensor_id, :sensor_type, :fill_level, TO_DATE(:installation_date, 'YYYY-MM-DD'), :sensor_status, :point_id)`,
        { sensor_id, sensor_type, fill_level, installation_date, sensor_status, point_id },
        OBJ_OPT
      );
      return { sensor_id, sensor_type, fill_level, installation_date, sensor_status, point_id };
    } catch (err) {
      throw handleWriteError(err, 'sensor');
    }
  });
}

async function updateSensor(id, body) {
  const sensor_type = requireNonEmpty(body.sensor_type, 'Sensor Type');
  const fill_level = requireNumber(body.fill_level, 'Fill Level', { min: 0, max: 100 });
  const installation_date = requireDateStr(body.installation_date, 'Installation Date');
  const sensor_status = requireNonEmpty(body.sensor_status, 'Sensor Status');
  const point_id = body.point_id ? String(body.point_id).trim() : null;
  return withConn(async (conn) => {
    try {
      const res = await conn.execute(
        `UPDATE SENSOR
         SET sensor_type = :sensor_type,
             fill_level = :fill_level,
             installation_date = TO_DATE(:installation_date, 'YYYY-MM-DD'),
             sensor_status = :sensor_status,
             point_id = :point_id
         WHERE sensor_id = :id`,
        { sensor_type, fill_level, installation_date, sensor_status, point_id, id },
        OBJ_OPT
      );
      if (!res.rowsAffected) throw httpError(404, 'NOT_FOUND', `Sensor ${id} not found.`);
      return { sensor_id: id, sensor_type, fill_level, installation_date, sensor_status, point_id };
    } catch (err) {
      if (err.status) throw err;
      throw handleWriteError(err, 'sensor');
    }
  });
}

async function deleteSensor(id) {
  return withConn(async (conn) => {
    try {
      const res = await conn.execute(`DELETE FROM SENSOR WHERE sensor_id = :id`, { id }, OBJ_OPT);
      if (!res.rowsAffected) throw httpError(404, 'NOT_FOUND', `Sensor ${id} not found.`);
      return { deleted: id };
    } catch (err) {
      if (err.status) throw err;
      throw handleWriteError(err, 'sensor');
    }
  });
}

// ==================== 6. WORKERS ====================
async function listWorkers() {
  return withConn(async (conn) => {
    const res = await conn.execute(
      `SELECT w.worker_id, w.worker_name, w.phone, w.role, w.zone_id, z.zone_name,
              (SELECT COUNT(*) FROM COLLECTION_JOB j WHERE j.worker_id = w.worker_id) AS JOB_COUNT
       FROM WORKER w
       LEFT JOIN ZONE z ON w.zone_id = z.zone_id
       ORDER BY w.worker_id`,
      [],
      READ_OPT
    );
    return res.rows;
  });
}

async function getWorkerDetails(id) {
  return withConn(async (conn) => {
    const wRes = await conn.execute(
      `SELECT w.worker_id, w.worker_name, w.phone, w.role, w.zone_id, z.zone_name
       FROM WORKER w LEFT JOIN ZONE z ON w.zone_id = z.zone_id WHERE w.worker_id = :id`,
      { id },
      READ_OPT
    );
    if (!wRes.rows.length) throw httpError(404, 'NOT_FOUND', `Worker ${id} not found.`);
    const jobs = (
      await conn.execute(
        `SELECT j.job_id, TO_CHAR(j.scheduled_date, 'YYYY-MM-DD') AS SCHEDULED_DATE, j.collected_quantity, j.job_status,
                cp.point_name, v.vehicle_number
         FROM COLLECTION_JOB j
         LEFT JOIN COLLECTION_POINT cp ON j.point_id = cp.point_id
         LEFT JOIN COLLECTION_VEHICLE v ON j.vehicle_id = v.vehicle_id
         WHERE j.worker_id = :id ORDER BY j.scheduled_date DESC`,
        { id },
        READ_OPT
      )
    ).rows;
    return { worker: wRes.rows[0], jobs };
  });
}

async function createWorker(body) {
  const worker_id = requireNonEmpty(body.worker_id, 'Worker ID');
  const worker_name = requireNonEmpty(body.worker_name, 'Worker Name');
  const phone = requireNonEmpty(body.phone, 'Phone');
  const role = requireNonEmpty(body.role, 'Role');
  const zone_id = body.zone_id ? String(body.zone_id).trim() : null;
  return withConn(async (conn) => {
    try {
      await conn.execute(
        `INSERT INTO WORKER (worker_id, worker_name, phone, role, zone_id)
         VALUES (:worker_id, :worker_name, :phone, :role, :zone_id)`,
        { worker_id, worker_name, phone, role, zone_id },
        OBJ_OPT
      );
      return { worker_id, worker_name, phone, role, zone_id };
    } catch (err) {
      throw handleWriteError(err, 'worker');
    }
  });
}

async function updateWorker(id, body) {
  const worker_name = requireNonEmpty(body.worker_name, 'Worker Name');
  const phone = requireNonEmpty(body.phone, 'Phone');
  const role = requireNonEmpty(body.role, 'Role');
  const zone_id = body.zone_id ? String(body.zone_id).trim() : null;
  return withConn(async (conn) => {
    try {
      const res = await conn.execute(
        `UPDATE WORKER SET worker_name = :worker_name, phone = :phone, role = :role, zone_id = :zone_id
         WHERE worker_id = :id`,
        { worker_name, phone, role, zone_id, id },
        OBJ_OPT
      );
      if (!res.rowsAffected) throw httpError(404, 'NOT_FOUND', `Worker ${id} not found.`);
      return { worker_id: id, worker_name, phone, role, zone_id };
    } catch (err) {
      if (err.status) throw err;
      throw handleWriteError(err, 'worker');
    }
  });
}

async function deleteWorker(id) {
  return withConn(async (conn) => {
    try {
      const res = await conn.execute(`DELETE FROM WORKER WHERE worker_id = :id`, { id }, OBJ_OPT);
      if (!res.rowsAffected) throw httpError(404, 'NOT_FOUND', `Worker ${id} not found.`);
      return { deleted: id };
    } catch (err) {
      if (err.status) throw err;
      throw handleWriteError(err, 'worker');
    }
  });
}

// ==================== 7. COLLECTION VEHICLES ====================
async function listVehicles() {
  return withConn(async (conn) => {
    const res = await conn.execute(
      `SELECT v.vehicle_id, v.vehicle_number, v.vehicle_type, v.capacity, v.status,
              (SELECT COUNT(*) FROM COLLECTION_JOB j WHERE j.vehicle_id = v.vehicle_id) AS JOB_COUNT
       FROM COLLECTION_VEHICLE v
       ORDER BY v.vehicle_id`,
      [],
      READ_OPT
    );
    return res.rows;
  });
}

async function getVehicleDetails(id) {
  return withConn(async (conn) => {
    const vRes = await conn.execute(
      `SELECT vehicle_id, vehicle_number, vehicle_type, capacity, status FROM COLLECTION_VEHICLE WHERE vehicle_id = :id`,
      { id },
      READ_OPT
    );
    if (!vRes.rows.length) throw httpError(404, 'NOT_FOUND', `Vehicle ${id} not found.`);
    const jobs = (
      await conn.execute(
        `SELECT j.job_id, TO_CHAR(j.scheduled_date, 'YYYY-MM-DD') AS SCHEDULED_DATE, j.collected_quantity, j.job_status,
                cp.point_name, w.worker_name
         FROM COLLECTION_JOB j
         LEFT JOIN COLLECTION_POINT cp ON j.point_id = cp.point_id
         LEFT JOIN WORKER w ON j.worker_id = w.worker_id
         WHERE j.vehicle_id = :id ORDER BY j.scheduled_date DESC`,
        { id },
        READ_OPT
      )
    ).rows;
    return { vehicle: vRes.rows[0], jobs };
  });
}

async function createVehicle(body) {
  const vehicle_id = requireNonEmpty(body.vehicle_id, 'Vehicle ID');
  const vehicle_number = requireNonEmpty(body.vehicle_number, 'Vehicle Number');
  const vehicle_type = requireNonEmpty(body.vehicle_type, 'Vehicle Type');
  const capacity = requireNumber(body.capacity, 'Capacity', { min: 1 });
  const status = requireNonEmpty(body.status, 'Status');
  return withConn(async (conn) => {
    try {
      await conn.execute(
        `INSERT INTO COLLECTION_VEHICLE (vehicle_id, vehicle_number, vehicle_type, capacity, status)
         VALUES (:vehicle_id, :vehicle_number, :vehicle_type, :capacity, :status)`,
        { vehicle_id, vehicle_number, vehicle_type, capacity, status },
        OBJ_OPT
      );
      return { vehicle_id, vehicle_number, vehicle_type, capacity, status };
    } catch (err) {
      throw handleWriteError(err, 'collection vehicle');
    }
  });
}

async function updateVehicle(id, body) {
  const vehicle_number = requireNonEmpty(body.vehicle_number, 'Vehicle Number');
  const vehicle_type = requireNonEmpty(body.vehicle_type, 'Vehicle Type');
  const capacity = requireNumber(body.capacity, 'Capacity', { min: 1 });
  const status = requireNonEmpty(body.status, 'Status');
  return withConn(async (conn) => {
    try {
      const res = await conn.execute(
        `UPDATE COLLECTION_VEHICLE
         SET vehicle_number = :vehicle_number, vehicle_type = :vehicle_type, capacity = :capacity, status = :status
         WHERE vehicle_id = :id`,
        { vehicle_number, vehicle_type, capacity, status, id },
        OBJ_OPT
      );
      if (!res.rowsAffected) throw httpError(404, 'NOT_FOUND', `Vehicle ${id} not found.`);
      return { vehicle_id: id, vehicle_number, vehicle_type, capacity, status };
    } catch (err) {
      if (err.status) throw err;
      throw handleWriteError(err, 'collection vehicle');
    }
  });
}

async function deleteVehicle(id) {
  return withConn(async (conn) => {
    try {
      const res = await conn.execute(`DELETE FROM COLLECTION_VEHICLE WHERE vehicle_id = :id`, { id }, OBJ_OPT);
      if (!res.rowsAffected) throw httpError(404, 'NOT_FOUND', `Vehicle ${id} not found.`);
      return { deleted: id };
    } catch (err) {
      if (err.status) throw err;
      throw handleWriteError(err, 'collection vehicle');
    }
  });
}

// ==================== 8. COLLECTION JOBS ====================
async function listJobs() {
  return withConn(async (conn) => {
    const res = await conn.execute(
      `SELECT j.job_id,
              TO_CHAR(j.scheduled_date, 'YYYY-MM-DD') AS SCHEDULED_DATE,
              j.collected_quantity,
              j.job_status,
              j.vehicle_id, v.vehicle_number, v.vehicle_type,
              j.point_id, cp.point_name, cp.zone_id, z.zone_name,
              j.worker_id, w.worker_name
       FROM COLLECTION_JOB j
       LEFT JOIN COLLECTION_VEHICLE v ON j.vehicle_id = v.vehicle_id
       LEFT JOIN COLLECTION_POINT cp ON j.point_id = cp.point_id
       LEFT JOIN ZONE z ON cp.zone_id = z.zone_id
       LEFT JOIN WORKER w ON j.worker_id = w.worker_id
       ORDER BY j.scheduled_date DESC, j.job_id DESC`,
      [],
      READ_OPT
    );
    return res.rows;
  });
}

async function createJob(body) {
  const job_id = requireNonEmpty(body.job_id, 'Job ID');
  const scheduled_date = requireDateStr(body.scheduled_date, 'Scheduled Date');
  const collected_quantity = requireNumber(body.collected_quantity ?? 0, 'Collected Quantity', { min: 0 });
  const job_status = requireNonEmpty(body.job_status, 'Job Status');
  const vehicle_id = body.vehicle_id ? String(body.vehicle_id).trim() : null;
  const point_id = body.point_id ? String(body.point_id).trim() : null;
  const worker_id = body.worker_id ? String(body.worker_id).trim() : null;
  return withConn(async (conn) => {
    try {
      await conn.execute(
        `INSERT INTO COLLECTION_JOB (job_id, scheduled_date, collected_quantity, job_status, vehicle_id, point_id, worker_id)
         VALUES (:job_id, TO_DATE(:scheduled_date, 'YYYY-MM-DD'), :collected_quantity, :job_status, :vehicle_id, :point_id, :worker_id)`,
        { job_id, scheduled_date, collected_quantity, job_status, vehicle_id, point_id, worker_id },
        OBJ_OPT
      );
      return { job_id, scheduled_date, collected_quantity, job_status, vehicle_id, point_id, worker_id };
    } catch (err) {
      throw handleWriteError(err, 'collection job');
    }
  });
}

async function updateJob(id, body) {
  const scheduled_date = requireDateStr(body.scheduled_date, 'Scheduled Date');
  const collected_quantity = requireNumber(body.collected_quantity ?? 0, 'Collected Quantity', { min: 0 });
  const job_status = requireNonEmpty(body.job_status, 'Job Status');
  const vehicle_id = body.vehicle_id ? String(body.vehicle_id).trim() : null;
  const point_id = body.point_id ? String(body.point_id).trim() : null;
  const worker_id = body.worker_id ? String(body.worker_id).trim() : null;
  return withConn(async (conn) => {
    try {
      const res = await conn.execute(
        `UPDATE COLLECTION_JOB
         SET scheduled_date = TO_DATE(:scheduled_date, 'YYYY-MM-DD'),
             collected_quantity = :collected_quantity,
             job_status = :job_status,
             vehicle_id = :vehicle_id,
             point_id = :point_id,
             worker_id = :worker_id
         WHERE job_id = :id`,
        { scheduled_date, collected_quantity, job_status, vehicle_id, point_id, worker_id, id },
        OBJ_OPT
      );
      if (!res.rowsAffected) throw httpError(404, 'NOT_FOUND', `Collection job ${id} not found.`);
      return { job_id: id, scheduled_date, collected_quantity, job_status, vehicle_id, point_id, worker_id };
    } catch (err) {
      if (err.status) throw err;
      throw handleWriteError(err, 'collection job');
    }
  });
}

async function deleteJob(id) {
  return withConn(async (conn) => {
    try {
      const res = await conn.execute(`DELETE FROM COLLECTION_JOB WHERE job_id = :id`, { id }, OBJ_OPT);
      if (!res.rowsAffected) throw httpError(404, 'NOT_FOUND', `Collection job ${id} not found.`);
      return { deleted: id };
    } catch (err) {
      if (err.status) throw err;
      throw handleWriteError(err, 'collection job');
    }
  });
}

module.exports = {
  getDashboardSummary,
  listZones, getZoneDetails, createZone, updateZone, deleteZone,
  listCollectionPoints, getCollectionPointDetails, createCollectionPoint, updateCollectionPoint, deleteCollectionPoint,
  listWasteCategories, getWasteCategoryDetails, createWasteCategory, updateWasteCategory, deleteWasteCategory,
  listAccepts, createAccepts, deleteAccepts,
  listSensors, createSensor, updateSensor, deleteSensor,
  listWorkers, getWorkerDetails, createWorker, updateWorker, deleteWorker,
  listVehicles, getVehicleDetails, createVehicle, updateVehicle, deleteVehicle,
  listJobs, createJob, updateJob, deleteJob,
};
