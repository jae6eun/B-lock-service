import type { Category } from './categories'

type Petal = { shape: string; shade: string; light: string }

// Each path is drawn directly on the 33-pixel grid, clockwise from the top.
const petals: Petal[] = [
  {shape:'M13 2h6v1h2v2h1v5h-1v4h-2v3h-6v-4h-2V9h-1V5h1V3h2Z',shade:'M19 4h2v6h-1v4h-2v2h-3v-2h2v-4h2Z',light:'M13 4h3v1h-3v4h-1V5h1Z'},
  {shape:'M24 4h4v1h2v2h1v5h-2v2h-2v2h-4v2h-6v-4h2v-3h2V8h1V6h2Z',shade:'M29 7h1v5h-2v2h-2v2h-4v1h-4v-2h4v-2h4v-2h2V9h1Z',light:'M24 6h3v1h-3v2h-2V8h1V7h1Z'},
  {shape:'M25 11h3v1h3v2h1v5h-1v2h-2v1h-5v-1h-4v-1h-3v-5h3v-2h3v-1h2Z',shade:'M30 16h1v4h-2v1h-5v-1h-4v-1h-2v-2h3v1h4v1h4v-1h1Z',light:'M25 13h4v1h-4v1h-4v-1h2v-1Z'},
  {shape:'M21 17h5v1h2v2h2v3h1v4h-1v2h-2v1h-4v-1h-2v-2h-2v-3h-1v-3h-2v-4Z',shade:'M28 22h1v2h1v3h-1v2h-5v-1h-2v-2h-2v-4h2v3h2v2h4Z',light:'M22 19h4v1h2v2h-2v-1h-3v-1h-1Z'},
  {shape:'M13 17h7v3h2v4h1v4h-1v3h-2v1h-6v-1h-2v-2h-1v-5h1v-4h1Z',shade:'M19 21h2v4h1v3h-1v2h-2v1h-5v-2h4v-1h1v-3h1v-2h-1Z',light:'M14 22h2v2h-1v3h-2v-2h1Z'},
  {shape:'M13 17h5v5h-2v3h-2v3h-2v2h-2v1H6v-1H4v-2H3v-5h1v-2h2v-2h3v-1h4Z',shade:'M14 21h2v4h-2v3h-2v2h-2v1H6v-2h3v-1h2v-3h2v-2h1Z',light:'M7 21h4v1H8v1H6v3H5v-3h1v-1h1Z'},
  {shape:'M4 11h5v1h4v2h4v6h-4v1H9v1H5v-1H3v-1H1v-6h1v-2h2Z',shade:'M3 17h1v2h2v1h3v-1h4v-1h3v2h-3v1H9v1H5v-1H3v-1H2v-3Z',light:'M4 13h5v1h-4v1H3v-1h1Z'},
  {shape:'M6 4h4v1h3v2h2v4h2v2h1v5h-6v-2H8v-2H6v-2H4V9H3V7h1V5h2Z',shade:'M11 7h2v2h1v3h2v2h1v3h-3v-2h-3v-2H9v-2h2Z',light:'M6 6h4v1H7v1H5V7h1Z'},
]

export function LifeFlower({ primary='other', secondary, secondaryPetals=2 }: {
  primary?:Category
  secondary?:Category
  secondaryPetals?:2|4
}) {
  return <svg className="life-flower" viewBox="0 0 33 33" aria-hidden="true" focusable="false" shapeRendering="crispEdges">
    {petals.map(({shape,shade,light}, index)=>{
      const category = secondary && index >= petals.length-secondaryPetals ? secondary : primary
      const surface = `var(--category-${category})`
      return <g key={index}>
        <path d={shape} fill={surface} stroke="var(--walnut)" strokeWidth="1.5"/>
        <path d={shade} fill={`var(--category-side-${category})`} opacity=".72"/>
        <path d={light} fill="var(--theme-highlight)" opacity=".82"/>
      </g>
    })}
    <path d="M14 11h6v1h2v2h1v6h-1v2h-2v1h-6v-1h-2v-2h-1v-6h1v-2h2Z" fill="#DAAA52" stroke="var(--walnut)"/>
    <path d="M14 13h5v1h-4v1h-2v3h-1v-4h2Z" fill="#FADE8C"/>
    <path d="M21 16h1v4h-2v1h-2v1h-4v-2h4v-1h2v-2h1Z" fill="#AA743F"/>
    <path d="M16 15h1v1h-1ZM18 16h1v1h-1ZM15 18h1v1h-1ZM18 18h1v1h-1Z" fill="#9F6533"/>
  </svg>
}
