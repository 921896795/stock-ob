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
    if (keyword) { conditions.push('(t.stock_code LIKE (? COLLATE utf8mb4_unicode_ci) OR t.stock_name LIKE (? COLLATE utf8mb4_unicode_ci))'); params.push(`%${keyword}%`, `%${keyword}%`) }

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


// 板块筛选：按代码前缀判定（688/689=科创板，300/301=创业板，其余=主板）
const BOARD_PREFIXES = {
  '主板': ['600', '601', '603', '605', '000', '001', '002', '003'],
  '创业板': ['300', '301'],
  '科创板': ['688', '689'],
}
function buildBoardCondition(boardsParam, col) {
  const boards = String(boardsParam || '').split(',').map(s => s.trim()).filter(Boolean)
  const clauses = []
  const ps = []
  boards.forEach(b => {
    const prefixes = BOARD_PREFIXES[b]
    if (!prefixes) return
    clauses.push(prefixes.map(() => `${col} LIKE ?`).join(' OR '))
    prefixes.forEach(p => ps.push(`${p}%`))
  })
  return clauses.length ? { sql: '(' + clauses.map(c => `(${c})`).join(' OR ') + ')', params: ps } : null
}

// ====== 近一年新高（CLOSE / HHV(HIGH, 250) > 0.9）======

const NEAR_YEAR_HIGH_TABLE = 'dwd_mkt_near_year_high_d'

