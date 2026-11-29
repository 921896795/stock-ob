import React, { useState, useEffect, useMemo, useCallback } from 'react'
import { Select, Input, Spin, Empty, message, Button } from 'antd'
import RpsTrendChart from './RpsTrendChart'
import { DateSelect } from './BoardFilter'

const PERIODS = [5, 10, 15, 20]
const THRESHOLD = 90
const MAX_ROWS = 100

// 历史走势折线系列与阈值线（与个股RPS同款图）
const SECTOR_TREND_SERIES = [
  { key: 'rps_5d', color: '#1677ff', name: 'RPS5' },
  { key: 'rps_10d', color: '#fa8c16', name: 'RPS10' },
  { key: 'rps_15d', color: '#52c41a', name: 'RPS15' },
  { key: 'rps_20d', color: '#722ed1', name: 'RPS20' },
]
const RED_LINE = { value: 90, label: '达标线 RPS≥90' }

// 历史视图状态持久化，刷新后恢复
const HIST_STORAGE_KEY = 'stock_ob_sector_rps_ths_hist'
function loadHist() {
  try {
    const s = JSON.parse(localStorage.getItem(HIST_STORAGE_KEY))
    if (s && typeof s === 'object') {
      return { open: !!s.open, keyword: s.keyword || '', start: s.start || '', end: s.end || '' }
    }
  } catch {}
  return { open: false, keyword: '', start: '', end: '' }
}

// 快捷时间范围按钮
const RANGE_SHORTCUTS = [
  { label: '最近1年', years: 1 },
  { label: '最近2年', years: 2 },
  { label: '最近3年', years: 3 },
  { label: '最近5年', years: 5 },
]

const fmtNum = (v) => (v === null || v === undefined || v === '' ? '-' : Number(v).toFixed(2))

// 四条周期中 RPS >= 90 的条数
const count90 = (row) =>
  PERIODS.reduce((acc, n) => acc + (Number(row[`rps_${n}d`]) >= THRESHOLD ? 1 : 0), 0)

