import csv
import io
import os
import re
import secrets
import zipfile
from datetime import date
from email import policy
from email.parser import BytesParser
from html.parser import HTMLParser
from pathlib import PurePath
from typing import Any
from xml.etree import ElementTree

import fitz
import numpy as np
from fastapi import Depends, FastAPI, File, Header, HTTPException, Request, UploadFile
from pydantic import BaseModel, Field
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LinearRegression, LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    confusion_matrix,
    f1_score,
    mean_absolute_error,
    precision_recall_fscore_support,
)
from sklearn.model_selection import train_test_split
from sklearn.naive_bayes import MultinomialNB
from sklearn.pipeline import make_pipeline
from sklearn.svm import LinearSVC

API_KEY = os.getenv("AI_SERVICE_KEY", "local-ai-service-key-change-me")
MODEL_VERSION = "nexus-classical-ml-1.0"
MAX_RESUME_BYTES = 5 * 1024 * 1024

app = FastAPI(
    title="AI-HR Nexus AI/ML Service",
    description="Explainable, human-reviewed HR research models. Similarity scores are not hiring probabilities.",
    version=MODEL_VERSION,
)

SKILLS = {
    "python", "javascript", "typescript", "java", "c++", "sql", "mysql", "postgresql",
    "excel", "power bi", "tableau", "data analysis", "machine learning", "deep learning",
    "natural language processing", "nlp", "scikit-learn", "tensorflow", "pytorch",
    "react", "node.js", "node", "express", "fastapi", "aws", "azure", "docker",
    "kubernetes", "git", "project management", "communication", "leadership", "recruitment",
    "human resources", "hr analytics", "employee relations", "performance management",
    "training", "business analysis", "statistics", "data visualization", "rest api",
    "html", "css", "agile", "critical thinking", "customer service",
}

SENTIMENT_TRAINING = {
    "POSITIVE": [
        "My manager listens carefully and acts on our suggestions.",
        "The training programme helped me build useful skills.",
        "I feel valued by my team and supported in my work.",
        "Flexible working has improved collaboration and balance.",
        "The onboarding process was clear, welcoming and helpful.",
        "I appreciate the transparent communication from leadership.",
        "Our team shares knowledge and celebrates our achievements.",
        "The new learning resources are practical and easy to use.",
        "I have the tools and time to do my job well.",
        "Feedback discussions helped me set realistic development goals.",
        "My contributions receive recognition and fair consideration.",
        "Colleagues make this an inclusive and supportive workplace.",
        "The mentoring programme has been valuable for my career.",
        "I can raise concerns and expect a thoughtful response.",
        "Our objectives are clear and achievable.",
        "The company is investing in the development of its people.",
        "My supervisor encourages me to share ideas.",
        "The work schedule is predictable and works for my team.",
        "I am satisfied with the learning opportunities available.",
        "Good communication makes our projects run smoothly.",
    ],
    "NEGATIVE": [
        "My workload is consistently too high to finish on time.",
        "Important feedback is ignored and nothing changes.",
        "I do not have the equipment needed to perform my role.",
        "The promotion process seems unclear and unfair.",
        "I rarely receive useful feedback from my manager.",
        "Last minute schedule changes make it hard to plan.",
        "Training is unavailable when our team needs it.",
        "Information is withheld and teams work in silos.",
        "My contributions are overlooked during team discussions.",
        "The work environment is not accessible to everyone.",
        "We are understaffed and it affects service quality.",
        "There is no clear process for reporting a workplace concern.",
        "I have requested support several times without a response.",
        "The expectations keep changing without explanation.",
        "Meetings are frequent but decisions are not communicated.",
        "I am concerned about inconsistent treatment across the team.",
        "The onboarding materials were incomplete and confusing.",
        "There is very little opportunity to learn or grow.",
        "Our department does not have enough resources.",
        "Work regularly spills into personal time.",
    ],
    "NEUTRAL": [
        "The team meeting is scheduled for Thursday morning.",
        "I completed the security training module this week.",
        "The department has twelve employees at present.",
        "My role includes preparing the monthly report.",
        "The policy document was updated last quarter.",
        "I attended an online skills assessment yesterday.",
        "The project has two milestones remaining.",
        "A new colleague joined the department this month.",
        "The survey contains six questions about workplace facilities.",
        "My team uses a shared calendar for planning.",
        "I submitted a request through the HR portal.",
        "The training course takes approximately three hours.",
        "We are reviewing the job description next week.",
        "The annual performance review is in September.",
        "I work with the operations group on this project.",
        "The report contains recruitment figures for this month.",
        "The workshop is available in person and online.",
        "The handbook includes details of the leave policy.",
        "My supervisor provided a new project timeline.",
        "The feedback form is open until the end of the month.",
    ],
}

