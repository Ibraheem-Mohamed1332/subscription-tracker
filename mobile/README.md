# orbit mobile

Android-first Expo + React Native client.

## Run locally

1. Copy `.env.example` to `.env`.
2. Start the API and PostgreSQL using the backend instructions.
3. Run `npm.cmd --prefix mobile run android` with an Android emulator available.

The emulator API URL defaults to `http://10.0.2.2:3000/api/v1` in `.env.example`.
Run `npm.cmd --prefix mobile run typecheck` to type-check the client.
