const { Pool: PgPool } = require("pg");

const convertPlaceholders = (sql) => {
  let output = "";
  let parameter = 0;
  let quote = null;
  for (let index = 0; index < sql.length; index += 1) {
    const character = sql[index];
    if (quote) {
      output += character;
      if (character === quote && sql[index + 1] === quote) {
        output += sql[index + 1];
        index += 1;
      } else if (character === quote) {
        quote = null;
      }
      continue;
    }
    if (character === "'" || character === '"') {
      quote = character;
      output += character;
    } else if (character === "?") {
      parameter += 1;
      output += `$${parameter}`;
    } else {
      output += character;
    }
  }
  return output;
};

const toPostgresSql = (sql) => {
  let query = sql.replace(/`([^`]+)`/g, "$1");
  query = query.replace(/\bDATABASE\(\)/gi, "current_schema()");
  query = query.replace(/\bCURDATE\(\)/gi, "CURRENT_DATE");
  query = query.replace(/\bDATE_ADD\(CURRENT_DATE,\s*INTERVAL\s+(\d+)\s+DAY\)/gi, "CURRENT_DATE + INTERVAL '$1 days'");
  query = query.replace(/\bAS\s+([a-z][a-zA-Z0-9_]*[A-Z][a-zA-Z0-9_]*)\b/g, 'AS "$1"');
  const ignoreConflicts = /^\s*INSERT\s+IGNORE\s+INTO\b/i.test(query);
  if (ignoreConflicts) query = query.replace(/^(\s*)INSERT\s+IGNORE\s+INTO\b/i, "$1INSERT INTO");
  query = convertPlaceholders(query);
  if (ignoreConflicts) query += " ON CONFLICT DO NOTHING";
  if (/^\s*INSERT\s+INTO\b/i.test(query) && !/\bRETURNING\b/i.test(query)) query += " RETURNING id";
  return query;
};

const execute = async (target, sql, parameters = []) => {
  const result = await target.query(toPostgresSql(sql), parameters);
  if (["SELECT", "SHOW", "VALUES", "EXPLAIN"].includes(result.command)) return [result.rows, result.fields];
  return [{
    insertId: result.rows?.[0]?.id == null ? 0 : Number(result.rows[0].id),
    affectedRows: result.rowCount || 0,
  }, result.fields];
};

const createPostgresPool = (connectionString) => {
  const pgPool = new PgPool({ connectionString });
  return {
    query: (sql, parameters) => execute(pgPool, sql, parameters),
    async getConnection() {
      const client = await pgPool.connect();
      return {
        query: (sql, parameters) => execute(client, sql, parameters),
        beginTransaction: () => client.query("BEGIN"),
        commit: () => client.query("COMMIT"),
        rollback: () => client.query("ROLLBACK"),
        release: () => client.release(),
      };
    },
    end: () => pgPool.end(),
  };
};

module.exports = { createPostgresPool, execute, toPostgresSql };
