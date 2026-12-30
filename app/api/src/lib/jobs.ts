export const JOB_KEYS = { digest: 'job#digest' } as const

export type JobName = keyof typeof JOB_KEYS
