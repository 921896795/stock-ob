import React, { useState } from 'react'

const fmtNum = (v, digits = 2) => (v === null || v === undefined || v === '' ? '-' : Number(v).toFixed(digits))

// 通用 RPS 走势折线图：支持多条周期线、翻红/阈值水平线、悬浮数值
// rows: [{ [dateKey]: 'YYYY-MM-DD', [series.key]: number }]
export default React.memo(function RpsTrendChart({
  rows,
  title,
  series,
  redLine,
  dateKey = 'trade_date',
}) {
  const [hover, setHover] = useState(null)
  const W = 1200
  const H = 320
  const padL = 44, padR = 20, padT = 24, padB = 56
  const innerW = W - padL - padR
  const innerH = H - padT - padB

  const pts = [...rows].sort((a, b) => String(a[dateKey]).localeCompare(String(b[dateKey])))
  const n = pts.length
  const maxY = 100
  const x = (i) => padL + (n <= 1 ? innerW / 2 : (innerW * i) / (n - 1))
  const y = (v) => {
    const num = v == null ? 0 : Number(v)
    return padT + innerH - (innerH * Math.max(0, Math.min(maxY, num))) / maxY
  }
  const poly = (key) => pts.map((s, i) => `${x(i).toFixed(1)},${y(s[key]).toFixed(1)}`).join(' ')
  const yTicks = [0, 25, 50, 75, 100]
  const labelEvery = Math.max(1, Math.ceil(n / 12))
  const labelIdx = new Set()
  for (let i = 0; i < n; i += labelEvery) labelIdx.add(i)
  if (n > 0) labelIdx.add(n - 1)

  const cur = hover != null ? pts[hover] : null
  const tw = 190
  const th = 30 + series.length * 14
  const tx = cur ? Math.min(Math.max(x(hover) - tw / 2, padL), W - padR - tw) : 0
  const ty = padT + 4

  const handleMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const px = ((e.clientX - rect.left) / rect.width) * W
    const step = n <= 1 ? 0 : innerW / (n - 1)
    const i = Math.max(0, Math.min(n - 1, Math.round((px - padL) / (step || 1))))
    setHover(i)
  }

  return (
    <div className="sector-rps-chart-wrapper" style={{ marginBottom: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
        <div className="table-title" style={{ marginBottom: 0 }}>{title}</div>
        {series.map(se => (
          <span key={se.key} style={{ fontSize: 12, color: '#555' }}>
            <span style={{ display: 'inline-block', width: 14, height: 3, background: se.color, marginRight: 6, verticalAlign: 'middle' }} />
            {se.name}
          </span>
        ))}
      </div>
      <div onMouseMove={handleMove} onMouseLeave={() => setHover(null)}>
        <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
          {yTicks.map((t) => (
            <g key={t}>
              <line x1={padL} y1={y(t)} x2={W - padR} y2={y(t)} stroke="#eee" strokeWidth={1} />
              <text x={padL - 8} y={y(t) + 4} textAnchor="end" fontSize={11} fill="#888">{t}</text>
            </g>
          ))}
          {pts.map((s, i) => (labelIdx.has(i) ? (
            <text key={i} x={x(i)} y={H - padB + 16} textAnchor="end" fontSize={10} fill="#888"
              transform={`rotate(-40 ${x(i)} ${H - padB + 16})`}>
              {String(s[dateKey]).slice(0, 7)}
            </text>
          ) : null))}
          {series.map(se => (
            <polyline key={se.key} points={poly(se.key)} fill="none" stroke={se.color} strokeWidth={2} />
          ))}
          {redLine && (
            <g>
              <line x1={padL} y1={y(redLine.value)} x2={W - padR} y2={y(redLine.value)}
                stroke="#cf1322" strokeWidth={1.5} strokeDasharray="6 4" />
              <text x={W - padR} y={y(redLine.value) - 6} textAnchor="end" fontSize={11} fill="#cf1322">
                {redLine.label}
              </text>
            </g>
          )}
          {cur && (
            <g>
              <line x1={x(hover)} y1={padT} x2={x(hover)} y2={padT + innerH}
                stroke="#555" strokeWidth={1} strokeDasharray="4 3" pointerEvents="none" />
              {series.map(se => (
                <circle key={se.key} cx={x(hover)} cy={y(cur[se.key])} r={3.5} fill={se.color} pointerEvents="none" />
              ))}
              <rect x={tx} y={ty} width={tw} height={th} rx={4} fill="#fff" stroke="#ddd" />
              <text x={tx + 8} y={ty + 18} fontSize={11} fill="#333" fontWeight={600}>{cur[dateKey]}</text>
              {series.map((se, idx) => (
                <text key={se.key} x={tx + 8} y={ty + 34 + idx * 14} fontSize={11} fill={se.color}>
                  {se.name}: {fmtNum(cur[se.key], 1)}
                </text>
              ))}
            </g>
          )}
        </svg>
      </div>
    </div>
  )
})
