require("dotenv").config();

const bcrypt = require("bcryptjs");
const cookieParser = require("cookie-parser");
const cors = require("cors");
const express = require("express");
const helmet = require("helmet");
const jwt = require("jsonwebtoken");
const mysql = require("mysql2/promise");
const fs = require("node:fs/promises");
const path = require("node:path");

const app = express();
const port = Number(process.env.PORT) || 3000;
const jwtSecret = process.env.JWT_SECRET;
const isProduction = process.env.NODE_ENV === "production";
const serviceUrl = process.env.AI_SERVICE_URL?.replace(/\/+$/, "");
const serviceKey = process.env.AI_SERVICE_KEY || "local-ai-service-key-change-me";
const roles = ["SUPER_ADMIN", "HR_MANAGER", "EMPLOYEE", "APPLICANT"];
const hrRoles = ["SUPER_ADMIN", "HR_MANAGER"];
const adminRoles = ["SUPER_ADMIN"];

if (!jwtSecret) throw new Error("JWT_SECRET must be set.");
if (!process.env.MYSQL_URL && !process.env.DB_HOST) {
  throw new Error("Set MYSQL_URL or DB_HOST to connect to MySQL.");
}
if (isProduction && (!process.env.ADMIN_EMAIL || !process.env.ADMIN_PASSWORD)) {
  throw new Error("Set ADMIN_EMAIL and ADMIN_PASSWORD to bootstrap the first super administrator.");
}
if (isProduction && !process.env.AI_SERVICE_KEY) {
  throw new Error("Set AI_SERVICE_KEY on both Render services.");
}

const pool = mysql.createPool(
  process.env.MYSQL_URL || {
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME || "ai_hr_nexus",
    waitForConnections: true,
    connectionLimit: 10,
    timezone: "Z",
  },
);

app.set("trust proxy", 1);
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());
app.use(cors({
  origin: process.env.CLIENT_ORIGIN || "http://localhost:5173",
  credentials: true,
}));

const ensureColumn = async (table, name, definition) => {
  const [columns] = await pool.query(
    "SELECT column_name FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ?",
    [table, name],
  );
  if (!columns.length) await pool.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${name}\` ${definition}`);
};

const migrateLegacyUsers = async () => {
  const [tables] = await pool.query(
    "SELECT table_name FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'users'",
  );
  if (!tables.length) return;
  const [roleColumns] = await pool.query(
    "SELECT column_type AS columnType FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'users' AND column_name = 'role'",
  );
  if (roleColumns.length && /'admin'|'editor'/i.test(roleColumns[0].columnType)) {
    await pool.query("ALTER TABLE users MODIFY COLUMN role VARCHAR(32) NOT NULL DEFAULT 'applicant'");
    await pool.query(
      "UPDATE users SET role = CASE LOWER(role) WHEN 'admin' THEN 'SUPER_ADMIN' WHEN 'editor' THEN 'HR_MANAGER' WHEN 'applicant' THEN 'APPLICANT' ELSE role END",
    );
    await pool.query(
      "ALTER TABLE users MODIFY COLUMN role ENUM('SUPER_ADMIN','HR_MANAGER','EMPLOYEE','APPLICANT') NOT NULL DEFAULT 'APPLICANT'",
    );
  }
  await ensureColumn("users", "phone", "VARCHAR(40) NULL");
  await ensureColumn("users", "account_status", "ENUM('ACTIVE','DISABLED') NOT NULL DEFAULT 'ACTIVE'");
  await ensureColumn("users", "updated_at", "TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP");
};

const departmentsToSeed = [
  ["People & Culture", "Human resources, learning and employee experience."],
  ["Engineering", "Product and software engineering teams."],
  ["Data & Analytics", "Data platforms, BI and research."],
  ["Operations", "Organization-wide business operations."],
];

const skillsToSeed = [
  ["Python", "Programming"], ["SQL", "Data"], ["Communication", "Professional"],
  ["Leadership", "Professional"], ["Recruitment", "Human Resources"], ["HR Analytics", "Human Resources"],
  ["Data Analysis", "Data"], ["Machine Learning", "Artificial Intelligence"], ["Project Management", "Professional"],
  ["Employee Relations", "Human Resources"], ["React", "Programming"], ["Excel", "Data"],
  ["Performance Management", "Human Resources"], ["Training", "Learning"],
];

const coursesToSeed = [
  ["Python for data tasks", "Practical fundamentals for reading, transforming and validating structured data.", "Python", "BEGINNER", 5],
  ["SQL querying and relational data", "Explore joins, aggregations and data integrity in relational databases.", "SQL", "BEGINNER", 4],
  ["Machine-learning foundations", "Understand supervised learning, validation and model limitations.", "Machine Learning", "INTERMEDIATE", 8],
  ["Human resource analytics", "Build workforce measures and communicate evidence responsibly.", "HR Analytics", "INTERMEDIATE", 6],
  ["Clear communication at work", "Practice concise writing, active listening and stakeholder communication.", "Communication", "BEGINNER", 3],
  ["Practical recruitment workflows", "Structure a consistent, human-reviewed recruitment workflow.", "Recruitment", "BEGINNER", 4],
  ["Project planning essentials", "Plan deliverables, manage project risks and review progress.", "Project Management", "BEGINNER", 4],
  ["Advanced spreadsheet analysis", "Use formulas, pivots and validation for repeatable analysis.", "Excel", "INTERMEDIATE", 4],
];

const hashPassword = async (password) => bcrypt.hash(password, 12);

const seedInitialData = async () => {
  const [organizationCount] = await pool.query("SELECT COUNT(*) AS count FROM organizations");
  if (!Number(organizationCount[0].count)) {
    await pool.query(
      "INSERT INTO organizations (name, industry, address, contact_email) VALUES (?, ?, ?, ?)",
      [
        process.env.ORGANIZATION_NAME || "AI-HR Nexus Demonstration Organization",
        "Technology and professional services",
        "",
        process.env.ADMIN_EMAIL || "admin@example.com",
      ],
    );
  }
  const [[organization]] = await pool.query("SELECT id FROM organizations ORDER BY id LIMIT 1");
  for (const [name, description] of departmentsToSeed) {
    await pool.query(
      "INSERT IGNORE INTO departments (organization_id, name, description) VALUES (?, ?, ?)",
      [organization.id, name, description],
    );
  }
  for (const [name, category] of skillsToSeed) {
    await pool.query("INSERT IGNORE INTO skills (name, category) VALUES (?, ?)", [name, category]);
  }
  for (const [title, description, skill, difficulty] of coursesToSeed) {
    await pool.query(
      "INSERT INTO training_courses (course_title, course_description, skill_id, difficulty_level, duration_hours) SELECT ?, ?, id, ?, ? FROM skills WHERE name = ? AND NOT EXISTS (SELECT 1 FROM training_courses WHERE course_title = ?)",
      [title, description, difficulty, 4, skill, title],
    );
  }
  const seedUser = async (email, password, name, role) => {
    if (!email || !password) return null;
    const [existing] = await pool.query("SELECT id FROM users WHERE email = ?", [email.trim().toLowerCase()]);
    if (existing.length) return Number(existing[0].id);
    const [result] = await pool.query(
      "INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)",
      [name, email.trim().toLowerCase(), await hashPassword(password), role],
    );
    return Number(result.insertId);
  };
  await seedUser(process.env.ADMIN_EMAIL, process.env.ADMIN_PASSWORD, "Platform Administrator", "SUPER_ADMIN");
  await seedUser(process.env.HR_EMAIL, process.env.HR_PASSWORD, "HR Manager", "HR_MANAGER");
  if (!isProduction && process.env.SEED_DEMO_DATA !== "false") {
    await seedUser("admin@example.com", "ChangeMe123!", "Alex Morgan", "SUPER_ADMIN");
    const hrUser = await seedUser("hr@example.com", "ChangeMe123!", "Taylor Reed", "HR_MANAGER");
    const employeeUsers = [
      ["employee@example.com", "ChangeMe123!", "Jordan Lee", "Software Engineer", "Engineering"],
      ["sam.chen@example.com", "ChangeMe123!", "Sam Chen", "Data Analyst", "Data & Analytics"],
      ["maya.patel@example.com", "ChangeMe123!", "Maya Patel", "People Partner", "People & Culture"],
      ["oliver.jones@example.com", "ChangeMe123!", "Oliver Jones", "Operations Associate", "Operations"],
    ];
    for (let index = 0; index < employeeUsers.length; index += 1) {
      const [email, password, name, designation, departmentName] = employeeUsers[index];
      const userId = await seedUser(email, password, name, "EMPLOYEE");
      const [[department]] = await pool.query("SELECT id FROM departments WHERE name = ?", [departmentName]);
      await pool.query(
        "INSERT IGNORE INTO employees (user_id, department_id, employee_code, designation, joining_date) VALUES (?, ?, ?, ?, ?)",
        [userId, department.id, `NEXUS-${String(index + 1).padStart(3, "0")}`, designation, "2024-01-15"],
      );
    }
    const applicantId = await seedUser("applicant@example.com", "ChangeMe123!", "Casey Rivera", "APPLICANT");
    await pool.query("INSERT IGNORE INTO applicants (user_id, education, experience_years) VALUES (?, ?, ?)", [applicantId, "BSc Computer Science", 2]);
    const [[hrDepartment]] = await pool.query("SELECT id FROM departments WHERE name = 'People & Culture'");
    const [[engineering]] = await pool.query("SELECT id FROM departments WHERE name = 'Engineering'");
    await pool.query(
      "INSERT INTO job_vacancies (department_id, created_by, job_title, job_description, required_skills, minimum_experience, vacancies, job_status, closing_date) SELECT ?, ?, ?, ?, ?, ?, ?, 'OPEN', DATE_ADD(CURDATE(), INTERVAL 60 DAY) WHERE NOT EXISTS (SELECT 1 FROM job_vacancies WHERE job_title = ?)",
      [engineering.id, hrUser, "Software Engineer", "Build and maintain reliable customer-focused software and collaborate with product teams.", "JavaScript, React, SQL, communication", 2, 2, "Software Engineer"],
    );
    await pool.query(
      "INSERT INTO job_vacancies (department_id, created_by, job_title, job_description, required_skills, vacancies, job_status, closing_date) SELECT ?, ?, ?, ?, ?, ?, 'OPEN', DATE_ADD(CURDATE(), INTERVAL 45 DAY) WHERE NOT EXISTS (SELECT 1 FROM job_vacancies WHERE job_title = ?)",
      [hrDepartment.id, hrUser, "People Analytics Associate", "Support workforce reporting, HR data quality and people analytics projects.", "SQL, Excel, HR Analytics, communication", 1, "People Analytics Associate"],
    );
    const [[employee]] = await pool.query("SELECT e.id FROM employees e JOIN users u ON e.user_id = u.id WHERE u.email = 'employee@example.com'");
    if (employee) {
      const [[pythonSkill]] = await pool.query("SELECT id FROM skills WHERE name = 'Python'");
      const [[sqlSkill]] = await pool.query("SELECT id FROM skills WHERE name = 'SQL'");
      await pool.query("INSERT IGNORE INTO employee_skills (employee_id, skill_id, proficiency_level) VALUES (?, ?, ?), (?, ?, ?)", [employee.id, pythonSkill.id, 2, employee.id, sqlSkill.id, 3]);
      const [[pythonCourse]] = await pool.query("SELECT id FROM training_courses WHERE course_title = 'Python for data tasks'");
      await pool.query("INSERT IGNORE INTO skill_requirements (department_id, designation, skill_id, required_level) VALUES (?, ?, ?, ?)", [employee.department_id, "Software Engineer", pythonSkill.id, 4]);
      await pool.query(
        "INSERT IGNORE INTO employee_training (employee_id, course_id, progress_percentage, completion_status) VALUES (?, ?, ?, 'IN_PROGRESS')",
        [employee.id, pythonCourse.id, 35],
      );
    }
    const [workforceCount] = await pool.query("SELECT COUNT(*) AS count FROM workforce_records");
    if (!Number(workforceCount[0].count)) {
      const history = [
        ["Engineering", "2025-01-01", 8, 9], ["Engineering", "2025-04-01", 9, 10],
        ["Engineering", "2025-07-01", 10, 11], ["Engineering", "2025-10-01", 11, 12],
        ["Engineering", "2026-01-01", 12, 13], ["Engineering", "2026-04-01", 12, 14],
        ["Data & Analytics", "2025-01-01", 4, 5], ["Data & Analytics", "2025-04-01", 5, 5],
        ["Data & Analytics", "2025-07-01", 5, 6], ["Data & Analytics", "2025-10-01", 6, 6],
        ["Data & Analytics", "2026-01-01", 6, 7], ["Data & Analytics", "2026-04-01", 7, 8],
        ["People & Culture", "2025-01-01", 3, 3], ["People & Culture", "2025-04-01", 3, 4],
        ["People & Culture", "2025-07-01", 4, 4], ["People & Culture", "2025-10-01", 4, 5],
        ["People & Culture", "2026-01-01", 5, 5], ["People & Culture", "2026-04-01", 5, 6],
      ];
      for (const [departmentName, period, count, required] of history) {
        const [[department]] = await pool.query("SELECT id FROM departments WHERE name = ?", [departmentName]);
        await pool.query(
          "INSERT IGNORE INTO workforce_records (department_id, reporting_period, employee_count, required_count, created_by) VALUES (?, ?, ?, ?, ?)",
          [department.id, period, count, required, hrUser],
        );
      }
    }
  }
  const models = [
    ["Resume Parser", "DOCUMENT_NLP", "PDF/DOCX text extraction + skill dictionary"],
    ["Candidate Job Matcher", "RECRUITMENT", "TF-IDF and cosine similarity"],
    ["Employee Feedback Sentiment", "TEXT_CLASSIFICATION", "TF-IDF + Logistic Regression"],
    ["Employee Skill Gap", "RULE_BASED", "Required proficiency minus current proficiency"],
    ["Learning Recommendation", "CONTENT_BASED", "Skill-gap and course metadata ranking"],
    ["Workforce Forecast", "TIME_SERIES", "Chronological linear trend versus historical baseline"],
  ];
  for (const [name, type, algorithm] of models) {
    await pool.query(
      "INSERT IGNORE INTO ai_models (model_name, model_type, algorithm, model_version, model_status) VALUES (?, ?, ?, ?, 'ACTIVE')",
      [name, type, algorithm, "nexus-classical-ml-1.0"],
    );
  }
};

