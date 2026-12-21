import io
import re
import zipfile
from pathlib import Path

from defusedxml.ElementTree import fromstring
from pypdf import PdfReader
from reportlab.lib.pagesizes import A4
from reportlab.lib.utils import simpleSplit
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen.canvas import Canvas

TERMS = "Python|JavaScript|TypeScript|Java|C++|C#|Go|Golang|Ruby|Scala|Kotlin|Rust|PHP|Swift|HTML|CSS|SQL|React Native|React|Node.js|Next.js|Angular|Vue|Express|FastAPI|Django|Flask|Spring Boot|REST APIs|GraphQL|Docker|Kubernetes|Terraform|AWS|Azure|GCP|Kafka|Apache Spark|Pandas|NumPy|XGBoost|Scikit-learn|PyTorch|TensorFlow|Machine Learning|Deep Learning|NLP|LLMs|RAG|LangChain|OpenAI|Power BI|Tableau|DAX|BigQuery|PostgreSQL|MongoDB|Redis|MySQL|Oracle|Git|GitHub|Linux|CI/CD|Data Structures|Algorithms|Microservices|Distributed Systems|System Design|SaaS|Salesforce|Pre-sales|Data Analysis|Data Modeling|Excel|Hadoop|Snowflake|Jenkins|Agile|Jira|Bash|Elasticsearch|Communication|Data Science|K-Means|Seaborn".split(
    "|"
)


def contains(text, skill):
    term = re.escape(skill)
    if skill in ("REST APIs", "LLMs", "Algorithms", "Data Structures", "Microservices"):
        term += "?"
    if skill == "Go":
        return bool(re.search(r"\bGo\b(?!\s+(?:to|for|beyond|ahead|the))", text))
    if skill == "React":
        term += r"(?!\s+native)"
    return bool(re.search(r"(?<![\w+#])" + term + r"(?![\w+#])", text, re.I))


def extract(filename, data):
    if filename.lower().endswith(".docx"):
        z = zipfile.ZipFile(io.BytesIO(data))
        if z.getinfo("word/document.xml").file_size > 5_000_000:
            raise ValueError("Document too large")
        root = fromstring(z.read("word/document.xml"))
        text = "\n".join(
            "".join(t.text or "" for t in p.findall(".//{*}t"))
            for p in root.findall(".//{*}p")
        )
    elif filename.lower().endswith(".pdf"):
        pdf = PdfReader(io.BytesIO(data))
        if len(pdf.pages) > 12:
            raise ValueError("Use a shorter document")
        text = "\n".join(p.extract_text() for p in pdf.pages)
        if text.strip() and "@" in text.strip().splitlines()[0]:
            layout = "\n".join(
                p.extract_text(extraction_mode="layout") for p in pdf.pages
            )
            if len(layout.split()) >= len(text.split()) * 0.9:
                text = layout
        text = re.sub(r"[ \t]+", " ", text)
    else:
        raise ValueError("Unsupported file")
    if len(text.strip()) < 30 or len(text) > 65000:
        raise ValueError("Upload a text-based PDF or DOCX")
    return text


