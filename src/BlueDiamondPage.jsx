import React, { useState, useEffect, useCallback } from 'react'
import { Table, Select, Input, message } from 'antd'
import { BoardSelect, DateSelect } from './BoardFilter'

const fmtNum = (v) => (v === null || v === undefined || v === '' ? '-' : Number(v).toFixed(2))

const ynRender = (v) => (v
  ? <span style={{ color: '#cf1322', fontWeight: 600 }}>是</span>
  : <span style={{ color: '#8c8c8c' }}>否</span>)

export default function BlueDiamondPage() {
  const [data, setData] = useState([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(false)
  const [date, setDate] = useState(undefined)
  const [keyword, setKeyword] = useState('')
  const [boards, setBoards] = useState([])

  const fetchData = useCallback(async (p = 1) => {
    setLoading(true)
    try {
      const params = new URLSearchParams({ page: p, pageSize: 100 })
      if (date) params.set('date', date)
      if (keyword) params.set('keyword', keyword)
      if (boards.length) params.set('boards', boards.join(','))

      const res = await fetch(`/api/blue-diamond/stocks?${params}`)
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
    { title: '交易日', dataIndex: 'trade_date', key: 'trade_date', width: 110 },
    { title: '股票代码', dataIndex: 'stock_code', key: 'stock_code', width: 110 },
    { title: '股票名称', dataIndex: 'stock_name', key: 'stock_name', width: 130 },
    { title: '来源', dataIndex: 'source_type', key: 'source_type', width: 90 },
    { title: '收盘价', dataIndex: 'close_price', key: 'close_price', width: 100, align: 'right', render: fmtNum },
    { title: 'RPS20', dataIndex: 'rps_20d', key: 'rps_20d', width: 90, align: 'right', render: fmtNum },
    { title: 'RPS50', dataIndex: 'rps_50d', key: 'rps_50d', width: 90, align: 'right', render: fmtNum },
    { title: '回撤(%)', dataIndex: 'drawdown_pct', key: 'drawdown_pct', width: 100, align: 'right', render: fmtNum },
    { title: '换手率(%)', dataIndex: 'turnover_pct', key: 'turnover_pct', width: 100, align: 'right', render: fmtNum },
    { title: '0001', dataIndex: 'cond_0001', key: 'cond_0001', width: 80, align: 'center', render: ynRender },
    { title: '0002', dataIndex: 'cond_0002', key: 'cond_0002', width: 80, align: 'center', render: ynRender },
    { title: '01', dataIndex: 'cond_01', key: 'cond_01', width: 70, align: 'center', render: ynRender },
    { title: '02', dataIndex: 'cond_02', key: 'cond_02', width: 70, align: 'center', render: ynRender },
    { title: '03', dataIndex: 'cond_03', key: 'cond_03', width: 70, align: 'center', render: ynRender },
    { title: '04', dataIndex: 'cond_04', key: 'cond_04', width: 70, align: 'center', render: ynRender },
    { title: '05', dataIndex: 'cond_05', key: 'cond_05', width: 70, align: 'center', render: ynRender },
    { title: '报告期', dataIndex: 'pool_report_quarter', key: 'pool_report_quarter', width: 100 },
    { title: '更新时间', dataIndex: 'updated_at', key: 'updated_at', width: 160 },
  ]

  return (
    <>
      <div className="page-header">
        <p>共 {total.toLocaleString()} 条记录</p>
      </div>

      <div className="filter-bar">
        <DateSelect value={date} onChange={setDate} />
        <Input.Search
          placeholder="搜索股票代码或名称" style={{ width: 240 }}
          allowClear onSearch={(v) => setKeyword(v)} enterButton="搜索"
        />
        <span>板块：<BoardSelect value={boards} onChange={setBoards} /></span>
      </div>

      <div className="table-wrapper">
        <div className="table-title">信号明细（按交易日倒序）</div>
        <Table
          sticky
          rowKey={(r) => r.id}
          columns={columns} dataSource={data} loading={loading}
          pagination={{
            current: page, pageSize: 100, total,
            showTotal: (t) => `共 ${t.toLocaleString()} 条`,
            showSizeChanger: false,
            onChange: (p) => fetchData(p),
          }}
          scroll={{ x: 1520 }} size="middle"
        />
      </div>

      <div className="rule-box">
        <div className="rule-title">模型解释：</div>
        <div>蓝色钻石用于筛选同时满足多项强势条件的个股：在第二阶段（Stage 2）中期趋势向上的前提下，股价接近或创出阶段新高，RPS20 / RPS50 处于高位，且自 120 日高点回撤有限。各项条件（cond_0001、cond_0002、cond_01 ~ cond_05）为模型内置的量化判定项，全部为「是」时代表强势特征齐备。</div>
      </div>

      <div className="rule-box">
        <div className="rule-title">数据库表：</div>
        <div><code>dwd_mkt_blue_diamond_d</code>（字段：收盘价、RPS20 / RPS50、回撤、换手率、条件 0001 / 0002 / 01 ~ 05、报告期）</div>
      </div>
    </>
  )
}
