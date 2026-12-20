
import PDFDocument from 'pdfkit';

const DOCUMENTS = {
  clearance: {
    title: 'BARANGAY CLEARANCE',
    subtitle: 'CERTIFICATION',
  },
  residency: {
    title: 'CERTIFICATE OF RESIDENCY',
    subtitle: 'CERTIFICATION',
  },
  indigency: {
    title: 'CERTIFICATE OF INDIGENCY',
    subtitle: 'CERTIFICATION',
  },
};

function formatDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Not available';

  return date.toLocaleDateString('en-PH', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Manila',
  });
}

function addField(doc, label, value) {
  doc.font('Helvetica-Bold')
    .fontSize(9)
    .fillColor('#64748b')
    .text(label.toUpperCase());

  doc.moveDown(0.25);
  doc.font('Helvetica')
    .fontSize(11)
    .fillColor('#172033')
    .text(value || 'Not provided');

  doc.moveDown(0.9);
}

export function buildCertificationPdf(request, release) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margins: { top: 55, bottom: 55, left: 65, right: 65 },
      info: {
        Title: DOCUMENTS[request.doc_type]?.title ?? 'Barangay Certification',
        Author: 'Barangay San Isidro e-Documents',
      },
    });

    const chunks = [];

    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const document = DOCUMENTS[request.doc_type] ?? {
      title: 'BARANGAY CERTIFICATION',
      subtitle: 'CERTIFICATION',
    };

    const navy = '#183153';
    const gold = '#bd9852';

    // Header
    doc.rect(0, 0, 595.28, 12).fill(navy);

    doc.moveDown(1.5);
    doc.font('Helvetica')
      .fontSize(10)
      .fillColor('#475569')
      .text('REPUBLIC OF THE PHILIPPINES', { align: 'center' });

    doc.moveDown(0.25);
    doc.font('Helvetica-Bold')
      .fontSize(15)
      .fillColor(navy)
      .text('BARANGAY SAN ISIDRO', { align: 'center' });

    doc.moveDown(0.25);
    doc.font('Helvetica')
      .fontSize(9)
      .fillColor('#475569')
      .text('OFFICE OF THE PUNONG BARANGAY', { align: 'center' });

    doc.moveDown(0.8);
    doc.moveTo(65, doc.y)
      .lineTo(530, doc.y)
      .lineWidth(1.5)
      .stroke(gold);

    doc.moveDown(2);

    // Certificate title
    doc.font('Helvetica-Bold')
      .fontSize(19)
      .fillColor(navy)
      .text(document.title, { align: 'center' });

    doc.moveDown(0.4);
    doc.font('Helvetica')
      .fontSize(9)
      .fillColor('#64748b')
      .text(document.subtitle, { align: 'center', characterSpacing: 2 });

    doc.moveDown(2);

    // Body
    doc.font('Times-Roman')
      .fontSize(13)
      .fillColor('#172033')
      .text('TO WHOM IT MAY CONCERN:', { align: 'left' });

    doc.moveDown(1.2);

    doc.font('Times-Roman')
      .fontSize(12)
      .fillColor('#172033')
      .text(
        `This is to certify that ${request.full_name}, with declared address at ${request.address}, was issued the above-mentioned barangay document upon request for the purpose stated below.`,
        {
          align: 'justify',
          lineGap: 7,
        },
      );

    doc.moveDown(1.5);

    // Details
    addField(doc, 'Name', request.full_name);
    addField(doc, 'Address', request.address);
    addField(doc, 'Purpose', request.purpose);
    addField(doc, 'Document', document.title);
    addField(doc, 'Queue Number', request.queue_number);

    doc.moveDown(0.5);

    doc.font('Times-Roman')
      .fontSize(11)
      .fillColor('#172033')
      .text(
        'This document is generated from the barangay e-Documents system. Its official validity is subject to verification and approval by the authorized barangay official.',
        {
          align: 'justify',
          lineGap: 5,
        },
      );

    doc.moveDown(2);

    // Issue details
    const issueY = doc.y;

    doc.font('Helvetica-Bold')
      .fontSize(9)
      .fillColor('#64748b')
      .text('DATE RELEASED');

    doc.moveDown(0.3);
    doc.font('Helvetica')
      .fontSize(11)
      .fillColor('#172033')
      .text(formatDate(release?.released_at));

    doc.moveDown(0.8);
    doc.font('Helvetica-Bold')
      .fontSize(9)
      .fillColor('#64748b')
      .text('RECEIVED BY');

    doc.moveDown(0.3);
    doc.font('Helvetica')
      .fontSize(11)
      .fillColor('#172033')
      .text(release?.receiver || 'Not recorded');

    // Signature area
    const signatureY = Math.max(doc.y + 55, issueY + 145);

    doc.moveTo(320, signatureY)
      .lineTo(510, signatureY)
      .lineWidth(0.8)
      .stroke('#334155');

    doc.font('Helvetica-Bold')
      .fontSize(10)
      .fillColor(navy)
      .text('PUNONG BARANGAY', 320, signatureY + 7, {
        width: 190,
        align: 'center',
      });

    doc.font('Helvetica')
      .fontSize(8)
      .fillColor('#64748b')
      .text('Authorized signature and official seal', 320, signatureY + 22, {
        width: 190,
        align: 'center',
      });

    // Footer
    doc.font('Helvetica')
      .fontSize(8)
      .fillColor('#64748b')
      .text(
        'Barangay San Isidro e-Documents | System-generated soft copy',
        65,
        765,
        { width: 465, align: 'center' },
      );

    doc.end();
  });
}