const initializeDatabase = async () => {
  await pool.query("SELECT 1");
  await migrateLegacyUsers();
  const schema = await fs.readFile(path.join(__dirname, "..", "database", "schema.sql"), "utf8");
  for (const statement of schema.split(/;\s*(?:\r?\n|$)/).map((part) => part.trim()).filter(Boolean)) {
    await pool.query(statement);
  }
  await ensureColumn("resumes", "experience_years", "DECIMAL(4,1) NULL");
  await ensureColumn("candidate_match_results", "tfidf_cosine_similarity", "DECIMAL(7,5) NOT NULL DEFAULT 0");
  await migrateLegacyUsers();
  await seedInitialData();
};

const signToken = (user) =>
  jwt.sign({ id: user.id, role: user.role }, jwtSecret, { expiresIn: "12h" });

const setAuthCookie = (res, token) => {
  res.cookie("session", token, {
    httpOnly: true,
    secure: isProduction,
    sameSite: "lax",
    maxAge: 12 * 60 * 60 * 1000,
  });
};

const authenticate = async (req, res, next) => {
  const token = req.cookies.session || req.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return res.status(401).json({ error: "Please sign in to continue." });
  try {
    const payload = jwt.verify(token, jwtSecret);
    const [users] = await pool.query(
      `SELECT u.id, u.name, u.email, u.phone, u.role,
        e.id AS employeeId, e.department_id AS departmentId, e.designation,
        a.id AS applicantId
       FROM users u LEFT JOIN employees e ON e.user_id = u.id
       LEFT JOIN applicants a ON a.user_id = u.id
       WHERE u.id = ? AND u.account_status = 'ACTIVE'`,
      [payload.id],
    );
    if (!users.length) return res.status(401).json({ error: "Your session is no longer valid." });
    req.user = users[0];
    next();
  } catch (error) {
    if (error.name === "JsonWebTokenError" || error.name === "TokenExpiredError") {
      return res.status(401).json({ error: "Your session has expired. Please sign in again." });
    }
    next(error);
  }
};

const requireRoles = (...allowedRoles) => (req, res, next) => {
  if (!allowedRoles.includes(req.user.role)) return res.status(403).json({ error: "Your account cannot access this operation." });
  next();
};

const asyncRoute = (handler) => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);

const audit = async (req, action, entityType, entityId = null, details = null) => {
  await pool.query(
    "INSERT INTO audit_logs (user_id, action, entity_type, entity_id, ip_address, details) VALUES (?, ?, ?, ?, ?, ?)",
    [req.user?.id || null, action, entityType, entityId === null ? null : String(entityId), req.ip, details ? JSON.stringify(details) : null],
  );
};

const notify = async (userId, title, message, link) => {
  await pool.query("INSERT INTO notifications (user_id, title, message, link) VALUES (?, ?, ?, ?)", [userId, title, message, link]);
};

const callAi = async (endpoint, body) => {
  if (!serviceUrl) {
    const error = new Error("The AI service is not configured. Set AI_SERVICE_URL and start the FastAPI service.");
    error.status = 503;
    throw error;
  }
  let baseUrl = serviceUrl;
  if (!/^https?:\/\//i.test(baseUrl)) baseUrl = `${baseUrl.includes(".onrender.com") ? "https" : "http"}://${baseUrl}`;
  let response;
  try {
    response = await fetch(`${baseUrl}${endpoint}`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-service-key": serviceKey },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20000),
    });
  } catch (error) {
    const unavailable = new Error(error.name === "TimeoutError" ? "The AI service timed out." : "The AI service is currently unavailable.");
    unavailable.status = error.name === "TimeoutError" ? 504 : 503;
    throw unavailable;
  }
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    const failure = new Error(result?.detail || "The AI request failed.");
    failure.status = response.status >= 500 ? 502 : response.status;
    throw failure;
  }
  return result;
};

const storePrediction = async (req, modelName, entityType, entityId, input, output, explanation, confidence) => {
  const [models] = await pool.query(
    "SELECT id FROM ai_models WHERE model_name = ? ORDER BY created_at DESC LIMIT 1",
    [modelName],
  );
  await pool.query(
    "INSERT INTO ai_predictions (model_id, user_id, entity_type, entity_id, input_reference, prediction_output, explanation, confidence_score) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    [models[0]?.id || null, req.user?.id || null, entityType, entityId, JSON.stringify(input), JSON.stringify(output), explanation || null, confidence ?? null],
  );
};

const applicationSelect = `
  SELECT a.id, a.job_id AS jobId, a.applicant_id AS applicantId, a.resume_id AS resumeId,
    a.application_status AS status, a.applied_at AS appliedAt, a.updated_at AS updatedAt,
    j.job_title AS jobTitle, j.required_skills AS requiredSkills,
    u.name AS applicantName, u.email AS applicantEmail,
    (SELECT m.matching_score FROM candidate_match_results m WHERE m.application_id = a.id ORDER BY m.generated_at DESC LIMIT 1) AS matchScore
  FROM job_applications a
  JOIN job_vacancies j ON a.job_id = j.id
  JOIN applicants p ON a.applicant_id = p.id
  JOIN users u ON p.user_id = u.id`;

const api = express.Router();

api.get("/health", asyncRoute(async (_req, res) => {
  await pool.query("SELECT 1");
  res.json({ status: "ok", service: "AI-HR Nexus API" });
}));

api.post("/auth/register", asyncRoute(async (req, res) => {
  const { name, email, password, phone = null, education = null, experienceYears = 0 } = req.body || {};
  if (typeof name !== "string" || name.trim().length < 2 || name.trim().length > 120) return res.status(400).json({ error: "Name must be between 2 and 120 characters." });
  if (typeof email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 190) return res.status(400).json({ error: "Enter a valid email address." });
  if (typeof password !== "string" || password.length < 10 || password.length > 72) return res.status(400).json({ error: "Password must be between 10 and 72 characters." });
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [result] = await connection.query(
      "INSERT INTO users (name, email, phone, password_hash, role) VALUES (?, ?, ?, ?, 'APPLICANT')",
      [name.trim(), email.trim().toLowerCase(), typeof phone === "string" ? phone.slice(0, 40) : null, await hashPassword(password)],
    );
    const [profile] = await connection.query(
      "INSERT INTO applicants (user_id, education, experience_years) VALUES (?, ?, ?)",
      [result.insertId, typeof education === "string" ? education.slice(0, 255) : null, Number(experienceYears) || 0],
    );
    await connection.commit();
    const user = { id: Number(result.insertId), name: name.trim(), email: email.trim().toLowerCase(), role: "APPLICANT", applicantId: Number(profile.insertId) };
    setAuthCookie(res, signToken(user));
    res.status(201).json({ user });
  } catch (error) {
    await connection.rollback();
    if (error.code === "ER_DUP_ENTRY") return res.status(409).json({ error: "An account with this email already exists." });
    throw error;
  } finally {
    connection.release();
  }
}));

api.post("/auth/login", asyncRoute(async (req, res) => {
  const { email, password } = req.body || {};
  if (typeof email !== "string" || typeof password !== "string") return res.status(400).json({ error: "Enter your email and password." });
  const [users] = await pool.query(
    "SELECT u.id, u.name, u.email, u.phone, u.role, u.password_hash, e.id AS employeeId, a.id AS applicantId FROM users u LEFT JOIN employees e ON e.user_id = u.id LEFT JOIN applicants a ON a.user_id = u.id WHERE u.email = ? AND u.account_status = 'ACTIVE'",
    [email.trim().toLowerCase()],
  );
  if (!users.length || !(await bcrypt.compare(password, users[0].password_hash))) return res.status(401).json({ error: "Email or password is incorrect." });
  const { password_hash: _passwordHash, ...user } = users[0];
  setAuthCookie(res, signToken(user));
  res.json({ user });
}));

api.post("/auth/logout", (_req, res) => {
  res.clearCookie("session", { httpOnly: true, secure: isProduction, sameSite: "lax" });
  res.json({ ok: true });
});

api.get("/auth/me", authenticate, asyncRoute(async (req, res) => {
  const [profiles] = await pool.query(
    "SELECT e.id AS employeeId, e.department_id AS departmentId, e.designation, a.id AS applicantId FROM users u LEFT JOIN employees e ON e.user_id = u.id LEFT JOIN applicants a ON a.user_id = u.id WHERE u.id = ?",
    [req.user.id],
  );
  res.json({ user: { ...req.user, ...(profiles[0] || {}) } });
}));

api.post("/auth/refresh", authenticate, (req, res) => {
  setAuthCookie(res, signToken(req.user));
  res.json({ user: req.user });
});

