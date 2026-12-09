# AI-HR Nexus

**AI-HR Nexus is a final-year project prototype for responsible HR management and AI-assisted recruitment.** It is a working role-based application, not a public marketing website. The interface uses a white, navy, gold and restrained red palette and adapts to mobile screens.

## What the project does

- **Recruitment:** HR creates vacancies and reviews applications. Applicants register, maintain a profile, upload a PDF/DOCX resume, inspect extracted details and apply. HR can schedule interviews, update application status and view candidate-to-role evidence. Similarity scores are advisory, not hiring decisions.
- **Employee management:** Super administrators and HR managers maintain employee profiles, departments, accounts and access roles.
- **Learning and skills:** Employees can record self-assessments, view skill expectations, receive explainable course recommendations, enroll and track progress. HR can review a selected employee and record manager assessments.
- **Employee experience:** Employees can submit feedback anonymously or by name, respond to open surveys and report workplace issues. Authorized HR users can read comments and request language-only sentiment analysis. Anonymous removes the account link; it cannot remove identifying details a person includes in their comment.
- **Workforce planning:** HR records dated headcount and requirements, compares a chronological linear-regression forecast with a last-value baseline, saves forecast metadata, and exports CSV.
- **AI governance and research:** Versioned predictions are logged with explanations. Reviewers record human decisions. Admins can calculate group fairness metrics from approved audit data. Researchers compare TF-IDF + Logistic Regression, Multinomial Naive Bayes and Linear SVM on labeled holdout data.

## Architecture

| Component | Technology | Responsibility |
|---|---|---|
| Client | React 18, Vite, Lucide | Responsive role-based HR workspace |
| API | Node.js 20+, Express, JWT, bcrypt | Authentication, authorization, workflows, audit and notifications |
| Database | MySQL 8+ | Persistent HR, recruitment, learning and model records |
| AI service | Python 3.12, FastAPI, scikit-learn, PyMuPDF | Resume parsing, similarity, sentiment, recommendations, forecasts and fairness metrics |

The database schema is applied at API startup from `database/schema.sql`. Model outputs are versioned and stored as advisory evidence. The system does **not** make automated hiring decisions or claim that the included illustrative sentiment corpus is suitable for real employee evaluation.

## Run locally (Windows PowerShell)

Prerequisites: Node.js 20+, Python 3.12, and a reachable MySQL 8-compatible database.

1. Create a database and configure secrets:

   ```sql
   CREATE DATABASE ai_hr_nexus CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
   ```

   ```powershell
   Copy-Item .env.example .env
   ```

   Edit `.env`: set `MYSQL_URL` to your database, set a long unique `JWT_SECRET`, and set the **same** `AI_SERVICE_KEY` for the Node API and Python service. Do not commit `.env`.

2. Install Node dependencies and start the frontend/API:

   ```powershell
   npm install
   npm run dev
   ```

   The frontend runs at `http://localhost:5173` and the API at `http://localhost:3000`. The API creates the schema and local demonstration records at startup. MySQL must be available before starting it.

3. In a second terminal, install and start the AI service:

   ```powershell
   Set-Location ai-service
   py -3.12 -m venv .venv
   .\.venv\Scripts\Activate.ps1
   pip install -r requirements.txt
   uvicorn main:app --reload --port 8000
   ```

   The AI health check is `http://localhost:8000/health`; its interactive API documentation is at `http://localhost:8000/docs`.

### Development accounts

When `NODE_ENV` is not `production` and `SEED_DEMO_DATA` is not `false`, the API creates local sample accounts with the following shared password:

| Role | Email |
|---|---|
| Super administrator | `admin@example.com` |
| HR manager | `hr@example.com` |
| Employee | `employee@example.com` |
| Applicant | `applicant@example.com` |

Password: `ChangeMe123!`. These credentials are for local demonstration only. Set `SEED_DEMO_DATA=false` to disable demo accounts and sample records. Public registration creates applicant accounts only.

## Tests and build

```powershell
npm run build
node --check server/index.js
py -3.12 -m unittest discover -s ai-service -p "test_*.py" -v
```

The Python tests cover resume extraction, matching evidence, skill-gap and course ranking behavior, chronological forecast validation, fairness input validation and model training. API/database integration requires a running MySQL instance; there is no embedded production database.

## Render deployment

Follow these steps to deploy the complete project from your GitHub repository:

1. **Push your latest project files to GitHub.** Render deploys the files on GitHub, not unsaved or local-only changes.
2. **Arrange a MySQL database first.** Render does not provide a managed MySQL database. Create a reachable MySQL 8-compatible database with your database provider. Copy its connection string in this format: `mysql://USER:PASSWORD@HOST:PORT/DATABASE`. Ensure the provider allows connections from Render, enables TLS, and has backups.
3. **Create the Render Blueprint.** Sign in to Render, choose **New → Blueprint**, connect GitHub, select your repository and branch, then click **Apply**. Keep the repository-root `render.yaml`; it creates both `ai-hr-nexus-web` (React + Node API) and `ai-hr-nexus-ai` (Python AI service).
4. **Fill in the requested secrets** when Render prompts:
   - `MYSQL_URL`: the database connection string from step 2.
   - `ADMIN_EMAIL`: the email for your first production administrator.
   - `ADMIN_PASSWORD`: a new, strong password. Do not use the demo password.
   Render generates `JWT_SECRET` and the shared `AI_SERVICE_KEY`; keep both secret. The Blueprint connects the AI service to the web service automatically.
5. **Review the plan and price** shown by Render and your database provider before confirming. This project needs two web services plus an external MySQL database; check current pricing and whether the chosen plan sleeps or has usage limits.
6. **Wait for both services to deploy successfully.** Open the web service URL to use the app. Check `/api/v1/health` on the web service and `/health` on the AI service if Render reports a health-check problem.

The web service will fail to start if the database is unreachable or the administrator credentials are missing. Render does not host your local `.env`, local MySQL database, or uploaded GitHub files automatically; configure the production database and secrets in the Blueprint. Demo accounts and sample data are disabled in production.

## API areas

The Node API is mounted at `/api/v1` and uses an HTTP-only session cookie:

`/auth`, `/organizations`, `/departments`, `/users`, `/employees`, `/jobs`, `/resumes`, `/applications`, `/interviews`, `/skills`, `/training`, `/feedback`, `/issues`, `/surveys`, `/workforce`, `/ai`, `/analytics`, `/policies`, `/notifications`, `/audit-logs`, `/reports`.

The separate FastAPI service exposes `/api/v1/resumes/parse`, `/api/v1/matching/match`, `/api/v1/sentiment`, `/api/v1/skills`, `/api/v1/training`, `/api/v1/workforce`, `/api/v1/governance` and `/api/v1/research`. Except for health checks and API documentation, AI endpoints require the shared `x-service-key`.

## Known prototype limitations

- MySQL is required; the project does not ship with a database server or a deployed instance.
- Resume parsing reads selectable PDF text and DOCX text. Scanned-image OCR, multilingual extraction and human confirmation are not automated.
- The resume skill dictionary and sentiment baseline are intentionally small illustrative examples. The candidate matcher uses TF-IDF/cosine similarity and a skill dictionary, not a validated semantic hiring model.
- Forecast intervals are approximate. Workforce records and forecast results must be reviewed by HR.
- The fairness endpoint calculates metrics from user-supplied binary labels and predictions; it does not establish legal compliance or prove fairness.
- Production deployment, live MySQL integration and real candidate workflows must be configured and verified in the target environment.