sentiment_models: dict[str, Any] = {}
sentiment_metrics: dict[str, Any] = {}


class MatchRequest(BaseModel):
    resume_text: str = Field(min_length=30, max_length=50000)
    job_description: str = Field(min_length=20, max_length=15000)
    required_skills: list[str] = Field(default_factory=list, max_length=100)
    minimum_experience: float = Field(default=0, ge=0, le=999.9)
    resume_experience_years: float | None = Field(default=None, ge=0, le=60)


class SentimentRequest(BaseModel):
    text: str = Field(min_length=3, max_length=10000)


class TrainingRecord(BaseModel):
    text: str = Field(min_length=3, max_length=10000)
    label: str


class SentimentTrainingRequest(BaseModel):
    records: list[TrainingRecord] = Field(min_length=12, max_length=10000)
    test_size: float = Field(default=0.25, gt=0.1, lt=0.5)
    random_state: int = Field(default=42, ge=0, le=100000)


class SkillGapRequest(BaseModel):
    current_skills: dict[str, int]
    required_skills: dict[str, int]


class Course(BaseModel):
    id: int | str
    title: str
    description: str = ""
    skill: str
    difficulty: str = "BEGINNER"
    duration_hours: float = 1
    url: str | None = None


class RecommendationRequest(BaseModel):
    current_skills: dict[str, int]
    required_skills: dict[str, int]
    courses: list[Course] = Field(max_length=1000)
    completed_course_ids: list[int | str] = Field(default_factory=list)
    limit: int = Field(default=5, ge=1, le=50)


class ForecastRecord(BaseModel):
    period: date
    employee_count: int = Field(ge=0)
    required_count: int = Field(ge=0)


class ForecastRequest(BaseModel):
    department: str = Field(min_length=1, max_length=120)
    records: list[ForecastRecord] = Field(min_length=3, max_length=500)
    forecast_period: date


class FairnessGroup(BaseModel):
    group: str = Field(min_length=1, max_length=80)
    labels: list[int] = Field(min_length=1, max_length=100000)
    predictions: list[int] = Field(min_length=1, max_length=100000)


class FairnessRequest(BaseModel):
    groups: list[FairnessGroup] = Field(min_length=2, max_length=50)


class ExperimentRequest(BaseModel):
    records: list[TrainingRecord] = Field(min_length=12, max_length=10000)
    test_size: float = Field(default=0.25, gt=0.1, lt=0.5)
    random_state: int = Field(default=42, ge=0, le=100000)


def verify_service_key(x_service_key: str | None) -> None:
    if not secrets.compare_digest(x_service_key or "", API_KEY):
        raise HTTPException(status_code=401, detail="Invalid AI service credentials.")


def require_key(x_service_key: str | None = Header(default=None)) -> None:
    verify_service_key(x_service_key)


def clean_text(text: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"[^\w@.+#/-]", " ", text, flags=re.UNICODE)).strip()


def extract_docx(file_bytes: bytes) -> str:
    try:
        with zipfile.ZipFile(io.BytesIO(file_bytes)) as archive:
            document = archive.getinfo("word/document.xml")
            if document.file_size > MAX_RESUME_BYTES:
                raise HTTPException(status_code=413, detail="The uncompressed DOCX document is too large to process.")
            xml_content = archive.read(document)
        root = ElementTree.fromstring(xml_content)
        return " ".join(
            item.text or ""
            for item in root.iter()
            if item.tag.endswith("}t")
        )
    except (zipfile.BadZipFile, KeyError, ElementTree.ParseError) as error:
        raise HTTPException(status_code=400, detail="The uploaded DOCX file is invalid or unreadable.") from error


