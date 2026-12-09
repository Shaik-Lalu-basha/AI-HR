const assert = require("node:assert/strict");
const fs = require("node:fs");
const test = require("node:test");
const { execute, toPostgresSql } = require("./postgres");

test("translates placeholders without changing question marks inside SQL strings", () => {
  assert.equal(
    toPostgresSql("SELECT * FROM users WHERE email = ? AND note = 'why?' AND id = ?"),
    "SELECT * FROM users WHERE email = $1 AND note = 'why?' AND id = $2",
  );
});

test("converts MySQL-compatible date and conflict-ignore queries", () => {
  assert.equal(
    toPostgresSql("INSERT IGNORE INTO jobs (title, closing_date) VALUES (?, DATE_ADD(CURDATE(), INTERVAL 60 DAY))"),
    "INSERT INTO jobs (title, closing_date) VALUES ($1, CURRENT_DATE + INTERVAL '60 days') ON CONFLICT DO NOTHING RETURNING id",
  );
});

test("preserves camel-case response aliases when PostgreSQL folds identifiers", () => {
  assert.equal(
    toPostgresSql("SELECT e.department_id AS departmentId FROM employees e WHERE e.id = ?"),
    'SELECT e.department_id AS "departmentId" FROM employees e WHERE e.id = $1',
  );
});

test("adapts PostgreSQL insert results for existing API handlers", async () => {
  const result = await execute({
    query: async (sql, values) => {
      assert.equal(sql, "INSERT INTO users (name) VALUES ($1) RETURNING id");
      assert.deepEqual(values, ["Casey"]);
      return { command: "INSERT", rows: [{ id: "42" }], rowCount: 1, fields: [] };
    },
  }, "INSERT INTO users (name) VALUES (?)", ["Casey"]);
  assert.equal(result[0].insertId, 42);
  assert.equal(result[0].affectedRows, 1);
});

test("database schema uses PostgreSQL types and constraints", () => {
  const schema = fs.readFileSync("database/schema.sql", "utf8");
  assert.match(schema, /BIGSERIAL PRIMARY KEY/);
  assert.match(schema, /JSONB/);
  assert.match(schema, /BYTEA/);
  assert.doesNotMatch(schema, /AUTO_INCREMENT|UNSIGNED|ENGINE=InnoDB|UNIQUE KEY/);
});
