import { describe, expect, it } from 'vitest'
import { toFriendlyValidationIssue } from './validation-messages'

describe('toFriendlyValidationIssue', () => {
  it('explains invalid programme duration and points to Details & Pricing', () => {
    const issue = toFriendlyValidationIssue('Programme must have a duration greater than zero')
    expect(issue.title).toBe('Set a valid programme duration')
    expect(issue.description).toContain('at least 1 day')
    expect(issue.action).toEqual({ kind: 'open-programmes' })
    expect(issue.actionLabel).toBe('Open Details & Pricing')
  })

  it('explains invalid programme price and points to Details & Pricing', () => {
    const issue = toFriendlyValidationIssue('Programme must have a non-negative price')
    expect(issue.title).toBe('Set a valid programme price')
    expect(issue.action).toEqual({ kind: 'open-programmes' })
    expect(issue.actionLabel).toBe('Open Details & Pricing')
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