def extract_pdf(file_bytes: bytes) -> str:
    try:
        with fitz.open(stream=file_bytes, filetype="pdf") as document:
            if document.is_encrypted:
                raise HTTPException(status_code=400, detail="Password-protected PDF files are not supported.")
            if len(document) > 80:
                raise HTTPException(status_code=400, detail="Resume PDFs are limited to 80 pages.")
            return "\n".join(page.get_text() for page in document)
    except fitz.FileDataError as error:
        raise HTTPException(status_code=400, detail="The uploaded PDF file is invalid or unreadable.") from error


def parse_resume_text(text: str) -> dict[str, Any]:
    cleaned = clean_text(text)
    if len(cleaned) < 30:
        raise HTTPException(status_code=422, detail="Not enough selectable text was found. Upload a text-based PDF or DOCX resume.")
    lower = cleaned.casefold()
    found_skills = sorted(skill for skill in SKILLS if re.search(r"(?<!\w)" + re.escape(skill) + r"(?!\w)", lower))
    emails = re.findall(r"\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b", cleaned, re.IGNORECASE)
    phones = re.findall(r"(?<!\w)(?:\+?\d[\d\s().-]{7,}\d)(?!\w)", cleaned)
    education_terms = re.compile(r"\b(bachelor(?:'s)?|master(?:'s)?|ph\.?d|doctorate|diploma|b\.?tech|m\.?tech|mba|bsc|msc)\b", re.I)
    experience_terms = re.compile(r"\b(\d{1,2})\+?\s+years?\s+(?:of\s+)?experience\b", re.I)
    experience_values = [int(value) for value in experience_terms.findall(cleaned)]
    return {
        "extractedText": cleaned[:30000],
        "email": emails[0] if emails else None,
        "phone": re.sub(r"\s+", " ", phones[0]).strip() if phones else None,
        "skills": found_skills,
        "education": sorted(set(match.group(0) for match in education_terms.finditer(cleaned)))[:12],
        "experienceYears": max(experience_values) if experience_values else None,
        "parserVersion": MODEL_VERSION,
        "limitations": "Rule-based extraction can miss information; confirm parsed details with the candidate.",
    }


@app.on_event("startup")
def train_initial_sentiment_models() -> None:
    global sentiment_models, sentiment_metrics
    documents = [text for items in SENTIMENT_TRAINING.values() for text in items]
    labels = [label for label, items in SENTIMENT_TRAINING.items() for _ in items]
    sentiment_models = {
        "logistic_regression": LogisticRegression(max_iter=1000, class_weight="balanced", random_state=42),
        "multinomial_naive_bayes": MultinomialNB(),
        "linear_svm": LinearSVC(class_weight="balanced", random_state=42),
    }
    sentiment_metrics = {}
    for name, estimator in sentiment_models.items():
        pipeline = make_pipeline(
            TfidfVectorizer(
                lowercase=True,
                ngram_range=(1, 2),
                stop_words="english",
                max_features=25000,
                sublinear_tf=True,
            ),
            estimator,
        )
        x_train, x_test, y_train, y_test = train_test_split(
            documents, labels, test_size=0.25, random_state=42, stratify=labels
        )
        pipeline.fit(x_train, y_train)
        predictions = pipeline.predict(x_test)
        precision, recall, f1, _ = precision_recall_fscore_support(
            y_test, predictions, average="macro", zero_division=0
        )
        sentiment_metrics[name] = {
            "accuracy": round(float(accuracy_score(y_test, predictions)), 4),
            "precisionMacro": round(float(precision), 4),
            "recallMacro": round(float(recall), 4),
            "f1Macro": round(float(f1), 4),
            "holdoutRows": len(y_test),
        }
        pipeline.fit(documents, labels)
        sentiment_models[name] = pipeline


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": "AI-HR Nexus AI/ML", "modelVersion": MODEL_VERSION}


