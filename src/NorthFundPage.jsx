import React, { useEffect, useState } from 'react'
import { Table, Input, Button, message } from 'antd'
import { SearchOutlined } from '@ant-design/icons'
import { DateSelect, BoardSelect } from './BoardFilter'

const fmtNum = (v, d = 2) => (v === null || v === undefined || v === '' ? '-' : Number(v).toFixed(d))
const fmtText = (v) => (v === null || v === undefined || v === '' ? '-' : v)

export default function NorthFundPage() {
  const [data, setData] = useState([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(100)
  const [loading, setLoading] = useState(false)
  const [date, setDate] = useState(undefined)
  const [keyword, setKeyword] = useState('')
  const [boards, setBoards] = useState([])

  const fetchData = async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams()
      params.set('page', page)
      params.set('pageSize', pageSize)
      if (date) params.set('date', date)
      if (keyword) params.set('keyword', keyword)
      if (boards.length) params.set('boards', boards.join(','))
      const res = await fetch(`/api/north-fund/stocks?${params}`)
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const json = await res.json()
      setData(json.data || [])
      setTotal(json.total || 0)
    } catch (err) {
      message.error('加载数据失败: ' + err.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { fetchData() }, [date, keyword, boards, page, pageSize])

  const handleSearch = () => { setPage(1); fetchData() }

  const columns = [
    { title: '报告期', dataIndex: 'report_label', key: 'report_label', width: 130, render: fmtText },
    { title: '快照日', dataIndex: 'north_snapshot_date', key: 'north_snapshot_date', width: 110, render: (v) => fmtText(String(v).slice(0, 10)) },
    { title: '股票代码', dataIndex: 'stock_code', key: 'stock_code', width: 110 },
    { title: '股票名称', dataIndex: 'stock_name', key: 'stock_name', width: 120 },
    { title: '北向持股市值(亿)', dataIndex: 'north_hold_value', key: 'north_hold_value', width: 150, align: 'right', render: (v) => (v === null || v === undefined || v === '' ? '-' : fmtNum(Number(v) / 10000, 2)) },
    { title: '北向占流通(%)', dataIndex: 'north_hold_float_pct', key: 'north_hold_float_pct', width: 130, align: 'right', render: (v) => fmtNum(v) },
    { title: '北向占总市值(%)', dataIndex: 'north_hold_total_pct', key: 'north_hold_total_pct', width: 140, align: 'right', render: (v) => fmtNum(v) },
    { title: '机构持仓占比(%)', dataIndex: 'inst_hold_ratio', key: 'inst_hold_ratio', width: 140, align: 'right', render: (v) => fmtNum(v) },
    { title: '机构占流通(%)', dataIndex: 'inst_float_ratio', key: 'inst_float_ratio', width: 130, align: 'right', render: (v) => fmtNum(v) },
    { title: '机构家数', dataIndex: 'inst_count', key: 'inst_count', width: 100, align: 'right', render: fmtText },
    { title: '来源', dataIndex: 'source_name', key: 'source_name', width: 150, render: fmtText },
    { title: '更新时间', dataIndex: 'updated_at', key: 'updated_at', width: 170, render: fmtText },
  ]

  return (
    <div>
      <div className="page-header">
        <h2>北向&基金</h2>
      </div>
      <div className="filter-bar">
        <span>快照日：</span>
        <DateSelect value={date} onChange={(v) => { setPage(1); setDate(v) }} />
        <span>搜索：</span>
        <Input
          placeholder="股票代码或名称"
          style={{ width: 180 }}
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
          onPressEnter={handleSearch}
          allowClear
        />
        <span>板块：</span>
        <BoardSelect value={boards} onChange={(v) => { setPage(1); setBoards(v) }} />
        <Button type="primary" icon={<SearchOutlined />} onClick={handleSearch}>搜 索</Button>
      </div>
      <div className="table-wrapper">
        <div className="table-title">北向&基金明细（共 {total} 条）</div>
        <Table
          size="small"
          bordered
          rowKey="id"
          columns={columns}
          dataSource={data}
          loading={loading}
          scroll={{ x: 1500 }}
          pagination={{
            current: page,
            pageSize,
            total,
            showSizeChanger: true,
            showTotal: (t) => `共 ${t} 条`,
            onChange: (p, ps) => { setPage(p); setPageSize(ps) },
          }}
        />
      </div>
      <div className="rule-box">
        <strong>模型解释：</strong>
        北向&基金汇总个股北向资金持股与机构持仓情况，按定期报告期（如 2026年三季报）展示，含北向持股市值、占流通/总市值比例及机构持仓占比与家数。
        <br />
        <strong>数据库表：</strong>
        <code>ads_mkt_fund_north_pick_q</code>
      </div>
    </div>
  )
}
