/** Accounts backed by an `app_users` row: Google sign-in or email + password. */
export function isManagedUserId(userId: string): boolean {
  return (userId.startsWith("google:") && userId.length > 7) || (userId.startsWith("password:") && userId.length > 9);
}