@app.get("/api/v1/models", dependencies=[Depends(require_key)])
def model_registry() -> dict[str, Any]:
    return {
        "models": [
            {"name": "resume_parser", "algorithm": "PyMuPDF / OOXML + explainable skill dictionary", "version": MODEL_VERSION, "status": "ACTIVE"},
            {"name": "job_matcher", "algorithm": "TF-IDF + cosine similarity", "version": MODEL_VERSION, "status": "ACTIVE"},
            *[
                {"name": f"feedback_sentiment_{name}", "algorithm": name, "version": MODEL_VERSION, "metrics": metrics, "status": "EXPERIMENTAL"}
                for name, metrics in sentiment_metrics.items()
            ],
            {"name": "skill_gap_engine", "algorithm": "Transparent proficiency-level subtraction", "version": MODEL_VERSION, "status": "ACTIVE"},
            {"name": "course_recommender", "algorithm": "Content and skill-gap relevance scoring", "version": MODEL_VERSION, "status": "ACTIVE"},
            {"name": "workforce_forecaster", "algorithm": "Chronological linear trend versus historical baseline", "version": MODEL_VERSION, "status": "EXPERIMENTAL"},
        ]
    }


@app.post("/api/v1/resumes/parse", dependencies=[Depends(require_key)])
async def parse_resume(file: UploadFile = File(...)) -> dict[str, Any]:
    filename = PurePath(file.filename or "resume").name
    suffix = PurePath(filename).suffix.casefold()
    if suffix not in {".pdf", ".docx"}:
        raise HTTPException(status_code=415, detail="Upload a PDF or DOCX resume.")
    content = await file.read(MAX_RESUME_BYTES + 1)
    if not content:
        raise HTTPException(status_code=400, detail="The resume file is empty.")
    if len(content) > MAX_RESUME_BYTES:
        raise HTTPException(status_code=413, detail="Resume files are limited to 5 MB.")
    if suffix == ".pdf":
        if not content.startswith(b"%PDF-"):
            raise HTTPException(status_code=400, detail="The uploaded file does not have a valid PDF signature.")
        text = extract_pdf(content)
    else:
        if not content.startswith(b"PK"):
            raise HTTPException(status_code=400, detail="The uploaded file does not have a valid DOCX signature.")
        text = extract_docx(content)
    return parse_resume_text(text)


@app.post("/api/v1/matching/match", dependencies=[Depends(require_key)])
def match_candidate(request: MatchRequest) -> dict[str, Any]:
    skills = sorted({skill.casefold().strip() for skill in request.required_skills if skill.strip()})
    text = request.resume_text[:50000]
    description = request.job_description[:15000]
    try:
        vectorizer = TfidfVectorizer(stop_words="english", ngram_range=(1, 2))
        matrix = vectorizer.fit_transform([text, description])
        tfidf_score = float((matrix[0] @ matrix[1].T).toarray()[0, 0])
    except ValueError:
        tfidf_score = 0.0
    resume_lower = text.casefold()
    matched = [skill for skill in skills if re.search(r"(?<!\w)" + re.escape(skill) + r"(?!\w)", resume_lower)]
    missing = [skill for skill in skills if skill not in matched]
    skill_score = len(matched) / len(skills) if skills else 0.0
    experience_match = None
    if request.minimum_experience > 0 and request.resume_experience_years is not None:
        experience_match = request.resume_experience_years >= request.minimum_experience
        score = 0.6 * tfidf_score + 0.25 * skill_score + 0.15 * float(experience_match) if skills else 0.85 * tfidf_score + 0.15 * float(experience_match)
    else:
        score = 0.7 * tfidf_score + 0.3 * skill_score if skills else tfidf_score
    experience_evidence = (
        f"Rule-based resume text extraction identified {request.resume_experience_years:g} years."
        if request.resume_experience_years is not None
        else "No explicit years-of-experience pattern was identified; verify experience manually."
    )
    if request.minimum_experience > 0:
        experience_evidence += (
            f" Requirement: {request.minimum_experience:g} years; "
            f"{'meets' if experience_match else 'does not meet'} the stated minimum."
            if experience_match is not None
            else f" Requirement: {request.minimum_experience:g} years; experience match was not scored."
        )
    return {
        "modelVersion": MODEL_VERSION,
        "keywordSimilarity": round(skill_score, 5),
        "tfidfCosineSimilarity": round(tfidf_score, 5),
        "matchingScore": round(min(1.0, max(0.0, score)), 5),
        "matchingSkills": matched,
        "missingSkills": missing,
        "minimumExperience": request.minimum_experience,
        "resumeExperienceYears": request.resume_experience_years,
        "experienceMatch": experience_match,
        "experienceEvidence": experience_evidence,
        "explanation": f"Text similarity {tfidf_score:.1%}; {len(matched)} of {len(skills)} listed required skills found in the resume. {experience_evidence}",
        "disclaimer": "Descriptive text similarity only; not a probability of success or an automated hiring decision. A human reviewer must assess the application.",
    }


