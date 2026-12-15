# Microsoft Clarity
Clarity uses the authorized public Raketna tag only in Vercel Production on the canonical origin https://raketna.com. The tag is not an API key. Local environments can opt in explicitly with a test-only project ID; Vercel previews always remain off.
1. In the Raketna Clarity project, enable Consent Mode (cookies off by default), set masking to Strict, and leave ad integrations off.
2. Leave `CLARITY_PROJECT_ID` unset for the built-in ID, or set an authorized production project ID override if it changes.
3. Verify a public equipment page without query parameters. No Clarity request should be made before opt-in or after denial. After opting in, check the Clarity dashboard for a single test session, then revoke under Optional browsing analytics and confirm it stops.
4. Verify the account, sign-in, admin, and storefront paths never load Clarity. To disable deployment-wide, set `CLARITY_PROJECT_ID=off` and redeploy.
The initial scope is public equipment detail. Feed searches and filters can place user-entered terms in URLs, so the Feed is intentionally excluded. This does not replace Vercel Web Analytics or Raketna's database counters. There is no Clarity identity binding or custom event payload.
