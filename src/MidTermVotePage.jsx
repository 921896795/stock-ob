import React, { useState, useEffect, useMemo } from 'react'
import { Table, message, DatePicker } from 'antd'
import dayjs from 'dayjs'
import { LineChart } from './SentimentPage'

const { RangePicker } = DatePicker

// 主要指数（表格列排序优先）
const MAJOR_INDEXES = [
  { code: '000001', name: '上证指数' },
  { code: '399001', name: '深证成指' },
  { code: '399106', name: '深证综指' },
  { code: '000300', name: '沪深300' },
  { code: '000016', name: '上证50' },
  { code: '000688', name: '科创50' },
  { code: '399006', name: '创业板指' },
  { code: '399102', name: '创业板综' },
  { code: '399905', name: '中证500' },
  { code: '000852', name: '中证1000' },
]

// 图1「买卖情绪」：中期买入/结束（左轴）
const MOOD_SERIES = [
  { key: 'buy', label: '中期买入数', color: '#ff4d4f', strokeWidth: 2.2 },
  { key: 'end', label: '中期结束数', color: '#52c41a', strokeWidth: 2.2 },
]

// 图3「多空差」：多空差粗实线 + 看涨/看跌细虚线（右轴自适应）
const DIFF_SERIES = [
  { key: 'bull', label: '看涨(%)', color: '#d4380d', strokeWidth: 1.6, dash: '4 3', axis: 'right' },
  { key: 'bear', label: '看跌(%)', color: '#237804', strokeWidth: 1.6, dash: '4 3', axis: 'right' },
  { key: 'diff', label: '多空差(%)', color: '#1677ff', strokeWidth: 2.6, axis: 'right' },
]

const RSI_SERIES = [
  { key: 'rsiBuy', label: 'RSI买入数', color: '#722ed1', strokeWidth: 2.2 },
  { key: 'rsiSell', label: 'RSI卖出数', color: '#fa8c16', strokeWidth: 2.2 },
]