def predict_sentiment(text: str, algorithm: str = "logistic_regression") -> dict[str, Any]:
    if algorithm not in sentiment_models:
        raise HTTPException(status_code=400, detail="Choose logistic_regression, multinomial_naive_bayes or linear_svm.")
    model = sentiment_models[algorithm]
    label = str(model.predict([text])[0])
    estimator = model[-1]
    confidence = None
    if hasattr(estimator, "predict_proba"):
        confidence = float(np.max(model.predict_proba([text])[0]))
    return {
        "label": label,
        "confidence": round(confidence, 5) if confidence is not None else None,
        "modelVersion": MODEL_VERSION,
        "algorithm": algorithm,
        "trainingDataset": "AI-HR Nexus self-authored illustrative 60-text baseline v1",
        "metrics": sentiment_metrics.get(algorithm),
        "disclaimer": "Illustrative baseline corpus, not a validated employee-attitude measure. This predicts language only and does not diagnose an individual.",
    }


@app.post("/api/v1/sentiment/analyze", dependencies=[Depends(require_key)])
def analyze_sentiment(request: SentimentRequest) -> dict[str, Any]:
    return predict_sentiment(request.text)


@app.post("/api/v1/sentiment/train", dependencies=[Depends(require_key)])
def train_sentiment(request: SentimentTrainingRequest) -> dict[str, Any]:
    labels = [record.label.strip().upper() for record in request.records]
    texts = [record.text for record in request.records]
    allowed = {"POSITIVE", "NEGATIVE", "NEUTRAL"}
    if any(label not in allowed for label in labels):
        raise HTTPException(status_code=422, detail="Labels must be POSITIVE, NEGATIVE or NEUTRAL.")
    if len(set(labels)) < 2:
        raise HTTPException(status_code=422, detail="Training data must contain at least two classes.")
    counts = {label: labels.count(label) for label in set(labels)}
    if min(counts.values()) < 2:
        raise HTTPException(status_code=422, detail="Each label must have at least two examples.")
    try:
        x_train, x_test, y_train, y_test = train_test_split(
            texts, labels, test_size=request.test_size, random_state=request.random_state, stratify=labels
        )
    except ValueError as error:
        raise HTTPException(status_code=422, detail=f"Dataset cannot be stratified into a holdout set: {error}") from error
    reports = {}
    for name, estimator in {
        "logistic_regression": LogisticRegression(max_iter=1000, class_weight="balanced", random_state=42),
        "multinomial_naive_bayes": MultinomialNB(),
        "linear_svm": LinearSVC(class_weight="balanced", random_state=42),
    }.items():
        pipeline = make_pipeline(
            TfidfVectorizer(ngram_range=(1, 2), stop_words="english", max_features=25000, sublinear_tf=True),
            estimator,
        )
        pipeline.fit(x_train, y_train)
        predicted = pipeline.predict(x_test)
        precision, recall, f1, _ = precision_recall_fscore_support(
            y_test, predicted, average="macro", zero_division=0
        )
        reports[name] = {
            "accuracy": round(float(accuracy_score(y_test, predicted)), 4),
            "precisionMacro": round(float(precision), 4),
            "recallMacro": round(float(recall), 4),
            "f1Macro": round(float(f1), 4),
            "confusionMatrix": confusion_matrix(y_test, predicted, labels=sorted(set(labels))).tolist(),
            "labelOrder": sorted(set(labels)),
            "holdoutRows": len(y_test),
        }
    return {
        "experiment": "feedback-sentiment-comparison",
        "datasetRows": len(texts),
        "datasetClasses": counts,
        "testSize": request.test_size,
        "dataset": "Caller-supplied labeled data; validate license, consent and representativeness before use.",
        "randomState": request.random_state,
        "metrics": reports,
        "limitations": "Single stratified holdout estimate; small or imbalanced datasets produce unstable metrics. Evaluate additional datasets before any operational use.",
        "modelVersion": MODEL_VERSION,
    }


