import io
import unittest

from pypdf import PdfReader
from reportlab.pdfbase.pdfmetrics import stringWidth

from backend.resume_layout import RIGHT, Education, education_entries, render_resume


class LayoutTests(unittest.TestCase):
    def test_flat_and_multiline_education(self):
        self.assertEqual(
            education_entries(
                [
                    "Bachelor of Engineering in Computing,",
                    "Example Institute, Bengaluru Expected 2027",
                    "CGPA: 8.3/10",
                    "Senior Secondary Education Examination, Example School 2022",
                    "Secondary Education Examination, Example School 2020",
                ]
            ),
            [
                Education(
                    "Bachelor of Engineering in Computing",
                    "Example Institute, Bengaluru",
                    "Expected 2027",
                    ["CGPA: 8.3/10"],
                ),
                Education(
                    "Senior Secondary Education Examination", "Example School", "2022"
                ),
                Education("Secondary Education Examination", "Example School", "2020"),
            ],
        )
        self.assertEqual(
            education_entries(["B.Tech | Example College | 2023 – 2027 | GPA: 3.8"]),
            [Education("B.Tech", "Example College", "2023 – 2027", ["GPA: 3.8"])],
        )
        self.assertEqual(
            education_entries(
                ["Bachelor of Science", "Example University", "Expected May 2028"]
            )[0].date,
            "Expected May 2028",
        )

    @staticmethod
    def document(count):
        profile = {"name": "Example Candidate", "skills": "Python, SQL, React, Docker"}
        plan = {
            "summary": ["An engineering student interested in web services."],
            "education": [
                "Bachelor of Science, Example College Expected 2028",
                "Senior Secondary Examination, Test School 2024",
                "Secondary Examination, Other School 2022",
            ],
            "experience": [
                (
                    ["Engineering intern", "Example team"],
                    ["Maintained a reporting service."],
                )
            ],
            "projects": [
                (
                    ["Web platform"],
                    [f"Improved query number {i}." for i in range(count)],
                )
            ],
            "skills": ["Python", "SQL"],
            "achievements": ["Finalist in a campus competition."],
            "certifications": [],
        }
        return PdfReader(io.BytesIO(render_resume(profile, plan)))

    def test_dates_align_and_page_fills_without_clipping(self):
        pdf = self.document(26)
        self.assertEqual(len(pdf.pages), 1)
        positions = {}

        def collect(text, cm, tm, font, size):
            if text.strip():
                positions[text.strip()] = (
                    cm[4] + tm[4],
                    cm[5] + tm[5],
                    font["/BaseFont"],
                    size,
                )

        pdf.pages[0].extract_text(visitor_text=collect)
        for title, school, date in [
            ("Bachelor of Science", "Example College", "Expected 2028"),
            ("Senior Secondary Examination", "Test School", "2024"),
            ("Secondary Examination", "Other School", "2022"),
        ]:
            x, y, _, size = positions[date]
            self.assertAlmostEqual(
                x + stringWidth(date, "Times-Roman", size), RIGHT, delta=0.1
            )
            self.assertAlmostEqual(y, positions[school][1], delta=0.5)
            self.assertGreater(positions[title][1], y)
            self.assertIn("Bold", positions[title][2])
        bottom = min(point[1] for point in positions.values())
        self.assertGreater(bottom, 18)
        self.assertLess(bottom, 34)

    def test_long_document_keeps_last_statement(self):
        pdf = self.document(100)
        self.assertGreater(len(pdf.pages), 1)
        text = "\n".join(page.extract_text() for page in pdf.pages)
        self.assertIn("Improved query number 99.", text)
        self.assertIn("Finalist in a campus competition.", text)
