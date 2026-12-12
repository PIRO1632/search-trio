import { useId, useState } from 'react'
import {
  ArrowDownRight,
  ArrowUpRight,
  ChevronDown,
  CircleDollarSign,
  MousePointerClick,
  MessagesSquare,
  Target,
} from 'lucide-react'
import { fmt, leads, monthLabel, months, paidClicks, spend, unitCosts, visits } from '../ads/metrics'

type Point = [number, number]
// Shape-preserving cubic interpolation: no overshoot between adjacent months.
function path(pts: Point[]) {
  return pts.slice(1).reduce(
    (line, [x, y], i) => {
      const [x0, y0] = pts[i]
      const slope = (j: number) => {
        const a = pts[j - 1]?.[1],
          b = pts[j][1],
          c = pts[j + 1]?.[1]
        if (a === undefined) return c - b
        if (c === undefined) return b - a
        return (c - b) * (b - a) > 0 ? (2 * (b - a) * (c - b)) / (c - a) : 0
      }
      const third = (x - x0) / 3
      return (
        line + ` C ${x0 + third} ${y0 + slope(i) / 3} ${x - third} ${y - slope(i + 1) / 3} ${x} ${y}`
      )
    },
    'M ' + pts[0].join(' '),
  )
}
function Curve({ points, color, tiny = false }: { points: Point[]; color: string; tiny?: boolean }) {
  const id = 'gradient' + useId().replace(/[^\w-]/g, '')
  const d = path(points)
  return (
    <svg viewBox="0 0 600 200" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor={color} stopOpacity={tiny ? 0.22 : 0.16} />
          <stop offset="1" stopColor={color} stopOpacity=".008" />
        </linearGradient>
      </defs>
      <path d={d + ' L600 200 L0 200 Z'} fill={`url(#${id})`} />
      <path
        d={d}
        fill="none"
        stroke={color}
        strokeWidth={tiny ? 2 : 2.6}
        vectorEffect="non-scaling-stroke"
        strokeLinecap="round"
      />
    </svg>
  )
}

const cards = [
  { name: '自然検索の訪問数', values: visits, unit: '回', icon: MousePointerClick, color: '#6357ef' },
  { name: '広告費', values: spend, unit: '万円', icon: CircleDollarSign, color: '#168ddd' },
  { name: '広告の問い合わせ', values: leads, unit: '件', icon: MessagesSquare, color: '#08a890' },
  { name: '問い合わせ単価', values: unitCosts, unit: '円', icon: Target, color: '#f28a36' },
]
export function Metrics({ compare }: { compare: number }) {
  return (
    <div className="metrics">
      {cards.map(({ name, values, unit, icon: Icon, color }, i) => {
        const current = values.at(-1)!,
          previous = values.at(-1 - compare)!
        const diff = Math.round(100 * (current / previous - 1))
        const series = values.slice(-12)
        const min = Math.min(...series),
          max = Math.max(...series)
        const points: Point[] = series.map((n, index) => [
          (index * 600) / (series.length - 1),
          175 - ((n - min) * 152) / (max - min || 1),
        ])
        const Arrow = diff > 0 ? ArrowUpRight : ArrowDownRight
        return (
          <section
            key={name}
            className="box metric"
            title={`${compare === 12 ? '前年同月' : '前月'}　${fmt(previous)}${unit}${compare === 1 && i === 2 ? '（概算）' : ''}`}
          >
            <h3>
              <span className="metricIcon" style={{ color, backgroundColor: color + '14' }}>
                <Icon size={18} />
              </span>
              {name}
            </h3>
            <div className="big">
              {fmt(current)}
              <small>{unit}</small>
            </div>
            <div className="delta">
              <span className={i === 1 ? 'neutral' : diff > 0 === (i !== 3) ? 'up' : 'down'}>
                <Arrow size={15} strokeWidth={2.5} />
                {Math.abs(diff)}%
              </span>
              {compare === 12 ? '前年同月比' : '前月比'}
            </div>
            <div className="spark">
              <Curve tiny points={points} color={color} />
            </div>
          </section>
        )
      })}
    </div>
  )
}
const lines = [
  { name: '自然検索の訪問数', color: '#6559f6', values: visits },
  { name: '広告クリック数', color: '#0ab6ac', values: paidClicks },
]

