import React, { useState, useEffect, useCallback } from 'react'
import { Table, Select, Input, Tag, message } from 'antd'
import { BoardSelect, DateSelect } from './BoardFilter'

const fmtNum = (v, digits = 2) => (v === null || v === undefined || v === '' ? '-' : Number(v).toFixed(digits))

export default function PocketNpgPage() {
  const [data, setData] = useState([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(false)
  const [dates, setDates] = useState([])
  const [date, setDate] = useState(undefined)
  const [keyword, setKeyword] = useState('')
  const [firstOnly, setFirstOnly] = useState(undefined)
  const [boards, setBoards] = useState([])

  useEffect(() => {
    fetch('/api/pocket-npg/dates')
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
      if (firstOnly !== undefined) params.set('isFirstWithinYear', firstOnly ? '1' : '0')
      if (boards.length) params.set('boards', boards.join(','))

      const res = await fetch(`/api/pocket-npg/stocks?${params}`)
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
  }, [date, keyword, firstOnly, boards])

  useEffect(() => {
    fetchData(1)
  }, [fetchData])

  const columns = [
    { title: '信号日', dataIndex: 'signal_date', key: 'signal_date', width: 120 },
    { title: '股票代码', dataIndex: 'stock_code', key: 'stock_code', width: 120 },
    { title: '股票名称', dataIndex: 'stock_name', key: 'stock_name', width: 120 },
    {
      title: '一年内首次', dataIndex: 'is_first_within_year', key: 'is_first_within_year', width: 110, align: 'center',
      render: (v) => (v ? <Tag color="green">是</Tag> : '否'),
    },
    { title: '交易所', dataIndex: 'exchange', key: 'exchange', width: 90, render: (v) => <Tag>{v || '-'}</Tag> },
    { title: '断层日', dataIndex: 'npg_date', key: 'npg_date', width: 120 },
    { title: '间隔(日)', dataIndex: 'gap_calendar_days', key: 'gap_calendar_days', width: 100, align: 'right' },
    { title: '间隔档位', dataIndex: 'gap_offset', key: 'gap_offset', width: 100, align: 'right' },
    { title: '收盘价', dataIndex: 'close_price', key: 'close_price', width: 100, align: 'right', render: fmtNum },
    { title: '涨幅(%)', dataIndex: 'pct_change', key: 'pct_change', width: 100, align: 'right', render: fmtNum },
    { title: 'RPS50', dataIndex: 'rps_50d', key: 'rps_50d', width: 90, align: 'right', render: fmtNum },
    { title: 'RPS120', dataIndex: 'rps_120d', key: 'rps_120d', width: 90, align: 'right', render: fmtNum },
    { title: 'RPS250', dataIndex: 'rps_250d', key: 'rps_250d', width: 90, align: 'right', render: fmtNum },
    { title: '断层名称', dataIndex: 'npg_name', key: 'npg_name', width: 160 },
    { title: '开盘价', dataIndex: 'open_price', key: 'open_price', width: 100, align: 'right', render: fmtNum },
    { title: '昨收', dataIndex: 'prev_close', key: 'prev_close', width: 100, align: 'right', render: fmtNum },
    { title: '高开幅度(%)', dataIndex: 'open_jump_pct', key: 'open_jump_pct', width: 120, align: 'right', render: fmtNum },
    {
      title: '今日公告', dataIndex: 'has_today_announcement', key: 'has_today_announcement', width: 100, align: 'center',
      render: (v) => (v ? '是' : '否'),
    },
    {
      title: '昨日公告', dataIndex: 'has_prev_day_announcement', key: 'has_prev_day_announcement', width: 100, align: 'center',
      render: (v) => (v ? '是' : '否'),
    },
    { title: '来源', dataIndex: 'source_name', key: 'source_name', width: 160 },
    { title: '更新时间', dataIndex: 'updated_at', key: 'updated_at', width: 160 },
  ]

  return (
    <>
      <div className="page-header">
        <p>共 {total.toLocaleString()} 条记录</p>
      </div>

      <div className="filter-bar">
        <DateSelect value={date} onChange={setDate} placeholder="信号日" />
        <Input.Search
          placeholder="搜索股票代码或名称" style={{ width: 240 }}
          allowClear onSearch={(v) => setKeyword(v)} enterButton="搜索"
        />
        <Select
          allowClear placeholder="年内首次" style={{ width: 120 }}
          value={firstOnly} onChange={(v) => setFirstOnly(v)}
          options={[{ label: '是', value: true }, { label: '否', value: false }]}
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
          scroll={{ x: 2200 }} size="middle"
        />
      </div>

      <div className="rule-box">
        <div className="rule-title">模型规则：</div>
        <ol>
          <li>利润断层（NPG）与口袋支点信号的关联结果，展示同时命中的标的明细。</li>
        </ol>
        <div className="rule-title">数据库表：</div>
        <ol>
          <li><code>ads_mkt_pocket_npg_rel_d</code></li>
        </ol>
      </div>
    </>
  )
}
