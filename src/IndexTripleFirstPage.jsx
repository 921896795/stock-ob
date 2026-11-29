import React, { useState, useEffect, useCallback } from 'react'
import { Table, Select, Input, message } from 'antd'
import { DateSelect } from './BoardFilter'

const yesNo = (v) => (v
  ? <span style={{ color: '#cf1322', fontWeight: 600 }}>是</span>
  : <span style={{ color: '#bbb' }}>否</span>)

// 首次口径选项（值对应库中字段）
const FIRST_OPTIONS = [
  { label: '3个月内首次', value: 'first_month_3' },
  { label: '半年内首次', value: 'first_month_6' },
  { label: '1年内首次', value: 'first_year_1' },
  { label: '2年内首次', value: 'first_year_2' },
  { label: '3年内首次', value: 'first_year_3' },
  { label: '4年内首次', value: 'first_year_4' },
  { label: '5年内首次', value: 'first_year_5' },
]

export default function IndexTripleFirstPage() {
  const [data, setData] = useState([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(false)
  const [dates, setDates] = useState([])
  const [date, setDate] = useState(undefined)
  const [firstType, setFirstType] = useState(undefined)
  const [keyword, setKeyword] = useState('')

  useEffect(() => {
    fetch('/api/index-triple-first/dates')
      .then(r => r.json())
      .then(setDates)
      .catch(() => {})
  }, [])

  const fetchData = useCallback(async (p = 1) => {
    setLoading(true)
    try {
      const params = new URLSearchParams({ page: p, pageSize: 100 })
      if (date) params.set('date', date)
      if (firstType) params.set('firstType', firstType)
      if (keyword) params.set('keyword', keyword)

      const res = await fetch(`/api/index-triple-first/stocks?${params}`)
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
  }, [date, firstType, keyword])

  useEffect(() => {
    fetchData(1)
  }, [fetchData])

  const columns = [
    { title: '窗口截止日', dataIndex: 'window_end_date', key: 'window_end_date', width: 120 },
    { title: '指数代码', dataIndex: 'index_code', key: 'index_code', width: 120 },
    { title: '指数名称', dataIndex: 'index_name', key: 'index_name', width: 130 },
    { title: '交易所', dataIndex: 'exchange', key: 'exchange', width: 80 },
    { title: '3个月内首次', dataIndex: 'first_month_3', key: 'first_month_3', width: 110, align: 'center', render: yesNo },
    { title: '半年内首次', dataIndex: 'first_month_6', key: 'first_month_6', width: 110, align: 'center', render: yesNo },
    { title: '1年内首次', dataIndex: 'first_year_1', key: 'first_year_1', width: 100, align: 'center', render: yesNo },
    { title: '2年内首次', dataIndex: 'first_year_2', key: 'first_year_2', width: 100, align: 'center', render: yesNo },
    { title: '3年内首次', dataIndex: 'first_year_3', key: 'first_year_3', width: 100, align: 'center', render: yesNo },
    { title: '4年内首次', dataIndex: 'first_year_4', key: 'first_year_4', width: 100, align: 'center', render: yesNo },
    { title: '5年内首次', dataIndex: 'first_year_5', key: 'first_year_5', width: 100, align: 'center', render: yesNo },
    { title: '更新时间', dataIndex: 'updated_at', key: 'updated_at', width: 170 },
  ]

  return (
    <>
      <div className="page-header">
        <p>共 {total.toLocaleString()} 条记录</p>
      </div>

      <div className="filter-bar">
        <DateSelect value={date} onChange={setDate} placeholder="窗口截止日" />
        <Select
          allowClear placeholder="首次口径" style={{ width: 150 }}
          value={firstType} onChange={(v) => setFirstType(v)}
          options={FIRST_OPTIONS}
        />
        <Input.Search
          placeholder="搜索指数代码或名称" style={{ width: 240 }}
          allowClear onSearch={(v) => setKeyword(v)} enterButton="搜索"
        />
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
          scroll={{ x: 1500 }} size="middle"
        />
      </div>

      <div className="rule-box">
        <div className="rule-title">模型说明：</div>
        <ol>
          <li>以「窗口截止日」为三线翻红发生日，标记该指数在最近 3 个月 / 半年 / 1~5 年内是否为首次三线翻红（1=是）。</li>
        </ol>
        <div className="rule-title">数据库表：</div>
        <ol>
          <li><code>ads_mkt_index_rps_triple_first_times_d</code></li>
        </ol>
      </div>
    </>
  )
}
