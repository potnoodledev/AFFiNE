# AFFiNE User Seeding — Self-Hosted

## How Initialization Works

The server checks if any users exist in the database. If zero users → redirects all requests to `/admin/setup`.

**Check**: `ServerService.initialized()` in `packages/backend/server/src/core/config/service.ts`
```typescript
async initialized() {
  if (!this._initialized) {
    const userCount = await this.models.user.count();
    this._initialized = userCount > 0;
  }
  return this._initialized;
}
```

## 4 Ways to Create Users

### 1. REST API: First Admin Only

**`POST /api/setup/create-admin-user`** — public, no auth, only works when zero users exist.

**File**: `packages/backend/server/src/core/selfhost/controller.ts`

```bash
curl -X POST http://localhost:3010/api/setup/create-admin-user \
  -H "Content-Type: application/json" \
  -c /tmp/affine-cookies.txt \
  -d '{"name": "Admin", "email": "admin@affine.local", "password": "SecurePass123"}'
```

- Validates email and password (min 8, max 32 chars)
- Creates user with `registered: true`
- Assigns `administrator` feature via `models.userFeature.add()`
- Sets session cookies in response
- Returns `{ id, email, name }`

### 2. Admin GraphQL Mutations (requires admin session)

**File**: `packages/backend/server/src/core/user/resolver.ts`

Requires `@Admin()` decorator — must be authenticated as a user with `administrator` feature.

**Create single user**:
```graphql
mutation {
  createUser(input: {email: "user@example.com", name: "User", password: "Pass1234"}) {
    id email name
  }
}
```

**Bulk import**:
```graphql
mutation {
  importUsers(input: {users: [
    {email: "user1@example.com", name: "User 1"},
    {email: "user2@example.com", name: "User 2"}
  ]}) {
    ... on UserType { id email name }
    ... on UserImportFailedType { email error }
  }
}
```

### 3. Built-in Seed CLI

**File**: `packages/backend/server/src/seed/index.ts`

```bash
cd AFFiNE
yarn seed User                                   # Create 1 random user
yarn seed User 3                                 # Create 3 random users
yarn seed User email=test@affine.pro             # Create user with specific email
yarn seed User 5 email=test@affine.pro           # Create 5 users (same email = will fail on duplicates)
```

Uses test mock factories (`src/__tests__/mocks/`). Does NOT hash passwords through the app layer or assign features/roles. Good for bulk test data, not for creating usable accounts.

### 4. Dev Mode Auto-Seeding

**File**: `packages/backend/server/src/core/auth/dev.ts`

When `NODE_ENV=development`, creates:
- `dev@affine.pro` / password: `dev` — free plan + admin
- `pro@affine.pro` / password: `pro` — pro plan + admin
- `team@affine.pro` / password: `team` — pro plan + team workspace + admin

All get `unlimited_copilot` and `administrator` features.

## Auth Endpoints

**Sign in** (get session cookies for an existing user):
```
POST /api/auth/sign-in
Content-Type: application/json

{"email": "admin@affine.local", "password": "SecurePass123"}
```

**Check session**:
```
GET /api/auth/session
```

**Sign out**:
```
POST /api/auth/sign-out
```

## User Model Schema

**File**: `packages/backend/server/schema.prisma`

Required fields:
- `email` (unique)
- `name` (defaults to email prefix if omitted)

Optional:
- `password` (nullable, hashed with Argon2/bcrypt)
- `emailVerifiedAt` (DateTime)
- `avatarUrl`
- `registered` (default: true)
- `disabled` (default: false)

## Key Files

| Purpose | Path |
|---------|------|
| Setup controller | `packages/backend/server/src/core/selfhost/controller.ts` |
| Setup middleware | `packages/backend/server/src/core/selfhost/setup.ts` |
| User model | `packages/backend/server/src/models/user.ts` |
| User admin resolver | `packages/backend/server/src/core/user/resolver.ts` |
| Auth service | `packages/backend/server/src/core/auth/service.ts` |
| Auth controller | `packages/backend/server/src/core/auth/controller.ts` |
| Server config | `packages/backend/server/src/core/config/service.ts` |
| Dev users | `packages/backend/server/src/core/auth/dev.ts` |
| Seed script | `packages/backend/server/src/seed/index.ts` |
| Prisma schema | `packages/backend/server/schema.prisma` |
| Auth config | `packages/backend/server/src/core/auth/config.ts` |
