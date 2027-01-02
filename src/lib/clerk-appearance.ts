// HOW CLERK'S FORM LOOKS: one place for the sign-in page, the sign-up page and
// the signed-in app, which are the three that mount <ClerkProvider>.
//
// CLERK'S OWN STYLES COME IN A LAYER, or nothing under "elements" does anything.
// Clerk writes its styles into the page without a layer, and CSS without a layer
// beats every Tailwind class, whatever the order. So for months the classes here
// were on the form and lost: the button kept Clerk's gradient, the corners were
// Clerk's, the border could not be seen. cssLayerName puts Clerk's styles into a
// layer of that name, and the first line of globals.css puts that layer under
// Tailwind's. Both halves are needed.
//
// The colors are our own names, so the form follows the theme with everything
// else. Clerk renamed these settings once and ignores the old names without a
// word: colorText is colorForeground now, colorInputBackground is colorInput.
export const clerkAppearance = {
  cssLayerName: "clerk",
  variables: {
    // The filled button. --color-blue is the blue for words, and in the dark
    // theme it is too light to carry white ones.
    colorPrimary: "var(--color-blue-button)",
    colorPrimaryForeground: "var(--color-on-accent)",
    colorBackground: "var(--color-surface)",
    colorForeground: "var(--color-text)",
    colorMutedForeground: "var(--color-text-2)",
    colorInput: "var(--color-canvas)",
    colorInputForeground: "var(--color-text)",
    colorBorder: "var(--color-input-border)",
    colorNeutral: "var(--color-text-2)",
    colorDanger: "var(--color-red)",
    colorSuccess: "var(--color-green)",
    colorWarning: "var(--color-yellow)",
    borderRadius: "0.75rem",
    fontFamily: "var(--font-onest), Arial, Helvetica, sans-serif",
    // 16px: under that an iPhone zooms the whole page in when a field is tapped.
    fontSize: "1rem",
  },
  elements: {
    // animate-loader-appear: the same 120ms fade the app's loaders use, so
    // the form settles into the placeholder's place instead of snapping in.
    // It already stops for reduced motion (globals.css).
    rootBox: "w-full animate-loader-appear",
    cardBox: "w-full max-w-none rounded-card shadow-none",
    card: "gap-6 rounded-none bg-surface px-5 py-6 shadow-none sm:px-8 sm:py-7",

    // Kept, although the page has a line of its own over the card: on the later
    // steps this is what says "Check your email" or "Create your account".
    headerTitle: "font-heading text-xl font-semibold text-text",
    headerSubtitle: "text-base text-text-2",

    // Google is the way in for most students, so it stands first and is as big
    // as the button of the form.
    socialButtonsBlockButton:
      "min-h-12 justify-center rounded-control border border-input-border bg-surface text-text shadow-none hover:bg-lift",
    socialButtonsBlockButtonText: "text-base font-medium text-text opacity-100",
    // "Last used", on the corner of the button.
    badge: "text-text-2",
    lastAuthenticationStrategyBadge: "bg-surface text-text-2",

    dividerLine: "bg-divider",
    dividerText: "text-sm text-text-2",

    // Clerk's fields and buttons are 32px high. min-h-12 is 48px.
    formFieldLabel: "text-base font-medium text-text",
    formFieldInput: "min-h-12 rounded-control border border-input-border bg-canvas px-3.5 text-base text-text shadow-none",
    formFieldInputShowPasswordButton: "min-h-11 min-w-11 text-text-2 hover:text-text",
    formFieldAction: "flex min-h-11 items-center text-base text-blue",
    otpCodeFieldInput: "min-h-12 rounded-control border border-input-border bg-canvas text-text",
    // after:hidden is Clerk's gradient.
    formButtonPrimary:
      "min-h-12 rounded-control bg-blue-button text-base font-medium text-on-accent shadow-none after:hidden hover:bg-blue-button hover:brightness-110",

    // A student who mistypes a password has to SEE why nothing happened.
    formFieldErrorText: "text-base text-red",
    formFieldSuccessText: "text-base text-green",
    alertText: "text-base text-text",
    identityPreviewText: "text-base text-text",
    identityPreviewEditButton: "min-h-11 min-w-11 text-blue",
    formResendCodeLink: "min-h-11 text-base text-blue",
    alternativeMethodsBlockButton:
      "min-h-12 rounded-control border border-input-border bg-surface text-base text-text shadow-none hover:bg-lift",
    backLink: "min-h-11 text-base text-blue",

    // Not hidden: "Secured by Clerk" is always drawn, and this is also where
    // Clerk puts "Already have an account?".
    footer: "bg-none bg-surface",
    footerActionText: "text-base text-text-2",
    footerActionLink: "-my-2.5 inline-flex min-h-11 min-w-11 items-center text-base font-medium text-blue hover:text-blue",
  },
} as const;
