import { describe, expect, it } from 'vitest'
import { toFriendlyValidationIssue } from './validation-messages'

describe('toFriendlyValidationIssue', () => {
  it('explains the missing participation option and points to the add-option form', () => {
    const issue = toFriendlyValidationIssue('Programme must have at least one active participation option')
    expect(issue.title).toBe('Add at least one active participation option')
    expect(issue.description).toContain('duration and price')
    expect(issue.action).toEqual({ kind: 'add-option' })
    expect(issue.actionLabel).toBe('Add participation option')
  })

  it('links option errors to the matching option editor', () => {
    const issue = toFriendlyValidationIssue('Option "45 days" must have a duration greater than zero')
    expect(issue.action).toEqual({ kind: 'edit-option', name: '45 days' })
    expect(issue.actionLabel).toBe('Fix this option')
  })

  it('links section errors to the matching section editor', () => {
    const issue = toFriendlyValidationIssue(
      'Section "Your Goals" (your_goals): AFTER_SECTION unlock requires a dependency section',
    )
    expect(issue.action).toEqual({ kind: 'edit-section', name: 'Your Goals', key: 'your_goals' })
    expect(issue.actionLabel).toBe('Edit this section')
  })

  it('links question errors to the matching activity and question editor', () => {
    const issue = toFriendlyValidationIssue(
      'Activity "Website Check" (website_check) → "has_site": choice questions require at least one option',
    )
    expect(issue.action).toEqual({
      kind: 'edit-question',
      name: 'Website Check',
      key: 'website_check',
      questionKey: 'has_site',
    })
  })

  it('links rule errors to the matching rule editor', () => {
    const issue = toFriendlyValidationIssue(
      'Progression rule "Ready for Gold": select a target access pass',
    )
    expect(issue.action).toEqual({ kind: 'edit-rule', name: 'Ready for Gold' })
    expect(issue.actionLabel).toBe('Edit this rule')
  })
})
