import React, { useState, useEffect, useCallback, useMemo } from 'react'
import { Table, Select, Input, message } from 'antd'

const fmtNum = (v, digits = 2) => (v === null || v === undefined || v === '' ? '-' : Number(v).toFixed(digits))

const jumpRender = (v) => {
  const n = Number(v)
  if (v === null || v === undefined || v === '' || isNaN(n)) return '-'
  return (
    <span style={{ color: n >= 0 ? '#cf1322' : '#3f8600', fontWeight: 600 }}>
      {n >= 0 ? '+' : ''}{n.toFixed(2)}%
    </span>
  )
}

const yesNo = (v) => (v ? '是' : '否')

export default function YxfzNpgPage() {
  const [data, setData] = useState([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(false)
  const [dates, setDates] = useState([])
  const [sources, setSources] = useState([])
  const [date, setDate] = useState(undefined)
  const [year, setYear] = useState(undefined)
  const [sourceName, setSourceName] = useState(undefined)
  const [firstOnly, setFirstOnly] = useState(undefined)
  const [keyword, setKeyword] = useState('')

  // 从信号日列表推导可选年份（降序）
  const years = useMemo(() => {
    const set = new Set(dates.map(d => String(d).slice(0, 4)))
    return [...set].sort().reverse()
  }, [dates])

  useEffect(() => {
    fetch('/api/yxfz-npg/dates')
      .then(r => r.json())
      .then(setDates)
      .catch(() => {})
    fetch('/api/yxfz-npg/sources')
      .then(r => r.json())
      .then(setSources)
      .catch(() => {})
  }, [])

  const fetchData = useCallback(async (p = 1) => {
    setLoading(true)
    try {
      const params = new URLSearchParams({ page: p, pageSize: 100 })
      if (date) params.set('date', date)
      if (year) params.set('year', year)
      if (sourceName) params.set('sourceName', sourceName)
      if (firstOnly !== undefined) params.set('isFirstWithinYear', firstOnly ? '1' : '0')
      if (keyword) params.set('keyword', keyword)

      const res = await fetch(`/api/yxfz-npg/stocks?${params}`)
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
  }, [date, year, sourceName, firstOnly, keyword])

  useEffect(() => {
    fetchData(1)
  }, [fetchData])

  const columns = [
    { title: '信号日', dataIndex: 'signal_date', key: 'signal_date', width: 110 },
    { title: '股票代码', dataIndex: 'stock_code', key: 'stock_code', width: 110 },
    { title: '信号日名称', dataIndex: 'stock_name', key: 'stock_name', width: 120 },
    {
      title: '一年内首次', dataIndex: 'is_first_within_year', key: 'is_first_within_year', width: 110, align: 'center',
      render: yesNo,
    },
    { title: '交易所', dataIndex: 'exchange', key: 'exchange', width: 80 },
    { title: '信号日收盘', dataIndex: 'close_price', key: 'close_price', width: 110, align: 'right', render: fmtNum },
    { title: 'RPS50', dataIndex: 'rps50', key: 'rps50', width: 90, align: 'right', render: fmtNum },
    { title: 'RPS120', dataIndex: 'rps120', key: 'rps120', width: 90, align: 'right', render: fmtNum },
    { title: '断层日', dataIndex: 'npg_date', key: 'npg_date', width: 110 },
    { title: '断层日名称', dataIndex: 'npg_name', key: 'npg_name', width: 120 },
    { title: '断层日开盘', dataIndex: 'open_price', key: 'open_price', width: 110, align: 'right', render: fmtNum },
    { title: '断层日前收', dataIndex: 'prev_close', key: 'prev_close', width: 110, align: 'right', render: fmtNum },
    { title: '开盘涨幅(%)', dataIndex: 'open_jump_pct', key: 'open_jump_pct', width: 120, align: 'right', render: jumpRender },
    { title: '当晚公告', dataIndex: 'has_today_announcement', key: 'has_today_announcement', width: 100, render: yesNo },
    { title: '前一日公告', dataIndex: 'has_prev_day_announcement', key: 'has_prev_day_announcement', width: 110, render: yesNo },
    { title: '相隔交易日', dataIndex: 'gap_trade_days', key: 'gap_trade_days', width: 110, align: 'right', render: fmtNum },
    { title: '相隔自然日', dataIndex: 'gap_calendar_days', key: 'gap_calendar_days', width: 110, align: 'right', render: fmtNum },
    { title: '窗口截止日', dataIndex: 'window_end_date', key: 'window_end_date', width: 120 },
    { title: '窗口交易日', dataIndex: 'window_trade_days', key: 'window_trade_days', width: 110, align: 'right', render: fmtNum },
    { title: '来源类型', dataIndex: 'source_type', key: 'source_type', width: 100 },
    { title: '来源名称', dataIndex: 'source_name', key: 'source_name', width: 150 },
  ]

  return (
    <>
      <div className="page-header">
        <p>共 {total.toLocaleString()} 条记录</p>
      </div>

      <div className="filter-bar">
        <Select
          allowClear placeholder="年份" style={{ width: 120 }}
          value={year} onChange={(v) => setYear(v)}
          options={years.map(y => ({ label: y, value: y }))}
          showSearch filterOption={(input, option) => (option?.label ?? '').includes(input)}
        />
        <Select
          allowClear placeholder="信号日" style={{ width: 160 }}
          value={date} onChange={(v) => setDate(v)}
          options={dates.map(d => ({ label: d, value: d }))}
          showSearch filterOption={(input, option) => (option?.label ?? '').includes(input)}
        />
        <Select
          allowClear placeholder="来源" style={{ width: 220 }}
          value={sourceName} onChange={(v) => setSourceName(v)}
          options={sources.map(s => ({ label: `${s.name}（${s.count}）`, value: s.name }))}
        />
        <Input.Search
          placeholder="搜索股票代码或名称" style={{ width: 240 }}
          allowClear onSearch={(v) => setKeyword(v)} enterButton="搜索"
        />
        <Select
          allowClear placeholder="一年内首次" style={{ width: 130 }}
          value={firstOnly} onChange={(v) => setFirstOnly(v)}
          options={[{ label: '是', value: true }, { label: '否', value: false }]}
        />
      </div>

      <div className="table-wrapper">
        <div className="table-title">信号明细（按信号日倒序）</div>
        <Table
          sticky
          rowKey="id" columns={columns} dataSource={data} loading={loading}
          pagination={{
            current: page, pageSize: 100, total,
            showTotal: (t) => `共 ${t.toLocaleString()} 条`,
            showSizeChanger: false,
            onChange: (p) => fetchData(p),
          }}
          scroll={{ x: 1800 }} size="middle"
        />
      </div>

      <div className="rule-box">
        <div className="rule-title">模型说明：</div>
        <div>在月线反转信号日之后的 120 个交易日窗口内，匹配到首个净利润断层信号，用于观察「月线反转 + 利润断层」的共振关系。唯一键为 <code>(signal_date, stock_code)</code>。</div>
        <div className="rule-title">新增逻辑（npg_first）：</div>
        <div>对每条月线反转信号，取其前 20 个交易日内最近的净利润断层信号（断层日严格早于信号日），并套用反向价格条件「信号日收盘 ≥ 断层日收盘」（后复权）。</div>
        <div className="rule-title">运行时间：</div>
        <div>每个交易日 <code>18:40</code></div>
        <div className="rule-title">数据库表：</div>
        <div><code>ads_mkt_yxfz_npg_rel_d</code></div>
      </div>
    </>
  )
}
