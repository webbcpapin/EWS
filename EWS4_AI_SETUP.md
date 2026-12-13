# EWS 4.0 — AI-Powered Media Intelligence & Crisis Management

## What this release adds
Analysis page: prepare an anonymized public article excerpt, submit it for immediate AI analysis or enqueue it, retrieve the job, and populate the issue brief. The AI proposes relevance, tone, risk, framing, reported facts, complaints, opinions, allegations, information gaps, recommended response and a draft holding statement. It does not set official issue status, verify independently, or publish. The five-dimension assessment still needs evidence beyond one article. Operator review remains mandatory.

## Production activation (Apps Script administrator)
1. Back up the current Apps Script project and spreadsheet. Confirm the repository Code.gs matches the live backend; preserve any local customizations. Add AI.gs and merge the small doPost routing change from Code.gs.
2. Create a separate private spreadsheet accessible only to authorized staff; do not use the public/news production workbook for AI results. Do not publish or share this private sheet broadly. Configure Script Properties (not frontend, not GitHub):
   - SHEET_ID: existing production spreadsheet ID (unchanged).
   - AI_SHEET_ID: separate private AI queue workbook ID.
   - OPENAI_API_KEY: authorized API project key, with approved billing and data handling.
   - AI_MODEL: enabled Responses API model supporting strict JSON schema, e.g. gpt-5-mini if available to your API project.
   - AI_ACCESS_TOKEN: strong random operator token, at least 32 characters. Share only via approved secure channel, rotate periodically.
   - AI_DAILY_LIMIT: default 30 attempts per WIB day, maximum 100.
   - AI_ENABLED: true only after approval and configuration.
3. Run installAiHourlyTrigger from the Apps Script editor as administrator; authorize the required scopes. It creates AI_Queue with a fixed schema and installs at most one hourly trigger, processing at most three approved jobs per run. Deploy a new version of the existing web app, preserving its existing URL if possible. Do not weaken existing access settings.
4. Test with a non-sensitive public sample. Confirm unauthorized requests fail, queue entry and result appear only in private AI_Queue, and result can populate the form. Verify existing news endpoint still works. Disable AI_ENABLED if needed. The frontend alone cannot activate the server.
5. Existing ingestion automation can call aiEnqueue via the same protected endpoint with action, aiToken, articleId, publicExcerpt and approvedPublic:true ONLY after authorized sanitization/approval. Trusted Apps Script ingestion may call enqueuePublicArticleForAi(articleId, publicExcerpt) with already-approved public excerpts. Do not bulk-send legacy records without review. No integration automatically enrolls existing production rows in this release.
6. Failed or interrupted jobs require administrator review before manually resetting their state to queued in the private workbook; avoid duplicate charges. A timeout can leave a running job; verify before retrying. Same article and same excerpt reuse a job. New excerpt creates a new job. The token is held only in page memory. No API credentials are stored in the repository or browser storage.

## Boundaries
API usage is billed separately from ChatGPT subscriptions. Only use data already public and anonymized; regex checks are partial and do not guarantee removal of personal data. The model receives the approved excerpt only, with store:false; this does not override provider data policies. No public endpoint returns AI results. This release does not implement automated public-source research, independent fact checking, issue clustering, organization-wide authentication or automatic official escalation. The existing news ingestion scheduler and database access are separate dependencies. Full approval workflow and persistent staff corrections are future work.
