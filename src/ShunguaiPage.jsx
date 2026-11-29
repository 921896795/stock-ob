import React, { useState, useEffect, useCallback } from 'react'
import { Table, Input, message } from 'antd'
import { BoardSelect, DateSelect } from './BoardFilter'

const fmtNum = (v, digits = 2) => (v === null || v === undefined || v === '' ? '-' : Number(v).toFixed(digits))
const renderFlag = (v) => (v
  ? <span style={{ color: '#cf1322', fontWeight: 600 }}>是</span>
  : <span style={{ color: '#8c8c8c' }}>否</span>)

export default function ShunguaiPage() {
  const [data, setData] = useState([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(false)
  const [dates, setDates] = useState([])
  const [date, setDate] = useState(undefined)
  const [keyword, setKeyword] = useState('')
  const [boards, setBoards] = useState([])

  useEffect(() => {
    fetch('/api/shunguai/dates')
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

      const res = await fetch(`/api/shunguai/stocks?${params}`)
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
  }, [date, keyword, boards])

  useEffect(() => {
    fetchData(1)
  }, [fetchData])

  const columns = [
    {
      title: '交易日', dataIndex: 'trade_date', key: 'trade_date', width: 120,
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
    { title: '收盘价', dataIndex: 'close_price', key: 'close_price', width: 100, align: 'right', render: fmtNum },
    {
      title: '涨跌幅', dataIndex: 'pct_change', key: 'pct_change', width: 100, align: 'right',
      render: (v) => {
        if (v === null || v === undefined || v === '') return '-'
        const n = Number(v)
        return <span style={{ color: n >= 0 ? '#cf1322' : '#3f8600' }}>{n.toFixed(2)}%</span>
      },
    },
    { title: 'RPS120日', dataIndex: 'rps_120d', key: 'rps_120d', width: 100, align: 'right', render: fmtNum },
    { title: 'RPS250日', dataIndex: 'rps_250d', key: 'rps_250d', width: 100, align: 'right', render: fmtNum },
    { title: 'RPS合计', dataIndex: 'rps_sum', key: 'rps_sum', width: 100, align: 'right', render: fmtNum },
    { title: '信号', dataIndex: 'sxhcg', key: 'sxhcg', width: 80, align: 'center', render: renderFlag },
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
        <Table
          sticky
          rowKey={(r) => `${r.trade_date}_${r.stock_code}`}
          columns={columns} dataSource={data} loading={loading}
          pagination={{
            current: page, pageSize: 100, total,
            showTotal: (t) => `共 ${t.toLocaleString()} 条`,
            showSizeChanger: false,
            onChange: (p) => fetchData(p),
          }}
          scroll={{ x: 1100 }} size="middle"
        />
      </div>

      <div className="rule-box">
        <div className="rule-title">数据库表：</div>
        <div><code>dwd_mkt_sxhc_d</code></div>
      </div>
    </>
  )
}
