const assert = require("node:assert/strict");
const test = require("node:test");

process.env.JWT_SECRET = "ai-hr-nexus-api-test-secret";
process.env.MYSQL_URL = "mysql://test:test@127.0.0.1:3306/ai_hr_nexus_test?connectTimeout=250";
process.env.NODE_ENV = "test";

const { app, pool } = require("./index");

test("API requires authentication for job discovery and reports a useful registration error", async (context) => {
  const server = app.listen(0);
  context.after(async () => {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await pool.end();
  });
  await new Promise((resolve) => server.once("listening", resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}/api/v1`;

  const jobs = await fetch(`${baseUrl}/jobs`);
  assert.equal(jobs.status, 401);
  assert.match((await jobs.json()).error, /sign in/i);

  const registration = await fetch(`${baseUrl}/auth/register`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "A", email: "applicant@example.com", password: "example-password" }),
  });
  assert.equal(registration.status, 400);
  assert.match((await registration.json()).error, /name/i);
});
