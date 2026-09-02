// Shared so that the two places which actually mount <ClerkProvider> - the
// signed-in app shell and the sign-in screen - style Clerk identically without
// one of them drifting. It used to live in the root layout, which meant every
// logged-out visitor downloaded Clerk's browser SDK to render a page that has
// no Clerk component on it.
//
// Clerk renamed these appearance variables and the old names are silently
// ignored - which is why the sign-in card rendered Clerk's default dark text
// on our dark background, with a white input: every colour we set was being
// dropped. The mapping (deprecated -> current) is:
//   colorText           -> colorForeground
//   colorTextSecondary  -> colorMutedForeground
//   colorInputText      -> colorInputForeground
//   colorInputBackground-> colorInput
//
// Values are our own design tokens rather than hard-coded hex, so the sign-in
// screen follows the light/dark theme with everything else instead of being a
// second palette that has to be kept in sync by hand. Each carries a hex
// fallback in case the stylesheet has not applied yet on first paint.
export const clerkAppearance = {
  variables: {
    colorPrimary: "var(--color-blue, #3d7bff)",
    colorBackground: "var(--color-surface, #141820)",
    colorForeground: "var(--color-text, #f2f4f7)",
    colorMutedForeground: "var(--color-text-2, #98a2b3)",
    colorInput: "var(--color-canvas, #0a0c10)",
    colorInputForeground: "var(--color-text, #f2f4f7)",
    // The one value here that was still a literal. --color-on-accent IS
    // #ffffff in both themes, so this changes nothing on screen; it means the
    // sign-in card's primary button stops being the one place in /src that
    // names a colour instead of a token (CLAUDE.md: never raw hex).
    colorPrimaryForeground: "var(--color-on-accent, #ffffff)",
    colorBorder: "var(--color-divider, #242a35)",
    colorNeutral: "var(--color-text-2, #98a2b3)",
    colorDanger: "var(--color-red, #ff6b6b)",
    colorSuccess: "var(--color-green, #3dd68c)",
    colorWarning: "var(--color-yellow, #ffc53d)",
    borderRadius: "2px",
    fontFamily: "var(--font-onest), Arial, Helvetica, sans-serif",
  },
  elements: {
    card: "shadow-none border border-divider",
    // NOT "footer: hidden" - that class was swallowing footerAction (the
    // "Don't have an account? Sign up" / "Already have an account? Sign in"
    // switch link) along with it, since both live inside Clerk's <footer>
    // element. The "Secured by Clerk" badge it was presumably meant to hide
    // is forced on dev-tier keys regardless of this override (verified live:
    // it still renders with "footer: hidden" in place), so there was no
    // upside to hiding the whole element - only the downside of losing the
    // switch link every student needs to get from sign-in to sign-up.
    footerActionText: "text-text-2",
    footerActionLink: "text-blue hover:text-blue font-medium",
    // Google is the primary way in (CLAUDE.md: Google OAuth primary), but
    // Clerk styles social buttons with the muted foreground, leaving the most
    // important control on the page dimmer than the heading above it.
    // Clerk renders this form's DOM, and its defaults are 32px tall - measured
    // at 375px, the email field, the password field and Continue all came in
    // under the 44x44 minimum (CLAUDE.md non-negotiable #6) on the very first
    // screen a student touches. We cannot change Clerk's markup, but every
    // element below takes our classes, so the height is set here.
    socialButtonsBlockButton: "border-divider hover:bg-canvas min-h-11",
    socialButtonsBlockButtonText: "text-text font-medium",
    dividerLine: "bg-divider",
    dividerText: "text-text-3",
    formFieldLabel: "text-text",
    formFieldInput: "border-input-border min-h-11",
    formButtonPrimary: "min-h-11",
    formFieldInputShowPasswordButton: "min-h-11 min-w-11",
    otpCodeFieldInput: "min-h-11",
  },
} as const;