api.get("/applicants/me", authenticate, requireRoles("APPLICANT"), asyncRoute(async (req, res) => {
  const [[applicant]] = await pool.query(
    "SELECT a.id AS applicantId, a.education, a.experience_years AS experienceYears, u.name, u.email, u.phone FROM applicants a JOIN users u ON u.id = a.user_id WHERE a.user_id = ?",
    [req.user.id],
  );
  if (!applicant) return res.status(404).json({ error: "Applicant profile not found." });
  res.json(applicant);
}));

api.patch("/applicants/me", authenticate, requireRoles("APPLICANT"), asyncRoute(async (req, res) => {
  const { name, phone = "", education = "", experienceYears = 0 } = req.body || {};
  const experience = Number(experienceYears);
  if (typeof name !== "string" || name.trim().length < 2 || name.trim().length > 120) return res.status(400).json({ error: "Enter a name between 2 and 120 characters." });
  if (!Number.isFinite(experience) || experience < 0 || experience > 60) return res.status(400).json({ error: "Experience must be between 0 and 60 years." });
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    await connection.query("UPDATE users SET name = ?, phone = ? WHERE id = ?", [name.trim(), String(phone).slice(0, 40), req.user.id]);
    await connection.query("UPDATE applicants SET education = ?, experience_years = ? WHERE user_id = ?", [String(education).slice(0, 255), experience, req.user.id]);
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
  await audit(req, "UPDATE", "applicant_profile", req.user.id);
  res.json({ ok: true });
}));

api.get("/organizations", authenticate, requireRoles(...hrRoles), asyncRoute(async (_req, res) => {
  const [rows] = await pool.query("SELECT id, name, industry, address, contact_email AS contactEmail, created_at AS createdAt FROM organizations ORDER BY id");
  res.json(rows);
}));

api.post("/organizations", authenticate, requireRoles(...adminRoles), asyncRoute(async (req, res) => {
  const { name, industry = "", address = "", contactEmail = "" } = req.body || {};
  if (typeof name !== "string" || name.trim().length < 2) return res.status(400).json({ error: "Organization name is required." });
  const [result] = await pool.query(
    "INSERT INTO organizations (name, industry, address, contact_email) VALUES (?, ?, ?, ?)",
    [name.trim().slice(0, 180), String(industry).slice(0, 120), String(address).slice(0, 500), String(contactEmail).slice(0, 190)],
  );
  await audit(req, "CREATE", "organization", result.insertId);
  res.status(201).json({ id: result.insertId });
}));

api.patch("/organizations/:id", authenticate, requireRoles(...adminRoles), asyncRoute(async (req, res) => {
  const { industry = "", address = "", contactEmail = "" } = req.body || {};
  const [result] = await pool.query(
    "UPDATE organizations SET industry = ?, address = ?, contact_email = ? WHERE id = ?",
    [String(industry).slice(0, 120), String(address).slice(0, 500), String(contactEmail).slice(0, 190), req.params.id],
  );
  if (!result.affectedRows) return res.status(404).json({ error: "Organization not found." });
  await audit(req, "UPDATE", "organization", req.params.id);
  res.json({ ok: true });
}));

api.get("/departments", authenticate, requireRoles(...hrRoles), asyncRoute(async (_req, res) => {
  const [rows] = await pool.query(
    "SELECT d.id, d.name, d.description, d.organization_id AS organizationId, o.name AS organizationName, COUNT(DISTINCT e.id) AS employeeCount FROM departments d JOIN organizations o ON d.organization_id = o.id LEFT JOIN employees e ON e.department_id = d.id GROUP BY d.id ORDER BY d.name",
  );
  res.json(rows);
}));

api.post("/departments", authenticate, requireRoles(...adminRoles), asyncRoute(async (req, res) => {
  const { name, description = "", organizationId } = req.body || {};
  const [organizations] = await pool.query("SELECT id FROM organizations WHERE id = ?", [organizationId]);
  if (!organizations.length || typeof name !== "string" || name.trim().length < 2) return res.status(400).json({ error: "Choose an organization and enter a department name." });
  const [result] = await pool.query(
    "INSERT INTO departments (organization_id, name, description) VALUES (?, ?, ?)",
    [organizationId, name.trim().slice(0, 120), String(description).slice(0, 500)],
  );
  await audit(req, "CREATE", "department", result.insertId);
  res.status(201).json({ id: result.insertId });
}));

api.get("/users", authenticate, requireRoles(...adminRoles), asyncRoute(async (_req, res) => {
  const [rows] = await pool.query(
    "SELECT id, name, email, phone, role, account_status AS accountStatus, created_at AS createdAt FROM users ORDER BY created_at DESC LIMIT 500",
  );
  res.json(rows);
}));

api.post("/users", authenticate, requireRoles(...adminRoles), asyncRoute(async (req, res) => {
  const { name, email, password, phone = "", role } = req.body || {};
  if (typeof name !== "string" || name.trim().length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email || "")) return res.status(400).json({ error: "Enter a valid name and email address." });
  if (typeof password !== "string" || password.length < 10 || password.length > 72) return res.status(400).json({ error: "Password must be 10–72 characters." });
  if (!roles.includes(role) || role === "SUPER_ADMIN") return res.status(400).json({ error: "Administrators can create HR manager, employee or applicant accounts." });
  const [result] = await pool.query(
    "INSERT INTO users (name, email, phone, password_hash, role) VALUES (?, ?, ?, ?, ?)",
    [name.trim(), email.trim().toLowerCase(), String(phone).slice(0, 40), await hashPassword(password), role],
  );
  if (role === "APPLICANT") await pool.query("INSERT INTO applicants (user_id) VALUES (?)", [result.insertId]);
  if (role === "EMPLOYEE") {
    const { departmentId = null, designation = "Employee" } = req.body;
    await pool.query(
      "INSERT INTO employees (user_id, department_id, employee_code, designation) VALUES (?, ?, ?, ?)",
      [result.insertId, departmentId, `EMP-${result.insertId}`, String(designation).slice(0, 120)],
    );
  }
  await audit(req, "CREATE", "user", result.insertId, { role });
  res.status(201).json({ id: result.insertId });
}));

api.patch("/users/:id/status", authenticate, requireRoles(...adminRoles), asyncRoute(async (req, res) => {
  if (!["ACTIVE", "DISABLED"].includes(req.body?.accountStatus)) return res.status(400).json({ error: "Choose ACTIVE or DISABLED." });
  if (Number(req.params.id) === Number(req.user.id)) return res.status(400).json({ error: "You cannot disable your own account." });
  const [result] = await pool.query("UPDATE users SET account_status = ? WHERE id = ?", [req.body.accountStatus, req.params.id]);
  if (!result.affectedRows) return res.status(404).json({ error: "User not found." });
  await audit(req, "UPDATE_STATUS", "user", req.params.id, { accountStatus: req.body.accountStatus });
  res.json({ ok: true });
}));

api.get("/employees", authenticate, requireRoles(...hrRoles), asyncRoute(async (_req, res) => {
  const [rows] = await pool.query(
    `SELECT e.id, e.employee_code AS employeeCode, e.designation, e.joining_date AS joiningDate,
      e.employment_status AS employmentStatus, e.department_id AS departmentId, d.name AS department,
      u.id AS userId, u.name, u.email, u.phone, u.account_status AS accountStatus
     FROM employees e JOIN users u ON e.user_id = u.id
     LEFT JOIN departments d ON e.department_id = d.id ORDER BY u.name LIMIT 1000`,
  );
  res.json(rows);
}));

api.post("/employees", authenticate, requireRoles(...hrRoles), asyncRoute(async (req, res) => {
  const { name, email, password, phone = "", departmentId = null, designation, employeeCode, joiningDate = null } = req.body || {};
  if (typeof name !== "string" || name.trim().length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email || "")) return res.status(400).json({ error: "Enter a valid employee name and email." });
  if (typeof password !== "string" || password.length < 10 || password.length > 72) return res.status(400).json({ error: "Set a temporary password of 10–72 characters." });
  if (typeof designation !== "string" || !designation.trim()) return res.status(400).json({ error: "Employee designation is required." });
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [user] = await connection.query(
      "INSERT INTO users (name, email, phone, password_hash, role) VALUES (?, ?, ?, ?, 'EMPLOYEE')",
      [name.trim(), email.trim().toLowerCase(), String(phone).slice(0, 40), await hashPassword(password)],
    );
    const code = typeof employeeCode === "string" && employeeCode.trim() ? employeeCode.trim().slice(0, 50) : `EMP-${user.insertId}`;
    const [employee] = await connection.query(
      "INSERT INTO employees (user_id, department_id, employee_code, designation, joining_date) VALUES (?, ?, ?, ?, ?)",
      [user.insertId, departmentId, code, designation.trim().slice(0, 120), joiningDate || null],
    );
    await connection.commit();
    await audit(req, "CREATE", "employee", employee.insertId);
    res.status(201).json({ id: employee.insertId });
  } catch (error) {
    await connection.rollback();
    if (error.code === "ER_DUP_ENTRY") return res.status(409).json({ error: "An account email or employee code already exists." });
    throw error;
  } finally {
    connection.release();
  }
}));

api.patch("/employees/:id", authenticate, requireRoles(...hrRoles), asyncRoute(async (req, res) => {
  const { departmentId, designation, employmentStatus, joiningDate } = req.body || {};
  const allowed = ["ACTIVE", "ON_LEAVE", "INACTIVE"];
  if (employmentStatus && !allowed.includes(employmentStatus)) return res.status(400).json({ error: "Choose a valid employment status." });
  const fields = [];
  const values = [];
  if (departmentId !== undefined) { fields.push("department_id = ?"); values.push(departmentId || null); }
  if (designation !== undefined) { fields.push("designation = ?"); values.push(String(designation).trim().slice(0, 120)); }
  if (employmentStatus !== undefined) { fields.push("employment_status = ?"); values.push(employmentStatus); }
  if (joiningDate !== undefined) { fields.push("joining_date = ?"); values.push(joiningDate || null); }
  if (!fields.length) return res.status(400).json({ error: "No employee changes were supplied." });
  values.push(req.params.id);
  const [result] = await pool.query(`UPDATE employees SET ${fields.join(", ")} WHERE id = ?`, values);
  if (!result.affectedRows) return res.status(404).json({ error: "Employee not found." });
  await audit(req, "UPDATE", "employee", req.params.id, req.body);
  res.json({ ok: true });
}));

api.get("/jobs", authenticate, requireRoles(...hrRoles, "APPLICANT"), asyncRoute(async (req, res) => {
  const where = req.user.role === "APPLICANT" ? "WHERE j.job_status = 'OPEN' AND (j.closing_date IS NULL OR j.closing_date >= CURDATE())" : "";
  const applicantCount = req.user.role === "APPLICANT" ? "" : ", (SELECT COUNT(*) FROM job_applications a WHERE a.job_id = j.id) AS applicantCount";
  const [rows] = await pool.query(
    `SELECT j.id, j.job_title AS title, j.job_description AS description, j.required_skills AS requiredSkills,
      j.minimum_experience AS minimumExperience, j.education_requirement AS educationRequirement,
      j.vacancies, j.job_status AS status, j.closing_date AS closingDate, j.created_at AS createdAt,
      j.department_id AS departmentId, d.name AS department ${applicantCount}
     FROM job_vacancies j LEFT JOIN departments d ON d.id = j.department_id ${where}
     ORDER BY j.created_at DESC LIMIT 1000`,
  );
  res.json(rows);
}));

