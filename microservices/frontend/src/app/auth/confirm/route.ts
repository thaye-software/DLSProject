import { type EmailOtpType } from '@supabase/supabase-js'
import { type NextRequest } from 'next/server'
import { redirect } from 'next/navigation'

import { landingAfterSignIn } from '@/lib/afterSignIn'
import { safePath } from '@/lib/safeRedirect'
import { createClient } from '@/lib/supabase/server'
import type { LoginErrorCode } from '@/app/login/errors'

// Where Supabase sends the browser back after Google sign-in (`?code=`, PKCE) and after email links
// (`?code=` or `?token_hash=`). On success the user goes to `next`, or to /welcome first if they have no
// profile yet. On any failure they go back to the login form with a fixed error code; Supabase's
// error_description is never passed on.
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url)
  const next = safePath(searchParams.get('next'))
  const failed = (code: LoginErrorCode) => `/login?error=${code}&redirect=${encodeURIComponent(next)}`

  const providerError = searchParams.get('error')
  if (providerError) {
    redirect(failed(providerError === 'access_denied' ? 'oauth_cancelled' : 'auth_failed'))
  }

  const token_hash = searchParams.get('token_hash')
  const type = searchParams.get('type') as EmailOtpType | null
  const code = searchParams.get('code')

  let signedIn = false
  if (token_hash && type) {
    const supabase = await createClient()
    const { error } = await supabase.auth.verifyOtp({ type, token_hash })
    signedIn = !error
  } else if (code) {
    const supabase = await createClient()
    const { error } = await supabase.auth.exchangeCodeForSession(code)
    signedIn = !error
  }

  // Also reached when Supabase put its error in the URL fragment, which the server never sees.
  if (!signedIn) redirect(failed('auth_failed'))

  redirect(await landingAfterSignIn(next))
}
