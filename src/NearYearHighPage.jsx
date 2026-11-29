import React, { useState, useEffect, useCallback } from 'react'
import { Table, Select, Input, InputNumber, message } from 'antd'
import { BoardSelect, DateSelect } from './BoardFilter'

const EXCHANGE_OPTIONS = [
  { label: '沪市 SH', value: 'SH' },
  { label: '深市 SZ', value: 'SZ' },
  { label: '北市 BJ', value: 'BJ' },
]

const fmtPrice = (v) => (v === null || v === undefined ? '-' : Number(v).toFixed(2))
const fmtRatio = (v) => (v === null || v === undefined ? '-' : `${(Number(v) * 100).toFixed(2)}%`)

const columns = [
  { title: '交易日期', dataIndex: 'trade_date', key: 'trade_date', width: 120 },
  { title: '股票代码', dataIndex: 'stock_code', key: 'stock_code', width: 120 },
  { title: '股票名称', dataIndex: 'stock_name', key: 'stock_name', width: 120 },
  { title: '交易所', dataIndex: 'exchange', key: 'exchange', width: 90 },
  { title: '收盘价', dataIndex: 'close_price', key: 'close_price', width: 100, render: fmtPrice },
  { title: '250日最高价', dataIndex: 'hhv_high_250d', key: 'hhv_high_250d', width: 120, render: fmtPrice },
  { title: '接近度', dataIndex: 'close_hhv_ratio', key: 'close_hhv_ratio', width: 100, render: fmtRatio },
  { title: '来源', dataIndex: 'source_name', key: 'source_name', width: 100 },
]

export default function NearYearHighPage() {
  const [data, setData] = useState([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(false)
  const [dates, setDates] = useState([])
  const [date, setDate] = useState(undefined)
  const [exchange, setExchange] = useState(undefined)
  const [ratio, setRatio] = useState(undefined)
  const [keyword, setKeyword] = useState('')
  const [boards, setBoards] = useState([])

  useEffect(() => {
    fetch('/api/near-year-high/dates')
      .then(r => r.json())
      .then(setDates)
      .catch(() => {})
  }, [])

  const fetchData = useCallback(async (p = 1) => {
    setLoading(true)
    try {
      const params = new URLSearchParams({ page: p, pageSize: 100 })
      if (date) params.set('date', date)
      if (exchange) params.set('exchange', exchange)
      if (ratio) params.set('ratio', ratio)
      if (keyword) params.set('keyword', keyword)
      if (boards.length) params.set('boards', boards.join(','))

      const res = await fetch(`/api/near-year-high/stocks?${params}`)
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
  }, [date, exchange, ratio, keyword, boards])

  useEffect(() => {
    fetchData(1)
  }, [fetchData])

  return (
    <>
      <div className="page-header">
        <p>共 {total.toLocaleString()} 条记录</p>
      </div>

      <div className="filter-bar">
        <DateSelect value={date} onChange={setDate} placeholder="交易日期" />
        <Select
          allowClear placeholder="交易所" style={{ width: 130 }}
          value={exchange} onChange={(v) => setExchange(v)}
          options={EXCHANGE_OPTIONS}
        />
        <InputNumber
          placeholder="最低接近度" style={{ width: 130 }}
          min={0.9} max={1} step={0.01} value={ratio}
          onChange={(v) => setRatio(v || undefined)}
          allowClear
        />
        <Input.Search
          placeholder="搜索股票代码或名称" style={{ width: 240 }}
          allowClear onSearch={(v) => setKeyword(v)} enterButton="搜索"
        />
        <span>板块：<BoardSelect value={boards} onChange={setBoards} /></span>
      </div>

      <div className="table-wrapper">
        <Table
          sticky
          rowKey="id" columns={columns} dataSource={data} loading={loading}
          pagination={{
            current: page, pageSize: 100, total,
            showTotal: (t) => `共 ${t.toLocaleString()} 条`,
            showSizeChanger: false,
            onChange: (p) => fetchData(p),
          }}
          scroll={{ x: 900 }} size="middle"
        />
      </div>

      <div className="rule-box">
        <div className="rule-title">模型规则：</div>
        <ol>
          <li>信号：<code>CLOSE / HHV(HIGH, 250) &gt; 0.9</code>，即收盘价接近或创 250 日（近一年）新高</li>
          <li>接近度 = 收盘价 ÷ 250 日最高价，越接近 100% 越强</li>
          <li>数据范围：2020 年至今，仅记录命中信号当日</li>
        </ol>

        <div className="rule-title">数据库表：</div>
        <div><code>dwd_mkt_near_year_high_d</code></div>
      </div>
    </>
  )
}
