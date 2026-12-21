import { useRef, useState } from 'react'
import type { PointerEvent } from 'react'

export type GaussPoint = { label: string; value: number }
export type GaussTranslate = (key: string, variables?: Record<string, string | number>) => string

type Band = {
  from: number
  to: number
  share: number
  color: string
  text: string
  labelZ: number
  labelValue: number
  size: number
}

/** Bandes de la courbe de Gauss : part théorique de chaque zone (en %). */
const BANDS: Band[] = [
  { from: -Infinity, to: -3, share: 0.1, color: '#a9d3ec', text: '#0b2233', labelZ: -3.35, labelValue: 0.045, size: 9.5 },
  { from: -3, to: -2, share: 2.1, color: '#6fb2da', text: '#0b2233', labelZ: -2.45, labelValue: 0.055, size: 9.5 },
  { from: -2, to: -1, share: 13.6, color: '#3a90c4', text: '#ffffff', labelZ: -1.5, labelValue: 0.055, size: 11 },
  { from: -1, to: 0, share: 34.1, color: '#0f5c87', text: '#ffffff', labelZ: -0.5, labelValue: 0.235, size: 12 },
  { from: 0, to: 1, share: 34.1, color: '#0f5c87', text: '#ffffff', labelZ: 0.5, labelValue: 0.235, size: 12 },
  { from: 1, to: 2, share: 13.6, color: '#3a90c4', text: '#ffffff', labelZ: 1.5, labelValue: 0.055, size: 11 },
  { from: 2, to: 3, share: 2.1, color: '#6fb2da', text: '#0b2233', labelZ: 2.45, labelValue: 0.055, size: 9.5 },
  { from: 3, to: Infinity, share: 0.1, color: '#a9d3ec', text: '#0b2233', labelZ: 3.35, labelValue: 0.045, size: 9.5 },
]

const W = 640
const H = 270
const PAD = { left: 46, right: 22, top: 16, bottom: 38 }
const Z_MAX = 3.7
const Y_MAX = 0.42
const Y0 = H - PAD.bottom
const X0 = PAD.left
const X1 = W - PAD.right

const xOf = (z: number) => X0 + ((z + Z_MAX) / (2 * Z_MAX)) * (X1 - X0)
const yOfValue = (value: number) => Y0 - (Math.max(0, value) / Y_MAX) * (Y0 - PAD.top)
const pdf = (z: number) => Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI)
const yOfZ = (z: number) => yOfValue(pdf(z))

const signedSigma = (value: number) => `${value >= 0 ? '+' : '−'}${Math.abs(value).toLocaleString('fr-FR', { maximumFractionDigits: 1 })}σ`
const bound = (value: number) => (value === 0 ? 'μ' : `μ ${value < 0 ? '−' : '+'} ${Math.abs(value)}σ`)

function zoneText(band: Band): string {
  if (!Number.isFinite(band.from)) return `μ − 3σ → −∞`
  if (!Number.isFinite(band.to)) return `μ + 3σ → +∞`
  return `${bound(band.from)} → ${bound(band.to)}`
}

/** Segments de la courbe entre deux abscisses z. */
function curveSegment(from: number, to: number, steps: number): string[] {
  const out: string[] = []
  for (let index = 0; index <= steps; index += 1) {
    const z = from + ((to - from) * index) / steps
    out.push(`${xOf(z).toFixed(2)},${yOfZ(z).toFixed(2)}`)
  }
  return out
}

