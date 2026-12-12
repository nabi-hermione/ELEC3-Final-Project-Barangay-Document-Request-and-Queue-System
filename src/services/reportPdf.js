// Monthly report as a PDF (pdfkit), in the same peach theme as the web pages.
// buildReportPdf() returns a Promise that resolves with the PDF as a Buffer.
import PDFDocument from 'pdfkit';

// Same colours as public/css/style.css (peach theme)
const C = {
  text: '#2a1f18', muted: '#66574b', border: '#eee3d8', card: '#fcf9f5',
  primary: '#f2c6a5', primarySoft: '#fbebdf', link: '#9a4a1f', accent: '#b9d6c4',
  okSoft: '#e2f3e8', ok: '#1f6b43', warnSoft: '#fcf0d8', warn: '#7a4a00',
  infoSoft: '#e3eef8', info: '#1d4f7a', stoneSoft: '#f1ece3', stone: '#66574b',
};

const DOC_NAMES = {
  clearance: 'Barangay Clearance',
  residency: 'Certificate of Residency',
  indigency: 'Certificate of Indigency',
};
const STATUS = {
  submitted: { name: 'Submitted', color: C.stone, soft: C.stoneSoft },
  for_payment: { name: 'For payment', color: C.warn, soft: C.warnSoft },
  ready: { name: 'Ready for release', color: C.info, soft: C.infoSoft },
  released: { name: 'Released', color: C.ok, soft: C.okSoft },
};