export default function SectorRpsChartThsPage() {
  const [dates, setDates] = useState([])
  const [data, setData] = useState([])
  const [loading, setLoading] = useState(false)
  const [date, setDate] = useState(undefined)
  const [days, setDays] = useState(5)
  const [provider, setProvider] = useState('ths')
  const [tripleRed, setTripleRed] = useState('1')
  const [keyword, setKeyword] = useState('')
  const [keywordInput, setKeywordInput] = useState('')
  const [historyOpen, setHistoryOpen] = useState(() => loadHist().open)
  const [historyKeyword, setHistoryKeyword] = useState(() => loadHist().keyword)
  const [histStart, setHistStart] = useState(() => loadHist().start)
  const [histEnd, setHistEnd] = useState(() => loadHist().end)
  const [historyData, setHistoryData] = useState([])
  const [historyLoading, setHistoryLoading] = useState(false)

  useEffect(() => {
    fetch('/api/sector-rps-ths/dates')
      .then(r => r.json())
      .then(setDates)
      .catch(() => {})
  }, [])

  useEffect(() => {
    setLoading(true)
    const params = new URLSearchParams()
    if (date) params.set('date', date)
    else params.set('days', String(days))
    if (provider) params.set('provider', provider)
    // 有关键词时不再叠加三连红过滤，避免搜索结果被误清空
    if (tripleRed && !keyword) params.set('tripleRed', tripleRed)
    if (keyword) params.set('keyword', keyword)

    fetch(`/api/sector-rps-ths/chart?${params}`)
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
  }, [date, days, provider, tripleRed, keyword])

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
      const key = `${row.sector_code}|${row.provider}`
      if (!map[key]) map[key] = { code: row.sector_code, name: row.sector_name, provider: row.provider, rows: [] }
      map[key].rows.push(row)
    })
    return map
  }, [historyData])

  // 历史回溯拉取（keyword/起止日期变化时自动重查）
  const fetchHistory = useCallback((kw, start, end) => {
    setHistoryLoading(true)
    const params = new URLSearchParams({ keyword: kw })
    if (provider) params.set('provider', provider)
    if (start) params.set('startDate', start)
    if (end) params.set('endDate', end)
    fetch(`/api/sector-rps-ths/history?${params}`)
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
  }, [provider])

  useEffect(() => {
    if (!historyOpen || !historyKeyword) return
    fetchHistory(historyKeyword, histStart, histEnd)
  }, [historyOpen, historyKeyword, histStart, histEnd, fetchHistory])

  // 持久化历史视图状态
  useEffect(() => {
    try {
      localStorage.setItem(HIST_STORAGE_KEY, JSON.stringify({
        open: historyOpen, keyword: historyKeyword, start: histStart, end: histEnd,
      }))
    } catch {}
  }, [historyOpen, historyKeyword, histStart, histEnd])

  // 计算最近 N 年的起止日期（以最新交易日为终点）
  const calcRange = useCallback((years) => {
    if (dates.length === 0) return { start: '', end: '' }
    const end = dates[0]
    const cutoff = new Date(Date.now() - years * 365 * 24 * 3600 * 1000)
    const cutoffStr = `${cutoff.getFullYear()}-${String(cutoff.getMonth() + 1).padStart(2, '0')}-${String(cutoff.getDate()).padStart(2, '0')}`
    const start = [...dates].reverse().find(d => d >= cutoffStr) || dates[dates.length - 1]
    return { start, end }
  }, [dates])

  // 查历史：默认时间范围为最近一年
  const openHistory = () => {
    const kw = keywordInput.trim() || keyword.trim()
    if (!kw) {
      message.warning('请先在搜索框输入板块代码或名称，再点「查历史」')
      return
    }
    if (!histStart || !histEnd) {
      const r = calcRange(1)
      setHistStart(r.start)
      setHistEnd(r.end)
    }
    setHistoryKeyword(kw)
    setHistoryOpen(true)
  }

  const applyRange = (years) => {
    const r = calcRange(years)
    if (!r.start) return
    setHistStart(r.start)
    setHistEnd(r.end)
  }

  return (
    <>
      <div className="filter-bar">
        {!historyOpen && (
          <>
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
              placeholder="来源" style={{ width: 130 }}
              value={provider} onChange={(v) => setProvider(v ?? '')}
              options={[
                { label: '全部', value: '' },
                { label: '同花顺 (ths)', value: 'ths' },
                { label: '东财 (em)', value: 'em' },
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
          </>
        )}
        <Input.Search
          placeholder="搜索板块代码或名称，如：MLCC概念 / 309269"
          style={{ width: 300 }}
          allowClear value={keywordInput}
          onChange={(e) => setKeywordInput(e.target.value)}
          onSearch={(v) => { setKeyword(v); setHistoryOpen(false) }} enterButton="搜索"
        />
        <Button type="primary" ghost onClick={openHistory}>查历史</Button>
      </div>

      {historyOpen ? (
        <div className="sector-rps-history">
          <div className="sector-rps-history-head">
            <span>历史回溯：<b>{historyKeyword}</b>（{histStart || '起始'} ~ {histEnd || '最新'}，共 {historyData.length} 条）</span>
            <span className="sector-rps-range-btns">
              {RANGE_SHORTCUTS.map(r => (
                <Button
                  key={r.years} size="small"
                  type={dates.length > 0 && histStart === calcRange(r.years).start && histEnd === dates[0] ? 'primary' : 'default'}
                  onClick={() => applyRange(r.years)}
                >
                  {r.label}
                </Button>
              ))}
            </span>
            <DateSelect placeholder="开始日期" style={{ width: 150 }} value={histStart || undefined} onChange={(v) => setHistStart(v || '')} />
            <DateSelect placeholder="结束日期" style={{ width: 150 }} value={histEnd || undefined} onChange={(v) => setHistEnd(v || '')} />
            <Button size="small" onClick={() => setHistoryOpen(false)}>返回图表</Button>
          </div>
          {historyLoading ? (
            <div style={{ textAlign: 'center', padding: 60 }}><Spin size="large" /></div>
          ) : historyData.length === 0 ? (
            <Empty description="未找到该板块的历史数据" style={{ marginTop: 40 }} />
          ) : (
            Object.entries(historyGroups).map(([key, g]) => (
              <div key={key} className="sector-rps-history-group">
                <RpsTrendChart
                  rows={g.rows}
                  title={`${g.code} ${g.name}（${g.provider}，${g.rows.length} 个交易日）`}
                  series={SECTOR_TREND_SERIES}
                  redLine={RED_LINE}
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
                      {PERIODS.map((n, pi) => (
                        <span key={n} className={`sector-rps-chart-cell${pi % 2 === 0 ? ' alt' : ''}`}>{n}日</span>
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
                          key={`${row.provider}_${row.sector_code}`}
                          className={`sector-rps-chart-row${isTriple ? ' triple' : ''}`}
                          title={`${row.sector_name}（${row.sector_code} / ${row.provider}）`}
                        >
                          <span className="sector-rps-chart-num">{idx + 1}</span>
                          <span className="sector-rps-chart-name">{row.sector_name}</span>
                          <span className="sector-rps-chart-cells">
                            {PERIODS.map((n, pi) => {
                              const v = row[`rps_${n}d`]
                              const on = Number(v) >= THRESHOLD
                              return (
                                <span key={n} className={`sector-rps-chart-cell${pi % 2 === 0 ? ' alt' : ''} ${on ? 'on' : 'off'}`}>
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
          <li>在搜索框输入板块代码或名称后点「查历史」，可查看该板块<b>最近一年</b>的历史走势折线图；可用头部起止日期自行调整时间范围（改动后自动刷新）</li>
        </ol>

        <div className="rule-title">模型规则：</div>
        <ol>
          <li>三线翻红：取 5/10/15/20 四条，≥ 3 条 <code>RPS ≥ 90</code> 即成立</li>
          <li>附加条件：该信号需在 20 个交易日内首次出现</li>
          <li>仅用 5/10/15/20，不含 50 日</li>
        </ol>

        <div className="rule-title">数据库表：</div>
        <div><code>dwd_mkt_sector_rps_d</code></div>
      </div>
    </>
  )
}