@app.post("/api/v1/skills/gap", dependencies=[Depends(require_key)])
def skill_gap(request: SkillGapRequest) -> dict[str, Any]:
    gaps = []
    for skill, required in request.required_skills.items():
        if required < 1 or required > 5:
            raise HTTPException(status_code=422, detail="Required skill levels must be between 1 and 5.")
        current = request.current_skills.get(skill, 0)
        if current < 0 or current > 5:
            raise HTTPException(status_code=422, detail="Current skill levels must be between 0 and 5.")
        gaps.append({
            "skill": skill,
            "currentLevel": current,
            "requiredLevel": required,
            "gap": max(0, required - current),
            "developmentNeeded": current < required,
        })
    return {
        "modelVersion": MODEL_VERSION,
        "method": "Transparent rule: max(0, required proficiency - current proficiency) on a 1–5 scale.",
        "gaps": sorted(gaps, key=lambda item: (-item["gap"], item["skill"])),
        "disclaimer": "Confirm assessment results with the employee and their manager.",
    }


@app.post("/api/v1/training/recommendations", dependencies=[Depends(require_key)])
def recommend_training(request: RecommendationRequest) -> dict[str, Any]:
    completed = {str(item) for item in request.completed_course_ids}
    gaps = []
    for skill, required in request.required_skills.items():
        current = request.current_skills.get(skill, 0)
        if not 1 <= required <= 5 or not 0 <= current <= 5:
            raise HTTPException(status_code=422, detail="Skill levels must be 0–5 (current) and 1–5 (required).")
        if current < required:
            gaps.append((skill.casefold(), required - current, current, required))
    recommendations = []
    for course in request.courses:
        if str(course.id) in completed or course.difficulty.upper() not in {"BEGINNER", "INTERMEDIATE", "ADVANCED"}:
            continue
        skill = course.skill.casefold().strip()
        gap = next((item for item in gaps if item[0] == skill), None)
        if gap is None:
            continue
        _, gap_size, current, required = gap
        score = min(1.0, 0.55 + 0.1 * gap_size + (0.1 if course.difficulty.upper() in {"BEGINNER", "INTERMEDIATE"} else 0))
        recommendations.append({
            "course": course.model_dump(),
            "score": round(score, 4),
            "reason": f"Addresses the {skill} gap: current level {current}/5, role requirement {required}/5.",
        })
    recommendations.sort(key=lambda item: (-item["score"], item["course"]["title"]))
    return {
        "modelVersion": MODEL_VERSION,
        "method": "Content-based ranking of active courses against employee skill gaps; completed courses excluded.",
        "recommendations": recommendations[:request.limit],
    }


