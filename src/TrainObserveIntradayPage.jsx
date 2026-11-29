import React, { useState, useEffect, useCallback, useMemo } from 'react'
import { Table, Select, Input, Button, message } from 'antd'
import dayjs from 'dayjs'
import { BoardSelect, DateRangeSelect } from './BoardFilter'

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
    fetch('/api/train-observe-intraday/dates').then(r => r.json()).then(dates => {
      if (Array.isArray(dates) && dates.length) setRange([dates[0], dates[0]])
    }).catch(() => {})
  }, [])

  useEffect(() => {
    fetch('/api/train-observe-intraday/dates')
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
    { title: '更新时间', dataIndex: 'updated_at', key: 'updated_at', width: 160 },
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
          scroll={{ x: group ? 920 : 1540 }} size="middle"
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
