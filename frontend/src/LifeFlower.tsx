import type {Category} from './categories'

type Tone = 'rim'|'shadow'|'midtone'|'face'|'light'
// Eight petals traced on a 38×38 grid. Tone layers carry shape, so the face needs no stroke.
const petals: Partial<Record<Tone,string>>[] = [
  {rim:'M16 0h6v1h-6zM16 1h1v1h-1zM21 1h1v1h-1zM14 2h2v1h-2zM22 2h2v1h-2zM14 3h1v1h-1zM23 3h1v1h-1zM14 4h1v1h-1zM23 4h1v1h-1zM14 5h1v1h-1zM23 5h1v1h-1zM14 6h1v1h-1zM23 6h1v1h-1z', shadow:'M17 1h4v1h-4zM16 2h2v1h-2zM20 2h2v1h-2zM15 3h1v1h-1zM22 3h1v1h-1zM15 4h1v1h-1zM22 4h1v1h-1zM15 5h1v1h-1zM22 5h1v1h-1zM15 6h1v1h-1zM22 6h1v1h-1zM14 7h2v1h-2zM22 7h2v1h-2zM15 8h1v1h-1zM22 8h1v1h-1zM15 9h1v1h-1zM22 9h1v1h-1zM15 10h1v1h-1zM22 10h1v1h-1zM17 13h4v1h-4zM17 14h4v1h-4z', midtone:'M18 2h2v1h-2zM16 12h1v1h-1zM21 12h1v1h-1zM18 15h2v1h-2zM18 16h2v1h-2zM18 17h2v1h-2z', light:'M16 3h4v1h-4zM16 4h4v1h-4zM16 5h4v1h-4zM16 6h4v1h-4zM16 7h4v1h-4zM16 8h4v1h-4zM16 9h2v1h-2zM16 10h2v1h-2z', face:'M20 3h2v1h-2zM20 4h2v1h-2zM20 5h2v1h-2zM20 6h2v1h-2zM20 7h2v1h-2zM20 8h2v1h-2zM18 9h4v1h-4zM18 10h4v1h-4zM16 11h6v1h-6zM17 12h4v1h-4z'},
  {rim:'M25 5h7v1h-7zM25 6h1v1h-1zM31 6h1v1h-1zM24 7h1v1h-1zM32 7h2v1h-2zM33 8h1v1h-1zM33 9h1v1h-1zM33 10h1v1h-1zM32 11h2v1h-2zM31 12h1v1h-1zM31 13h1v1h-1z', shadow:'M26 6h5v1h-5zM25 7h1v1h-1zM23 8h3v1h-3zM32 8h1v1h-1zM23 9h1v1h-1zM32 9h1v1h-1zM23 10h1v1h-1zM32 10h1v1h-1zM30 12h1v1h-1zM21 13h1v1h-1zM30 13h1v1h-1zM21 14h1v1h-1zM28 14h2v1h-2zM24 16h1v1h-1z', light:'M26 7h6v1h-6zM26 8h6v1h-6zM24 9h6v1h-6zM24 10h6v1h-6zM24 11h4v1h-4z', face:'M30 9h2v1h-2zM30 10h2v1h-2zM22 11h2v1h-2zM28 11h4v1h-4zM22 12h8v1h-8zM22 13h8v1h-8zM22 14h6v1h-6zM22 15h5v1h-5z', midtone:'M20 15h2v1h-2zM20 16h4v1h-4zM20 17h3v1h-3zM19 18h1v1h-1z'},
  {shadow:'M30 14h2v1h-2zM28 15h7v1h-7zM25 16h1v1h-1zM27 16h1v1h-1zM24 17h2v1h-2zM36 17h1v1h-1zM24 18h2v1h-2zM36 18h1v1h-1zM24 19h2v1h-2zM36 19h1v1h-1zM24 20h2v1h-2zM36 20h1v1h-1zM25 21h1v1h-1zM28 22h7v1h-7zM30 23h2v1h-2z', rim:'M32 14h4v1h-4zM35 15h1v1h-1zM36 16h2v1h-2zM37 17h1v1h-1zM37 18h1v1h-1zM37 19h1v1h-1zM37 20h1v1h-1zM36 21h2v1h-2zM35 22h1v1h-1zM32 23h4v1h-4z', midtone:'M27 15h1v1h-1zM26 16h1v1h-1zM23 17h1v1h-1zM26 17h2v1h-2zM20 18h4v1h-4zM20 19h4v1h-4zM23 20h1v1h-1zM27 21h1v1h-1z', light:'M28 16h8v1h-8zM28 17h8v1h-8zM26 18h6v1h-6zM26 19h6v1h-6zM28 20h2v1h-2zM29 21h1v1h-1z', face:'M32 18h4v1h-4zM32 19h4v1h-4zM26 20h2v1h-2zM30 20h6v1h-6zM26 21h1v1h-1zM28 21h1v1h-1zM30 21h6v1h-6zM27 22h1v1h-1z'},
  {midtone:'M19 19h1v1h-1zM20 20h3v1h-3zM20 21h4v1h-4zM20 22h2v1h-2zM21 23h1v1h-1z', shadow:'M24 21h1v1h-1zM28 23h2v1h-2zM21 24h1v1h-1zM30 24h1v1h-1zM30 25h1v1h-1zM32 27h1v1h-1zM23 28h1v1h-1zM32 28h1v1h-1zM23 29h3v1h-3zM32 29h1v1h-1zM24 30h2v1h-2zM24 31h7v1h-7z', face:'M22 22h5v1h-5zM22 23h6v1h-6zM22 24h4v1h-4zM22 25h4v1h-4zM22 26h6v1h-6zM30 26h2v1h-2zM23 27h5v1h-5zM30 27h2v1h-2zM24 28h8v1h-8zM26 29h6v1h-6zM26 30h6v1h-6z', light:'M26 24h4v1h-4zM26 25h4v1h-4zM28 26h2v1h-2zM28 27h2v1h-2z', rim:'M31 24h1v1h-1zM31 25h1v1h-1zM32 26h2v1h-2zM33 27h1v1h-1zM33 28h1v1h-1zM33 29h1v1h-1zM32 30h2v1h-2zM31 31h1v1h-1zM25 32h7v1h-7z'},
  {midtone:'M18 20h2v1h-2zM18 21h2v1h-2zM18 22h2v1h-2zM17 23h4v1h-4z', shadow:'M17 24h4v1h-4zM16 25h6v1h-6zM15 28h1v1h-1zM22 28h1v1h-1zM15 29h1v1h-1zM22 29h1v1h-1zM14 30h2v1h-2zM22 30h2v1h-2zM14 31h2v1h-2zM22 31h2v1h-2zM14 32h2v1h-2zM22 32h2v1h-2zM15 33h1v1h-1zM22 33h1v1h-1zM17 35h4v1h-4zM17 36h4v1h-4z', light:'M16 26h4v1h-4zM16 27h4v1h-4zM16 28h4v1h-4zM16 29h4v1h-4zM16 30h4v1h-4zM16 31h2v1h-2zM16 32h2v1h-2z', face:'M20 26h2v1h-2zM15 27h1v1h-1zM20 27h3v1h-3zM20 28h2v1h-2zM20 29h2v1h-2zM20 30h2v1h-2zM18 31h4v1h-4zM18 32h4v1h-4zM16 33h6v1h-6zM16 34h6v1h-6z', rim:'M13 32h1v1h-1zM24 32h1v1h-1zM14 33h1v1h-1zM23 33h1v1h-1zM14 34h2v1h-2zM22 34h2v1h-2zM16 35h1v1h-1zM21 35h1v1h-1zM16 36h1v1h-1zM21 36h1v1h-1zM16 37h6v1h-6z'},
  {midtone:'M18 19h1v1h-1zM15 20h3v1h-3zM14 21h4v1h-4zM16 22h2v1h-2zM16 23h1v1h-1z', shadow:'M13 21h1v1h-1zM8 23h3v1h-3zM7 24h2v1h-2zM16 24h1v1h-1zM7 25h2v1h-2zM6 26h1v1h-1zM5 27h2v1h-2zM5 28h2v1h-2zM14 28h1v1h-1zM5 29h2v1h-2zM13 29h2v1h-2zM6 30h1v1h-1zM13 30h1v1h-1zM7 31h7v1h-7z', face:'M11 22h5v1h-5zM11 23h5v1h-5zM12 24h4v1h-4zM12 25h4v1h-4zM12 26h4v1h-4zM12 27h3v1h-3zM11 28h3v1h-3zM7 29h6v1h-6zM7 30h6v1h-6z', rim:'M6 24h1v1h-1zM6 25h1v1h-1zM4 26h2v1h-2zM4 27h1v1h-1zM4 28h1v1h-1zM4 29h1v1h-1zM4 30h2v1h-2zM6 31h1v1h-1zM6 32h7v1h-7z', light:'M9 24h3v1h-3zM9 25h3v1h-3zM7 26h5v1h-5zM7 27h5v1h-5zM7 28h4v1h-4z'},
  {rim:'M2 14h4v1h-4zM2 15h1v1h-1zM0 16h2v1h-2zM0 17h1v1h-1zM0 18h1v1h-1zM0 19h1v1h-1zM0 20h1v1h-1zM0 21h2v1h-2zM2 22h1v1h-1zM2 23h4v1h-4z', shadow:'M6 14h2v1h-2zM3 15h8v1h-8zM2 16h1v1h-1zM12 16h1v1h-1zM1 17h2v1h-2zM12 17h2v1h-2zM1 18h1v1h-1zM13 18h1v1h-1zM1 19h1v1h-1zM13 19h1v1h-1zM1 20h2v1h-2zM12 20h2v1h-2zM2 21h1v1h-1zM12 21h1v1h-1zM3 22h8v1h-8zM6 23h2v1h-2z', light:'M3 16h8v1h-8zM3 17h8v1h-8zM3 18h8v1h-8zM3 19h8v1h-8zM3 20h2v1h-2zM3 21h2v1h-2z', midtone:'M11 16h1v1h-1zM11 17h1v1h-1zM14 17h1v1h-1zM2 18h1v1h-1zM14 18h4v1h-4zM2 19h1v1h-1zM14 19h4v1h-4zM14 20h1v1h-1zM11 21h1v1h-1z', face:'M11 18h2v1h-2zM11 19h2v1h-2zM5 20h7v1h-7zM5 21h6v1h-6z'},
  {rim:'M6 5h7v1h-7zM6 6h1v1h-1zM12 6h1v1h-1zM4 7h2v1h-2zM13 7h1v1h-1zM4 8h1v1h-1zM4 9h1v1h-1zM4 10h1v1h-1zM4 11h2v1h-2zM6 12h1v1h-1zM6 13h1v1h-1z', shadow:'M7 6h5v1h-5zM6 7h1v1h-1zM5 8h2v1h-2zM13 8h2v1h-2zM5 9h2v1h-2zM14 9h1v1h-1zM5 10h2v1h-2zM14 10h1v1h-1zM6 11h1v1h-1zM7 12h2v1h-2zM7 13h2v1h-2zM16 13h1v1h-1zM8 14h3v1h-3zM16 14h1v1h-1zM13 16h1v1h-1z', light:'M7 7h5v1h-5zM7 8h5v1h-5zM7 9h6v1h-6zM7 10h6v1h-6zM7 11h5v1h-5z', midtone:'M12 7h1v1h-1zM12 8h1v1h-1zM16 15h2v1h-2zM14 16h4v1h-4zM15 17h3v1h-3zM18 18h1v1h-1z', face:'M13 9h1v1h-1zM13 10h1v1h-1zM12 11h4v1h-4zM9 12h7v1h-7zM9 13h7v1h-7zM11 14h5v1h-5zM11 15h5v1h-5z'},
]