/** Courbe de Gauss : bandes colorées, pourcentages, détails au survol. */
export function GaussChart({ points, empty, money = false, t }: {
  points: GaussPoint[]
  empty: string
  money?: boolean
  t: GaussTranslate
}) {
  const wrapRef = useRef<HTMLDivElement | null>(null)
  const svgRef = useRef<SVGSVGElement | null>(null)
  const [hover, setHover] = useState<{ x: number; y: number; z: number; flip: boolean } | null>(null)

  const count = points.length
  const max = points.reduce((best, point) => Math.max(best, point.value), 0)
  if (count === 0 || max === 0) return <p className="iz-small iz-muted iz-chart-empty">{empty}</p>

  const total = points.reduce((sum, point) => sum + point.value, 0)
  const mean = total / count
  const variance = points.reduce((sum, point) => sum + (point.value - mean) ** 2, 0) / count
  const sd = Math.sqrt(variance)
  const safeSd = sd > 0 ? sd : 1
  const zed = points.map((point) => ({ ...point, z: (point.value - mean) / safeSd }))

  const decimals = money ? 0 : 1
  const format = (value: number) => {
    const digits = money || Math.abs(value) >= 10 ? 0 : decimals
    return `${value.toLocaleString('fr-FR', { maximumFractionDigits: digits })}${money ? ' Ar' : ''}`
  }

  const line = `M ${curveSegment(-Z_MAX, Z_MAX, 148).join(' L ')}`
  const bandPath = (band: Band) => {
    const from = Math.max(-Z_MAX, band.from)
    const to = Math.min(Z_MAX, band.to)
    const pointsOfBand = curveSegment(from, to, 22)
    return `M ${pointsOfBand.join(' L ')} L ${xOf(to).toFixed(2)},${Y0} L ${xOf(from).toFixed(2)},${Y0} Z`
  }

  const onMove = (event: PointerEvent<SVGSVGElement>) => {
    const svg = svgRef.current
    const wrap = wrapRef.current
    if (!svg || !wrap) return
    const box = svg.getBoundingClientRect()
    const viewX = ((event.clientX - box.left) / box.width) * W
    const rawZ = ((viewX - X0) / (X1 - X0)) * 2 * Z_MAX - Z_MAX
    const z = Math.max(-Z_MAX, Math.min(Z_MAX, rawZ))
    const wrapBox = wrap.getBoundingClientRect()
    const x = event.clientX - wrapBox.left
    const y = Math.max(70, Math.min(wrapBox.height - 70, event.clientY - wrapBox.top))
    setHover({ x, y, z, flip: x > wrapBox.width - 270 })
  }

  const band = hover ? BANDS.find((item) => hover.z >= item.from && hover.z < item.to) ?? BANDS[3] : null
  const inBand = band && hover ? zed.filter((point) => point.z >= band.from && point.z < band.to) : []
  let nearest: { label: string; value: number; z: number; dist: number } | null = null
  if (hover) {
    for (const point of zed) {
      const clamped = Math.max(-Z_MAX, Math.min(Z_MAX, point.z))
      const dist = Math.abs(xOf(clamped) - xOf(hover.z))
      if (!nearest || dist < nearest.dist) nearest = { ...point, dist }
    }
  }
  const showNearest = Boolean(hover && nearest && nearest.dist <= 14)
  const bandValues = inBand.map((point) => point.value)
  const bandMin = bandValues.length ? Math.min(...bandValues) : 0
  const bandMax = bandValues.length ? Math.max(...bandValues) : 0
  const share = count ? (inBand.length / count) * 100 : 0

  return (
    <div className="iz-gauss" ref={wrapRef}>
      <p className="iz-small iz-muted iz-gauss-hint">{t('gauss.hover')}</p>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={empty}
        onPointerMove={onMove}
        onPointerLeave={() => setHover(null)}
      >
        {BANDS.map((item) => (
          <path key={`band-${item.from}`} d={bandPath(item)} fill={item.color} />
        ))}
        {[-2, -1, 0, 1, 2].map((z) => (
          <line key={`rule-${z}`} x1={xOf(z)} x2={xOf(z)} y1={yOfZ(z)} y2={Y0} stroke="#ffffff" strokeWidth="1.2" />
        ))}
        <path d={line} fill="none" stroke="#0b2233" strokeWidth="2.2" strokeLinejoin="round" />
        {zed.filter((point) => Math.abs(point.z) <= Z_MAX).map((point, index) => (
          <circle key={`dot-${point.label}-${index}`} cx={xOf(point.z)} cy={yOfZ(point.z)} r="2.6" fill="#ffffff" stroke="#0b2233" strokeWidth="1.2" />
        ))}
        {BANDS.map((item) => (
          <text
            key={`share-${item.from}`}
            x={xOf(item.labelZ)}
            y={yOfValue(item.labelValue)}
            textAnchor="middle"
            fontSize={item.size}
            fontWeight={700}
            fill={item.text}
          >
            {`${item.share.toLocaleString('fr-FR', { minimumFractionDigits: 1 })}%`}
          </text>
        ))}
        <line x1={X0} x2={X0} y1={PAD.top - 4} y2={Y0} className="iz-gauss-axis" />
        <line x1={X0} x2={X1} y1={Y0} y2={Y0} className="iz-gauss-axis" />
        {[0, 0.1, 0.2, 0.3, 0.4].map((value) => (
          <g key={`y-${value}`}>
            <line x1={X0 - 4} x2={X0} y1={yOfValue(value)} y2={yOfValue(value)} className="iz-gauss-axis" />
            <text x={X0 - 8} y={yOfValue(value) + 3.5} textAnchor="end" className="iz-gauss-axis-text">{value.toFixed(1)}</text>
          </g>
        ))}
        {[-3, -2, -1, 0, 1, 2, 3].map((z) => (
          <g key={`x-${z}`}>
            <line x1={xOf(z)} x2={xOf(z)} y1={Y0} y2={Y0 + 5} className="iz-gauss-axis" />
            <text x={xOf(z)} y={Y0 + 20} textAnchor="middle" className="iz-gauss-axis-text">
              {z === 0 ? 'μ' : `${z < 0 ? '−' : ''}${Math.abs(z)}σ`}
            </text>
          </g>
        ))}
        {hover && (
          <g pointerEvents="none">
            <line x1={xOf(hover.z)} x2={xOf(hover.z)} y1={yOfZ(hover.z)} y2={Y0} stroke="#0b2233" strokeWidth="1" strokeDasharray="3 3" opacity="0.55" />
            <circle cx={xOf(hover.z)} cy={yOfZ(hover.z)} r="4.5" fill="#ffffff" stroke="#0b2233" strokeWidth="2" />
            {showNearest && nearest && <circle cx={xOf(Math.max(-Z_MAX, Math.min(Z_MAX, nearest.z)))} cy={yOfZ(nearest.z)} r="5" fill="none" stroke="#e8a33d" strokeWidth="2" />}
          </g>
        )}
      </svg>
      {hover && band && (
        <div
          className={`iz-gauss-tip${hover.flip ? ' iz-gauss-tip--left' : ''}`}
          style={{ left: hover.x, top: hover.y }}
          role="status"
        >
          <div className="iz-gauss-tip-title">{zoneText(band)}</div>
          <div>{t('gauss.theoretical', { value: band.share.toLocaleString('fr-FR', { minimumFractionDigits: 1 }) })}</div>
          <div>{t('gauss.actual', { count: inBand.length, total: count, value: share.toLocaleString('fr-FR', { maximumFractionDigits: 1 }) })}</div>
          {inBand.length > 0 && <div>{t('gauss.range', { min: format(bandMin), max: format(bandMax) })}</div>}
          {showNearest && nearest && (
            <div className="iz-gauss-tip-point">
              {t('gauss.point', { label: nearest.label, value: format(nearest.value) })}
              <br />
              {t('gauss.z', { value: signedSigma(nearest.z) })}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
