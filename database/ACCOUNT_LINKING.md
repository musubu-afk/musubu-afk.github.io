# MUSUBU account-linking rollout

The account-linking dialog supports Google and MUSUBU email. Visitors can keep browsing and earning coupons with their existing guest session. The wallet and coupon history are the data restored by account login. Other travel records are outside this release.

## Current deployment settings

- `musubu_rewards.account_rollout` is private. Both provider readiness flags and `require_link` start false. The public-facing UI also checks the enabled Auth providers. Raw client metadata cannot unlock redemption.
- `redeem_community_reward` continues checking the authenticated owner and unused status. When the rollout requires a connected account, the private function also checks the non-anonymous Supabase Auth user plus their Google identity or confirmed email identity.
- The current site URL is `https://musubu-afk.github.io/`. The exact redirect allowlist entry is `https://musubu-afk.github.io/index.html`. Manual identity linking is enabled.

## Google

1. Use an OAuth web application in the existing Google Cloud project. Set the OAuth audience to External and publish the consent screen before general access. In Testing, only approved test users can use it.
2. Add `https://fzynbjgkictmlmuxfldl.supabase.co/auth/v1/callback` as an authorized redirect URI.
3. Enter the Google client ID and secret directly in Supabase Authentication → Sign In / Providers → Google. Keep the secret out of this repository and out of chat.
4. With controlled test accounts, verify link, same Auth UUID, prior coupons, cancellation, conflict, login in a fresh browser, and logout. Mark Google ready only after these succeed.

The Google icon uses the light square icon distributed by Google in its public brand asset pack. Source: https://developers.google.com/identity/branding-guidelines

## MUSUBU email

1. Configure Custom SMTP under Supabase Authentication → Emails → SMTP Settings. Use an approved sender and verified domain. Supabase default sending is limited to project team recipients and two messages per hour.
2. In the Magic link or OTP and Change email address templates, include `{{ .Token }}` as the one-time code. Keep email confirmation enabled. Use the actual OTP length and expiration in Authentication → Sign In / Providers → Email. The browser accepts numeric codes and lets Supabase validate length, expiration and resend rate.
3. Test a real send, a rejected or expired code, a resend, a pre-existing-email conflict, same-UUID linking, and login in a separate browser. For a Japan demonstration confirm delivery to a test mailbox the operator controls. Do not mark the provider ready before these checks.

## Rollout and rollback

After a provider passes a real end-to-end test, set only that provider's readiness flag in `musubu_rewards.account_rollout`. With a verified recovery method available, set `require_link=true` and verify guest rejection and linked-owner success. Returning `require_link` to false restores the current guest redemption policy while preserving row ownership, the original 11 archived coupons, timestamps and double-use protection.
