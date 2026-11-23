import React, { useState } from 'react'
import { ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import SentimentPage from './SentimentPage'
import SectorRankPage from './SectorRankPage'
import LianbanPage from './LianbanPage'
import PocketNpgPage from './PocketNpgPage'
import LowerShadowPage from './LowerShadowPage'
import ProfitGapPage from './ProfitGapPage'
import ProfitGapBreakPage from './ProfitGapBreakPage'
import MidTermIndexPage from './MidTermIndexPage'
import YxfzPage from './YxfzPage'
import YxfzNpgPage from './YxfzNpgPage'
import PocketPivotPage from './PocketPivotPage'
import PocketPivotIntradayPage from './PocketPivotIntradayPage'
import OneWordBoardPage from './OneWordBoardPage'
import WeekendVotePage from './WeekendVotePage'
import SectorRpsPage from './SectorRpsPage'
import SectorRpsChartPage from './SectorRpsChartPage'
import StockRpsPage from './StockRpsPage'
import NearYearHighPage from './NearYearHighPage'
import ShunguaiPage from './ShunguaiPage'
import TrainObservePage from './TrainObservePage'
import TrainObserveIntradayPage from './TrainObserveIntradayPage'

const MODELS = [
  {
    key: 'index',
    label: '指数模型',
    tabs: [
      { key: 'afterhours', label: '涨跌分布', component: 'afterhours', highlight: true },
      { key: 'midterm-index', label: '中期指数', component: 'midterm-index' },
      { key: 'weekend-vote', label: '周末投票', component: 'weekend-vote' },
    ],
  },
  {
    key: 'sector',
    label: '板块模型',
    tabs: [
      { key: 'sectorrank', label: '板块排行', component: 'sectorrank' },
      { key: 'sector-rps', label: '板块RPS', component: 'sector-rps' },
      { key: 'sector-rps-chart', label: '板块RPS（图）', component: 'sector-rps-chart' },
    ],
  },
  {
    key: 'stock-core',
    label: '选股模型（核心）',
    tabs: [
      { key: 'pocket-pivot', label: '口袋支点', component: 'pocket-pivot' },
      { key: 'yxfz', label: '月线反转', component: 'yxfz' },
      { key: 'near-year-high', label: '近一年新高', component: 'near-year-high' },
      { key: 'shunguai', label: '顺拐', component: 'shunguai' },
      { key: 'lower-shadow', label: '510', component: 'lower-shadow', highlight: true },
      { key: 'profit-gap', label: '利润断层', component: 'profit-gap' },
      { key: 'profit-gap-break', label: '利润断层突破', component: 'profit-gap-break', highlight: true },
      { key: 'pocket-pivot-intraday', label: '口袋支点（盘中）', component: 'pocket-pivot-intraday', highlight: true },
      { key: 'stock-rps', label: '个股RPS', component: 'stock-rps' },
      { key: 'train-observe', label: '火车', component: 'train-observe', highlight: true },
      { key: 'train-observe-intraday', label: '火车（盘中）', component: 'train-observe-intraday', highlight: true },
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
    ],
  },
]

export default function App() {
  const [activeTab, setActiveTab] = useState('lianban')

  const renderTab = (t) => {
    if (t.component === 'afterhours') return <SentimentPage apiPath="/api/sentiment/after-hours" />
    if (t.component === 'sectorrank') return <SectorRankPage />
    if (t.component === 'lianban') return <LianbanPage />
    if (t.component === 'one-word-board') return <OneWordBoardPage />
    if (t.component === 'pocket-npg') return <PocketNpgPage />
    if (t.component === 'lower-shadow') return <LowerShadowPage />
    if (t.component === 'profit-gap') return <ProfitGapPage />
    if (t.component === 'profit-gap-break') return <ProfitGapBreakPage />
    if (t.component === 'midterm-index') return <MidTermIndexPage />
    if (t.component === 'weekend-vote') return <WeekendVotePage />
    if (t.component === 'yxfz') return <YxfzPage />
    if (t.component === 'yxfz-npg') return <YxfzNpgPage />
    if (t.component === 'pocket-pivot') return <PocketPivotPage />
    if (t.component === 'pocket-pivot-intraday') return <PocketPivotIntradayPage />
    if (t.component === 'sector-rps') return <SectorRpsPage />
    if (t.component === 'sector-rps-chart') return <SectorRpsChartPage />
    if (t.component === 'stock-rps') return <StockRpsPage />
    if (t.component === 'near-year-high') return <NearYearHighPage />
    if (t.component === 'shunguai') return <ShunguaiPage />
    if (t.component === 'train-observe') return <TrainObservePage />
    if (t.component === 'train-observe-intraday') return <TrainObserveIntradayPage />
  }

  const getCurrentTab = () => {
    for (const model of MODELS) {
      const t = model.tabs.find(t => t.key === activeTab)
      if (t) return t
    }
    return null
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
                  {model.tabs.map(t => (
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
