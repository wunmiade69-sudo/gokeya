import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json',
}

function json(body: Record<string, unknown>, status: number) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders })
}

function requiredEnv(name: string): string {
  const value = Deno.env.get(name)?.trim()
  if (!value) throw new Error(`Server configuration is incomplete (${name}).`)
  return value
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405)

  try {
    const auth = request.headers.get('Authorization')
    if (!auth) return json({ error: 'Sign in required.' }, 401)

    const supabaseUrl = requiredEnv('SUPABASE_URL')
    const anonKey = requiredEnv('SUPABASE_ANON_KEY')
    const serviceKey = requiredEnv('SUPABASE_SERVICE_ROLE_KEY')

    const userClient = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: auth } } })
    const admin = createClient(supabaseUrl, serviceKey)

    // Get current user
    const { data: { user }, error: userError } = await userClient.auth.getUser()
    if (userError || !user) return json({ error: 'Invalid session.' }, 401)

    // Parse form data
    const formData = await request.formData()
    const file = formData.get('image')
    const productId = formData.get('product_id')
    const merchantId = formData.get('merchant_id')

    if (!file || !(file instanceof File)) return json({ error: 'No image file provided.' }, 400)
    if (!productId || !merchantId) return json({ error: 'Missing product_id or merchant_id.' }, 400)

    // Verify merchant ownership
    const { data: merchant, error: merchantError } = await admin
      .from('merchants')
      .select('merchant_id')
      .eq('merchant_id', merchantId)
      .eq('owner_user_id', user.id)
      .maybeSingle()
    if (merchantError || !merchant) return json({ error: 'Merchant not found or unauthorized.' }, 403)

    // Verify product belongs to merchant
    const { data: product, error: productError } = await admin
      .from('products')
      .select('product_id')
      .eq('product_id', productId)
      .eq('merchant_id', merchantId)
      .maybeSingle()
    if (productError || !product) return json({ error: 'Product not found.' }, 404)

    // Validate file
    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']
    if (!allowedTypes.includes(file.type)) return json({ error: 'Invalid file type. Use JPEG, PNG, WebP, or HEIC.' }, 400)
    const maxSize = 10 * 1024 * 1024 // 10MB
    if (file.size > maxSize) return json({ error: 'File too large. Maximum 10MB.' }, 400)

    // Upload to storage
    const bytes = await file.arrayBuffer()
    const extension = file.name.includes('.') ? file.name.substring(file.name.lastIndexOf('.')) : '.jpg'
    const path = `${merchantId}/${productId}/${Date.now()}${extension}`

    const { error: uploadError } = await admin.storage
      .from('product-images')
      .upload(path, bytes, {
        contentType: file.type,
        upsert: false,
      })
    if (uploadError) throw uploadError

    // Get public URL
    const { data: { publicUrl } } = admin.storage.from('product-images').getPublicUrl(path)

    // Update product with image URL
    const { error: updateError } = await admin
      .from('products')
      .update({ image_url: publicUrl, updated_at: new Date().toISOString() })
      .eq('product_id', productId)
    if (updateError) throw updateError

    return json({ image_url: publicUrl, path }, 200)
  } catch (error) {
    console.error('Image upload failed', error instanceof Error ? error.message : 'unknown error')
    return json({ error: 'Upload failed. Please try again.' }, 500)
  }
})