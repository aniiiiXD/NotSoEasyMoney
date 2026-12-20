// Never render arbitrary error text from the URL or from an OAuth provider.
export function signInErrorMessage(error: string | undefined) {
  switch (error) {
    case undefined:
      return undefined;
    case "CredentialsSignin":
      return "That email or password didn’t work. Try again. After five wrong attempts the account is locked for 15 minutes.";
    case "AccessDenied":
    case "OAuthCallbackError":
      return "Google sign-in was cancelled or couldn’t be completed. Please try again.";
    case "OAuthSignInError":
      return "Google sign-in couldn’t start. Please try again.";
    case "SignupAge":
      return "Please confirm you are 18 or over and accept the terms.";
    case "SignupEmail":
      return "Enter a valid email address.";
    case "SignupPassword":
      return "Use a password of 10–128 characters that isn’t your email address or one repeated character.";
    case "SignupExists":
      return "An account with this email already exists. Try signing in instead.";
    case "Configuration":
      return "Sign-in isn’t set up yet. Check the project’s Google sign-in guide.";
    default:
      return "Sign-in couldn’t be completed. Please try again.";
  }
}
