# Zed Collab Auth Integration

## Overview

Added two changes to AFFiNE to support using it as an authentication provider for Zed's collab server. The flow allows Zed users to sign in via AFFiNE's UI, then hand off the authenticated identity to the collab server via a one-time code exchange.

## Sign-In Flow

```
Zed Client         Collab Server              AFFiNE
  |-- browser -->  /native_app_signin           |
  |                  |-- redirect ------------> /sign-in?redirect_uri=<collab_callback>
  |                  |                          (user signs in normally)
  |                  |<-- redirect with code -- /auth/affine_callback?code=<one-time-code>
  |                  |-- POST /api/auth/open-app/exchange {code} -->|
  |                  |<-- {id, email, name, avatar_url} -----------|
  |                  | (create/update user, issue collab token)
  |<-- redirect --   127.0.0.1:port?user_id=X&access_token=ENC
```

## Changes

### 1. New endpoint: `POST /api/auth/open-app/exchange`

**File:** `packages/backend/server/src/core/auth/controller.ts`

Server-to-server endpoint that exchanges a one-time `OpenAppSignIn` code for user details without setting cookies. This is used by external apps (like Zed's collab server) to complete the sign-in handoff.

- Accepts `{ code: string }` in the request body
- Looks up the verification token of type `TokenType.OpenAppSignIn`
- Returns `{ id, email, name, avatar_url }` for the authenticated user
- Marked `@Public()` since it's called server-to-server (no session cookie)

This complements the existing `POST /api/auth/open-app/sign-in` endpoint (which exchanges a code for a browser session with cookies). The `exchange` endpoint returns user data instead of setting cookies, making it suitable for server-to-server use.

### 2. External redirect support in sign-in page

**File:** `packages/frontend/core/src/desktop/pages/auth/sign-in.tsx`

Modified `handleAuthenticated` to support external `redirect_uri` values (URLs starting with `http://` or `https://`). After successful sign-in:

1. Calls `POST /api/auth/open-app/sign-in-code` to generate a one-time code
2. Redirects the browser to `{redirect_uri}?code={code}`

Previously, `redirect_uri` only supported internal routes (e.g., `/workspace/...`). The existing `CLOSE_POPUP` special value is preserved. Internal routes continue to use `navigate()` as before.

## How Zed Collab Uses This

The Zed collab server is configured with:
- `AFFINE_URL` - server-to-server URL (e.g., `http://host.docker.internal:3010` in Docker)
- `AFFINE_PUBLIC_URL` - browser-facing URL (e.g., `http://localhost:3010`)

When a user clicks "Sign in with AFFiNE" on the collab sign-in page:
1. Browser redirects to `{AFFINE_PUBLIC_URL}/sign-in?redirect_uri={collab_callback_url}`
2. User signs in on AFFiNE normally (email magic link, password, etc.)
3. AFFiNE generates a one-time code and redirects back to the collab callback
4. Collab server calls `POST {AFFINE_URL}/api/auth/open-app/exchange` with the code
5. Gets back user details and creates/updates the user in collab's database
