import React, { useState, useEffect, useMemo } from 'react'
import { Select, Input, Spin, Empty, message, Button, Table, Tag } from 'antd'

const PERIODS = [5, 10, 15, 20]
const THRESHOLD = 90
const MAX_ROWS = 100

const fmtNum = (v) => (v === null || v === undefined || v === '' ? '-' : Number(v).toFixed(2))

// 四条周期中 RPS >= 90 的条数
const count90 = (row) =>
  PERIODS.reduce((acc, n) => acc + (Number(row[`rps_${n}d`]) >= THRESHOLD ? 1 : 0), 0)

const historyColumns = [
  { title: '日期', dataIndex: 'trade_date', width: 110, fixed: 'left',
    sorter: (a, b) => a.trade_date.localeCompare(b.trade_date) },
  { title: '5日', dataIndex: 'rps_5d', width: 80, render: fmtNum,
    sorter: (a, b) => (Number(a.rps_5d) || 0) - (Number(b.rps_5d) || 0) },
  { title: '10日', dataIndex: 'rps_10d', width: 80, render: fmtNum,
    sorter: (a, b) => (Number(a.rps_10d) || 0) - (Number(b.rps_10d) || 0) },
  { title: '15日', dataIndex: 'rps_15d', width: 80, render: fmtNum,
    sorter: (a, b) => (Number(a.rps_15d) || 0) - (Number(b.rps_15d) || 0) },
  { title: '20日', dataIndex: 'rps_20d', width: 80, render: fmtNum,
    sorter: (a, b) => (Number(a.rps_20d) || 0) - (Number(b.rps_20d) || 0) },
  { title: '≥90', width: 70, render: (_, r) => `${count90(r)}/4`,
    sorter: (a, b) => count90(a) - count90(b) },
  { title: '三连红', dataIndex: 'is_triple_red', width: 80,
    render: (v) => (v ? <Tag color="red">是</Tag> : '否') },
  { title: '红盘数', dataIndex: 'red_cnt', width: 80 },
]

