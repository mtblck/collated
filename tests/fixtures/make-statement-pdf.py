# Makes tests/fixtures/statement.pdf (#221): an account statement whose
# table of 60 rows runs over two pages with its header row repeated and a
# page number at the foot of each page, for the Excel export. Run from the
# repository root: python3 tests/fixtures/make-statement-pdf.py
from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

styles = getSampleStyleSheet()
rows = [['Date', 'Description', 'Amount', 'Balance']]
balance = 1000.0
for i in range(60):
    amount = -45.2 if i % 3 else 1250.0
    balance += amount
    rows.append([f'2026-11-{i % 28 + 1:02d}', f'Item {i + 1}', f'{amount:,.2f}', f'{balance:,.2f}'])


def footer(canvas, doc):
    canvas.setFont('Helvetica', 9)
    canvas.drawCentredString(306, 30, f'Page {doc.page}')


table = Table(rows, colWidths=[100, 200, 90, 90], repeatRows=1)
table.setStyle(TableStyle([('ALIGN', (2, 0), (-1, -1), 'RIGHT'), ('LINEBELOW', (0, 0), (-1, 0), 1, colors.black)]))
SimpleDocTemplate('tests/fixtures/statement.pdf', pagesize=letter, title='Statement').build(
    [Paragraph('Account statement', styles['Title']), Paragraph('November 2026, in dollars.', styles['Normal']), Spacer(1, 12), table],
    onFirstPage=footer,
    onLaterPages=footer,
)
