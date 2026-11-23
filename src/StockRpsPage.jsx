import React, { useState, useEffect, useCallback, useMemo } from 'react'
import { Table, Select, Input, message } from 'antd'

const fmtNum = (v, digits = 2) => (v === null || v === undefined || v === '' ? '-' : Number(v).toFixed(digits))

const RPS_COLS = [50, 120, 250, 5, 10, 20]

const RPS_TREND_SERIES = [
  { key: 'rps_50d', color: '#1677ff', name: 'RPS50' },
  { key: 'rps_120d', color: '#fa8c16', name: 'RPS120' },
  { key: 'rps_250d', color: '#52c41a', name: 'RPS250' },
]

// 翻红阈值：is_red_* 字段在全表中一致对应 RPS >= 96
const RED_LINE = 96

const RpsTrendChart = React.memo(function RpsTrendChart({ rows, title }) {
  const [hover, setHover] = useState(null)
  const W = 1200
  const H = 320
  const padL = 44, padR = 20, padT = 24, padB = 56
  const innerW = W - padL - padR
  const innerH = H - padT - padB

  const pts = [...rows].sort((a, b) => (a.trade_date < b.trade_date ? -1 : 1))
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
  const tw = 190, th = 72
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
        <div className="table-title" style={{ marginBottom: 0 }}>RPS 走势：{title}</div>
        {RPS_TREND_SERIES.map(se => (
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
              {s.trade_date.slice(0, 7)}
            </text>
          ) : null))}
          {RPS_TREND_SERIES.map(se => (
            <polyline key={se.key} points={poly(se.key)} fill="none" stroke={se.color} strokeWidth={2} />
          ))}
          <line x1={padL} y1={y(RED_LINE)} x2={W - padR} y2={y(RED_LINE)}
            stroke="#cf1322" strokeWidth={1.5} strokeDasharray="6 4" />
          <text x={W - padR} y={y(RED_LINE) - 6} textAnchor="end" fontSize={11} fill="#cf1322">
            翻红线 RPS≥{RED_LINE}
          </text>
          {cur && (
            <g>
              <line x1={x(hover)} y1={padT} x2={x(hover)} y2={padT + innerH}
                stroke="#555" strokeWidth={1} strokeDasharray="4 3" pointerEvents="none" />
              {RPS_TREND_SERIES.map(se => (
                <circle key={se.key} cx={x(hover)} cy={y(cur[se.key])} r={3.5} fill={se.color} pointerEvents="none" />
              ))}
              <rect x={tx} y={ty} width={tw} height={th} rx={4} fill="#fff" stroke="#ddd" />
              <text x={tx + 8} y={ty + 18} fontSize={11} fill="#333" fontWeight={600}>{cur.trade_date}</text>
              {RPS_TREND_SERIES.map((se, idx) => (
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

// 搜索框独立受控：输入过程只在本地 state 更新，不触发父组件重渲染与查询
const RpsSearchBox = React.memo(function RpsSearchBox({ defaultValue, onCommit }) {
  const [val, setVal] = useState(defaultValue || '')
  return (
    <Input.Search
      placeholder="搜索股票代码或名称" style={{ width: 240 }}
      value={val}
      onChange={(e) => setVal(e.target.value)}
      allowClear
      onSearch={(v) => onCommit(v)}
      enterButton="搜索"
    />
  )
})

export default function StockRpsPage() {
  const [data, setData] = useState([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(false)
  const [dates, setDates] = useState([])
  const [date, setDate] = useState(undefined)
  const [keyword, setKeyword] = useState('佰维存储')
  const [sortField, setSortField] = useState(null)
  const [sortOrder, setSortOrder] = useState(null)

  const sp = (key) => ({ sorter: true, sortOrder: sortField === key ? sortOrder : null })

  useEffect(() => {
    fetch('/api/stock-rps/dates')
      .then(r => r.json())
      .then(setDates)
      .catch(() => {})
  }, [])

  const fetchData = useCallback(async (p = 1) => {
    setLoading(true)
    try {
      const params = new URLSearchParams({ pageSize: 'all' })
      if (date) params.set('date', date)
      if (keyword) params.set('keyword', keyword)
      if (sortField && sortOrder) {
        params.set('sortField', sortField)
        params.set('sortOrder', sortOrder)
      }

      const res = await fetch(`/api/stock-rps/stocks?${params}`)
      const json = await res.json()

      if (json.error) throw new Error(json.error)
      setData(json.data || [])
      setTotal(json.total || 0)
    } catch (err) {
      message.error('加载数据失败: ' + err.message)
      setData([])
      setTotal(0)
    } finally {
      setLoading(false)
    }
  }, [date, keyword, sortField, sortOrder])

  useEffect(() => {
    fetchData(1)
  }, [fetchData])

  const columns = [
    {
      title: '交易日', dataIndex: 'trade_date', key: 'trade_date', width: 120, ...sp('trade_date'),
      onCell: (record) => {
        const idx = data.findIndex(r => `${r.trade_date}_${r.stock_code}` === `${record.trade_date}_${record.stock_code}`)
        if (idx === 0 || data[idx - 1].trade_date !== record.trade_date) {
          let rowSpan = 1
          for (let i = idx + 1; i < data.length; i++) {
            if (data[i].trade_date === record.trade_date) rowSpan++
            else break
          }
          return { rowSpan, style: { fontWeight: 600, color: '#1677ff', verticalAlign: 'top' } }
        }
        return { rowSpan: 0 }
      },
    },
    { title: '股票代码', dataIndex: 'stock_code', key: 'stock_code', width: 120 },
    {
      title: '股票名称', dataIndex: 'stock_name', key: 'stock_name', width: 120,
      render: (v) => v || '-',
    },
    {
      title: '三连红', dataIndex: 'is_triple_red', key: 'is_triple_red', width: 90, align: 'center', ...sp('is_triple_red'),
      render: (v) => (v
        ? <span style={{ color: '#cf1322', fontWeight: 600 }}>是</span>
        : <span style={{ color: '#8c8c8c' }}>否</span>),
    },
    { title: '收盘价', dataIndex: 'close_price', key: 'close_price', width: 100, align: 'right', render: fmtNum, ...sp('close_price') },
    ...RPS_COLS.map(n => ([
      {
        title: `RPS${n}日`, dataIndex: `rps_${n}d`, key: `rps_${n}d`, width: 100, align: 'right', render: fmtNum, ...sp(`rps_${n}d`),
      },
      {
        title: `翻红${n}日`, dataIndex: `is_red_${n}d`, key: `is_red_${n}d`, width: 90, align: 'center', ...sp(`is_red_${n}d`),
        render: (v) => (v
          ? <span style={{ color: '#cf1322', fontWeight: 600 }}>是</span>
          : <span style={{ color: '#8c8c8c' }}>否</span>),
      },
    ])).flat(),
    { title: '红K数', dataIndex: 'red_cnt', key: 'red_cnt', width: 90, align: 'right', ...sp('red_cnt') },
  ]

  // 当前结果若为单只股票，则展示其 RPS 走势
  const chartStock = useMemo(() => {
    if (data.length === 0) return null
    const first = data[0].stock_code
    return data.every(r => r.stock_code === first) ? data[0] : null
  }, [data])

  return (
    <>
      <div className="page-header">
        <p>共 {total.toLocaleString()} 条记录</p>
      </div>

      <div className="filter-bar">
        <Select
          allowClear placeholder="交易日" style={{ width: 160 }}
          value={date} onChange={(v) => setDate(v)}
          options={dates.map(d => ({ label: d, value: d }))}
          showSearch filterOption={(input, option) => (option?.label ?? '').includes(input)}
        />
        <RpsSearchBox defaultValue="佰维存储" onCommit={(v) => setKeyword(v)} />
      </div>

      {chartStock ? (
        <RpsTrendChart
          rows={data}
          title={`${chartStock.stock_name}（${chartStock.stock_code}）`}
        />
      ) : (
        <div className="sector-rps-chart-wrapper" style={{ marginBottom: 12, color: '#8c8c8c', fontSize: 13 }}>
          搜索具体股票后，在此展示其 RPS 随时间变化走势
        </div>
      )}

      <div className="table-wrapper">
        <Table
          sticky
          rowKey={(r) => `${r.trade_date}_${r.stock_code}`}
          columns={columns} dataSource={data} loading={loading}
          onChange={(_, __, sorter) => {
            setSortField(sorter.order ? sorter.columnKey : null)
            setSortOrder(sorter.order || null)
          }}
          pagination={false}
          scroll={{ x: 1680 }} size="middle"
        />
      </div>

      <div className="rule-box">
        <div className="rule-title">运行时间：</div>
        <div>上游 RPS 快照：10:40 / 11:30 / 13:55 / 14:25（不变）</div>
        <div className="rule-title">数据库表：</div>
        <div><code>dwd_mkt_stock_rps_d</code></div>
      </div>
    </>
  )
}
