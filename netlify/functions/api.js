import { handleDates, handleSectors, handleSourceTables, handleStocks, handleNewHighDates, handleNewHighStocks, handleFirstHighDates, handleFirstHighFirstDates, handleFirstHighStocks, handleSentimentData, handleSentimentAfterHours, handleSectorRankDates, handleSectorRankIndustries, handleSectorRankData, handleLianbanDates, handleLianbanStocks, handleHobDates, handleHobStocks, handleZbDates, handleZbStocks, handleLowerShadowDates, handleLowerShadowStocks, handleTwentyCmDates, handleTwentyCmStocks, handleProfitGapDates, handleProfitGapCounts, handleProfitGapStocks, handleProfitGapBreakDates, handleProfitGapBreakPriceTimes, handleProfitGapBreakStocks, handleMidTermIndexData, handleYxfzDates, handleYxfzSources, handleYxfzStocks, handleOneWordBoardDates, handleOneWordBoardStocks, handleWeekendVoteData, handleSectorRpsDates, handleSectorRpsStocks, handleStockRpsDates, handleStockRpsStocks } from './helpers.js'

const TABLES = {
  huicai: 'aads_回踩和新高表',
  qita: 'aads_其他模式',
}

export default async (req) => {
  const url = new URL(req.url)
  const parts = url.pathname.split('/').filter(Boolean)
  const tableKey = parts.find(p => TABLES[p] || p === 'newhigh' || p === 'firsthigh' || p === 'sentiment' || p === 'sector-rank' || p === 'lianban' || p === 'hob' || p === 'zb' || p === 'lower-shadow' || p === '20cm' || p === 'profit-gap' || p === 'profit-gap-break' || p === 'midterm-index' || p === 'yxfz' || p === 'one-word-board' || p === 'weekend-vote' || p === 'sector-rps' || p === 'stock-rps')
  const action = parts[parts.length - 1]

  if (tableKey === 'hob') {
    try {
      if (action === 'dates') return await handleHobDates()
      if (action === 'stocks') return await handleHobStocks(req)
      return new Response(JSON.stringify({ error: 'Invalid action' }), { status: 400 })
    } catch (err) {
      return new Response(JSON.stringify({ error: err.message }), { status: 500 })
    }
  }

  if (tableKey === 'zb') {
    try {
      if (action === 'dates') return await handleZbDates()
      if (action === 'stocks') return await handleZbStocks(req)
      return new Response(JSON.stringify({ error: 'Invalid action' }), { status: 400 })
    } catch (err) {
      return new Response(JSON.stringify({ error: err.message }), { status: 500 })
    }
  }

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

  if (tableKey === '20cm') {
    try {
      if (action === 'dates') return await handleTwentyCmDates()
      if (action === 'stocks') return await handleTwentyCmStocks(req)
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

  if (tableKey === 'newhigh') {
    try {
      if (action === 'dates') return await handleNewHighDates()
      if (action === 'stocks') return await handleNewHighStocks(req)
      return new Response(JSON.stringify({ error: 'Invalid action' }), { status: 400 })
    } catch (err) {
      return new Response(JSON.stringify({ error: err.message }), { status: 500 })
    }
  }

  if (tableKey === 'firsthigh') {
    try {
      if (action === 'dates') return await handleFirstHighDates()
      if (action === 'first-dates') return await handleFirstHighFirstDates()
      if (action === 'stocks') return await handleFirstHighStocks(req)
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
