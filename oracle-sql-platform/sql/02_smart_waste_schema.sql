-- ==========================================
-- ECOPULSE
-- Smart Waste Collection & Circular Economy
-- Oracle Database 11g (DDL Only — No Sample Data)
-- ==========================================

-- 1. ZONE
CREATE TABLE ZONE (
    zone_id   VARCHAR2(10) PRIMARY KEY,
    zone_name VARCHAR2(60) NOT NULL,
    area_name VARCHAR2(80) NOT NULL,
    city      VARCHAR2(60) NOT NULL
);

-- 2. COLLECTION_POINT
CREATE TABLE COLLECTION_POINT (
    point_id   VARCHAR2(10) PRIMARY KEY,
    point_name VARCHAR2(100) NOT NULL,
    location   VARCHAR2(200) NOT NULL,
    status     VARCHAR2(20) NOT NULL,
    zone_id    VARCHAR2(10),
    CONSTRAINT fk_point_zone FOREIGN KEY (zone_id) REFERENCES ZONE(zone_id)
);

-- 3. WASTE_CATEGORY
CREATE TABLE WASTE_CATEGORY (
    category_id   VARCHAR2(10) PRIMARY KEY,
    category_name VARCHAR2(60) NOT NULL,
    description   VARCHAR2(200),
    is_recyclable CHAR(1) NOT NULL,
    CONSTRAINT chk_recyclable CHECK (is_recyclable IN ('Y', 'N'))
);

-- 4. ACCEPTS
CREATE TABLE ACCEPTS (
    point_id    VARCHAR2(10),
    category_id VARCHAR2(10),
    CONSTRAINT pk_accepts PRIMARY KEY (point_id, category_id),
    CONSTRAINT fk_accept_point FOREIGN KEY (point_id) REFERENCES COLLECTION_POINT(point_id),
    CONSTRAINT fk_accept_category FOREIGN KEY (category_id) REFERENCES WASTE_CATEGORY(category_id)
);

-- 5. SENSOR
CREATE TABLE SENSOR (
    sensor_id         VARCHAR2(10) PRIMARY KEY,
    sensor_type       VARCHAR2(40) NOT NULL,
    fill_level        NUMBER(5,2) NOT NULL,
    installation_date DATE NOT NULL,
    sensor_status     VARCHAR2(25) NOT NULL,
    point_id          VARCHAR2(10),
    CONSTRAINT fk_sensor_point FOREIGN KEY (point_id) REFERENCES COLLECTION_POINT(point_id)
);

-- 6. WORKER
CREATE TABLE WORKER (
    worker_id   VARCHAR2(10) PRIMARY KEY,
    worker_name VARCHAR2(80) NOT NULL,
    phone       VARCHAR2(20) NOT NULL,
    role        VARCHAR2(30) NOT NULL,
    zone_id     VARCHAR2(10),
    CONSTRAINT fk_worker_zone FOREIGN KEY (zone_id) REFERENCES ZONE(zone_id)
);

-- 7. COLLECTION_VEHICLE
CREATE TABLE COLLECTION_VEHICLE (
    vehicle_id     VARCHAR2(10) PRIMARY KEY,
    vehicle_number VARCHAR2(25) NOT NULL,
    vehicle_type   VARCHAR2(40) NOT NULL,
    capacity       NUMBER(10,2) NOT NULL,
    status         VARCHAR2(20) NOT NULL
);

-- 8. COLLECTION_JOB
CREATE TABLE COLLECTION_JOB (
    job_id             VARCHAR2(10) PRIMARY KEY,
    scheduled_date     DATE NOT NULL,
    collected_quantity NUMBER(10,2) NOT NULL,
    job_status         VARCHAR2(25) NOT NULL,
    vehicle_id         VARCHAR2(10),
    point_id           VARCHAR2(10),
    worker_id          VARCHAR2(10),
    CONSTRAINT fk_job_vehicle FOREIGN KEY (vehicle_id) REFERENCES COLLECTION_VEHICLE(vehicle_id),
    CONSTRAINT fk_job_point FOREIGN KEY (point_id) REFERENCES COLLECTION_POINT(point_id),
    CONSTRAINT fk_job_worker FOREIGN KEY (worker_id) REFERENCES WORKER(worker_id)
);
