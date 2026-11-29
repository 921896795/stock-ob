import { Select, DatePicker } from 'antd'
import dayjs from 'dayjs'

// 板块筛选（主板 / 创业板 / 科创板），按股票代码前缀判定
export const BOARD_OPTIONS = [
  { value: '主板', label: '主板' },
  { value: '创业板', label: '创业板' },
  { value: '科创板', label: '科创板' },
]

export function boardOf(code) {
  const s = String(code || '').replace(/\D/g, '')
  if (/^68[89]/.test(s)) return '科创板'
  if (/^30[01]/.test(s)) return '创业板'
  return '主板'
}

export function filterRows(rows, codeKey, boards) {
  if (!boards || boards.length === 0) return rows || []
  return (rows || []).filter(r => boards.includes(boardOf(r[codeKey])))
}

export function BoardSelect({ value, onChange }) {
  return (
    <Select
      mode="multiple"
      allowClear
      placeholder="全部板块（可多选）"
      value={value}
      onChange={onChange}
      options={BOARD_OPTIONS}
      style={{ minWidth: 220 }}
      maxTagCount="responsive"
    />
  )
}

// 日期筛选（单日），日历选择；value/onChange 均为 'YYYY-MM-DD' 字符串
export function DateSelect({ value, onChange, placeholder = '交易日', style }) {
  return (
    <DatePicker
      allowClear
      placeholder={placeholder}
      style={style}
      value={value ? dayjs(value) : null}
      onChange={(v) => onChange(v ? v.format('YYYY-MM-DD') : undefined)}
      format="YYYY-MM-DD"
    />
  )
}

// 时间范围筛选，日历范围选择；value/onChange 均为 ['YYYY-MM-DD', 'YYYY-MM-DD'] 或 null
export function DateRangeSelect({ value, onChange, presets, allowClear = true, style }) {
  return (
    <DatePicker.RangePicker
      allowClear={allowClear}
      style={style}
      value={value && value.length === 2 ? [dayjs(value[0]), dayjs(value[1])] : null}
      onChange={(v) => onChange(v && v[0] && v[1] ? [v[0].format('YYYY-MM-DD'), v[1].format('YYYY-MM-DD')] : null)}
      presets={presets}
      format="YYYY-MM-DD"
    />
  )
}
