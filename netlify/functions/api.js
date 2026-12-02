import { handleDates, handleSectors, handleSourceTables, handleStocks, handleNearYearHighDates, handleNearYearHighStocks, handleSentimentData, handleSentimentAfterHours, handleSectorRankDates, handleSectorRankIndustries, handleSectorRankData, handleLianbanDates, handleLianbanStocks, handleLowerShadowDates, handleLowerShadowStocks, handleProfitGapDates, handleProfitGapCounts, handleProfitGapStocks, handleProfitGapBreakDates, handleProfitGapBreakPriceTimes, handleProfitGapBreakStocks, handleMidTermIndexData, handleMidTermIndexRsiData, handleYxfzDates, handleYxfzSources, handleYxfzStocks, handleYxfzNpgDates, handleYxfzNpgSources, handleYxfzNpgStocks, handlePocketPivotDates, handlePocketPivotStocks, handlePocketPivotIntradayDates, handlePocketPivotIntradayStocks, handlePocketNpgDates, handlePocketNpgStocks, handlePocketYxfzNpgDates, handlePocketYxfzNpgStocks, handleIndexTripleFirstDates, handleIndexTripleFirstStocks, handleOneLineRedDates, handleOneLineRedStocks, handleOneWordBoardDates, handleOneWordBoardStocks, handleWeekendVoteData, handleSectorRpsDates, handleSectorRpsStocks, handleSectorRpsChart, handleSectorRpsHistory, handleSectorRpsThsDates, handleSectorRpsThsStocks, handleSectorRpsThsChart, handleSectorRpsThsHistory, handleStockRpsDates, handleStockRpsStocks, handleShunguaiDates, handleShunguaiStocks, handleTrainObserveDates, handleTrainObserveStocks, handleTrainObserveIntradayDates, handleTrainObserveIntradayStocks, handleBlueDiamondDates, handleBlueDiamondStocks, handleNorthFundDates, handleNorthFundStocks } from './helpers.js'

const TABLES = {
  qita: 'aads_其他模式',
}