// The built-in PDF fonts have no peso sign, so the PDF writes "PHP"
const money = (n) => `PHP ${Number(n).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function monthLabel(month) {
  return new Date(`${month}-01T00:00:00Z`).toLocaleString('en-PH', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

// The logo from public/img/logo.svg, drawn with shapes (viewBox 64 x 64)
function drawLogo(doc, x, y, size) {
  const s = size / 64;
  const X = (v) => x + v * s;
  const Y = (v) => y + v * s;
  doc.save();
  doc.circle(X(32), Y(32), 31 * s).fill(C.link);
  doc.circle(X(32), Y(32), 26.5 * s).lineWidth(1.5 * s).stroke(C.primary);
  doc.polygon([X(15), Y(26)], [X(32), Y(15)], [X(49), Y(26)]).fill('#ffffff');
  doc.circle(X(32), Y(22), 2.2 * s).fill(C.link);
  doc.roundedRect(X(17), Y(27.5), 30 * s, 3 * s, s).fill('#ffffff');
  for (const cx of [19.5, 26.5, 33.5, 40.5]) doc.roundedRect(X(cx), Y(32), 4 * s, 12 * s, s).fill('#ffffff');
  doc.roundedRect(X(16), Y(45.5), 32 * s, 3 * s, s).fill('#ffffff');
  doc.roundedRect(X(15), Y(49.5), 34 * s, 3 * s, s).fill(C.accent);
  doc.restore();
}

function statCard(doc, { x, y, w, label, value, fill }) {
  doc.roundedRect(x, y, w, 74, 14).fill(fill);
  doc.fillColor(C.muted).font('Helvetica').fontSize(10).text(label, x + 16, y + 16, { width: w - 32 });
  doc.fillColor(C.text).font('Helvetica-Bold').fontSize(24).text(value, x + 16, y + 34, { width: w - 32 });
}

// One section: a heading and a row per item with a bar that shows its share of the total
function barTable(doc, { title, rows, total, x, y, w }) {
  doc.fillColor(C.text).font('Helvetica-Bold').fontSize(13).text(title, x, y);
  let top = y + 24;
  const rowH = 34;
  doc.roundedRect(x, top, w, rows.length * rowH + 8, 14).lineWidth(1).fillAndStroke(C.card, C.border);
  top += 4;
  const nameW = 170;
  const barX = x + 16 + nameW;
  const barW = w - nameW - 120;
  rows.forEach((r, i) => {
    const ry = top + i * rowH;
    if (i > 0) doc.moveTo(x + 12, ry).lineTo(x + w - 12, ry).lineWidth(0.6).stroke(C.border);
    if (r.dot) doc.circle(x + 20, ry + rowH / 2, 3.5).fill(r.dot);
    doc.fillColor(C.text).font('Helvetica').fontSize(10.5)
      .text(r.name, x + (r.dot ? 30 : 16), ry + 11, { width: nameW - 14, lineBreak: false, ellipsis: true });
    const share = total ? r.count / total : 0;
    doc.roundedRect(barX, ry + 11, barW, 10, 5).fill(C.primarySoft);
    if (share > 0) doc.roundedRect(barX, ry + 11, Math.max(10, barW * share), 10, 5).fill(r.bar ?? C.primary);
    doc.fillColor(C.text).font('Helvetica-Bold').fontSize(10.5)
      .text(String(r.count), barX + barW + 12, ry + 11, { width: 40, align: 'right' });
    doc.fillColor(C.muted).font('Helvetica').fontSize(9)
      .text(`${Math.round(share * 100)}%`, barX + barW + 56, ry + 12, { width: 36, align: 'right' });
  });
  return top + rows.length * rowH + 4;
}

export function buildReportPdf(report, { generatedAt = new Date() } = {}) {
  return new Promise((resolve, reject) => {
    if (!report || !/^\d{4}-\d{2}$/.test(report.month ?? '')) {
      reject(new Error('A monthly report is needed to make the PDF'));
      return;
    }
    const doc = new PDFDocument({
      size: 'A4', margin: 48,
      info: { Title: `Monthly report ${report.month}`, Author: 'Barangay San Isidro e-Documents' },
    });
    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const left = 48;
    const width = doc.page.width - 96;

    // header band with the logo
    doc.rect(0, 0, doc.page.width, 104).fill(C.primarySoft);
    doc.rect(0, 104, doc.page.width, 3).fill(C.primary);
    drawLogo(doc, left, 26, 52);
    doc.fillColor(C.text).font('Helvetica-Bold').fontSize(17).text('Barangay San Isidro', left + 66, 34);
    doc.fillColor(C.link).font('Helvetica-Bold').fontSize(8.5)
      .text('E-DOCUMENTS  ·  MONTHLY REPORT', left + 66, 56, { characterSpacing: 1.2 });
    const stamp = generatedAt.toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Manila' });
    doc.fillColor(C.muted).font('Helvetica').fontSize(9)
      .text(`Generated ${stamp}`, left, 40, { width, align: 'right' });

    // title
    doc.fillColor(C.text).font('Helvetica-Bold').fontSize(26).text(`Monthly report`, left, 136);
    doc.fillColor(C.muted).font('Helvetica').fontSize(13).text(monthLabel(report.month), left, 168);

    // stat cards
    const gap = 16;
    const cardW = (width - gap) / 2;
    statCard(doc, { x: left, y: 200, w: cardW, label: 'Total requests', value: String(report.total), fill: C.primarySoft });
    statCard(doc, { x: left + cardW + gap, y: 200, w: cardW, label: 'Fees collected (test mode)', value: money(report.totalFees), fill: C.okSoft });

    let y = 300;
    if (report.total === 0) {
      doc.roundedRect(left, y, width, 60, 14).fill(C.card);
      doc.fillColor(C.muted).font('Helvetica').fontSize(11)
        .text(`No requests were made in ${monthLabel(report.month)}.`, left + 18, y + 24, { width: width - 36 });
      y += 80;
    } else {
      const docRows = Object.entries(report.byType)
        .sort((a, b) => b[1] - a[1])
        .map(([k, count]) => ({ name: DOC_NAMES[k] ?? k, count }));
      y = barTable(doc, { title: 'Requests by document', rows: docRows, total: report.total, x: left, y, w: width }) + 24;

      const order = Object.keys(STATUS);
      const statusRows = Object.entries(report.byStatus)
        .sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]))
        .map(([k, count]) => ({ name: STATUS[k]?.name ?? k, count, dot: STATUS[k]?.color ?? C.muted, bar: STATUS[k]?.soft === C.stoneSoft ? '#dccbbb' : C.primary }));
      y = barTable(doc, { title: 'Requests by status', rows: statusRows, total: report.total, x: left, y, w: width }) + 24;
    }

    // test-mode note
    doc.roundedRect(left, y, width, 56, 12).fill(C.warnSoft);
    doc.fillColor(C.warn).font('Helvetica-Bold').fontSize(9.5)
      .text('TEST MODE', left + 16, y + 12)
      .font('Helvetica').fontSize(9.5)
      .text('Fees are from HitPay sandbox payments. No real money was charged. Fees count requests that are ready or released.',
        left + 16, y + 26, { width: width - 32 });

    // footer (bottom margin off, so text near the edge does not start a new page)
    doc.page.margins.bottom = 0;
    const fy = doc.page.height - 64;
    doc.moveTo(left, fy).lineTo(left + width, fy).lineWidth(0.8).stroke(C.border);
    doc.fillColor(C.muted).font('Helvetica').fontSize(8.5)
      .text('Barangay San Isidro e-Documents · Barangay Document Request and Queue System', left, fy + 10, { width: width - 80, lineBreak: false })
      .text('Page 1 of 1', left, fy + 10, { width, align: 'right', lineBreak: false });

    doc.end();
  });
}
