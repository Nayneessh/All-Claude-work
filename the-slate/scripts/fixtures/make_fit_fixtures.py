#!/usr/bin/env python3
"""Turns the made-up job descriptions and CVs in src/domain/scoring/fixtures.ts into real PDF / Word files for the end-to-end test of
candidate fit scores (upload a JD, upload CVs, see them ranked). Invented people and companies only.
Run:  python3 scripts/fixtures/make_fit_fixtures.py     (needs reportlab and python-docx)"""
import os, re, textwrap
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas
from docx import Document

HERE = os.path.dirname(__file__)
SRC = os.path.join(HERE, '..', '..', 'src', 'domain', 'scoring', 'fixtures.ts')
OUT = os.path.join(HERE, '..', '..', 'src', 'domain', 'scoring', 'files')
os.makedirs(OUT, exist_ok=True)
texts = dict(re.findall(r'export const (\w+) = `(.*?)`;', open(SRC, encoding='utf-8').read(), re.S))
W, H = A4

def to_pdf(name, text):
    c = canvas.Canvas(os.path.join(OUT, name), pagesize=A4); y = H - 50; c.setFont('Helvetica', 9.5)
    for raw in text.split('\n'):
        for line in (textwrap.wrap(raw, 118) or ['']):
            if y < 50: c.showPage(); c.setFont('Helvetica', 9.5); y = H - 50
            c.drawString(45, y, line); y -= 13
    c.save()

def to_docx(name, text):
    d = Document()
    for raw in text.split('\n'): d.add_paragraph(raw)
    d.save(os.path.join(OUT, name))

to_pdf('jd-cfo.pdf', texts['JD_CFO']); to_pdf('jd-dev.pdf', texts['JD_DEV'])
to_pdf('cv-cfo-strong.pdf', texts['CV_CFO_STRONG']); to_docx('cv-cfo-good.docx', texts['CV_CFO_GOOD']); to_pdf('cv-cfo-partial.pdf', texts['CV_CFO_PARTIAL']); to_pdf('cv-dev.pdf', texts['CV_DEV'])
print('written', sorted(os.listdir(OUT)))
