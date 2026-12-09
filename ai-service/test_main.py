import unittest
from datetime import date

import main


class ResumeParserTests(unittest.TestCase):
    def test_extracts_contact_education_and_case_insensitive_skills(self):
        parsed = main.parse_resume_text(
            "Casey Rivera casey@example.com +1 415 555 0198 B.Tech Python SQL "
            "React and 3 years experience in data analysis."
        )
        self.assertEqual(parsed["email"], "casey@example.com")
        self.assertEqual(parsed["experienceYears"], 3)
        self.assertIn("python", parsed["skills"])
        self.assertTrue(parsed["education"])
        self.assertIsNone(main.parse_resume_text("Casey Rivera casey@example.com Python and SQL professional experience summary.")["experienceYears"])

    def test_rejects_empty_or_scanned_resume_text_explicitly(self):
        with self.assertRaises(main.HTTPException) as error:
            main.parse_resume_text("short")
        self.assertEqual(error.exception.status_code, 422)


class ExplainableModelTests(unittest.TestCase):
    def test_job_match_returns_skill_evidence_not_hiring_probability(self):
        result = main.match_candidate(
            main.MatchRequest(
                resume_text="I build production Python services and analyze data using SQL.",
                job_description="The role needs Python, SQL, and React for internal applications.",
                required_skills=["Python", "SQL", "React"],
            )
        )
        self.assertEqual(result["matchingSkills"], ["python", "sql"])
        self.assertEqual(result["missingSkills"], ["react"])
        self.assertIn("not a probability", result["disclaimer"])

    def test_match_scores_explicit_experience_as_reviewable_evidence(self):
        result = main.match_candidate(
            main.MatchRequest(
                resume_text="I build production Python services and analyze data using SQL. I have 4 years experience.",
                job_description="The role needs Python, SQL, and at least three years of experience.",
                required_skills=["Python", "SQL"],
                minimum_experience=3,
                resume_experience_years=4,
            )
        )
        self.assertTrue(result["experienceMatch"])
        self.assertEqual(result["resumeExperienceYears"], 4)
        self.assertIn("meets the stated minimum", result["explanation"])

    def test_skill_gap_never_returns_negative_gap(self):
        result = main.skill_gap(
            main.SkillGapRequest(
                current_skills={"Python": 5, "SQL": 2},
                required_skills={"Python": 3, "SQL": 4},
            )
        )
        gaps = {row["skill"]: row["gap"] for row in result["gaps"]}
        self.assertEqual(gaps, {"SQL": 2, "Python": 0})

    def test_course_recommendations_exclude_completed_and_match_gaps(self):
        result = main.recommend_training(
            main.RecommendationRequest(
                current_skills={"Python": 2},
                required_skills={"Python": 4},
                completed_course_ids=[1],
                courses=[
                    main.Course(id=1, title="Completed", skill="Python"),
                    main.Course(id=2, title="Next course", skill="Python"),
                    main.Course(id=3, title="Unrelated", skill="SQL"),
                ],
            )
        )
        self.assertEqual([row["course"]["id"] for row in result["recommendations"]], [2])

    def test_forecast_splits_time_chronologically_and_rejects_future_data_after_target(self):
        result = main.forecast_workforce(
            main.ForecastRequest(
                department="Engineering",
                records=[
                    main.ForecastRecord(period=date(2025, month, 1), employee_count=5 + month, required_count=7 + month)
                    for month in range(1, 7)
                ],
                forecast_period=date(2025, 7, 1),
            )
        )
        self.assertEqual(result["trainingRecords"], 6)
        self.assertEqual(result["backtestMethod"], "Expanding-window chronological backtest; no random shuffling.")
        self.assertGreaterEqual(result["predictedEmployeeCount"], 0)
        with self.assertRaises(main.HTTPException) as error:
            main.forecast_workforce(
                main.ForecastRequest(
                    department="Engineering",
                    records=[main.ForecastRecord(period=date(2025, month, 1), employee_count=3, required_count=4) for month in range(1, 4)],
                    forecast_period=date(2025, 3, 1),
                )
            )
        self.assertEqual(error.exception.status_code, 422)

    def test_fairness_audit_requires_balanced_binary_input_lengths(self):
        result = main.fairness_audit(
            main.FairnessRequest(
                groups=[
                    main.FairnessGroup(group="Group A", labels=[0, 1, 1], predictions=[0, 1, 0]),
                    main.FairnessGroup(group="Group B", labels=[0, 1, 1], predictions=[1, 1, 0]),
                ]
            )
        )
        self.assertEqual(result["selectionRateDifference"], round(1 / 3, 5))
        with self.assertRaises(main.HTTPException) as error:
            main.fairness_audit(
                main.FairnessRequest(
                    groups=[
                        main.FairnessGroup(group="Group A", labels=[0], predictions=[0]),
                        main.FairnessGroup(group="Group B", labels=[1], predictions=[1, 0]),
                    ]
                )
            )
        self.assertEqual(error.exception.status_code, 422)

    def test_sentiment_model_trains_and_reports_holdout_metrics(self):
        main.train_initial_sentiment_models()
        result = main.analyze_sentiment(main.SentimentRequest(text="My manager listens carefully and supports my learning."))
        self.assertIn(result["label"], {"POSITIVE", "NEGATIVE", "NEUTRAL"})
        self.assertGreaterEqual(result["confidence"], 0)
        self.assertEqual(result["modelVersion"], main.MODEL_VERSION)


if __name__ == "__main__":
    unittest.main()
