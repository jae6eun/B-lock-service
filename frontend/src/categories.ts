export const categories = [
  { id: 'sleep-rest', label: '수면·휴식', color: '#E5DCFF' },
  { id: 'daily', label: '생활', color: '#FFE3CB' },
  { id: 'learning', label: '학습', color: '#FFF1B8' },
  { id: 'work', label: '일·작업', color: '#DDF2C8' },
  { id: 'relationships', label: '교류', color: '#FFDCE4' },
  { id: 'self-care', label: '개인시간', color: '#D6ECFF' },
  { id: 'gap', label: '공백', color: '#EEEEF0' },
  { id: 'other', label: '기타', color: '#FAFAFA' },
] as const

export type Category = typeof categories[number]['id']

/** Theme palette for legacy inline styles and SVG fills, with the Frost value as fallback. */
export function categoryColor(id: string | null | undefined) {
  const category = categories.find(item => item.id === id)
  return category && `var(--category-${category.id}, ${category.color})`
}
