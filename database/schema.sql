CREATE TABLE IF NOT EXISTS organizations (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(180) NOT NULL,
  industry VARCHAR(120) NOT NULL DEFAULT '',
  address VARCHAR(500) NULL,
  contact_email VARCHAR(190) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS departments (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  organization_id BIGINT UNSIGNED NOT NULL,
  name VARCHAR(120) NOT NULL,
  description VARCHAR(500) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_department_org FOREIGN KEY (organization_id) REFERENCES organizations(id),
  UNIQUE KEY uq_department_org_name (organization_id, name)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS users (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(190) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  phone VARCHAR(40) NULL,
  role ENUM('SUPER_ADMIN', 'HR_MANAGER', 'EMPLOYEE', 'APPLICANT') NOT NULL DEFAULT 'APPLICANT',
  account_status ENUM('ACTIVE', 'DISABLED') NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_users_role_status (role, account_status)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS employees (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL UNIQUE,
  department_id BIGINT UNSIGNED NULL,
  employee_code VARCHAR(50) NOT NULL UNIQUE,
  designation VARCHAR(120) NOT NULL,
  joining_date DATE NULL,
  employment_status ENUM('ACTIVE', 'ON_LEAVE', 'INACTIVE') NOT NULL DEFAULT 'ACTIVE',
  reporting_manager_id BIGINT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_employee_user FOREIGN KEY (user_id) REFERENCES users(id),
  CONSTRAINT fk_employee_department FOREIGN KEY (department_id) REFERENCES departments(id),
  CONSTRAINT fk_employee_manager FOREIGN KEY (reporting_manager_id) REFERENCES employees(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS applicants (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL UNIQUE,
  education VARCHAR(255) NULL,
  experience_years DECIMAL(4,1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_applicant_user FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS job_vacancies (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  department_id BIGINT UNSIGNED NULL,
  created_by BIGINT UNSIGNED NOT NULL,
  job_title VARCHAR(180) NOT NULL,
  job_description TEXT NOT NULL,
  required_skills VARCHAR(1200) NOT NULL,
  minimum_experience DECIMAL(4,1) NOT NULL DEFAULT 0,
  education_requirement VARCHAR(255) NULL,
  vacancies SMALLINT UNSIGNED NOT NULL DEFAULT 1,
  job_status ENUM('OPEN', 'PAUSED', 'CLOSED') NOT NULL DEFAULT 'OPEN',
  closing_date DATE NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_job_department FOREIGN KEY (department_id) REFERENCES departments(id),
  CONSTRAINT fk_job_creator FOREIGN KEY (created_by) REFERENCES users(id),
  INDEX idx_jobs_status_date (job_status, closing_date)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS resumes (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  applicant_id BIGINT UNSIGNED NOT NULL,
  file_name VARCHAR(255) NOT NULL,
  mime_type VARCHAR(120) NOT NULL,
  file_data LONGBLOB NOT NULL,
  extracted_text MEDIUMTEXT NOT NULL,
  extracted_email VARCHAR(190) NULL,
  extracted_phone VARCHAR(40) NULL,
  extracted_skills JSON NOT NULL,
  experience_years DECIMAL(4,1) NULL,
  education_details TEXT NULL,
  experience_details TEXT NULL,
  uploaded_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_resume_applicant FOREIGN KEY (applicant_id) REFERENCES applicants(id),
  INDEX idx_resume_applicant (applicant_id, uploaded_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS job_applications (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  job_id BIGINT UNSIGNED NOT NULL,
  applicant_id BIGINT UNSIGNED NOT NULL,
  resume_id BIGINT UNSIGNED NOT NULL,
  application_status ENUM('RECEIVED', 'UNDER_REVIEW', 'SHORTLISTED', 'INTERVIEW', 'OFFERED', 'HIRED', 'DECLINED', 'WITHDRAWN') NOT NULL DEFAULT 'RECEIVED',
  reviewed_by BIGINT UNSIGNED NULL,
  reviewed_at DATETIME NULL,
  reviewer_notes TEXT NULL,
  applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_application_job FOREIGN KEY (job_id) REFERENCES job_vacancies(id),
  CONSTRAINT fk_application_applicant FOREIGN KEY (applicant_id) REFERENCES applicants(id),
  CONSTRAINT fk_application_resume FOREIGN KEY (resume_id) REFERENCES resumes(id),
  CONSTRAINT fk_application_reviewer FOREIGN KEY (reviewed_by) REFERENCES users(id),
  UNIQUE KEY uq_application_job_applicant (job_id, applicant_id),
  INDEX idx_applications_status (application_status, applied_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS candidate_match_results (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  application_id BIGINT UNSIGNED NOT NULL,
  model_version VARCHAR(80) NOT NULL,
  keyword_similarity DECIMAL(7,5) NOT NULL,
  tfidf_cosine_similarity DECIMAL(7,5) NOT NULL,
  matching_score DECIMAL(7,5) NOT NULL,
  matching_skills JSON NOT NULL,
  missing_skills JSON NOT NULL,
  explanation TEXT NOT NULL,
  generated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_match_application FOREIGN KEY (application_id) REFERENCES job_applications(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS interviews (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  application_id BIGINT UNSIGNED NOT NULL,
  scheduled_by BIGINT UNSIGNED NOT NULL,
  interview_date DATETIME NOT NULL,
  interview_mode ENUM('ONLINE', 'IN_PERSON', 'PHONE') NOT NULL DEFAULT 'ONLINE',
  interview_status ENUM('SCHEDULED', 'COMPLETED', 'CANCELLED') NOT NULL DEFAULT 'SCHEDULED',
  reviewer_notes TEXT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_interview_application FOREIGN KEY (application_id) REFERENCES job_applications(id) ON DELETE CASCADE,
  CONSTRAINT fk_interview_scheduler FOREIGN KEY (scheduled_by) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS skills (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL UNIQUE,
  category VARCHAR(100) NOT NULL DEFAULT 'General',
  description VARCHAR(500) NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS employee_skills (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  employee_id BIGINT UNSIGNED NOT NULL,
  skill_id BIGINT UNSIGNED NOT NULL,
  proficiency_level TINYINT UNSIGNED NOT NULL,
  assessed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_employee_skill_employee FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE,
  CONSTRAINT fk_employee_skill_skill FOREIGN KEY (skill_id) REFERENCES skills(id),
  CONSTRAINT chk_employee_skill_level CHECK (proficiency_level BETWEEN 1 AND 5),
  UNIQUE KEY uq_employee_skill (employee_id, skill_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS skill_requirements (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  department_id BIGINT UNSIGNED NULL,
  designation VARCHAR(120) NOT NULL,
  skill_id BIGINT UNSIGNED NOT NULL,
  required_level TINYINT UNSIGNED NOT NULL,
  CONSTRAINT fk_requirement_department FOREIGN KEY (department_id) REFERENCES departments(id),
  CONSTRAINT fk_requirement_skill FOREIGN KEY (skill_id) REFERENCES skills(id),
  CONSTRAINT chk_requirement_level CHECK (required_level BETWEEN 1 AND 5),
  UNIQUE KEY uq_role_skill (department_id, designation, skill_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS skill_assessments (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  employee_id BIGINT UNSIGNED NOT NULL,
  skill_id BIGINT UNSIGNED NOT NULL,
  score DECIMAL(5,2) NOT NULL,
  assessment_type VARCHAR(80) NOT NULL,
  assessed_by BIGINT UNSIGNED NULL,
  assessment_date TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_assessment_employee FOREIGN KEY (employee_id) REFERENCES employees(id),
  CONSTRAINT fk_assessment_skill FOREIGN KEY (skill_id) REFERENCES skills(id),
  CONSTRAINT fk_assessment_reviewer FOREIGN KEY (assessed_by) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS training_courses (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  course_title VARCHAR(180) NOT NULL,
  course_description TEXT NOT NULL,
  skill_id BIGINT UNSIGNED NOT NULL,
  difficulty_level ENUM('BEGINNER', 'INTERMEDIATE', 'ADVANCED') NOT NULL DEFAULT 'BEGINNER',
  duration_hours DECIMAL(5,1) NOT NULL DEFAULT 1,
  course_url VARCHAR(1000) NULL,
  course_status ENUM('ACTIVE', 'INACTIVE') NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_course_skill FOREIGN KEY (skill_id) REFERENCES skills(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS employee_training (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  employee_id BIGINT UNSIGNED NOT NULL,
  course_id BIGINT UNSIGNED NOT NULL,
  enrollment_date TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  completion_date DATETIME NULL,
  progress_percentage TINYINT UNSIGNED NOT NULL DEFAULT 0,
  completion_status ENUM('ENROLLED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED') NOT NULL DEFAULT 'ENROLLED',
  CONSTRAINT fk_training_employee FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE,
  CONSTRAINT fk_training_course FOREIGN KEY (course_id) REFERENCES training_courses(id),
  UNIQUE KEY uq_employee_course (employee_id, course_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS learning_recommendations (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  employee_id BIGINT UNSIGNED NOT NULL,
  course_id BIGINT UNSIGNED NOT NULL,
  recommendation_score DECIMAL(7,5) NOT NULL,
  recommendation_reason VARCHAR(800) NOT NULL,
  model_version VARCHAR(80) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_recommendation_employee FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE,
  CONSTRAINT fk_recommendation_course FOREIGN KEY (course_id) REFERENCES training_courses(id),
  UNIQUE KEY uq_employee_recommendation (employee_id, course_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS feedback (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  employee_id BIGINT UNSIGNED NULL,
  department_id BIGINT UNSIGNED NOT NULL,
  feedback_category VARCHAR(100) NOT NULL,
  feedback_text TEXT NOT NULL,
  anonymous_flag BOOLEAN NOT NULL DEFAULT FALSE,
  submitted_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_feedback_employee FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE SET NULL,
  CONSTRAINT fk_feedback_department FOREIGN KEY (department_id) REFERENCES departments(id),
  INDEX idx_feedback_department_date (department_id, submitted_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS sentiment_results (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  feedback_id BIGINT UNSIGNED NOT NULL,
  sentiment_label ENUM('POSITIVE', 'NEGATIVE', 'NEUTRAL') NOT NULL,
  sentiment_score DECIMAL(7,5) NOT NULL,
  confidence_score DECIMAL(7,5) NOT NULL,
  model_version VARCHAR(80) NOT NULL,
  analyzed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_sentiment_feedback FOREIGN KEY (feedback_id) REFERENCES feedback(id) ON DELETE CASCADE,
  UNIQUE KEY uq_feedback_sentiment (feedback_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS surveys (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  title VARCHAR(180) NOT NULL,
  description TEXT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  status ENUM('DRAFT', 'OPEN', 'CLOSED') NOT NULL DEFAULT 'DRAFT',
  created_by BIGINT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_survey_creator FOREIGN KEY (created_by) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS survey_responses (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  survey_id BIGINT UNSIGNED NOT NULL,
  employee_id BIGINT UNSIGNED NULL,
  question_key VARCHAR(100) NOT NULL,
  response_value TEXT NOT NULL,
  submitted_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_response_survey FOREIGN KEY (survey_id) REFERENCES surveys(id) ON DELETE CASCADE,
  CONSTRAINT fk_response_employee FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS workplace_issues (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  employee_id BIGINT UNSIGNED NOT NULL,
  department_id BIGINT UNSIGNED NOT NULL,
  issue_category VARCHAR(100) NOT NULL,
  issue_description TEXT NOT NULL,
  issue_status ENUM('OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED') NOT NULL DEFAULT 'OPEN',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  resolved_at DATETIME NULL,
  CONSTRAINT fk_issue_employee FOREIGN KEY (employee_id) REFERENCES employees(id),
  CONSTRAINT fk_issue_department FOREIGN KEY (department_id) REFERENCES departments(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS workforce_records (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  department_id BIGINT UNSIGNED NOT NULL,
  reporting_period DATE NOT NULL,
  employee_count INT UNSIGNED NOT NULL,
  required_count INT UNSIGNED NOT NULL,
  created_by BIGINT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_workforce_department FOREIGN KEY (department_id) REFERENCES departments(id),
  CONSTRAINT fk_workforce_creator FOREIGN KEY (created_by) REFERENCES users(id),
  UNIQUE KEY uq_department_period (department_id, reporting_period)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS workforce_forecasts (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  department_id BIGINT UNSIGNED NOT NULL,
  forecast_period DATE NOT NULL,
  predicted_employee_count DECIMAL(10,2) NOT NULL,
  lower_confidence_bound DECIMAL(10,2) NULL,
  upper_confidence_bound DECIMAL(10,2) NULL,
  model_version VARCHAR(80) NOT NULL,
  metrics JSON NULL,
  generated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_forecast_department FOREIGN KEY (department_id) REFERENCES departments(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS ai_models (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  model_name VARCHAR(180) NOT NULL,
  model_type VARCHAR(100) NOT NULL,
  algorithm VARCHAR(150) NOT NULL,
  model_version VARCHAR(80) NOT NULL,
  training_dataset VARCHAR(255) NULL,
  evaluation_metrics JSON NULL,
  model_status ENUM('ACTIVE', 'EXPERIMENTAL', 'RETIRED') NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_model_version (model_name, model_version)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS ai_predictions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  model_id BIGINT UNSIGNED NULL,
  user_id BIGINT UNSIGNED NULL,
  entity_type VARCHAR(80) NOT NULL,
  entity_id BIGINT UNSIGNED NULL,
  input_reference JSON NULL,
  prediction_output JSON NOT NULL,
  explanation TEXT NULL,
  confidence_score DECIMAL(7,5) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_prediction_model FOREIGN KEY (model_id) REFERENCES ai_models(id),
  CONSTRAINT fk_prediction_user FOREIGN KEY (user_id) REFERENCES users(id),
  INDEX idx_predictions_entity (entity_type, entity_id, created_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS model_experiments (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  model_id BIGINT UNSIGNED NULL,
  experiment_name VARCHAR(180) NOT NULL,
  dataset_version VARCHAR(120) NOT NULL,
  algorithm VARCHAR(150) NOT NULL,
  parameters JSON NULL,
  accuracy DECIMAL(9,6) NULL,
  precision_score DECIMAL(9,6) NULL,
  recall_score DECIMAL(9,6) NULL,
  f1_score DECIMAL(9,6) NULL,
  additional_metrics JSON NULL,
  experiment_date TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_experiment_model FOREIGN KEY (model_id) REFERENCES ai_models(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS fairness_audits (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  model_id BIGINT UNSIGNED NULL,
  audit_name VARCHAR(180) NOT NULL,
  evaluation_method VARCHAR(180) NOT NULL,
  group_metrics JSON NOT NULL,
  findings TEXT NULL,
  recommendations TEXT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_fairness_model FOREIGN KEY (model_id) REFERENCES ai_models(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS human_reviews (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  prediction_id BIGINT UNSIGNED NOT NULL,
  reviewer_id BIGINT UNSIGNED NOT NULL,
  review_status ENUM('AGREED', 'OVERRIDDEN', 'NEEDS_INVESTIGATION') NOT NULL,
  reviewer_comments TEXT NULL,
  reviewed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_human_review_prediction FOREIGN KEY (prediction_id) REFERENCES ai_predictions(id),
  CONSTRAINT fk_human_review_user FOREIGN KEY (reviewer_id) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NULL,
  action VARCHAR(120) NOT NULL,
  entity_type VARCHAR(100) NOT NULL,
  entity_id VARCHAR(100) NULL,
  ip_address VARCHAR(45) NULL,
  details JSON NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_audit_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_audit_created (created_at),
  INDEX idx_audit_entity (entity_type, entity_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS notifications (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  title VARCHAR(180) NOT NULL,
  message VARCHAR(800) NOT NULL,
  link VARCHAR(500) NULL,
  read_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_notification_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_notifications_unread (user_id, read_at, created_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS policy_documents (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  title VARCHAR(180) NOT NULL,
  category VARCHAR(100) NOT NULL,
  document_url VARCHAR(1000) NOT NULL,
  uploaded_by BIGINT UNSIGNED NOT NULL,
  uploaded_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_policy_uploader FOREIGN KEY (uploaded_by) REFERENCES users(id)
) ENGINE=InnoDB;
