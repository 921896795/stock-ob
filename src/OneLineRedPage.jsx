import React, { useState, useEffect, useCallback, useMemo } from 'react'
import { Table, Select, Input, message } from 'antd'
import { BoardSelect, DateSelect } from './BoardFilter'

const fmtNum = (v) => (v === null || v === undefined || v === '' ? '-' : Number(v).toFixed(2))

export default function OneLineRedPage() {
  const [data, setData] = useState([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(false)
  const [dates, setDates] = useState([])
  const [date, setDate] = useState(undefined)
  const [minPct, setMinPct] = useState(undefined)
  const [keyword, setKeyword] = useState('')
  const [boards, setBoards] = useState([])

  useEffect(() => {
    fetch('/api/one-line-red/dates')
      .then(r => r.json())
      .then(setDates)
      .catch(() => {})
  }, [])

  const fetchData = useCallback(async (p = 1) => {
    setLoading(true)
    try {
      const params = new URLSearchParams({ page: p, pageSize: 100 })
      if (date) params.set('date', date)
      if (minPct) params.set('minPct', minPct)
      if (keyword) params.set('keyword', keyword)
      if (boards.length) params.set('boards', boards.join(','))

      const res = await fetch(`/api/one-line-red/stocks?${params}`)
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
  }, [date, minPct, keyword, boards])

  useEffect(() => {
    fetchData(1)
  }, [fetchData])

  const columns = [
    { title: '信号日', dataIndex: 'signal_date', key: 'signal_date', width: 110 },
    { title: '股票代码', dataIndex: 'stock_code', key: 'stock_code', width: 110 },
    { title: '股票名称', dataIndex: 'stock_name', key: 'stock_name', width: 120 },
    { title: '收盘价', dataIndex: 'close_price', key: 'close_price', width: 100, align: 'right', render: fmtNum },
    { title: '当日最高价', dataIndex: 'high_price', key: 'high_price', width: 110, align: 'right', render: fmtNum },
    {
      title: '当日涨幅(%)', dataIndex: 'pct_change', key: 'pct_change', width: 110, align: 'right',
      render: (v) => {
        const n = Number(v)
        if (v === null || v === undefined || v === '' || isNaN(n)) return '-'
        return (
          <span style={{ color: n >= 0 ? '#cf1322' : '#3f8600', fontWeight: 600 }}>
            {n >= 0 ? '+' : ''}{n.toFixed(2)}%
          </span>
        )
      },
    },
    { title: 'RPS20', dataIndex: 'rps_20d', key: 'rps_20d', width: 90, align: 'right', render: fmtNum },
    { title: 'RPS50', dataIndex: 'rps_50d', key: 'rps_50d', width: 90, align: 'right', render: fmtNum },
    { title: 'RPS120', dataIndex: 'rps_120d', key: 'rps_120d', width: 90, align: 'right', render: fmtNum },
    { title: 'RPS250', dataIndex: 'rps_250d', key: 'rps_250d', width: 90, align: 'right', render: fmtNum },
    {
      title: '距一年新高', dataIndex: 'near_high_ratio', key: 'near_high_ratio', width: 110, align: 'right',
      render: (v) => (v === null || v === undefined || v === '' ? '-' : `${(Number(v) * 100).toFixed(1)}%`),
    },
  ]

  return (
    <>
      <div className="page-header">
        <p>共 {total.toLocaleString()} 条记录</p>
      </div>

      <div className="filter-bar">
        <DateSelect value={date} onChange={setDate} placeholder="信号日" />
        <Select
          placeholder="当日涨幅" style={{ width: 150 }}
          value={minPct} onChange={(v) => setMinPct(v)}
          options={[{ label: '涨幅 ≥ 5%', value: 5 }, { label: '涨幅 ≥ 7%', value: 7 }, { label: '涨幅 ≥ 10%', value: 10 }]}
        />
        <span>板块：</span>
        <BoardSelect value={boards} onChange={setBoards} />
        <Input.Search
          placeholder="搜索股票代码或名称" style={{ width: 240 }}
          allowClear onSearch={(v) => setKeyword(v)} enterButton="搜索"
        />
      </div>

      <div className="table-wrapper">
        <Table
          sticky
          rowKey={(r) => `${r.signal_date}_${r.stock_code}`} columns={columns} dataSource={data} loading={loading}
          pagination={{
            current: page, pageSize: 100, total,
            showTotal: (t) => `共 ${t.toLocaleString()} 条`,
            showSizeChanger: false,
            onChange: (p) => fetchData(p),
          }}
          scroll={{ x: 1300 }} size="middle"
        />
      </div>

      <div className="rule-box">
        <div className="rule-title">模型说明：</div>
        <ol>
          <li>一线红：单条长期均线由绿翻红的信号，记录后复权收盘价、当日最高价、当日涨幅、RPS20/50/120/250 及距一年新高比例 HIGH/HHV(HIGH,250)。</li>
        </ol>
        <div className="rule-title">数据库表：</div>
        <ol>
          <li><code>ads_mkt_one_line_red_d</code></li>
        </ol>
      </div>
    </>
  )
}
