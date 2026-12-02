import React, { useState, useEffect, useCallback, useMemo } from 'react'
import { Table, Select, Input, message } from 'antd'
import { BoardSelect, DateSelect } from './BoardFilter'

const fmtNum = (v) => (v === null || v === undefined || v === '' ? '-' : Number(v).toFixed(2))

const pctRender = (v) => {
  const n = Number(v)
  if (v === null || v === undefined || v === '' || isNaN(n)) return '-'
  return (
    <span style={{ color: n >= 0 ? '#cf1322' : '#3f8600', fontWeight: 600 }}>
      {n >= 0 ? '+' : ''}{n.toFixed(2)}%
    </span>
  )
}

const RULES = [
  { name: '① 第二阶段前提', require: '中期趋势向上', detail: ['股价站上 MA50 / MA120 / MA200 等中长期均线，长期均线走平或向上'] },
  { name: '② 缩量紧凑回调', require: '筹码充分换手', detail: ['自近期高点出现缩量、窄幅的浅幅回调（10 周 / 20 周内的紧凑基部或旗形）', '回调幅度有限，未破坏中长期趋势'] },
  { name: '③ 放量重新突破', require: '突破 + 量能放大', detail: ['当日收盘突破前期阻力位 / 基部高点，重新创出短期新高', '成交量显著放大，明显高于前 10 日均量与 50 日均量（通常 ≥ 1.5 倍）'] },
  { name: '④ 相对强度靠前', require: 'RPS 领先', detail: ['RPS50 / RPS120 / RPS250 排名处于市场前列'] },
]