export default function SectorRpsChartPage() {
  const [dates, setDates] = useState([])
  const [data, setData] = useState([])
  const [loading, setLoading] = useState(false)
  const [date, setDate] = useState(undefined)
  const [days, setDays] = useState(5)
  const [tripleRed, setTripleRed] = useState('1')
  const [keyword, setKeyword] = useState('')
  const [keywordInput, setKeywordInput] = useState('')
  const [historyOpen, setHistoryOpen] = useState(false)
  const [historyData, setHistoryData] = useState([])
  const [historyLoading, setHistoryLoading] = useState(false)

  useEffect(() => {
    fetch('/api/sector-rps/dates')
      .then(r => r.json())
      .then(setDates)
      .catch(() => {})
  }, [])

  useEffect(() => {
    setLoading(true)
    const params = new URLSearchParams()
    if (date) params.set('date', date)
    else params.set('days', String(days))
    if (tripleRed) params.set('tripleRed', tripleRed)
    if (keyword) params.set('keyword', keyword)

    fetch(`/api/sector-rps/chart?${params}`)
      .then(r => r.json())
      .then(json => {
        if (json.error) throw new Error(json.error)
        setData(json.data || [])
      })
      .catch(err => {
        message.error('加载数据失败: ' + err.message)
        setData([])
      })
      .finally(() => setLoading(false))
  }, [date, days, tripleRed, keyword])

  // 按日期分组，组内按 >=90 条数降序，其次 RPS50 降序
  const groups = useMemo(() => {
    const map = {}
    data.forEach(row => {
      if (!map[row.trade_date]) map[row.trade_date] = []
      map[row.trade_date].push(row)
    })
    Object.values(map).forEach(list => list.sort((a, b) => {
      const diff = count90(b) - count90(a)
      if (diff !== 0) return diff
      return (Number(b.rps_50d) || 0) - (Number(a.rps_50d) || 0)
    }))
    return map
  }, [data])

  const sortedDates = useMemo(
    () => Object.keys(groups).sort((a, b) => b.localeCompare(a)),
    [groups]
  )

  const historyGroups = useMemo(() => {
    const map = {}
    historyData.forEach(row => {
      if (!map[row.index_code]) map[row.index_code] = { name: row.index_name, rows: [] }
      map[row.index_code].rows.push(row)
    })
    return map
  }, [historyData])

  // 查历史：按当前输入的搜索词拉取该指数全部历史数据
  const openHistory = () => {
    const kw = keywordInput.trim() || keyword.trim()
    if (!kw) {
      message.warning('请先在搜索框输入指数代码或名称，再点「查历史」')
      return
    }
    setHistoryLoading(true)
    setHistoryOpen(true)
    fetch(`/api/sector-rps/history?keyword=${encodeURIComponent(kw)}`)
      .then(r => r.json())
      .then(json => {
        if (json.error) throw new Error(json.error)
        setHistoryData(json.data || [])
      })
      .catch(err => {
        message.error('加载历史数据失败: ' + err.message)
        setHistoryData([])
      })
      .finally(() => setHistoryLoading(false))
  }

  return (
    <>
      <div className="filter-bar">
        <Select
          allowClear placeholder="指定单日（可输入任意历史日期）" style={{ width: 220 }}
          value={date} onChange={(v) => setDate(v)}
          options={dates.map(d => ({ label: d, value: d }))}
          showSearch filterOption={(input, option) => (option?.label ?? '').includes(input)}
        />
        <Select
          placeholder="范围" style={{ width: 120 }} disabled={!!date}
          value={days} onChange={(v) => setDays(v)}
          options={[
            { label: '近1日', value: 1 },
            { label: '近5日', value: 5 },
            { label: '近10日', value: 10 },
            { label: '近20日', value: 20 },
            { label: '近60日', value: 60 },
            { label: '近120日', value: 120 },
            { label: '近250日', value: 250 },
          ]}
        />
        <Select
          placeholder="三连红" style={{ width: 120 }}
          value={tripleRed} onChange={(v) => setTripleRed(v ?? '')}
          options={[
            { label: '全部', value: '' },
            { label: '是', value: '1' },
            { label: '否', value: '0' },
          ]}
        />
        <Input.Search
          placeholder="搜索指数代码或名称" style={{ width: 240 }}
          allowClear value={keywordInput}
          onChange={(e) => setKeywordInput(e.target.value)}
          onSearch={(v) => setKeyword(v)} enterButton="搜索"
        />
        <Button type="primary" ghost onClick={openHistory}>查历史</Button>
      </div>

      {historyOpen ? (
        <div className="sector-rps-history">
          <div className="sector-rps-history-head">
            <span>历史回溯：<b>{keywordInput || keyword}</b>（共 {historyData.length} 条）</span>
            <Button size="small" onClick={() => setHistoryOpen(false)}>返回图表</Button>
          </div>
          {historyLoading ? (
            <div style={{ textAlign: 'center', padding: 60 }}><Spin size="large" /></div>
          ) : historyData.length === 0 ? (
            <Empty description="未找到该指数的历史数据" style={{ marginTop: 40 }} />
          ) : (
            Object.entries(historyGroups).map(([code, g]) => (
              <div key={code} className="sector-rps-history-group">
                <div className="sector-rps-history-title">
                  {code} {g.name}（{g.rows.length} 个交易日）
                </div>
                <Table
                  size="small"
                  rowKey="trade_date"
                  dataSource={g.rows}
                  columns={historyColumns}
                  pagination={{ pageSize: 50, size: 'small', showSizeChanger: false }}
                  scroll={{ y: 480, x: 800 }}
                  rowClassName={(row) => (row.is_triple_red ? 'sector-rps-history-triple' : '')}
                />
              </div>
            ))
          )}
        </div>
      ) : loading ? (
        <div style={{ textAlign: 'center', padding: 60 }}><Spin size="large" /></div>
      ) : sortedDates.length === 0 ? (
        <Empty description="暂无数据" style={{ marginTop: 60 }} />
      ) : (
        <div className="sector-rps-chart-wrapper">
          <div className="sector-rps-chart-scroll">
            {sortedDates.map(d => {
              const list = groups[d]
              const shown = list.slice(0, MAX_ROWS)
              return (
                <div key={d} className="sector-rps-chart-column">
                  <div className="sector-rps-chart-date">{d}</div>
                  <div className="sector-rps-chart-sub">
                    {tripleRed === '1' ? `三连红 ${list.length} 只` : `共 ${list.length} 只`}
                    {list.length > MAX_ROWS ? `，显示前 ${MAX_ROWS}` : ''}
                  </div>
                  <div className="sector-rps-chart-head">
                    <span className="sector-rps-chart-num"></span>
                    <span className="sector-rps-chart-name">板块</span>
                    <span className="sector-rps-chart-cells">
                      {PERIODS.map(n => (
                        <span key={n} className="sector-rps-chart-cell">{n}日</span>
                      ))}
                    </span>
                    <span className="sector-rps-chart-count">≥90</span>
                  </div>
                  <div className="sector-rps-chart-list">
                    {shown.map((row, idx) => {
                      const cnt = count90(row)
                      const isTriple = !!row.is_triple_red
                      return (
                        <div
                          key={row.index_code}
                          className={`sector-rps-chart-row${isTriple ? ' triple' : ''}`}
                          title={`${row.index_name}（${row.index_code}）`}
                        >
                          <span className="sector-rps-chart-num">{idx + 1}</span>
                          <span className="sector-rps-chart-name">{row.index_name}</span>
                          <span className="sector-rps-chart-cells">
                            {PERIODS.map(n => {
                              const v = row[`rps_${n}d`]
                              const on = Number(v) >= THRESHOLD
                              return (
                                <span key={n} className={`sector-rps-chart-cell ${on ? 'on' : 'off'}`}>
                                  {fmtNum(v)}
                                </span>
                              )
                            })}
                          </span>
                          <span className={`sector-rps-chart-count${isTriple ? ' hot' : cnt >= 3 ? ' warm' : ''}`}>
                            {cnt}/4
                          </span>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      <div className="rule-box">
        <div className="rule-title">视图说明：</div>
        <ol>
          <li>每行展示 <code>5/10/15/20</code> 四条周期的 RPS，<b style={{ color: '#cf1322' }}>红色</b>为 <code>RPS ≥ 90</code>，灰色为未达标</li>
          <li>右侧 <code>n/4</code> 为四条中 ≥ 90 的条数（几就是几）</li>
          <li>浅红底行 = 当日 <code>is_triple_red</code>（三连红）；橙色 <code>n/4</code> 表示 ≥ 3 条达标但非 20 日内首次</li>
          <li>在搜索框输入指数代码或名称后点「查历史」，可查看该指数<b>全部历史</b>数据（不受日期范围限制）</li>
        </ol>

        <div className="rule-title">模型规则：</div>
        <ol>
          <li>三线翻红：取 5/10/15/20 四条，≥ 3 条 <code>RPS ≥ 90</code> 即成立</li>
          <li>附加条件：该信号需在 20 个交易日内首次出现</li>
          <li>仅用 5/10/15/20，不含 50 日</li>
        </ol>

        <div className="rule-title">数据库表：</div>
        <div><code>dwd_mkt_index_rps_d</code></div>
      </div>
    </>
  )
}
