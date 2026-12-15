# Microsoft Clarity
Clarity is off until the production environment has a `CLARITY_PROJECT_ID`. This is the public ID from Clarity → Settings → Setup, not an API key.
1. In the Raketna Clarity project, enable Consent Mode (cookies off by default), set masking to Strict, and leave ad integrations off.
2. Set the public ID as a production-only environment variable on the deployment whose app origin is raketna.com. Do not configure previews.
3. Verify a public equipment page without query parameters. No Clarity request should be made before opt-in or after denial. After opting in, check the Clarity dashboard for a single test session, then revoke under Optional browsing analytics and confirm it stops.
4. Verify the account, sign-in, admin, and storefront paths never load Clarity. To disable deployment-wide, remove the env var and redeploy.
The initial scope is public equipment detail. Feed searches and filters can place user-entered terms in URLs, so the Feed is intentionally excluded. This does not replace Vercel Web Analytics or Raketna's database counters. There is no Clarity identity binding or custom event payload.
