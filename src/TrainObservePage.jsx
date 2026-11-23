import React, { useState, useEffect, useCallback } from 'react'
import { Table, Select, Input, message } from 'antd'

const fmtNum = (v) => (v === null || v === undefined || v === '' ? '-' : Number(v).toFixed(2))

const ynRender = (v) => (v
  ? <span style={{ color: '#cf1322', fontWeight: 600 }}>是</span>
  : <span style={{ color: '#8c8c8c' }}>否</span>)

export default function TrainObservePage() {
  const [data, setData] = useState([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(false)
  const [dates, setDates] = useState([])
  const [date, setDate] = useState(undefined)
  const [keyword, setKeyword] = useState('')

  useEffect(() => {
    fetch('/api/train-observe/dates')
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

      const res = await fetch(`/api/train-observe/stocks?${params}`)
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
          scroll={{ x: 1280 }} size="middle"
        />
      </div>

      <div className="rule-box">
        <div className="rule-title">模型解释：</div>

        <div className="rule-title">一、MRGC 组（新高回踩）</div>
        <div>基础三条件全部 AND：</div>
        <ol>
          <li><code>换手率 &lt; 25%</code></li>
          <li><code>120 日回撤 ≤ 50%</code>，且自峰顶以来从未跌破 50%（<code>COUNT(回撤 &gt; 0.5) = 0</code>）</li>
          <li><code>C / HHV(C,250) &gt; 0.7</code>（收盘站在一年最高收盘的 7 成以上）</li>
        </ol>
        <div>再叠加四个 XG 子条件之一（OR）：</div>
        <ol>
          <li><code>XG1</code>：价格条件「5 日内至少 1 天收盘 = 250 日最高收盘」；RPS 条件「<code>RPS120/RPS250 ≥ 96</code>，或 <code>RPS120 ≥ 95</code> 且 <code>RPS50 ≥ 95</code>」</li>
          <li><code>XG2</code>：<code>C/HHV(H,250) ≥ 0.85</code>；<code>RPS120/RPS250 ≥ 97</code></li>
          <li><code>XG3</code>：<code>C/HHV(H,250) ≥ 0.70</code>；<code>RPS120/RPS250 ≥ 98</code></li>
          <li><code>XG4</code>：<code>回撤 ≤ 35%</code> 且 <code>C/HHV(C,250) &gt; 0.8</code>；<code>RPS120/RPS250 ≥ 95</code></li>
        </ol>
        <div>注意：XG1 用收盘价比，XG2/XG3 用最高价比——公式原文如此，逐条对齐。</div>

        <div className="rule-title">二、SXHCG 组（趋势跟随）</div>
        <div>六个条件全部 AND：</div>
        <ol>
          <li><code>RPS120 + RPS250 &gt; 185</code></li>
          <li>趋势向上：<code>C &gt; MA20</code>，30 日内 ≥25 天收在 MA250 上、≥25 天收在 MA200 上，且（近 10 日 ≥9 天在 MA20 上 或 近 4 日 ≥3 天在 MA10 上且在 MA20 上）</li>
          <li><code>20 日回撤 ≤ 25%</code>，且 <code>C / HHV(C,250) &gt; 0.8</code></li>
          <li>均线多头：<code>MA20 连续 5 日上行</code> 且 <code>MA10 连续 5 日 ≥ MA20</code>；或 <code>MA10/MA20 同向上行</code> 且 <code>MA10 ≥ MA20</code></li>
          <li><code>换手率 &lt; 15%</code></li>
          <li><code>120 日回撤 ≤ 50%</code>（与 MRGC001 同一条件）</li>
        </ol>
      </div>

      <div className="rule-box">
        <div className="rule-title">运行时间：</div>
        <div>盘后：19:00（重试至 19:55）</div>
        <div>兜底：23:45（<code>--trade-date</code>）</div>
        <div className="rule-title">数据库表：</div>
        <div><code>dwd_mkt_train_observe_d</code>（字段：收盘价、换手率、RPS50 / RPS120 / RPS250、120日回撤、回踩和新高条件、顺拐成功条件、信号类型）</div>
      </div>
    </>
  )
}
