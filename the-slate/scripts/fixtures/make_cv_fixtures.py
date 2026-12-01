#!/usr/bin/env python3
"""Generates the sample CVs used by the CV-reader tests (all people, numbers and companies are invented; example.* domains).
Run:  python3 scripts/fixtures/make_cv_fixtures.py     (needs reportlab, python-docx, Pillow and LibreOffice for the .doc)"""
import os, subprocess, shutil, tempfile
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas
from docx import Document
from docx.shared import Pt, Cm
from PIL import Image, ImageDraw, ImageFont

OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'src', 'domain', 'cv', 'fixtures')
os.makedirs(OUT, exist_ok=True)
W, H = A4

def pdf(name, blocks):
    """blocks: list of (x, y_from_top, text, font, size[, right_text]) drawn at absolute positions, like a designed CV."""
    c = canvas.Canvas(os.path.join(OUT, name), pagesize=A4)
    for b in blocks:
        x, y, t, f, s = b[:5]; c.setFont(f, s); c.drawString(x, H - y, t)
        if len(b) > 5: c.drawRightString(W - 40, H - y, b[5])
    c.save()

def lines_pdf(name, lines, x=50, y0=60, step=16):
    blocks = []; y = y0
    for ln in lines:
        if ln is None: y += step * 0.6; continue
        t, f, s = (ln if isinstance(ln, tuple) else (ln, 'Helvetica', 10))[:3]; right = ln[3] if isinstance(ln, tuple) and len(ln) > 3 else None
        blocks.append((x, y, t, f, s) + ((right,) if right else ())); y += step if s < 14 else step * 1.6
    pdf(name, blocks)

# 1. classic single column --------------------------------------------------------------------------------------------
lines_pdf('01-classic.pdf', [
    ('RAHUL SHARMA', 'Helvetica-Bold', 20), ('Vice President - Operations', 'Helvetica', 12),
    'Mobile: +91 98200 12345  |  Email: rahul.sharma@example.com', 'Mumbai, Maharashtra, India', None,
    ('PROFESSIONAL SUMMARY', 'Helvetica-Bold', 11), 'Operations leader with 18 years of experience in discrete manufacturing and supply chain.', None,
    ('EXPERIENCE', 'Helvetica-Bold', 11),
    ('ABC Industries Ltd, Mumbai', 'Helvetica-Bold', 10, 'Jan 2019 - Present'), ('Vice President - Operations', 'Helvetica-Oblique', 10),
    '- Led a 600-member team across three plants; cut cost of poor quality by 22%.', None,
    ('XYZ Engineering Pvt. Ltd., Pune', 'Helvetica-Bold', 10, 'Jun 2012 - Dec 2018'), ('General Manager - Plant', 'Helvetica-Oblique', 10),
    '- Commissioned a greenfield plant on time and within budget.', None,
    ('EDUCATION', 'Helvetica-Bold', 11), 'MBA, IIM Ahmedabad (2008)   |   B.E. Mechanical, VJTI Mumbai (2004)',
])

# 3. LinkedIn export style ----------------------------------------------------------------------------------------------
lines_pdf('03-linkedin.pdf', [
    ('Contact', 'Helvetica-Bold', 11), '+91 99999 11111 (Mobile)', 'karan.malhotra@example.com', 'www.linkedin.com/in/karanmalhotra (LinkedIn)', None,
    ('Top Skills', 'Helvetica-Bold', 11), 'Strategic Sourcing', 'Negotiation', 'Category Management', None,
    ('Karan Malhotra', 'Helvetica-Bold', 18), 'VP Sourcing at Godrej', 'Mumbai, Maharashtra, India', None,
    ('Summary', 'Helvetica-Bold', 11), 'Procurement leader focused on indirect spend transformation.', None,
    ('Experience', 'Helvetica-Bold', 11), ('Godrej', 'Helvetica-Bold', 11), 'VP Sourcing', 'April 2020 - Present (5 years 8 months)', 'Mumbai, Maharashtra, India', None,
    ('Hindustan Unilever', 'Helvetica-Bold', 11), 'Senior Manager Procurement', 'June 2014 - March 2020 (5 years 10 months)', None,
    ('Education', 'Helvetica-Bold', 11), 'SP Jain Institute of Management and Research',
])

# 4. Naukri style (headline block) ----------------------------------------------------------------------------------------
lines_pdf('04-naukri.pdf', [
    ('Anita Desai', 'Helvetica-Bold', 18), 'Senior Manager - Finance & Accounts at Syrma SGS Technology Ltd',
    'Location: Chennai   |   Phone: 98765 01234   |   anita.desai@example.com', None,
    ('Work Experience', 'Helvetica-Bold', 11), 'Senior Manager - Finance & Accounts', 'Syrma SGS Technology Ltd', 'Apr 2021 - Till date', None,
    'Manager - Finance', 'Larsen & Toubro Limited', 'May 2016 - Mar 2021',
])

# 5. Curriculum vitae, caps name, address with pin code, two numbers, "Since" format ----------------------------------------------
lines_pdf('05-cv-gurgaon.pdf', [
    ('CURRICULUM VITAE', 'Helvetica-Bold', 14), ('SANDEEP KUMAR VERMA', 'Helvetica-Bold', 16),
    'Flat 402, Sunrise Apartments, Sector 21, Gurgaon - 122001, Haryana', 'Cell: 09810012345, 0124-4012345   E-mail: sandeep.verma@example.org', None,
    ('CAREER OBJECTIVE', 'Helvetica-Bold', 11), 'To lead a national sales organisation in the FMCG sector.', None,
    ('WORK EXPERIENCE', 'Helvetica-Bold', 11), 'Since Aug 2021 : Head of Sales, Vedanta Foods Pvt Ltd, Gurugram',
    'Jul 2015 - Jul 2021 : Regional Sales Manager, Britannia Industries Limited, Delhi',
])