api.post("/jobs", authenticate, requireRoles(...hrRoles), asyncRoute(async (req, res) => {
  const { title, description, requiredSkills, minimumExperience = 0, educationRequirement = "", vacancies = 1, departmentId = null, closingDate = null } = req.body || {};
  if (typeof title !== "string" || title.trim().length < 3 || typeof description !== "string" || description.trim().length < 20) return res.status(400).json({ error: "Enter a job title and a description of at least 20 characters." });
  if (typeof requiredSkills !== "string" || !requiredSkills.trim()) return res.status(400).json({ error: "List the skills required for the role." });
  const experience = Number(minimumExperience);
  if (!Number.isFinite(experience) || experience < 0 || experience > 999.9) return res.status(400).json({ error: "Minimum experience must be between 0 and 999.9 years." });
  const [result] = await pool.query(
    "INSERT INTO job_vacancies (department_id, created_by, job_title, job_description, required_skills, minimum_experience, education_requirement, vacancies, closing_date) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    [departmentId, req.user.id, title.trim().slice(0, 180), description.trim(), requiredSkills.trim().slice(0, 1200), experience, String(educationRequirement).slice(0, 255), Math.min(1000, Math.max(1, Number(vacancies) || 1)), closingDate || null],
  );
  await audit(req, "CREATE", "job_vacancy", result.insertId);
  res.status(201).json({ id: result.insertId });
}));

api.patch("/jobs/:id", authenticate, requireRoles(...hrRoles), asyncRoute(async (req, res) => {
  const status = req.body?.status;
  if (!["OPEN", "PAUSED", "CLOSED"].includes(status)) return res.status(400).json({ error: "Choose OPEN, PAUSED or CLOSED." });
  const [result] = await pool.query("UPDATE job_vacancies SET job_status = ? WHERE id = ?", [status, req.params.id]);
  if (!result.affectedRows) return res.status(404).json({ error: "Job not found." });
  await audit(req, "UPDATE_STATUS", "job_vacancy", req.params.id, { status });
  res.json({ ok: true });
}));

api.get("/resumes", authenticate, requireRoles("APPLICANT", ...hrRoles), asyncRoute(async (req, res) => {
  const own = req.user.role === "APPLICANT";
  const [rows] = await pool.query(
    `SELECT r.id, r.applicant_id AS applicantId, r.file_name AS fileName, r.mime_type AS mimeType,
       r.extracted_email AS email, r.extracted_phone AS phone, r.extracted_skills AS skills,
       r.experience_years AS experienceYears,
       r.education_details AS education, r.experience_details AS experience, r.uploaded_at AS uploadedAt,
       ${own ? "" : "u.name AS applicantName, u.email AS applicantEmail,"}
       r.extracted_text AS extractedText
     FROM resumes r JOIN applicants p ON p.id = r.applicant_id JOIN users u ON u.id = p.user_id
     ${own ? "WHERE p.user_id = ?" : ""}
     ORDER BY r.uploaded_at DESC LIMIT 500`,
    own ? [req.user.id] : [],
  );
  res.json(rows.map(({ extractedText, ...row }) => ({ ...row, skills: typeof row.skills === "string" ? JSON.parse(row.skills) : row.skills, textAvailable: Boolean(extractedText) })));
}));