@app.post("/api/v1/workforce/forecast", dependencies=[Depends(require_key)])
def forecast_workforce(request: ForecastRequest) -> dict[str, Any]:
    records = sorted(request.records, key=lambda record: record.period)
    if len({record.period for record in records}) != len(records):
        raise HTTPException(status_code=422, detail="Each reporting period must be unique.")
    if request.forecast_period <= records[-1].period:
        raise HTTPException(status_code=422, detail="Forecast period must be later than all historical records.")
    x = np.array([record.period.toordinal() for record in records], dtype=float).reshape(-1, 1)
    y = np.array([record.required_count for record in records], dtype=float)
    baseline_prediction = float(y[-1])
    model = LinearRegression().fit(x, y)
    linear_prediction = float(model.predict([[request.forecast_period.toordinal()]])[0])
    backtest_errors = []
    if len(records) >= 4:
        for split in range(3, len(records)):
            previous = records[:split]
            holdout = records[split]
            training_x = np.array([item.period.toordinal() for item in previous], dtype=float).reshape(-1, 1)
            training_y = np.array([item.required_count for item in previous], dtype=float)
            estimator = LinearRegression().fit(training_x, training_y)
            backtest_errors.append(abs(float(estimator.predict([[holdout.period.toordinal()]])[0]) - holdout.required_count))
    mae = float(np.mean(backtest_errors)) if backtest_errors else None
    if backtest_errors and len(backtest_errors) >= 2 and mae < float(np.mean(np.abs(np.diff(y)))):
        selected = linear_prediction
        selected_model = "LinearRegression"
    else:
        selected = baseline_prediction
        selected_model = "HistoricalLastValueBaseline"
    residuals = y - model.predict(x)
    interval_width = max(float(np.std(residuals)) * 1.96, mae or 0, 1)
    return {
        "department": request.department,
        "forecastPeriod": request.forecast_period.isoformat(),
        "predictedEmployeeCount": round(max(0, selected), 2),
        "lowerConfidenceBound": round(max(0, selected - interval_width), 2),
        "upperConfidenceBound": round(selected + interval_width, 2),
        "modelVersion": MODEL_VERSION,
        "selectedModel": selected_model,
        "candidateModels": {
            "historicalBaseline": round(max(0, baseline_prediction), 2),
            "linearRegression": round(max(0, linear_prediction), 2),
        },
        "backtestMae": round(mae, 4) if mae is not None else None,
        "backtestMethod": "Expanding-window chronological backtest; no random shuffling.",
        "trainingRecords": len(records),
        "limitations": "Forecast intervals are approximate. Sparse or non-stationary historical data may not represent future staffing needs; validate with HR.",
    }


@app.post("/api/v1/governance/fairness-audit", dependencies=[Depends(require_key)])
def fairness_audit(request: FairnessRequest) -> dict[str, Any]:
    result = []
    selection_rates = []
    true_positive_rates = []
    for group in request.groups:
        if len(group.labels) != len(group.predictions):
            raise HTTPException(status_code=422, detail=f"Labels and predictions for {group.group} must have equal lengths.")
        if any(value not in (0, 1) for value in group.labels + group.predictions):
            raise HTTPException(status_code=422, detail="Audit labels and predictions must be binary 0/1 values.")
        positive_rate = sum(group.predictions) / len(group.predictions)
        positive_actuals = sum(group.labels)
        tp = sum(actual == 1 and predicted == 1 for actual, predicted in zip(group.labels, group.predictions))
        fp = sum(actual == 0 and predicted == 1 for actual, predicted in zip(group.labels, group.predictions))
        negative_actuals = len(group.labels) - positive_actuals
        true_positive_rate = tp / positive_actuals if positive_actuals else None
        selection_rates.append(positive_rate)
        if true_positive_rate is not None:
            true_positive_rates.append(true_positive_rate)
        result.append({
            "group": group.group,
            "rows": len(group.labels),
            "selectionRate": round(positive_rate, 5),
            "truePositiveRate": round(true_positive_rate, 5) if true_positive_rate is not None else None,
            "falsePositiveRate": round(fp / negative_actuals, 5) if negative_actuals else None,
        })
    return {
        "modelVersion": MODEL_VERSION,
        "metrics": result,
        "selectionRateDifference": round(max(selection_rates) - min(selection_rates), 5),
        "truePositiveRateDifference": round(max(true_positive_rates) - min(true_positive_rates), 5) if len(true_positive_rates) >= 2 else None,
        "auditNotice": "Fairness differences are screening signals, not proof of discrimination or fairness. Review sample sizes and legal context; protected-group data is for a restricted audit only, never for candidate ranking.",
    }


@app.post("/api/v1/research/sentiment-experiments", dependencies=[Depends(require_key)])
def compare_sentiment_models(request: ExperimentRequest) -> dict[str, Any]:
    training_request = SentimentTrainingRequest(records=request.records, test_size=request.test_size, random_state=request.random_state)
    report = train_sentiment(training_request)
    return {
        **report,
        "experiment": "AI-HR Nexus sentiment classifier comparison",
        "algorithmCandidates": ["TF-IDF + Logistic Regression", "TF-IDF + Multinomial Naive Bayes", "TF-IDF + Linear SVM"],
        "methodology": "Same stratified holdout for each algorithm; TF-IDF vocabulary is fitted on training text only.",
    }