export function Trend() {
  const [range, setRange] = useState(12)
  const [hover, setHover] = useState<number | null>(null)
  const [enabled, setEnabled] = useState([true, true])
  const selected = months.slice(-range)
  const data = lines.map((line) => ({ ...line, values: line.values.slice(-range) }))
  const max = 3000
  const percent = (i: number) => (100 * i) / (range - 1) + '%'
  return (
    <section className="box trend">
      <div className="row">
        <h2>集客の推移</h2>
        <label className="select compact">
          <select
            aria-label="推移の表示期間"
            value={range}
            onChange={(e) => {
              setRange(+e.target.value)
              setHover(null)
            }}
          >
            {[12, 6, 3].map((n) => (
              <option key={n} value={n}>
                過去{n}か月
              </option>
            ))}
          </select>
          <ChevronDown size={15} />
        </label>
      </div>
      <div className="legends">
        {lines.map(({ name, color }, i) => (
          <button
            key={name}
            aria-pressed={enabled[i]}
            onClick={() => {
              setEnabled(enabled.map((v, j) => (i === j ? !v : enabled[i] ? true : v)))
            }}
          >
            <span style={{ background: color }} />
            {name}
          </button>
        ))}
      </div>
      <div
        className="plot"
        onMouseLeave={() => setHover(null)}
        onBlur={() => setHover(null)}
        role="group"
        aria-label="月別の訪問と広告クリック。各月を選ぶと詳細を表示"
      >
        {[0, 1, 2, 3, 4, 5, 6].map((i) => (
          <div className="rule" key={i} style={{ top: (100 * i) / 6 + '%' }}>
            <span>{fmt(max - i * 500)}</span>
          </div>
        ))}
        {data.map(
          ({ color, values, name }, i) =>
            enabled[i] && (
              <Curve
                key={name}
                color={color}
                points={values.map((n, j) => [(600 * j) / (range - 1), 200 - (200 * n) / max])}
              />
            ),
        )}
        {hover !== null && <div className="cross" style={{ left: percent(hover) }} />}
        {selected.map((m, j) => (
          <div className="tick" key={j} style={{ left: percent(j) }}>
            {data.map(
              ({ name, color, values }, i) =>
                enabled[i] && (
                  <i
                    key={name}
                    className={hover === j ? 'active' : ''}
                    style={{ top: 100 - (values[j] * 100) / max + '%', color }}
                  />
                ),
            )}
            <span className="xLabel">{m.getMonth() + 1}月</span>
            <button
              aria-label={monthLabel(m) + ' ' + data.map((l) => l.name + fmt(l.values[j])).join(' ')}
              onFocus={() => setHover(j)}
              onPointerEnter={() => setHover(j)}
              onClick={() => setHover(j)}
              style={{
                width: (j === 0 || j === range - 1 ? 50 : 100) / (range - 1) + 'cqw',
                left:
                  j === 0 ? 25 / (range - 1) + 'cqw' : j === range - 1 ? -25 / (range - 1) + 'cqw' : 0,
              }}
            />
          </div>
        ))}
        {hover !== null && (
          <div
            className="tip"
            style={{
              left: percent(hover),
              transform: hover >= range / 2 ? 'translateX(calc(-100% - 9px))' : 'translateX(9px)',
            }}
          >
            <b>{monthLabel(selected[hover])}</b>
            {data.map(
              (l, i) =>
                enabled[i] && (
                  <div className="row" key={l.name}>
                    <span>{l.name}</span>
                    <strong>
                      {i === 1 && hover !== range - 1 ? '約' : ''}
                      {fmt(l.values[hover])}
                    </strong>
                  </div>
                ),
            )}
          </div>
        )}
      </div>
    </section>
  )
}
