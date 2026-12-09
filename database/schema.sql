CREATE TABLE IF NOT EXISTS organizations (
  id BIGSERIAL PRIMARY KEY,
  name VARCHAR(180) NOT NULL,
  industry VARCHAR(120) NOT NULL DEFAULT '',
  address VARCHAR(500) NULL,
  contact_email VARCHAR(190) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS departments (
  id BIGSERIAL PRIMARY KEY,
  organization_id BIGINT NOT NULL,
  name VARCHAR(120) NOT NULL,
  description VARCHAR(500) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_department_org FOREIGN KEY (organization_id) REFERENCES organizations(id),
  CONSTRAINT uq_department_org_name UNIQUE (organization_id, name)
);

CREATE TABLE IF NOT EXISTS users (
  id BIGSERIAL PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(190) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  phone VARCHAR(40) NULL,
  role VARCHAR(16) NOT NULL DEFAULT 'APPLICANT' CHECK (role IN ('SUPER_ADMIN', 'HR_MANAGER', 'EMPLOYEE', 'APPLICANT')),
  account_status VARCHAR(16) NOT NULL DEFAULT 'ACTIVE' CHECK (account_status IN ('ACTIVE', 'DISABLED')),
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_users_role_status ON users (role, account_status);

CREATE TABLE IF NOT EXISTS employees (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL UNIQUE,
  department_id BIGINT NULL,
  employee_code VARCHAR(50) NOT NULL UNIQUE,
  designation VARCHAR(120) NOT NULL,
  joining_date DATE NULL,
  employment_status VARCHAR(16) NOT NULL DEFAULT 'ACTIVE' CHECK (employment_status IN ('ACTIVE', 'ON_LEAVE', 'INACTIVE')),
  reporting_manager_id BIGINT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_employee_user FOREIGN KEY (user_id) REFERENCES users(id),
  CONSTRAINT fk_employee_department FOREIGN KEY (department_id) REFERENCES departments(id),
  CONSTRAINT fk_employee_manager FOREIGN KEY (reporting_manager_id) REFERENCES employees(id)
);

CREATE TABLE IF NOT EXISTS applicants (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL UNIQUE,
  education VARCHAR(255) NULL,
  experience_years DECIMAL(4,1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_applicant_user FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS job_vacancies (
  id BIGSERIAL PRIMARY KEY,
  department_id BIGINT NULL,
  created_by BIGINT NOT NULL,
  job_title VARCHAR(180) NOT NULL,
  job_description TEXT NOT NULL,
  required_skills VARCHAR(1200) NOT NULL,
  minimum_experience DECIMAL(4,1) NOT NULL DEFAULT 0,
  education_requirement VARCHAR(255) NULL,
  vacancies SMALLINT NOT NULL CHECK (vacancies >= 0) DEFAULT 1,
  job_status VARCHAR(16) NOT NULL DEFAULT 'OPEN' CHECK (job_status IN ('OPEN', 'PAUSED', 'CLOSED')),
  closing_date DATE NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_job_department FOREIGN KEY (department_id) REFERENCES departments(id),
  CONSTRAINT fk_job_creator FOREIGN KEY (created_by) REFERENCES users(id)
);
CREATE INDEX IF NOT EXISTS idx_jobs_status_date ON job_vacancies (job_status, closing_date);

CREATE TABLE IF NOT EXISTS resumes (
  id BIGSERIAL PRIMARY KEY,
  applicant_id BIGINT NOT NULL,
  file_name VARCHAR(255) NOT NULL,
  mime_type VARCHAR(120) NOT NULL,
  file_data BYTEA NOT NULL,
  extracted_text TEXT NOT NULL,
  extracted_email VARCHAR(190) NULL,
  extracted_phone VARCHAR(40) NULL,
  extracted_skills JSONB NOT NULL,
  experience_years DECIMAL(4,1) NULL,
  education_details TEXT NULL,
  experience_details TEXT NULL,
  uploaded_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_resume_applicant FOREIGN KEY (applicant_id) REFERENCES applicants(id)
);
CREATE INDEX IF NOT EXISTS idx_resume_applicant ON resumes (applicant_id, uploaded_at);

CREATE TABLE IF NOT EXISTS job_applications (
  id BIGSERIAL PRIMARY KEY,
  job_id BIGINT NOT NULL,
  applicant_id BIGINT NOT NULL,
  resume_id BIGINT NOT NULL,
  application_status VARCHAR(16) NOT NULL DEFAULT 'RECEIVED' CHECK (application_status IN ('RECEIVED', 'UNDER_REVIEW', 'SHORTLISTED', 'INTERVIEW', 'OFFERED', 'HIRED', 'DECLINED', 'WITHDRAWN')),
  reviewed_by BIGINT NULL,
  reviewed_at TIMESTAMP NULL,
  reviewer_notes TEXT NULL,
  applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_application_job FOREIGN KEY (job_id) REFERENCES job_vacancies(id),
  CONSTRAINT fk_application_applicant FOREIGN KEY (applicant_id) REFERENCES applicants(id),
  CONSTRAINT fk_application_resume FOREIGN KEY (resume_id) REFERENCES resumes(id),
  CONSTRAINT fk_application_reviewer FOREIGN KEY (reviewed_by) REFERENCES users(id),
  CONSTRAINT uq_application_job_applicant UNIQUE (job_id, applicant_id)
);
CREATE INDEX IF NOT EXISTS idx_applications_status ON job_applications (application_status, applied_at);

CREATE TABLE IF NOT EXISTS candidate_match_results (
  id BIGSERIAL PRIMARY KEY,
  application_id BIGINT NOT NULL,
  model_version VARCHAR(80) NOT NULL,
  keyword_similarity DECIMAL(7,5) NOT NULL,
  tfidf_cosine_similarity DECIMAL(7,5) NOT NULL,
  matching_score DECIMAL(7,5) NOT NULL,
  matching_skills JSONB NOT NULL,
  missing_skills JSONB NOT NULL,
  explanation TEXT NOT NULL,
  generated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_match_application FOREIGN KEY (application_id) REFERENCES job_applications(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS interviews (
  id BIGSERIAL PRIMARY KEY,
  application_id BIGINT NOT NULL,
  scheduled_by BIGINT NOT NULL,
  interview_date TIMESTAMP NOT NULL,
  interview_mode VARCHAR(16) NOT NULL DEFAULT 'ONLINE' CHECK (interview_mode IN ('ONLINE', 'IN_PERSON', 'PHONE')),
  interview_status VARCHAR(16) NOT NULL DEFAULT 'SCHEDULED' CHECK (interview_status IN ('SCHEDULED', 'COMPLETED', 'CANCELLED')),
  reviewer_notes TEXT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_interview_application FOREIGN KEY (application_id) REFERENCES job_applications(id) ON DELETE CASCADE,
  CONSTRAINT fk_interview_scheduler FOREIGN KEY (scheduled_by) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS skills (
  id BIGSERIAL PRIMARY KEY,
  name VARCHAR(100) NOT NULL UNIQUE,
  category VARCHAR(100) NOT NULL DEFAULT 'General',
  description VARCHAR(500) NULL
);

CREATE TABLE IF NOT EXISTS employee_skills (
  id BIGSERIAL PRIMARY KEY,
  employee_id BIGINT NOT NULL,
  skill_id BIGINT NOT NULL,
  proficiency_level SMALLINT NOT NULL CHECK (proficiency_level >= 0),
  assessed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_employee_skill_employee FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE,
  CONSTRAINT fk_employee_skill_skill FOREIGN KEY (skill_id) REFERENCES skills(id),
  CONSTRAINT chk_employee_skill_level CHECK (proficiency_level BETWEEN 1 AND 5),
  CONSTRAINT uq_employee_skill UNIQUE (employee_id, skill_id)
);

CREATE TABLE IF NOT EXISTS skill_requirements (
  id BIGSERIAL PRIMARY KEY,
  department_id BIGINT NULL,
  designation VARCHAR(120) NOT NULL,
  skill_id BIGINT NOT NULL,
  required_level SMALLINT NOT NULL CHECK (required_level >= 0),
  CONSTRAINT fk_requirement_department FOREIGN KEY (department_id) REFERENCES departments(id),
  CONSTRAINT fk_requirement_skill FOREIGN KEY (skill_id) REFERENCES skills(id),
  CONSTRAINT chk_requirement_level CHECK (required_level BETWEEN 1 AND 5),
  CONSTRAINT uq_role_skill UNIQUE (department_id, designation, skill_id)
);

CREATE TABLE IF NOT EXISTS skill_assessments (
  id BIGSERIAL PRIMARY KEY,
  employee_id BIGINT NOT NULL,
  skill_id BIGINT NOT NULL,
  score DECIMAL(5,2) NOT NULL,
  assessment_type VARCHAR(80) NOT NULL,
  assessed_by BIGINT NULL,
  assessment_date TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_assessment_employee FOREIGN KEY (employee_id) REFERENCES employees(id),
  CONSTRAINT fk_assessment_skill FOREIGN KEY (skill_id) REFERENCES skills(id),
  CONSTRAINT fk_assessment_reviewer FOREIGN KEY (assessed_by) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS training_courses (
  id BIGSERIAL PRIMARY KEY,
  course_title VARCHAR(180) NOT NULL,
  course_description TEXT NOT NULL,
  skill_id BIGINT NOT NULL,
  difficulty_level VARCHAR(16) NOT NULL DEFAULT 'BEGINNER' CHECK (difficulty_level IN ('BEGINNER', 'INTERMEDIATE', 'ADVANCED')),
  duration_hours DECIMAL(5,1) NOT NULL DEFAULT 1,
  course_url VARCHAR(1000) NULL,
  course_status VARCHAR(16) NOT NULL DEFAULT 'ACTIVE' CHECK (course_status IN ('ACTIVE', 'INACTIVE')),
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_course_skill FOREIGN KEY (skill_id) REFERENCES skills(id)
);

CREATE TABLE IF NOT EXISTS employee_training (
  id BIGSERIAL PRIMARY KEY,
  employee_id BIGINT NOT NULL,
  course_id BIGINT NOT NULL,
  enrollment_date TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  completion_date TIMESTAMP NULL,
  progress_percentage SMALLINT NOT NULL CHECK (progress_percentage >= 0) DEFAULT 0,
  completion_status VARCHAR(16) NOT NULL DEFAULT 'ENROLLED' CHECK (completion_status IN ('ENROLLED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED')),
  CONSTRAINT fk_training_employee FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE,
  CONSTRAINT fk_training_course FOREIGN KEY (course_id) REFERENCES training_courses(id),
  CONSTRAINT uq_employee_course UNIQUE (employee_id, course_id)
);

CREATE TABLE IF NOT EXISTS learning_recommendations (
  id BIGSERIAL PRIMARY KEY,
  employee_id BIGINT NOT NULL,
  course_id BIGINT NOT NULL,
  recommendation_score DECIMAL(7,5) NOT NULL,
  recommendation_reason VARCHAR(800) NOT NULL,
  model_version VARCHAR(80) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_recommendation_employee FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE,
  CONSTRAINT fk_recommendation_course FOREIGN KEY (course_id) REFERENCES training_courses(id),
  CONSTRAINT uq_employee_recommendation UNIQUE (employee_id, course_id)
);

CREATE TABLE IF NOT EXISTS feedback (
  id BIGSERIAL PRIMARY KEY,
  employee_id BIGINT NULL,
  department_id BIGINT NOT NULL,
  feedback_category VARCHAR(100) NOT NULL,
  feedback_text TEXT NOT NULL,
  anonymous_flag BOOLEAN NOT NULL DEFAULT FALSE,
  submitted_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_feedback_employee FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE SET NULL,
  CONSTRAINT fk_feedback_department FOREIGN KEY (department_id) REFERENCES departments(id)
);
CREATE INDEX IF NOT EXISTS idx_feedback_department_date ON feedback (department_id, submitted_at);

CREATE TABLE IF NOT EXISTS sentiment_results (
  id BIGSERIAL PRIMARY KEY,
  feedback_id BIGINT NOT NULL,
  sentiment_label VARCHAR(16) NOT NULL CHECK (sentiment_label IN ('POSITIVE', 'NEGATIVE', 'NEUTRAL')),
  sentiment_score DECIMAL(7,5) NOT NULL,
  confidence_score DECIMAL(7,5) NOT NULL,
  model_version VARCHAR(80) NOT NULL,
  analyzed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_sentiment_feedback FOREIGN KEY (feedback_id) REFERENCES feedback(id) ON DELETE CASCADE,
  CONSTRAINT uq_feedback_sentiment UNIQUE (feedback_id)
);

CREATE TABLE IF NOT EXISTS surveys (
  id BIGSERIAL PRIMARY KEY,
  title VARCHAR(180) NOT NULL,
  description TEXT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'OPEN', 'CLOSED')),
  created_by BIGINT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_survey_creator FOREIGN KEY (created_by) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS survey_responses (
  id BIGSERIAL PRIMARY KEY,
  survey_id BIGINT NOT NULL,
  employee_id BIGINT NULL,
  question_key VARCHAR(100) NOT NULL,
  response_value TEXT NOT NULL,
  submitted_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_response_survey FOREIGN KEY (survey_id) REFERENCES surveys(id) ON DELETE CASCADE,
  CONSTRAINT fk_response_employee FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS workplace_issues (
  id BIGSERIAL PRIMARY KEY,
  employee_id BIGINT NOT NULL,
  department_id BIGINT NOT NULL,
  issue_category VARCHAR(100) NOT NULL,
  issue_description TEXT NOT NULL,
  issue_status VARCHAR(16) NOT NULL DEFAULT 'OPEN' CHECK (issue_status IN ('OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED')),
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  resolved_at TIMESTAMP NULL,
  CONSTRAINT fk_issue_employee FOREIGN KEY (employee_id) REFERENCES employees(id),
  CONSTRAINT fk_issue_department FOREIGN KEY (department_id) REFERENCES departments(id)
);

CREATE TABLE IF NOT EXISTS workforce_records (
  id BIGSERIAL PRIMARY KEY,
  department_id BIGINT NOT NULL,
  reporting_period DATE NOT NULL,
  employee_count INTEGER NOT NULL CHECK (employee_count >= 0),
  required_count INTEGER NOT NULL CHECK (required_count >= 0),
  created_by BIGINT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_workforce_department FOREIGN KEY (department_id) REFERENCES departments(id),
  CONSTRAINT fk_workforce_creator FOREIGN KEY (created_by) REFERENCES users(id),
  CONSTRAINT uq_department_period UNIQUE (department_id, reporting_period)
);

CREATE TABLE IF NOT EXISTS workforce_forecasts (
  id BIGSERIAL PRIMARY KEY,
  department_id BIGINT NOT NULL,
  forecast_period DATE NOT NULL,
  predicted_employee_count DECIMAL(10,2) NOT NULL,
  lower_confidence_bound DECIMAL(10,2) NULL,
  upper_confidence_bound DECIMAL(10,2) NULL,
  model_version VARCHAR(80) NOT NULL,
  metrics JSONB NULL,
  generated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_forecast_department FOREIGN KEY (department_id) REFERENCES departments(id)
);

CREATE TABLE IF NOT EXISTS ai_models (
  id BIGSERIAL PRIMARY KEY,
  model_name VARCHAR(180) NOT NULL,
  model_type VARCHAR(100) NOT NULL,
  algorithm VARCHAR(150) NOT NULL,
  model_version VARCHAR(80) NOT NULL,
  training_dataset VARCHAR(255) NULL,
  evaluation_metrics JSONB NULL,
  model_status VARCHAR(16) NOT NULL DEFAULT 'ACTIVE' CHECK (model_status IN ('ACTIVE', 'EXPERIMENTAL', 'RETIRED')),
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uq_model_version UNIQUE (model_name, model_version)
);

CREATE TABLE IF NOT EXISTS ai_predictions (
  id BIGSERIAL PRIMARY KEY,
  model_id BIGINT NULL,
  user_id BIGINT NULL,
  entity_type VARCHAR(80) NOT NULL,
  entity_id BIGINT NULL,
  input_reference JSONB NULL,
  prediction_output JSONB NOT NULL,
  explanation TEXT NULL,
  confidence_score DECIMAL(7,5) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_prediction_model FOREIGN KEY (model_id) REFERENCES ai_models(id),
  CONSTRAINT fk_prediction_user FOREIGN KEY (user_id) REFERENCES users(id)
);
CREATE INDEX IF NOT EXISTS idx_predictions_entity ON ai_predictions (entity_type, entity_id, created_at);

CREATE TABLE IF NOT EXISTS model_experiments (
  id BIGSERIAL PRIMARY KEY,
  model_id BIGINT NULL,
  experiment_name VARCHAR(180) NOT NULL,
  dataset_version VARCHAR(120) NOT NULL,
  algorithm VARCHAR(150) NOT NULL,
  parameters JSONB NULL,
  accuracy DECIMAL(9,6) NULL,
  precision_score DECIMAL(9,6) NULL,
  recall_score DECIMAL(9,6) NULL,
  f1_score DECIMAL(9,6) NULL,
  additional_metrics JSONB NULL,
  experiment_date TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_experiment_model FOREIGN KEY (model_id) REFERENCES ai_models(id)
);

CREATE TABLE IF NOT EXISTS fairness_audits (
  id BIGSERIAL PRIMARY KEY,
  model_id BIGINT NULL,
  audit_name VARCHAR(180) NOT NULL,
  evaluation_method VARCHAR(180) NOT NULL,
  group_metrics JSONB NOT NULL,
  findings TEXT NULL,
  recommendations TEXT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_fairness_model FOREIGN KEY (model_id) REFERENCES ai_models(id)
);

CREATE TABLE IF NOT EXISTS human_reviews (
  id BIGSERIAL PRIMARY KEY,
  prediction_id BIGINT NOT NULL,
  reviewer_id BIGINT NOT NULL,
  review_status VARCHAR(19) NOT NULL CHECK (review_status IN ('AGREED', 'OVERRIDDEN', 'NEEDS_INVESTIGATION')),
  reviewer_comments TEXT NULL,
  reviewed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_human_review_prediction FOREIGN KEY (prediction_id) REFERENCES ai_predictions(id),
  CONSTRAINT fk_human_review_user FOREIGN KEY (reviewer_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NULL,
  action VARCHAR(120) NOT NULL,
  entity_type VARCHAR(100) NOT NULL,
  entity_id VARCHAR(100) NULL,
  ip_address VARCHAR(45) NULL,
  details JSONB NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_audit_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs (created_at);
CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit_logs (entity_type, entity_id);

CREATE TABLE IF NOT EXISTS notifications (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL,
  title VARCHAR(180) NOT NULL,
  message VARCHAR(800) NOT NULL,
  link VARCHAR(500) NULL,
  read_at TIMESTAMP NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_notification_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_notifications_unread ON notifications (user_id, read_at, created_at);

CREATE TABLE IF NOT EXISTS policy_documents (
  id BIGSERIAL PRIMARY KEY,
  title VARCHAR(180) NOT NULL,
  category VARCHAR(100) NOT NULL,
  document_url VARCHAR(1000) NOT NULL,
  uploaded_by BIGINT NOT NULL,
  uploaded_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_policy_uploader FOREIGN KEY (uploaded_by) REFERENCES users(id)
);
