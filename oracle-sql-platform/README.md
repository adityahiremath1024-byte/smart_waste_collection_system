# EcoPulse — Smart Waste Collection & Circular Economy System

**Course:** 26ECSC201 — Database Management System  
**Institution:** KLE Technological University, Dr. M. S. Sheshgiri Campus, Belagavi  
**Team:** B09  

A full-stack **Oracle Database 11g** web administration platform combining **8 entity-specific CRUD modules**, a **real-time Oracle-backed Operations Dashboard**, and a **Monaco-powered SQL Studio**.

---

## 1. Architecture

```
Browser (HTML5 / CSS3 / Vanilla JS / Monaco Editor)
   │  fetch() + Bearer HMAC-SHA256 Token
   ▼
Node.js + Express.js Backend (Helmet, CORS, Bind-Variable Queries, Connection Pool)
   │  node-oracledb Thick Mode (Oracle Instant Client 19c)
   ▼
Oracle Database 11g Express Edition (8 Normalized Tables in 3NF/BCNF)
```

---

## 2. Database Schema (`sql/02_smart_waste_schema.sql`)

| Table | Primary Key | Foreign Keys |
| :--- | :--- | :--- |
| `ZONE` | `zone_id` | — |
| `COLLECTION_POINT` | `point_id` | `zone_id → ZONE` |
| `WASTE_CATEGORY` | `category_id` | — (`is_recyclable CHAR(1) CHECK ('Y','N')`) |
| `ACCEPTS` | `(point_id, category_id)` | `point_id → COLLECTION_POINT`, `category_id → WASTE_CATEGORY` |
| `SENSOR` | `sensor_id` | `point_id → COLLECTION_POINT` |
| `WORKER` | `worker_id` | `zone_id → ZONE` |
| `COLLECTION_VEHICLE` | `vehicle_id` | — |
| `COLLECTION_JOB` | `job_id` | `vehicle_id`, `point_id`, `worker_id` |

---

## 3. Modules & Features

- **Operations Overview Dashboard**: Live KPIs and visual distributions queried from Oracle 11g (`GET /api/dashboard`).
- **8 Dedicated Management Modules**:
  - **Zones**: Zone CRUD, point/worker counts, detail modal with assigned points & workers.
  - **Collection Points**: Zone dropdown, status filters, detail modal with accepted categories, sensors & job history.
  - **Waste Categories**: `Y`/`N` recyclability filter, detail modal showing accepting collection points.
  - **Accepts Mapping**: Composite-key M:N assignment (`point_id`, `category_id`) with duplicate protection.
  - **Sensors**: Fill-level visual categorization (`Normal <50%`, `Warning 50–79%`, `Critical >=80%`) for stored DB readings.
  - **Workers**: Role & zone filters, job workload count, detail modal with assigned jobs.
  - **Collection Vehicles**: Availability badges, positive capacity validation, assigned jobs view.
  - **Collection Jobs**: Populated Point/Worker/Vehicle dropdowns, status workflow (`Scheduled`, `In Progress`, `Completed`), full job detail view.
- **SQL Studio**: Monaco Editor, `Run Statement (Ctrl+Enter)` at cursor, `Run All (Ctrl+Shift+Enter)`, `Format`, `Auto-Commit`, `Commit`/`Rollback`, `DESC` emulation, Schema Explorer, and Query History.

---

## 4. API Endpoints

- **Auth & Health**: `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `GET /api/connection-status`
- **Dashboard**: `GET /api/dashboard`
- **CRUD Modules**:
  - `GET/POST /api/zones`, `GET/PUT/DELETE /api/zones/:id`
  - `GET/POST /api/collection-points`, `GET/PUT/DELETE /api/collection-points/:id`
  - `GET/POST /api/waste-categories`, `GET/PUT/DELETE /api/waste-categories/:id`
  - `GET/POST /api/accepts`, `DELETE /api/accepts/:pointId/:categoryId`
  - `GET/POST /api/sensors`, `PUT/DELETE /api/sensors/:id`
  - `GET/POST /api/workers`, `GET/PUT/DELETE /api/workers/:id`
  - `GET/POST /api/collection-vehicles`, `GET/PUT/DELETE /api/collection-vehicles/:id`
  - `GET/POST /api/collection-jobs`, `PUT/DELETE /api/collection-jobs/:id`
- **SQL Studio**: `POST /api/execute`, `POST /api/commit`, `POST /api/rollback`, `GET /api/tables`, `GET /api/table/:tableName`

---

## 5. Running Locally

1. Configure `backend/.env` with your Oracle 11g credentials and 64-bit Instant Client 19c path (`ORACLE_CLIENT_LIB_DIR`).
2. Install & start:
   ```powershell
   cd backend
   npm.cmd install
   npm.cmd start
   ```
3. Open `http://localhost:5000` and sign in (`admin` / `ChangeMe123!`).
