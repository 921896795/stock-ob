import React, { useState, useEffect, useCallback, useMemo } from 'react'
import { Table, Select, Input, Button, message } from 'antd'
import dayjs from 'dayjs'
import { BoardSelect, DateRangeSelect } from './BoardFilter'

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
  const [range, setRange] = useState(() => [dayjs().subtract(1, 'year').format('YYYY-MM-DD'), dayjs().format('YYYY-MM-DD')])
  const [keyword, setKeyword] = useState('')
  const [boards, setBoards] = useState([])
  const [signalTypes, setSignalTypes] = useState([])
  const [group, setGroup] = useState(false)
  const [sortField, setSortField] = useState(null)
  const [sortOrder, setSortOrder] = useState(null)

  const sp = (key) => ({ sorter: true, sortOrder: sortField === key ? sortOrder : null })

  // 默认定位到最新交易日（单日）
  useEffect(() => {
    fetch('/api/train-observe/dates').then(r => r.json()).then(dates => {
      if (Array.isArray(dates) && dates.length) setRange([dates[0], dates[0]])
    }).catch(() => {})
  }, [])

  useEffect(() => {
    fetch('/api/train-observe/dates')
      .then(r => r.json())
      .then(setDates)
      .catch(() => {})
  }, [])

  const presets = useMemo(() => {
    const t = dayjs()
    const list = [
      { label: '最近一年', value: [t.subtract(1, 'year'), t] },
      { label: '最近两年', value: [t.subtract(2, 'year'), t] },
      { label: '最近三年', value: [t.subtract(3, 'year'), t] },
    ]
    if (dates.length) list.push({ label: '全部时间', value: [dayjs(dates[dates.length - 1]), dayjs(dates[0])] })
    return list
  }, [dates])

  const fetchData = useCallback(async (p = 1) => {
    setLoading(true)
    try {
      const params = new URLSearchParams({ page: p, pageSize: 40 })
      if (group) params.set('group', 1)
      if (range) { params.set('dateFrom', range[0]); params.set('dateTo', range[1]) }
      if (keyword) params.set('keyword', keyword)
      if (boards.length) params.set('boards', boards.join(','))
      if (signalTypes.length) params.set('signal_types', signalTypes.join(','))
      if (sortField && sortOrder) { params.set('sortField', sortField); params.set('sortOrder', sortOrder) }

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
  }, [range, keyword, boards, signalTypes, group, sortField, sortOrder])

  useEffect(() => {
    fetchData(1)
  }, [fetchData])

  // 切换「近一个月去重」视图：开启时自动把时间设为近一个月
  const toggleGroup = () => {
    if (!group) setRange([dayjs().subtract(1, 'month').format('YYYY-MM-DD'), dayjs().format('YYYY-MM-DD')])
    setGroup(g => !g)
  }

  // 明细列
  const detailColumns = [
    { title: '交易日', dataIndex: 'trade_date', key: 'trade_date', width: 110 },
    { title: '股票代码', dataIndex: 'stock_code', key: 'stock_code', width: 110 },
    { title: '股票名称', dataIndex: 'stock_name', key: 'stock_name', width: 130 },
    { title: '信号类型', dataIndex: 'signal_type', key: 'signal_type', width: 100, align: 'center' },
    { title: '收盘价', dataIndex: 'close_price', key: 'close_price', width: 100, align: 'right', render: fmtNum },
    { title: '涨幅(%)', dataIndex: 'pct_chg', key: 'pct_chg', width: 100, align: 'right', render: fmtNum, ...sp('pct_chg') },
    { title: '换手率(%)', dataIndex: 'turnover_pct', key: 'turnover_pct', width: 100, align: 'right', render: fmtNum },
    { title: 'RPS50', dataIndex: 'rps_50d', key: 'rps_50d', width: 90, align: 'right', render: fmtNum },
    { title: 'RPS120', dataIndex: 'rps_120d', key: 'rps_120d', width: 90, align: 'right', render: fmtNum },
    { title: 'RPS250', dataIndex: 'rps_250d', key: 'rps_250d', width: 90, align: 'right', render: fmtNum },
    { title: '120日回撤(%)', dataIndex: 'drawdown_120d_pct', key: 'drawdown_120d_pct', width: 120, align: 'right', render: fmtNum },
    { title: '回踩和新高', dataIndex: 'is_mrgc', key: 'is_mrgc', width: 100, align: 'center', render: ynRender },
    { title: '顺拐成功', dataIndex: 'is_sxhcg', key: 'is_sxhcg', width: 100, align: 'center', render: ynRender },
  ]

  // 去重列：交易日取并集、RPS250 取所有值，其他字段不展示
  const groupColumns = [
    { title: '股票代码', dataIndex: 'stock_code', key: 'stock_code', width: 120 },
    { title: '股票名称', dataIndex: 'stock_name', key: 'stock_name', width: 140 },
    { title: '交易日（并集）', dataIndex: 'trade_dates', key: 'trade_dates', width: 380, render: (v) => v || '-' },
    { title: 'RPS250（所有值）', dataIndex: 'rps250_list', key: 'rps250_list', width: 280, render: (v) => v || '-' },
  ]

  return (
    <>
      <div className="page-header">
        <p>共 {total.toLocaleString()} {group ? '只股票' : '条记录'}</p>
      </div>

      <div className="filter-bar">
        <DateRangeSelect value={range} onChange={setRange} presets={presets} />
        <Input.Search
          placeholder="搜索股票代码或名称" style={{ width: 240 }}
          allowClear onSearch={(v) => setKeyword(v)} enterButton="搜索"
        />
        <span>板块：<BoardSelect value={boards} onChange={setBoards} /></span>
        <Select
          mode="multiple" allowClear placeholder="全部信号类型" style={{ width: 200 }}
          value={signalTypes} onChange={setSignalTypes}
          options={[{ value: 'MRGC', label: 'MRGC（新高回踩）' }, { value: 'SXHCG', label: 'SXHCG（趋势跟随）' }, { value: 'BOTH', label: 'BOTH（同时满足）' }]}
        />
        <Button type={group ? 'primary' : 'default'} onClick={toggleGroup}>
          {group ? '返回明细' : '近一个月去重'}
        </Button>
      </div>

      <div className="table-wrapper">
        <div className="table-title">{group ? '按股票去重（近一个月；交易日取并集、RPS250 取所有值）' : '信号明细（按交易日倒序）'}</div>
        <Table
          sticky
          rowKey={group ? 'stock_code' : (r, i) => `${r.trade_date}_${r.stock_code}_${i}`}
          columns={group ? groupColumns : detailColumns} dataSource={data} loading={loading}
          onChange={(_, __, sorter) => {
            setSortField(sorter.order ? sorter.columnKey : null)
            setSortOrder(sorter.order || null)
          }}
          pagination={{
            current: page, pageSize: 40, total,
            showTotal: (t) => `共 ${t.toLocaleString()} ${group ? '只股票' : '条'}`,
            showSizeChanger: false,
            onChange: (p) => fetchData(p),
          }}
          scroll={{ x: group ? 920 : 1380 }} size="middle"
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