def parse(text):
    lines = [l.strip() for l in text.splitlines() if l.strip()]
    sections = {"header": []}
    key = "header"
    for line in lines:
        if re.fullmatch(
            r"(?:(?:professional|work|technical|relevant|academic|personal|leadership (?:&|and)|key|career|core|selected|internship) )?(education|experience|skills|projects|achievements|awards|certifications|summary|interests|publications|objective|languages)\s*:?",
            line,
            re.I,
        ):
            key = line.lower().rstrip(":").split()[-1]
            sections.setdefault(key, [])
        else:
            sections[key].append(line)

    def find(pattern, s):
        m = re.search(pattern, s, re.I)
        return m[0].strip() if m else ""

    header = "\n".join(sections["header"])
    profile = {
        k: "\n".join(sections.get(k, []))
        for k in (
            "experience",
            "projects",
            "education",
            "summary",
            "achievements",
            "certifications",
        )
    }
    profile["achievements"] = "\n".join(
        filter(None, [profile["achievements"], *sections.get("awards", [])])
    )
    city = next(
        (
            l.split("|")[0].strip()
            for l in sections["header"]
            if "|" in l and "," in l.split("|")[0] and "@" not in l.split("|")[0]
        ),
        "",
    )
    name = lines[0].strip()
    profile.update(
        name=name.title() if name.isupper() else name,
        location=city,
        email=find(r"[\w.+-]+@[\w.-]+\.\w+", header),
        phone=find(r"\+?\d[\d ()-]{7,}\d", header),
        linkedin=find(r"(?:https?://)?(?:www\.)?linkedin\.com/in/[^\s|]+", header),
        github=find(r"(?:https?://)?github\.com/[^\s|]+", header),
        portfolio=find(r"(?<=portfolio: )https?://[^\s|]+", header),
        year=find(r"20[2-4]\d", profile["education"]),
    )
    skills = []
    for line in sections.get("skills", []):
        skills += [
            a.strip(" •-")
            for a in re.split("[,;|•]", line.split(":", 1)[-1])
            if a.strip(" •-")
        ]
    for term in TERMS:
        if term in (
            "Communication",
            "Go",
            "Data Science",
            "Agile",
            "SaaS",
            "Algorithms",
            "Data Analysis",
        ):
            continue
        if contains(
            profile["projects"] + "\n" + profile["experience"], term
        ) and not any(contains(s, term) for s in skills):
            skills.append(term)
    profile["skills"] = ", ".join(dict.fromkeys(skills))
    return profile


def order(profile, description):
    skills = [s.strip() for s in profile.get("skills", "").split(",") if s.strip()]
    return sorted(skills, key=lambda s: not contains(description, s))


def render(profile, description):
    regular, bold = "Helvetica", "Helvetica-Bold"
    for folder, base in [
        ("C:/Windows/Fonts", "arial"),
        ("/usr/share/fonts/truetype/dejavu", "DejaVuSans"),
    ]:
        if Path(folder, base + ".ttf").exists():
            for alias, suffix in [
                ("Body", ""),
                ("Heading", "bd" if base == "arial" else "-Bold"),
            ]:
                pdfmetrics.registerFont(
                    TTFont(alias, str(Path(folder, base + suffix + ".ttf")))
                )
            regular, bold = "Body", "Heading"
            break
    width, height = A4
    for size in (10, 9.5, 9, 8.5, 8):
        data = io.BytesIO()
        c = Canvas(data, pagesize=A4)
        y = height - 32

        def write(text, font, pt, color="#17262b", gap=0):
            nonlocal y
            y -= gap
            for line in simpleSplit(text, font, pt, width - 70):
                if y < 30 + pt:
                    c.showPage()
                    y = height - 32
                y -= pt * 1.19
                c.setFont(font, pt)
                c.setFillColor(color)
                c.drawString(35, y, line)

        write(profile["name"], bold, 17)
        for group in [
            ("location", "email", "phone"),
            ("linkedin", "github", "portfolio"),
        ]:
            write(
                "  |  ".join(profile.get(k, "") for k in group if profile.get(k)),
                regular,
                size - 0.4,
            )
        for k in (
            "summary",
            "education",
            "skills",
            "experience",
            "projects",
            "achievements",
            "certifications",
        ):
            value = (
                ", ".join(order(profile, description))
                if k == "skills"
                else profile.get(k, "")
            )
            if value.strip():
                write(k.upper(), bold, size + 1, "#006650", 6)
                for line in re.sub(r"\n(?=[a-z])", " ", value).splitlines():
                    write(line, regular, size)
        pages = c.getPageNumber()
        c.save()
        if pages == 1:
            break
    return data.getvalue()
