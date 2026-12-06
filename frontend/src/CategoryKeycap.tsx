import { categories, categoryColor, type Category } from './categories'
import { PixelIcon } from './PixelIcon'
import { PixelKeycapFace } from './PixelKeycapFace'

const displayOrder: Category[] = ['relationships', 'daily', 'learning', 'work', 'self-care', 'sleep-rest', 'gap', 'other']

export function CategoryKeycap({ item, selected, onSelect }: {
  item: typeof categories[number]
  selected: boolean
  onSelect: () => void
}) {
  return <button type="button" className="pixel-keycap-base category-keycap"
    data-category={item.id} aria-pressed={selected} onClick={onSelect}>
    <PixelKeycapFace><PixelIcon name={item.id} /><span>{item.label}</span></PixelKeycapFace>
  </button>
}

export function CategoryKeycapGrid({ selected, onChange, pixel = true }: {
  selected: Category | null
  onChange: (value: Category | null) => void
  pixel?: boolean
}) {
  const buttons = displayOrder.map(id => {
    const item = categories.find(category => category.id === id)!
    const active = selected === id
    const onSelect = () => onChange(active ? null : id)
    return pixel
      ? <CategoryKeycap key={id} item={item} selected={active} onSelect={onSelect} />
      : <button key={id} type="button" aria-pressed={active} style={{ background: categoryColor(id) }}
          onClick={onSelect}>{item.label}</button>
  })
  return pixel ? <div className="category-keycaps">{buttons}</div> : <>{buttons}</>
}
