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

function htmlValue(value: string, cls = '', blankWidth = '38mm'): string {
  if (value) return `<span class="${cls}">${escapeHtml(value)}</span>`
  return `<span class="att-blank ${cls}" style="min-width:${blankWidth}">&nbsp;</span>`
}

/** Page A4 « Attestation provisoire » identique aux modèles Word CAP/ATT. */
export function buildAttestationHtml(
  type: AttestationDocumentType,
  row: IZRecord,
  photo: string | null = null,
  logoUrl = `${window.location.origin}/brand/logo-commune.png`,
): string {
  const data = attestationDocumentData(type, row)
  const slash = data.headerNumber.indexOf('/')
  const numberFirst = slash > 0 ? data.headerNumber.slice(0, slash) : data.headerNumber
  const numberRest = slash > 0 ? data.headerNumber.slice(slash) : ''
  const headerNumber = numberFirst
    ? `<strong>${escapeHtml(numberFirst)}</strong>${escapeHtml(numberRest)}`
    : '<span class="att-blank" style="min-width:40mm">&nbsp;</span>'
  const body = type === 'capacite'
    ? `
      <div class="att-row"><div class="att-c1"><span>NOM : </span>${htmlValue(data.nom, 'b14', '50mm')}</div><div><span>PRENOMS : </span>${htmlValue(data.prenoms, 'b12', '45mm')}</div></div>
      <p><span>DATE ET LIEU DE NAISSANCE : </span>${htmlValue(data.birthDate, 'b13', '35mm')}<span class="b13"> à </span>${htmlValue(data.birthPlace, 'b13', '35mm')}</p>
      <div class="att-row"><div class="att-c1"><span>PERMIS DE CONDUIRE </span><span class="b12">N° </span>${htmlValue(data.permisNumero, 'b12', '38mm')}</div><div><span>CATEGORIE : </span>${htmlValue(data.permisCategorie, 'b13', '24mm')}</div></div>
      <div class="att-row"><div class="att-c1"><span>DELIVRE LE : </span>${htmlValue(data.permisDelivreLe, 'b13', '38mm')}</div><div><span>A : </span>${htmlValue(data.permisDelivreLieu, 'b13', '40mm')}</div></div>
      <div class="att-exam">A subi avec succès l’examen du ${htmlValue(data.examDate, 'b14', '35mm')} pour l’obtention du<br><strong>CERTIFICAT DE CAPACITE</strong><span> sous le N° </span>${htmlValue(data.certificateNumber, 'b18', '55mm')}</div>
      <p class="att-foi">En foi de quoi, la présente attestation provisoire, lui est délivré pour servir et valoir de droit.</p>
      <div class="att-gap"></div>
      <p class="att-valable"><span>Valable jusqu’au </span>${htmlValue(data.validUntil, 'b16', '40mm')}</p>`
    : `
      <div class="att-row"><div class="att-c1"><span>NOM : </span>${htmlValue(data.nom, 'b14', '50mm')}</div><div><span>PRENOMS : </span>${htmlValue(data.prenoms, 'b14', '45mm')}</div></div>
      <p><span class="b12">DATE ET LIEU DE NAISSANCE</span><span class="b12"> : </span>${htmlValue(data.birthDate, 'b14', '35mm')}<span class="b12"> à : </span>${htmlValue(data.birthPlace, 'b14', '35mm')}</p>
      <div class="att-row"><div class="att-c1b"><span>CIN N° : </span>${htmlValue(data.cin, 'b14', '38mm')}</div><div><span>du : </span>${htmlValue(data.cinDelivreLe, 'b14', '35mm')}<span> à </span>${htmlValue(data.cinDelivreLieu, 'b14', '30mm')}</div></div>
      <div class="att-exam">A subi avec succès l’examen du ${htmlValue(data.examDate, 'b14', '35mm')} pour l’obtention d’une<br><strong>ATTESTATION RECEVEUR</strong><span> sous le N° </span>${htmlValue(data.certificateNumber, 'b14', '50mm')}</div>
      <p class="att-foi">En foi de quoi, la présente attestation provisoire, lui est délivré pour servir et valoir de droit.</p>
      <p class="att-valable"><span>Valable jusqu’au : </span>${htmlValue(data.validUntil, 'b14', '40mm')}</p>`

  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${escapeHtml(documentTitle(type))} — ${escapeHtml(holderName(data))}</title>
    <style>
      @page { size: A4; margin: 0; }
      * { box-sizing: border-box; }
      html, body { margin: 0; padding: 0; }
      body { font-family: "Times New Roman", Times, serif; color: #000; font-size: 11pt; background: #fff; }
      .att-sheet { position: relative; width: 210mm; min-height: 296mm; padding: 10mm 5mm 10mm 15mm; overflow: hidden; border: 0.3mm solid #000; }
      .att-photo { position: absolute; top: 6.8mm; right: 5mm; width: 40mm; height: 40mm; border: 1pt solid #000; background: #fff; display: flex; align-items: center; justify-content: center; overflow: hidden; }
      .att-photo img { display: block; max-width: 38.4mm; max-height: 38.4mm; width: auto; height: auto; object-fit: contain; }
      .att-top { text-align: center; line-height: 3.6mm; }
      .att-cols { display: flex; align-items: flex-start; gap: 12.5mm; }
      .att-left { width: 65mm; flex: none; text-align: center; font-size: 9pt; line-height: 3.65mm; }
      .att-left .att-logo { display: block; width: 11.07mm; height: 15mm; margin: 0.4mm auto; }
      .att-number { margin-top: 2.12mm; font-size: 10pt; line-height: 4.9mm; }
      .att-number strong { font-size: 13pt; font-weight: 700; }
      .att-right { flex: 1; min-width: 0; font-size: 14pt; font-weight: 700; line-height: 8.52mm; }
      .att-title { margin: 0; text-align: center; font-size: 14pt; font-weight: 700; line-height: 5.68mm; border-bottom: 0.3mm solid #000; padding-bottom: 1mm; }
      .att-body { margin: 0; }
      .att-body p, .att-exam { margin: 0; line-height: 5.6mm; }
      .att-row { display: flex; align-items: baseline; line-height: 5.6mm; }
      .att-c1 { width: 92.56mm; flex: none; }
      .att-c1b { width: 60mm; flex: none; }
      .att-exam { margin-left: 40mm; }
      .att-foi { text-indent: 25mm; line-height: 4.9mm !important; }
      .att-gap { height: 4.9mm; }
      .att-valable { margin-top: 2.12mm !important; line-height: 4.9mm !important; }
      .att-sign { margin-left: 97.5mm; margin-top: 14mm; line-height: 4.9mm; white-space: nowrap; }
      .att-dots { display: inline-block; width: 58mm; border-bottom: 1px dotted #000; }
      .b12 { font-weight: 700; font-size: 12pt; }
      .b13 { font-weight: 700; font-size: 13pt; }
      .b14 { font-weight: 700; font-size: 14pt; }
      .b16 { font-weight: 700; font-size: 16pt; }
      .b18 { font-weight: 700; font-size: 18pt; }
      .att-blank { display: inline-block; line-height: 1.1; }
      @media print { body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }
    </style></head><body><div class="att-sheet">
      <div class="att-photo">${photo ? `<img src="${escapeHtml(photo)}" alt="Photo du titulaire">` : ''}</div>
      <div class="att-top">REPOBLIKAN’I MADAGASIKARA<br>Fitiavana – Tanindrazana – Fandrosoana<br>&nbsp;*************</div>
      <div class="att-cols">
        <div class="att-left">
          <div>MINISTERE DE L’INTERIEUR<br>ET DE LA DECENTRALISATION</div>
          <img class="att-logo" src="${escapeHtml(logoUrl)}" alt="Logo de la Commune urbaine d’Antsirabe">
          <div>COMMUNE URBAINE ANTSIRABE<br>SECRETARIAT GENERAL<br>DIRECTION TECHNIQUE<br>SERVICE TRANSPORT URBAINE</div>
          <div class="att-number">N° ${headerNumber}</div>
        </div>
        <div class="att-right">RENOUVELLEMENT<br>NOUVELLE DEMANDE<br>DUPLICATA</div>
      </div>
      <h1 class="att-title">ATTESTATION PROVISOIRE</h1>
      <div class="att-body">${body}
      <div class="att-sign"><span>Antsirabe le, </span><span class="att-dots">&nbsp;</span></div>
      </div>
    </div>
    <script>window.addEventListener('load', () => setTimeout(() => window.print(), 350));</script>
    </body></html>`
}

/** Ouvre la fenêtre d'impression (vide). Renvoie null si le navigateur la bloque. */
export function openAttestationPrintWindow(): Window | null {
  const printWindow = window.open('', '_blank')
  if (!printWindow) return null
  printWindow.opener = null
  return printWindow
}

/** Écrit l'attestation dans une fenêtre déjà ouverte et lance l'impression. */
export function renderAttestationWindow(
  printWindow: Window,
  type: AttestationDocumentType,
  row: IZRecord,
  photo: string | null = null,
): void {
  printWindow.document.open()
  printWindow.document.write(buildAttestationHtml(type, row, photo))
  printWindow.document.close()
}

/** Ouvre la page d'impression. Renvoie false si la fenêtre est bloquée. */
export function printAttestationDocument(
  type: AttestationDocumentType,
  row: IZRecord,
  photo: string | null = null,
): boolean {
  const printWindow = openAttestationPrintWindow()
  if (!printWindow) return false
  renderAttestationWindow(printWindow, type, row, photo)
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
  size?: number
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
  firstIndent = 0,
): number {
  const tokens: { text: string; bold: boolean; underline: boolean; size: number }[] = []
  for (const run of runs) {
    for (const part of run.text.split(/(\s+)/)) {
      if (part) {
        tokens.push({
          text: part,
          bold: Boolean(run.bold),
          underline: Boolean(run.underline),
          size: run.size ?? fontSize,
        })
      }
    }
  }
  let cursorX = x + firstIndent
  let cursorY = y
  let lineHasContent = false
  for (const token of tokens) {
    doc.setFont('times', token.bold ? 'bold' : 'normal')
    doc.setFontSize(token.size)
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
    cursorX += width
    lineHasContent = true
  }
  return cursorY
}

const PDF_BLANK = '....................'
const label = (text: string): PdfRun => ({ text })
const value = (text: string, size?: number): PdfRun =>
  ({ text: text || PDF_BLANK, bold: Boolean(text), underline: false, size })
const bold = (text: string, size?: number): PdfRun => ({ text, bold: true, size })

function slug(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase()
}

/** Télécharge l'attestation en PDF A4 (même modèle Word que l'impression). */
export async function downloadAttestationDocument(
  type: AttestationDocumentType,
  row: IZRecord,
  photo: string | null = null,
): Promise<void> {
  const data = attestationDocumentData(type, row)
  const JsPdf = await loadJsPdf()
  const doc = new JsPdf({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true })
  const center = 110
  const left = 15
  const right = 205
  const leftCenter = 47.5
  const tabX = left + 92.56
  const cinTabX = left + 60
  const photoBox = { x: 165, y: 6.8, w: 40, h: 40 }

  // Bordure fine autour de la page pour un aspect officiel.
  doc.setDrawColor(0, 0, 0)
  doc.setLineWidth(0.3)
  doc.rect(5, 5, 200, 287)

  // Cadre photo en haut à droite (identique au rectangle vert du modèle Word).
  doc.setFillColor(255, 255, 255)
  doc.setDrawColor(0, 0, 0)
  doc.setLineWidth(0.35)
  doc.rect(photoBox.x, photoBox.y, photoBox.w, photoBox.h, 'FD')
  if (photo) {
    try {
      const properties = doc.getImageProperties(photo)
      const maxSize = 38.4
      const scale = Math.min(maxSize / properties.width, maxSize / properties.height)
      const width = properties.width * scale
      const height = properties.height * scale
      const format = photo.startsWith('data:image/png') ? 'PNG' : 'JPEG'
      doc.addImage(
        photo, format,
        photoBox.x + (photoBox.w - width) / 2,
        photoBox.y + (photoBox.h - height) / 2,
        width, height,
      )
    } catch {
      // Photo illisible : le cadre reste vide, l'attestation reste lisible.
    }
  }

  // En-tête national centré.
  doc.setTextColor(0)
  doc.setFont('times', 'normal')
  doc.setFontSize(11)
  let y = 13.2
  doc.text('REPOBLIKAN’I MADAGASIKARA', center, y, { align: 'center' })
  y += 3.6
  doc.text('Fitiavana – Tanindrazana – Fandrosoana', center, y, { align: 'center' })
  y += 3.6
  doc.text('*************', center, y, { align: 'center' })
  const sectionTop = y + 3.6

  // Colonne gauche (65 mm) : ministère, logo, commune, numéro.
  let ly = sectionTop + 2.6
  doc.setFontSize(9)
  for (const line of ['MINISTERE DE L’INTERIEUR', 'ET DE LA DECENTRALISATION']) {
    doc.text(line, leftCenter, ly, { align: 'center' })
    ly += 3.65
  }
  const logo = await imageToDataUrl('/brand/logo-commune.png')
  if (logo) {
    try {
      doc.addImage(logo, 'PNG', leftCenter - 11.07 / 2, ly + 0.4, 11.07, 15)
    } catch {
      // Le logo est optionnel : l'attestation reste lisible sans lui.
    }
  }
  ly += 0.4 + 15 + 2.8
  doc.setFontSize(9)
  for (const line of [
    'COMMUNE URBAINE ANTSIRABE',
    'SECRETARIAT GENERAL',
    'DIRECTION TECHNIQUE',
    'SERVICE TRANSPORT URBAINE',
  ]) {
    doc.text(line, leftCenter, ly, { align: 'center' })
    ly += 3.65
  }
  const numberY = ly + 2.12 + 2.8
  const slash = data.headerNumber.indexOf('/')
  const numberFirst = slash > 0 ? data.headerNumber.slice(0, slash) : data.headerNumber
  const numberRest = slash > 0 ? data.headerNumber.slice(slash) : ''
  doc.setFontSize(10)
  const wLabel = doc.getTextWidth('N° ')
  doc.setFont('times', 'bold')
  doc.setFontSize(13)
  const wFirst = doc.getTextWidth(numberFirst || PDF_BLANK)
  doc.setFont('times', 'normal')
  doc.setFontSize(10)
  const wRest = numberRest ? doc.getTextWidth(numberRest) : 0
  let nx = leftCenter - (wLabel + wFirst + wRest) / 2
  doc.setFont('times', 'normal')
  doc.setFontSize(10)
  doc.text('N° ', nx, numberY)
  nx += wLabel
  doc.setFont('times', 'bold')
  doc.setFontSize(13)
  doc.text(numberFirst || PDF_BLANK, nx, numberY)
  nx += wFirst
  if (numberRest) {
    doc.setFont('times', 'normal')
    doc.setFontSize(10)
    doc.text(numberRest, nx, numberY)
  }

  // Colonne droite (112,5 mm) : trois cases à cocher textuelles.
  doc.setFont('times', 'bold')
  doc.setFontSize(14)
  let ry = sectionTop + 3.4
  for (const line of ['RENOUVELLEMENT', 'NOUVELLE DEMANDE', 'DUPLICATA']) {
    doc.text(line, 92.5, ry)
    ry += 8.52
  }

  // Titre centré, sans soulignement (comme dans Word).
  const titleY = Math.max(numberY, ry) + 6
  doc.setFont('times', 'bold')
  doc.setFontSize(14)
  doc.text('ATTESTATION PROVISOIRE', center, titleY, { align: 'center' })
  doc.setLineWidth(0.3)
  doc.line(left, titleY + 2, right, titleY + 2)

  const lineHeight = 5.6
  let by = titleY + 11.5
  const nextLine = (lastY: number, step = lineHeight) => lastY + step

  if (type === 'capacite') {
    const nomY = drawParagraph(
      doc, [label('NOM : '), value(data.nom, 14)], left, by, tabX - left - 1, 11, lineHeight,
    )
    drawParagraph(doc, [label('PRENOMS : '), value(data.prenoms, 12)], tabX, nomY, right - tabX, 11, lineHeight)
    by = nextLine(nomY)

    const dateY = drawParagraph(
      doc,
      [
        label('DATE ET LIEU DE NAISSANCE : '), value(data.birthDate, 13),
        bold(' à ', 13), value(data.birthPlace, 13),
      ],
      left, by, right - left, 11, lineHeight,
    )
    by = nextLine(dateY)

    const permisY = drawParagraph(
      doc,
      [label('PERMIS DE CONDUIRE '), label('N° '), value(data.permisNumero, 12)],
      left, by, tabX - left - 1, 11, lineHeight,
    )
    drawParagraph(
      doc, [label('CATEGORIE : '), value(data.permisCategorie, 13)],
      tabX, permisY, right - tabX, 11, lineHeight,
    )
    by = nextLine(permisY)

    const delivreY = drawParagraph(
      doc,
      [label('DELIVRE LE : '), value(data.permisDelivreLe, 13)],
      left, by, tabX - left - 1, 11, lineHeight,
    )
    drawParagraph(
      doc, [label('A : '), value(data.permisDelivreLieu, 13)],
      tabX, delivreY, right - tabX, 11, lineHeight,
    )
    by = nextLine(delivreY)

    const examX = left + 40
    const examY = drawParagraph(
      doc,
      [
        label('A subi avec succès l’examen du '), bold(data.examDate || PDF_BLANK, 14),
        label(' pour l’obtention du'),
      ],
      examX, by, right - examX, 11, lineHeight,
    )
    const certY = drawParagraph(
      doc,
      [
        bold('CERTIFICAT DE CAPACITE'),
        label(' sous le N° '),
        value(data.certificateNumber, 18),
      ],
      examX, nextLine(examY), right - examX, 11, lineHeight,
    )
    const foiY = drawParagraph(
      doc,
      [label('En foi de quoi, la présente attestation provisoire, lui est délivré pour servir et valoir de droit.')],
      left, nextLine(certY), right - left, 11, 4.9, 25,
    )
    const valableY = drawParagraph(
      doc,
      [label('Valable jusqu’au '), value(data.validUntil, 16)],
      left, nextLine(foiY, 4.9 + 4.9 + 2.12), right - left, 11, 4.9,
    )
    by = valableY
  } else {
    const nomY = drawParagraph(
      doc, [label('NOM : '), value(data.nom, 14)], left, by, tabX - left - 1, 11, lineHeight,
    )
    drawParagraph(doc, [label('PRENOMS : '), value(data.prenoms, 14)], tabX, nomY, right - tabX, 11, lineHeight)
    by = nextLine(nomY)

    const dateY = drawParagraph(
      doc,
      [
        bold('DATE ET LIEU DE NAISSANCE', 12), bold(' : ', 12), value(data.birthDate, 14),
        bold(' à : ', 12), value(data.birthPlace, 14),
      ],
      left, by, right - left, 11, lineHeight,
    )
    by = nextLine(dateY)

    const cinY = drawParagraph(
      doc,
      [label('CIN N° : '), value(data.cin, 14)],
      left, by, cinTabX - left - 1, 11, lineHeight,
    )
    drawParagraph(
      doc,
      [
        label('du : '), value(data.cinDelivreLe, 14),
        label(' à '), value(data.cinDelivreLieu, 14),
      ],
      cinTabX, cinY, right - cinTabX, 11, lineHeight,
    )
    by = nextLine(cinY)

    const examX = left + 40
    const examY = drawParagraph(
      doc,
      [
        label('A subi avec succès l’examen du '), bold(data.examDate || PDF_BLANK, 14),
        label(' pour l’obtention d’une'),
      ],
      examX, by, right - examX, 11, lineHeight,
    )
    const certY = drawParagraph(
      doc,
      [
        bold('ATTESTATION RECEVEUR'),
        label(' sous le N° '),
        value(data.certificateNumber, 14),
      ],
      examX, nextLine(examY), right - examX, 11, lineHeight,
    )
    const foiY = drawParagraph(
      doc,
      [label('En foi de quoi, la présente attestation provisoire, lui est délivré pour servir et valoir de droit.')],
      left, nextLine(certY), right - left, 11, 4.9, 25,
    )
    const valableY = drawParagraph(
      doc,
      [label('Valable jusqu’au : '), value(data.validUntil, 14)],
      left, nextLine(foiY, 2.12), right - left, 11, 4.9,
    )
    by = valableY
  }

  // « Antsirabe le, ……… » à droite, avec pointillés à compléter.
  const signY = Math.min(by + 18, 262)
  doc.setFont('times', 'normal')
  doc.setFontSize(11)
  const signX = left + 97.5
  const signText = 'Antsirabe le, '
  doc.text(signText, signX, signY)
  const dottedStart = signX + doc.getTextWidth(signText) + 1
  doc.setLineWidth(0.25)
  doc.setLineDashPattern([0.6, 0.9], 0)
  doc.line(dottedStart, signY + 1.1, 180, signY + 1.1)
  doc.setLineDashPattern([], 0)

  doc.setFont('times', 'italic')
  doc.setFontSize(8)
  doc.setTextColor(120, 120, 120)
  doc.text('Attestation provisoire — Service Transport Urbaine, Commune Urbaine d’Antsirabe', center, 288, { align: 'center' })
  doc.setTextColor(0, 0, 0)

  const base = `attestation-${type}-${slug(data.nom) || 'titulaire'}${data.prenoms ? `-${slug(data.prenoms)}` : ''}`
  doc.save(`${base || `attestation-${type}`}.pdf`)
}
