import React, { useState, useEffect } from 'react'
import { ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import SentimentPage from './SentimentPage'
import LianbanPage from './LianbanPage'
import PocketNpgPage from './PocketNpgPage'
import PocketYxfzNpgPage from './PocketYxfzNpgPage'
import LowerShadowPage from './LowerShadowPage'
import ProfitGapPage from './ProfitGapPage'
import ProfitGapBreakPage from './ProfitGapBreakPage'
import MidTermVotePage from './MidTermVotePage'
import YxfzPage from './YxfzPage'
import YxfzNpgPage from './YxfzNpgPage'
import PocketPivotPage from './PocketPivotPage'
import PocketPivotIntradayPage from './PocketPivotIntradayPage'
import OneWordBoardPage from './OneWordBoardPage'
import SectorRankPage from './SectorRankPage'
import SectorRpsThsPage from './SectorRpsThsPage'
import SectorRpsChartThsPage from './SectorRpsChartThsPage'
import IndexTripleFirstPage from './IndexTripleFirstPage'
import StockRpsPage from './StockRpsPage'
import TrainObservePage from './TrainObservePage'
import TrainObserveIntradayPage from './TrainObserveIntradayPage'
import BlueDiamondPage from './BlueDiamondPage'
import NorthFundPage from './NorthFundPage'

// 按 row 分组渲染页签；未设置 row 时全部归为一行
function groupByRow(tabs) {
  const rows = []
  let cur = null
  let curRow = null
  for (const t of tabs) {
    if (!cur || t.row !== curRow) {
      cur = []
      rows.push(cur)
      curRow = t.row
    }
    cur.push(t)
  }
  return rows
}

const MODELS = [
  {
    key: 'index',
    label: '指数模型',
    tabs: [
      { key: 'afterhours', label: '涨跌分布', component: 'afterhours', highlight: true },
      { key: 'midterm-vote', label: '中期指数+投票', component: 'midterm-vote' },
    ],
  },
  {
    key: 'sector',
    label: '板块模型',
    tabs: [
      { key: 'sectorrank', label: '板块排行', component: 'sectorrank' },
      { key: 'sector-rps-ths', label: '板块RPS-ths', component: 'sector-rps-ths' },
      { key: 'sector-rps-chart-ths', label: '板块RPS（图）-ths', component: 'sector-rps-chart-ths' },
      { key: 'index-triple-first', label: '首次三线翻红板块', component: 'index-triple-first' },
    ],
  },
  {
    key: 'stock-core',
    label: '选股模型（核心）',
    tabs: [
      { key: 'train-observe', label: '火车', component: 'train-observe', highlight: true, row: 1 },
      { key: 'pocket-pivot', label: '口袋支点', component: 'pocket-pivot', row: 1 },
      { key: 'yxfz', label: '月线反转', component: 'yxfz', row: 1 },
      { key: 'stock-rps', label: '个股RPS', component: 'stock-rps', row: 1 },
      { key: 'north-fund', label: '北向&基金', component: 'north-fund', row: 1 },
      { key: 'profit-gap', label: '利润断层', component: 'profit-gap', row: 1 },
      { key: 'lower-shadow', label: '510', component: 'lower-shadow', highlight: true, row: 2 },
      { key: 'blue-diamond', label: '蓝色钻石', component: 'blue-diamond', row: 2 },
      { key: 'pocket-pivot-intraday', label: '口袋支点（盘中）', component: 'pocket-pivot-intraday', highlight: true, row: 2 },
      { key: 'train-observe-intraday', label: '火车（盘中）', component: 'train-observe-intraday', highlight: true, row: 2 },
    ],
  },
  {
    key: 'stock',
    label: '选股模型',
    tabs: [
      { key: 'lianban', label: '连扳潜伏', component: 'lianban' },
      { key: 'one-word-board', label: '一字', component: 'one-word-board' },
    ],
  },
  {
    key: 'stock-combo',
    label: '选股模型（复合）',
    tabs: [
      { key: 'yxfz-npg', label: '月线反转+利润断层', component: 'yxfz-npg' },
      { key: 'pocket-npg', label: '利润断层+口袋', component: 'pocket-npg' },
      { key: 'pocket-yxfz-npg', label: '断层月转后口袋', component: 'pocket-yxfz-npg' },
      { key: 'profit-gap-break', label: '利润断层突破', component: 'profit-gap-break', highlight: true },
    ],
  },
]

export default function App() {
  // 当前选中的页面 tab 持久化到 localStorage，刷新后恢复
  const [activeTab, setActiveTab] = useState(() => {
    try {
      const k = localStorage.getItem('stock_ob_active_tab')
      // 原「中期指数」「周末投票」已合并为「中期指数+投票」
      if (k === 'midterm-index' || k === 'weekend-vote') return 'midterm-vote'
      return k || 'lianban'
    } catch { return 'lianban' }
  })

  useEffect(() => {
    try { localStorage.setItem('stock_ob_active_tab', activeTab) } catch {}
  }, [activeTab])

  const renderTab = (t) => {
    if (t.component === 'afterhours') return <SentimentPage apiPath="/api/sentiment/after-hours" />
    if (t.component === 'lianban') return <LianbanPage />
    if (t.component === 'one-word-board') return <OneWordBoardPage />
    if (t.component === 'pocket-npg') return <PocketNpgPage />
    if (t.component === 'pocket-yxfz-npg') return <PocketYxfzNpgPage />
    if (t.component === 'lower-shadow') return <LowerShadowPage />
    if (t.component === 'profit-gap') return <ProfitGapPage />
    if (t.component === 'profit-gap-break') return <ProfitGapBreakPage />
    if (t.component === 'midterm-vote') return <MidTermVotePage />
    if (t.component === 'yxfz') return <YxfzPage />
    if (t.component === 'yxfz-npg') return <YxfzNpgPage />
    if (t.component === 'pocket-pivot') return <PocketPivotPage />
    if (t.component === 'pocket-pivot-intraday') return <PocketPivotIntradayPage />
    if (t.component === 'sectorrank') return <SectorRankPage />
    if (t.component === 'sector-rps-ths') return <SectorRpsThsPage />
    if (t.component === 'sector-rps-chart-ths') return <SectorRpsChartThsPage />
    if (t.component === 'index-triple-first') return <IndexTripleFirstPage />
    if (t.component === 'stock-rps') return <StockRpsPage />
    if (t.component === 'train-observe') return <TrainObservePage />
    if (t.component === 'train-observe-intraday') return <TrainObserveIntradayPage />
    if (t.component === 'blue-diamond') return <BlueDiamondPage />
    if (t.component === 'north-fund') return <NorthFundPage />
  }

  const getCurrentTab = () => {
    for (const model of MODELS) {
      const t = model.tabs.find(t => t.key === activeTab)
      if (t) return t
    }
    // 存储的 tab 已不存在时回退到第一个页签，避免渲染空页面
    return MODELS[0].tabs[0]
  }

  return (
    <ConfigProvider locale={zhCN}>
      <div className="container">
        <div className="model-nav">
          {MODELS.map(model => (
            <div key={model.key} className="model-group">
              <div className="model-header">
                <span className="model-label">{model.label}</span>
                <span className="model-count">{model.tabs.length > 0 ? `(${model.tabs.length})` : '(0)'}</span>
              </div>
              {model.tabs.length > 0 ? (
                <div className="model-tabs">
                  {groupByRow(model.tabs).map((row, ri) => (
                    <div className="model-tab-row" key={ri}>
                      {row.map(t => (
                        <button
                          key={t.key}
                          className={activeTab === t.key ? 'tab-btn active' : 'tab-btn'}
                          onClick={() => setActiveTab(t.key)}
                        >
                          {t.highlight ? (
                            <span style={{ color: '#cf1322' }}>{t.label}</span>
                          ) : t.label}
                        </button>
                      ))}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="model-empty">暂无页面</div>
              )}
            </div>
          ))}
        </div>
        <div className="tab-content">
          {renderTab(getCurrentTab())}
        </div>
      </div>
    </ConfigProvider>
  )
}