export default function MidTermVotePage() {
  const [midData, setMidData] = useState([])
  const [voteData, setVoteData] = useState([])
  const [rsiData, setRsiData] = useState([])
  const [loading, setLoading] = useState(false)
  const [range, setRange] = useState(() => [dayjs().subtract(1, 'year'), dayjs()])
  const [hoverDate, setHoverDate] = useState(null)

  useEffect(() => {
    setLoading(true)
    Promise.all([
      fetch('/api/midterm-index/data?weeks=0').then(r => r.json()),
      fetch('/api/weekend-vote/data').then(r => r.json()),
      fetch('/api/midterm-index-rsi/data?weeks=0').then(r => r.json()),
    ])
      .then(([mid, vote, rsi]) => {
        if (mid.error) throw new Error(mid.error)
        // 周末投票接口历史返回裸数组，此处兼容 {data} 与数组两种格式
        const voteRows = Array.isArray(vote) ? vote : (vote.data || [])
        setMidData(mid.data || [])
        setVoteData(voteRows)
        setRsiData(Array.isArray(rsi) ? rsi : (rsi.data || []))
      })
      .catch(err => {
        message.error('加载数据失败: ' + err.message)
        setMidData([])
        setVoteData([])
        setRsiData([])
      })
      .finally(() => setLoading(false))
  }, [])

  const sortIndexes = (map) => {
    const majorOrder = Object.fromEntries(MAJOR_INDEXES.map((m, i) => [m.code, i]))
    return Object.values(map).sort((a, b) => {
      const am = majorOrder[a.code]
      const bm = majorOrder[b.code]
      if (am !== undefined && bm !== undefined) return am - bm
      if (am !== undefined) return -1
      if (bm !== undefined) return 1
      return a.code.localeCompare(b.code)
    })
  }

  const indexes = useMemo(() => {
    const map = {}
    midData.forEach(r => {
      if (!map[r.index_code]) map[r.index_code] = { code: r.index_code, name: r.index_name }
    })
    return sortIndexes(map)
  }, [midData])

  const rsiIndexes = useMemo(() => {
    const map = {}
    rsiData.forEach(r => {
      if (!map[r.index_code]) map[r.index_code] = { code: r.index_code, name: r.index_name }
    })
    return sortIndexes(map)
  }, [rsiData])

  const dataRange = useMemo(() => {
    let min = null
    let max = null
    const push = (d) => {
      if (!d) return
      if (min == null || d < min) min = d
      if (max == null || d > max) max = d
    }
    midData.forEach(r => push(r.week_date))
    voteData.forEach(r => push(r.vote_date))
    rsiData.forEach(r => push(r.week_date))
    return min ? { min, max } : null
  }, [midData, voteData, rsiData])

  const presets = useMemo(() => {
    const t = dayjs()
    const list = [
      { label: '最近一年', value: [t.subtract(1, 'year'), t] },
      { label: '最近两年', value: [t.subtract(2, 'year'), t] },
      { label: '最近三年', value: [t.subtract(3, 'year'), t] },
    ]
    if (dataRange) list.push({ label: '全部时间', value: [dayjs(dataRange.min), dayjs(dataRange.max)] })
    return list
  }, [dataRange])

  const inRange = (d) => {
    if (!range || range.length !== 2 || !range[0] || !range[1]) return true
    const s = range[0].format('YYYY-MM-DD')
    const e = range[1].format('YYYY-MM-DD')
    return d >= s && d <= e
  }

  const midFiltered = useMemo(() => midData.filter(r => inRange(r.week_date)), [midData, range])
  const voteFiltered = useMemo(() => voteData.filter(r => inRange(r.vote_date)), [voteData, range])
  const rsiFiltered = useMemo(() => rsiData.filter(r => inRange(r.week_date)), [rsiData, range])

  // 中期指数 / RSI：按周聚合信号数量
  const midStats = useMemo(() => {
    const byDate = {}
    midFiltered.forEach(r => {
      if (!byDate[r.week_date]) byDate[r.week_date] = { date: r.week_date, buy: 0, end: 0 }
      if (r.is_buy_signal) byDate[r.week_date].buy++
      else if (r.is_end_signal) byDate[r.week_date].end++
    })
    return Object.values(byDate).sort((a, b) => a.date.localeCompare(b.date))
  }, [midFiltered])

  const rsiStats = useMemo(() => {
    const byDate = {}
    rsiFiltered.forEach(r => {
      if (!byDate[r.week_date]) byDate[r.week_date] = { date: r.week_date, rsiBuy: 0, rsiSell: 0 }
      if (r.is_buy_signal) byDate[r.week_date].rsiBuy++
      else if (r.is_sell_signal) byDate[r.week_date].rsiSell++
    })
    return Object.values(byDate).sort((a, b) => a.date.localeCompare(b.date))
  }, [rsiFiltered])

  // 合并各数据源到同一时间轴，并对缺失日期做前值填充，保证折线连续
  const chartData = useMemo(() => {
    const midMap = {}
    midStats.forEach(s => { midMap[s.date] = s })
    const rsiMap = {}
    rsiStats.forEach(s => { rsiMap[s.date] = s })
    const voteMap = {}
    voteFiltered.forEach(v => { voteMap[v.vote_date] = v })
    const dates = [...new Set([...Object.keys(midMap), ...Object.keys(rsiMap), ...Object.keys(voteMap)])].sort()

    let lastBuy = null, lastEnd = null, lastDiff = null, lastBull = null, lastBear = null, lastRsiBuy = null, lastRsiSell = null
    return dates.map(d => {
      const m = midMap[d]
      if (m) { lastBuy = m.buy; lastEnd = m.end }
      const rs = rsiMap[d]
      if (rs) { lastRsiBuy = rs.rsiBuy; lastRsiSell = rs.rsiSell }
      const v = voteMap[d]
      if (v) { lastDiff = v.long_short_diff; lastBull = v.bull_pct; lastBear = v.bear_pct }
      return {
        date: d,
        buy: lastBuy, end: lastEnd,
        bull: lastBull, bear: lastBear,
        rsiBuy: lastRsiBuy, rsiSell: lastRsiSell,
        diff: lastDiff,
      }
    })
  }, [midStats, rsiStats, voteFiltered])

  const rows = useMemo(() => {
    const byDate = {}
    midFiltered.forEach(r => {
      if (!byDate[r.week_date]) byDate[r.week_date] = { key: r.week_date, week_date: r.week_date }
      byDate[r.week_date][r.index_code] = r
    })
    return Object.values(byDate).sort((a, b) => b.week_date.localeCompare(a.week_date))
  }, [midFiltered])

  const rsiRows = useMemo(() => {
    const byDate = {}
    rsiFiltered.forEach(r => {
      if (!byDate[r.week_date]) byDate[r.week_date] = { key: r.week_date, week_date: r.week_date }
      byDate[r.week_date][r.index_code] = r
    })
    return Object.values(byDate).sort((a, b) => b.week_date.localeCompare(a.week_date))
  }, [rsiFiltered])

  const renderCell = (record) => {
    if (!record) return null
    const bg = record.is_buy_signal ? '#ff4d4f' : record.is_end_signal ? '#52c41a' : null
    if (!bg) return null
    return <div style={{ width: '100%', height: 18, borderRadius: 3, background: bg }} />
  }

  const renderRsiCell = (record) => {
    if (!record) return null
    const bg = record.is_buy_signal ? '#722ed1' : record.is_sell_signal ? '#fa8c16' : null
    if (!bg) return null
    return <div style={{ width: '100%', height: 18, borderRadius: 3, background: bg }} />
  }

  const midColumns = [
    {
      title: '日期', dataIndex: 'week_date', key: 'week_date', fixed: 'left', width: 110,
      render: (v) => <span style={{ fontWeight: 600 }}>{v}</span>,
    },
    ...indexes.map(ix => ({
      title: (
        <div>
          <div style={{ fontWeight: 600 }}>{ix.code}</div>
          <div style={{ fontSize: 12, color: '#888' }}>{ix.name}</div>
        </div>
      ),
      dataIndex: ix.code, key: ix.code, width: 72, align: 'center',
      render: (record) => renderCell(record),
    })),
  ]

  const rsiColumns = [
    {
      title: '日期', dataIndex: 'week_date', key: 'week_date', fixed: 'left', width: 110,
      render: (v) => <span style={{ fontWeight: 600 }}>{v}</span>,
    },
    ...rsiIndexes.map(ix => ({
      title: (
        <div>
          <div style={{ fontWeight: 600 }}>{ix.code}</div>
          <div style={{ fontSize: 12, color: '#888' }}>{ix.name}</div>
        </div>
      ),
      dataIndex: ix.code, key: ix.code, width: 72, align: 'center',
      render: (record) => renderRsiCell(record),
    })),
  ]

  const voteColumns = [
    {
      title: '投票日期', dataIndex: 'vote_date', key: 'vote_date', fixed: 'left', width: 120,
      render: (v) => <span style={{ fontWeight: 600 }}>{v}</span>,
    },
    {
      title: '看涨(%)', dataIndex: 'bull_pct', key: 'bull_pct', width: 100, align: 'right',
      render: (v) => <span style={{ color: '#cf1322', fontWeight: 600 }}>{v ?? '-'}</span>,
    },
    {
      title: '看跌(%)', dataIndex: 'bear_pct', key: 'bear_pct', width: 100, align: 'right',
      render: (v) => <span style={{ color: '#3f8600', fontWeight: 600 }}>{v ?? '-'}</span>,
    },
    {
      title: '横盘(%)', dataIndex: 'flat_pct', key: 'flat_pct', width: 100, align: 'right',
      render: (v) => (v == null ? '-' : <span style={{ color: '#8c6d1f' }}>{v}%</span>),
    },
    {
      title: '多空差(%)', dataIndex: 'long_short_diff', key: 'long_short_diff', width: 110, align: 'right',
      render: (v) => {
        if (v == null) return '-'
        return <span style={{ color: v >= 0 ? '#cf1322' : '#3f8600', fontWeight: 600 }}>{v > 0 ? '+' : ''}{v}%</span>
      },
    },
    {
      title: '深证综指', dataIndex: 'sz_comp_index', key: 'sz_comp_index', width: 110, align: 'right',
      render: (v) => (v == null ? '-' : <span>{Number(v).toFixed(2)}</span>),
    },
    {
      title: '投票人数', dataIndex: 'vote_count', key: 'vote_count', width: 110, align: 'right',
      render: (v) => (v == null ? '-' : <span>{Number(v).toLocaleString()}</span>),
    },
  ]

  // 「情绪恐慌 + 中期结束扩散」标记：多空差 < -20 且 当日结束指数 > 12
  const warnMarkers = useMemo(() => chartData
    .filter(d => d.diff != null && d.diff < -20 && d.end != null && d.end > 12)
    .map(d => ({ date: d.date, value: d.diff, axis: 'right' })), [chartData])

  // 「看跌过热」标记：看跌% > 39（菱形）
  const bearMarkers = useMemo(() => chartData
    .filter(d => d.bear != null && d.bear > 39)
    .map(d => ({ date: d.date, value: d.bear, axis: 'right', shape: 'diamond', color: '#fa8c16' })), [chartData])

  return (
    <>
      <div className="page-header">
        <p>中期指数 + RSI中期指数 + 周末投票（各 {indexes.length} 个指数；红/绿=中期买入/结束，紫/橙=RSI买入/卖出，蓝=多空差，深红/深绿虚线=看涨/看跌%）</p>
      </div>

      <div style={{ marginBottom: 12, display: 'flex', alignItems: 'center', gap: 12 }}>
        <span style={{ fontSize: 13, color: '#666' }}>时间范围：</span>
        <RangePicker
          value={range}
          onChange={(v) => { if (v && v[0] && v[1]) setRange(v) }}
          presets={presets}
          allowClear={false}
          format="YYYY-MM-DD"
        />
        <span style={{ fontSize: 12, color: '#999' }}>
          当前范围共 {chartData.length} 期（{chartData.length ? `${chartData[0].date} ~ ${chartData[chartData.length - 1].date}` : '无数据'}）
        </span>
      </div>

      <div style={{ marginBottom: 8, display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={{ fontSize: 12, color: '#999' }}>图1 买卖情绪：红=中期买入数、绿=中期结束数（左轴，上限=指数个数）；图2 RSI 情绪：紫=RSI买入数、橙=RSI卖出数；图3 多空差：蓝实线=多空差%，深红/深绿虚线=看涨/看跌%（右轴，自适应）。鼠标悬停任一图，三图同日期联动显示并对齐同一垂直线</span>
      </div>

      <div style={{ marginBottom: 14, fontSize: 13, fontWeight: 600 }}>
        图1 · 买卖情绪
        {hoverDate && <span style={{ marginLeft: 12, fontWeight: 400, color: '#1677ff' }}>当前日期：{hoverDate}</span>}
      </div>
      <div className="table-wrapper" style={{ marginBottom: 24 }}>
        <LineChart data={chartData} series={MOOD_SERIES} dateKey="date" height={280}
          leftMax={Math.max(indexes.length, rsiIndexes.length)}
          padLOverride={56} padROverride={52}
          hoverDate={hoverDate} onHoverDate={setHoverDate} />
      </div>

      <div style={{ marginBottom: 14, fontSize: 13, fontWeight: 600 }}>图2 · RSI 情绪</div>
      <div className="table-wrapper" style={{ marginBottom: 24 }}>
        <LineChart data={chartData} series={RSI_SERIES} dateKey="date" height={240}
          leftMax={Math.max(indexes.length, rsiIndexes.length)}
          padLOverride={56} padROverride={52}
          hoverDate={hoverDate} onHoverDate={setHoverDate} />
      </div>

      <div style={{ marginBottom: 14, fontSize: 13, fontWeight: 600 }}>
        图3 · 多空差
        <span style={{ marginLeft: 12, fontWeight: 400, color: '#999' }}>红点 = 多空差 &lt; -20 且当日结束指数 &gt; 12；橙色菱形 = 看跌% &gt; 39</span>
      </div>
      <div className="table-wrapper" style={{ marginBottom: 24 }}>
        <LineChart data={chartData} series={DIFF_SERIES} dateKey="date" height={220}
          padLOverride={56} padROverride={52}
          hoverDate={hoverDate} onHoverDate={setHoverDate}
          markers={[...warnMarkers, ...bearMarkers]}
          refLines={[
            { value: 20, color: '#bbb', label: '+20', axis: 'right' },
            { value: -20, color: '#bbb', label: '-20', axis: 'right' },
            { value: 0, color: '#bbb', label: '多空差 0', axis: 'right' },
          ]} />
      </div>

      <div style={{ marginBottom: 8, display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
        <span style={{ fontSize: 13, fontWeight: 600 }}>中期指数信号矩阵</span>
        <span style={{ fontSize: 12, color: '#999' }}>（红=买入，绿=结束）</span>
      </div>

      <div className="table-wrapper" style={{ marginBottom: 24 }}>
        <Table
          rowKey="week_date" columns={midColumns} dataSource={rows} loading={loading}
          pagination={false}
          scroll={{ x: 'max-content', y: 500 }} size="small"
        />
      </div>

      <div style={{ marginBottom: 8, display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
        <span style={{ fontSize: 13, fontWeight: 600 }}>RSI中期指数信号矩阵</span>
        <span style={{ fontSize: 12, color: '#999' }}>（紫=RSI买入，橙=RSI卖出）</span>
      </div>

      <div className="table-wrapper" style={{ marginBottom: 24 }}>
        <Table
          rowKey="week_date" columns={rsiColumns} dataSource={rsiRows} loading={loading}
          pagination={false}
          scroll={{ x: 'max-content', y: 500 }} size="small"
        />
      </div>

      <div style={{ marginBottom: 8, display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
        <span style={{ fontSize: 13, fontWeight: 600 }}>周末投票明细</span>
        <span style={{ fontSize: 12, color: '#999' }}>（共 {voteFiltered.length} 期）</span>
      </div>

      <div className="table-wrapper">
        <Table
          sticky
          rowKey="vote_date" columns={voteColumns} dataSource={voteFiltered} loading={loading}
          pagination={{ pageSize: 100, showSizeChanger: false }}
          scroll={{ x: 760 }} size="middle"
        />
      </div>

      <div className="rule-box">
        <div className="rule-title">模型规则：</div>
        <ol>
          <li><code>中期买入</code>：本周收盘价 ≥ 最近 4 周最高收盘价；<code>中期结束</code>：≤ 最近 4 周最低收盘价</li>
          <li><code>RSI金叉</code>：前一周 RSI1 ≥ RSI2 且 本周 RSI1 &lt; RSI2 不成立（即上穿）；<code>RSI买入</code>：金叉且 RSI1 &gt; RSI3</li>
          <li><code>RSI死叉</code>：前一周 RSI1 ≥ RSI2 且 本周 RSI1 &lt; RSI2 且 本周 RSI1 &lt; RSI3；确认后为 <code>RSI卖出</code></li>
          <li><code>投票</code>：「未来5个交易日指数走势」周末投票，输出看涨/看跌/横盘占比</li>
        </ol>
        <div className="rule-title">运行时间：</div>
        <ol>
          <li>每周六 <code>06:00 / 06:30</code>（crontab）</li>
        </ol>
        <div className="rule-title">数据库表：</div>
        <div><code>dwd_mkt_midterm_index_signal_w</code>、<code>dwd_mkt_index_rsi_signal_w</code>、<code>ads_mkt_weekend_vote_d</code></div>
      </div>
    </>
  )
}
