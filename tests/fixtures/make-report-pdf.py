# Makes tests/fixtures/report.pdf (#221): a short report with headings, lists,
# a table and a chart, written in Word form with python-docx, then
# converted by LibreOffice. Run in an empty folder:
#   python3 make-report-pdf.py && soffice --headless --convert-to pdf report.docx
import docx, sys
from docx.shared import Pt, Inches
from PIL import Image
im = Image.new('RGB', (400, 200), (30, 120, 200)); im.save('chart.png')
d = docx.Document()
d.add_heading('Quarterly report', level=1)
d.add_paragraph('This report covers the third quarter. Sales grew in every region, and the new shop opened on time. The numbers below are in thousands of dollars and include returns.')
d.add_heading('Highlights', level=2)
for t in ['Sales up 12 percent', 'Two new hires', 'Costs held flat']:
    d.add_paragraph(t, style='List Bullet')
d.add_heading('Steps for next quarter', level=2)
for t in ['Open the second shop', 'Hire a manager']:
    d.add_paragraph(t, style='List Number')
d.add_heading('Sales by region', level=2)
t = d.add_table(rows=4, cols=3)
rows = [('Region','Q2','Q3'),('North','1,200','1,350.50'),('South','980','1,020'),('West','-45','12%')]
for r, row in enumerate(rows):
    for c, v in enumerate(row): t.cell(r, c).text = v
d.add_paragraph('A short paragraph after the table, with a word that is long enough to wrap onto the next line of the page when the text keeps going for a while.')
d.add_picture('chart.png', width=Inches(3))
d.add_paragraph('The chart above shows the trend.')
d.save('report.docx')