export function LifeFlower({primary='other',secondary,secondaryPetals=2}:{
  primary?:Category
  secondary?:Category
  secondaryPetals?:2|4
}){
  return <svg className="life-flower" viewBox="0 0 38 38" aria-hidden="true" focusable="false" shapeRendering="crispEdges">
    {petals.map((petal,index)=>{
      const color=secondary && index>=8-secondaryPetals ? secondary : primary
      const face=color==='other' ? '#F3E4C5' : `var(--category-${color})`
      const side=color==='other' ? '#C7A276' : `var(--category-side-${color})`
      const tones:Record<Tone,string>={
        rim:'#79583B',
        shadow:`color-mix(in srgb,${side} 60%,#91704F)`,
        midtone:`color-mix(in srgb,${face} 67%,${side})`,
        face:`color-mix(in srgb,${face} 84%,#F3DEB5)`,
        light:`color-mix(in srgb,${face} 48%,#FFFAED)`,
      }
      return <g key={index}>
        {Object.entries(petal).map(([tone,path])=><path key={tone} d={path} fill={tones[tone as Tone]}/>)}
      </g>
    })}
    <path d="M16 13h6v1h3v2h1v6h-1v2h-3v1h-6v-1h-3v-2h-1v-6h1v-2h3z" fill="#85613B"/>
    <path d="M16 15h6v1h2v6h-2v2h-6v-2h-2v-6h2z" fill="#D99016"/>
    <path d="M16 17h6v5h-6z" fill="#FFB61F"/>
    <path d="M16 16h2v2h-2z" fill="#FFD168"/>
  </svg>
}
