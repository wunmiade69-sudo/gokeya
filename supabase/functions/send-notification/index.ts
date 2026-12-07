import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

function requiredEnv(name: string): string {
  const value = Deno.env.get(name)?.trim()
  if (!value) throw new Error(`Server configuration is incomplete (${name}).`)
  return value
}

function json(body: Record<string, unknown>, status: number) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

async function renderTemplate(template: string, data: Record<string, unknown>): Promise<string> {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key) => String(data[key] ?? ''))
}

async function sendEmail(config: Record<string, unknown>, to: string, subject: string, body: string): Promise<{ success: boolean; messageId?: string; error?: string }> {
  const provider = String(config.provider || 'resend')
  try {
    if (provider === 'resend') {
      const apiKey = String(config.api_key || '')
      const from = String(config.from || 'GOKEYA <noreply@paxi.com>')
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from, to: [to], subject, html: body }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.message || 'Resend error')
      return { success: true, messageId: result.id }
    }
    // Add other providers (SendGrid, etc.) here
    throw new Error(`Unsupported email provider: ${provider}`)
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : 'Email send failed' }
  }
}

async function sendWhatsApp(config: Record<string, unknown>, to: string, body: string): Promise<{ success: boolean; messageId?: string; error?: string }> {
  const provider = String(config.provider || 'twilio')
  try {
    if (provider === 'twilio') {
      const accountSid = String(config.account_sid || '')
      const authToken = String(config.auth_token || '')
      const from = String(config.from || '')
      const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`, {
        method: 'POST',
        headers: { Authorization: `Basic ${btoa(`${accountSid}:${authToken}`)}`, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ From: from, To: `whatsapp:${to}`, Body: body }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.message || 'Twilio error')
      return { success: true, messageId: result.sid }
    }
    if (provider === 'meta') {
      const accessToken = String(config.access_token || '')
      const phoneNumberId = String(config.phone_number_id || '')
      const response = await fetch(`https://graph.facebook.com/v18.0/${phoneNumberId}/messages`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to,
          type: 'text',
          text: { body },
        }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error?.message || 'Meta WhatsApp error')
      return { success: true, messageId: result.messages?.[0]?.id }
    }
    throw new Error(`Unsupported WhatsApp provider: ${provider}`)
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : 'WhatsApp send failed' }
  }
}

async function sendInApp(admin: ReturnType<typeof createClient>, userId: string, title: string, body: string): Promise<{ success: boolean; messageId?: string; error?: string }> {
  try {
    const { data, error } = await admin.from('notifications').insert({
      user_id: userId,
      event_type: 'in_app',
      channel: 'in_app',
      title,
      body,
      status: 'sent',
      provider_message_id: crypto.randomUUID(),
    }).select('notification_id').single()
    if (error) throw error
    return { success: true, messageId: data.notification_id }
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : 'In-app notification failed' }
  }
}

Deno.serve(async (request) => {
  if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 })

  const expectedToken = Deno.env.get('NOTIFICATION_WORKER_TOKEN')?.trim()
  if (!expectedToken || request.headers.get('x-notification-token') !== expectedToken) {
    return new Response('Unauthorized', { status: 401 })
  }

  try {
    const admin = createClient(requiredEnv('SUPABASE_URL'), requiredEnv('SUPABASE_SERVICE_ROLE_KEY'))

    // Claim notifications to process
    const { data: claimed, error: claimError } = await admin.rpc('claim_notifications_for_delivery', {
      p_batch_size: 50
    })
    if (claimError) throw claimError
    if (!claimed?.notifications?.length) {
      return json({ processed: 0, message: 'No notifications to process' }, 200)
    }

    const notifications = claimed.notifications as Array<{
      notification_outbox_id: string
      order_id: string | null
      user_id: string | null
      event_type: string
      channel: string
      recipient_email: string | null
      recipient_phone: string | null
      title: string
      body: string
      attempt_count: number
    }>

    // Load provider configs
    const { data: providerConfigs } = await admin
      .from('provider_configs')
      .select('*')
      .eq('is_active', true)

    const emailConfig = providerConfigs?.find(c => c.provider === 'resend' || c.provider === 'sendgrid')?.config_json || {}
    const whatsappConfig = providerConfigs?.find(c => c.provider === 'twilio_whatsapp' || c.provider === 'meta_whatsapp')?.config_json || {}

    // Load template for event_type/channel
    const eventTypes = [...new Set(notifications.map(n => n.event_type))]
    const channels = [...new Set(notifications.map(n => n.channel))]
    const { data: templates } = await admin
      .from('notification_templates')
      .select('*')
      .in('event_type', eventTypes)
      .in('channel', channels)
      .eq('is_active', true)

    let processed = 0
    let failed = 0

    for (const notification of notifications) {
      try {
        const template = templates?.find(t =>
          t.event_type === notification.event_type &&
          t.channel === notification.channel &&
          (t.merchant_id === null || (notification.order_id && true)) // merchant_id check would need order lookup
        )

        const subject = template ? await renderTemplate(template.subject || '', { title: notification.title }) : notification.title
        const body = template ? await renderTemplate(template.body_template, { ...notification, title: notification.title }) : notification.body

        let result: { success: boolean; messageId?: string; error?: string } = { success: false, error: 'No handler' }

        if (notification.channel === 'email' && notification.recipient_email) {
          result = await sendEmail(emailConfig, notification.recipient_email, subject, body)
        } else if (notification.channel === 'whatsapp' && notification.recipient_phone) {
          result = await sendWhatsApp(whatsappConfig, notification.recipient_phone, body)
        } else if (notification.channel === 'in_app' && notification.user_id) {
          result = await sendInApp(admin, notification.user_id, notification.title, body)
        } else {
          result = { success: false, error: `Unsupported channel or missing recipient: ${notification.channel}` }
        }

        await admin.rpc('record_notification_delivery', {
          p_notification_outbox_id: notification.notification_outbox_id,
          p_provider: notification.channel === 'email' ? (emailConfig.provider || 'resend') :
                        notification.channel === 'whatsapp' ? (whatsappConfig.provider || 'twilio') : 'in_app',
          p_provider_config_id: null,
          p_recipient: notification.channel === 'email' ? notification.recipient_email! :
                        notification.channel === 'whatsapp' ? notification.recipient_phone! :
                        notification.user_id!,
          p_status: result.success ? 'sent' : 'failed',
          p_provider_message_id: result.messageId || null,
          p_provider_response: result,
          p_error_message: result.error || null,
        })

        if (result.success) processed++
        else failed++
      } catch (e) {
        failed++
        await admin.rpc('record_notification_delivery', {
          p_notification_outbox_id: notification.notification_outbox_id,
          p_provider: notification.channel,
          p_provider_config_id: null,
          p_recipient: notification.recipient_email || notification.recipient_phone || notification.user_id || '',
          p_status: 'failed',
          p_provider_message_id: null,
          p_provider_response: {},
          p_error_message: e instanceof Error ? e.message : 'Processing error',
        })
      }
    }

    return json({ processed, failed, total: notifications.length }, 200)
  } catch (error) {
    console.error('Notification worker failed', error instanceof Error ? error.message : 'unknown error')
    return json({ error: 'Worker failed' }, 500)
  }
})