# 6. Gulf based ----------------------------------------------------------------------------------------------------------
lines_pdf('06-dubai.pdf', [
    ('Fatima Al Mansoori', 'Helvetica-Bold', 18), 'Chief Financial Officer  |  Dubai, UAE', '+971 50 123 4567  |  fatima.almansoori@example.ae', None,
    ('EXPERIENCE', 'Helvetica-Bold', 11), 'Emirates Logistics LLC - Chief Financial Officer - Jan 2020 - Present',
    'Gulf Trading Company LLC - Finance Director - 2013 - 2019',
])

# 7. Labelled form ---------------------------------------------------------------------------------------------------------
lines_pdf('07-labelled.pdf', [
    ('Name: Vikram Singh Rathore', 'Helvetica', 11), 'Current Designation: Regional Business Head', 'Current Organisation: Aditya Birla Retail Limited',
    'Current Location: Jaipur', 'Contact No.: +91-9414012345', 'Email ID: vikram.rathore@example.com', 'Notice Period: 60 days',
])

# 8. Minimal: no experience -------------------------------------------------------------------------------------------------
lines_pdf('08-minimal.pdf', [('Meera Iyer', 'Helvetica-Bold', 18), 'meera.iyer@example.com | 9000012345', 'Bengaluru', None, 'Fresh graduate seeking opportunities in finance.'])

# 9. Scanned (image only, no text layer) ---------------------------------------------------------------------------------------
img = Image.new('RGB', (1240, 1754), 'white'); d = ImageDraw.Draw(img)
try: fnt = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 36)
except Exception: fnt = ImageFont.load_default()
for i, t in enumerate(['SCANNED CANDIDATE', 'Mobile 98765 43210', 'scan@example.com', 'Experience: Manager, Some Company Ltd']): d.text((100, 120 + i * 70), t, fill='black', font=fnt)
tmp = os.path.join(tempfile.mkdtemp(), 'scan.png'); img.save(tmp)
c = canvas.Canvas(os.path.join(OUT, '09-scanned.pdf'), pagesize=A4); c.drawImage(tmp, 0, 0, W, H); c.save()

# 2. two-column sidebar DOCX (table) ----------------------------------------------------------------------------------------
doc = Document(); doc.styles['Normal'].font.size = Pt(10)
t = doc.add_table(rows=1, cols=2); t.autofit = False; L, R = t.rows[0].cells; L.width = Cm(6); R.width = Cm(11)
def para(cell, text, bold=False, size=10, first=False):
    p = cell.paragraphs[0] if first else cell.add_paragraph(); r = p.add_run(text); r.bold = bold; r.font.size = Pt(size); return p
para(L, 'PRIYA MENON', True, 16, True); para(L, 'CONTACT', True, 10); para(L, 'Phone: 98765 43210'); para(L, 'Alternate: 022 2555 0101'); para(L, 'priya.menon@example.com'); para(L, 'priya.m@home.example'); para(L, 'Chennai, Tamil Nadu')
para(L, 'SKILLS', True, 10); para(L, 'Strategic procurement'); para(L, 'Supplier development')
para(R, 'PROFILE', True, 11, True); para(R, 'Procurement head with 16 years in infrastructure and EPC.'); para(R, 'EXPERIENCE', True, 11)
para(R, 'Director - Procurement', True); para(R, 'Tata Projects Limited, Chennai'); para(R, 'Mar 2017 - Present'); para(R, 'Led a Rs 2,400 crore annual spend.'); para(R, 'Deputy General Manager - Purchase', True); para(R, 'Thermax Limited, Pune'); para(R, 'Jan 2010 - Feb 2017')
doc.save(os.path.join(OUT, '02-sidebar.docx'))

# 10. header-contact DOCX (contact details in the page header, like many templates) ------------------------------------------------
doc = Document(); sec = doc.sections[0]; sec.header.paragraphs[0].text = 'Mobile: +91 70000 12345 | Email: nikhil.rao@example.com | Hyderabad'
doc.add_paragraph().add_run('Nikhil Rao').bold = True; doc.add_paragraph('Chief Technology Officer')
doc.add_paragraph().add_run('Experience').bold = True; doc.add_paragraph('Chief Technology Officer, Zenith Fintech Pvt Ltd (2022 - Present)'); doc.add_paragraph('VP Engineering, Orbit Payments Private Limited (2017 - 2022)')
doc.save(os.path.join(OUT, '10-header-contact.docx'))

# 11. old binary .doc (converted by LibreOffice from a DOCX) -----------------------------------------------------------------------
doc = Document(); doc.add_paragraph().add_run('Suresh Pillai').bold = True; doc.add_paragraph('General Manager - Projects'); doc.add_paragraph('Mobile: 9447012345   Email: suresh.pillai@example.com'); doc.add_paragraph('Kochi, Kerala')
doc.add_paragraph().add_run('Experience').bold = True; doc.add_paragraph('Cochin Marine Services Ltd, Kochi    Feb 2018 - Present'); doc.add_paragraph('General Manager - Projects')
tmpd = tempfile.mkdtemp(); src = os.path.join(tmpd, '11-old-doc-format.docx'); doc.save(src)
subprocess.run(['soffice', '--headless', '--convert-to', 'doc', '--outdir', OUT, src], check=True, capture_output=True, timeout=120)
print('written:', sorted(os.listdir(OUT)))
