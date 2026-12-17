-- ============================================================
-- Section 9 Verification Script (Run statements individually)
-- ============================================================

-- 1. Create table
CREATE TABLE STUDENTS (
  ID NUMBER PRIMARY KEY,
  NAME VARCHAR2(100),
  EMAIL VARCHAR2(150)
);

-- 2. Insert record
INSERT INTO STUDENTS
VALUES (1, 'Aditya', 'aditya@gmail.com');

-- 3. Verify insert
SELECT * FROM STUDENTS;

-- 4. Update record
UPDATE STUDENTS
SET NAME = 'Rahul'
WHERE ID = 1;

-- 5. Verify update
SELECT * FROM STUDENTS;

-- 6. Delete record
DELETE FROM STUDENTS
WHERE ID = 1;

-- 7. Drop table
DROP TABLE STUDENTS;