export async function handleNearYearHighDates() {
  try {
    const [rows] = await queryWithRetry(
      `SELECT DISTINCT trade_date FROM \`${NEAR_YEAR_HIGH_TABLE}\` ORDER BY trade_date DESC`
    )
    return jsonResponse(rows.map(r => formatDate(r.trade_date)))
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

export async function handleNearYearHighStocks(req) {
  try {
    const url = new URL(req.url)
    const page = Math.max(1, parseInt(url.searchParams.get('page')) || 1)
    const pageSize = Math.min(200, Math.max(1, parseInt(url.searchParams.get('pageSize')) || 100))
    const date = url.searchParams.get('date') || ''
    const exchange = url.searchParams.get('exchange') || ''
    const keyword = url.searchParams.get('keyword') || ''
    const ratio = parseFloat(url.searchParams.get('ratio'))

    const conditions = []
    const params = []

    if (date) { conditions.push('t.trade_date = ?'); params.push(date) }
    if (exchange) { conditions.push('t.exchange = ?'); params.push(exchange) }
    if (keyword) { conditions.push('(t.stock_code LIKE (? COLLATE utf8mb4_unicode_ci) OR t.stock_name LIKE (? COLLATE utf8mb4_unicode_ci))'); params.push(`%${keyword}%`, `%${keyword}%`) }
    if (!Number.isNaN(ratio)) { conditions.push('t.close_hhv_ratio >= ?'); params.push(ratio) }

    const bc = buildBoardCondition(url.searchParams.get('boards'), 't.stock_code')
    if (bc) { conditions.push(bc.sql); params.push(...bc.params) }


    const where = conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : ''

    const [countRows] = await queryWithRetry(
      `SELECT COUNT(*) as total FROM \`${NEAR_YEAR_HIGH_TABLE}\` t ${where}`, params
    )
    const total = countRows[0].total

    const offset = (page - 1) * pageSize
    const [data] = await queryWithRetry(
      `SELECT t.id, t.trade_date, t.stock_code, t.stock_name, t.exchange,
              t.close_price, t.hhv_high_250d, t.close_hhv_ratio,
              t.source_type, t.source_name
       FROM \`${NEAR_YEAR_HIGH_TABLE}\` t
       ${where}
       ORDER BY t.trade_date DESC, t.close_hhv_ratio DESC, t.stock_code ASC
       LIMIT ? OFFSET ?`,
      [...params, String(pageSize), String(offset)]
    )

    const formatted = data.map(row => ({
      ...row,
      trade_date: formatDate(row.trade_date),
      close_price: row.close_price != null ? Number(row.close_price) : null,
      hhv_high_250d: row.hhv_high_250d != null ? Number(row.hhv_high_250d) : null,
      close_hhv_ratio: row.close_hhv_ratio != null ? Number(row.close_hhv_ratio) : null,
    }))

    return jsonResponse({ total, page, pageSize, data: formatted })
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

// ====== 口袋支点（盘中） ======

const POCKET_PIVOT_INTRADAY_TABLE = 'dwd_mkt_pocket_pivot_intraday_d'
const POCKET_PIVOT_SORTABLE = new Set(['pct_change'])

// ====== 蓝色钻石 ======

const BLUE_DIAMOND_TABLE = 'dwd_mkt_blue_diamond_d'

export async function handleBlueDiamondDates() {
  try {
    const [rows] = await queryWithRetry(
      `SELECT DISTINCT trade_date FROM \`${BLUE_DIAMOND_TABLE}\` ORDER BY trade_date DESC`
    )
    return jsonResponse(rows.map(r => formatDate(r.trade_date)))
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

export async function handleBlueDiamondStocks(req) {
  try {
    const url = new URL(req.url)
    const page = Math.max(1, parseInt(url.searchParams.get('page')) || 1)
    const pageSize = Math.min(200, Math.max(1, parseInt(url.searchParams.get('pageSize')) || 100))
    const date = url.searchParams.get('date') || ''
    const keyword = url.searchParams.get('keyword') || ''

    const conditions = []
    const params = []

    if (date) { conditions.push('t.trade_date = ?'); params.push(date) }
    if (keyword) { conditions.push('(t.stock_code LIKE (? COLLATE utf8mb4_unicode_ci) OR t.stock_name LIKE (? COLLATE utf8mb4_unicode_ci))'); params.push(`%${keyword}%`, `%${keyword}%`) }

    const bc = buildBoardCondition(url.searchParams.get('boards'), 't.stock_code')
    if (bc) { conditions.push(bc.sql); params.push(...bc.params) }

    const where = conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : ''

    const [countRows] = await queryWithRetry(
      `SELECT COUNT(*) as total FROM \`${BLUE_DIAMOND_TABLE}\` t ${where}`, params
    )
    const total = countRows[0].total

    const offset = (page - 1) * pageSize
    const [data] = await queryWithRetry(
      `SELECT t.id, t.trade_date, t.stock_code, t.stock_name, t.source_type, t.close_price,
              t.rps_20d, t.rps_50d, t.turnover_pct,
              t.pool_report_quarter, t.updated_at
       FROM \`${BLUE_DIAMOND_TABLE}\` t
       ${where}
       ORDER BY t.trade_date DESC, t.stock_code ASC
       LIMIT ? OFFSET ?`,
      [...params, String(pageSize), String(offset)]
    )

    return jsonResponse({
      total, page, pageSize,
      data: data.map(row => ({
        ...row,
        trade_date: formatDate(row.trade_date),
        close_price: row.close_price != null ? Number(row.close_price) : null,
        rps_20d: row.rps_20d != null ? Number(row.rps_20d) : null,
        rps_50d: row.rps_50d != null ? Number(row.rps_50d) : null,
        turnover_pct: row.turnover_pct != null ? Number(row.turnover_pct) : null,
        updated_at: formatDateTime(row.updated_at),
      })),
    })
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

// ====== 北向&基金 ======
const NORTH_FUND_TABLE = 'ads_mkt_fund_north_pick_q'

export async function handleNorthFundDates() {
  try {
    const [rows] = await queryWithRetry(
      `SELECT DISTINCT north_snapshot_date AS trade_date FROM \`${NORTH_FUND_TABLE}\` WHERE north_snapshot_date IS NOT NULL ORDER BY trade_date DESC`
    )
    return jsonResponse(rows.map(r => formatDate(r.trade_date)))
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

export async function handleNorthFundStocks(req) {
  try {
    const url = new URL(req.url)
    const page = Math.max(1, parseInt(url.searchParams.get('page')) || 1)
    const pageSize = Math.min(200, Math.max(1, parseInt(url.searchParams.get('pageSize')) || 100))
    const date = url.searchParams.get('date') || ''
    const keyword = url.searchParams.get('keyword') || ''

    const conditions = []
    const params = []

    if (date) { conditions.push('t.north_snapshot_date = ?'); params.push(date) }
    if (keyword) { conditions.push('(t.stock_code LIKE (? COLLATE utf8mb4_unicode_ci) OR t.stock_name LIKE (? COLLATE utf8mb4_unicode_ci))'); params.push(`%${keyword}%`, `%${keyword}%`) }

    const bc = buildBoardCondition(url.searchParams.get('boards'), 't.stock_code')
    if (bc) { conditions.push(bc.sql); params.push(...bc.params) }

    const where = conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : ''

    const [countRows] = await queryWithRetry(
      `SELECT COUNT(*) as total FROM \`${NORTH_FUND_TABLE}\` t ${where}`, params
    )
    const total = countRows[0].total

    const offset = (page - 1) * pageSize
    const [data] = await queryWithRetry(
      `SELECT t.id, t.report_label, t.north_snapshot_date, t.stock_code, t.stock_name,
              t.north_hold_value, t.north_hold_float_pct, t.north_hold_total_pct,
              t.inst_hold_ratio, t.inst_float_ratio, t.inst_count,
              t.source_name, t.updated_at
       FROM \`${NORTH_FUND_TABLE}\` t
       ${where}
       ORDER BY t.north_snapshot_date DESC, t.stock_code ASC
       LIMIT ? OFFSET ?`,
      [...params, String(pageSize), String(offset)]
    )

    return jsonResponse({
      total, page, pageSize,
      data: data.map(row => ({
        ...row,
        north_snapshot_date: formatDate(row.north_snapshot_date),
        north_hold_value: row.north_hold_value != null ? Number(row.north_hold_value) : null,
        north_hold_float_pct: row.north_hold_float_pct != null ? Number(row.north_hold_float_pct) : null,
        north_hold_total_pct: row.north_hold_total_pct != null ? Number(row.north_hold_total_pct) : null,
        inst_hold_ratio: row.inst_hold_ratio != null ? Number(row.inst_hold_ratio) : null,
        inst_float_ratio: row.inst_float_ratio != null ? Number(row.inst_float_ratio) : null,
        updated_at: formatDateTime(row.updated_at),
      })),
    })
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

export async function handlePocketPivotIntradayDates() {
  try {
    const [rows] = await queryWithRetry(
      `SELECT DISTINCT trade_date FROM \`${POCKET_PIVOT_INTRADAY_TABLE}\` ORDER BY trade_date DESC`
    )
    return jsonResponse(rows.map(r => formatDate(r.trade_date)))
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

export async function handlePocketPivotIntradayStocks(req) {
  try {
    const url = new URL(req.url)
    const page = Math.max(1, parseInt(url.searchParams.get('page')) || 1)
    const pageSize = Math.min(200, Math.max(1, parseInt(url.searchParams.get('pageSize')) || 100))
    const date = url.searchParams.get('date') || ''
    const keyword = url.searchParams.get('keyword') || ''
    const sortField = url.searchParams.get('sortField') || ''
    const sortOrder = url.searchParams.get('sortOrder') === 'ascend' ? 'ASC' : url.searchParams.get('sortOrder') === 'descend' ? 'DESC' : ''

    const conditions = []
    const params = []

    if (date) { conditions.push('t.trade_date = ?'); params.push(date) }
    if (keyword) { conditions.push('(t.stock_code LIKE (? COLLATE utf8mb4_unicode_ci) OR t.stock_name LIKE (? COLLATE utf8mb4_unicode_ci))'); params.push(`%${keyword}%`, `%${keyword}%`) }


    const bc = buildBoardCondition(url.searchParams.get('boards'), 't.stock_code')
    if (bc) { conditions.push(bc.sql); params.push(...bc.params) }
    const where = conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : ''

    const orderBy = (sortField && sortOrder && POCKET_PIVOT_SORTABLE.has(sortField))
      ? `ORDER BY t.${sortField} ${sortOrder}, t.trade_date DESC, t.stock_code ASC`
      : `ORDER BY t.trade_date DESC, t.rps_120d DESC, t.stock_code ASC`

    const [countRows] = await queryWithRetry(
      `SELECT COUNT(*) as total FROM \`${POCKET_PIVOT_INTRADAY_TABLE}\` t ${where}`, params
    )
    const total = countRows[0].total

    const offset = (page - 1) * pageSize
    const [data] = await queryWithRetry(
      `SELECT t.trade_date, t.stock_code, t.stock_name, t.close_price, t.pct_change,
              t.rps_50d, t.rps_120d, t.rps_250d, t.source_type, t.updated_at
       FROM \`${POCKET_PIVOT_INTRADAY_TABLE}\` t
       ${where}
       ${orderBy}
       LIMIT ? OFFSET ?`,
      [...params, String(pageSize), String(offset)]
    )

    const formatted = data.map(row => ({
      ...row,
      trade_date: formatDate(row.trade_date),
      close_price: row.close_price != null ? Number(row.close_price) : null,
      pct_change: row.pct_change != null ? Number(row.pct_change) : null,
      rps_50d: row.rps_50d != null ? Number(row.rps_50d) : null,
      rps_120d: row.rps_120d != null ? Number(row.rps_120d) : null,
      rps_250d: row.rps_250d != null ? Number(row.rps_250d) : null,
      updated_at: formatDateTime(row.updated_at),
    }))

    return jsonResponse({ total, page, pageSize, data: formatted })
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

// ====== 火车 ======

const TRAIN_OBSERVE_TABLE = 'dwd_mkt_train_observe_d'
const TRAIN_OBSERVE_INTRADAY_TABLE = 'dwd_mkt_train_observe_intraday_snap'
const TRAIN_OBSERVE_COLUMNS = `t.id, t.trade_date, t.stock_code, t.stock_name, t.source_type,
  t.close_price, t.pct_chg, t.turnover_pct, t.rps_50d, t.rps_120d, t.rps_250d, t.drawdown_120d_pct,
  t.mrgc00_turnover_lt25, t.mrgc001_dd_le50, t.mrgc002_near_high, t.mrgc01, t.mrgc_hc,
  t.mrgc_xg1, t.mrgc_xg2, t.mrgc_xg3, t.mrgc_xg4, t.is_mrgc,
  t.sxhcg1_rps_sum_gt185, t.sxhcg2_trend, t.sxhcg3_pullback, t.sxhcg4_ma_align,
  t.sxhcg5_turnover_lt15, t.sxhcg6_dd_le50, t.is_sxhcg, t.signal_type, t.updated_at`

// 火车明细允许排序的字段白名单
const TRAIN_OBSERVE_SORTABLE = new Set(['pct_chg'])

async function handleTrainObserveStocksByTable(req, table) {
  try {
    const url = new URL(req.url)
    const page = Math.max(1, parseInt(url.searchParams.get('page')) || 1)
    const pageSize = Math.min(200, Math.max(1, parseInt(url.searchParams.get('pageSize')) || 100))
    const date = url.searchParams.get('date') || ''
    const dateFrom = url.searchParams.get('dateFrom') || ''
    const dateTo = url.searchParams.get('dateTo') || ''
    const keyword = url.searchParams.get('keyword') || ''
    const signalTypes = (url.searchParams.get('signal_types') || '').split(',').map(s => s.trim()).filter(Boolean)
    const sortField = url.searchParams.get('sortField') || ''
    const sortOrder = url.searchParams.get('sortOrder') === 'ascend' ? 'ASC' : url.searchParams.get('sortOrder') === 'descend' ? 'DESC' : ''

    const conditions = []
    const params = []

    if (date) { conditions.push('t.trade_date = ?'); params.push(date) }
    else {
      if (dateFrom) { conditions.push('t.trade_date >= ?'); params.push(dateFrom) }
      if (dateTo) { conditions.push('t.trade_date <= ?'); params.push(dateTo) }
    }
    if (keyword) { conditions.push('(t.stock_code LIKE (? COLLATE utf8mb4_unicode_ci) OR t.stock_name LIKE (? COLLATE utf8mb4_unicode_ci))'); params.push(`%${keyword}%`, `%${keyword}%`) }
    if (signalTypes.length) {
      conditions.push(`t.signal_type IN (${signalTypes.map(() => '?').join(',')})`)
      params.push(...signalTypes)
    }

    const bc = buildBoardCondition(url.searchParams.get('boards'), 't.stock_code')
    if (bc) { conditions.push(bc.sql); params.push(...bc.params) }


    const where = conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : ''

    // 按股票去重汇总：交易日取并集、RPS250 取所有值
    if (url.searchParams.get('group') === '1') {
      const [countRows] = await queryWithRetry(
        `SELECT COUNT(DISTINCT t.stock_code) as total FROM \`${table}\` t ${where}`, params
      )
      const total = countRows[0].total
      const offset = (page - 1) * pageSize
      const [rows] = await queryWithRetry(
        `SELECT t.stock_code, t.stock_name,
                GROUP_CONCAT(DISTINCT t.trade_date ORDER BY t.trade_date SEPARATOR ',') AS trade_dates,
                GROUP_CONCAT(t.rps_250d ORDER BY t.trade_date SEPARATOR ',') AS rps250_list,
                COUNT(*) AS signal_cnt
         FROM \`${table}\` t
         ${where}
         GROUP BY t.stock_code, t.stock_name
         ORDER BY signal_cnt DESC, t.stock_code ASC
         LIMIT ? OFFSET ?`,
        [...params, String(pageSize), String(offset)]
      )
      return jsonResponse({
        total, page, pageSize,
        data: rows.map(r => ({
          stock_code: r.stock_code,
          stock_name: r.stock_name,
          trade_dates: r.trade_dates || '',
          rps250_list: r.rps250_list || '',
          signal_cnt: Number(r.signal_cnt),
        })),
      })
    }

    const [countRows] = await queryWithRetry(
      `SELECT COUNT(*) as total FROM \`${table}\` t ${where}`, params
    )
    const total = countRows[0].total

    const offset = (page - 1) * pageSize
    const orderBy = (sortField && sortOrder && TRAIN_OBSERVE_SORTABLE.has(sortField))
      ? `ORDER BY t.${sortField} ${sortOrder}, t.trade_date DESC, t.stock_code ASC`
      : `ORDER BY t.trade_date DESC, t.is_mrgc DESC, t.rps_120d DESC, t.stock_code ASC`

    const [data] = await queryWithRetry(
      `SELECT ${TRAIN_OBSERVE_COLUMNS}
       FROM \`${table}\` t
       ${where}
       ${orderBy}
       LIMIT ? OFFSET ?`,
      [...params, String(pageSize), String(offset)]
    )

    const formatted = data.map(row => ({
      ...row,
      trade_date: formatDate(row.trade_date),
      close_price: row.close_price != null ? Number(row.close_price) : null,
      pct_chg: row.pct_chg != null ? Number(row.pct_chg) : null,
      turnover_pct: row.turnover_pct != null ? Number(row.turnover_pct) : null,
      rps_50d: row.rps_50d != null ? Number(row.rps_50d) : null,
      rps_120d: row.rps_120d != null ? Number(row.rps_120d) : null,
      rps_250d: row.rps_250d != null ? Number(row.rps_250d) : null,
      drawdown_120d_pct: row.drawdown_120d_pct != null ? Number(row.drawdown_120d_pct) : null,
      updated_at: formatDateTime(row.updated_at),
    }))

    return jsonResponse({ total, page, pageSize, data: formatted })
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

export async function handleTrainObserveDates() {
  try {
    const [rows] = await queryWithRetry(
      `SELECT DISTINCT trade_date FROM \`${TRAIN_OBSERVE_TABLE}\` ORDER BY trade_date DESC`
    )
    return jsonResponse(rows.map(r => formatDate(r.trade_date)))
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

export async function handleTrainObserveStocks(req) {
  return handleTrainObserveStocksByTable(req, TRAIN_OBSERVE_TABLE)
}

export async function handleTrainObserveIntradayDates() {
  try {
    const [rows] = await queryWithRetry(
      `SELECT DISTINCT trade_date FROM \`${TRAIN_OBSERVE_INTRADAY_TABLE}\` ORDER BY trade_date DESC`
    )
    return jsonResponse(rows.map(r => formatDate(r.trade_date)))
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

export async function handleTrainObserveIntradayStocks(req) {
  return handleTrainObserveStocksByTable(req, TRAIN_OBSERVE_INTRADAY_TABLE)
}

// ====== 顺拐 ======

const SHUNGUAI_TABLE = 'dwd_mkt_sxhc_d'

export async function handleShunguaiDates() {
  try {
    const [rows] = await queryWithRetry(
      `SELECT DISTINCT trade_date FROM \`${SHUNGUAI_TABLE}\` ORDER BY trade_date DESC`
    )
    return jsonResponse(rows.map(r => formatDate(r.trade_date)))
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

export async function handleShunguaiStocks(req) {
  try {
    const url = new URL(req.url)
    const page = Math.max(1, parseInt(url.searchParams.get('page')) || 1)
    const pageSize = Math.min(200, Math.max(1, parseInt(url.searchParams.get('pageSize')) || 100))
    const date = url.searchParams.get('date') || ''
    const keyword = url.searchParams.get('keyword') || ''

    const conditions = []
    const params = []

    if (date) { conditions.push('t.trade_date = ?'); params.push(date) }
    if (keyword) { conditions.push('(t.stock_code LIKE (? COLLATE utf8mb4_unicode_ci) OR t.stock_name LIKE (? COLLATE utf8mb4_unicode_ci))'); params.push(`%${keyword}%`, `%${keyword}%`) }

    const bc = buildBoardCondition(url.searchParams.get('boards'), 't.stock_code')
    if (bc) { conditions.push(bc.sql); params.push(...bc.params) }


    const where = conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : ''

    const [countRows] = await queryWithRetry(
      `SELECT COUNT(*) as total FROM \`${SHUNGUAI_TABLE}\` t ${where}`, params
    )
    const total = countRows[0].total

    const offset = (page - 1) * pageSize
    const [data] = await queryWithRetry(
      `SELECT t.trade_date, t.stock_code, t.stock_name, t.close_price, t.pct_change,
              t.rps_120d, t.rps_250d, t.rps_sum, t.sxhcg
       FROM \`${SHUNGUAI_TABLE}\` t
       ${where}
       ORDER BY t.trade_date DESC, t.rps_sum DESC, t.stock_code ASC
       LIMIT ? OFFSET ?`,
      [...params, String(pageSize), String(offset)]
    )

    const formatted = data.map(row => ({
      ...row,
      trade_date: formatDate(row.trade_date),
      close_price: row.close_price != null ? Number(row.close_price) : null,
      pct_change: row.pct_change != null ? Number(row.pct_change) : null,
      rps_120d: row.rps_120d != null ? Number(row.rps_120d) : null,
      rps_250d: row.rps_250d != null ? Number(row.rps_250d) : null,
      rps_sum: row.rps_sum != null ? Number(row.rps_sum) : null,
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
    if (keyword) { conditions.push('(t.stock_code LIKE (? COLLATE utf8mb4_unicode_ci) OR t.stock_name LIKE (? COLLATE utf8mb4_unicode_ci))'); params.push(`%${keyword}%`, `%${keyword}%`) }

    const bc = buildBoardCondition(url.searchParams.get('boards'), 't.stock_code')
    if (bc) { conditions.push(bc.sql); params.push(...bc.params) }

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
    if (keyword) { conditions.push('(t.stock_code LIKE (? COLLATE utf8mb4_unicode_ci) OR t.stock_name LIKE (? COLLATE utf8mb4_unicode_ci))'); params.push(`%${keyword}%`, `%${keyword}%`) }

    const bc = buildBoardCondition(url.searchParams.get('boards'), 't.stock_code')
    if (bc) { conditions.push(bc.sql); params.push(...bc.params) }

    const where = conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : ''

    const [countRows] = await queryWithRetry(
      `SELECT COUNT(*) as total FROM \`${LOWER_SHADOW_TABLE}\` t ${where}`, params
    )
    const total = countRows[0].total

    const offset = (page - 1) * pageSize
    const [data] = await queryWithRetry(
      `SELECT t.id, t.trade_date, t.stock_code, t.stock_name, t.exchange, t.board_type,
              t.rps_50d, t.rps_120d, t.rps_250d,
              t.industry_sw, t.concept_sectors,
              t.source_type, t.source_name, t.pool_report_quarter, t.updated_at
       FROM \`${LOWER_SHADOW_TABLE}\` t
       ${where}
       ORDER BY t.trade_date DESC, t.stock_code ASC
       LIMIT ? OFFSET ?`,
      [...params, String(pageSize), String(offset)]
    )

    const formatted = data.map(row => ({
      ...row,
      trade_date: formatDate(row.trade_date),
      rps_50d: row.rps_50d != null ? Number(row.rps_50d) : null,
      rps_120d: row.rps_120d != null ? Number(row.rps_120d) : null,
      rps_250d: row.rps_250d != null ? Number(row.rps_250d) : null,
      updated_at: formatDateTime(row.updated_at),
    }))

    return jsonResponse({ total, page, pageSize, data: formatted })
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

// ====== 板块RPS ======

const SECTOR_RPS_TABLE = 'dwd_mkt_index_rps_d'

// 排序字段白名单，避免 SQL 注入（sector-rps 与 sector-rps-ths 共用）
const SECTOR_RPS_SORTABLE = new Set([
  'trade_date', 'is_triple_red', 'amount', 'close_price', 'red_cnt', 'volume',
  'rps_5d', 'rps_10d', 'rps_15d', 'rps_20d', 'rps_50d',
  'rank_5d', 'rank_10d', 'rank_15d', 'rank_20d', 'rank_50d',
])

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
    const tripleRed = url.searchParams.get('tripleRed') || ''
    const keyword = url.searchParams.get('keyword') || ''
    const sortField = url.searchParams.get('sortField') || ''
    const sortOrder = url.searchParams.get('sortOrder') === 'ascend' ? 'ASC' : url.searchParams.get('sortOrder') === 'descend' ? 'DESC' : ''

    const conditions = []
    const params = []

    if (date) { conditions.push('t.trade_date = ?'); params.push(date) }
    if (exchange) { conditions.push('t.exchange = ?'); params.push(exchange) }
    if (tripleRed === '1' || tripleRed === '0') { conditions.push('t.is_triple_red = ?'); params.push(tripleRed) }
    if (keyword) { conditions.push('(t.index_code LIKE (? COLLATE utf8mb4_unicode_ci) OR t.index_name LIKE (? COLLATE utf8mb4_unicode_ci))'); params.push(`%${keyword}%`, `%${keyword}%`) }

    const where = conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : ''

    const orderBy = (sortField && sortOrder && SECTOR_RPS_SORTABLE.has(sortField))
      ? `ORDER BY t.${sortField} ${sortOrder}, t.trade_date DESC, t.index_code ASC`
      : 'ORDER BY t.trade_date DESC, t.rps_50d DESC, t.index_code ASC'

    const hasDate = !!date
    // 未指定日期时：默认限定最新交易日，避免全表扫描（该表 214 万行）
    let effWhere = where
    let effParams = params
    if (!hasDate) {
      const [drows] = await queryWithRetry(
        `SELECT MAX(trade_date) AS d FROM \`${SECTOR_RPS_TABLE}\``
      )
      const latest = formatDate(drows[0].d)
      const conds = ['t.trade_date = ?', ...conditions]
      effWhere = 'WHERE ' + conds.join(' AND ')
      effParams = [latest, ...params]
    }

    const [countRows] = await queryWithRetry(
      `SELECT COUNT(*) as total FROM \`${SECTOR_RPS_TABLE}\` t ${effWhere}`, effParams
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
       ${effWhere}
       ${orderBy}
       LIMIT ? OFFSET ?`,
      [...effParams, String(pageSize), String(offset)]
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

// 板块RPS（图）：返回最近 N 个交易日（或指定日期）的全量数据，不分页
export async function handleSectorRpsChart(req) {
  try {
    const url = new URL(req.url)
    const days = Math.min(250, Math.max(1, parseInt(url.searchParams.get('days')) || 5))
    const date = url.searchParams.get('date') || ''
    const tripleRed = url.searchParams.get('tripleRed') || ''
    const keyword = url.searchParams.get('keyword') || ''

    let dates = []
    if (date) {
      dates = [date]
    } else {
      const [rows] = await queryWithRetry(
        `SELECT DISTINCT trade_date FROM \`${SECTOR_RPS_TABLE}\` ORDER BY trade_date DESC LIMIT ?`,
        [String(days)]
      )
      dates = rows.map(r => formatDate(r.trade_date))
    }

    if (dates.length === 0) return jsonResponse({ dates: [], data: [] })

    const conditions = [`t.trade_date IN (${dates.map(() => '?').join(', ')})`]
    const params = [...dates]
    if (tripleRed === '1' || tripleRed === '0') { conditions.push('t.is_triple_red = ?'); params.push(tripleRed) }
    if (keyword) { conditions.push('(t.index_code LIKE (? COLLATE utf8mb4_unicode_ci) OR t.index_name LIKE (? COLLATE utf8mb4_unicode_ci))'); params.push(`%${keyword}%`, `%${keyword}%`) }

    const [data] = await queryWithRetry(
      `SELECT t.trade_date, t.index_code, t.index_name, t.exchange,
              t.rps_5d, t.rps_10d, t.rps_15d, t.rps_20d, t.rps_50d,
              t.red_cnt, t.is_triple_red
       FROM \`${SECTOR_RPS_TABLE}\` t
       WHERE ${conditions.join(' AND ')}
       ORDER BY t.trade_date DESC, t.index_code ASC`,
      params
    )

    const formatted = data.map(row => ({
      ...row,
      trade_date: formatDate(row.trade_date),
      rps_5d: row.rps_5d != null ? Number(row.rps_5d) : null,
      rps_10d: row.rps_10d != null ? Number(row.rps_10d) : null,
      rps_15d: row.rps_15d != null ? Number(row.rps_15d) : null,
      rps_20d: row.rps_20d != null ? Number(row.rps_20d) : null,
      rps_50d: row.rps_50d != null ? Number(row.rps_50d) : null,
      is_triple_red: row.is_triple_red != null ? Number(row.is_triple_red) : null,
    }))

    return jsonResponse({ dates, data: formatted })
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

// 板块RPS 历史回溯：按指数代码/名称 + 时间范围（默认最近一年）查历史数据
export async function handleSectorRpsHistory(req) {
  try {
    const url = new URL(req.url)
    const keyword = (url.searchParams.get('keyword') || '').trim()
    if (!keyword) return jsonResponse({ data: [] })

    // 时间范围：默认最近一年（以表中最新交易日为终点）
    let startDate = url.searchParams.get('startDate') || ''
    let endDate = url.searchParams.get('endDate') || ''
    if (!startDate || !endDate) {
      const [mx] = await queryWithRetry(
        `SELECT DATE_FORMAT(DATE_SUB(MAX(trade_date), INTERVAL 1 YEAR), '%Y-%m-%d') AS sd,
                DATE_FORMAT(MAX(trade_date), '%Y-%m-%d') AS ed
         FROM \`${SECTOR_RPS_TABLE}\``
      )
      if (!startDate) startDate = mx[0].sd
      if (!endDate) endDate = mx[0].ed
    }

    const [data] = await queryWithRetry(
      `SELECT t.trade_date, t.index_code, t.index_name,
              t.rps_5d, t.rps_10d, t.rps_15d, t.rps_20d, t.rps_50d,
              t.red_cnt, t.is_triple_red
       FROM \`${SECTOR_RPS_TABLE}\` t
       WHERE (t.index_code LIKE (? COLLATE utf8mb4_unicode_ci) OR t.index_name LIKE (? COLLATE utf8mb4_unicode_ci))
         AND t.trade_date >= ? AND t.trade_date <= ?
       ORDER BY t.index_code ASC, t.trade_date ASC`,
      [`%${keyword}%`, `%${keyword}%`, startDate, endDate]
    )

    const formatted = data.map(row => ({
      ...row,
      trade_date: formatDate(row.trade_date),
      rps_5d: row.rps_5d != null ? Number(row.rps_5d) : null,
      rps_10d: row.rps_10d != null ? Number(row.rps_10d) : null,
      rps_15d: row.rps_15d != null ? Number(row.rps_15d) : null,
      rps_20d: row.rps_20d != null ? Number(row.rps_20d) : null,
      rps_50d: row.rps_50d != null ? Number(row.rps_50d) : null,
      is_triple_red: row.is_triple_red != null ? Number(row.is_triple_red) : null,
    }))

    return jsonResponse({ data: formatted })
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

// ====== 板块RPS-ths（dwd_mkt_sector_rps_d）======

const SECTOR_RPS_THS_TABLE = 'dwd_mkt_sector_rps_d'

export async function handleSectorRpsThsDates() {
  try {
    const [rows] = await queryWithRetry(
      `SELECT DISTINCT trade_date FROM \`${SECTOR_RPS_THS_TABLE}\` ORDER BY trade_date DESC`
    )
    return jsonResponse(rows.map(r => formatDate(r.trade_date)))
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

export async function handleSectorRpsThsStocks(req) {
  try {
    const url = new URL(req.url)
    const page = Math.max(1, parseInt(url.searchParams.get('page')) || 1)
    const pageSize = Math.min(200, Math.max(1, parseInt(url.searchParams.get('pageSize')) || 100))
    const date = url.searchParams.get('date') || ''
    const provider = url.searchParams.get('provider') || ''
    const tripleRed = url.searchParams.get('tripleRed') || ''
    const keyword = url.searchParams.get('keyword') || ''
    const sortField = url.searchParams.get('sortField') || ''
    const sortOrder = url.searchParams.get('sortOrder') === 'ascend' ? 'ASC' : url.searchParams.get('sortOrder') === 'descend' ? 'DESC' : ''

    const conditions = []
    const params = []

    if (date) { conditions.push('t.trade_date = ?'); params.push(date) }
    if (provider) { conditions.push('t.provider = ?'); params.push(provider) }
    if (tripleRed === '1' || tripleRed === '0') { conditions.push('t.is_triple_red = ?'); params.push(tripleRed) }
    if (keyword) { conditions.push('(t.sector_code LIKE ? OR t.sector_name LIKE ?)'); params.push(`%${keyword}%`, `%${keyword}%`) }

    const where = conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : ''

    const orderBy = (sortField && sortOrder && SECTOR_RPS_SORTABLE.has(sortField))
      ? `ORDER BY t.${sortField} ${sortOrder}, t.trade_date DESC, t.sector_code ASC`
      : 'ORDER BY t.trade_date DESC, t.rps_50d DESC, t.sector_code ASC'

    const [countRows] = await queryWithRetry(
      `SELECT COUNT(*) as total FROM \`${SECTOR_RPS_THS_TABLE}\` t ${where}`, params
    )
    const total = countRows[0].total

    const offset = (page - 1) * pageSize
    const [data] = await queryWithRetry(
      `SELECT t.id, t.trade_date, t.sector_code, t.sector_name, t.provider,
              t.close_price, t.volume, t.amount,
              t.rps_5d, t.rps_10d, t.rps_15d, t.rps_20d, t.rps_50d,
              t.rank_5d, t.rank_10d, t.rank_15d, t.rank_20d, t.rank_50d,
              t.red_cnt, t.is_triple_red
       FROM \`${SECTOR_RPS_THS_TABLE}\` t
       ${where}
       ${orderBy}
       LIMIT ? OFFSET ?`,
      [...params, String(pageSize), String(offset)]
    )

    const numOrNull = (v) => (v === null || v === undefined ? null : Number(v))
    const formatted = data.map(row => ({
      ...row,
      trade_date: formatDate(row.trade_date),
      close_price: numOrNull(row.close_price),
      amount: numOrNull(row.amount),
      volume: numOrNull(row.volume),
      rps_5d: numOrNull(row.rps_5d),
      rps_10d: numOrNull(row.rps_10d),
      rps_15d: numOrNull(row.rps_15d),
      rps_20d: numOrNull(row.rps_20d),
      rps_50d: numOrNull(row.rps_50d),
    }))

    return jsonResponse({ total, page, pageSize, data: formatted })
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

// 板块RPS-ths（图）：返回最近 N 个交易日（或指定日期）的全量数据，不分页
export async function handleSectorRpsThsChart(req) {
  try {
    const url = new URL(req.url)
    const days = Math.min(250, Math.max(1, parseInt(url.searchParams.get('days')) || 5))
    const date = url.searchParams.get('date') || ''
    const provider = url.searchParams.get('provider') || ''
    const tripleRed = url.searchParams.get('tripleRed') || ''
    const keyword = url.searchParams.get('keyword') || ''

    let dates = []
    if (date) {
      dates = [date]
    } else {
      const [rows] = await queryWithRetry(
        `SELECT DISTINCT trade_date FROM \`${SECTOR_RPS_THS_TABLE}\` ORDER BY trade_date DESC LIMIT ?`,
        [String(days)]
      )
      dates = rows.map(r => formatDate(r.trade_date))
    }

    if (dates.length === 0) return jsonResponse({ dates: [], data: [] })

    const conditions = [`t.trade_date IN (${dates.map(() => '?').join(', ')})`]
    const params = [...dates]
    if (provider) { conditions.push('t.provider = ?'); params.push(provider) }
    if (tripleRed === '1' || tripleRed === '0') { conditions.push('t.is_triple_red = ?'); params.push(tripleRed) }
    if (keyword) { conditions.push('(t.sector_code LIKE ? OR t.sector_name LIKE ?)'); params.push(`%${keyword}%`, `%${keyword}%`) }

    const [data] = await queryWithRetry(
      `SELECT t.trade_date, t.sector_code, t.sector_name, t.provider,
              t.rps_5d, t.rps_10d, t.rps_15d, t.rps_20d, t.rps_50d,
              t.red_cnt, t.is_triple_red
       FROM \`${SECTOR_RPS_THS_TABLE}\` t
       WHERE ${conditions.join(' AND ')}
       ORDER BY t.trade_date DESC, t.provider ASC, t.sector_code ASC`,
      params
    )

    const numOrNull = (v) => (v === null || v === undefined ? null : Number(v))
    const formatted = data.map(row => ({
      ...row,
      trade_date: formatDate(row.trade_date),
      rps_5d: numOrNull(row.rps_5d),
      rps_10d: numOrNull(row.rps_10d),
      rps_15d: numOrNull(row.rps_15d),
      rps_20d: numOrNull(row.rps_20d),
      rps_50d: numOrNull(row.rps_50d),
      is_triple_red: numOrNull(row.is_triple_red),
    }))

    return jsonResponse({ dates, data: formatted })
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

// 板块RPS-ths 历史回溯：按板块代码/名称 + 时间范围（默认最近一年）查历史数据
export async function handleSectorRpsThsHistory(req) {
  try {
    const url = new URL(req.url)
    const keyword = (url.searchParams.get('keyword') || '').trim()
    if (!keyword) return jsonResponse({ data: [] })

    const provider = url.searchParams.get('provider') || ''

    // 时间范围：默认最近一年（以表中最新交易日为终点）
    let startDate = url.searchParams.get('startDate') || ''
    let endDate = url.searchParams.get('endDate') || ''
    if (!startDate || !endDate) {
      const [mx] = await queryWithRetry(
        `SELECT DATE_FORMAT(DATE_SUB(MAX(trade_date), INTERVAL 1 YEAR), '%Y-%m-%d') AS sd,
                DATE_FORMAT(MAX(trade_date), '%Y-%m-%d') AS ed
         FROM \`${SECTOR_RPS_THS_TABLE}\``
      )
      if (!startDate) startDate = mx[0].sd
      if (!endDate) endDate = mx[0].ed
    }

    const conditions = ['(t.sector_code LIKE ? OR t.sector_name LIKE ?)', 't.trade_date >= ?', 't.trade_date <= ?']
    const params = [`%${keyword}%`, `%${keyword}%`, startDate, endDate]
    if (provider) { conditions.push('t.provider = ?'); params.push(provider) }

    const [data] = await queryWithRetry(
      `SELECT t.trade_date, t.sector_code, t.sector_name, t.provider,
              t.rps_5d, t.rps_10d, t.rps_15d, t.rps_20d, t.rps_50d,
              t.red_cnt, t.is_triple_red
       FROM \`${SECTOR_RPS_THS_TABLE}\` t
       WHERE ${conditions.join(' AND ')}
       ORDER BY t.provider ASC, t.sector_code ASC, t.trade_date ASC`,
      params
    )

    const numOrNull = (v) => (v === null || v === undefined ? null : Number(v))
    const formatted = data.map(row => ({
      ...row,
      trade_date: formatDate(row.trade_date),
      rps_5d: numOrNull(row.rps_5d),
      rps_10d: numOrNull(row.rps_10d),
      rps_15d: numOrNull(row.rps_15d),
      rps_20d: numOrNull(row.rps_20d),
      rps_50d: numOrNull(row.rps_50d),
      is_triple_red: numOrNull(row.is_triple_red),
    }))

    return jsonResponse({ data: formatted })
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

const MIDTERM_INDEX_RSI_TABLE = 'dwd_mkt_index_rsi_signal_w'

export async function handleMidTermIndexRsiData(req) {
  try {
    const url = new URL(req.url)
    const weeks = Math.max(0, parseInt(url.searchParams.get('weeks')) || 0)

    let where = ''
    const params = []
    if (weeks > 0) {
      where = `WHERE week_date >= (
        SELECT week_date FROM (
          SELECT DISTINCT week_date FROM \`${MIDTERM_INDEX_RSI_TABLE}\`
          ORDER BY week_date DESC LIMIT 1 OFFSET ?
        ) t
      )`
      params.push(String(weeks - 1))
    }

    const [rows] = await queryWithRetry(
      `SELECT id, week_date, mkt_week_date, index_code, index_name, close_price,
              rsi1, rsi2, rsi3, is_golden_cross, is_buy_signal,
              is_death_cross, is_sell_signal,
              buy_count, total_count, buy_ratio, source_type, source_name
       FROM \`${MIDTERM_INDEX_RSI_TABLE}\`
       ${where}
       ORDER BY week_date DESC, index_code ASC`,
      params
    )

    const formatted = rows.map(row => ({
      ...row,
      week_date: formatDate(row.week_date),
      mkt_week_date: formatDate(row.mkt_week_date),
      close_price: row.close_price != null ? Number(row.close_price) : null,
      rsi1: row.rsi1 != null ? Number(row.rsi1) : null,
      rsi2: row.rsi2 != null ? Number(row.rsi2) : null,
      rsi3: row.rsi3 != null ? Number(row.rsi3) : null,
      is_death_cross: Number(row.is_death_cross) === 1,
      is_sell_signal: Number(row.is_sell_signal) === 1,
      buy_count: Number(row.buy_count),
      total_count: Number(row.total_count),
      buy_ratio: row.buy_ratio != null ? Number(row.buy_ratio) : null,
    }))

    return jsonResponse({ data: formatted })
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

// ====== RSI 中期指数 END ======

// ====== 个股RPS ======

const STOCK_RPS_TABLE = 'dwd_mkt_stock_rps_d'
const STOCK_RPS_COLUMNS = `t.trade_date, t.stock_code, t.stock_name, t.close_price,
  t.rps_5d, t.rps_10d, t.rps_20d, t.rps_50d, t.rps_120d, t.rps_250d,
  t.is_red_5d, t.is_red_10d, t.is_red_20d, t.is_red_50d, t.is_red_120d, t.is_red_250d,
  t.red_cnt, t.is_triple_red`
// 允许排序的字段白名单（防止 SQL 注入）
const STOCK_RPS_SORTABLE = {
  trade_date: 't.trade_date',
  is_triple_red: 't.is_triple_red',
  close_price: 't.close_price',
  rps_5d: 't.rps_5d',
  rps_10d: 't.rps_10d',
  rps_20d: 't.rps_20d',
  rps_50d: 't.rps_50d',
  rps_120d: 't.rps_120d',
  rps_250d: 't.rps_250d',
  is_red_5d: 't.is_red_5d',
  is_red_10d: 't.is_red_10d',
  is_red_20d: 't.is_red_20d',
  is_red_50d: 't.is_red_50d',
  is_red_120d: 't.is_red_120d',
  is_red_250d: 't.is_red_250d',
  red_cnt: 't.red_cnt',
}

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
    const allRows = url.searchParams.get('pageSize') === 'all'
    const pageSize = allRows ? 0 : Math.min(200, Math.max(1, parseInt(url.searchParams.get('pageSize')) || 100))
    const date = url.searchParams.get('date') || ''
  const keyword = url.searchParams.get('keyword') || ''
  const sortField = url.searchParams.get('sortField') || ''
  const sortOrder = url.searchParams.get('sortOrder') === 'ascend' ? 'ASC' : url.searchParams.get('sortOrder') === 'descend' ? 'DESC' : ''
  const sortCol = STOCK_RPS_SORTABLE[sortField] || ''
  const innerOrder = sortCol && sortOrder
    ? `${sortCol} ${sortOrder}, t.trade_date DESC, t.stock_code ASC`
    : 't.trade_date DESC, t.rps_50d DESC, t.stock_code ASC'

  const conditions = []
  const params = []

  if (date) { conditions.push('t.trade_date = ?'); params.push(date) }
  else if (allRows && !keyword) {
    // 不分页且未指定日期：有关键词则返回全部匹配历史；否则默认取最新交易日全量，避免全表返回
    conditions.push(`t.trade_date = (SELECT MAX(trade_date) FROM \`${STOCK_RPS_TABLE}\`)`)
  }
  if (keyword) {
    // 连接默认 collation 为 utf8mb4_unicode_ci，与列的 utf8mb4_general_ci 直接比较中文参数会报错，显式指定参数 collation
    conditions.push('(t.stock_code LIKE (? COLLATE utf8mb4_unicode_ci) OR t.stock_name LIKE (? COLLATE utf8mb4_unicode_ci))')
    params.push(`%${keyword}%`, `%${keyword}%`)
  }

  const where = conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : ''

    const offset = (page - 1) * pageSize
    const limitClause = allRows ? '' : ' LIMIT ? OFFSET ?'
    const dataSql = `SELECT ${STOCK_RPS_COLUMNS}
       FROM \`${STOCK_RPS_TABLE}\` t
       ${where}
       ORDER BY ${innerOrder}${limitClause}`

    const [data] = await queryWithRetry(dataSql, allRows ? params : [...params, String(pageSize), String(offset)])

    // 不分页时无需单独 count，直接用返回行数
    let total
    if (allRows) {
      total = data.length
    } else {
      const [countRows] = await queryWithRetry(
        `SELECT COUNT(*) as total FROM \`${STOCK_RPS_TABLE}\` t ${where}`, params
      )
      total = countRows[0].total
    }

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

    const bc = buildBoardCondition(url.searchParams.get('boards'), 't.code')
    if (bc) { conditions.push(bc.sql); params.push(...bc.params) }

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
    const bc = buildBoardCondition(url.searchParams.get('boards'), 't.code')
    if (bc) { conditions.push(bc.sql); params.push(...bc.params) }

    const where = conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : ''

    // 同一股票、现价时间同一天只保留现价时间最晚的一条
    const dedupSql = `
      FROM (
        SELECT t.*,
               ROW_NUMBER() OVER (
                 PARTITION BY t.code, DATE(t.current_price_time)
                 ORDER BY t.current_price_time DESC, t.id DESC
               ) AS rn
        FROM \`${PROFIT_GAP_BREAK_TABLE}\` t
        ${where}
      ) x
      WHERE x.rn = 1
    `

    const [countRows] = await queryWithRetry(
      `SELECT COUNT(*) as total ${dedupSql}`, params
    )
    const total = countRows[0].total

    const offset = (page - 1) * pageSize
    const [data] = await queryWithRetry(
      `SELECT x.id, x.trade_date, x.code, x.secid, x.compare_source, x.name, x.exchange,
              x.has_today_announcement, x.has_prev_day_announcement,
              x.open_price, x.prev_close, x.open_jump_pct,
              x.trade_date_high_price, x.history_high_price,
              x.current_price, x.current_low_price, x.current_price_time,
              x.exceed_amount
       ${dedupSql}
       ORDER BY x.current_price_time DESC, x.code ASC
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
    const recentDays = Math.max(0, parseInt(url.searchParams.get('recent_days')) || 0)

    const conditions = []
    const params = []

    if (date) { conditions.push('t.trade_date = ?'); params.push(date) }
    if (keyword) { conditions.push('(t.stock_code LIKE (? COLLATE utf8mb4_unicode_ci) OR t.stock_name LIKE (? COLLATE utf8mb4_unicode_ci))'); params.push(`%${keyword}%`, `%${keyword}%`) }
    if (sourceName) { conditions.push('t.source_name = ?'); params.push(sourceName) }
    if (recentDays > 0) {
      conditions.push(`t.trade_date >= (SELECT trade_date FROM (SELECT DISTINCT trade_date FROM \`${YXFZ_TABLE}\` ORDER BY trade_date DESC LIMIT ${recentDays - 1}, 1) AS x)`)
    }
    const bc = buildBoardCondition(url.searchParams.get('boards'), 't.stock_code')
    if (bc) { conditions.push(bc.sql); params.push(...bc.params) }

    const where = conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : ''

    const [countRows] = await queryWithRetry(
      `SELECT COUNT(*) as total FROM \`${YXFZ_TABLE}\` t ${where}`, params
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

// ====== 月线反转+利润断层 ======

const YXFZ_NPG_TABLE = 'ads_mkt_yxfz_npg_rel_d'

export async function handleYxfzNpgDates() {
  try {
    const [rows] = await queryWithRetry(
      `SELECT DISTINCT signal_date FROM \`${YXFZ_NPG_TABLE}\` ORDER BY signal_date DESC`
    )
    return jsonResponse(rows.map(r => formatDate(r.signal_date)))
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

export async function handleYxfzNpgSources() {
  try {
    const [rows] = await queryWithRetry(
      `SELECT source_name, COUNT(*) AS cnt FROM \`${YXFZ_NPG_TABLE}\` GROUP BY source_name ORDER BY cnt DESC`
    )
    return jsonResponse(rows.map(r => ({ name: r.source_name, count: Number(r.cnt) })))
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

export async function handleYxfzNpgStocks(req) {
  try {
    const url = new URL(req.url)
    const page = Math.max(1, parseInt(url.searchParams.get('page')) || 1)
    const pageSize = Math.min(200, Math.max(1, parseInt(url.searchParams.get('pageSize')) || 100))
    const date = url.searchParams.get('date') || ''
    const year = url.searchParams.get('year') || ''
    const sourceName = url.searchParams.get('sourceName') || ''
    const isFirstWithinYear = url.searchParams.get('isFirstWithinYear')
    const keyword = url.searchParams.get('keyword') || ''

    const conditions = []
    const params = []

    if (date) { conditions.push('t.signal_date = ?'); params.push(date) }
    if (year) { conditions.push('YEAR(t.signal_date) = ?'); params.push(year) }
    if (sourceName) { conditions.push('t.source_name = ?'); params.push(sourceName) }
    if (isFirstWithinYear === '0' || isFirstWithinYear === '1') {
      conditions.push('t.is_first_within_year = ?'); params.push(Number(isFirstWithinYear))
    }
    if (keyword) { conditions.push('(t.stock_code LIKE (? COLLATE utf8mb4_unicode_ci) OR t.stock_name LIKE (? COLLATE utf8mb4_unicode_ci))'); params.push(`%${keyword}%`, `%${keyword}%`) }
    const bc = buildBoardCondition(url.searchParams.get('boards'), 't.stock_code')
    if (bc) { conditions.push(bc.sql); params.push(...bc.params) }

    const where = conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : ''

    const [countRows] = await queryWithRetry(
      `SELECT COUNT(*) as total FROM \`${YXFZ_NPG_TABLE}\` t ${where}`, params
    )
    const total = countRows[0].total

    const offset = (page - 1) * pageSize
    const [data] = await queryWithRetry(
      `SELECT t.id, t.signal_date, t.stock_code, t.stock_name, t.exchange, t.close_price,
              t.rps50, t.rps120, t.npg_date, t.npg_name, t.open_price, t.prev_close,
              t.open_jump_pct, t.has_today_announcement, t.has_prev_day_announcement,
              t.gap_trade_days, t.gap_calendar_days, t.window_end_date, t.window_trade_days,
              t.is_first_within_year, t.source_type, t.source_name
       FROM \`${YXFZ_NPG_TABLE}\` t
       ${where}
       ORDER BY t.signal_date DESC, t.stock_code ASC
       LIMIT ? OFFSET ?`,
      [...params, String(pageSize), String(offset)]
    )

    const formatted = data.map(row => ({
      ...row,
      signal_date: formatDate(row.signal_date),
      npg_date: formatDate(row.npg_date),
      window_end_date: formatDate(row.window_end_date),
      close_price: row.close_price != null ? Number(row.close_price) : null,
      rps50: row.rps50 != null ? Number(row.rps50) : null,
      rps120: row.rps120 != null ? Number(row.rps120) : null,
      open_price: row.open_price != null ? Number(row.open_price) : null,
      prev_close: row.prev_close != null ? Number(row.prev_close) : null,
      open_jump_pct: row.open_jump_pct != null ? Number(row.open_jump_pct) : null,
    }))

    return jsonResponse({ total, page, pageSize, data: formatted })
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

// ====== 口袋支点 ======
const POCKET_PIVOT_TABLE = 'dwd_mkt_pocket_pivot_d'

export async function handlePocketPivotDates() {
  try {
    const [rows] = await queryWithRetry(
      `SELECT DISTINCT trade_date FROM \`${POCKET_PIVOT_TABLE}\` ORDER BY trade_date DESC`
    )
    return jsonResponse(rows.map(r => formatDate(r.trade_date)))
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

export async function handlePocketPivotStocks(req) {
  try {
    const url = new URL(req.url)
    const page = Math.max(1, parseInt(url.searchParams.get('page')) || 1)
    const pageSize = Math.min(200, Math.max(1, parseInt(url.searchParams.get('pageSize')) || 100))
    const date = url.searchParams.get('date') || ''
    const year = url.searchParams.get('year') || ''
    const keyword = url.searchParams.get('keyword') || ''
    const sortField = url.searchParams.get('sortField') || ''
    const sortOrder = url.searchParams.get('sortOrder') === 'ascend' ? 'ASC' : url.searchParams.get('sortOrder') === 'descend' ? 'DESC' : ''

    const conditions = []
    const params = []

    if (date) { conditions.push('t.trade_date = ?'); params.push(date) }
    if (year) { conditions.push('YEAR(t.trade_date) = ?'); params.push(year) }
    if (keyword) {
      conditions.push('(t.stock_code LIKE (? COLLATE utf8mb4_unicode_ci) OR t.stock_name LIKE (? COLLATE utf8mb4_unicode_ci))')
      params.push(`%${keyword}%`, `%${keyword}%`)
    }


    const bc = buildBoardCondition(url.searchParams.get('boards'), 't.stock_code')
    if (bc) { conditions.push(bc.sql); params.push(...bc.params) }
    const where = conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : ''

    const orderBy = (sortField && sortOrder && POCKET_PIVOT_SORTABLE.has(sortField))
      ? `ORDER BY t.${sortField} ${sortOrder}, t.trade_date DESC, t.stock_code ASC`
      : `ORDER BY t.trade_date DESC, t.stock_code ASC`

    const [countRows] = await queryWithRetry(
      `SELECT COUNT(*) as total FROM \`${POCKET_PIVOT_TABLE}\` t ${where}`, params
    )
    const total = countRows[0].total

    const offset = (page - 1) * pageSize
    const [data] = await queryWithRetry(
      `SELECT t.trade_date, t.stock_code, t.stock_name, t.close_price, t.pct_change,
              t.rps_50d, t.rps_120d, t.rps_250d, t.source_type
       FROM \`${POCKET_PIVOT_TABLE}\` t
       ${where}
       ${orderBy}
       LIMIT ? OFFSET ?`,
      [...params, String(pageSize), String(offset)]
    )

    const formatted = data.map(row => {
      const [code, sfx] = String(row.stock_code || '').split('.')
      return {
        ...row,
        trade_date: formatDate(row.trade_date),
        code,
        exchange: (sfx || '').toLowerCase(),
        close_price: row.close_price != null ? Number(row.close_price) : null,
        pct_change: row.pct_change != null ? Number(row.pct_change) : null,
        rps_50d: row.rps_50d != null ? Number(row.rps_50d) : null,
        rps_120d: row.rps_120d != null ? Number(row.rps_120d) : null,
        rps_250d: row.rps_250d != null ? Number(row.rps_250d) : null,
      }
    })

    return jsonResponse({ total, page, pageSize, data: formatted })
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
    if (keyword) { conditions.push('(t.stock_code LIKE (? COLLATE utf8mb4_unicode_ci) OR t.stock_name LIKE (? COLLATE utf8mb4_unicode_ci))'); params.push(`%${keyword}%`, `%${keyword}%`) }

    const bc = buildBoardCondition(url.searchParams.get('boards'), 't.stock_code')
    if (bc) { conditions.push(bc.sql); params.push(...bc.params) }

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

// ====== 利润断层 + 口袋 ======

const POCKET_NPG_TABLE = 'ads_mkt_pocket_npg_rel_d'

export async function handlePocketNpgDates() {
  try {
    const [rows] = await queryWithRetry(
      `SELECT DISTINCT signal_date FROM \`${POCKET_NPG_TABLE}\` ORDER BY signal_date DESC`
    )
    return jsonResponse(rows.map(r => formatDate(r.signal_date)))
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

export async function handlePocketNpgStocks(req) {
  try {
    const url = new URL(req.url)
    const page = Math.max(1, parseInt(url.searchParams.get('page')) || 1)
    const pageSize = Math.min(200, Math.max(1, parseInt(url.searchParams.get('pageSize')) || 100))
    const date = url.searchParams.get('date') || ''
    const sourceType = url.searchParams.get('sourceType') || ''
    const isFirstWithinYear = url.searchParams.get('isFirstWithinYear')
    const keyword = url.searchParams.get('keyword') || ''

    const conditions = []
    const params = []

    if (date) { conditions.push('t.signal_date = ?'); params.push(date) }
    if (sourceType) { conditions.push('t.source_type = ?'); params.push(sourceType) }
    if (isFirstWithinYear === '0' || isFirstWithinYear === '1') {
      conditions.push('t.is_first_within_year = ?'); params.push(Number(isFirstWithinYear))
    }
    if (keyword) {
      conditions.push('(t.stock_code LIKE (? COLLATE utf8mb4_unicode_ci) OR t.stock_name LIKE (? COLLATE utf8mb4_unicode_ci))')
      params.push(`%${keyword}%`, `%${keyword}%`)
    }
    const bc = buildBoardCondition(url.searchParams.get('boards'), 't.stock_code')
    if (bc) { conditions.push(bc.sql); params.push(...bc.params) }

    const where = conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : ''

    const [countRows] = await queryWithRetry(
      `SELECT COUNT(*) as total FROM \`${POCKET_NPG_TABLE}\` t ${where}`, params
    )
    const total = countRows[0].total

    const offset = (page - 1) * pageSize
    const [data] = await queryWithRetry(
      `SELECT t.id, t.signal_date, t.stock_code, t.stock_name, t.exchange,
              t.npg_date, t.gap_offset, t.gap_calendar_days, t.close_price, t.pct_change,
              t.rps_50d, t.rps_120d, t.rps_250d, t.npg_name,
              t.open_price, t.prev_close, t.open_jump_pct,
              t.has_today_announcement, t.has_prev_day_announcement,
              t.is_first_within_year, t.source_type, t.source_name, t.updated_at
       FROM \`${POCKET_NPG_TABLE}\` t
       ${where}
       ORDER BY t.signal_date DESC, t.stock_code ASC
       LIMIT ? OFFSET ?`,
      [...params, String(pageSize), String(offset)]
    )

    const formatted = data.map(row => ({
      ...row,
      signal_date: formatDate(row.signal_date),
      npg_date: formatDate(row.npg_date),
      close_price: row.close_price != null ? Number(row.close_price) : null,
      pct_change: row.pct_change != null ? Number(row.pct_change) : null,
      rps_50d: row.rps_50d != null ? Number(row.rps_50d) : null,
      rps_120d: row.rps_120d != null ? Number(row.rps_120d) : null,
      rps_250d: row.rps_250d != null ? Number(row.rps_250d) : null,
      open_price: row.open_price != null ? Number(row.open_price) : null,
      prev_close: row.prev_close != null ? Number(row.prev_close) : null,
      open_jump_pct: row.open_jump_pct != null ? Number(row.open_jump_pct) : null,
      updated_at: formatDateTime(row.updated_at),
    }))

    return jsonResponse({ total, page, pageSize, data: formatted })
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

// ====== 断层月转后口袋（月线反转/净利润断层 + 口袋支点关联）======

const POCKET_YXFZ_NPG_TABLE = 'ads_mkt_pocket_yxfz_npg_rel_d'

export async function handlePocketYxfzNpgDates() {
  try {
    const [rows] = await queryWithRetry(
      `SELECT DISTINCT trade_date FROM \`${POCKET_YXFZ_NPG_TABLE}\` ORDER BY trade_date DESC`
    )
    return jsonResponse(rows.map(r => formatDate(r.trade_date)))
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

export async function handlePocketYxfzNpgStocks(req) {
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
      conditions.push('(t.stock_code LIKE (? COLLATE utf8mb4_unicode_ci) OR t.stock_name LIKE (? COLLATE utf8mb4_unicode_ci))')
      params.push(`%${keyword}%`, `%${keyword}%`)
    }


    const bc = buildBoardCondition(url.searchParams.get('boards'), 't.stock_code')
    if (bc) { conditions.push(bc.sql); params.push(...bc.params) }
    const where = conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : ''




    const [countRows] = await queryWithRetry(
      `SELECT COUNT(*) as total FROM \`${POCKET_YXFZ_NPG_TABLE}\` t ${where}`, params
    )
    const total = countRows[0].total

    const offset = (page - 1) * pageSize
    const [data] = await queryWithRetry(
      `SELECT t.id, t.trade_date, t.stock_code, t.stock_name,
              t.yxfz_signal_date, t.yxfz_offset_td,
              t.npg_signal_date, t.npg_offset_td, t.updated_at
       FROM \`${POCKET_YXFZ_NPG_TABLE}\` t
       ${where}
       ORDER BY t.trade_date DESC, t.stock_code ASC
       LIMIT ? OFFSET ?`,
      [...params, String(pageSize), String(offset)]
    )

    const formatted = data.map(row => ({
      ...row,
      trade_date: formatDate(row.trade_date),
      yxfz_signal_date: formatDate(row.yxfz_signal_date),
      npg_signal_date: formatDate(row.npg_signal_date),
      yxfz_offset_td: row.yxfz_offset_td != null ? Number(row.yxfz_offset_td) : null,
      npg_offset_td: row.npg_offset_td != null ? Number(row.npg_offset_td) : null,
      updated_at: formatDateTime(row.updated_at),
    }))

    return jsonResponse({ total, page, pageSize, data: formatted })
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

// ====== 首次三线翻红板块 ======

const INDEX_TRIPLE_FIRST_TABLE = 'ads_mkt_index_rps_triple_first_times_d'
const INDEX_TRIPLE_FIRST_FIELDS = ['first_month_3', 'first_month_6', 'first_year_1', 'first_year_2', 'first_year_3', 'first_year_4', 'first_year_5']

export async function handleIndexTripleFirstDates() {
  try {
    const [rows] = await queryWithRetry(
      `SELECT DISTINCT window_end_date FROM \`${INDEX_TRIPLE_FIRST_TABLE}\` ORDER BY window_end_date DESC`
    )
    return jsonResponse(rows.map(r => formatDate(r.window_end_date)))
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

export async function handleIndexTripleFirstStocks(req) {
  try {
    const url = new URL(req.url)
    const page = Math.max(1, parseInt(url.searchParams.get('page')) || 1)
    const pageSize = Math.min(200, Math.max(1, parseInt(url.searchParams.get('pageSize')) || 100))
    const date = url.searchParams.get('date') || ''
    const firstType = url.searchParams.get('firstType') || ''
    const keyword = url.searchParams.get('keyword') || ''

    const conditions = []
    const params = []

    if (date) { conditions.push('t.window_end_date = ?'); params.push(date) }
    if (firstType && INDEX_TRIPLE_FIRST_FIELDS.includes(firstType)) {
      conditions.push(`t.\`${firstType}\` = 1`)
    }
    if (keyword) {
      conditions.push('(t.index_code LIKE (? COLLATE utf8mb4_unicode_ci) OR t.index_name LIKE (? COLLATE utf8mb4_unicode_ci))')
      params.push(`%${keyword}%`, `%${keyword}%`)
    }

    const where = conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : ''

    const [countRows] = await queryWithRetry(
      `SELECT COUNT(*) as total FROM \`${INDEX_TRIPLE_FIRST_TABLE}\` t ${where}`, params
    )
    const total = countRows[0].total

    const offset = (page - 1) * pageSize
    const [data] = await queryWithRetry(
      `SELECT t.id, t.window_end_date, t.index_code, t.index_name, t.exchange,
              t.first_month_3, t.first_month_6,
              t.first_year_1, t.first_year_2, t.first_year_3, t.first_year_4, t.first_year_5,
              t.updated_at
       FROM \`${INDEX_TRIPLE_FIRST_TABLE}\` t
       ${where}
       ORDER BY t.window_end_date DESC, t.index_code ASC
       LIMIT ? OFFSET ?`,
      [...params, String(pageSize), String(offset)]
    )

    const formatted = data.map(row => ({
      ...row,
      window_end_date: formatDate(row.window_end_date),
      first_month_3: row.first_month_3 === 1,
      first_month_6: row.first_month_6 === 1,
      first_year_1: row.first_year_1 === 1,
      first_year_2: row.first_year_2 === 1,
      first_year_3: row.first_year_3 === 1,
      first_year_4: row.first_year_4 === 1,
      first_year_5: row.first_year_5 === 1,
      updated_at: formatDateTime(row.updated_at),
    }))

    return jsonResponse({ total, page, pageSize, data: formatted })
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

// ====== 一线红 ======

const ONE_LINE_RED_TABLE = 'ads_mkt_one_line_red_d'
const ONE_LINE_RED_SORTABLE = new Set(['pct_change', 'rps_20d', 'rps_50d', 'rps_120d', 'rps_250d'])

export async function handleOneLineRedDates() {
  try {
    const [rows] = await queryWithRetry(
      `SELECT DISTINCT signal_date FROM \`${ONE_LINE_RED_TABLE}\` ORDER BY signal_date DESC`
    )
    return jsonResponse(rows.map(r => formatDate(r.signal_date)))
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}

export async function handleOneLineRedStocks(req) {
  try {
    const url = new URL(req.url)
    const page = Math.max(1, parseInt(url.searchParams.get('page')) || 1)
    const pageSize = Math.min(200, Math.max(1, parseInt(url.searchParams.get('pageSize')) || 100))
    const date = url.searchParams.get('date') || ''
    const keyword = url.searchParams.get('keyword') || ''
    const minPct = parseFloat(url.searchParams.get('minPct'))
    const sortField = url.searchParams.get('sortField') || ''
    const sortOrder = url.searchParams.get('sortOrder') === 'ascend' ? 'ASC' : url.searchParams.get('sortOrder') === 'descend' ? 'DESC' : ''

    const conditions = []
    const params = []

    if (date) { conditions.push('t.signal_date = ?'); params.push(date) }
    if (!Number.isNaN(minPct)) { conditions.push('t.pct_change >= ?'); params.push(minPct) }
    if (keyword) {
      conditions.push('(t.stock_code LIKE (? COLLATE utf8mb4_unicode_ci) OR t.stock_name LIKE (? COLLATE utf8mb4_unicode_ci))')
      params.push(`%${keyword}%`, `%${keyword}%`)
    }


    const bc = buildBoardCondition(url.searchParams.get('boards'), 't.stock_code')
    if (bc) { conditions.push(bc.sql); params.push(...bc.params) }
    const where = conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : ''




    const [countRows] = await queryWithRetry(
      `SELECT COUNT(*) as total FROM \`${ONE_LINE_RED_TABLE}\` t ${where}`, params
    )
    const total = countRows[0].total

    const offset = (page - 1) * pageSize
    const orderBy = (sortField && sortOrder && ONE_LINE_RED_SORTABLE.has(sortField))
      ? `ORDER BY t.${sortField} ${sortOrder}, t.signal_date DESC, t.stock_code ASC`
      : `ORDER BY t.signal_date DESC, t.stock_code ASC`
    const [data] = await queryWithRetry(
      `SELECT t.signal_date, t.stock_code, t.stock_name, t.close_price, t.high_price,
              t.pct_change, t.rps_20d, t.rps_50d, t.rps_120d, t.rps_250d, t.near_high_ratio
       FROM \`${ONE_LINE_RED_TABLE}\` t
       ${where}
       ${orderBy}
       LIMIT ? OFFSET ?`,
      [...params, String(pageSize), String(offset)]
    )

    const numOrNull = (v) => (v === null || v === undefined ? null : Number(v))
    const formatted = data.map(row => ({
      ...row,
      signal_date: formatDate(row.signal_date),
      close_price: numOrNull(row.close_price),
      high_price: numOrNull(row.high_price),
      pct_change: numOrNull(row.pct_change),
      rps_20d: numOrNull(row.rps_20d),
      rps_50d: numOrNull(row.rps_50d),
      rps_120d: numOrNull(row.rps_120d),
      rps_250d: numOrNull(row.rps_250d),
      near_high_ratio: numOrNull(row.near_high_ratio),
    }))

    return jsonResponse({ total, page, pageSize, data: formatted })
  } catch (err) {
    return jsonResponse({ error: err.message }, 500)
  }
}