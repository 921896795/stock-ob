import React, { useState, useEffect, useCallback } from 'react'
import { Table, Select, Input, message } from 'antd'
import { BoardSelect, DateSelect } from './BoardFilter'

const fmtNum = (v) => (v === null || v === undefined || v === '' ? '-' : Number(v).toFixed(0))

export default function PocketYxfzNpgPage() {
  const [data, setData] = useState([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(false)
  const [dates, setDates] = useState([])
  const [date, setDate] = useState(undefined)
  const [keyword, setKeyword] = useState('')
  const [boards, setBoards] = useState([])

  useEffect(() => {
    fetch('/api/pocket-yxfz-npg/dates')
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

      const res = await fetch(`/api/pocket-yxfz-npg/stocks?${params}`)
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
    { title: '口袋信号日', dataIndex: 'trade_date', key: 'trade_date', width: 120 },
    { title: '股票代码', dataIndex: 'stock_code', key: 'stock_code', width: 120 },
    { title: '股票名称', dataIndex: 'stock_name', key: 'stock_name', width: 120 },
    {
      title: '月转信号日', dataIndex: 'yxfz_signal_date', key: 'yxfz_signal_date', width: 120,
      render: (v) => v || <span style={{ color: '#999' }}>-</span>,
    },
    { title: '月转间隔(交易日)', dataIndex: 'yxfz_offset_td', key: 'yxfz_offset_td', width: 140, align: 'right', render: fmtNum },
    {
      title: '断层信号日', dataIndex: 'npg_signal_date', key: 'npg_signal_date', width: 120,
      render: (v) => v || <span style={{ color: '#999' }}>-</span>,
    },
    { title: '断层间隔(交易日)', dataIndex: 'npg_offset_td', key: 'npg_offset_td', width: 140, align: 'right', render: fmtNum },
    { title: '更新时间', dataIndex: 'updated_at', key: 'updated_at', width: 170 },
  ]

  return (
    <>
      <div className="page-header">
        <p>共 {total.toLocaleString()} 条记录</p>
      </div>

      <div className="filter-bar">
        <DateSelect value={date} onChange={setDate} placeholder="口袋信号日" />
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
          rowKey="id" columns={columns} dataSource={data} loading={loading}
          pagination={{
            current: page, pageSize: 100, total,
            showTotal: (t) => `共 ${t.toLocaleString()} 条`,
            showSizeChanger: false,
            onChange: (p) => fetchData(p),
          }}
          scroll={{ x: 1300 }} size="middle"
        />
      </div>

      <div className="rule-box">
        <div className="rule-title">模型规则：</div>
        <ol>
          <li>口袋支点信号与其前置「月线反转（YXFZ）」和「净利润断层（NPG）」信号的关联结果：分别记录窗口内最近一次月转/断层信号日及距口袋日的交易日数（0~60）。</li>
        </ol>
        <div className="rule-title">数据库表：</div>
        <ol>
          <li><code>dty_warehouse.ads_mkt_pocket_yxfz_npg_rel_d</code></li>
        </ol>
      </div>
    </>
  )
}
