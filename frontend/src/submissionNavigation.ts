export const submissionGroups = [
  { title: 'Time', pages: ['Timeline & Blog', 'Planner & Focus'] },
  { title: 'My Life', pages: ['Logbooks', 'Places', 'Reading', 'Travel'] },
]

export function isSubmissionPage(page: string | null) {
  return submissionGroups.some(group => group.pages.some(name => name === page))
}


export function submissionPage(page: string | null) {
  return page === 'Planner' || page === 'Focus' ? 'Planner & Focus' : page
}