export default function PocketPivotPage() {
  const [data, setData] = useState([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(false)
  const [dates, setDates] = useState([])
  const [date, setDate] = useState(undefined)
  const [year, setYear] = useState(undefined)
  const [keyword, setKeyword] = useState('')
  const [boards, setBoards] = useState([])
  const [sortField, setSortField] = useState(null)
  const [sortOrder, setSortOrder] = useState(null)

  // 从交易日列表推导可选年份（降序）
  const years = useMemo(() => {
    const set = new Set(dates.map(d => String(d).slice(0, 4)))
    return [...set].sort().reverse()
  }, [dates])

  useEffect(() => {
    fetch('/api/pocket-pivot/dates')
      .then(r => r.json())
      .then(setDates)
      .catch(() => {})
  }, [])

  const fetchData = useCallback(async (p = 1) => {
    setLoading(true)
    try {
      const params = new URLSearchParams({ page: p, pageSize: 100 })
      if (date) params.set('date', date)
      if (year) params.set('year', year)
      if (keyword) params.set('keyword', keyword)
      if (boards.length) params.set('boards', boards.join(','))
      if (sortField && sortOrder) { params.set('sortField', sortField); params.set('sortOrder', sortOrder) }

      const res = await fetch(`/api/pocket-pivot/stocks?${params}`)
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
  }, [date, year, keyword, boards, sortField, sortOrder])

  useEffect(() => {
    fetchData(1)
  }, [fetchData])

  const sp = (key) => ({ sorter: true, sortOrder: sortField === key ? sortOrder : null })

  const columns = [
    { title: '交易日', dataIndex: 'trade_date', key: 'trade_date', width: 110 },
    { title: '股票代码', dataIndex: 'code', key: 'code', width: 110 },
    { title: '股票名称', dataIndex: 'stock_name', key: 'stock_name', width: 130 },
    { title: '交易所', dataIndex: 'exchange', key: 'exchange', width: 80 },
    { title: '收盘价', dataIndex: 'close_price', key: 'close_price', width: 100, align: 'right', render: fmtNum },
    { title: '涨幅(%)', dataIndex: 'pct_change', key: 'pct_change', width: 100, align: 'right', render: pctRender, ...sp('pct_change') },
    { title: 'RPS50', dataIndex: 'rps_50d', key: 'rps_50d', width: 90, align: 'right', render: fmtNum },
    { title: 'RPS120', dataIndex: 'rps_120d', key: 'rps_120d', width: 90, align: 'right', render: fmtNum },
    { title: 'RPS250', dataIndex: 'rps_250d', key: 'rps_250d', width: 90, align: 'right', render: fmtNum },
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
        />
        <DateSelect value={date} onChange={setDate} />
        <span>板块：</span>
        <BoardSelect value={boards} onChange={setBoards} />
        <Input.Search
          placeholder="搜索股票代码或名称" style={{ width: 240 }}
          allowClear onSearch={(v) => setKeyword(v)} enterButton="搜索"
        />
      </div>

      <div className="table-wrapper">
        <div className="table-title">信号明细（按交易日倒序）</div>
        <Table
          sticky
          rowKey={(r) => `${r.stock_code}-${r.trade_date}`}
          columns={columns} dataSource={data} loading={loading}
          onChange={(_, __, sorter) => {
            setSortField(sorter.order ? sorter.columnKey : null)
            setSortOrder(sorter.order || null)
          }}
          pagination={{
            current: page, pageSize: 100, total,
            showTotal: (t) => `共 ${t.toLocaleString()} 条`,
            showSizeChanger: false,
            onChange: (p) => fetchData(p),
          }}
          scroll={{ x: 950 }} size="middle"
        />
      </div>

      <div className="rule-box">
        <div className="rule-title">模型解释：</div>
        <div>口袋支点（Pocket Pivot）是第二阶段（Stage 2）中、股价自基部或短期回调形态中首次放量重新走强并突破的关键买点，核心是「缩量回调 + 放量再起」的筹码结构，强调突破时的量能确认与相对强度。</div>
      </div>

      <div className="rule-box">
        <div className="rule-title">模型规则：</div>
        {RULES.map((r) => (
          <div key={r.name} style={{ marginBottom: 8 }}>
            <div style={{ fontWeight: 600 }}>{r.name}</div>
            <div>要求：{r.require}</div>
            {r.detail && (
              <>
                <div>判定细节：</div>
                {r.detail.map((d) => (
                  <div key={d} style={{ paddingLeft: 16 }}>{d}</div>
                ))}
              </>
            )}
          </div>
        ))}

        <div className="rule-title">条件通俗解读：</div>
        <div>总体逻辑：<strong>六组条件必须同时成立才出信号</strong>（<code>XG = ① AND ② AND ③ AND ④ AND ⑤ AND ⑥</code>）。价格用后复权，RPS 取自 <code>dwd_mkt_stock_rps_d</code>（盘中用本机快照表）。</div>

        <div style={{ fontWeight: 600, marginTop: 8 }}>① 强度 RPSTJ</div>
        <div><code>RPS120 &gt;= 90</code> 或 <code>RPS250 &gt;= 90</code> 或 <code>RPS50 &gt;= 90</code>：120 日 / 250 日 / 50 日强度排名分，任一个进入全市场前 10%。RPS 是排名百分位，&gt;=90 表示比 90% 的股票强。</div>

        <div style={{ fontWeight: 600, marginTop: 8 }}>② 量能 KD20 + 涨幅 KD3</div>
        <div>KD20（三选一）：<code>AMO = HHV(AMO,10)</code> 成交额创 10 日新高；或 <code>C/REF(C,1) &gt; 1.099</code> 当日涨幅 &gt; 9.9%（接近 / 已经涨停）；或 <code>AMO / MA(AMO,10) &gt; 2</code> 成交额 &gt; 10 日均额的 2 倍（明显放量）。</div>
        <div>KD3（独立条件）：<code>C/REF(C,1) &gt;= 1.05</code>，当日涨幅 &gt;= 5%。</div>
        <div>通俗说：当天要有量（放量或涨停），而且涨幅至少 5%。</div>

        <div style={{ fontWeight: 600, marginTop: 8 }}>③ 结构紧凑 KD4（三选一）</div>
        <div>核心：底部抬高，或回调后仍贴近前高——说明抛压轻、蓄势。</div>
        <div style={{ paddingLeft: 16 }}><code>FKD41</code>：创 250 日新高 或 <code>LLV(L,15) &gt; LLV(L,50)</code>（近 15 日最低点高于近 50 日最低点，底部抬高）。</div>
        <div style={{ paddingLeft: 16 }}><code>FKD42</code>：<code>LLV(L,15)=LLV(L,50)</code> 且 <code>LLV(L,15) &gt; LLV(L,100)</code> 且 <code>H/HHV(H,250) &gt; 0.88</code>（回踩到 50 日低点但没破 100 日低点，且已回到一年高点的 88% 以上）。</div>
        <div style={{ paddingLeft: 16 }}><code>FKD43</code>：同上但 <code>H/HHV(H,250) &gt; 0.75</code>，且 <code>H &gt;= HHV(H,40)</code>，且当日涨 &gt; 7%（只要求回到 75% 以上，但要创 40 日新高 + 涨超 7% 的动量确认）。</div>

        <div style={{ fontWeight: 600, marginTop: 8 }}>④ 中期趋势 KD5（三选一）</div>
        <div>核心：站上中短期均线 + 均线向上 + 创对应周期新高，是趋势延续而非超跌反弹。</div>
        <div style={{ paddingLeft: 16 }}><code>FKD51</code>：<code>C &gt; MA90</code> 且 <code>MA90 &gt;= REF(MA90,5)</code> 且 <code>H &gt;= HHV(H,90)</code>（站上 90 日线，90 日线 5 日内向上，且创 90 日新高）。</div>
        <div style={{ paddingLeft: 16 }}><code>FKD52</code>：<code>C &gt; MA100</code> 且 <code>MA100 &gt;= REF(MA100,5)</code> 且 <code>H &gt;= HHV(H,100)</code> 且 <code>MA90</code> 也向上（换成 100 日线，并额外要求 90 日线同步向上）。</div>
        <div style={{ paddingLeft: 16 }}><code>FKD53</code>：<code>C &gt; MA120</code> 且 <code>MA120 &gt;= REF(MA120,2)</code>（只要求站上 120 日线（半年线）且半年线 2 日内向上，最宽松）。</div>

        <div style={{ fontWeight: 600, marginTop: 8 }}>⑤ 调整幅度 KD6</div>
        <div><code>H120 = HHV(H,120)</code>；<code>T1 = HHVBARS(H,120)</code>；<code>L120 = LLV(L, T1+1)</code>：先找最近一次 120 日新高，再取其后到现在的最低点。</div>
        <div><code>L120 / H120 &gt; 0.54</code>：从 120 日高点到其后最低点，阶段最大跌幅不超过 46%。</div>
        <div>且 <code>LLV(L,40)/HHV(H,120) &gt; 0.5</code> 或 创 250 日新高：近 40 日最低价不低于 120 日高点的一半；或已创一年新高。</div>
        <div>通俗说：调整幅度受限，没有腰斩式下跌，且最近也没有跌破前高的一半。</div>

        <div style={{ fontWeight: 600, marginTop: 8 }}>⑥ 合成 XG</div>
        <div>六组同时成立：<code>XG = KD6 AND KD5 AND KD20 AND KD3 AND KD4 AND RPSTJ</code>。</div>

        <div style={{ fontWeight: 600, marginTop: 8 }}>落库字段</div>
        <div>每只命中股都会记录各条件是否成立：<code>rpstj</code> / <code>kd20</code> / <code>kd3</code> / <code>kd4</code> / <code>kd5</code> / <code>kd6</code>，以及子条件 <code>fkd41 ~ fkd43</code>、<code>fkd51 ~ fkd53</code>；另有 <code>close_price</code>、<code>pct_change</code>、<code>amount</code>、<code>rps_120d / rps_250d / rps_50d</code>、<code>source_type</code>。</div>

        <div className="rule-title">运行时间：</div>
        <div>23:40（23:25 日频之后）</div>
        <div className="rule-title">数据库表：</div>
        <div><code>dwd_mkt_pocket_pivot_d</code>（字段：收盘价、涨幅、RPS50 / RPS120 / RPS250）</div>
      </div>
    </>
  )
}
