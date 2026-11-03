import { queryWithRetry } from './db.js'

export function formatDate(d) {
  if (!d) return null
  const dt = new Date(d)
  const y = dt.getFullYear()
  const m = String(dt.getMonth() + 1).padStart(2, '0')
  const day = String(dt.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function formatDateTime(d) {
  if (!d) return null
  const dt = new Date(d)
  return `${formatDate(d)} ${String(dt.getHours()).padStart(2,'0')}:${String(dt.getMinutes()).padStart(2,'0')}:${String(dt.getSeconds()).padStart(2,'0')}`
}

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

// ====== 回踩和新高 / 其他模式 ======

export async function handleDates(table) {
  try {
    const [rows] = await queryWithRetry(
      `SELECT DISTINCT target_date FROM \`${table}\` ORDER BY target_date DESC`
    )
    return jsonResponse(rows.map(r => formatDate(r.target_date)))
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

export async function handleSectors(table) {
  try {
    const [rows] = await queryWithRetry(
      `SELECT DISTINCT sector_names FROM \`${table}\` WHERE sector_names IS NOT NULL AND sector_names != ''`
    )
    const set = new Set()
    rows.forEach(r => {
      r.sector_names.split(';').forEach(s => {
        const trimmed = s.trim()
        if (trimmed && trimmed.length > 4) set.add(trimmed)
      })
    })
    return jsonResponse([...set].sort())
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

export async function handleSourceTables(table) {
  try {
    const [rows] = await queryWithRetry(
      `SELECT DISTINCT source_table FROM \`${table}\` WHERE source_table IS NOT NULL AND source_table != ''`
    )
    const set = new Set()
    rows.forEach(r => {
      r.source_table.split('、').forEach(s => {
        const trimmed = s.trim()
        if (trimmed) set.add(trimmed)
      })
    })
    return jsonResponse([...set].sort())
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

export async function handleStocks(table, req) {
  try {
    const url = new URL(req.url)
    const page = Math.max(1, parseInt(url.searchParams.get('page')) || 1)
    const pageSize = Math.min(200, Math.max(1, parseInt(url.searchParams.get('pageSize')) || 100))
    const date = url.searchParams.get('date') || ''
    const level = url.searchParams.get('level') || ''
    const prefix = url.searchParams.get('prefix') || ''
    const sector = url.searchParams.get('sector') || ''
    const sourceTable = url.searchParams.get('sourceTable') || ''
    const excludeStandalone = url.searchParams.get('excludeStandalone') === '1'
    const excludeSoleSource = url.searchParams.get('excludeSoleSource') || ''
    const keyword = url.searchParams.get('keyword') || ''

    const conditions = []
    const params = []

    if (date) { conditions.push('t.target_date = ?'); params.push(date) }
    if (level) { conditions.push('t.opportunity_level = ?'); params.push(level) }
    if (prefix) { conditions.push('t.stock_code LIKE ?'); params.push(`${prefix}%`) }
    if (sector) {
      const sectors = sector.split(',').filter(Boolean)
      const sectorConds = sectors.map(() => "FIND_IN_SET(?, REPLACE(t.sector_names, ';', ','))")
      conditions.push('(' + sectorConds.join(' OR ') + ')')
      sectors.forEach(s => params.push(s))
    }
    if (sourceTable) {
      const tables = sourceTable.split(',').filter(Boolean)
      tables.forEach(t => {
        conditions.push("FIND_IN_SET(?, REPLACE(t.source_table, '、', ','))")
        params.push(t)
      })
      if (excludeStandalone) {
        conditions.push("t.source_table LIKE '%、%'")
      }
    }
    if (excludeSoleSource) { conditions.push('TRIM(t.source_table) <> ?'); params.push(excludeSoleSource) }
    if (keyword) { conditions.push('(t.stock_code LIKE ? OR t.stock_name LIKE ?)'); params.push(`%${keyword}%`, `%${keyword}%`) }

    const where = conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : ''

    const baseQuery = `
      FROM \`${table}\` t
      INNER JOIN (
        SELECT MAX(id) as max_id FROM \`${table}\` GROUP BY target_date, stock_code
      ) dedup ON t.id = dedup.max_id
      ${where}
    `

    const [countRows] = await queryWithRetry(`SELECT COUNT(*) as total ${baseQuery}`, params)
    const total = countRows[0].total

    const offset = (page - 1) * pageSize
    const [data] = await queryWithRetry(
      `SELECT t.id, t.target_date, t.opportunity_level, t.fall_count,
              t.sh_index_kdj_j, t.stock_code, t.stock_name, t.sector_names,
              t.model, t.source_table, t.created_at
       ${baseQuery}
       ORDER BY t.target_date DESC, t.stock_code ASC
       LIMIT ? OFFSET ?`,
      [...params, String(pageSize), String(offset)]
    )

    const formatted = data.map(row => ({
      ...row,
      target_date: formatDate(row.target_date),
      created_at: formatDateTime(row.created_at),
    }))

    return jsonResponse({ total, page, pageSize, data: formatted })
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

// ====== 7天频繁新高 ======

export async function handleNewHighDates() {
  try {
    const [rows] = await queryWithRetry(
      'SELECT DISTINCT window_end_date FROM `ads_sig_new_high_largecap_cnt_15d_d` ORDER BY window_end_date DESC'
    )
    return jsonResponse(rows.map(r => formatDate(r.window_end_date)))
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

export async function handleNewHighStocks(req) {
  try {
    const url = new URL(req.url)
    const page = Math.max(1, parseInt(url.searchParams.get('page')) || 1)
    const pageSize = Math.min(200, Math.max(1, parseInt(url.searchParams.get('pageSize')) || 100))
    const date = url.searchParams.get('date') || ''
    const prefix = url.searchParams.get('prefix') || ''
    const period = url.searchParams.get('period') || ''
    const cnt = url.searchParams.get('cnt') || ''
    const keyword = url.searchParams.get('keyword') || ''

    const conditions = []
    const params = []

    if (date) { conditions.push('t.window_end_date = ?'); params.push(date) }
    if (prefix) { conditions.push('t.stock_code LIKE ?'); params.push(`${prefix}%`) }
    if (period) { conditions.push('t.new_high_period = ?'); params.push(period) }
    if (cnt) { conditions.push('t.cnt >= ?'); params.push(cnt) }
    if (keyword) { conditions.push('(t.stock_code LIKE ? OR t.stock_name LIKE ?)'); params.push(`%${keyword}%`, `%${keyword}%`) }

    const where = conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : ''

    const [countRows] = await queryWithRetry(
      `SELECT COUNT(*) as total FROM \`ads_sig_new_high_largecap_cnt_15d_d\` t ${where}`, params
    )
    const total = countRows[0].total

    const offset = (page - 1) * pageSize
    const [data] = await queryWithRetry(
      `SELECT t.id, t.window_start_date, t.window_end_date, t.new_high_period,
              t.stock_code, t.stock_name, t.cnt
       FROM \`ads_sig_new_high_largecap_cnt_15d_d\` t
       ${where}
       ORDER BY t.window_end_date DESC, t.cnt DESC, t.stock_code ASC
       LIMIT ? OFFSET ?`,
      [...params, String(pageSize), String(offset)]
    )

    const formatted = data.map(row => ({
      ...row,
      window_start_date: formatDate(row.window_start_date),
      window_end_date: formatDate(row.window_end_date),
    }))

    return jsonResponse({ total, page, pageSize, data: formatted })
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

// ====== 7天首次新高 ======

export async function handleFirstHighDates() {
  try {
    const [rows] = await queryWithRetry(
      'SELECT DISTINCT window_end_date FROM `ads_sig_new_high_largecap_first_times_d` ORDER BY window_end_date DESC'
    )
    return jsonResponse(rows.map(r => formatDate(r.window_end_date)))
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

export async function handleFirstHighFirstDates() {
  try {
    const cols = ['first_all_time','first_year_5','first_year_4','first_year_3','first_year_2','first_year_1','first_half_year']
    const unionSql = cols.map(c => `SELECT \`${c}\` as d FROM \`ads_sig_new_high_largecap_first_times_d\` WHERE \`${c}\` IS NOT NULL`).join(' UNION ')
    const [rows] = await queryWithRetry(`SELECT DISTINCT d FROM (${unionSql}) t ORDER BY d DESC`)
    return jsonResponse(rows.map(r => formatDate(r.d)))
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

export async function handleFirstHighStocks(req) {
  try {
    const url = new URL(req.url)
    const page = Math.max(1, parseInt(url.searchParams.get('page')) || 1)
    const pageSize = Math.min(200, Math.max(1, parseInt(url.searchParams.get('pageSize')) || 100))
    const date = url.searchParams.get('date') || ''
    const prefix = url.searchParams.get('prefix') || ''
    const period = url.searchParams.get('period') || ''
    const firstDate = url.searchParams.get('firstDate') || ''
    const keyword = url.searchParams.get('keyword') || ''

    const unpivotParts = [
      ["'历史新高'", "first_all_time"],
      ["'5年新高'", "first_year_5"],
      ["'4年新高'", "first_year_4"],
      ["'3年新高'", "first_year_3"],
      ["'2年新高'", "first_year_2"],
      ["'1年新高'", "first_year_1"],
      ["'半年新高'", "first_half_year"],
    ]
    const unionSql = unpivotParts.map(([label, col]) =>
      `SELECT id, window_start_date, window_end_date, stock_code, stock_name, ${label} as new_high_period, \`${col}\` as first_date FROM \`ads_sig_new_high_largecap_first_times_d\` WHERE \`${col}\` IS NOT NULL`
    ).join(' UNION ALL ')

    const baseQuery = `FROM (${unionSql}) t`

    const conditions = []
    const params = []

    if (date) { conditions.push('t.window_end_date = ?'); params.push(date) }
    if (prefix) { conditions.push('t.stock_code LIKE ?'); params.push(`${prefix}%`) }
    if (period) { conditions.push('t.new_high_period = ?'); params.push(period) }
    if (firstDate) { conditions.push('t.first_date = ?'); params.push(firstDate) }
    if (keyword) { conditions.push('(t.stock_code LIKE ? OR t.stock_name LIKE ?)'); params.push(`%${keyword}%`, `%${keyword}%`) }

    const where = conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : ''

    const [countRows] = await queryWithRetry(`SELECT COUNT(*) as total ${baseQuery} ${where}`, params)
    const total = countRows[0].total

    const offset = (page - 1) * pageSize
    const [data] = await queryWithRetry(
      `SELECT t.id, t.window_start_date, t.window_end_date, t.new_high_period,
              t.stock_code, t.stock_name, t.first_date
       ${baseQuery} ${where}
       ORDER BY t.window_end_date DESC, t.first_date ASC, t.stock_code ASC
       LIMIT ? OFFSET ?`,
      [...params, String(pageSize), String(offset)]
    )

    const formatted = data.map(row => ({
      ...row,
      window_start_date: formatDate(row.window_start_date),
      window_end_date: formatDate(row.window_end_date),
      first_date: formatDate(row.first_date),
    }))

    return jsonResponse({ total, page, pageSize, data: formatted })
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

// ====== 实时涨跌 ======

export async function handleSentimentData() {
  try {
    const [data] = await queryWithRetry(
      `SELECT id, trade_date, snap_time, up_cnt, down_cnt, flat_cnt, total_cnt,
              limit_up_cnt, limit_down_cnt, limit_level,
              max_board_cnt, board_level, avg_chg_pct, median_chg_pct
       FROM \`dws_mkt_sentiment_d\`
       ORDER BY COALESCE(snap_time, trade_date) DESC`
    )
    const formatSnap = (d) => {
      if (!d) return null
      const dt = new Date(d)
      const y = dt.getFullYear()
      const m = String(dt.getMonth() + 1).padStart(2, '0')
      const day = String(dt.getDate()).padStart(2, '0')
      const h = String(dt.getHours()).padStart(2, '0')
      const min = String(dt.getMinutes()).padStart(2, '0')
      return `${y}-${m}-${day} ${h}:${min}`
    }
    const formatted = data.map(row => ({
      ...row,
      trade_date: formatDate(row.trade_date),
      snap_time: formatSnap(row.snap_time) || formatDate(row.trade_date),
      avg_chg_pct: row.avg_chg_pct != null ? Number(row.avg_chg_pct).toFixed(2) : null,
      median_chg_pct: row.median_chg_pct != null ? Number(row.median_chg_pct).toFixed(2) : null,
    }))
    return jsonResponse(formatted)
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

// ====== 板块排行 ======

const SECTOR_TABLE = 'ods_spider_xgt_sector_di'

export async function handleSectorRankDates() {
  try {
    const [rows] = await queryWithRetry(
      `SELECT DISTINCT trading_date FROM \`${SECTOR_TABLE}\` ORDER BY trading_date DESC`
    )
    return jsonResponse(rows.map(r => formatDate(r.trading_date)))
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

export async function handleSectorRankIndustries() {
  try {
    const [rows] = await queryWithRetry(
      `SELECT DISTINCT industry_name FROM \`${SECTOR_TABLE}\` ORDER BY industry_name`
    )
    return jsonResponse(rows.map(r => r.industry_name))
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

export async function handleSectorRankData(req) {
  try {
    const url = new URL(req.url)
    const industryName = url.searchParams.get('industryName') || ''
    const tradingDate = url.searchParams.get('tradingDate') || ''
    const resultPhase = url.searchParams.get('resultPhase') || ''

    const conditions = []
    const params = []

    if (industryName) { conditions.push('industry_name LIKE ?'); params.push(`%${industryName}%`) }
    if (tradingDate) { conditions.push('trading_date = ?'); params.push(tradingDate) }
    if (resultPhase) { conditions.push('result_phase = ?'); params.push(resultPhase) }

    const where = conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : ''

    const [data] = await queryWithRetry(
      `SELECT id, industry_name, zt_number, trading_date, result_phase
       FROM \`${SECTOR_TABLE}\`
       ${where}
       ORDER BY trading_date DESC, zt_number DESC`,
      params
    )

    const formatted = data.map(row => ({
      ...row,
      trading_date: formatDate(row.trading_date),
    }))

    return jsonResponse(formatted)
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}
// ====== 高开大阴 ======

const HOB_TABLE = 'dwd_mkt_hob_signal_d'

export async function handleHobDates() {
  try {
    const [rows] = await queryWithRetry(
      `SELECT DISTINCT trade_date FROM \`${HOB_TABLE}\` ORDER BY trade_date DESC`
    )
    return jsonResponse(rows.map(r => formatDate(r.trade_date)))
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

export async function handleHobStocks(req) {
  try {
    const url = new URL(req.url)
    const page = Math.max(1, parseInt(url.searchParams.get('page')) || 1)
    const pageSize = Math.min(200, Math.max(1, parseInt(url.searchParams.get('pageSize')) || 100))
    const date = url.searchParams.get('date') || ''
    const keyword = url.searchParams.get('keyword') || ''
    const phase = url.searchParams.get('phase') || 'after_close'

    const conditions = []
    const params = []

    if (date) { conditions.push('t.trade_date = ?'); params.push(date) }
    if (keyword) { conditions.push('(t.stock_code LIKE ? OR t.stock_name LIKE ?)'); params.push(`%${keyword}%`, `%${keyword}%`) }
    if (phase && phase !== 'all') { conditions.push('t.phase = ?'); params.push(phase) }

    const where = conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : ''

    const [countRows] = await queryWithRetry(
      `SELECT COUNT(*) as total FROM \`${HOB_TABLE}\` t ${where}`, params
    )
    const total = countRows[0].total

    const offset = (page - 1) * pageSize
    const [data] = await queryWithRetry(
      `SELECT t.id, t.trade_date, t.run_time, t.stock_code, t.stock_name,
              t.open_pnl_pct, t.change_pct, t.turnover_rate,
              t.float_mkt_cap_amt, t.total_mkt_cap_amt,
              t.industry_sw, t.industry_zjh, t.concept_sectors
       FROM \`${HOB_TABLE}\` t
       ${where}
       ORDER BY t.run_time DESC, t.open_pnl_pct DESC, t.stock_code ASC
       LIMIT ? OFFSET ?`,
      [...params, String(pageSize), String(offset)]
    )

    const formatted = data.map(row => ({
      ...row,
      trade_date: formatDate(row.trade_date),
      run_time: formatDateTime(row.run_time),
      open_pnl_pct: row.open_pnl_pct != null ? Number(row.open_pnl_pct) : null,
      change_pct: row.change_pct != null ? Number(row.change_pct) : null,
      turnover_rate: row.turnover_rate != null ? Number(row.turnover_rate) : null,
    }))

    return jsonResponse({ total, page, pageSize, data: formatted })
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

// ====== 连扳潜伏 ======

const LIANBAN_TABLE = 'dwd_mkt_lb_signal_d'

export async function handleLianbanDates() {
  try {
    const [rows] = await queryWithRetry(
      `SELECT DISTINCT trade_date FROM \`${LIANBAN_TABLE}\` ORDER BY trade_date DESC`
    )
    return jsonResponse(rows.map(r => formatDate(r.trade_date)))
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

export async function handleLianbanStocks(req) {
  try {
    const url = new URL(req.url)
    const page = Math.max(1, parseInt(url.searchParams.get('page')) || 1)
    const pageSize = Math.min(200, Math.max(1, parseInt(url.searchParams.get('pageSize')) || 100))
    const date = url.searchParams.get('date') || ''
    const boardType = url.searchParams.get('boardType') || ''
    const keyword = url.searchParams.get('keyword') || ''

    const conditions = []
    const params = []

    if (date) { conditions.push('t.trade_date = ?'); params.push(date) }
    if (boardType) { conditions.push('t.board_type = ?'); params.push(boardType) }
    if (keyword) { conditions.push('(t.stock_code LIKE ? OR t.stock_name LIKE ?)'); params.push(`%${keyword}%`, `%${keyword}%`) }

    const where = conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : ''

    const [countRows] = await queryWithRetry(
      `SELECT COUNT(*) as total FROM \`${LIANBAN_TABLE}\` t ${where}`, params
    )
    const total = countRows[0].total

    const offset = (page - 1) * pageSize
    const [data] = await queryWithRetry(
      `SELECT t.id, t.trade_date, t.stock_code, t.stock_name, t.board_type,
              t.limit_up_days, t.limit_up_stat, t.change_pct,
              t.first_seal_time, t.last_seal_time, t.seal_fund_amt,
              t.float_mkt_cap_amt, t.total_mkt_cap_amt,
              t.industry_sw, t.industry_zjh, t.concept_sectors, t.is_yizi
       FROM \`${LIANBAN_TABLE}\` t
       ${where}
       ORDER BY t.trade_date DESC, t.limit_up_days DESC, t.stock_code ASC
       LIMIT ? OFFSET ?`,
      [...params, String(pageSize), String(offset)]
    )

    const formatted = data.map(row => ({
      ...row,
      trade_date: formatDate(row.trade_date),
      first_seal_time: row.first_seal_time ? String(row.first_seal_time).slice(0, 8) : null,
      last_seal_time: row.last_seal_time ? String(row.last_seal_time).slice(0, 8) : null,
    }))

    return jsonResponse({ total, page, pageSize, data: formatted })
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

// ====== 活跃炸板 ======

const ZB_TABLE = 'dwd_mkt_zb_signal_d'

export async function handleZbDates() {
  try {
    const [rows] = await queryWithRetry(
      `SELECT DISTINCT trade_date FROM \`${ZB_TABLE}\` ORDER BY trade_date DESC`
    )
    return jsonResponse(rows.map(r => formatDate(r.trade_date)))
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

export async function handleZbStocks(req) {
  try {
    const url = new URL(req.url)
    const page = Math.max(1, parseInt(url.searchParams.get('page')) || 1)
    const pageSize = Math.min(200, Math.max(1, parseInt(url.searchParams.get('pageSize')) || 100))
    const date = url.searchParams.get('date') || ''
    const boardType = url.searchParams.get('boardType') || ''
    const keyword = url.searchParams.get('keyword') || ''

    const conditions = []
    const params = []

    if (date) { conditions.push('t.trade_date = ?'); params.push(date) }
    if (boardType) { conditions.push('t.board_type = ?'); params.push(boardType) }
    if (keyword) { conditions.push('(t.stock_code LIKE ? OR t.stock_name LIKE ?)'); params.push(`%${keyword}%`, `%${keyword}%`) }

    const where = conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : ''

    const [countRows] = await queryWithRetry(
      `SELECT COUNT(*) as total FROM \`${ZB_TABLE}\` t ${where}`, params
    )
    const total = countRows[0].total

    const offset = (page - 1) * pageSize
    const [data] = await queryWithRetry(
      `SELECT t.id, t.trade_date, t.stock_code, t.stock_name, t.board_type,
              t.limit_pct, t.last_price, t.limit_up_price, t.change_pct,
              t.turnover_rate, t.turnover_amt, t.limit_up_stat, t.first_seal_time,
              t.open_board_cnt, t.limit_up_cnt_20d,
              t.float_mkt_cap_amt, t.total_mkt_cap_amt,
              t.industry_sw, t.industry_zjh, t.concept_sectors
       FROM \`${ZB_TABLE}\` t
       ${where}
       ORDER BY t.trade_date DESC, t.open_board_cnt DESC, t.stock_code ASC
       LIMIT ? OFFSET ?`,
      [...params, String(pageSize), String(offset)]
    )

    const formatted = data.map(row => ({
      ...row,
      trade_date: formatDate(row.trade_date),
      change_pct: row.change_pct != null ? Number(row.change_pct) : null,
      turnover_rate: row.turnover_rate != null ? Number(row.turnover_rate) : null,
      limit_pct: row.limit_pct != null ? Number(row.limit_pct) : null,
    }))

    return jsonResponse({ total, page, pageSize, data: formatted })
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

// ====== 510 下影线交叉均线 ======

const LOWER_SHADOW_TABLE = 'dwd_mkt_lower_shadow_cross_ma_d'

export async function handleLowerShadowDates() {
  try {
    const [rows] = await queryWithRetry(
      `SELECT DISTINCT trade_date FROM \`${LOWER_SHADOW_TABLE}\` ORDER BY trade_date DESC`
    )
    return jsonResponse(rows.map(r => formatDate(r.trade_date)))
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

export async function handleLowerShadowStocks(req) {
  try {
    const url = new URL(req.url)
    const page = Math.max(1, parseInt(url.searchParams.get('page')) || 1)
    const pageSize = Math.min(200, Math.max(1, parseInt(url.searchParams.get('pageSize')) || 100))
    const date = url.searchParams.get('date') || ''
    const boardType = url.searchParams.get('boardType') || ''
    const keyword = url.searchParams.get('keyword') || ''

    const conditions = []
    const params = []

    if (date) { conditions.push('t.trade_date = ?'); params.push(date) }
    if (boardType) { conditions.push('t.board_type = ?'); params.push(boardType) }
    if (keyword) { conditions.push('(t.stock_code LIKE ? OR t.stock_name LIKE ?)'); params.push(`%${keyword}%`, `%${keyword}%`) }

    const where = conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : ''

    const [countRows] = await queryWithRetry(
      `SELECT COUNT(*) as total FROM \`${LOWER_SHADOW_TABLE}\` t ${where}`, params
    )
    const total = countRows[0].total

    const offset = (page - 1) * pageSize
    const [data] = await queryWithRetry(
      `SELECT t.id, t.trade_date, t.stock_code, t.stock_name, t.board_type,
              t.prev_close, t.open_price, t.high_price, t.low_price, t.close_price,
              t.lower_shadow, t.ma5, t.ma10, t.cross_price,
              t.break_ma5_pct, t.break_ma10_pct, t.change_pct, t.zt_cnt,
              t.industry_sw, t.concept_sectors
       FROM \`${LOWER_SHADOW_TABLE}\` t
       ${where}
       ORDER BY t.trade_date DESC, t.stock_code ASC
       LIMIT ? OFFSET ?`,
      [...params, String(pageSize), String(offset)]
    )

    const formatted = data.map(row => ({
      ...row,
      trade_date: formatDate(row.trade_date),
      change_pct: row.change_pct != null ? Number(row.change_pct) : null,
      break_ma5_pct: row.break_ma5_pct != null ? Number(row.break_ma5_pct) : null,
      break_ma10_pct: row.break_ma10_pct != null ? Number(row.break_ma10_pct) : null,
    }))

    return jsonResponse({ total, page, pageSize, data: formatted })
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

// ====== 板块RPS ======

const SECTOR_RPS_TABLE = 'dwd_mkt_index_rps_d'

export async function handleSectorRpsDates() {
  try {
    const [rows] = await queryWithRetry(
      `SELECT DISTINCT trade_date FROM \`${SECTOR_RPS_TABLE}\` ORDER BY trade_date DESC`
    )
    return jsonResponse(rows.map(r => formatDate(r.trade_date)))
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

export async function handleSectorRpsStocks(req) {
  try {
    const url = new URL(req.url)
    const page = Math.max(1, parseInt(url.searchParams.get('page')) || 1)
    const pageSize = Math.min(200, Math.max(1, parseInt(url.searchParams.get('pageSize')) || 100))
    const date = url.searchParams.get('date') || ''
    const exchange = url.searchParams.get('exchange') || ''
    const keyword = url.searchParams.get('keyword') || ''
    const sortField = url.searchParams.get('sortField') || ''
    const sortOrder = url.searchParams.get('sortOrder') === 'ascend' ? 'ASC' : url.searchParams.get('sortOrder') === 'descend' ? 'DESC' : ''

    const conditions = []
    const params = []

    if (date) { conditions.push('t.trade_date = ?'); params.push(date) }
    if (exchange) { conditions.push('t.exchange = ?'); params.push(exchange) }
    if (keyword) { conditions.push('(t.index_code LIKE ? OR t.index_name LIKE ?)'); params.push(`%${keyword}%`, `%${keyword}%`) }

    const where = conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : ''

    // 排序字段白名单，避免 SQL 注入
    const SECTOR_RPS_SORTABLE = new Set([
      'trade_date', 'is_triple_red', 'amount', 'close_price', 'red_cnt', 'volume',
      'rps_5d', 'rps_10d', 'rps_15d', 'rps_20d', 'rps_50d',
      'rank_5d', 'rank_10d', 'rank_15d', 'rank_20d', 'rank_50d',
    ])
    const orderBy = (sortField && sortOrder && SECTOR_RPS_SORTABLE.has(sortField))
      ? `ORDER BY t.${sortField} ${sortOrder}, t.trade_date DESC, t.index_code ASC`
      : 'ORDER BY t.trade_date DESC, t.rps_50d DESC, t.index_code ASC'

    const [countRows] = await queryWithRetry(
      `SELECT COUNT(*) as total FROM \`${SECTOR_RPS_TABLE}\` t ${where}`, params
    )
    const total = countRows[0].total

    const offset = (page - 1) * pageSize
    const [data] = await queryWithRetry(
      `SELECT t.id, t.trade_date, t.index_code, t.index_name, t.exchange,
              t.close_price, t.volume, t.amount,
              t.rps_5d, t.rps_10d, t.rps_15d, t.rps_20d, t.rps_50d,
              t.rank_5d, t.rank_10d, t.rank_15d, t.rank_20d, t.rank_50d,
              t.red_cnt, t.is_triple_red
       FROM \`${SECTOR_RPS_TABLE}\` t
       ${where}
       ${orderBy}
       LIMIT ? OFFSET ?`,
      [...params, String(pageSize), String(offset)]
    )

    const formatted = data.map(row => ({
      ...row,
      trade_date: formatDate(row.trade_date),
      close_price: row.close_price != null ? Number(row.close_price) : null,
      rps_5d: row.rps_5d != null ? Number(row.rps_5d) : null,
      rps_10d: row.rps_10d != null ? Number(row.rps_10d) : null,
      rps_15d: row.rps_15d != null ? Number(row.rps_15d) : null,
      rps_20d: row.rps_20d != null ? Number(row.rps_20d) : null,
      rps_50d: row.rps_50d != null ? Number(row.rps_50d) : null,
      amount: row.amount != null ? Number(row.amount) : null,
      volume: row.volume != null ? Number(row.volume) : null,
    }))

    return jsonResponse({ total, page, pageSize, data: formatted })
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

// ====== 个股RPS ======

const STOCK_RPS_TABLE = 'dwd_mkt_stock_rps_d'
// RPS 表本身没有股票名称，从板块映射表取（同一代码名称唯一）
const STOCK_NAME_SUBQUERY =
  '(SELECT stock_code, MIN(stock_name) AS stock_name FROM `marry_stock_sector_2639` GROUP BY stock_code)'
const STOCK_RPS_COLUMNS = `t.trade_date, t.stock_code, t.close_price,
  t.rps_5d, t.rps_10d, t.rps_20d, t.rps_50d, t.rps_120d, t.rps_250d,
  t.is_red_5d, t.is_red_10d, t.is_red_20d, t.is_red_50d, t.is_red_120d, t.is_red_250d,
  t.red_cnt, t.is_triple_red`

export async function handleStockRpsDates() {
  try {
    const [rows] = await queryWithRetry(
      `SELECT DISTINCT trade_date FROM \`${STOCK_RPS_TABLE}\` ORDER BY trade_date DESC`
    )
    return jsonResponse(rows.map(r => formatDate(r.trade_date)))
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

export async function handleStockRpsStocks(req) {
  try {
    const url = new URL(req.url)
    const page = Math.max(1, parseInt(url.searchParams.get('page')) || 1)
    const pageSize = Math.min(200, Math.max(1, parseInt(url.searchParams.get('pageSize')) || 100))
    const date = url.searchParams.get('date') || ''
    const keyword = url.searchParams.get('keyword') || ''

    const conditions = []
    const params = []

    if (date) { conditions.push('t.trade_date = ?'); params.push(date) }
    if (keyword) {
      conditions.push(`(CONVERT(t.stock_code USING utf8mb4) COLLATE utf8mb4_general_ci LIKE ?
        OR CONVERT(nm.stock_name USING utf8mb4) COLLATE utf8mb4_general_ci LIKE ?)`)
      params.push(`%${keyword}%`, `%${keyword}%`)
    }

    const where = conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : ''
    const countJoin = keyword ? `LEFT JOIN ${STOCK_NAME_SUBQUERY} nm ON nm.stock_code = t.stock_code` : ''

    const [countRows] = await queryWithRetry(
      `SELECT COUNT(*) as total FROM \`${STOCK_RPS_TABLE}\` t ${countJoin} ${where}`, params
    )
    const total = countRows[0].total

    const offset = (page - 1) * pageSize
    // 无关键词时先按索引排序取一页，再关联名称，避免对 380 万行整体排序
    const dataSql = keyword
      ? `SELECT ${STOCK_RPS_COLUMNS}, nm.stock_name
         FROM \`${STOCK_RPS_TABLE}\` t
         LEFT JOIN ${STOCK_NAME_SUBQUERY} nm ON nm.stock_code = t.stock_code
         ${where}
         ORDER BY t.trade_date DESC, t.rps_50d DESC, t.stock_code ASC
         LIMIT ? OFFSET ?`
      : `SELECT d.*, nm.stock_name
         FROM (
           SELECT ${STOCK_RPS_COLUMNS}
           FROM \`${STOCK_RPS_TABLE}\` t
           ${where}
           ORDER BY t.trade_date DESC, t.rps_50d DESC, t.stock_code ASC
           LIMIT ? OFFSET ?
         ) d
         LEFT JOIN ${STOCK_NAME_SUBQUERY} nm ON nm.stock_code = d.stock_code
         ORDER BY d.trade_date DESC, d.rps_50d DESC, d.stock_code ASC`

    const [data] = await queryWithRetry(dataSql, [...params, String(pageSize), String(offset)])

    const formatted = data.map(row => ({
      ...row,
      trade_date: formatDate(row.trade_date),
      close_price: row.close_price != null ? Number(row.close_price) : null,
      rps_5d: row.rps_5d != null ? Number(row.rps_5d) : null,
      rps_10d: row.rps_10d != null ? Number(row.rps_10d) : null,
      rps_20d: row.rps_20d != null ? Number(row.rps_20d) : null,
      rps_50d: row.rps_50d != null ? Number(row.rps_50d) : null,
      rps_120d: row.rps_120d != null ? Number(row.rps_120d) : null,
      rps_250d: row.rps_250d != null ? Number(row.rps_250d) : null,
      is_red_5d: row.is_red_5d != null ? Number(row.is_red_5d) : null,
      is_red_10d: row.is_red_10d != null ? Number(row.is_red_10d) : null,
      is_red_20d: row.is_red_20d != null ? Number(row.is_red_20d) : null,
      is_red_50d: row.is_red_50d != null ? Number(row.is_red_50d) : null,
      is_red_120d: row.is_red_120d != null ? Number(row.is_red_120d) : null,
      is_red_250d: row.is_red_250d != null ? Number(row.is_red_250d) : null,
      red_cnt: row.red_cnt != null ? Number(row.red_cnt) : null,
      is_triple_red: row.is_triple_red != null ? Number(row.is_triple_red) : null,
    }))

    return jsonResponse({ total, page, pageSize, data: formatted })
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

// ====== 利润断层 ======

const PROFIT_GAP_TABLE = 'ads_sig_net_profit_gap_daily'

export async function handleProfitGapDates() {
  try {
    const [rows] = await queryWithRetry(
      `SELECT DISTINCT trade_date FROM \`${PROFIT_GAP_TABLE}\` ORDER BY trade_date DESC`
    )
    return jsonResponse(rows.map(r => formatDate(r.trade_date)))
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

// 次数小表：仅出现 >= 2 次的股票，按次数降序
export async function handleProfitGapCounts() {
  try {
    const [rows] = await queryWithRetry(
      `SELECT code, MAX(name) AS name, COUNT(*) AS cnt
       FROM \`${PROFIT_GAP_TABLE}\`
       GROUP BY code
       HAVING COUNT(*) >= 2
       ORDER BY cnt DESC, code ASC`
    )
    return jsonResponse(rows.map(r => ({ code: r.code, name: r.name, cnt: Number(r.cnt) })))
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

// 明细表：按交易日倒序
export async function handleProfitGapStocks(req) {
  try {
    const url = new URL(req.url)
    const page = Math.max(1, parseInt(url.searchParams.get('page')) || 1)
    const pageSize = Math.min(200, Math.max(1, parseInt(url.searchParams.get('pageSize')) || 100))
    const date = url.searchParams.get('date') || ''
    const keyword = url.searchParams.get('keyword') || ''

    const conditions = []
    const params = []

    if (date) { conditions.push('t.trade_date = ?'); params.push(date) }
    if (keyword) { conditions.push('(t.code LIKE ? OR t.name LIKE ?)'); params.push(`%${keyword}%`, `%${keyword}%`) }

    const where = conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : ''

    const [countRows] = await queryWithRetry(
      `SELECT COUNT(*) as total FROM \`${PROFIT_GAP_TABLE}\` t ${where}`, params
    )
    const total = countRows[0].total

    const offset = (page - 1) * pageSize
    const [data] = await queryWithRetry(
      `SELECT t.id, t.trade_date, t.code, t.name, t.exchange,
              t.has_today_announcement, t.has_prev_day_announcement,
              t.open_price, t.prev_close, t.open_jump_pct
       FROM \`${PROFIT_GAP_TABLE}\` t
       ${where}
       ORDER BY t.trade_date DESC, t.code ASC
       LIMIT ? OFFSET ?`,
      [...params, String(pageSize), String(offset)]
    )

    const formatted = data.map(row => ({
      ...row,
      trade_date: formatDate(row.trade_date),
    }))

    return jsonResponse({ total, page, pageSize, data: formatted })
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

// ====== 利润断层突破 ======

const PROFIT_GAP_BREAK_TABLE = 'ads_sig_net_profit_gap_break_daily'
const PROFIT_GAP_BREAK_COMBINED = '信号日比+历史比'

export async function handleProfitGapBreakDates() {
  try {
    const [rows] = await queryWithRetry(
      `SELECT DISTINCT trade_date FROM \`${PROFIT_GAP_BREAK_TABLE}\` ORDER BY trade_date DESC`
    )
    return jsonResponse(rows.map(r => formatDate(r.trade_date)))
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

export async function handleProfitGapBreakPriceTimes() {
  try {
    const [rows] = await queryWithRetry(
      `SELECT DISTINCT DATE_FORMAT(current_price_time, '%H:%i') AS t FROM \`${PROFIT_GAP_BREAK_TABLE}\`
       WHERE current_price_time IS NOT NULL ORDER BY t DESC`
    )
    return jsonResponse(rows.map(r => r.t))
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

export async function handleProfitGapBreakStocks(req) {
  try {
    const url = new URL(req.url)
    const page = Math.max(1, parseInt(url.searchParams.get('page')) || 1)
    const pageSize = Math.min(200, Math.max(1, parseInt(url.searchParams.get('pageSize')) || 100))
    const date = url.searchParams.get('date') || ''
    const year = url.searchParams.get('year') || ''
    const priceTime = url.searchParams.get('priceTime') || ''
    const keyword = url.searchParams.get('keyword') || ''
    const compareSource = url.searchParams.get('compareSource') || ''

    const conditions = []
    const params = []

    if (date) { conditions.push('t.trade_date = ?'); params.push(date) }
    if (year) { conditions.push('YEAR(t.trade_date) = ?'); params.push(year) }
    if (priceTime) { conditions.push("DATE_FORMAT(t.current_price_time, '%H:%i') = ?"); params.push(priceTime) }
    if (keyword) { conditions.push('(t.code LIKE ? OR t.name LIKE ?)'); params.push(`%${keyword}%`, `%${keyword}%`) }
    if (compareSource === PROFIT_GAP_BREAK_COMBINED) {
      conditions.push('t.compare_source IN (?, ?)')
      params.push('信号日比', '历史比')
    } else if (compareSource) { conditions.push('t.compare_source = ?'); params.push(compareSource) }

    const where = conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : ''

    const [countRows] = await queryWithRetry(
      `SELECT COUNT(*) as total FROM \`${PROFIT_GAP_BREAK_TABLE}\` t ${where}`, params
    )
    const total = countRows[0].total

    const offset = (page - 1) * pageSize
    const [data] = await queryWithRetry(
      `SELECT t.id, t.trade_date, t.code, t.secid, t.compare_source, t.name, t.exchange,
              t.has_today_announcement, t.has_prev_day_announcement,
              t.open_price, t.prev_close, t.open_jump_pct,
              t.trade_date_high_price, t.history_high_price,
              t.current_price, t.current_low_price, t.current_price_time,
              t.exceed_amount
       FROM \`${PROFIT_GAP_BREAK_TABLE}\` t
       ${where}
       ORDER BY t.current_price_time DESC, t.code ASC
       LIMIT ? OFFSET ?`,
      [...params, String(pageSize), String(offset)]
    )

    const formatted = data.map(row => ({
      ...row,
      trade_date: formatDate(row.trade_date),
    }))

    return jsonResponse({ total, page, pageSize, data: formatted })
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

// ====== 月线反转 ======

const YXFZ_TABLE = 'ads_mkt_yxfz_signal_d'

export async function handleYxfzDates() {
  try {
    const [rows] = await queryWithRetry(
      `SELECT DISTINCT trade_date FROM \`${YXFZ_TABLE}\` ORDER BY trade_date DESC`
    )
    return jsonResponse(rows.map(r => formatDate(r.trade_date)))
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

export async function handleYxfzSources() {
  try {
    const [rows] = await queryWithRetry(
      `SELECT source_name, COUNT(*) AS cnt FROM \`${YXFZ_TABLE}\` GROUP BY source_name ORDER BY cnt DESC`
    )
    return jsonResponse(rows.map(r => ({ name: r.source_name, count: Number(r.cnt) })))
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

export async function handleYxfzStocks(req) {
  try {
    const url = new URL(req.url)
    const page = Math.max(1, parseInt(url.searchParams.get('page')) || 1)
    const pageSize = Math.min(200, Math.max(1, parseInt(url.searchParams.get('pageSize')) || 100))
    const date = url.searchParams.get('date') || ''
    const keyword = url.searchParams.get('keyword') || ''
    const sourceName = url.searchParams.get('sourceName') || ''

    const conditions = []
    const params = []

    if (date) { conditions.push('t.trade_date = ?'); params.push(date) }
    if (keyword) { conditions.push('(t.stock_code LIKE ? OR t.stock_name LIKE ?)'); params.push(`%${keyword}%`, `%${keyword}%`) }
    if (sourceName) { conditions.push('t.source_name = ?'); params.push(sourceName) }

    const where = conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : ''

    const [countRows] = await queryWithRetry(
      `SELECT COUNT(*) as total FROM \`${YXFZ_TABLE}\` t ${where}`,
      params
    )
    const total = countRows[0].total

    const offset = (page - 1) * pageSize
    const [data] = await queryWithRetry(
      `SELECT t.id, t.trade_date, t.stock_code, t.stock_name, t.exchange, t.close_price,
              t.rps50, t.rps120, t.fyx1, t.fyx2, t.fyx3, t.fyx4, t.fyx5, t.fyx6, t.fyx7,
              t.yxfz, t.is_first_in_15d, t.first_signal_date, t.signal_type, t.source_name
       FROM \`${YXFZ_TABLE}\` t
       ${where}
       ORDER BY t.trade_date DESC, t.stock_code ASC
       LIMIT ? OFFSET ?`,
      [...params, String(pageSize), String(offset)]
    )

    const formatted = data.map(row => {
      const out = {
        ...row,
        trade_date: formatDate(row.trade_date),
        first_signal_date: formatDate(row.first_signal_date),
        close_price: row.close_price != null ? Number(row.close_price) : null,
        rps50: row.rps50 != null ? Number(row.rps50) : null,
        rps120: row.rps120 != null ? Number(row.rps120) : null,
        yxfz: Number(row.yxfz) === 1,
        is_first_in_15d: Number(row.is_first_in_15d) === 1,
      }
      for (let i = 1; i <= 7; i++) out[`fyx${i}`] = Number(row[`fyx${i}`]) === 1
      return out
    })

    return jsonResponse({ data: formatted, total, page, pageSize })
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

// ====== 一字 ======

const ONE_WORD_BOARD_TABLE = 'dwd_mkt_one_word_board_d'

export async function handleOneWordBoardDates() {
  try {
    const [rows] = await queryWithRetry(
      `SELECT DISTINCT trade_date FROM \`${ONE_WORD_BOARD_TABLE}\` ORDER BY trade_date DESC`
    )
    return jsonResponse(rows.map(r => formatDate(r.trade_date)))
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

export async function handleOneWordBoardStocks(req) {
  try {
    const url = new URL(req.url)
    const page = Math.max(1, parseInt(url.searchParams.get('page')) || 1)
    const pageSize = Math.min(200, Math.max(1, parseInt(url.searchParams.get('pageSize')) || 100))
    const date = url.searchParams.get('date') || ''
    const boardType = url.searchParams.get('boardType') || ''
    const keyword = url.searchParams.get('keyword') || ''

    const conditions = []
    const params = []

    if (date) { conditions.push('t.trade_date = ?'); params.push(date) }
    if (boardType) { conditions.push('t.board_type = ?'); params.push(boardType) }
    if (keyword) { conditions.push('(t.stock_code LIKE ? OR t.stock_name LIKE ?)'); params.push(`%${keyword}%`, `%${keyword}%`) }

    const where = conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : ''

    const [countRows] = await queryWithRetry(
      `SELECT COUNT(*) as total FROM \`${ONE_WORD_BOARD_TABLE}\` t ${where}`,
      params
    )
    const total = countRows[0].total

    const offset = (page - 1) * pageSize
    const [data] = await queryWithRetry(
      `SELECT t.id, t.trade_date, t.stock_code, t.stock_name, t.exchange, t.board_type,
              t.limit_pct, t.industry_name, t.prev_close_price, t.open_price, t.high_price,
              t.low_price, t.close_price, t.limit_up_price, t.change_pct,
              t.limit_up_days, t.limit_up_stat, t.first_seal_time, t.last_seal_time,
              t.break_cnt, t.trade_amt, t.turnover_rate, t.seal_fund_amt,
              t.float_mkt_cap_amt, t.total_mkt_cap_amt
       FROM \`${ONE_WORD_BOARD_TABLE}\` t
       ${where}
       ORDER BY t.trade_date DESC, t.limit_up_days DESC, t.stock_code ASC
       LIMIT ? OFFSET ?`,
      [...params, String(pageSize), String(offset)]
    )

    const formatted = data.map(row => ({
      ...row,
      trade_date: formatDate(row.trade_date),
      first_seal_time: row.first_seal_time ? String(row.first_seal_time).slice(0, 8) : null,
      last_seal_time: row.last_seal_time ? String(row.last_seal_time).slice(0, 8) : null,
      limit_pct: row.limit_pct != null ? Number(row.limit_pct) : null,
      prev_close_price: row.prev_close_price != null ? Number(row.prev_close_price) : null,
      open_price: row.open_price != null ? Number(row.open_price) : null,
      high_price: row.high_price != null ? Number(row.high_price) : null,
      low_price: row.low_price != null ? Number(row.low_price) : null,
      close_price: row.close_price != null ? Number(row.close_price) : null,
      limit_up_price: row.limit_up_price != null ? Number(row.limit_up_price) : null,
      change_pct: row.change_pct != null ? Number(row.change_pct) : null,
      turnover_rate: row.turnover_rate != null ? Number(row.turnover_rate) : null,
    }))

    return jsonResponse({ total, page, pageSize, data: formatted })
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

// ====== 中期指数 ======

const MIDTERM_INDEX_TABLE = 'dwd_mkt_midterm_index_signal_w'

export async function handleMidTermIndexData(req) {
  try {
    const url = new URL(req.url)
    const weeks = Math.max(0, parseInt(url.searchParams.get('weeks')) || 0)

    let where = ''
    const params = []
    if (weeks > 0) {
      where = `WHERE week_date >= (
        SELECT week_date FROM (
          SELECT DISTINCT week_date FROM \`${MIDTERM_INDEX_TABLE}\`
          ORDER BY week_date DESC LIMIT 1 OFFSET ?
        ) t
      )`
      params.push(String(weeks - 1))
    }

    const [data] = await queryWithRetry(
      `SELECT id, week_date, index_code, index_name, close_price,
              hhv_4w, llv_4w, is_buy_signal, is_end_signal
       FROM \`${MIDTERM_INDEX_TABLE}\`
       ${where}
       ORDER BY week_date DESC, index_code ASC`,
      params
    )

    const formatted = data.map(row => ({
      ...row,
      week_date: formatDate(row.week_date),
      close_price: row.close_price != null ? Number(row.close_price) : null,
      hhv_4w: row.hhv_4w != null ? Number(row.hhv_4w) : null,
      llv_4w: row.llv_4w != null ? Number(row.llv_4w) : null,
      is_buy_signal: Number(row.is_buy_signal) === 1,
      is_end_signal: Number(row.is_end_signal) === 1,
    }))

    return jsonResponse({ data: formatted })
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

// ====== 周末投票 ======

const WEEKEND_VOTE_TABLE = 'ads_mkt_weekend_vote_d'

export async function handleWeekendVoteData() {
  try {
    const [data] = await queryWithRetry(
      `SELECT vote_date, bull_pct, bear_pct, flat_pct,
              sz_comp_index, long_short_diff, vote_count
       FROM \`${WEEKEND_VOTE_TABLE}\`
       ORDER BY vote_date DESC`
    )

    const formatted = data.map(row => ({
      vote_date: formatDate(row.vote_date),
      bull_pct: row.bull_pct != null ? Number(row.bull_pct) : null,
      bear_pct: row.bear_pct != null ? Number(row.bear_pct) : null,
      flat_pct: row.flat_pct != null ? Number(row.flat_pct) : null,
      sz_comp_index: row.sz_comp_index != null ? Number(row.sz_comp_index) : null,
      long_short_diff: row.long_short_diff != null ? Number(row.long_short_diff) : null,
      vote_count: row.vote_count != null ? Number(row.vote_count) : null,
    }))

    return jsonResponse(formatted)
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

// ====== 20冰点活跃 ======

const TWENTY_CM_TABLE = 'dwd_sig_20cm_di'

export async function handleTwentyCmDates() {
  try {
    const [rows] = await queryWithRetry(
      `SELECT DISTINCT trade_date FROM \`${TWENTY_CM_TABLE}\` ORDER BY trade_date DESC`
    )
    return jsonResponse(rows.map(r => formatDate(r.trade_date)))
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

export async function handleTwentyCmStocks(req) {
  try {
    const url = new URL(req.url)
    const page = Math.max(1, parseInt(url.searchParams.get('page')) || 1)
    const pageSize = Math.min(200, Math.max(1, parseInt(url.searchParams.get('pageSize')) || 100))
    const date = url.searchParams.get('date') || ''
    const keyword = url.searchParams.get('keyword') || ''

    const conditions = []
    const params = []

    if (date) { conditions.push('t.trade_date = ?'); params.push(date) }
    if (keyword) { conditions.push('(t.stock_code LIKE ? OR t.stock_name LIKE ?)'); params.push(`%${keyword}%`, `%${keyword}%`) }

    const where = conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : ''

    const [countRows] = await queryWithRetry(
      `SELECT COUNT(*) as total FROM \`${TWENTY_CM_TABLE}\` t ${where}`, params
    )
    const total = countRows[0].total

    const offset = (page - 1) * pageSize
    const [data] = await queryWithRetry(
      `SELECT t.id, t.trade_date, t.stock_code, t.stock_name
       FROM \`${TWENTY_CM_TABLE}\` t
       ${where}
       ORDER BY t.trade_date DESC, t.stock_code ASC
       LIMIT ? OFFSET ?`,
      [...params, String(pageSize), String(offset)]
    )

    const formatted = data.map(row => ({
      ...row,
      trade_date: formatDate(row.trade_date),
    }))

    return jsonResponse({ total, page, pageSize, data: formatted })
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

export async function handleSentimentAfterHours() {
  try {
    const [data] = await queryWithRetry(
      `SELECT t.id, t.trade_date, t.snap_time, t.up_cnt, t.down_cnt, t.flat_cnt, t.total_cnt,
              t.limit_up_cnt, t.limit_down_cnt, t.limit_level,
              t.max_board_cnt, t.board_level, t.avg_chg_pct, t.median_chg_pct
       FROM dws_mkt_sentiment_d t
       INNER JOIN (
         SELECT DATE(snap_time) as d, MAX(snap_time) as max_snap
         FROM dws_mkt_sentiment_d
         WHERE snap_time IS NOT NULL
         GROUP BY DATE(snap_time)
       ) m ON t.snap_time = m.max_snap
       ORDER BY t.snap_time DESC`
    )
    const formatted = data.map(row => ({
      ...row,
      trade_date: formatDate(row.trade_date),
      snap_time: formatDate(row.snap_time) || formatDate(row.trade_date),
      avg_chg_pct: row.avg_chg_pct != null ? Number(row.avg_chg_pct).toFixed(2) : null,
      median_chg_pct: row.median_chg_pct != null ? Number(row.median_chg_pct).toFixed(2) : null,
    }))
    return jsonResponse(formatted)
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}