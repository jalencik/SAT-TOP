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
    // The card carries the screen now, so it gets real presence: a wider
    // measure, generous padding, and the surface colour our own cards use.
    // It read as a cramped default Clerk box floating on an empty page - the
    // owner's word for it was harsher than that.
    rootBox: "w-full flex justify-center",
    cardBox: "w-full max-w-[26rem] shadow-none",
    card: "shadow-none border border-divider bg-surface px-6 py-7 sm:px-8",

    // Clerk's own heading said "Welcome back" on a screen that now also
    // creates accounts, which is wrong half the time. The page above the card
    // says where you are instead, so Clerk's header is dropped rather than
    // left contradicting it.
    header: "hidden",

    // Google is the way in for most students (CLAUDE.md: Google OAuth first),
    // so it leads and is sized like a primary control rather than the muted
    // secondary Clerk defaults to.
    socialButtonsBlockButton:
      "border-input-border bg-canvas hover:bg-divider min-h-12 rounded-[2px] transition-colors",
    socialButtonsBlockButtonText: "text-text font-medium text-[0.95rem]",
    // Still NOT "footer: hidden" - that class swallows the whole <footer>,
    // and Clerk's own "Secured by Clerk" badge is forced on regardless, so
    // hiding it buys nothing and costs any footer content Clerk adds later.
    footerActionText: "text-text-2",
    footerActionLink: "text-blue hover:text-blue font-medium",

    dividerLine: "bg-divider",
    dividerText: "text-text-3 text-xs uppercase tracking-wide",

    // Clerk's defaults are 32px tall. Measured at 375px, the email field, the
    // password field and Continue all came in under the 44x44 minimum
    // (CLAUDE.md non-negotiable #6) on the very first screen a student
    // touches. Clerk renders this DOM, so the height has to be set here.
    formFieldLabel: "text-text font-medium",
    formFieldInput: "border-input-border bg-canvas min-h-12 rounded-[2px]",
    formButtonPrimary:
      "min-h-12 rounded-[2px] bg-blue-button hover:bg-blue text-on-accent font-medium text-[0.95rem] shadow-none",
    formFieldInputShowPasswordButton: "min-h-11 min-w-11 text-text-2 hover:text-text",
    otpCodeFieldInput: "min-h-12 border-input-border rounded-[2px]",

    // Errors were the quietest text on the screen, which is backwards: a
    // student who mistypes a password needs to SEE why nothing happened.
    formFieldErrorText: "text-red text-sm",
    formFieldSuccessText: "text-green text-sm",
    alertText: "text-text",
    identityPreviewText: "text-text",
    identityPreviewEditButton: "text-blue min-h-11 min-w-11",
    formResendCodeLink: "text-blue min-h-11",
    backLink: "text-blue min-h-11",
  },
} as const;
