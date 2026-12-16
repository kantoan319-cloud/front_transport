import type { jsPDF } from 'jspdf'
import type { IZRecord } from './api'
import { imageToDataUrl } from '../documentPdf'

export type AttestationDocumentType = 'capacite' | 'receveur'

const MONTHS_FR = [
  'Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin',
  'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre',
]

const clean = (value: unknown) => String(value ?? '').replace(/\s+/g, ' ').trim()

/** Date ISO (AAAA-MM-JJ) écrite comme dans les modèles : « 03 Mai 2016 ». */
export function frenchDate(value: unknown, fallback?: unknown): string {
  const raw = clean(value)
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw)
  if (match) {
    const monthName = MONTHS_FR[Number(match[2]) - 1]
    const day = Number(match[3])
    if (monthName && day >= 1 && day <= 31) {
      return `${String(day).padStart(2, '0')} ${monthName} ${match[1]}`
    }
  }
  return raw || clean(fallback)
}

export interface AttestationDocumentData {
  type: AttestationDocumentType
  headerNumber: string
  nom: string
  prenoms: string
  birthDate: string
  birthPlace: string
  permisNumero: string
  permisCategorie: string
  permisDelivreLe: string
  permisDelivreLieu: string
  cin: string
  cinDelivreLe: string
  cinDelivreLieu: string
  examDate: string
  certificateNumber: string
  validUntil: string
}

export function attestationDocumentData(type: AttestationDocumentType, row: IZRecord): AttestationDocumentData {
  const headerNumber = clean(row.numero_attestation)
    || (type === 'receveur' ? clean(row.numero_attestation_receveur) : '')
  const certificateNumber = type === 'capacite'
    ? clean(row.numero_certificat) || clean(row.numero_attestation)
    : clean(row.numero_attestation_receveur) || clean(row.numero_attestation)
  return {
    type,
    headerNumber: headerNumber.replace(/^n\s*[°º]\s*/i, ''),
    nom: clean(row.nom),
    prenoms: clean(row.prenoms),
    birthDate: frenchDate(row.date_naissance, row.naissance_texte),
    birthPlace: clean(row.lieu_naissance),
    permisNumero: clean(row.permis_numero),
    permisCategorie: clean(row.permis_categorie),
    permisDelivreLe: frenchDate(row.permis_delivre_le, row.permis_delivre_texte),
    permisDelivreLieu: clean(row.permis_delivre_lieu),
    cin: clean(row.cin),
    cinDelivreLe: frenchDate(row.cin_delivree_le, row.cin_texte),
    cinDelivreLieu: clean(row.cin_delivree_lieu),
    examDate: frenchDate(row.date_examen, row.date_examen_texte),
    certificateNumber,
    validUntil: frenchDate(row.valable_jusquau, row.valable_texte),
  }
}

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[character] as string))

const documentTitle = (type: AttestationDocumentType) =>
  type === 'capacite' ? 'Attestation de capacité' : 'Attestation de receveur'

const holderName = (data: AttestationDocumentData) =>
  [data.nom, data.prenoms].filter(Boolean).join(' ') || 'titulaire'

function htmlValue(value: string): string {
  if (value) return `<span class="att-u">${escapeHtml(value)}</span>`
  return '<span class="att-u att-blank">&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;</span>'
}

