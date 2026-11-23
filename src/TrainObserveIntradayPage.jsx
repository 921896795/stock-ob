import React, { useState, useEffect, useCallback } from 'react'
import { Table, Select, Input, message } from 'antd'

const fmtNum = (v) => (v === null || v === undefined || v === '' ? '-' : Number(v).toFixed(2))

const ynRender = (v) => (v
  ? <span style={{ color: '#cf1322', fontWeight: 600 }}>是</span>
  : <span style={{ color: '#8c8c8c' }}>否</span>)

export default function TrainObserveIntradayPage() {
  const [data, setData] = useState([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(false)
  const [dates, setDates] = useState([])
  const [date, setDate] = useState(undefined)
  const [keyword, setKeyword] = useState('')

  useEffect(() => {
    fetch('/api/train-observe-intraday/dates')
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

      const res = await fetch(`/api/train-observe-intraday/stocks?${params}`)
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
  }, [date, keyword])

  useEffect(() => {
    fetchData(1)
  }, [fetchData])

  const columns = [
    { title: '交易日', dataIndex: 'trade_date', key: 'trade_date', width: 110 },
    { title: '股票代码', dataIndex: 'stock_code', key: 'stock_code', width: 110 },
    { title: '股票名称', dataIndex: 'stock_name', key: 'stock_name', width: 130 },
    { title: '信号类型', dataIndex: 'signal_type', key: 'signal_type', width: 100, align: 'center' },
    { title: '收盘价', dataIndex: 'close_price', key: 'close_price', width: 100, align: 'right', render: fmtNum },
    { title: '换手率(%)', dataIndex: 'turnover_pct', key: 'turnover_pct', width: 100, align: 'right', render: fmtNum },
    { title: 'RPS50', dataIndex: 'rps_50d', key: 'rps_50d', width: 90, align: 'right', render: fmtNum },
    { title: 'RPS120', dataIndex: 'rps_120d', key: 'rps_120d', width: 90, align: 'right', render: fmtNum },
    { title: 'RPS250', dataIndex: 'rps_250d', key: 'rps_250d', width: 90, align: 'right', render: fmtNum },
    { title: '120日回撤(%)', dataIndex: 'drawdown_120d_pct', key: 'drawdown_120d_pct', width: 120, align: 'right', render: fmtNum },
    { title: '回踩和新高', dataIndex: 'is_mrgc', key: 'is_mrgc', width: 100, align: 'center', render: ynRender },
    { title: '顺拐成功', dataIndex: 'is_sxhcg', key: 'is_sxhcg', width: 100, align: 'center', render: ynRender },
    { title: '更新时间', dataIndex: 'updated_at', key: 'updated_at', width: 160 },
  ]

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
        <Input.Search
          placeholder="搜索股票代码或名称" style={{ width: 240 }}
          allowClear onSearch={(v) => setKeyword(v)} enterButton="搜索"
        />
      </div>

      <div className="table-wrapper">
        <div className="table-title">信号明细（按交易日倒序）</div>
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
          scroll={{ x: 1440 }} size="middle"
        />
      </div>

      <div className="rule-box">
        <div className="rule-title">模型解释：</div>
        <div>火车（盘中）用于捕捉盘中出现的火车模型信号，逻辑与日线火车一致，但基于当日盘中快照计算，更早提示资金异动，需结合当日量能与收盘确认。</div>
        <div style={{ marginTop: 4 }}>运行时间：11:31 / 14:26（观察点 11:30 / 14:25，触发晚 1 分钟错开限流）</div>
      </div>

      <div className="rule-box">
        <div className="rule-title">数据库表：</div>
        <div><code>dwd_mkt_train_observe_intraday_snap</code>（字段：收盘价、换手率、RPS50 / RPS120 / RPS250、120日回撤、回踩和新高条件、顺拐成功条件、信号类型）</div>
      </div>
    </>
  )
}
