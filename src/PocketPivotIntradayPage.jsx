import React, { useState, useEffect, useCallback, useMemo } from 'react'
import { Table, Input, message } from 'antd'
import { BoardSelect, DateSelect } from './BoardFilter'

const fmtNum = (v) => (v === null || v === undefined || v === '' ? '-' : Number(v).toFixed(2))

const pctRender = (v) => {
  const n = Number(v)
  if (v === null || v === undefined || v === '' || isNaN(n)) return '-'
  return (
    <span style={{ color: n >= 0 ? '#cf1322' : '#3f8600', fontWeight: 600 }}>
      {n >= 0 ? '+' : ''}{n.toFixed(2)}%
    </span>
  )
}

export default function PocketPivotIntradayPage() {
  const [data, setData] = useState([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(false)
  const [dates, setDates] = useState([])
  const [date, setDate] = useState(undefined)
  const [keyword, setKeyword] = useState('')
  const [boards, setBoards] = useState([])
  const [sortField, setSortField] = useState(null)
  const [sortOrder, setSortOrder] = useState(null)

  useEffect(() => {
    fetch('/api/pocket-pivot-intraday/dates')
      .then(r => r.json())
      .then(setDates)
      .catch(() => {})
  }, [])

  const fetchData = useCallback(async (p = 1) => {
    setLoading(true)
    try {
      const params = new URLSearchParams({ page: p, pageSize: 100 })
      if (date) params.set('date', date)
      if (keyword) params.set('keyword', keyword)
      if (boards.length) params.set('boards', boards.join(','))
      if (sortField && sortOrder) { params.set('sortField', sortField); params.set('sortOrder', sortOrder) }

      const res = await fetch(`/api/pocket-pivot-intraday/stocks?${params}`)
      const json = await res.json()

      if (json.error) throw new Error(json.error)
      setData(json.data || [])
      setTotal(json.total || 0)
      setPage(p)
    } catch (err) {
      message.error('加载数据失败: ' + err.message)
      setData([])
      setTotal(0)
    } finally {
      setLoading(false)
    }
  }, [date, keyword, boards, sortField, sortOrder])

  useEffect(() => {
    fetchData(1)
  }, [fetchData])

  const sp = (key) => ({ sorter: true, sortOrder: sortField === key ? sortOrder : null })

  const columns = [
    { title: '交易日', dataIndex: 'trade_date', key: 'trade_date', width: 110 },
    { title: '股票代码', dataIndex: 'stock_code', key: 'stock_code', width: 110 },
    { title: '股票名称', dataIndex: 'stock_name', key: 'stock_name', width: 130 },
    { title: '收盘价', dataIndex: 'close_price', key: 'close_price', width: 100, align: 'right', render: fmtNum },
    { title: '涨幅(%)', dataIndex: 'pct_change', key: 'pct_change', width: 100, align: 'right', render: pctRender, ...sp('pct_change') },
    { title: 'RPS50', dataIndex: 'rps_50d', key: 'rps_50d', width: 90, align: 'right', render: fmtNum },
    { title: 'RPS120', dataIndex: 'rps_120d', key: 'rps_120d', width: 90, align: 'right', render: fmtNum },
    { title: 'RPS250', dataIndex: 'rps_250d', key: 'rps_250d', width: 90, align: 'right', render: fmtNum },
    { title: '更新时间', dataIndex: 'updated_at', key: 'updated_at', width: 160 },
  ]

  return (
    <>
      <div className="page-header">
        <p>共 {total.toLocaleString()} 条记录</p>
      </div>

      <div className="filter-bar">
        <DateSelect value={date} onChange={setDate} />
        <span>板块：</span>
        <BoardSelect value={boards} onChange={setBoards} />
        <Input.Search
          placeholder="搜索股票代码或名称" style={{ width: 240 }}
          allowClear onSearch={(v) => setKeyword(v)} enterButton="搜索"
        />
      </div>

      <div className="table-wrapper">
        <div className="table-title">信号明细（按交易日倒序）</div>
        <Table
          sticky
          rowKey={(r) => `${r.stock_code}-${r.trade_date}`}
          columns={columns} dataSource={data} loading={loading}
          onChange={(_, __, sorter) => {
            setSortField(sorter.order ? sorter.columnKey : null)
            setSortOrder(sorter.order || null)
          }}
          pagination={{
            current: page, pageSize: 100, total,
            showTotal: (t) => `共 ${t.toLocaleString()} 条`,
            showSizeChanger: false,
            onChange: (p) => fetchData(p),
          }}
          scroll={{ x: 1080 }} size="middle"
        />
      </div>

      <div className="rule-box">
        <div className="rule-title">模型解释：</div>
        <div>口袋支点（盘中）用于捕捉盘中出现的口袋支点信号：在第二阶段（Stage 2）中期趋势向上的前提下，股价自基部或短期缩量回调后，于盘中放量重新突破前期阻力位 / 基部高点。相比日线信号，盘中信号更早提示资金异动，需结合当日量能与收盘确认。</div>
        <div style={{ marginTop: 4 }}>运行时间：14:30（14:25 快照之后）</div>
      </div>

      <div className="rule-box">
        <div className="rule-title">数据库表：</div>
        <div><code>dwd_mkt_pocket_pivot_intraday_d</code>（字段：收盘价、涨幅、RPS50 / RPS120 / RPS250、来源类型）</div>
      </div>
    </>
  )
}