/** Page A4 « Attestation provisoire » d'après les modèles CAP.docx et ATT.docx. */
export function buildAttestationHtml(
  type: AttestationDocumentType,
  row: IZRecord,
  logoUrl = `${window.location.origin}/brand/logo-commune.png`,
): string {
  const data = attestationDocumentData(type, row)
  const body = type === 'capacite'
    ? `
      <p><strong>NOM :</strong> ${htmlValue(data.nom)} <strong>PRENOMS :</strong> ${htmlValue(data.prenoms)}</p>
      <p><strong>DATE ET LIEU DE NAISSANCE :</strong> ${htmlValue(data.birthDate)} <strong>à</strong> ${htmlValue(data.birthPlace)}</p>
      <p><strong>PERMIS DE CONDUIRE N°</strong> ${htmlValue(data.permisNumero)} <strong>CATEGORIE :</strong> ${htmlValue(data.permisCategorie)}</p>
      <p><strong>DELIVRE LE :</strong> ${htmlValue(data.permisDelivreLe)} <strong>A :</strong> ${htmlValue(data.permisDelivreLieu)}</p>
      <p>A subi avec succès l’examen du ${htmlValue(data.examDate)} pour l’obtention du <strong>CERTIFICAT DE CAPACITE</strong> sous le N° ${htmlValue(data.certificateNumber)}</p>
      <p class="att-just">En foi de quoi, la présente attestation provisoire, lui est délivré pour servir et valoir de droit.</p>
      <p><strong>Valable jusqu’au</strong> ${htmlValue(data.validUntil)}</p>`
    : `
      <p><strong>NOM :</strong> ${htmlValue(data.nom)} <strong>PRENOMS :</strong> ${htmlValue(data.prenoms)}</p>
      <p><strong>DATE ET LIEU DE NAISSANCE :</strong> ${htmlValue(data.birthDate)} <strong>à :</strong> ${htmlValue(data.birthPlace)}</p>
      <p><strong>CIN N° :</strong> ${htmlValue(data.cin)} <strong>du :</strong> ${htmlValue(data.cinDelivreLe)} <strong>à</strong> ${htmlValue(data.cinDelivreLieu)}</p>
      <p>A subi avec succès l’examen du ${htmlValue(data.examDate)} pour l’obtention d’une <strong>ATTESTATION RECEVEUR</strong> sous le N° ${htmlValue(data.certificateNumber)}</p>
      <p class="att-just">En foi de quoi, la présente attestation provisoire, lui est délivré pour servir et valoir de droit.</p>
      <p><strong>Valable jusqu’au</strong> ${htmlValue(data.validUntil)}</p>`
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${escapeHtml(documentTitle(type))} — ${escapeHtml(holderName(data))}</title>
    <style>
      @page { size: A4; margin: 13mm 14mm 14mm; }
      * { box-sizing: border-box; }
      html, body { margin: 0; padding: 0; }
      body { font-family: "Times New Roman", Times, serif; color: #000; font-size: 12pt; }
      .att-sheet { position: relative; }
      .att-logo { position: absolute; top: 0; left: 0; height: 25mm; width: auto; }
      .att-head { text-align: center; padding: 0 32mm; line-height: 1.3; }
      .att-rep { font-weight: 700; font-size: 12.5pt; }
      .att-devise, .att-stars { font-size: 10pt; }
      .att-min { font-size: 9.5pt; }
      .att-num { margin-top: 4mm; font-size: 10.5pt; font-weight: 700; }
      .att-requests { margin-top: 2mm; text-align: right; font-weight: 700; font-size: 11pt; line-height: 1.5; }
      .att-title { margin: 7mm 0 0; text-align: center; font-size: 13.5pt; font-weight: 700; text-decoration: underline; text-underline-offset: 2px; }
      .att-body { margin-top: 7mm; font-size: 12pt; line-height: 1.95; }
      .att-body p { margin: 0 0 2.2mm; }
      .att-just { text-align: justify; }
      .att-u { border-bottom: 1px solid #000; padding: 0 2px; white-space: pre-wrap; }
      .att-blank { white-space: nowrap; }
      .att-sign { margin-top: 9mm; text-align: right; padding-right: 6mm; }
      @media print { body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }
    </style></head><body><div class="att-sheet">
      <img class="att-logo" src="${escapeHtml(logoUrl)}" alt="Armoiries de la Commune urbaine d’Antsirabe">
      <header class="att-head">
        <div class="att-rep">REPOBLIKAN’I MADAGASIKARA</div>
        <div class="att-devise">Fitiavana – Tanindrazana – Fandrosoana</div>
        <div class="att-stars">*************</div>
        <div class="att-min">MINISTERE DE L’INTERIEUR ET DE LA DECENTRALISATION</div>
        <div class="att-min">COMMUNE URBAINE ANTSIRABE</div>
        <div class="att-min">SECRETARIAT GENERAL</div>
        <div class="att-min">DIRECTION TECHNIQUE</div>
        <div class="att-min">SERVICE TRANSPORT URBAIN</div>
        <div class="att-num">N° ${htmlValue(data.headerNumber)}</div>
      </header>
      <div class="att-requests">
        <div>RENOUVELLEMENT</div>
        <div>NOUVELLE DEMANDE</div>
        <div>DUPLICATA</div>
      </div>
      <h1 class="att-title">ATTESTATION PROVISOIRE</h1>
      <div class="att-body">${body}
      </div>
      <div class="att-sign"><strong>Antsirabe le,</strong> ${htmlValue('')}</div>
    </div>
    <script>window.addEventListener('load', () => setTimeout(() => window.print(), 350));</script>
    </body></html>`
}

/** Ouvre la page d'impression. Renvoie false si la fenêtre est bloquée. */
export function printAttestationDocument(type: AttestationDocumentType, row: IZRecord): boolean {
  const printWindow = window.open('', '_blank')
  if (!printWindow) return false
  printWindow.opener = null
  printWindow.document.write(buildAttestationHtml(type, row))
  printWindow.document.close()
  return true
}

async function loadJsPdf() {
  const { jsPDF: JsPdf } = await import('jspdf')
  return JsPdf
}

interface PdfRun {
  text: string
  bold?: boolean
  underline?: boolean
}

/** Écrit une suite de morceaux (gras/souligné) avec retour à la ligne automatique. */
function drawParagraph(
  doc: jsPDF,
  runs: PdfRun[],
  x: number,
  y: number,
  maxWidth: number,
  fontSize: number,
  lineHeight: number,
): number {
  const tokens: { text: string; bold: boolean; underline: boolean }[] = []
  for (const run of runs) {
    for (const part of run.text.split(/(\s+)/)) {
      if (part) tokens.push({ text: part, bold: Boolean(run.bold), underline: Boolean(run.underline) })
    }
  }
  let cursorX = x
  let cursorY = y
  let lineHasContent = false
  for (const token of tokens) {
    doc.setFont('times', token.bold ? 'bold' : 'normal')
    doc.setFontSize(fontSize)
    if (/^\s+$/.test(token.text)) {
      if (lineHasContent) cursorX += doc.getTextWidth(' ')
      continue
    }
    const width = doc.getTextWidth(token.text)
    if (lineHasContent && cursorX + width > x + maxWidth) {
      cursorY += lineHeight
      cursorX = x
      lineHasContent = false
    }
    doc.text(token.text, cursorX, cursorY)
    if (token.underline) {
      doc.setDrawColor(0)
      doc.setLineWidth(0.2)
      doc.line(cursorX, cursorY + 1, cursorX + width, cursorY + 1)
    }
    cursorX += width
    lineHasContent = true
  }
  return cursorY
}

const PDF_BLANK = '....................'
const label = (text: string): PdfRun => ({ text, bold: true })
const value = (text: string): PdfRun => ({ text: text || PDF_BLANK, underline: true })
const plain = (text: string): PdfRun => ({ text })

function slug(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase()
}

/** Télécharge l'attestation en PDF A4 (même modèle que l'impression). */
export async function downloadAttestationDocument(type: AttestationDocumentType, row: IZRecord): Promise<void> {
  const data = attestationDocumentData(type, row)
  const JsPdf = await loadJsPdf()
  const doc = new JsPdf({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true })
  const pageWidth = doc.internal.pageSize.getWidth()
  const center = pageWidth / 2
  const left = 16
  const right = pageWidth - 16

  const logo = await imageToDataUrl('/brand/logo-commune.png')
  if (logo) {
    try {
      const logoHeight = 24
      doc.addImage(logo, 'PNG', left, 11, logoHeight * (108 / 136), logoHeight)
    } catch {
      // Le logo est optionnel : l'attestation reste lisible sans lui.
    }
  }

  doc.setTextColor(0)
  doc.setFont('times', 'bold')
  doc.setFontSize(13)
  doc.text('REPOBLIKAN’I MADAGASIKARA', center, 18, { align: 'center' })
  doc.setFont('times', 'normal')
  doc.setFontSize(10)
  doc.text('Fitiavana – Tanindrazana – Fandrosoana', center, 22.6, { align: 'center' })
  doc.text('*************', center, 26.6, { align: 'center' })
  doc.setFontSize(9)
  const ministry = [
    'MINISTERE DE L’INTERIEUR ET DE LA DECENTRALISATION',
    'COMMUNE URBAINE ANTSIRABE',
    'SECRETARIAT GENERAL',
    'DIRECTION TECHNIQUE',
    'SERVICE TRANSPORT URBAIN',
  ]
  ministry.forEach((line, index) => doc.text(line, center, 31.8 + index * 4, { align: 'center' }))
  doc.setFont('times', 'bold')
  doc.setFontSize(10.5)
  doc.text(`N° ${data.headerNumber || PDF_BLANK}`, center, 54.5, { align: 'center' })

  doc.setFontSize(11)
  for (const [index, line] of ['RENOUVELLEMENT', 'NOUVELLE DEMANDE', 'DUPLICATA'].entries()) {
    doc.text(line, right, 62 + index * 5.2, { align: 'right' })
  }

  const title = 'ATTESTATION PROVISOIRE'
  doc.setFontSize(13.5)
  doc.text(title, center, 82, { align: 'center' })
  doc.setDrawColor(0)
  doc.setLineWidth(0.35)
  const titleWidth = doc.getTextWidth(title)
  doc.line(center - titleWidth / 2, 83.6, center + titleWidth / 2, 83.6)

  const fontSize = 11.5
  const lineHeight = 8.2
  const maxWidth = right - left
  let y = 99
  const lines: PdfRun[][] = type === 'capacite'
    ? [
        [label('NOM : '), value(data.nom), label('   PRENOMS : '), value(data.prenoms)],
        [label('DATE ET LIEU DE NAISSANCE : '), value(data.birthDate), label(' à '), value(data.birthPlace)],
        [label('PERMIS DE CONDUIRE N° '), value(data.permisNumero), label(' CATEGORIE : '), value(data.permisCategorie)],
        [label('DELIVRE LE : '), value(data.permisDelivreLe), label(' A : '), value(data.permisDelivreLieu)],
        [
          plain('A subi avec succès l’examen du '), value(data.examDate),
          plain(' pour l’obtention du '), label('CERTIFICAT DE CAPACITE'),
          plain(' sous le N° '), value(data.certificateNumber),
        ],
        [plain('En foi de quoi, la présente attestation provisoire, lui est délivré pour servir et valoir de droit.')],
        [label('Valable jusqu’au '), value(data.validUntil)],
      ]
    : [
        [label('NOM : '), value(data.nom), label('   PRENOMS : '), value(data.prenoms)],
        [label('DATE ET LIEU DE NAISSANCE : '), value(data.birthDate), label(' à : '), value(data.birthPlace)],
        [label('CIN N° : '), value(data.cin), label(' du : '), value(data.cinDelivreLe), label(' à '), value(data.cinDelivreLieu)],
        [
          plain('A subi avec succès l’examen du '), value(data.examDate),
          plain(' pour l’obtention d’une '), label('ATTESTATION RECEVEUR'),
          plain(' sous le N° '), value(data.certificateNumber),
        ],
        [plain('En foi de quoi, la présente attestation provisoire, lui est délivré pour servir et valoir de droit.')],
        [label('Valable jusqu’au '), value(data.validUntil)],
      ]

  for (const runs of lines) {
    y = drawParagraph(doc, runs, left, y, maxWidth, fontSize, lineHeight)
    y += 4.2
  }

  doc.setFont('times', 'bold')
  doc.setFontSize(11.5)
  const signY = Math.min(y + 12, 262)
  doc.text(`Antsirabe le, ${PDF_BLANK}`, right, signY, { align: 'right' })

  const base = `attestation-${type}-${slug(data.nom) || 'titulaire'}${data.prenoms ? `-${slug(data.prenoms)}` : ''}`
  doc.save(`${base || `attestation-${type}`}.pdf`)
}
