declare module 'd3-voronoi-treemap' {
  export function voronoiTreemap(): {
    (root: unknown): void
    clip(points: [number, number][]): ReturnType<typeof voronoiTreemap>
    prng(random: () => number): ReturnType<typeof voronoiTreemap>
    maxIterationCount(count: number): ReturnType<typeof voronoiTreemap>
  }
}