api.post("/resumes/upload", authenticate, asyncRoute(async (req, res, next) => {
  if (req.user.role !== "APPLICANT") return res.status(403).json({ error: "Upload a resume from a job applicant account." });
  express.raw({ type: ["application/pdf", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"], limit: "5mb" })(req, res, async (error) => {
    if (error) return next(error);
    try {
      const data = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      if (!data.length) return res.status(400).json({ error: "Select a non-empty PDF or DOCX resume, up to 5 MB." });
      let originalFilename;
      try {
        originalFilename = decodeURIComponent(req.get("x-file-name") || "resume");
      } catch {
        return res.status(400).json({ error: "The uploaded file name is invalid." });
      }
      const filename = path.basename(originalFilename).replace(/[\u0000-\u001f]/g, "_").slice(0, 255);
      const extension = path.extname(filename).toLowerCase();
      const mimeType = extension === ".pdf" ? "application/pdf" : extension === ".docx" ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document" : "";
      if (!mimeType || !req.is(mimeType)) return res.status(415).json({ error: "Upload a valid PDF or DOCX file." });
      if ((extension === ".pdf" && data.subarray(0, 5).toString() !== "%PDF-") || (extension === ".docx" && data.subarray(0, 2).toString() !== "PK")) return res.status(400).json({ error: "The uploaded file signature does not match the selected file type." });
      const form = new FormData();
      form.append("file", new Blob([data], { type: mimeType }), filename);
      const parsed = await sendAiFile("/api/v1/resumes/parse", form);
      const [[applicant]] = await pool.query("SELECT id FROM applicants WHERE user_id = ?", [req.user.id]);
      const [result] = await pool.query(
        "INSERT INTO resumes (applicant_id, file_name, mime_type, file_data, extracted_text, extracted_email, extracted_phone, extracted_skills, experience_years, education_details, experience_details) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        [applicant.id, filename, mimeType, data, parsed.extractedText, parsed.email, parsed.phone, JSON.stringify(parsed.skills), parsed.experienceYears, parsed.education.join(", "), parsed.experienceYears === null ? "No explicit years-of-experience pattern found (verify manually)." : `${parsed.experienceYears} years (rule-based estimate)`],
      );
      await audit(req, "UPLOAD_AND_PARSE", "resume", result.insertId, { filename, parserVersion: parsed.parserVersion });
      res.status(201).json({ id: result.insertId, fileName: filename, profile: { email: parsed.email, phone: parsed.phone, skills: parsed.skills, education: parsed.education, experienceYears: parsed.experienceYears }, limitations: parsed.limitations });
    } catch (uploadError) {
      next(uploadError);
    }
  });
}));

const sendAiFile = async (endpoint, form) => {
  if (!serviceUrl) {
    const error = new Error("AI_SERVICE_URL is required for resume parsing.");
    error.status = 503;
    throw error;
  }
  let baseUrl = serviceUrl;
  if (!/^https?:\/\//i.test(baseUrl)) baseUrl = `${baseUrl.includes(".onrender.com") ? "https" : "http"}://${baseUrl}`;
  const response = await fetch(`${baseUrl}${endpoint}`, {
    method: "POST",
    headers: { "x-service-key": serviceKey },
    body: form,
    signal: AbortSignal.timeout(30000),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(result?.detail || "Resume processing failed.");
    error.status = response.status >= 500 ? 502 : response.status;
    throw error;
  }
  return result;
};

api.get("/resumes/:id/file", authenticate, requireRoles("APPLICANT", ...hrRoles), asyncRoute(async (req, res) => {
  const owns = req.user.role === "APPLICANT";
  const [rows] = await pool.query(
    `SELECT r.file_name, r.mime_type, r.file_data, p.user_id FROM resumes r JOIN applicants p ON p.id = r.applicant_id
     WHERE r.id = ? ${owns ? "AND p.user_id = ?" : ""}`,
    owns ? [req.params.id, req.user.id] : [req.params.id],
  );
  if (!rows.length) return res.status(404).json({ error: "Resume not found or access denied." });
  res.setHeader("Content-Type", rows[0].mime_type);
  res.setHeader("Content-Disposition", `attachment; filename="${rows[0].file_name.replace(/["\\\r\n]/g, "_")}"`);
  res.send(rows[0].file_data);
}));

api.get("/applications", authenticate, requireRoles("APPLICANT", ...hrRoles), asyncRoute(async (req, res) => {
  const applicant = req.user.role === "APPLICANT";
  const status = typeof req.query.status === "string" && req.query.status !== "ALL" ? req.query.status : null;
  const clauses = [];
  const values = [];
  if (applicant) { clauses.push("p.user_id = ?"); values.push(req.user.id); }
  if (status) { clauses.push("a.application_status = ?"); values.push(status); }
  const [rows] = await pool.query(
    `${applicationSelect} ${clauses.length ? `WHERE ${clauses.join(" AND ")}` : ""} ORDER BY a.applied_at DESC LIMIT 1000`,
    values,
  );
  res.json(rows);
}));

api.post("/applications", authenticate, requireRoles("APPLICANT"), asyncRoute(async (req, res) => {
  const { jobId, resumeId } = req.body || {};
  const [[applicant]] = await pool.query("SELECT id FROM applicants WHERE user_id = ?", [req.user.id]);
  if (!applicant) return res.status(400).json({ error: "Complete your applicant profile before applying." });
  const [[job]] = await pool.query("SELECT id, created_by, job_title FROM job_vacancies WHERE id = ? AND job_status = 'OPEN' AND (closing_date IS NULL OR closing_date >= CURDATE())", [jobId]);
  if (!job) return res.status(404).json({ error: "This job is no longer accepting applications." });
  const [[resume]] = await pool.query("SELECT id FROM resumes WHERE id = ? AND applicant_id = ?", [resumeId, applicant.id]);
  if (!resume) return res.status(400).json({ error: "Upload and select your own resume before applying." });
  try {
    const [result] = await pool.query("INSERT INTO job_applications (job_id, applicant_id, resume_id) VALUES (?, ?, ?)", [job.id, applicant.id, resume.id]);
    await notify(job.created_by, "New job application", `An applicant applied for ${job.job_title}.`, "/?module=recruitment");
    await audit(req, "CREATE", "job_application", result.insertId, { jobId: job.id });
    res.status(201).json({ id: result.insertId, status: "RECEIVED" });
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") return res.status(409).json({ error: "You have already applied for this job." });
    throw error;
  }
}));

api.get("/applications/:id", authenticate, requireRoles("APPLICANT", ...hrRoles), asyncRoute(async (req, res) => {
  const applicant = req.user.role === "APPLICANT";
  const [rows] = await pool.query(
    `${applicationSelect} WHERE a.id = ? ${applicant ? "AND p.user_id = ?" : ""}`,
    applicant ? [req.params.id, req.user.id] : [req.params.id],
  );
  if (!rows.length) return res.status(404).json({ error: "Application not found." });
  const [matches] = await pool.query("SELECT model_version AS modelVersion, keyword_similarity AS keywordSimilarity, tfidf_cosine_similarity AS tfidfCosineSimilarity, matching_score AS matchingScore, matching_skills AS matchingSkills, missing_skills AS missingSkills, explanation, generated_at AS generatedAt FROM candidate_match_results WHERE application_id = ? ORDER BY generated_at DESC LIMIT 1", [req.params.id]);
  res.json({ ...rows[0], match: matches[0] || null });
}));

api.post("/applications/:id/match", authenticate, requireRoles(...hrRoles), asyncRoute(async (req, res) => {
  const [[application]] = await pool.query(
    `SELECT a.id, a.resume_id AS resumeId, j.job_description AS description, j.required_skills AS requiredSkills,
      j.minimum_experience AS minimumExperience, r.experience_years AS resumeExperienceYears,
      r.extracted_text AS resumeText FROM job_applications a JOIN job_vacancies j ON j.id = a.job_id
      JOIN resumes r ON r.id = a.resume_id WHERE a.id = ?`,
    [req.params.id],
  );
  if (!application) return res.status(404).json({ error: "Application not found." });
  const output = await callAi("/api/v1/matching/match", {
    resume_text: application.resumeText,
    job_description: application.description,
    required_skills: application.requiredSkills.split(",").map((skill) => skill.trim()).filter(Boolean),
    minimum_experience: Number(application.minimumExperience),
    resume_experience_years: application.resumeExperienceYears === null ? null : Number(application.resumeExperienceYears),
  });
  const [result] = await pool.query(
    "INSERT INTO candidate_match_results (application_id, model_version, keyword_similarity, tfidf_cosine_similarity, matching_score, matching_skills, missing_skills, explanation) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    [application.id, output.modelVersion, output.keywordSimilarity, output.tfidfCosineSimilarity, output.matchingScore, JSON.stringify(output.matchingSkills), JSON.stringify(output.missingSkills), `${output.explanation} ${output.disclaimer}`],
  );
  await storePrediction(req, "Candidate Job Matcher", "job_application", application.id, { requiredSkills: application.requiredSkills }, output, output.explanation, output.matchingScore);
  await audit(req, "AI_MATCH", "job_application", application.id, { modelVersion: output.modelVersion });
  res.status(201).json({ ...output, id: result.insertId });
}));

api.patch("/applications/:id/status", authenticate, requireRoles(...hrRoles), asyncRoute(async (req, res) => {
  const { status, notes = "" } = req.body || {};
  const allowed = ["RECEIVED", "UNDER_REVIEW", "SHORTLISTED", "INTERVIEW", "OFFERED", "HIRED", "DECLINED", "WITHDRAWN"];
  if (!allowed.includes(status)) return res.status(400).json({ error: "Choose a valid application status." });
  const [result] = await pool.query(
    "UPDATE job_applications SET application_status = ?, reviewed_by = ?, reviewed_at = NOW(), reviewer_notes = ? WHERE id = ?",
    [status, req.user.id, String(notes).slice(0, 5000) || null, req.params.id],
  );
  if (!result.affectedRows) return res.status(404).json({ error: "Application not found." });
  const [[owner]] = await pool.query(
    "SELECT p.user_id, j.job_title FROM job_applications a JOIN applicants p ON p.id = a.applicant_id JOIN job_vacancies j ON j.id = a.job_id WHERE a.id = ?",
    [req.params.id],
  );
  if (owner) await notify(owner.user_id, "Application status updated", `Your application for ${owner.job_title} is now ${status.toLowerCase().replaceAll("_", " ")}.`, "/?module=applications");
  await audit(req, "HUMAN_REVIEW", "job_application", req.params.id, { status });
  res.json({ ok: true });
}));

api.post("/interviews", authenticate, requireRoles(...hrRoles), asyncRoute(async (req, res) => {
  const { applicationId, interviewDate, mode = "ONLINE", reviewerNotes = "" } = req.body || {};
  const when = new Date(interviewDate);
  if (!Number.isFinite(when.getTime()) || when <= new Date()) return res.status(400).json({ error: "Choose a future interview date and time." });
  if (!["ONLINE", "IN_PERSON", "PHONE"].includes(mode)) return res.status(400).json({ error: "Choose an online, in-person or phone interview." });
  const [[application]] = await pool.query("SELECT id, applicant_id AS applicantId FROM job_applications WHERE id = ?", [applicationId]);
  if (!application) return res.status(404).json({ error: "Application not found." });
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [result] = await connection.query(
      "INSERT INTO interviews (application_id, scheduled_by, interview_date, interview_mode, reviewer_notes) VALUES (?, ?, ?, ?, ?)",
      [application.id, req.user.id, when, mode, String(reviewerNotes).slice(0, 3000) || null],
    );
    await connection.query("UPDATE job_applications SET application_status = 'INTERVIEW', reviewed_by = ?, reviewed_at = NOW() WHERE id = ?", [req.user.id, application.id]);
    const [[owner]] = await connection.query("SELECT user_id FROM applicants WHERE id = ?", [application.applicantId]);
    await connection.query(
      "INSERT INTO notifications (user_id, title, message, link) VALUES (?, ?, ?, ?)",
      [owner.user_id, "Interview scheduled", `An interview has been scheduled for ${when.toLocaleString("en-GB")}.`, "/?module=applications"],
    );
    await connection.commit();
    await audit(req, "SCHEDULE_INTERVIEW", "interview", result.insertId);
    res.status(201).json({ id: result.insertId });
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}));

api.get("/interviews", authenticate, requireRoles("APPLICANT", ...hrRoles), asyncRoute(async (req, res) => {
  const applicant = req.user.role === "APPLICANT";
  const [rows] = await pool.query(
    `SELECT i.id, i.application_id AS applicationId, i.interview_date AS interviewDate, i.interview_mode AS mode,
      i.interview_status AS status, ${applicant ? "NULL AS notes," : "i.reviewer_notes AS notes,"} j.job_title AS jobTitle,
      ${applicant ? "" : "u.name AS applicantName,"}
      u.id AS applicantUserId
     FROM interviews i JOIN job_applications a ON i.application_id = a.id JOIN job_vacancies j ON j.id = a.job_id
     JOIN applicants p ON p.id = a.applicant_id JOIN users u ON u.id = p.user_id
     ${applicant ? "WHERE p.user_id = ?" : ""}
     ORDER BY i.interview_date DESC LIMIT 500`,
    applicant ? [req.user.id] : [],
  );
  res.json(rows);
}));

api.get("/skills", authenticate, requireRoles(...hrRoles, "EMPLOYEE"), asyncRoute(async (_req, res) => {
  const [rows] = await pool.query("SELECT id, name, category, description FROM skills ORDER BY category, name");
  res.json(rows);
}));

api.post("/skills", authenticate, requireRoles(...adminRoles), asyncRoute(async (req, res) => {
  const { name, category = "General", description = "" } = req.body || {};
  if (typeof name !== "string" || name.trim().length < 2) return res.status(400).json({ error: "Skill name is required." });
  const [result] = await pool.query("INSERT INTO skills (name, category, description) VALUES (?, ?, ?)", [name.trim().slice(0, 100), String(category).slice(0, 100), String(description).slice(0, 500)]);
  await audit(req, "CREATE", "skill", result.insertId);
  res.status(201).json({ id: result.insertId });
}));

const resolveEmployee = async (req, employeeId) => {
  const targetId = employeeId || req.user.employeeId;
  if (req.user.role === "EMPLOYEE" && Number(targetId) !== Number(req.user.employeeId)) {
    const error = new Error("Employees can only access their own learning profile.");
    error.status = 403;
    throw error;
  }
  const [[employee]] = await pool.query(
    "SELECT e.id, e.department_id AS departmentId, e.designation FROM employees e WHERE e.id = ?",
    [targetId],
  );
  if (!employee) {
    const error = new Error("Employee profile not found.");
    error.status = 404;
    throw error;
  }
  return employee;
};

api.get("/employees/:id/skills", authenticate, requireRoles(...hrRoles, "EMPLOYEE"), asyncRoute(async (req, res) => {
  const employee = await resolveEmployee(req, req.params.id);
  const [rows] = await pool.query(
    "SELECT s.id AS skillId, s.name, s.category, es.proficiency_level AS proficiency, es.assessed_at AS assessedAt FROM employee_skills es JOIN skills s ON s.id = es.skill_id WHERE es.employee_id = ? ORDER BY s.name",
    [employee.id],
  );
  res.json({ employee, skills: rows });
}));

api.post("/skill-assessments", authenticate, requireRoles(...hrRoles, "EMPLOYEE"), asyncRoute(async (req, res) => {
  const { employeeId, skillId, score, assessmentType = "SELF_ASSESSMENT" } = req.body || {};
  const employee = await resolveEmployee(req, employeeId);
  const value = Number(score);
  if (!Number.isFinite(value) || value < 1 || value > 5) return res.status(400).json({ error: "Skill proficiency must be between 1 and 5." });
  if (req.user.role === "EMPLOYEE" && !["SELF_ASSESSMENT"].includes(assessmentType)) return res.status(403).json({ error: "Employees can submit self-assessments; manager assessments require HR access." });
  const [[skill]] = await pool.query("SELECT id FROM skills WHERE id = ?", [skillId]);
  if (!skill) return res.status(404).json({ error: "Skill not found." });
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    await connection.query(
      "INSERT INTO employee_skills (employee_id, skill_id, proficiency_level) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE proficiency_level = VALUES(proficiency_level), assessed_at = NOW()",
      [employee.id, skill.id, value],
    );
    const [result] = await connection.query(
      "INSERT INTO skill_assessments (employee_id, skill_id, score, assessment_type, assessed_by) VALUES (?, ?, ?, ?, ?)",
      [employee.id, skill.id, value * 20, assessmentType.slice(0, 80), req.user.role === "EMPLOYEE" ? null : req.user.id],
    );
    await connection.commit();
    await audit(req, "SKILL_ASSESSMENT", "skill_assessment", result.insertId);
    res.status(201).json({ id: result.insertId });
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}));

const loadSkillProfile = async (employee) => {
  const [skills] = await pool.query(
    `SELECT s.name, es.proficiency_level AS proficiency
     FROM employee_skills es JOIN skills s ON s.id = es.skill_id WHERE es.employee_id = ?`,
    [employee.id],
  );
  const [requirements] = await pool.query(
    `SELECT s.name, sr.required_level AS requiredLevel FROM skill_requirements sr
     JOIN skills s ON s.id = sr.skill_id
     WHERE (sr.department_id IS NULL OR sr.department_id = ?) AND sr.designation = ?`,
    [employee.departmentId, employee.designation],
  );
  return {
    current_skills: Object.fromEntries(skills.map((item) => [item.name, Number(item.proficiency)])),
    required_skills: Object.fromEntries(requirements.map((item) => [item.name, Number(item.requiredLevel)])),
  };
};

api.post("/skills/gap-analysis", authenticate, requireRoles(...hrRoles, "EMPLOYEE"), asyncRoute(async (req, res) => {
  const employee = await resolveEmployee(req, req.body?.employeeId);
  const profile = await loadSkillProfile(employee);
  if (!Object.keys(profile.required_skills).length) return res.json({ employeeId: employee.id, gaps: [], note: "No role-specific skill requirements have been configured yet." });
  const output = await callAi("/api/v1/skills/gap", profile);
  await storePrediction(req, "Employee Skill Gap", "employee", employee.id, profile, output, output.method);
  res.json({ employeeId: employee.id, ...output });
}));

api.get("/training/courses", authenticate, requireRoles(...hrRoles, "EMPLOYEE"), asyncRoute(async (_req, res) => {
  const [rows] = await pool.query(
    `SELECT c.id, c.course_title AS title, c.course_description AS description, c.skill_id AS skillId,
      s.name AS skill, c.difficulty_level AS difficulty, c.duration_hours AS durationHours,
      c.course_url AS url, c.course_status AS status FROM training_courses c
     JOIN skills s ON s.id = c.skill_id ORDER BY c.course_title`,
  );
  res.json(rows);
}));

api.post("/training/courses", authenticate, requireRoles(...hrRoles), asyncRoute(async (req, res) => {
  const { title, description, skillId, difficulty = "BEGINNER", durationHours = 1, url = "" } = req.body || {};
  if (typeof title !== "string" || title.trim().length < 3 || typeof description !== "string" || description.trim().length < 10) return res.status(400).json({ error: "Enter a course title and description." });
  if (!["BEGINNER", "INTERMEDIATE", "ADVANCED"].includes(difficulty)) return res.status(400).json({ error: "Choose a valid difficulty level." });
  if (url && (typeof url !== "string" || !/^https:\/\//i.test(url))) return res.status(400).json({ error: "Course resources must use a secure HTTPS URL." });
  const duration = Number(durationHours);
  if (!Number.isFinite(duration) || duration < 0.5 || duration > 9999.9) return res.status(400).json({ error: "Course duration must be between 0.5 and 9,999.9 hours." });
  const [[skill]] = await pool.query("SELECT id FROM skills WHERE id = ?", [skillId]);
  if (!skill) return res.status(404).json({ error: "Associated skill not found." });
  const [result] = await pool.query(
    "INSERT INTO training_courses (course_title, course_description, skill_id, difficulty_level, duration_hours, course_url) VALUES (?, ?, ?, ?, ?, ?)",
    [title.trim().slice(0, 180), description.trim(), skillId, difficulty, duration, String(url).slice(0, 1000)],
  );
  await audit(req, "CREATE", "training_course", result.insertId);
  res.status(201).json({ id: result.insertId });
}));

api.post("/training/recommendations", authenticate, requireRoles(...hrRoles, "EMPLOYEE"), asyncRoute(async (req, res) => {
  const employee = await resolveEmployee(req, req.body?.employeeId);
  const profile = await loadSkillProfile(employee);
  if (!Object.keys(profile.required_skills).length) return res.json({ recommendations: [], note: "No role-specific skill requirements have been configured." });
  const [[userId]] = await pool.query("SELECT user_id AS id FROM employees WHERE id = ?", [employee.id]);
  const [courses] = await pool.query(
    `SELECT c.id, c.course_title AS title, c.course_description AS description, s.name AS skill,
      c.difficulty_level AS difficulty, c.duration_hours AS duration_hours, c.course_url AS url
     FROM training_courses c JOIN skills s ON c.skill_id = s.id WHERE c.course_status = 'ACTIVE'`,
  );
  const [completed] = await pool.query(
    "SELECT course_id AS id FROM employee_training WHERE employee_id = ? AND completion_status = 'COMPLETED'",
    [employee.id],
  );
  const output = await callAi("/api/v1/training/recommendations", {
    ...profile,
    courses: courses.map((course) => ({ ...course, duration_hours: Number(course.duration_hours), durationHours: Number(course.duration_hours) })).map(({ duration_hours, ...course }) => course),
    completed_course_ids: completed.map((item) => item.id),
  });
  for (const item of output.recommendations) {
    await pool.query(
      "INSERT INTO learning_recommendations (employee_id, course_id, recommendation_score, recommendation_reason, model_version) VALUES (?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE recommendation_score = VALUES(recommendation_score), recommendation_reason = VALUES(recommendation_reason), model_version = VALUES(model_version)",
      [employee.id, item.course.id, item.score, item.reason, output.modelVersion],
    );
  }
  await storePrediction(req, "Learning Recommendation", "employee", employee.id, { employeeId: employee.id }, output, output.method);
  res.json({ employeeId: employee.id, ...output });
}));

api.post("/training/enroll", authenticate, requireRoles(...hrRoles, "EMPLOYEE"), asyncRoute(async (req, res) => {
  const employee = await resolveEmployee(req, req.body?.employeeId);
  const [[course]] = await pool.query("SELECT id FROM training_courses WHERE id = ? AND course_status = 'ACTIVE'", [req.body?.courseId]);
  if (!course) return res.status(404).json({ error: "Active training course not found." });
  try {
    const [result] = await pool.query("INSERT INTO employee_training (employee_id, course_id) VALUES (?, ?)", [employee.id, course.id]);
    await audit(req, "ENROLL", "employee_training", result.insertId);
    res.status(201).json({ id: result.insertId });
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") return res.status(409).json({ error: "The employee is already enrolled in this course." });
    throw error;
  }
}));

api.get("/training/enrollments", authenticate, requireRoles(...hrRoles, "EMPLOYEE"), asyncRoute(async (req, res) => {
  const employee = req.user.role === "EMPLOYEE" ? await resolveEmployee(req, req.user.employeeId) : req.query.employeeId ? await resolveEmployee(req, req.query.employeeId) : null;
  const [rows] = await pool.query(
    `SELECT et.id, et.employee_id AS employeeId, et.course_id AS courseId, et.enrollment_date AS enrollmentDate,
      et.completion_date AS completionDate, et.progress_percentage AS progressPercentage,
      et.completion_status AS status, c.course_title AS courseTitle, c.course_description AS description,
      c.course_url AS url, s.name AS skill, u.name AS employeeName
     FROM employee_training et JOIN training_courses c ON c.id = et.course_id
     JOIN skills s ON s.id = c.skill_id JOIN employees e ON e.id = et.employee_id
     JOIN users u ON u.id = e.user_id ${employee ? "WHERE et.employee_id = ?" : ""}
     ORDER BY et.enrollment_date DESC`,
    employee ? [employee.id] : [],
  );
  res.json(rows);
}));

api.patch("/training/enrollments/:id", authenticate, requireRoles(...hrRoles, "EMPLOYEE"), asyncRoute(async (req, res) => {
  const progress = Number(req.body?.progressPercentage);
  if (!Number.isInteger(progress) || progress < 0 || progress > 100) return res.status(400).json({ error: "Progress must be a whole number between 0 and 100." });
  const [[enrollment]] = await pool.query("SELECT id, employee_id AS employeeId FROM employee_training WHERE id = ?", [req.params.id]);
  if (!enrollment) return res.status(404).json({ error: "Training enrollment not found." });
  if (req.user.role === "EMPLOYEE") await resolveEmployee(req, enrollment.employeeId);
  const status = progress === 100 ? "COMPLETED" : progress > 0 ? "IN_PROGRESS" : "ENROLLED";
  await pool.query("UPDATE employee_training SET progress_percentage = ?, completion_status = ?, completion_date = ? WHERE id = ?", [progress, status, progress === 100 ? new Date() : null, enrollment.id]);
  await audit(req, "UPDATE_PROGRESS", "employee_training", enrollment.id, { progressPercentage: progress });
  res.json({ ok: true, status });
}));

api.post("/feedback", authenticate, requireRoles(...hrRoles, "EMPLOYEE"), asyncRoute(async (req, res) => {
  const { category, text, anonymous = false, departmentId = null } = req.body || {};
  if (typeof category !== "string" || category.trim().length < 2 || typeof text !== "string" || text.trim().length < 10 || text.length > 5000) return res.status(400).json({ error: "Provide a category and feedback between 10 and 5,000 characters." });
  let employee = null;
  let targetDepartment = departmentId;
  if (req.user.role === "EMPLOYEE") {
    employee = await resolveEmployee(req, req.user.employeeId);
    targetDepartment = employee.departmentId;
  } else if (req.body.employeeId) {
    employee = await resolveEmployee(req, req.body.employeeId);
    targetDepartment = employee.departmentId;
  }
  if (!targetDepartment) return res.status(400).json({ error: "Select a department for aggregate feedback reporting." });
  const [departments] = await pool.query("SELECT id FROM departments WHERE id = ?", [targetDepartment]);
  if (!departments.length) return res.status(404).json({ error: "Department not found." });
  const [result] = await pool.query(
    "INSERT INTO feedback (employee_id, department_id, feedback_category, feedback_text, anonymous_flag) VALUES (?, ?, ?, ?, ?)",
    [anonymous ? null : employee?.id || null, targetDepartment, category.trim().slice(0, 100), text.trim(), Boolean(anonymous)],
  );
  await audit(req, "CREATE", "feedback", result.insertId, { anonymous: Boolean(anonymous) });
  res.status(201).json({ id: result.insertId, anonymous: Boolean(anonymous) });
}));

api.get("/feedback", authenticate, requireRoles(...hrRoles), asyncRoute(async (_req, res) => {
  const [rows] = await pool.query(
    `SELECT f.id, f.department_id AS departmentId, d.name AS department, f.feedback_category AS category,
      f.feedback_text AS text, f.anonymous_flag AS anonymous, f.submitted_at AS submittedAt,
      s.sentiment_label AS sentiment, s.confidence_score AS confidence, s.model_version AS modelVersion
     FROM feedback f JOIN departments d ON d.id = f.department_id
     LEFT JOIN sentiment_results s ON s.feedback_id = f.id ORDER BY f.submitted_at DESC LIMIT 1000`,
  );
  res.json(rows);
}));

api.post("/feedback/:id/analyze", authenticate, requireRoles(...hrRoles), asyncRoute(async (req, res) => {
  const [[item]] = await pool.query("SELECT id, feedback_text AS text FROM feedback WHERE id = ?", [req.params.id]);
  if (!item) return res.status(404).json({ error: "Feedback record not found." });
  const output = await callAi("/api/v1/sentiment/analyze", { text: item.text });
  await pool.query(
    "INSERT INTO sentiment_results (feedback_id, sentiment_label, sentiment_score, confidence_score, model_version) VALUES (?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE sentiment_label = VALUES(sentiment_label), sentiment_score = VALUES(sentiment_score), confidence_score = VALUES(confidence_score), model_version = VALUES(model_version), analyzed_at = NOW()",
    [item.id, output.label, output.label === "POSITIVE" ? output.confidence ?? 0 : output.label === "NEGATIVE" ? -(output.confidence ?? 0) : 0, output.confidence ?? 0, output.modelVersion],
  );
  await storePrediction(req, "Employee Feedback Sentiment", "feedback", item.id, { feedbackId: item.id }, output, output.disclaimer, output.confidence);
  await audit(req, "AI_SENTIMENT_ANALYSIS", "feedback", item.id, { modelVersion: output.modelVersion });
  res.json(output);
}));

api.get("/analytics/sentiment", authenticate, requireRoles(...hrRoles), asyncRoute(async (_req, res) => {
  const [rows] = await pool.query(
    `SELECT d.id AS departmentId, d.name AS department, s.sentiment_label AS sentiment, COUNT(*) AS count
     FROM sentiment_results s JOIN feedback f ON f.id = s.feedback_id JOIN departments d ON d.id = f.department_id
     GROUP BY d.id, d.name, s.sentiment_label HAVING COUNT(*) >= 5 ORDER BY d.name`,
  );
  res.json({ departments: rows, privacyThreshold: 5, disclaimer: "Only aggregates with at least five analyzed feedback records are shown. Language sentiment is not a diagnosis or verified employee attitude." });
}));

api.get("/issues", authenticate, requireRoles(...hrRoles, "EMPLOYEE"), asyncRoute(async (req, res) => {
  const employee = req.user.role === "EMPLOYEE";
  const [rows] = await pool.query(
    `SELECT i.id, i.department_id AS departmentId, d.name AS department, i.issue_category AS category,
       i.issue_description AS description, i.issue_status AS status, i.created_at AS createdAt,
       i.resolved_at AS resolvedAt ${employee ? "" : ", u.name AS employeeName"}
     FROM workplace_issues i JOIN departments d ON d.id = i.department_id JOIN employees e ON e.id = i.employee_id
     JOIN users u ON u.id = e.user_id ${employee ? "WHERE e.user_id = ?" : ""}
     ORDER BY i.created_at DESC LIMIT 1000`,
    employee ? [req.user.id] : [],
  );
  res.json(rows);
}));

api.post("/issues", authenticate, requireRoles("EMPLOYEE", ...hrRoles), asyncRoute(async (req, res) => {
  const { category, description, employeeId } = req.body || {};
  if (typeof category !== "string" || category.trim().length < 2 || typeof description !== "string" || description.trim().length < 15) return res.status(400).json({ error: "Provide a category and a description of at least 15 characters." });
  const employee = await resolveEmployee(req, req.user.role === "EMPLOYEE" ? req.user.employeeId : employeeId);
  const [result] = await pool.query(
    "INSERT INTO workplace_issues (employee_id, department_id, issue_category, issue_description) VALUES (?, ?, ?, ?)",
    [employee.id, employee.departmentId, category.trim().slice(0, 100), description.trim().slice(0, 5000)],
  );
  await audit(req, "CREATE", "workplace_issue", result.insertId);
  res.status(201).json({ id: result.insertId });
}));

api.patch("/issues/:id/status", authenticate, requireRoles(...hrRoles), asyncRoute(async (req, res) => {
  const { status } = req.body || {};
  if (!["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"].includes(status)) return res.status(400).json({ error: "Choose a valid workplace-issue status." });
  const [result] = await pool.query(
    "UPDATE workplace_issues SET issue_status = ?, resolved_at = ? WHERE id = ?",
    [status, ["RESOLVED", "CLOSED"].includes(status) ? new Date() : null, req.params.id],
  );
  if (!result.affectedRows) return res.status(404).json({ error: "Workplace issue not found." });
  await audit(req, "UPDATE_STATUS", "workplace_issue", req.params.id, { status });
  res.json({ ok: true });
}));

api.get("/surveys", authenticate, requireRoles(...hrRoles, "EMPLOYEE"), asyncRoute(async (req, res) => {
  const [rows] = await pool.query(
    `SELECT s.id, s.title, s.description, s.start_date AS startDate, s.end_date AS endDate,
      s.status, u.name AS createdBy, COUNT(r.id) AS responseCount
     FROM surveys s JOIN users u ON u.id = s.created_by LEFT JOIN survey_responses r ON r.survey_id = s.id
     GROUP BY s.id ORDER BY s.start_date DESC`,
  );
  res.json(rows);
}));

api.post("/surveys", authenticate, requireRoles(...hrRoles), asyncRoute(async (req, res) => {
  const { title, description = "", startDate, endDate, status = "DRAFT" } = req.body || {};
  if (typeof title !== "string" || title.trim().length < 3 || !startDate || !endDate || endDate < startDate) return res.status(400).json({ error: "Survey needs a title and valid start/end dates." });
  if (!["DRAFT", "OPEN", "CLOSED"].includes(status)) return res.status(400).json({ error: "Choose DRAFT, OPEN or CLOSED." });
  const [result] = await pool.query(
    "INSERT INTO surveys (title, description, start_date, end_date, status, created_by) VALUES (?, ?, ?, ?, ?, ?)",
    [title.trim().slice(0, 180), String(description).slice(0, 5000), startDate, endDate, status, req.user.id],
  );
  await audit(req, "CREATE", "survey", result.insertId);
  res.status(201).json({ id: result.insertId });
}));

api.post("/surveys/:id/responses", authenticate, requireRoles("EMPLOYEE"), asyncRoute(async (req, res) => {
  const [[survey]] = await pool.query("SELECT id FROM surveys WHERE id = ? AND status = 'OPEN' AND CURDATE() BETWEEN start_date AND end_date", [req.params.id]);
  if (!survey) return res.status(404).json({ error: "Survey is not open for responses." });
  const { responses, anonymous = false } = req.body || {};
  if (!Array.isArray(responses) || responses.length < 1 || responses.length > 50) return res.status(400).json({ error: "Submit between 1 and 50 survey responses." });
  const employee = await resolveEmployee(req, req.user.employeeId);
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    for (const response of responses) {
      if (typeof response.questionKey !== "string" || typeof response.value !== "string" || response.value.length > 2000) throw Object.assign(new Error("Each response needs a question key and a value under 2,000 characters."), { status: 400 });
      await connection.query(
        "INSERT INTO survey_responses (survey_id, employee_id, question_key, response_value) VALUES (?, ?, ?, ?)",
        [survey.id, anonymous ? null : employee.id, response.questionKey.slice(0, 100), response.value],
      );
    }
    await connection.commit();
    await audit(req, "SUBMIT", "survey", survey.id, { anonymous: Boolean(anonymous) });
    res.status(201).json({ ok: true });
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}));

api.get("/workforce/records", authenticate, requireRoles(...hrRoles), asyncRoute(async (_req, res) => {
  const [rows] = await pool.query(
    "SELECT r.id, r.department_id AS departmentId, d.name AS department, r.reporting_period AS reportingPeriod, r.employee_count AS employeeCount, r.required_count AS requiredCount, r.created_at AS createdAt FROM workforce_records r JOIN departments d ON d.id = r.department_id ORDER BY r.reporting_period DESC, d.name",
  );
  res.json(rows);
}));

api.post("/workforce/records", authenticate, requireRoles(...hrRoles), asyncRoute(async (req, res) => {
  const { departmentId, reportingPeriod, employeeCount, requiredCount } = req.body || {};
  const date = new Date(reportingPeriod);
  const current = Number(employeeCount);
  const required = Number(requiredCount);
  if (!departmentId || !Number.isFinite(date.getTime()) || !Number.isInteger(current) || current < 0 || current > 2147483647 || !Number.isInteger(required) || required < 0 || required > 2147483647) return res.status(400).json({ error: "Choose a department, reporting date and headcount values between 0 and 2,147,483,647." });
  const [result] = await pool.query(
    "INSERT INTO workforce_records (department_id, reporting_period, employee_count, required_count, created_by) VALUES (?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE employee_count = VALUES(employee_count), required_count = VALUES(required_count), created_by = VALUES(created_by)",
    [departmentId, reportingPeriod, current, required, req.user.id],
  );
  await audit(req, "UPSERT", "workforce_record", result.insertId || null);
  res.status(201).json({ ok: true });
}));

api.post("/workforce/forecast", authenticate, requireRoles(...hrRoles), asyncRoute(async (req, res) => {
  const { departmentId, forecastPeriod } = req.body || {};
  const [[department]] = await pool.query("SELECT id, name FROM departments WHERE id = ?", [departmentId]);
  if (!department) return res.status(404).json({ error: "Department not found." });
  const [rows] = await pool.query(
    "SELECT reporting_period AS period, employee_count AS employeeCount, required_count AS requiredCount FROM workforce_records WHERE department_id = ? ORDER BY reporting_period",
    [department.id],
  );
  const output = await callAi("/api/v1/workforce/forecast", {
    department: department.name,
    records: rows.map((row) => ({ period: new Date(row.period).toISOString().slice(0, 10), employee_count: Number(row.employeeCount), required_count: Number(row.requiredCount) })),
    forecast_period: forecastPeriod,
  });
  const [result] = await pool.query(
    "INSERT INTO workforce_forecasts (department_id, forecast_period, predicted_employee_count, lower_confidence_bound, upper_confidence_bound, model_version, metrics) VALUES (?, ?, ?, ?, ?, ?, ?)",
    [department.id, output.forecastPeriod, output.predictedEmployeeCount, output.lowerConfidenceBound, output.upperConfidenceBound, output.modelVersion, JSON.stringify({ selectedModel: output.selectedModel, candidates: output.candidateModels, backtestMae: output.backtestMae, trainingRecords: output.trainingRecords })],
  );
  await storePrediction(req, "Workforce Forecast", "department", department.id, { forecastPeriod }, output, output.limitations);
  await audit(req, "AI_FORECAST", "workforce_forecast", result.insertId, { modelVersion: output.modelVersion });
  res.status(201).json({ id: result.insertId, ...output });
}));

api.get("/workforce/forecasts", authenticate, requireRoles(...hrRoles), asyncRoute(async (_req, res) => {
  const [rows] = await pool.query(
    "SELECT f.id, f.department_id AS departmentId, d.name AS department, f.forecast_period AS forecastPeriod, f.predicted_employee_count AS predictedEmployeeCount, f.lower_confidence_bound AS lowerConfidenceBound, f.upper_confidence_bound AS upperConfidenceBound, f.model_version AS modelVersion, f.metrics, f.generated_at AS generatedAt FROM workforce_forecasts f JOIN departments d ON d.id = f.department_id ORDER BY f.generated_at DESC LIMIT 500",
  );
  res.json(rows);
}));

api.get("/ai/models", authenticate, requireRoles(...hrRoles), asyncRoute(async (_req, res) => {
  const [rows] = await pool.query(
    "SELECT id, model_name AS name, model_type AS type, algorithm, model_version AS version, training_dataset AS trainingDataset, evaluation_metrics AS evaluationMetrics, model_status AS status, created_at AS createdAt FROM ai_models ORDER BY model_name, created_at DESC",
  );
  res.json(rows);
}));

api.get("/ai/predictions", authenticate, requireRoles(...hrRoles), asyncRoute(async (req, res) => {
  const [rows] = await pool.query(
    "SELECT p.id, p.entity_type AS entityType, p.entity_id AS entityId, p.prediction_output AS output, p.explanation, p.confidence_score AS confidence, p.created_at AS createdAt, m.model_name AS model, m.model_version AS modelVersion, u.name AS requestedBy FROM ai_predictions p LEFT JOIN ai_models m ON m.id = p.model_id LEFT JOIN users u ON u.id = p.user_id ORDER BY p.created_at DESC LIMIT 500",
  );
  await audit(req, "VIEW", "ai_predictions");
  res.json(rows);
}));

api.get("/ai/experiments", authenticate, requireRoles(...hrRoles), asyncRoute(async (_req, res) => {
  const [rows] = await pool.query(
    "SELECT e.id, e.experiment_name AS name, e.dataset_version AS datasetVersion, e.algorithm, e.parameters, e.accuracy, e.precision_score AS precisionScore, e.recall_score AS recallScore, e.f1_score AS f1Score, e.additional_metrics AS metrics, e.experiment_date AS createdAt, m.model_name AS model FROM model_experiments e LEFT JOIN ai_models m ON m.id = e.model_id ORDER BY e.experiment_date DESC LIMIT 500",
  );
  res.json(rows);
}));

api.post("/ai/experiments/sentiment", authenticate, requireRoles(...hrRoles), asyncRoute(async (req, res) => {
  const { records, testSize = 0.25, datasetVersion = "uploaded-v1" } = req.body || {};
  if (!Array.isArray(records) || records.length < 12 || records.length > 10000) return res.status(400).json({ error: "Provide 12–10,000 labeled text rows to compare sentiment models." });
  const report = await callAi("/api/v1/research/sentiment-experiments", {
    records: records.map((row) => ({ text: row.text, label: row.label })),
    test_size: Number(testSize),
  });
  const [[model]] = await pool.query("SELECT id FROM ai_models WHERE model_name = 'Employee Feedback Sentiment' ORDER BY created_at DESC LIMIT 1");
  const experiments = [];
  for (const [algorithm, metrics] of Object.entries(report.metrics)) {
    const [result] = await pool.query(
      "INSERT INTO model_experiments (model_id, experiment_name, dataset_version, algorithm, parameters, accuracy, precision_score, recall_score, f1_score, additional_metrics) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      [model?.id || null, "Feedback sentiment algorithm comparison", String(datasetVersion).slice(0, 120), algorithm, JSON.stringify({ testSize, randomState: report.randomState }), metrics.accuracy, metrics.precisionMacro, metrics.recallMacro, metrics.f1Macro, JSON.stringify({ confusionMatrix: metrics.confusionMatrix, labelOrder: metrics.labelOrder, holdoutRows: metrics.holdoutRows })],
    );
    experiments.push({ id: result.insertId, algorithm, ...metrics });
  }
  await audit(req, "RUN_EXPERIMENT", "sentiment_models", null, { datasetVersion, rowCount: report.datasetRows });
  res.status(201).json({ ...report, experiments });
}));

api.post("/ai/fairness-audit", authenticate, requireRoles(...adminRoles), asyncRoute(async (req, res) => {
  const output = await callAi("/api/v1/governance/fairness-audit", { groups: req.body?.groups });
  const modelId = req.body?.modelId || null;
  const [result] = await pool.query(
    "INSERT INTO fairness_audits (model_id, audit_name, evaluation_method, group_metrics, findings, recommendations) VALUES (?, ?, ?, ?, ?, ?)",
    [modelId, String(req.body?.name || "Fairness metric comparison").slice(0, 180), "Selection rate and true/false positive rates across user-supplied audit groups", JSON.stringify(output), output.auditNotice, String(req.body?.recommendations || "").slice(0, 3000) || null],
  );
  await audit(req, "FAIRNESS_AUDIT", "fairness_audit", result.insertId);
  res.status(201).json({ id: result.insertId, ...output });
}));

api.get("/ai/fairness-audits", authenticate, requireRoles(...adminRoles), asyncRoute(async (_req, res) => {
  const [rows] = await pool.query(
    "SELECT f.id, f.audit_name AS name, f.evaluation_method AS method, f.group_metrics AS metrics, f.findings, f.recommendations, f.created_at AS createdAt, m.model_name AS model FROM fairness_audits f LEFT JOIN ai_models m ON m.id = f.model_id ORDER BY f.created_at DESC",
  );
  res.json(rows);
}));

api.post("/ai/predictions/:id/review", authenticate, requireRoles(...hrRoles), asyncRoute(async (req, res) => {
  const { status, comments = "" } = req.body || {};
  if (!["AGREED", "OVERRIDDEN", "NEEDS_INVESTIGATION"].includes(status)) return res.status(400).json({ error: "Choose a review decision." });
  const [[prediction]] = await pool.query("SELECT id FROM ai_predictions WHERE id = ?", [req.params.id]);
  if (!prediction) return res.status(404).json({ error: "AI prediction not found." });
  const [result] = await pool.query(
    "INSERT INTO human_reviews (prediction_id, reviewer_id, review_status, reviewer_comments) VALUES (?, ?, ?, ?)",
    [prediction.id, req.user.id, status, String(comments).slice(0, 3000) || null],
  );
  await audit(req, "HUMAN_AI_REVIEW", "human_review", result.insertId, { status });
  res.status(201).json({ id: result.insertId });
}));

api.get("/analytics/dashboard", authenticate, asyncRoute(async (req, res) => {
  if (req.user.role === "APPLICANT") {
    const [[applicationStats]] = await pool.query(
      "SELECT COUNT(*) AS applications, SUM(application_status = 'INTERVIEW') AS interviews FROM job_applications a JOIN applicants p ON p.id = a.applicant_id WHERE p.user_id = ?",
      [req.user.id],
    );
    const [[openJobs]] = await pool.query("SELECT COUNT(*) AS total FROM job_vacancies WHERE job_status = 'OPEN' AND (closing_date IS NULL OR closing_date >= CURDATE())");
    res.json({ role: req.user.role, applications: applicationStats, openJobs: openJobs.total });
    return;
  }
  if (req.user.role === "EMPLOYEE") {
    const employee = await resolveEmployee(req, req.user.employeeId);
    const [[learning]] = await pool.query(
      "SELECT COUNT(*) AS assignedCourses, SUM(completion_status = 'COMPLETED') AS completedCourses, ROUND(AVG(progress_percentage)) AS averageProgress FROM employee_training WHERE employee_id = ?",
      [employee.id],
    );
    const [[skills]] = await pool.query("SELECT COUNT(*) AS totalSkills, ROUND(AVG(proficiency_level), 1) AS averageProficiency FROM employee_skills WHERE employee_id = ?", [employee.id]);
    res.json({ role: req.user.role, employee, learning, skills });
    return;
  }
  const [[employees]] = await pool.query("SELECT COUNT(*) AS total, SUM(employment_status = 'ACTIVE') AS active FROM employees");
  const [[recruitment]] = await pool.query(
    "SELECT SUM(job_status = 'OPEN') AS openRoles, (SELECT COUNT(*) FROM job_applications) AS applicants, SUM(job_status = 'CLOSED') AS closedRoles FROM job_vacancies",
  );
  const [[applications]] = await pool.query(
    "SELECT COUNT(*) AS total, SUM(application_status = 'RECEIVED') AS newApplications, SUM(application_status IN ('SHORTLISTED','INTERVIEW')) AS inPipeline FROM job_applications",
  );
  const [[learning]] = await pool.query("SELECT COUNT(*) AS enrollments, SUM(completion_status = 'COMPLETED') AS completions FROM employee_training");
  const [departmentCounts] = await pool.query(
    "SELECT d.id, d.name, COUNT(e.id) AS employees FROM departments d LEFT JOIN employees e ON e.department_id = d.id AND e.employment_status = 'ACTIVE' GROUP BY d.id ORDER BY d.name",
  );
  const [periodCounts] = await pool.query(
    "SELECT DATE_FORMAT(reporting_period,'%Y-%m') AS period, SUM(employee_count) AS employees, SUM(required_count) AS required FROM workforce_records GROUP BY period ORDER BY period LIMIT 12",
  );
  res.json({ role: req.user.role, employees, recruitment, applications, learning, departments: departmentCounts, workforceTrend: periodCounts });
}));

api.get("/analytics/sentiment", authenticate, requireRoles(...hrRoles), asyncRoute(async (_req, res) => {
  const [rows] = await pool.query(
    `SELECT d.name AS department, s.sentiment_label AS sentiment, COUNT(*) AS count
     FROM sentiment_results s JOIN feedback f ON f.id = s.feedback_id JOIN departments d ON d.id = f.department_id
     GROUP BY d.name, s.sentiment_label HAVING COUNT(*) >= 5 ORDER BY d.name`,
  );
  res.json({ departments: rows, privacyThreshold: 5, disclaimer: "Only aggregates with at least five analyzed feedback records are shown. Language sentiment is not a diagnosis or verified employee attitude." });
}));

api.get("/policies", authenticate, requireRoles(...hrRoles, "EMPLOYEE"), asyncRoute(async (_req, res) => {
  const [rows] = await pool.query("SELECT p.id, p.title, p.category, p.document_url AS url, p.uploaded_at AS uploadedAt, u.name AS uploadedBy FROM policy_documents p JOIN users u ON u.id = p.uploaded_by ORDER BY p.uploaded_at DESC");
  res.json(rows);
}));

api.post("/policies", authenticate, requireRoles(...hrRoles), asyncRoute(async (req, res) => {
  const { title, category, url } = req.body || {};
  if (typeof title !== "string" || title.trim().length < 3 || typeof category !== "string" || !/^https:\/\//i.test(url || "")) return res.status(400).json({ error: "Provide a policy title, category and secure HTTPS document URL." });
  const [result] = await pool.query("INSERT INTO policy_documents (title, category, document_url, uploaded_by) VALUES (?, ?, ?, ?)", [title.trim().slice(0, 180), category.trim().slice(0, 100), url.slice(0, 1000), req.user.id]);
  await audit(req, "CREATE", "policy_document", result.insertId);
  res.status(201).json({ id: result.insertId });
}));

api.get("/notifications", authenticate, asyncRoute(async (req, res) => {
  const [rows] = await pool.query(
    "SELECT id, title, message, link, read_at AS readAt, created_at AS createdAt FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 100",
    [req.user.id],
  );
  res.json(rows);
}));

api.patch("/notifications/:id/read", authenticate, asyncRoute(async (req, res) => {
  const [result] = await pool.query("UPDATE notifications SET read_at = NOW() WHERE id = ? AND user_id = ?", [req.params.id, req.user.id]);
  if (!result.affectedRows) return res.status(404).json({ error: "Notification not found." });
  res.json({ ok: true });
}));

api.get("/audit-logs", authenticate, requireRoles(...adminRoles), asyncRoute(async (_req, res) => {
  const [rows] = await pool.query(
    "SELECT l.id, l.action, l.entity_type AS entityType, l.entity_id AS entityId, l.ip_address AS ipAddress, l.details, l.created_at AS createdAt, u.name AS actor FROM audit_logs l LEFT JOIN users u ON u.id = l.user_id ORDER BY l.created_at DESC LIMIT 1000",
  );
  res.json(rows);
}));

api.get("/reports/workforce.csv", authenticate, requireRoles(...hrRoles), asyncRoute(async (_req, res) => {
  const [rows] = await pool.query(
    "SELECT d.name AS department, r.reporting_period AS reportingPeriod, r.employee_count AS employeeCount, r.required_count AS requiredCount FROM workforce_records r JOIN departments d ON d.id = r.department_id ORDER BY r.reporting_period, d.name",
  );
  const quote = (value) => `"${String(value ?? "").replaceAll('"', '""')}"`;
  const csv = [["Department", "Reporting period", "Employees", "Required"], ...rows.map((row) => [row.department, new Date(row.reportingPeriod).toISOString().slice(0, 10), row.employeeCount, row.requiredCount])].map((line) => line.map(quote).join(",")).join("\r\n");
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="ai-hr-nexus-workforce.csv"');
  res.send(`\uFEFF${csv}`);
}));

api.get("/dashboard", authenticate, requireRoles(...hrRoles), asyncRoute(async (req, res) => {
  const [[employees]] = await pool.query("SELECT COUNT(*) AS totalEmployees FROM employees WHERE employment_status = 'ACTIVE'");
  const [[departments]] = await pool.query("SELECT COUNT(*) AS totalDepartments FROM departments");
  const [[jobs]] = await pool.query("SELECT COUNT(*) AS openJobs FROM job_vacancies WHERE job_status = 'OPEN'");
  const [[applications]] = await pool.query("SELECT COUNT(*) AS applications FROM job_applications");
  const [[training]] = await pool.query("SELECT COUNT(*) AS trainingEnrollments FROM employee_training");
  const [counts] = await pool.query("SELECT role, COUNT(*) AS count FROM users WHERE account_status = 'ACTIVE' GROUP BY role");
  res.json({ user: req.user, statistics: { ...employees, ...departments, ...jobs, ...applications, ...training, users: Object.fromEntries(counts.map((row) => [row.role, row.count])) } });
}));

app.use("/api/v1", api);
const clientDirectory = path.join(__dirname, "..", "client", "dist");
app.use(express.static(clientDirectory, { maxAge: isProduction ? "1h" : 0 }));
app.get("*", (req, res, next) => {
  if (req.path.startsWith("/api/")) return res.status(404).json({ error: "API route not found." });
  res.sendFile(path.join(clientDirectory, "index.html"), (error) => error && next(error));
});

app.use((error, _req, res, _next) => {
  if (res.headersSent) return;
  if (error.type === "entity.too.large" || error.status === 413) return res.status(413).json({ error: "Request exceeds the permitted file or body size." });
  if (error.code === "ER_DUP_ENTRY") return res.status(409).json({ error: "A record with the same unique value already exists." });
  if (error.code === "ER_NO_REFERENCED_ROW_2") return res.status(400).json({ error: "A selected organization, department, employee or course no longer exists." });
  console.error(error);
  res.status(error.status || 500).json({ error: error.status ? error.message : "The request could not be completed. Check the service logs and try again." });
});

const start = async () => {
  await initializeDatabase();
  app.listen(port, "0.0.0.0", () => console.log(`AI-HR Nexus API listening on ${port}`));
};

if (require.main === module) {
  start().catch((error) => {
    console.error("AI-HR Nexus startup failed:", error);
    process.exit(1);
  });
}

module.exports = { app, pool, initializeDatabase };
