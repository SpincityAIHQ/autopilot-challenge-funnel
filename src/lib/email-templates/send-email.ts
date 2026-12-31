import * as React from 'react'
import { render } from '@react-email/render'
import { EmailAPIError, sendLovableEmail } from '@lovable.dev/email-js'
import { TEMPLATES } from './registry'

// Server-only: reads LOVABLE_API_KEY. Never import from client components.

// The Summit's own sender identity lives in one place.
import { EMAIL_FROM, SENDER_DOMAIN } from './sender'

export type SendTemplateEmailResult =
  | { sent: true }
  | { sent: false; reason: 'recipient_suppressed' | 'cancelled_before_send' }

export interface SendTemplateEmailOptions {
  templateData?: Record<string, any>
  /** Dedupes retries of the same logical send; defaults to a random UUID (no dedupe). */
  idempotencyKey?: string
  replyTo?: string
  /**
   * Provider purpose. Lovable's managed app email is user-triggered
   * transactional only, and the provider appends its own unsubscribe footer to
   * every app email, so 'transactional' is the only supported value.
   */
  purpose?: 'transactional'

  /**
   * Owner-test only: prefixes the rendered subject so a sample is obvious in
   * the inbox. Customer dispatch never sets this.
   */
  subjectPrefix?: string


  /**
   * Final eligibility check, run AFTER rendering and immediately before the
   * provider call. Returning false cancels the send without an attempt.
   */
  beforeSend?: () => Promise<boolean>
  /** Called once the outbound request is about to be made (outcome ambiguous from here). */
  onAttempt?: () => void
}


/**
 * Renders a registered template and sends it through Lovable's managed email
 * API. Suppression, retries, and rate limits are enforced by Lovable
 * server-side. A suppressed recipient is an expected outcome
 * ({ sent: false }); any other failure throws — EmailAPIError exposes
 * .code and .status for branching.
 */
export async function sendTemplateEmail(
  templateName: string,
  to: string,
  options: SendTemplateEmailOptions = {}
): Promise<SendTemplateEmailResult> {
  const apiKey = process.env.LOVABLE_API_KEY
  if (!apiKey) {
    throw new Error('LOVABLE_API_KEY is not configured')
  }

  const template = TEMPLATES[templateName]
  if (!template) {
    throw new Error(
      `Template '${templateName}' not found. Available: ${Object.keys(TEMPLATES).join(', ')}`
    )
  }

  // Template-level `to` takes precedence — notification templates always
  // send to their fixed address.
  const recipient = template.to || to
  if (!recipient) {
    throw new Error('Recipient is required (the template defines no fixed recipient)')
  }

  const templateData = options.templateData ?? {}
  const element = React.createElement(template.component, templateData)
  const html = await render(element)
  const text = await render(element, { plainText: true })
  const baseSubject =
    typeof template.subject === 'function'
      ? template.subject(templateData)
      : template.subject
  const subject = options.subjectPrefix ? `${options.subjectPrefix} ${baseSubject}` : baseSubject

  // Rendering can take time. The caller re-checks consent, identity and
  // entitlement here, after rendering and immediately before the provider call.
  if (options.beforeSend && !(await options.beforeSend())) {
    return { sent: false, reason: 'cancelled_before_send' }
  }

  try {
    options.onAttempt?.()
    await sendLovableEmail(
      {
        to: recipient,
        from: EMAIL_FROM,
        sender_domain: SENDER_DOMAIN,
        subject,
        html,
        text,
        purpose: options.purpose ?? 'transactional',
        label: templateName,
        idempotency_key: options.idempotencyKey || crypto.randomUUID(),
        reply_to: options.replyTo,
      },
      { apiKey, sendUrl: process.env.LOVABLE_SEND_URL }
    )

  } catch (error: unknown) {
    if (error instanceof EmailAPIError && error.code === 'recipient_suppressed') {
      return { sent: false, reason: 'recipient_suppressed' }
    }
    throw error
  }


  return { sent: true }
}
