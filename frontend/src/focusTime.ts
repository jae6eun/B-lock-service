export function focusedTime(marks:number[], end:number) {
  return marks.reduce((total,start,i)=>i%2 ? total : total+Math.max(0,(marks[i+1]??end)-start),0)
}
export function duration(ms:number) {
  const seconds=Math.floor(ms/1000)
  return Math.floor(seconds/3600)+'시간 '+Math.floor(seconds/60)%60+'분 '+seconds%60+'초'
}
