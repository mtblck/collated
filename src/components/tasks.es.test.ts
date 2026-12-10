import { describe, expect, it } from 'vitest'
import { QUESTIONS, TASKS } from './tasks'
import { QUESTIONS_ES, TASKS_ES, TOOL_GROUPS_ES } from './tasks.es'
import { TOOL_GROUPS } from './tasks'

describe('task pages in Spanish (#215)', () => {
  it('has every task, and no other', () => {
    expect(Object.keys(TASKS_ES).sort()).toEqual(TASKS.map((t) => t.slug).sort())
  })

  it.each(TASKS.map((t) => [t.slug, t] as const))('%s matches the English page', (slug, task) => {
    const es = TASKS_ES[slug]
    expect(es).toBeDefined()
    if (!es) return
    expect(es.steps).toHaveLength(task.steps.length)
    expect(es.notes).toHaveLength(task.notes.length)
    expect(es.questions).toHaveLength(task.questions.length)
    // Search results cut a description off near 160 characters.
    expect(es.description.length).toBeLessThanOrEqual(160)
    for (const text of [es.heading, es.title, es.lead, es.action, es.drop, es.summary])
      expect(text.trim()).not.toBe('')
  })

  it('asks the shared questions too, and names every tool group', () => {
    expect(QUESTIONS_ES).toHaveLength(QUESTIONS.length)
    expect(Object.keys(TOOL_GROUPS_ES).sort()).toEqual(TOOL_GROUPS.map((g) => g.id).sort())
  })
})
