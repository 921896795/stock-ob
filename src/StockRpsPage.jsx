import React, { useState, useEffect, useCallback, useMemo } from 'react'
import { Table, Input, message } from 'antd'
import RpsTrendChart from './RpsTrendChart'
import { BoardSelect, DateSelect, filterRows } from './BoardFilter'

const fmtNum = (v, digits = 2) => (v === null || v === undefined || v === '' ? '-' : Number(v).toFixed(digits))

const RPS_COLS = [50, 120, 250, 5, 10, 20]

// 翻红阈值：is_red_* 字段在全表中一致对应 RPS >= 96
const RED_LINE = { value: 96, label: '翻红线 RPS≥96' }

const RPS_TREND_SERIES = [
  { key: 'rps_50d', color: '#1677ff', name: 'RPS50' },
  { key: 'rps_120d', color: '#fa8c16', name: 'RPS120' },
  { key: 'rps_250d', color: '#52c41a', name: 'RPS250' },
]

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
  const [boards, setBoards] = useState([])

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
    ...RPS_COLS.map((n, i) => {
      // 每对「RPS值 + 翻红」为一组，组间交替底色便于区分周期
      const bg = i % 2 === 0 ? '#f0f7ff' : '#ffffff'
      return ([
        {
          title: `RPS${n}日`, dataIndex: `rps_${n}d`, key: `rps_${n}d`, width: 100, align: 'right', render: fmtNum, ...sp(`rps_${n}d`),
          onCell: () => ({ style: { background: bg } }),
          onHeaderCell: () => ({ style: { background: bg } }),
        },
        {
          title: `翻红${n}日`, dataIndex: `is_red_${n}d`, key: `is_red_${n}d`, width: 90, align: 'center', ...sp(`is_red_${n}d`),
          onCell: () => ({ style: { background: bg } }),
          onHeaderCell: () => ({ style: { background: bg } }),
          render: (v) => (v
            ? <span style={{ color: '#cf1322', fontWeight: 600 }}>是</span>
            : <span style={{ color: '#8c8c8c' }}>否</span>),
        },
      ])
    }).flat(),
    { title: '红K数', dataIndex: 'red_cnt', key: 'red_cnt', width: 90, align: 'right', ...sp('red_cnt') },
  ]

  // 当前结果若为单只股票，则展示其 RPS 走势
  const chartStock = useMemo(() => {
    if (data.length === 0) return null
    const first = data[0].stock_code
    return data.every(r => r.stock_code === first) ? data[0] : null
  }, [data])

  const filtered = useMemo(() => filterRows(data, 'stock_code', boards), [data, boards])

  return (
    <>
      <div className="page-header">
        <p>共 {total.toLocaleString()} 条记录</p>
      </div>

      <div className="filter-bar">
        <DateSelect value={date} onChange={setDate} />
        <RpsSearchBox defaultValue="佰维存储" onCommit={(v) => setKeyword(v)} />
        <span>板块：<BoardSelect value={boards} onChange={setBoards} /></span>
      </div>

      {chartStock ? (
        <RpsTrendChart
          rows={data}
          title={`${chartStock.stock_name}（${chartStock.stock_code}）`}
          series={RPS_TREND_SERIES}
          redLine={RED_LINE}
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
          columns={columns} dataSource={filtered} loading={loading}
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