export default async (req) => {
  const url = new URL(req.url)
  const parts = url.pathname.split('/').filter(Boolean)
  const tableKey = parts.find(p => TABLES[p] || p === 'near-year-high' || p === 'sentiment' || p === 'sector-rank' || p === 'lianban' || p === 'lower-shadow' || p === 'profit-gap' || p === 'profit-gap-break' || p === 'midterm-index' || p === 'yxfz' || p === 'yxfz-npg' || p === 'pocket-pivot' || p === 'pocket-pivot-intraday' || p === 'pocket-npg' || p === 'pocket-yxfz-npg' || p === 'index-triple-first' || p === 'one-line-red' || p === 'one-word-board' || p === 'weekend-vote' || p === 'sector-rps' || p === 'sector-rps-ths' || p === 'stock-rps' || p === 'shunguai' || p === 'train-observe' || p === 'train-observe-intraday' || p === 'blue-diamond' || p === 'north-fund')
  const action = parts[parts.length - 1]

  if (tableKey === 'lower-shadow') {
    try {
      if (action === 'dates') return await handleLowerShadowDates()
      if (action === 'stocks') return await handleLowerShadowStocks(req)
      return new Response(JSON.stringify({ error: 'Invalid action' }), { status: 400 })
    } catch (err) {
      return new Response(JSON.stringify({ error: err.message }), { status: 500 })
    }
  }

  if (tableKey === 'profit-gap') {
    try {
      if (action === 'dates') return await handleProfitGapDates()
      if (action === 'counts') return await handleProfitGapCounts()
      if (action === 'stocks') return await handleProfitGapStocks(req)
      return new Response(JSON.stringify({ error: 'Invalid action' }), { status: 400 })
    } catch (err) {
      return new Response(JSON.stringify({ error: err.message }), { status: 500 })
    }
  }

  if (tableKey === 'profit-gap-break') {
    try {
      if (action === 'dates') return await handleProfitGapBreakDates()
      if (action === 'price-times') return await handleProfitGapBreakPriceTimes()
      if (action === 'stocks') return await handleProfitGapBreakStocks(req)
      return new Response(JSON.stringify({ error: 'Invalid action' }), { status: 400 })
    } catch (err) {
      return new Response(JSON.stringify({ error: err.message }), { status: 500 })
    }
  }

  if (tableKey === 'midterm-index') {
    try {
      if (action === 'data') return await handleMidTermIndexData(req)
      return new Response(JSON.stringify({ error: 'Invalid action' }), { status: 400 })
    } catch (err) {
      return new Response(JSON.stringify({ error: err.message }), { status: 500 })
    }
  }

  if (tableKey === 'midterm-index-rsi') {
    try {
      if (action === 'data') return await handleMidTermIndexRsiData(req)
      return new Response(JSON.stringify({ error: 'Invalid action' }), { status: 400 })
    } catch (err) {
      return new Response(JSON.stringify({ error: err.message }), { status: 500 })
    }
  }

  if (tableKey === 'yxfz') {
    try {
      if (action === 'dates') return await handleYxfzDates()
      if (action === 'sources') return await handleYxfzSources()
      if (action === 'stocks') return await handleYxfzStocks(req)
      return new Response(JSON.stringify({ error: 'Invalid action' }), { status: 400 })
    } catch (err) {
      return new Response(JSON.stringify({ error: err.message }), { status: 500 })
    }
  }

  if (tableKey === 'yxfz-npg') {
    try {
      if (action === 'dates') return await handleYxfzNpgDates()
      if (action === 'sources') return await handleYxfzNpgSources()
      if (action === 'stocks') return await handleYxfzNpgStocks(req)
      return new Response(JSON.stringify({ error: 'Invalid action' }), { status: 400 })
    } catch (err) {
      return new Response(JSON.stringify({ error: err.message }), { status: 500 })
    }
  }

  if (tableKey === 'pocket-pivot-intraday') {
    try {
      if (action === 'dates') return await handlePocketPivotIntradayDates()
      if (action === 'stocks') return await handlePocketPivotIntradayStocks(req)
      return new Response(JSON.stringify({ error: 'Invalid action' }), { status: 400 })
    } catch (err) {
      return new Response(JSON.stringify({ error: err.message }), { status: 500 })
    }
  }

  if (tableKey === 'pocket-pivot') {
    try {
      if (action === 'dates') return await handlePocketPivotDates()
      if (action === 'stocks') return await handlePocketPivotStocks(req)
      return new Response(JSON.stringify({ error: 'Invalid action' }), { status: 400 })
    } catch (err) {
      return new Response(JSON.stringify({ error: err.message }), { status: 500 })
    }
  }

  if (tableKey === 'pocket-npg') {
    try {
      if (action === 'dates') return await handlePocketNpgDates()
      if (action === 'stocks') return await handlePocketNpgStocks(req)
      return new Response(JSON.stringify({ error: 'Invalid action' }), { status: 400 })
    } catch (err) {
      return new Response(JSON.stringify({ error: err.message }), { status: 500 })
    }
  }

  if (tableKey === 'pocket-yxfz-npg') {
    try {
      if (action === 'dates') return await handlePocketYxfzNpgDates()
      if (action === 'stocks') return await handlePocketYxfzNpgStocks(req)
      return new Response(JSON.stringify({ error: 'Invalid action' }), { status: 400 })
    } catch (err) {
      return new Response(JSON.stringify({ error: err.message }), { status: 500 })
    }
  }

  if (tableKey === 'sector-rps-ths') {
    try {
      if (action === 'dates') return await handleSectorRpsThsDates()
      if (action === 'stocks') return await handleSectorRpsThsStocks(req)
      if (action === 'chart') return await handleSectorRpsThsChart(req)
      if (action === 'history') return await handleSectorRpsThsHistory(req)
      return new Response(JSON.stringify({ error: 'Invalid action' }), { status: 400 })
    } catch (err) {
      return new Response(JSON.stringify({ error: err.message }), { status: 500 })
    }
  }

  if (tableKey === 'index-triple-first') {
    try {
      if (action === 'dates') return await handleIndexTripleFirstDates()
      if (action === 'stocks') return await handleIndexTripleFirstStocks(req)
      return new Response(JSON.stringify({ error: 'Invalid action' }), { status: 400 })
    } catch (err) {
      return new Response(JSON.stringify({ error: err.message }), { status: 500 })
    }
  }

  if (tableKey === 'one-line-red') {
    try {
      if (action === 'dates') return await handleOneLineRedDates()
      if (action === 'stocks') return await handleOneLineRedStocks(req)
      return new Response(JSON.stringify({ error: 'Invalid action' }), { status: 400 })
    } catch (err) {
      return new Response(JSON.stringify({ error: err.message }), { status: 500 })
    }
  }

  if (tableKey === 'one-word-board') {
    try {
      if (action === 'dates') return await handleOneWordBoardDates()
      if (action === 'stocks') return await handleOneWordBoardStocks(req)
      return new Response(JSON.stringify({ error: 'Invalid action' }), { status: 400 })
    } catch (err) {
      return new Response(JSON.stringify({ error: err.message }), { status: 500 })
    }
  }

  if (tableKey === 'weekend-vote') {
    try {
      if (action === 'data') return await handleWeekendVoteData()
      return new Response(JSON.stringify({ error: 'Invalid action' }), { status: 400 })
    } catch (err) {
      return new Response(JSON.stringify({ error: err.message }), { status: 500 })
    }
  }

  if (tableKey === 'sector-rps') {
    try {
      if (action === 'dates') return await handleSectorRpsDates()
      if (action === 'stocks') return await handleSectorRpsStocks(req)
      if (action === 'chart') return await handleSectorRpsChart(req)
      if (action === 'history') return await handleSectorRpsHistory(req)
      return new Response(JSON.stringify({ error: 'Invalid action' }), { status: 400 })
    } catch (err) {
      return new Response(JSON.stringify({ error: err.message }), { status: 500 })
    }
  }

  if (tableKey === 'stock-rps') {
    try {
      if (action === 'dates') return await handleStockRpsDates()
      if (action === 'stocks') return await handleStockRpsStocks(req)
      return new Response(JSON.stringify({ error: 'Invalid action' }), { status: 400 })
    } catch (err) {
      return new Response(JSON.stringify({ error: err.message }), { status: 500 })
    }
  }

  if (tableKey === 'lianban') {
    try {
      if (action === 'dates') return await handleLianbanDates()
      if (action === 'stocks') return await handleLianbanStocks(req)
      return new Response(JSON.stringify({ error: 'Invalid action' }), { status: 400 })
    } catch (err) {
      return new Response(JSON.stringify({ error: err.message }), { status: 500 })
    }
  }

  if (tableKey === 'train-observe') {
    try {
      if (action === 'dates') return await handleTrainObserveDates()
      if (action === 'stocks') return await handleTrainObserveStocks(req)
      return new Response(JSON.stringify({ error: 'Invalid action' }), { status: 400 })
    } catch (err) {
      return new Response(JSON.stringify({ error: err.message }), { status: 500 })
    }
  }

  if (tableKey === 'train-observe-intraday') {
    try {
      if (action === 'dates') return await handleTrainObserveIntradayDates()
      if (action === 'stocks') return await handleTrainObserveIntradayStocks(req)
      return new Response(JSON.stringify({ error: 'Invalid action' }), { status: 400 })
    } catch (err) {
      return new Response(JSON.stringify({ error: err.message }), { status: 500 })
    }
  }

  if (tableKey === 'shunguai') {
    try {
      if (action === 'dates') return await handleShunguaiDates()
      if (action === 'stocks') return await handleShunguaiStocks(req)
      return new Response(JSON.stringify({ error: 'Invalid action' }), { status: 400 })
    } catch (err) {
      return new Response(JSON.stringify({ error: err.message }), { status: 500 })
    }
  }

  if (tableKey === 'blue-diamond') {
    try {
      if (action === 'dates') return await handleBlueDiamondDates()
      if (action === 'stocks') return await handleBlueDiamondStocks(req)
      return new Response(JSON.stringify({ error: 'Invalid action' }), { status: 400 })
    } catch (err) {
      return new Response(JSON.stringify({ error: err.message }), { status: 500 })
    }
  }

  if (tableKey === 'north-fund') {
    try {
      if (action === 'dates') return await handleNorthFundDates()
      if (action === 'stocks') return await handleNorthFundStocks(req)
      return new Response(JSON.stringify({ error: 'Invalid action' }), { status: 400 })
    } catch (err) {
      return new Response(JSON.stringify({ error: err.message }), { status: 500 })
    }
  }

  if (tableKey === 'near-year-high') {
    try {
      if (action === 'dates') return await handleNearYearHighDates()
      if (action === 'stocks') return await handleNearYearHighStocks(req)
      return new Response(JSON.stringify({ error: 'Invalid action' }), { status: 400 })
    } catch (err) {
      return new Response(JSON.stringify({ error: err.message }), { status: 500 })
    }
  }

  if (tableKey === 'sentiment') {
    try {
      if (action === 'data') return await handleSentimentData()
      if (action === 'after-hours') return await handleSentimentAfterHours()
      return new Response(JSON.stringify({ error: 'Invalid action' }), { status: 400 })
    } catch (err) {
      return new Response(JSON.stringify({ error: err.message }), { status: 500 })
    }
  }

  if (tableKey === 'sector-rank') {
    try {
      if (action === 'dates') return await handleSectorRankDates()
      if (action === 'industries') return await handleSectorRankIndustries()
      if (action === 'data') return await handleSectorRankData(req)
      return new Response(JSON.stringify({ error: 'Invalid action' }), { status: 400 })
    } catch (err) {
      return new Response(JSON.stringify({ error: err.message }), { status: 500 })
    }
  }

  if (!tableKey || !TABLES[tableKey]) {
    return new Response(
      JSON.stringify({ error: 'Invalid table key' }),
      { status: 400, headers: { 'Content-Type': 'application/json' } }
    )
  }

  const table = TABLES[tableKey]

  try {
    if (action === 'dates') return await handleDates(table)
    if (action === 'sectors') return await handleSectors(table)
    if (action === 'source-tables') return await handleSourceTables(table)
    if (action === 'stocks') return await handleStocks(table, req)
    return new Response(
      JSON.stringify({ error: 'Invalid action' }),
      { status: 400, headers: { 'Content-Type': 'application/json' } }
    )
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err.message }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    )
  }
}

export const config = {
  path: '/api/*',
}
